import { MAX_ZOOM, MIN_ZOOM, type Camera, type View } from '@recall/shared';

export interface Size {
  width: number;
  height: number;
}

/** Screen pixels kept around the paper when panned to an edge. */
const MARGIN = 24;

/**
 * Keeps the paper on screen: limits zoom, centres the document when it is
 * smaller than the viewport, and stops panning past its edges.
 */
export function clampCamera(cam: Camera, viewport: Size, doc: Size): Camera {
  if (viewport.width <= 0 || viewport.height <= 0 || doc.width <= 0 || doc.height <= 0) return cam;

  const fitWidth = (viewport.width - MARGIN * 2) / doc.width;
  const fitHeight = (viewport.height - MARGIN * 2) / doc.height;
  const minScale = Math.min(1, fitWidth, Math.max(MIN_ZOOM, fitHeight));
  const scale = Math.min(MAX_ZOOM, Math.max(minScale, cam.scale));

  const axis = (pos: number, viewportLen: number, docLen: number) => {
    const scaled = docLen * scale;
    if (scaled + MARGIN * 2 <= viewportLen) return (viewportLen - scaled) / 2;
    return Math.min(MARGIN, Math.max(viewportLen - scaled - MARGIN, pos));
  };

  return { x: axis(cam.x, viewport.width, doc.width), y: axis(cam.y, viewport.height, doc.height), scale };
}

/** Starting camera: document fitted to width (never above 100%), top of the first page. */
export function initialCamera(viewport: Size, doc: Size): Camera {
  const scale = Math.min(1, (viewport.width - MARGIN * 2) / doc.width);
  return clampCamera({ x: 0, y: MARGIN, scale }, viewport, doc);
}

/** Converts this screen's camera into a screen-size-independent view. */
export function cameraToView(cam: Camera, viewport: Size): View {
  return {
    centerX: (viewport.width / 2 - cam.x) / cam.scale,
    centerY: (viewport.height / 2 - cam.y) / cam.scale,
    width: viewport.width / cam.scale,
  };
}

/** Converts a shared view into a camera for this screen, showing the same document width. */
export function viewToCamera(view: View, viewport: Size): Camera {
  const scale = viewport.width / view.width;
  return {
    x: viewport.width / 2 - view.centerX * scale,
    y: viewport.height / 2 - view.centerY * scale,
    scale,
  };
}

/** Zooms by a factor while keeping the screen point `anchor` fixed. */
export function zoomAt(cam: Camera, anchor: { x: number; y: number }, factor: number): Camera {
  const scale = cam.scale * factor;
  const docX = (anchor.x - cam.x) / cam.scale;
  const docY = (anchor.y - cam.y) / cam.scale;
  return { x: anchor.x - docX * scale, y: anchor.y - docY * scale, scale };
}
