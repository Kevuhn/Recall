export type DrawTool = 'pencil' | 'eraser' | 'rect' | 'circle';
export type Tool = DrawTool | 'pan';

interface ShapeBase {
  id: string;
  color: string;
  strokeWidth: number;
}

export interface StrokeShape extends ShapeBase {
  type: 'pencil' | 'eraser';
  /** Flat list of coordinates: [x1, y1, x2, y2, ...]. */
  points: number[];
}

export interface RectShape extends ShapeBase {
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CircleShape extends ShapeBase {
  type: 'circle';
  x: number;
  y: number;
  radius: number;
}

export type Shape = StrokeShape | RectShape | CircleShape;

/** Stage transform on one client's screen (pixels). Never sent over the wire. */
export interface Camera {
  x: number;
  y: number;
  scale: number;
}

/**
 * The host's view in document coordinates, so it maps onto any screen size:
 * the document point at the centre of the screen and how much document width is visible.
 */
export interface View {
  centerX: number;
  centerY: number;
  width: number;
}

export interface User {
  id: string;
  username: string;
}

export type BackgroundKind = 'image' | 'pdf';

export interface PageBackground {
  kind: BackgroundKind;
  /** Same-origin URL of the uploaded file, e.g. /files/<id>.pdf */
  url: string;
  /** 1-based page number inside a PDF. */
  pageNumber?: number;
}

export interface Page {
  id: string;
  width: number;
  height: number;
  background?: PageBackground;
}

export interface RoomState {
  roomId: string;
  shapes: Shape[];
  pages: Page[];
  /** Null while the host is disconnected and their place is being held. */
  hostId: string | null;
  hostName: string | null;
  /** When true, only people who were already in the room can (re)join. */
  locked: boolean;
  /** Null until the host first moves their view. */
  view: View | null;
  users: User[];
  allowedDrawers: string[];
}

export interface UploadRequest {
  filename: string;
  contentType: string;
  size: number;
}

export interface UploadTarget {
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  /** URL to reference the file by once uploaded. */
  fileUrl: string;
}

export interface ImportDocumentRequest {
  fileUrl: string;
  kind: BackgroundKind;
  /** Page sizes in document units, in order. Length 1 for images. */
  pages: { width: number; height: number }[];
}

/** Acknowledgement callback result for requests that can fail. */
export type Ack<T = undefined> = { ok: true; data: T } | { ok: false; error: string };
