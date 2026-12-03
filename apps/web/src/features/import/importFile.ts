import {
  A4_HEIGHT,
  A4_WIDTH,
  LIMITS,
  isUploadContentType,
  type Ack,
  type ImportDocumentRequest,
  type UploadTarget,
} from '@recall/shared';
import { socket } from '../../lib/socket';
import { readImageSize } from './images';
import { readPdfPageSizes } from './pdfRenderer';

export const ACCEPTED_FILES = '.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp';

const SLIDESHOW = /\.(pptx?|key|odp)$/i;

export class ImportError extends Error {}

/**
 * Scales a page so portrait pages match A4 width and landscape pages (slides)
 * match A4 height-as-width, keeping the aspect ratio.
 */
export function fitPageSize(width: number, height: number): { width: number; height: number } {
  const target = width > height ? A4_HEIGHT : A4_WIDTH;
  const scale = target / width;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

async function emitWithAck<T>(send: (ack: (res: Ack<T>) => void) => void): Promise<T> {
  const res = await new Promise<Ack<T>>((resolve, reject) => {
    const timer = setTimeout(() => reject(new ImportError('The server did not respond. Try again.')), 15_000);
    send((r) => {
      clearTimeout(timer);
      resolve(r);
    });
  });
  if (!res.ok) throw new ImportError(res.error);
  return res.data;
}

/** Uploads a PDF or image and adds its pages to the current room. */
export async function importFile(file: File, onProgress: (message: string) => void): Promise<number> {
  if (SLIDESHOW.test(file.name)) {
    throw new ImportError('Slideshows can’t be imported directly. Use “Save as PDF” in PowerPoint, Keynote or Google Slides, then import the PDF.');
  }
  if (!isUploadContentType(file.type)) {
    throw new ImportError('Only PDF, PNG, JPEG and WebP files can be imported.');
  }
  if (file.size > LIMITS.uploadBytes) {
    throw new ImportError(`That file is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is ${LIMITS.uploadBytes / 1024 / 1024} MB.`);
  }

  onProgress('Reading file…');
  const kind = file.type === 'application/pdf' ? 'pdf' : 'image';
  let sizes: { width: number; height: number }[];
  try {
    sizes = kind === 'pdf' ? await readPdfPageSizes(await file.arrayBuffer()) : [await readImageSize(file)];
  } catch {
    throw new ImportError('That file could not be read. Is it a valid PDF or image?');
  }
  if (sizes.length > LIMITS.pagesPerImport) {
    throw new ImportError(`That PDF has ${sizes.length} pages; the limit is ${LIMITS.pagesPerImport}.`);
  }

  onProgress('Uploading…');
  const target = await emitWithAck<UploadTarget>((ack) =>
    socket.emit('request_upload', { filename: file.name, contentType: file.type, size: file.size }, ack),
  );
  const put = await fetch(target.uploadUrl, { method: target.method, headers: target.headers, body: file });
  if (!put.ok) throw new ImportError(`Upload failed (${put.status}).`);

  onProgress('Adding pages…');
  const request: ImportDocumentRequest = {
    fileUrl: target.fileUrl,
    kind,
    pages: sizes.map((s) => fitPageSize(s.width, s.height)),
  };
  await emitWithAck<undefined>((ack) => socket.emit('import_document', request, ack));
  return sizes.length;
}
