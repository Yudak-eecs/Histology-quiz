#!/usr/bin/env python3
"""
Histology Lab Quiz Bank Generator
Parses lecture PDFs in the workspace into slide images + structured mask/question data.
Outputs:
  - assets/slides/<system_id>/p<NN>.jpg
  - data/quiz-data.json
  - data/quiz-data.js  (window.HISTOLOGY_DATA = ... for offline file:// usage)

Preserves manual edits saved in data/overrides.json across re-runs.
"""

import argparse
import json
import os
import re
import sys
from pathlib import Path

import pymupdf


# Known display names for systems (fallback to filename stem for future PDFs)
SYSTEM_LABELS = {
    "endocrine": {"name": "Endocrine System", "zhName": "內分泌系統"},
    "female-reproductive": {"name": "Female Reproductive System", "zhName": "女性生殖系統"},
    "urinary-system": {"name": "Urinary System", "zhName": "泌尿系統"},
    "male-reproductive": {"name": "Male Reproductive System", "zhName": "男性生殖系統"},
}

# Common typo fixes from lecture slides (canonical answer cleanup)
TYPO_FIXES = {
    "nobothian cyst": "Nabothian cyst",
    "corpus albican": "Corpus albicans",
    "laminal propria": "Lamina propria",
    "longitudinal muslce": "Longitudinal muscle",
    "cilliated": "Ciliated",
    "transitional epi.": "Transitional epithelium",
    "simple columnar ciliated epi.": "Ciliated simple columnar epithelium",
    "ciliated simple columnar epi.": "Ciliated simple columnar epithelium",
    "stratified squamous epi.": "Stratified squamous epithelium",
    "pseudostratified columnar epi.": "Pseudostratified columnar epithelium",
    "simple squamous epi.": "Simple squamous epithelium",
    "simple cuboidal epi.": "Simple cuboidal epithelium",
    "dense ct": "Dense connective tissue",
    "loose ct": "Loose connective tissue",
}

# Universal histology abbreviation fallbacks (per-page legends always take priority)
GLOBAL_ABBREVIATIONS = {
    "BV": "Blood vessel",
    "CT": "Connective tissue",
    "LCT": "Loose connective tissue",
    "DCT": "Dense connective tissue",
    "LP": "Lamina propria",
    "TE": "Transitional epithelium",
    "SSE": "Stratified squamous epithelium",
    "SM": "Smooth muscle",
    "SM(l)": "Longitudinal layer of smooth muscle",
    "SM(c)": "Circular layer of smooth muscle",
    "Sk": "Skeletal muscle",
    "L": "Lumen",
    "Muc": "Mucosa",
    "Mus": "Muscularis",
    "Adv": "Adventitia",
    "RC": "Renal corpuscle",
    "MR": "Medullary ray",
    "CL": "Cortical labyrinth",
    "pBC": "Parietal layer of Bowman's capsule",
    "U": "Urinary space",
    "AA": "Afferent arteriole",
    "PD": "Papillary duct",
    "GLC": "Granulosa lutein cell",
    "TLC": "Theca lutein cell",
    "CM": "Circular muscle",
    "LM": "Longitudinal muscle",
    "CSC": "Ciliated simple columnar epithelium",
    "GEP": "Germinal epithelium",
    "TA": "Tunica albuginea",
    "PF": "Primordial follicle",
    "PRF": "Primary follicle",
    "AF": "Atretic follicle",
    "CO": "Cumulus oophorus",
    "SG": "Stratum granulosum",
    "CC": "Corpora cavernosa",
    "CS": "Corpus spongiosum",
    "PsC": "Pseudostratified columnar epithelium",
    "SS": "Stratified squamous epithelium",
    "St": "Stroma",
}

