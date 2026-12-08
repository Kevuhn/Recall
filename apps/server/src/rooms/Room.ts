import { randomUUID } from 'node:crypto';
import {
  A4_HEIGHT,
  A4_WIDTH,
  DEFAULT_PAGE_COUNT,
  LIMITS,
  PAGE_GAP,
  layoutPages,
  shapeVerticalBounds,
  translateShapeY,
  type CircleShape,
  type ImportDocumentRequest,
  type Page,
  type RectShape,
  type RoomState,
  type Shape,
  type User,
  type View,
} from '@recall/shared';

export function blankPage(): Page {
  return { id: randomUUID(), width: A4_WIDTH, height: A4_HEIGHT };
}

export interface LeaveResult {
  /** Set when the host left and another user took over. */
  newHost?: User;
  /** True when nobody is left and nobody's place is being held, so the room should be discarded. */
  empty: boolean;
}

export type JoinResult =
  | { ok: true; /** Earlier connection of the same person, now replaced. */ replacedId?: string }
  | { ok: false; reason: 'locked' | 'removed' | 'full' };

/** 'ignored' = not allowed or stale; 'too_long' and 'full' = a limit was hit and the drawer should be told. */
export type DrawResult = 'ok' | 'ignored' | 'too_long' | 'full';

/** Drawing memory shared by every room, in coordinates (about 8 bytes each). */
export interface PointBudget {
  used: number;
  limit: number;
}

/** Rough memory cost of a shape beyond its points, in coordinates. */
const SHAPE_WEIGHT = 30;
/** Session keys remembered per room, so a stream of new keys can't grow it forever. */
const MAX_REMEMBERED_KEYS = 2_000;

function pointCount(shape: Shape | undefined): number {
  return shape && 'points' in shape ? shape.points.length : 0;
}

function remember(keys: Set<string>, key: string): void {
  keys.delete(key);
  keys.add(key);
  if (keys.size > MAX_REMEMBERED_KEYS) keys.delete(keys.values().next().value!);
}

/**
 * State and rules for one whiteboard room. Knows nothing about sockets:
 * every mutation returns whether it happened so handlers decide what to emit.
 */
export class Room {
  hostId: string | null = null;
  hostName: string | null = null;
  shapes: Shape[] = [];
  pages: Page[] = Array.from({ length: DEFAULT_PAGE_COUNT }, blankPage);
  view: View | null = null;
  users: User[] = [];
  locked = false;
  /** When the host's connection dropped, or null. Their place is held until expireHost(). */
  hostAwaySince: number | null = null;
  /** When the last person disconnected, or null. */
  emptySince: number | null = null;
  uploadCount = 0;
  uploadBytes = 0;

  /** Session keys identify people across reconnects. They are private: never put them in a snapshot or a log. */
  private keys = new Map<string, string>();
  private hostKey: string | null = null;
  private drawerKeys = new Set<string>();
  private admittedKeys = new Set<string>();
  private removedKeys = new Set<string>();
  private fileUrls = new Set<string>();

  /** The shape each user is currently drawing; the only one they may extend or resize. */
  private activeShapes = new Map<string, string>();
  /** Snapshots share shape objects with the board, so shapes are replaced and never mutated. */
  private undoStack: Shape[][] = [];
  private redoStack: Shape[][] = [];
  private points = 0;
  /** Points kept alive by the snapshot taken at the last clear. */
  private clearedPoints = 0;
  private charged = 0;

  constructor(
    readonly id: string,
    private readonly budget: PointBudget = { used: 0, limit: Infinity },
  ) {}

  get allowedDrawers(): string[] {
    return this.users.filter((u) => this.canDraw(u.id)).map((u) => u.id);
  }

  /** Coordinates currently on the board. */
  get size(): number {
    return this.points;
  }

  get isFull(): boolean {
    return this.users.length >= LIMITS.usersPerRoom;
  }

  isHost(userId: string): boolean {
    return this.hostId === userId;
  }

  canDraw(userId: string): boolean {
    const key = this.keys.get(userId);
    return key !== undefined && this.drawerKeys.has(key);
  }

  /** Adds a user. The first user becomes host; a returning key gets its host role and permission back. */
  join(user: User, sessionKey: string): JoinResult {
    if (this.removedKeys.has(sessionKey)) return { ok: false, reason: 'removed' };
    if (this.locked && !this.admittedKeys.has(sessionKey)) return { ok: false, reason: 'locked' };
    const previous = this.users.findIndex((u) => this.keys.get(u.id) === sessionKey);
    if (previous === -1 && this.isFull) return { ok: false, reason: 'full' };

    let replacedId: string | undefined;
    if (previous === -1) {
      this.users = [...this.users, user];
    } else {
      replacedId = this.users[previous]!.id;
      this.users = this.users.with(previous, user);
      this.keys.delete(replacedId);
      this.activeShapes.delete(replacedId);
    }
    this.keys.set(user.id, sessionKey);
    remember(this.admittedKeys, sessionKey);
    this.emptySince = null;
    if (this.hostKey === null || this.hostKey === sessionKey) this.setHost(user);
    return replacedId === undefined ? { ok: true } : { ok: true, replacedId };
  }

