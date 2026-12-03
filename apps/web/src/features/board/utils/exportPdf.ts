import type Konva from 'konva';
import type { DocumentLayout } from '@recall/shared';
import { loadBackground } from './backgrounds';

const PIXEL_RATIO = 2;

/**
 * Saves every page as a PDF page: white paper, the imported background
 * (rendered fresh, since off-screen pages are not loaded), then the ink.
 */
export async function exportPdf(stage: Konva.Stage, inkLayer: Konva.Layer, layout: DocumentLayout, filename: string) {
  const { jsPDF } = await import('jspdf');

  const oldPos = stage.position();
  const oldScale = stage.scaleX();
  stage.position({ x: 0, y: 0 });
  stage.scale({ x: 1, y: 1 });

  try {
    let pdf: InstanceType<typeof jsPDF> | null = null;
    for (const rect of layout.pages) {
      const orientation = rect.width > rect.height ? 'l' : 'p';
      const format: [number, number] = [rect.width, rect.height];
      if (!pdf) pdf = new jsPDF({ orientation, unit: 'px', format, hotfixes: ['px_scaling'] });
      else pdf.addPage(format, orientation);

      const canvas = document.createElement('canvas');
      canvas.width = rect.width * PIXEL_RATIO;
      canvas.height = rect.height * PIXEL_RATIO;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas not supported');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const bg = rect.page.background;
      if (bg) {
        try {
          const image = await loadBackground(bg, rect.width, PIXEL_RATIO);
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        } catch {
          // Export the ink even if a background fails to load.
        }
      }

      const ink = inkLayer.toCanvas({
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        pixelRatio: PIXEL_RATIO,
      });
      ctx.drawImage(ink, 0, 0);

      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, rect.width, rect.height);
    }
    pdf?.save(filename);
  } finally {
    stage.position(oldPos);
    stage.scale({ x: oldScale, y: oldScale });
    stage.batchDraw();
  }
}
