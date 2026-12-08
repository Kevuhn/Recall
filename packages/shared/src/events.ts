import type {
  Ack,
  CircleShape,
  ImportDocumentRequest,
  Page,
  RectShape,
  RoomState,
  Shape,
  UploadRequest,
  UploadTarget,
  User,
  View,
} from './types.js';

/** Events the browser sends. The server knows which room a socket is in, so only join carries a roomId. */
export interface ClientToServerEvents {
  /** sessionKey is a private random value that lets this person reclaim their place after a disconnect. */
  join_room: (data: { roomId: string; username: string; sessionKey: string }) => void;
  leave_room: () => void;

  draw_shape: (shape: Shape) => void;
  /** Resize the rect or circle being drawn. */
  update_shape: (shape: RectShape | CircleShape) => void;
  /** Append points to an in-progress pencil/eraser stroke. */
  extend_stroke: (data: { id: string; points: number[] }) => void;
  clear_canvas: () => void;
  undo: () => void;
  redo: () => void;

  update_view: (view: View) => void;
  toggle_draw_permission: (userId: string) => void;
  remove_user: (userId: string) => void;
  set_locked: (locked: boolean) => void;

  request_upload: (data: UploadRequest, ack: (res: Ack<UploadTarget>) => void) => void;
  import_document: (data: ImportDocumentRequest, ack: (res: Ack) => void) => void;
  add_blank_page: () => void;
  remove_page: (pageId: string) => void;
}

export interface ServerToClientEvents {
  room_state: (state: RoomState) => void;
  room_error: (message: string) => void;
  /** This connection was ended on purpose; the client must not rejoin by itself. */
  removed: (message: string) => void;

  new_shape: (shape: Shape) => void;
  shape_updated: (shape: Shape) => void;
  stroke_extended: (data: { id: string; points: number[] }) => void;
  /** A drawing was refused. `shape` is the server's version, or null if it isn't on the board. */
  draw_rejected: (data: { id: string; shape: Shape | null; message: string }) => void;
  /** Full shape list replaced (clear, undo, redo, page removal). */
  shapes_replaced: (shapes: Shape[]) => void;
  pages_updated: (pages: Page[]) => void;

  view_updated: (view: View) => void;
  room_users: (users: User[]) => void;
  host_changed: (data: { hostId: string | null; hostName: string | null }) => void;
  lock_changed: (locked: boolean) => void;
  permissions_updated: (allowedDrawers: string[]) => void;
}