  /** The user chose to leave: a host hands over straight away. */
  leave(userId: string): LeaveResult {
    const wasHost = this.isHost(userId);
    const key = this.keys.get(userId);
    if (key !== undefined) this.drawerKeys.delete(key);
    this.dropUser(userId);
    if (wasHost) {
      this.hostKey = null;
      this.hostId = null;
      const newHost = this.promoteNext();
      if (newHost) return { newHost, empty: false };
    }
    return { empty: this.users.length === 0 && this.hostKey === null };
  }

  /** The connection dropped: keep the user's role and permission for when they return. */
  disconnect(userId: string): { hostAway: boolean } {
    const hostAway = this.isHost(userId);
    this.dropUser(userId);
    if (hostAway) {
      this.hostId = null;
      this.hostAwaySince = Date.now();
    }
    return { hostAway };
  }

  /** Gives up waiting for an absent host. Returns the new host if somebody is there to take over. */
  expireHost(): User | undefined {
    return this.hostId === null ? this.promoteNext() : undefined;
  }

  /** Host only. The removed person's key can't rejoin this room. */
  removeUser(requesterId: string, userId: string): boolean {
    const key = this.keys.get(userId);
    if (!this.isHost(requesterId) || userId === requesterId || key === undefined) return false;
    this.drawerKeys.delete(key);
    this.admittedKeys.delete(key);
    remember(this.removedKeys, key);
    this.dropUser(userId);
    return true;
  }

  setLocked(requesterId: string, locked: boolean): boolean {
    if (!this.isHost(requesterId) || this.locked === locked) return false;
    this.locked = locked;
    return true;
  }

  togglePermission(requesterId: string, userId: string): boolean {
    const key = this.keys.get(userId);
    if (!this.isHost(requesterId) || userId === this.hostId || key === undefined) return false;
    if (!this.drawerKeys.delete(key)) this.drawerKeys.add(key);
    return true;
  }

  setView(requesterId: string, view: View): boolean {
    if (!this.isHost(requesterId)) return false;
    this.view = view;
    return true;
  }

  addShape(userId: string, shape: Shape): DrawResult {
    if (!this.canDraw(userId)) return 'ignored';
    if (this.shapes.some((s) => s.id === shape.id)) return 'ignored';
    if (this.shapes.length >= LIMITS.shapesPerRoom || !this.fits(pointCount(shape))) return 'full';
    this.pushUndo();
    this.shapes.push(shape);
    this.activeShapes.set(userId, shape.id);
    this.points += pointCount(shape);
    this.settle();
    return 'ok';
  }

  updateShape(userId: string, shape: RectShape | CircleShape): boolean {
    const index = this.activeIndex(userId, shape.id);
    if (index === -1 || this.shapes[index]!.type !== shape.type) return false;
    this.shapes[index] = shape;
    return true;
  }

  extendStroke(userId: string, id: string, points: number[]): DrawResult {
    const index = this.activeIndex(userId, id);
    const shape = this.shapes[index];
    if (!shape || !('points' in shape)) return 'ignored';
    const tooLong = shape.points.length + points.length > LIMITS.pointsPerStroke;
    if (tooLong || !this.fits(points.length)) {
      // End the stroke, so the drawer is told once and not on every following message.
      this.activeShapes.delete(userId);
      return tooLong ? 'too_long' : 'full';
    }
    this.shapes[index] = { ...shape, points: [...shape.points, ...points] };
    this.points += points.length;
    this.settle();
    return 'ok';
  }

  /** Can be undone, but earlier steps can't: otherwise drawing and clearing in a loop would keep 50 full boards alive. */
  clear(userId: string): boolean {
    if (!this.canDraw(userId) || this.shapes.length === 0) return false;
    this.clearedPoints = this.points + this.shapes.length * SHAPE_WEIGHT;
    this.undoStack = [this.shapes];
    this.redoStack = [];
    this.shapes = [];
    this.recount();
    return true;
  }

  undo(userId: string): boolean {
    if (!this.canDraw(userId)) return false;
    const previous = this.undoStack.pop();
    if (!previous) return false;
    this.redoStack.push(this.shapes);
    this.shapes = previous;
    this.recount();
    return true;
  }