# Canonical synonyms for answers (used by frontend grading engine as well)
SYNONYM_GROUPS = [
    ["Anterior lobe", "Pars distalis", "Anterior pituitary", "Adenohypophysis", "Anterior lobe (Pars distalis)"],
    ["Posterior lobe", "Pars nervosa", "Posterior pituitary", "Neurohypophysis", "Posterior lobe (Pars nervosa)"],
    ["Pars intermedia", "Intermediate lobe"],
    ["Pituitary gland", "Hypophysis"],
    ["Blood vessel", "Vessel", "BV", "Blood vessels", "Vessels"],
    ["Follicle", "Cyst", "Follicle (cyst)", "Follicles"],
    ["Follicular cell", "Simple cuboidal epithelium", "Follicular cells"],
    ["Parafollicular cell", "C cell", "Clear cell", "Parafollicular cells", "C cells"],
    ["Brain sand", "Corpora arenacea"],
    ["Pinealocyte", "Pinealocytes", "Pinealocytes & Glial cells", "Pinealocytes and glial cells"],
    ["Adipose tissue", "Adipose", "Fat"],
    ["Adrenal gland", "Suprarenal gland"],
    ["Oviduct", "Uterine tube", "Fallopian tube"],
    ["Uterus", "Uterine"],
    ["Cervix", "Uterine cervix"],
    ["Mammary gland", "Mammary glands", "Breast"],
    ["Proliferative phase", "Follicular phase"],
    ["Secretory phase", "Progravid phase", "Luteal phase"],
    ["Mature follicle", "Graafian follicle", "Mature (Graafian) follicle", "Tertiary follicle"],
    ["Granulosa cell", "Stratum granulosum", "Granulosa cells", "Granulosa cells / Stratum granulosum"],
    ["Follicle cell", "Follicular cell", "Follicle cells", "Follicular cells"],
    ["Nabothian cyst", "Nobothian cyst"],
    ["Corpus albicans", "Corpus albican"],
    ["Lamina propria", "Laminal propria", "LP"],
    ["Stratified squamous epithelium", "Non-keratinized stratified squamous epithelium", "Stratified squamous epithelium (non-keratinized)", "SSE"],
    ["Ciliated simple columnar epithelium", "Simple columnar ciliated epithelium", "Simple columnar epithelium"],
    ["Transitional epithelium", "Urothelium", "TE"],
    ["Pseudostratified columnar epithelium", "PsC"],
    ["Proximal convoluted tubule", "PCT", "PC"],
    ["Distal convoluted tubule", "DCT", "DC"],
    ["Parietal layer of Bowman's capsule", "Bowman's capsule", "Parietal layer", "pBC"],
    ["Urinary space", "Bowman's space", "Capsular space"],
    ["Renal corpuscle", "Malpighian corpuscle", "RC"],
    ["Collecting duct", "Collecting tubule", "Collecting ducts"],
    ["Papillary duct", "Duct of Bellini", "Papillary ducts"],
    ["Thick segment", "Thick ascending limb", "Thick limb of loop of Henle"],
    ["Thin segment", "Thin limb of loop of Henle", "Loop of Henle thin segment"],
    ["Vasa recta", "Vessel", "Blood vessel", "Capillary"],
    ["Umbrella cell", "Dome cell", "Superficial cell"],
    ["Urinary bladder", "Bladder"],
    ["Urethra", "Female urethra", "Male urethra", "Urethra, female", "Urethra, male"],
    ["Longitudinal layer of smooth muscle", "Longitudinal smooth muscle", "Longitudinal muscle", "Smooth muscle (longitudinal)"],
    ["Circular layer of smooth muscle", "Circular smooth muscle", "Circular muscle", "Smooth muscle (circular)"],
    ["Mucosa", "Mucosa layer", "Inner mucosa layer", "Tunica mucosa"],
    ["Muscularis", "Muscular layer", "Smooth muscle layer", "Tunica muscularis"],
    ["Adventitia", "Outer adventitial layer", "Tunica adventitia"],
    ["Intralobular stroma", "Loose connective tissue", "Intralobular stroma (LCT)"],
    ["Septa", "Septum", "Dense connective tissue", "Septa (dense CT)"],
    ["Terminal duct lobule unit", "TDLU"],
    ["Endometrial stroma", "Endometrium stroma"],
    ["Seminal vesicle", "Seminal gland", "Seminal vesicles"],
    ["Prostate gland", "Prostate", "Prostate glands"],
    ["Ductus deferens", "Vas deferens"],
    ["Prostate concretion", "Prostatic concretion", "Corpora amylacea"],
    ["Efferent tubules", "Efferent ductules", "Ductuli efferentes"],
    ["Leydig cell", "Leydig cells", "Interstitial cell", "Interstitial cells"],
    ["Sertoli cell", "Sertoli cells", "Sustentacular cell", "Sustentacular cells"],
    ["Spermatogonium", "Spermatogonia"],
    ["Spermatocyte", "Spermatocytes", "Primary spermatocyte"],
    ["Spermatid", "Spermatids", "Early spermatid", "Late spermatid"],
    ["Spermatozoa", "Spermatozoon", "Sperm"],
]

