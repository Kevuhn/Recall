import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

const documents = new Map<string, Promise<PDFDocumentProxy>>();

function loadDocument(url: string): Promise<PDFDocumentProxy> {
  let doc = documents.get(url);
  if (!doc) {
    doc = getDocument({ url }).promise;
    doc.catch(() => documents.delete(url));
    documents.set(url, doc);
  }
  return doc;
}

/** Page sizes (in PDF points) of a local file, read before uploading. */
export async function readPdfPageSizes(data: ArrayBuffer): Promise<{ width: number; height: number }[]> {
  // pdf.js takes ownership of the buffer, so hand it a copy.
  const task = getDocument({ data: new Uint8Array(data.slice(0)) });
  const doc = await task.promise;
  try {
    const sizes = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { width, height } = page.getViewport({ scale: 1 });
      sizes.push({ width, height });
    }
    return sizes;
  } finally {
    void task.destroy();
  }
}

/** Small LRU of rendered pages: each A4 page at 2x is ~14 MB of pixels. */
const MAX_CACHED_PAGES = 12;
const rendered = new Map<string, Promise<HTMLCanvasElement>>();

/**
 * Renders one PDF page to a canvas `width` document units wide, at
 * `pixelRatio` canvas pixels per unit.
 */
export function renderPdfPage(url: string, pageNumber: number, width: number, pixelRatio: number): Promise<HTMLCanvasElement> {
  const key = `${url}#${pageNumber}@${width}x${pixelRatio}`;
  const hit = rendered.get(key);
  if (hit) {
    rendered.delete(key);
    rendered.set(key, hit);
    return hit;
  }

  const job = (async () => {
    const doc = await loadDocument(url);
    const page = await doc.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: (width / base.width) * pixelRatio });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    return canvas;
  })();
  job.catch(() => rendered.delete(key));

  rendered.set(key, job);
  while (rendered.size > MAX_CACHED_PAGES) {
    const oldest = rendered.keys().next().value;
    if (oldest === undefined) break;
    rendered.delete(oldest);
  }
  return job;
}