  redo(userId: string): boolean {
    if (!this.canDraw(userId)) return false;
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(this.shapes);
    this.shapes = next;
    this.recount();
    return true;
  }

  /** Records an upload link issued to this room. Only these files can be imported here. */
  addUpload(fileUrl: string): void {
    this.fileUrls.add(fileUrl);
  }

  /**
   * Adds imported pages. If the board is still the untouched blank default,
   * the imported pages replace it; otherwise they are appended at the end.
   */
  importDocument(userId: string, doc: ImportDocumentRequest): boolean {
    if (!this.canDraw(userId) || !this.fileUrls.has(doc.fileUrl)) return false;
    if (doc.fileUrl.endsWith('.pdf') !== (doc.kind === 'pdf')) return false;
    const replace = this.shapes.length === 0 && this.pages.every((p) => !p.background);
    const imported: Page[] = doc.pages.map((size, i) => ({
      id: randomUUID(),
      width: size.width,
      height: size.height,
      background: {
        kind: doc.kind,
        url: doc.fileUrl,
        ...(doc.kind === 'pdf' ? { pageNumber: i + 1 } : {}),
      },
    }));
    const next = replace ? imported : [...this.pages, ...imported];
    if (next.length > LIMITS.pagesPerRoom) return false;
    this.pages = next;
    return true;
  }

  addBlankPage(userId: string): boolean {
    if (!this.canDraw(userId) || this.pages.length >= LIMITS.pagesPerRoom) return false;
    this.pages = [...this.pages, blankPage()];
    return true;
  }

  /**
   * Removes a page (host only). Drawings that sit on it are deleted and
   * drawings below it move up so they stay on their own pages. Undo history
   * is reset because older snapshots use the previous page positions.
   */
  removePage(userId: string, pageId: string): boolean {
    if (!this.isHost(userId) || this.pages.length <= 1) return false;
    const layout = layoutPages(this.pages);
    const rect = layout.pages.find((r) => r.page.id === pageId);
    if (!rect) return false;

    const top = rect.y;
    const bottom = rect.y + rect.height;
    const shift = rect.height + PAGE_GAP;

    this.shapes = this.shapes
      .filter((shape) => {
        const b = shapeVerticalBounds(shape);
        const centre = (b.top + b.bottom) / 2;
        return centre < top || centre > bottom;
      })
      .map((shape) => (shapeVerticalBounds(shape).top > bottom ? translateShapeY(shape, -shift) : shape));
    this.pages = this.pages.filter((p) => p.id !== pageId);
    this.undoStack = [];
    this.redoStack = [];
    this.clearedPoints = 0;
    this.recount();
    return true;
  }

  snapshot(): RoomState {
    return {
      roomId: this.id,
      shapes: this.shapes,
      pages: this.pages,
      hostId: this.hostId,
      hostName: this.hostName,
      locked: this.locked,
      view: this.view,
      users: this.users,
      allowedDrawers: this.allowedDrawers,
    };
  }

  /** Returns this room's share of the drawing budget. Call when discarding the room. */
  dispose(): void {
    this.budget.used -= this.charged;
    this.charged = 0;
  }

  private setHost(user: User): void {
    const key = this.keys.get(user.id)!;
    this.hostKey = key;
    this.hostId = user.id;
    this.hostName = user.username;
    this.hostAwaySince = null;
    this.drawerKeys.add(key);
  }

  private promoteNext(): User | undefined {
    const next = this.users[0];
    if (next) this.setHost(next);
    return next;
  }

  private dropUser(userId: string): void {
    this.users = this.users.filter((u) => u.id !== userId);
    this.keys.delete(userId);
    this.activeShapes.delete(userId);
    if (this.users.length === 0) this.emptySince = Date.now();
  }

  /** Index of the shape if this user may draw and is currently drawing it, otherwise -1. */
  private activeIndex(userId: string, shapeId: string): number {
    if (!this.canDraw(userId) || this.activeShapes.get(userId) !== shapeId) return -1;
    return this.shapes.findLastIndex((s) => s.id === shapeId);
  }

  private fits(extra: number): boolean {
    return (
      this.points + extra <= LIMITS.pointsPerRoom && this.budget.used + extra + SHAPE_WEIGHT <= this.budget.limit
    );
  }

  private recount(): void {
    this.points = this.shapes.reduce((sum, shape) => sum + pointCount(shape), 0);
    this.settle();
  }

  private settle(): void {
    const weight = this.points + this.shapes.length * SHAPE_WEIGHT + this.clearedPoints;
    this.budget.used += weight - this.charged;
    this.charged = weight;
  }

  private pushUndo(): void {
    this.undoStack.push([...this.shapes]);
    if (this.undoStack.length > LIMITS.undoDepth) this.undoStack.shift();
    this.redoStack = [];
  }
}
