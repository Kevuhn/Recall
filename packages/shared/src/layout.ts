import { PAGE_GAP } from './constants.js';
import type { Page, Shape } from './types.js';

export interface PageRect {
  page: Page;
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DocumentLayout {
  pages: PageRect[];
  width: number;
  height: number;
}

/**
 * Pages are stacked top to bottom, left-aligned at x = 0, so adding a wider
 * page never moves existing pages (or the drawings on them) sideways.
 */
export function layoutPages(pages: Page[]): DocumentLayout {
  const width = pages.reduce((max, p) => Math.max(max, p.width), 0);
  let y = 0;
  const rects = pages.map((page, index) => {
    const rect: PageRect = {
      page,
      index,
      x: 0,
      y,
      width: page.width,
      height: page.height,
    };
    y += page.height + PAGE_GAP;
    return rect;
  });
  const height = rects.length > 0 ? y - PAGE_GAP : 0;
  return { pages: rects, width, height };
}

/** Returns the page under a point, if any. */
export function pageAt(layout: DocumentLayout, x: number, y: number): PageRect | undefined {
  return layout.pages.find(
    (r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height,
  );
}

/** Vertical extent of a shape in document units. */
export function shapeVerticalBounds(shape: Shape): { top: number; bottom: number } {
  switch (shape.type) {
    case 'pencil':
    case 'eraser': {
      let top = Infinity;
      let bottom = -Infinity;
      for (let i = 1; i < shape.points.length; i += 2) {
        const y = shape.points[i]!;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
      return Number.isFinite(top) ? { top, bottom } : { top: 0, bottom: 0 };
    }
    case 'rect':
      return {
        top: Math.min(shape.y, shape.y + shape.height),
        bottom: Math.max(shape.y, shape.y + shape.height),
      };
    case 'circle':
      return { top: shape.y - shape.radius, bottom: shape.y + shape.radius };
  }
}

/** Moves a shape vertically by dy. */
export function translateShapeY(shape: Shape, dy: number): Shape {
  switch (shape.type) {
    case 'pencil':
    case 'eraser':
      return { ...shape, points: shape.points.map((v, i) => (i % 2 === 1 ? v + dy : v)) };
    case 'rect':
    case 'circle':
      return { ...shape, y: shape.y + dy };
  }
}