# Known organs for auto-detecting organ-recognition questions
ORGAN_PATTERNS = [
    (r"\bpituitary\s+gland\b", "Pituitary gland", ["Hypophysis", "Pituitary"]),
    (r"\bparathyroid\s+gland\b", "Parathyroid gland", ["Parathyroid"]),
    (r"\bthyroid\s*(?:&|and)\s*parathyroid\b", "Thyroid & Parathyroid gland", ["Thyroid gland", "Parathyroid gland", "Thyroid and parathyroid gland"]),
    (r"\bthyroid\s+gland\b", "Thyroid gland", ["Thyroid"]),
    (r"\bpineal\s+gland\b", "Pineal gland", ["Pineal body", "Epiphysis cerebri", "Pineal"]),
    (r"\badrenal\s+gland\b", "Adrenal gland", ["Suprarenal gland", "Adrenal"]),
    (r"\bovary\b|corpus\s+luteum|corpus\s+albican|follicle", "Ovary", ["Ovarian"]),
    (r"\boviduct\b|uterine\s+tube", "Oviduct", ["Uterine tube", "Fallopian tube"]),
    (r"\bcervix\b", "Cervix", ["Uterine cervix"]),
    (r"\buterus\b|\buterine\b", "Uterus", ["Uterine wall"]),
    (r"\bvagina\b", "Vagina", []),
    (r"\bmammary\s+gland", "Mammary gland", ["Mammary glands", "Breast"]),
    (r"\brete\s+testis\b", "Testis", ["Rete testis", "Testes"]),
    (r"\btestis\b|\bseminiferous\b", "Testis", ["Testes", "Testicle"]),
    (r"\befferent\s+tubules?\s*&\s*epididymis\b", "Epididymis", ["Efferent tubules & epididymis", "Efferent tubules"]),
    (r"\bepididymis\b", "Epididymis", []),
    (r"\bvas\s+deferens\b|\bductus\s+deferens\b", "Ductus deferens", ["Vas deferens", "Spermatic cord"]),
    (r"\bspermatic\s+cord\b|\bcremaster\b|\bpampiniform\b|\btesticular\s+artery\b", "Spermatic cord", ["Ductus deferens", "Vas deferens"]),
    (r"\bprostate\b", "Prostate gland", ["Prostate"]),
    (r"\bseminal\s+vesicle\b|\bseminal\s+gland\b", "Seminal vesicle", ["Seminal gland"]),
    (r"\bsperm\b|\bspermatozoa\b", "Sperm", ["Spermatozoa", "Testis"]),
    (r"\bureter\b", "Ureter", []),
    (r"\burinary\s+bladder\b", "Urinary bladder", ["Bladder"]),
    (r"\burethra\b|\bpenis\b", "Urethra", ["Female urethra", "Male urethra"]),
    (r"\bkidney\b|\bcortex\b|\bmedulla\b|\bpapilla\b|\bcalyx\b|\bcortical\s+labyrinth\b", "Kidney", ["Renal"]),
]

SLIDE_CODE_RE = re.compile(
    r"\b(?:k-2-a|nk-\d+-[a-z]|nr-\d+-[a-z]|np-\d+-[a-z]|nq-\d+-[a-z]|93w?\d{4}|h\d{4}|31-\d{4})\b",
    re.IGNORECASE,
)

NON_SLIDE_TITLE_RE = re.compile(
    r"^\s*(?:histology\s+laboratory|learning\s+objective|slides?\s+list|summary\b|microscopic\s+structure\s+of|epithelium\s*$|muscular\s+layers?\s*$)",
    re.IGNORECASE,
)


def slugify(text: str) -> str:
    s = text.lower().strip()
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return s.strip("-") or "system"


def clean_whitespace(text: str) -> str:
    text = text.replace("\u00a0", " ").replace("\uf06c", "•")
    text = re.sub(r"\s+", " ", text).strip()
    # Fix hyphenated line-break words like "Para- thyroid" -> "Parathyroid"
    text = re.sub(r"([A-Za-z])-\s+([a-z])", r"\1\2", text)
    return text


def apply_typo_fixes(text: str) -> str:
    cleaned = clean_whitespace(text)
    low = cleaned.lower()
    if low in TYPO_FIXES:
        return TYPO_FIXES[low]
    for wrong, right in TYPO_FIXES.items():
        if wrong in low:
            cleaned = re.sub(re.escape(wrong), right, cleaned, flags=re.IGNORECASE)
    return cleaned


