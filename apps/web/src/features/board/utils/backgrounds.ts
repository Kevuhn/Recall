import type { PageBackground } from '@recall/shared';
import { loadImage } from '../../import/images';
import { renderPdfPage } from '../../import/pdfRenderer';

/**
 * Returns a drawable for a page background, sized for `width` document units
 * at `pixelRatio`. Images are returned as-is; PDF pages are rasterised.
 */
export function loadBackground(
  bg: PageBackground,
  width: number,
  pixelRatio: number,
): Promise<HTMLImageElement | HTMLCanvasElement> {
  return bg.kind === 'image' ? loadImage(bg.url) : renderPdfPage(bg.url, bg.pageNumber ?? 1, width, pixelRatio);
}
