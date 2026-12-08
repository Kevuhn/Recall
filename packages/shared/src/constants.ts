/** A4 portrait at 96 DPI (~210mm x 297mm). */
export const A4_WIDTH = 794;
export const A4_HEIGHT = 1123;

/** Vertical space between stacked pages, in document units. */
export const PAGE_GAP = 32;

/** Number of blank A4 pages a new room starts with. */
export const DEFAULT_PAGE_COUNT = 3;

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 5;

export const LIMITS = {
  usernameLength: 32,
  roomIdLength: 64,
  shapesPerRoom: 10_000,
  /** Flat [x1, y1, x2, y2, ...] array length for a single stroke. */
  pointsPerStroke: 20_000,
  /** Most coordinates one draw_shape or extend_stroke message may carry. */
  pointsPerMessage: 2_000,
  /** Coordinates on one board, about 8 MB of server memory. */
  pointsPerRoom: 1_000_000,
  pagesPerRoom: 200,
  pagesPerImport: 150,
  undoDepth: 50,
  usersPerRoom: 100,
  sessionKeyLength: 64,
  uploadBytes: 20 * 1024 * 1024,
} as const;

export const UPLOAD_CONTENT_TYPES = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
} as const;

export type UploadContentType = keyof typeof UPLOAD_CONTENT_TYPES;

export function isUploadContentType(value: string): value is UploadContentType {
  return Object.hasOwn(UPLOAD_CONTENT_TYPES, value);
}