def lookup_synonyms(answer: str) -> list[str]:
    low = answer.lower().strip()
    found = set()
    for group in SYNONYM_GROUPS:
        group_low = [g.lower() for g in group]
        if low in group_low:
            for g in group:
                if g.lower() != low:
                    found.add(g)
    # If answer contains parenthetical alternate like "Anterior lobe (Pars distalis)"
    m = re.match(r"^([^(]+?)\s*\(([^)]+)\)\s*$", answer)
    if m:
        main_part = m.group(1).strip()
        paren_part = m.group(2).strip()
        if len(main_part) >= 3:
            found.add(main_part)
        if len(paren_part) >= 3 and not re.match(r"^(?:cs|ls|h&e|he|sect|human|monkey)$", paren_part, re.I):
            found.add(paren_part)
        for group in SYNONYM_GROUPS:
            group_low = [g.lower() for g in group]
            if main_part.lower() in group_low or paren_part.lower() in group_low:
                for g in group:
                    if g.lower() != low:
                        found.add(g)
    # If answer contains slash alternate like "Granulosa cells / Stratum granulosum"
    if "/" in answer:
        parts = [p.strip() for p in answer.split("/") if len(p.strip()) >= 3]
        for p in parts:
            if p.lower() != low:
                found.add(p)
    return sorted(found)


def is_slide_page(page: pymupdf.Page, raw_texts: list[dict]) -> bool:
    pw, ph = page.rect.width, page.rect.height
    page_area = pw * ph
    max_img_frac = 0.0
    sum_img_frac = 0.0
    for info in page.get_image_info():
        x0, y0, x1, y1 = info["bbox"]
        w = max(0.0, min(x1, pw) - max(x0, 0.0))
        h = max(0.0, min(y1, ph) - max(y0, 0.0))
        frac = (w * h) / page_area
        if frac > max_img_frac:
            max_img_frac = frac
        if frac > 0.05:
            sum_img_frac += frac

    full_text = " ".join(t["text"] for t in raw_texts)
    bullet_count = len(re.findall(r"[•–]", full_text))

    # Reject pure text / cover / summary / objective pages
    if sum_img_frac < 0.42:
        return False
    if bullet_count >= 4 and max_img_frac < 0.55:
        return False
    for t in raw_texts:
        if t["y"] < 20 and NON_SLIDE_TITLE_RE.search(t["text"]):
            return False
    return True


def extract_raw_lines(page: pymupdf.Page) -> list[dict]:
    """Extract individual text lines with normalized 0-100 coordinates."""
    pw, ph = page.rect.width, page.rect.height
    items = []
    for block in page.get_text("dict")["blocks"]:
        if block["type"] != 0:
            continue
        for line in block["lines"]:
            spans = line["spans"]
            text = "".join(s["text"] for s in spans)
            text = clean_whitespace(text)
            if not text:
                continue
            x0, y0, x1, y1 = line["bbox"]
            # Clamp to page bounds
            x0 = max(0.0, min(pw, x0))
            x1 = max(0.0, min(pw, x1))
            y0 = max(0.0, min(ph, y0))
            y1 = max(0.0, min(ph, y1))
            if x1 <= x0 or y1 <= y0:
                continue
            max_size = max(s["size"] for s in spans) if spans else 12.0
            items.append({
                "text": text,
                "x": x0 / pw * 100.0,
                "y": y0 / ph * 100.0,
                "w": (x1 - x0) / pw * 100.0,
                "h": (y1 - y0) / ph * 100.0,
                "size": round(max_size, 1),
            })
    return items


