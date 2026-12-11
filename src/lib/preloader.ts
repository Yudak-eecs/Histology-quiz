const loadedUrls = new Set<string>();
const inflightUrls = new Map<string, Promise<void>>();

export function isImageCached(url: string): boolean {
  return loadedUrls.has(url);
}

export function markImageLoaded(url: string): void {
  if (url) loadedUrls.add(url);
}

export function preloadImage(url: string): Promise<void> {
  if (!url || loadedUrls.has(url)) return Promise.resolve();
  const existing = inflightUrls.get(url);
  if (existing) return existing;

  const promise = new Promise<void>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      loadedUrls.add(url);
      inflightUrls.delete(url);
      resolve();
    };
    img.onerror = () => {
      inflightUrls.delete(url);
      resolve();
    };
    img.src = url;
  });

  inflightUrls.set(url, promise);
  return promise;
}

export function preloadSlideUrls(urls: string[]): void {
  for (const url of urls) {
    if (url && !loadedUrls.has(url)) {
      void preloadImage(url);
    }
  }
}
