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
  type ImportDocumentRequest,
  type Page,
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
  /** True when nobody is left and the room should be discarded. */
  empty: boolean;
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
  private drawers = new Set<string>();
  private undoStack: Shape[][] = [];
  private redoStack: Shape[][] = [];

  constructor(readonly id: string) {}

  get allowedDrawers(): string[] {
    return [...this.drawers];
  }

  get isFull(): boolean {
    return this.users.length >= LIMITS.usersPerRoom;
  }

  isHost(userId: string): boolean {
    return this.hostId === userId;
  }

  canDraw(userId: string): boolean {
    return this.drawers.has(userId);
  }

  /** Adds a user. The first user (or first after the host left) becomes host. */
  join(user: User): { becameHost: boolean } {
    this.users = this.users.filter((u) => u.id !== user.id);
    this.users.push(user);
    if (!this.hostId) {
      this.setHost(user);
      return { becameHost: true };
    }
    return { becameHost: false };
  }

  leave(userId: string): LeaveResult {
    this.users = this.users.filter((u) => u.id !== userId);
    this.drawers.delete(userId);
    if (this.users.length === 0) return { empty: true };
    if (this.hostId === userId) {
      const next = this.users[0]!;
      this.setHost(next);
      return { newHost: next, empty: false };
    }
    return { empty: false };
  }

  togglePermission(requesterId: string, userId: string): boolean {
    if (!this.isHost(requesterId) || userId === this.hostId) return false;
    if (!this.users.some((u) => u.id === userId)) return false;
    if (this.drawers.has(userId)) this.drawers.delete(userId);
    else this.drawers.add(userId);
    return true;
  }

  setView(requesterId: string, view: View): boolean {
    if (!this.isHost(requesterId)) return false;
    this.view = view;
    return true;
  }

  addShape(userId: string, shape: Shape): boolean {
    if (!this.canDraw(userId)) return false;
    if (this.shapes.length >= LIMITS.shapesPerRoom) return false;
    if (this.shapes.some((s) => s.id === shape.id)) return false;
    this.pushUndo();
    this.shapes.push(shape);
    return true;
  }

  updateShape(userId: string, shape: Shape): boolean {
    if (!this.canDraw(userId)) return false;
    const index = this.shapes.findIndex((s) => s.id === shape.id);
    if (index === -1 || this.shapes[index]!.type !== shape.type) return false;
    this.shapes[index] = shape;
    return true;
  }

  extendStroke(userId: string, id: string, points: number[]): boolean {
    if (!this.canDraw(userId)) return false;
    const shape = this.shapes.find((s) => s.id === id);
    if (!shape || (shape.type !== 'pencil' && shape.type !== 'eraser')) return false;
    if (shape.points.length + points.length > LIMITS.pointsPerStroke) return false;
    shape.points.push(...points);
    return true;
  }

  clear(userId: string): boolean {
    if (!this.canDraw(userId) || this.shapes.length === 0) return false;
    this.pushUndo();
    this.shapes = [];
    return true;
  }

  undo(userId: string): boolean {
    if (!this.canDraw(userId)) return false;
    const previous = this.undoStack.pop();
    if (!previous) return false;
    this.redoStack.push(this.shapes);
    this.shapes = previous;
    return true;
  }

  redo(userId: string): boolean {
    if (!this.canDraw(userId)) return false;
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(this.shapes);
    this.shapes = next;
    return true;
  }

  /**
   * Adds imported pages. If the board is still the untouched blank default,
   * the imported pages replace it; otherwise they are appended at the end.
   */
  importDocument(userId: string, doc: ImportDocumentRequest): boolean {
    if (!this.canDraw(userId)) return false;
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
    return true;
  }

  snapshot(): RoomState {
    return {
      roomId: this.id,
      shapes: this.shapes,
      pages: this.pages,
      hostId: this.hostId,
      hostName: this.hostName,
      view: this.view,
      users: this.users,
      allowedDrawers: this.allowedDrawers,
    };
  }

  private setHost(user: User): void {
    this.hostId = user.id;
    this.hostName = user.username;
    this.drawers.add(user.id);
  }

  private pushUndo(): void {
    this.undoStack.push(structuredClone(this.shapes));
    if (this.undoStack.length > LIMITS.undoDepth) this.undoStack.shift();
    this.redoStack = [];
  }
}