def merge_fragmented_lines(lines: list[dict]) -> list[dict]:
    """
    Merge horizontally fragmented tokens (e.g. 'E' + 'ndometrium', 'NP' + '-' + '1' + '-' + 'b')
    and tightly stacked multi-line labels (e.g. 'Zona' + 'pellucida', 'Para- thyroid' + 'gland').
    """
    if not lines:
        return []

    # Step 1: Merge same-baseline horizontal fragments
    items = sorted(lines, key=lambda d: (round(d["y"], 1), d["x"]))
    horiz_merged = []
    for it in items:
        merged = False
        for prev in horiz_merged:
            # Check vertical overlap (same visual line)
            prev_y1 = prev["y"] + prev["h"]
            it_y1 = it["y"] + it["h"]
            v_overlap = min(prev_y1, it_y1) - max(prev["y"], it["y"])
            min_h = min(prev["h"], it["h"])
            if min_h > 0 and v_overlap / min_h >= 0.55:
                gap = it["x"] - (prev["x"] + prev["w"])
                # Very close horizontally (broken word or same phrase)
                if -1.0 <= gap <= 1.3 and abs(prev["size"] - it["size"]) <= 6.0:
                    # Decide whether to insert a space
                    trailing_single = re.search(r"(?:^|[\s:])([A-Za-z])$", prev["text"])
                    is_broken_lead_letter = (
                        trailing_single is not None
                        and trailing_single.group(1).lower() not in {"a", "i"}
                        and it["text"][0].islower()
                    )
                    no_space = (
                        prev["text"].endswith(("-", "(", "/"))
                        or it["text"].startswith(("-", ")", ":", ";", ",", ".", "/"))
                        or is_broken_lead_letter
                        or (gap < 0.12 and len(prev["text"]) <= 2 and prev["text"].isalpha() and it["text"][0].islower())
                    )
                    sep = "" if no_space else " "
                    prev["text"] = clean_whitespace(prev["text"] + sep + it["text"])
                    new_x0 = min(prev["x"], it["x"])
                    new_y0 = min(prev["y"], it["y"])
                    new_x1 = max(prev["x"] + prev["w"], it["x"] + it["w"])
                    new_y1 = max(prev_y1, it_y1)
                    prev["x"], prev["y"] = new_x0, new_y0
                    prev["w"], prev["h"] = new_x1 - new_x0, new_y1 - new_y0
                    prev["size"] = max(prev["size"], it["size"])
                    merged = True
                    break
        if not merged:
            horiz_merged.append(dict(it))

    # Step 2: Merge tightly stacked vertical lines belonging to the same label box
    horiz_merged.sort(key=lambda d: (d["y"], d["x"]))
    vert_merged = []
    for it in horiz_merged:
        merged = False
        for prev in vert_merged:
            prev_x1 = prev["x"] + prev["w"]
            it_x1 = it["x"] + it["w"]
            h_overlap = min(prev_x1, it_x1) - max(prev["x"], it["x"])
            min_w = min(prev["w"], it["w"])
            v_gap = it["y"] - (prev["y"] + prev["h"])

            # Do not merge distinct legend items like "A: Acidophil" and "B: Basophil"
            if re.match(r"^[A-Za-z0-9()]{1,5}\s*:", it["text"]) and re.match(r"^[A-Za-z0-9()]{1,5}\s*:", prev["text"]):
                continue
            # Do not merge a slide code/footer with an adjacent structure label
            if SLIDE_CODE_RE.search(it["text"]) != SLIDE_CODE_RE.search(prev["text"]):
                if not (":" in prev["text"] or ":" in it["text"]):
                    continue

            # Tight vertical stack + horizontal overlap + similar font size
            if (
                -0.8 <= v_gap <= 1.8
                and min_w > 0
                and h_overlap / min_w >= 0.35
                and abs(prev["size"] - it["size"]) <= 4.5
                and not (len(prev["text"]) <= 3 and len(it["text"]) <= 3 and prev["text"].isupper() and it["text"].isupper())
            ):
                # Avoid merging top header with slide content below
                if prev["y"] < 5.0 and prev["size"] >= 26 and it["size"] < 22:
                    continue
                prev["text"] = clean_whitespace(prev["text"] + " " + it["text"])
                new_x0 = min(prev["x"], it["x"])
                new_y0 = min(prev["y"], it["y"])
                new_x1 = max(prev_x1, it_x1)
                new_y1 = max(prev["y"] + prev["h"], it["y"] + it["h"])
                prev["x"], prev["y"] = new_x0, new_y0
                prev["w"], prev["h"] = new_x1 - new_x0, new_y1 - new_y0
                prev["size"] = max(prev["size"], it["size"])
                merged = True
                break
        if not merged:
            vert_merged.append(dict(it))

    return vert_merged


def parse_legend_entries(text: str) -> dict[str, str]:
    """
    Parse legend definitions such as:
      "A: Acidophil"
      "PC: proximal convoluted tubule; DC: distal convoluted tubule"
      "CM: Circular muscle  LM: Longitudinal muscle"
      "C: Capsule; S:Septa; V: Vessel"
    """
    mapping = {}
    # Remove leading slide code if glued to legend (e.g., "Pituitary gland (k-2-a) F: Follicle(cysts)")
    cleaned = re.sub(r"↑\s*:[^;]+(?:;|$)", " ", text)
    # Find all KEY: VALUE pairs
    pattern = re.compile(
        r"(?:^|[;\s])([A-Za-z][A-Za-z0-9()]{0,5}(?:\s*,\s*[A-Za-z][A-Za-z0-9()]{0,5})?)\s*[:：]\s*"
        r"([^;:：]+?)(?=(?:\s+[A-Za-z][A-Za-z0-9()]{0,5}\s*[:：])|;|$)"
    )
    for m in pattern.finditer(cleaned):
        raw_key = m.group(1).strip()
        raw_val = m.group(2).strip()
        # Filter out non-legend phrases like "Follicular cells: Simple cuboidal epithelium"
        if len(raw_key) > 12 or len(raw_val) < 2:
            continue
        # Remove trailing page number if glued
        raw_val = re.sub(r"\s+\d{1,2}\s*$", "", raw_val).strip()
        # Handle comma-separated keys like "SM(l), SM(c): different orientations of smooth muscle"
        keys = [k.strip() for k in raw_key.split(",") if k.strip()]
        for k in keys:
            if k.lower() in {"http", "https", "email", "e-mail", "ext"}:
                continue
            val_fixed = apply_typo_fixes(raw_val)
            # Capitalize first letter nicely
            if val_fixed and val_fixed[0].islower():
                val_fixed = val_fixed[0].upper() + val_fixed[1:]
            mapping[k] = val_fixed
            mapping[k.upper()] = val_fixed
    return mapping


