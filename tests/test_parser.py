import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import build_quiz_data as builder


class TestGeneratedQuizData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.json_path = ROOT / "data" / "quiz-data.json"
        cls.js_path = ROOT / "data" / "quiz-data.js"
        cls.data = json.loads(cls.json_path.read_text(encoding="utf-8"))

    def test_files_exist_and_js_wrapper_valid(self):
        self.assertTrue(self.json_path.exists())
        self.assertTrue(self.js_path.exists())
        js_text = self.js_path.read_text(encoding="utf-8")
        self.assertTrue(js_text.startswith("window.HISTOLOGY_DATA = "))

    def test_expected_systems_and_exam_pdf_excluded(self):
        sys_ids = [s["id"] for s in self.data["systems"]]
        self.assertIn("endocrine", sys_ids)
        self.assertIn("female-reproductive", sys_ids)
        self.assertIn("male-reproductive", sys_ids)
        self.assertIn("urinary-system", sys_ids)
        for s in self.data["systems"]:
            self.assertNotIn("考題形式", s["sourcePdf"])

    def test_all_slide_images_exist_and_masks_valid(self):
        total_slides = 0
        for sys_obj in self.data["systems"]:
            for slide in sys_obj["slides"]:
                total_slides += 1
                img_file = ROOT / "public" / slide["image"]
                self.assertTrue(slide["image"].endswith(".webp"), f"Expected .webp image: {slide['image']}")
                self.assertTrue(img_file.exists(), f"Missing image: {img_file}")
                self.assertGreater(img_file.stat().st_size, 3000)

                label_nums = []
                for m in slide["masks"]:
                    self.assertGreaterEqual(m["x"], 0.0)
                    self.assertGreaterEqual(m["y"], 0.0)
                    self.assertLessEqual(m["x"] + m["w"], 100.05)
                    self.assertLessEqual(m["y"] + m["h"], 100.05)
                    self.assertGreater(m["w"], 0.0)
                    self.assertGreater(m["h"], 0.0)
                    if m["type"] == "label":
                        label_nums.append(m["number"])
                        self.assertTrue(m["answer"].strip(), f"Empty label answer on {slide['id']}")

                self.assertEqual(label_nums, list(range(1, len(label_nums) + 1)), f"Non-sequential labels on {slide['id']}")
        self.assertGreaterEqual(total_slides, 65)

    def test_legend_expansion_and_typo_cleanup(self):
        slides_by_id = {
            sl["id"]: sl
            for sys_obj in self.data["systems"]
            for sl in sys_obj["slides"]
        }

        # Endocrine P07 legend expansion (A/B/C -> Acidophil/Basophil/Chromophobe)
        endo_p7 = slides_by_id["endocrine-p07"]
        p7_ans = {m["answer"] for m in endo_p7["masks"] if m["type"] == "label"}
        self.assertIn("Acidophil", p7_ans)
        self.assertIn("Basophil", p7_ans)
        self.assertIn("Chromophobe", p7_ans)

        # Urinary P13 legend expansion (PC/DC/pBC/U)
        uri_p13 = slides_by_id["urinary-system-p13"]
        p13_ans = {m["answer"] for m in uri_p13["masks"] if m["type"] == "label"}
        self.assertIn("Proximal convoluted tubule", p13_ans)
        self.assertIn("Distal convoluted tubule", p13_ans)
        self.assertIn("Parietal layer of Bowman's capsule", p13_ans)
        self.assertIn("Urinary space", p13_ans)

        # Female Reproductive P30 typo fix (Nobothian -> Nabothian)
        fem_p30 = slides_by_id["female-reproductive-p30"]
        p30_ans = {m["answer"] for m in fem_p30["masks"] if m["type"] == "label"}
        self.assertIn("Nabothian cyst", p30_ans)

        # Female Reproductive P34 spacing & typo fix (Laminal propria -> Lamina propria)
        fem_p34 = slides_by_id["female-reproductive-p34"]
        p34_ans = {m["answer"] for m in fem_p34["masks"] if m["type"] == "label"}
        self.assertIn("Lamina propria", p34_ans)

        # Urinary P07 spacing fix (no "Medullaryray" or "Corticallabyrinth")
        uri_p07 = slides_by_id["urinary-system-p07"]
        p07_ans = {m["answer"] for m in uri_p07["masks"] if m["type"] == "label"}
        self.assertIn("Medullary ray", p07_ans)
        self.assertIn("Cortical labyrinth", p07_ans)

    def test_apply_overrides_preserves_manual_edits(self):
        sample = json.loads(json.dumps(self.data))
        with tempfile.TemporaryDirectory() as tmpdir:
            ov_path = Path(tmpdir) / "overrides.json"
            ov_payload = {
                "slides": {
                    "endocrine-p04": {
                        "organ": "Custom Pituitary",
                        "included": False,
                    }
                }
            }
            ov_path.write_text(json.dumps(ov_payload), encoding="utf-8")
            applied = builder.apply_overrides(sample, ov_path)
            self.assertEqual(applied, 1)
            endo_p4 = next(
                sl for s in sample["systems"] if s["id"] == "endocrine"
                for sl in s["slides"] if sl["id"] == "endocrine-p04"
            )
            self.assertEqual(endo_p4["organ"], "Custom Pituitary")
            self.assertFalse(endo_p4["included"])


if __name__ == "__main__":
    unittest.main()
