import type {
  Ack,
  ImportDocumentRequest,
  Page,
  RoomState,
  Shape,
  UploadRequest,
  UploadTarget,
  User,
  View,
} from './types.js';

/** Events the browser sends. The server knows which room a socket is in, so only join carries a roomId. */
export interface ClientToServerEvents {
  join_room: (data: { roomId: string; username: string }) => void;
  leave_room: () => void;

  draw_shape: (shape: Shape) => void;
  /** Replace a shape (used for rect/circle resizing). */
  update_shape: (shape: Shape) => void;
  /** Append points to an in-progress pencil/eraser stroke. */
  extend_stroke: (data: { id: string; points: number[] }) => void;
  clear_canvas: () => void;
  undo: () => void;
  redo: () => void;

  update_view: (view: View) => void;
  toggle_draw_permission: (userId: string) => void;

  request_upload: (data: UploadRequest, ack: (res: Ack<UploadTarget>) => void) => void;
  import_document: (data: ImportDocumentRequest, ack: (res: Ack) => void) => void;
  add_blank_page: () => void;
  remove_page: (pageId: string) => void;
}

export interface ServerToClientEvents {
  room_state: (state: RoomState) => void;
  room_error: (message: string) => void;

  new_shape: (shape: Shape) => void;
  shape_updated: (shape: Shape) => void;
  stroke_extended: (data: { id: string; points: number[] }) => void;
  /** Full shape list replaced (clear, undo, redo, page removal). */
  shapes_replaced: (shapes: Shape[]) => void;
  pages_updated: (pages: Page[]) => void;

  view_updated: (view: View) => void;
  room_users: (users: User[]) => void;
  host_changed: (data: { hostId: string; hostName: string }) => void;
  permissions_updated: (allowedDrawers: string[]) => void;
}