def is_legend_block(item: dict) -> bool:
    t = item["text"]
    if re.search(r"(?:^|[;\s])[A-Za-z][A-Za-z0-9()]{0,5}\s*[:：]\s*[A-Za-z]", t):
        # Exception: "Follicular cells : Simple cuboidal epithelium" is a label on Endocrine P10
        if re.match(r"^[A-Z][a-z]{4,}\s+[a-z]+\s*[:：]", t):
            return False
        return True
    if t.startswith("*"):
        return True
    # Long explanatory bullet notes (e.g. "Early primary follicle - One layer - ...")
    if len(t) > 85 and t.count("-") >= 2:
        return True
    return False


def is_metadata_or_header_footer(item: dict) -> bool:
    t = item["text"].strip()
    low = t.lower()
    y_top = item["y"]
    y_bot = item["y"] + item["h"]

    # Pure page number
    if re.match(r"^\d{1,2}$", t) and (y_bot > 88 or y_top < 8):
        return True
    # Bulleted slide section titles (e.g. "•Testis", "•Rete testis")
    if t.startswith("•") or t.startswith(""):
        return True
    # URL
    if "http://" in low or "https://" in low or "goo.gl" in low:
        return True
    # Contains slide code or stain metadata
    if SLIDE_CODE_RE.search(t):
        return True
    if re.search(r"\b(?:h&e|he,\s*(?:human|monkey)|\(cs\)|\(ls\)|\(sect\)|post\s+menopause)\b", low):
        return True
    # Overview tag
    if low == "overview":
        return True
    # Top header band (organ/slide title)
    if y_top < 7.5 and (item["size"] >= 20 or len(t) >= 5):
        # Keep genuine labels that happen to be near top on full-bleed slides if small & short
        if re.search(
            r"\b(pituitary|thyroid|parathyroid|pineal|adrenal|ovary|oviduct|uterus|uterine|cervix|vagina|mammary|kidney|ureter|urinary\s+bladder|urethra|corpus\s+luteum|corpus\s+albicans|follicle|cortical\s+labyrinth|cortex|medulla|papilla)\b",
            low,
        ):
            # Careful: on Kidney P08/P16/P21, "Cortex" or "Medulla" or "Capsule" near top might be a title OR a label
            # If font size >= 24 or y_top < 4.5, it's definitely a slide header title
            if item["size"] >= 24 or y_top < 4.5:
                return True
    # Bottom footer band (organ name, slide info, schematic P/D letters)
    if y_top > 88.5:
        if len(t) <= 2 and t in {"P", "D"}:
            return True
        if re.search(
            r"\b(pituitary|thyroid|parathyroid|pineal|adrenal|ovary|oviduct|uterus|uterine|cervix|vagina|mammary|kidney|ureter|urinary\s+bladder|urethra|human|monkey|h&e)\b",
            low,
        ):
            return True
    # Schematic diagram P / D markers not in legend
    if t in {"P", "D"} and y_top > 60.0:
        return True
    # Subtitle right under top header like "or Follicular phase" / "or Progravid phase"
    if y_top < 12.0 and low.startswith("or "):
        return True
    return False


def detect_organ(all_items: list[dict], system_id: str) -> tuple[str, list[str]]:
    """Detect the organ shown on this slide from headers/footers first, then full slide text."""
    header_footer_text = " ".join(
        it["text"] for it in all_items if it["y"] < 14.0 or it["y"] > 84.0 or SLIDE_CODE_RE.search(it["text"])
    )
    all_text = " ".join(it["text"] for it in all_items)

    for source in (header_footer_text, all_text):
        for pat, organ, syns in ORGAN_PATTERNS:
            if re.search(pat, source, re.IGNORECASE):
                return organ, syns
    return "", []


