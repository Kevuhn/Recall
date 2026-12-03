const images = new Map<string, Promise<HTMLImageElement>>();

/** Loads (and caches) an image by URL. */
export function loadImage(url: string): Promise<HTMLImageElement> {
  let img = images.get(url);
  if (!img) {
    img = new Promise((resolve, reject) => {
      const el = new Image();
      el.decoding = 'async';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Could not load ${url}`));
      el.src = url;
    });
    img.catch(() => images.delete(url));
    images.set(url, img);
  }
  return img;
}

/** Natural size of a local image file, read before uploading. */
export async function readImageSize(file: File): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}