def expand_label_answer(raw_text: str, page_legend: dict[str, str]) -> tuple[str, list[str]]:
    """Resolve abbreviation via per-page legend or global fallback, apply typo fixes, collect synonyms."""
    t = clean_whitespace(raw_text)
    # Handle slash abbreviations like "SS/ PsC"
    if "/" in t and len(t) <= 12:
        parts = [p.strip() for p in t.split("/") if p.strip()]
        expanded_parts = []
        for p in parts:
            exp = page_legend.get(p) or page_legend.get(p.upper()) or GLOBAL_ABBREVIATIONS.get(p) or p
            expanded_parts.append(exp)
        canonical = " / ".join(expanded_parts)
        syns = set(expanded_parts)
        for ep in expanded_parts:
            syns.update(lookup_synonyms(ep))
        syns.discard(canonical)
        return canonical, sorted(syns)

    # Direct legend lookup
    if t in page_legend:
        ans = page_legend[t]
    elif t.upper() in page_legend and len(t) <= 5:
        ans = page_legend[t.upper()]
    elif t in GLOBAL_ABBREVIATIONS:
        ans = GLOBAL_ABBREVIATIONS[t]
    else:
        ans = apply_typo_fixes(t)

    # Special cleanup: "Follicular cells : Simple cuboidal epithelium"
    if ":" in ans and not re.match(r"^[A-Za-z0-9]{1,4}\s*:", ans):
        left, right = [p.strip() for p in ans.split(":", 1)]
        syns = set(lookup_synonyms(left) + lookup_synonyms(right) + [right])
        syns.discard(left)
        return left, sorted(syns)

    # Capitalize first letter
    if ans and ans[0].islower():
        ans = ans[0].upper() + ans[1:]

    syns = lookup_synonyms(ans)
    return ans, syns


def pad_bbox(item: dict, is_hide: bool = False) -> dict:
    """Add protective padding so drop-shadows / text edges never peek out from solid masks."""
    pad_x = 1.0 if not is_hide else 1.2
    pad_y = 1.1 if not is_hide else 1.2
    x0 = max(0.0, item["x"] - pad_x)
    y0 = max(0.0, item["y"] - pad_y)
    x1 = min(100.0, item["x"] + item["w"] + pad_x)
    y1 = min(100.0, item["y"] + item["h"] + pad_y)
    return {
        "x": round(x0, 2),
        "y": round(y0, 2),
        "w": round(max(1.5, x1 - x0), 2),
        "h": round(max(2.0, y1 - y0), 2),
    }


def process_pdf(pdf_path: Path, slides_dir: Path, dpi: int = 160, skip_existing_images: bool = False) -> dict:
    doc = pymupdf.open(str(pdf_path))
    stem = pdf_path.stem
    system_id = slugify(stem)
    meta = SYSTEM_LABELS.get(system_id, {"name": stem, "zhName": stem})

    out_dir = slides_dir / system_id
    out_dir.mkdir(parents=True, exist_ok=True)

    slides = []
    for page_idx, page in enumerate(doc):
        page_num = page_idx + 1
        raw_lines = extract_raw_lines(page)
        if not is_slide_page(page, raw_lines):
            continue

        merged_items = merge_fragmented_lines(raw_lines)

        # Pass 1: Extract per-page legend definitions
        page_legend = {}
        for it in merged_items:
            if is_legend_block(it):
                page_legend.update(parse_legend_entries(it["text"]))

        # Pass 2: Detect organ name for organ-recognition questions
        organ, organ_syns = detect_organ(merged_items, system_id)

        # Pass 3: Classify each item into 'hide' or 'label'
        hide_masks = []
        label_candidates = []
        for it in merged_items:
            if is_legend_block(it) or is_metadata_or_header_footer(it):
                bbox = pad_bbox(it, is_hide=True)
                hide_masks.append({
                    "id": "",
                    "type": "hide",
                    "rawText": it["text"],
                    **bbox,
                })
            else:
                ans, syns = expand_label_answer(it["text"], page_legend)
                # Filter out stray single punctuation or arrows
                if not re.search(r"[A-Za-z]", ans):
                    continue
                bbox = pad_bbox(it, is_hide=False)
                label_candidates.append({
                    "id": "",
                    "type": "label",
                    "number": 0,
                    "rawText": it["text"],
                    "answer": ans,
                    "synonyms": syns,
                    **bbox,
                })

        # Sort labels in reading order (row bands of 12% height, then left-to-right)
        label_candidates.sort(key=lambda m: (int(m["y"] // 12), m["x"]))
        for idx, m in enumerate(label_candidates, start=1):
            m["number"] = idx
            m["id"] = f"{system_id}-p{page_num:02d}-m{idx}"

        for idx, m in enumerate(hide_masks, start=1):
            m["id"] = f"{system_id}-p{page_num:02d}-h{idx}"

        # Render page image as optimized WebP (capped at 1440px wide for fast loading)
        img_filename = f"p{page_num:02d}.webp"
        img_path = out_dir / img_filename
        from PIL import Image

        if skip_existing_images and img_path.exists():
            with Image.open(img_path) as im:
                img_w, img_h = im.size
        else:
            pix = page.get_pixmap(dpi=dpi, alpha=False)
            im = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            if im.width > 1440:
                new_h = max(1, round(im.height * (1440 / im.width)))
                im = im.resize((1440, new_h), Image.Resampling.LANCZOS)
            im.save(str(img_path), format="WEBP", quality=78, method=4)
            img_w, img_h = im.size

        rel_img = f"assets/slides/{system_id}/{img_filename}"
        slide_id = f"{system_id}-p{page_num:02d}"

        slides.append({
            "id": slide_id,
            "systemId": system_id,
            "pageNumber": page_num,
            "image": rel_img,
            "width": img_w,
            "height": img_h,
            "organ": organ,
            "organSynonyms": organ_syns,
            "included": True,
            "masks": label_candidates + hide_masks,
        })

    doc.close()
    return {
        "id": system_id,
        "name": meta["name"],
        "zhName": meta["zhName"],
        "sourcePdf": pdf_path.name,
        "slides": slides,
    }


def apply_overrides(data: dict, overrides_path: Path) -> int:
    if not overrides_path.exists():
        return 0
    try:
        overrides = json.loads(overrides_path.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"[WARN] Could not parse overrides.json: {exc}")
        return 0

    slide_overrides = overrides.get("slides", overrides) if isinstance(overrides, dict) else {}
    applied = 0
    for system in data["systems"]:
        for slide in system["slides"]:
            ov = slide_overrides.get(slide["id"])
            if isinstance(ov, dict):
                for key in ("organ", "organSynonyms", "included", "masks"):
                    if key in ov:
                        slide[key] = ov[key]
                applied += 1
    return applied


def main():
    parser = argparse.ArgumentParser(description="Build histology quiz data from lecture PDFs.")
    parser.add_argument("--input-dir", default=".", help="Directory containing lecture PDFs")
    parser.add_argument("--exclude", nargs="*", default=["考題形式"], help="PDF filename substrings to skip")
    parser.add_argument("--dpi", type=int, default=150, help="Render DPI for slide images")
    parser.add_argument("--skip-existing-images", action="store_true", help="Reuse already rendered slide WebPs")
    args = parser.parse_args()

    root = Path(args.input_dir).resolve()
    slides_dir = root / "public" / "assets" / "slides"
    public_data_dir = root / "public" / "data"
    data_dir = root / "data"
    slides_dir.mkdir(parents=True, exist_ok=True)
    public_data_dir.mkdir(parents=True, exist_ok=True)
    data_dir.mkdir(parents=True, exist_ok=True)

    pdf_files = sorted(
        p for p in root.glob("*.pdf")
        if not any(ex.lower() in p.name.lower() for ex in args.exclude)
    )

    if not pdf_files:
        print("[ERROR] No lecture PDF files found.")
        sys.exit(1)

    systems = []
    total_slides = 0
    total_labels = 0
    total_hides = 0

    for pdf_path in pdf_files:
        print(f"Processing: {pdf_path.name} ...")
        sys_data = process_pdf(pdf_path, slides_dir, dpi=args.dpi, skip_existing_images=args.skip_existing_images)
        systems.append(sys_data)
        s_count = len(sys_data["slides"])
        l_count = sum(1 for s in sys_data["slides"] for m in s["masks"] if m["type"] == "label")
        h_count = sum(1 for s in sys_data["slides"] for m in s["masks"] if m["type"] == "hide")
        total_slides += s_count
        total_labels += l_count
        total_hides += h_count
        print(f"  -> {s_count} slides, {l_count} numbered label masks, {h_count} hidden header/legend masks")

    quiz_data = {
        "version": 1,
        "systems": systems,
    }

    overrides_path = data_dir / "overrides.json"
    ov_count = apply_overrides(quiz_data, overrides_path)
    if ov_count:
        print(f"Applied manual overrides to {ov_count} slides from data/overrides.json")

    json_path = data_dir / "quiz-data.json"
    public_json_path = public_data_dir / "quiz-data.json"
    js_path = data_dir / "quiz-data.js"

    json_text = json.dumps(quiz_data, ensure_ascii=False, indent=2)
    json_path.write_text(json_text, encoding="utf-8")
    public_json_path.write_text(json_text, encoding="utf-8")
    js_path.write_text(f"window.HISTOLOGY_DATA = {json_text};\n", encoding="utf-8")

    print(f"\nDone! Generated {len(systems)} systems, {total_slides} slides, {total_labels} label masks, {total_hides} hide masks.")
    print(f"Saved: {public_json_path}")
    print(f"Saved: {json_path}")
    print(f"Saved: {js_path}")


if __name__ == "__main__":
    main()
