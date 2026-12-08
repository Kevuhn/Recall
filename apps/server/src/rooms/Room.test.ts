import { describe, expect, it } from 'vitest';
import { A4_HEIGHT, LIMITS, PAGE_GAP, type Shape } from '@recall/shared';
import { EMPTY_ROOM_HOLD_MS, HOST_GRACE_MS } from '../security/limits.js';
import { Room } from './Room.js';
import { RoomStore } from './RoomStore.js';
import { shapeSchema, importDocumentSchema, parse, resizeSchema } from '../socket/validate.js';

const host = { id: 'host', username: 'Teacher' };
const student = { id: 'student', username: 'Sam' };

function stroke(id: string, y: number): Shape {
  return { id, type: 'pencil', color: '#000000', strokeWidth: 3, points: [10, y, 20, y + 5] };
}

function roomWithHostAndStudent(): Room {
  const room = new Room('r1');
  room.join(host, 'host-key');
  room.join(student, 'student-key');
  room.addUpload('/files/00000000-0000-0000-0000-000000000000.pdf');
  return room;
}

describe('Room membership', () => {
  it('makes the first user host and a drawer', () => {
    const room = roomWithHostAndStudent();
    expect(room.hostId).toBe('host');
    expect(room.canDraw('host')).toBe(true);
    expect(room.canDraw('student')).toBe(false);
  });

  it('hands host to the next user when the host leaves', () => {
    const room = roomWithHostAndStudent();
    const result = room.leave('host');
    expect(result).toEqual({ newHost: student, empty: false });
    expect(room.hostId).toBe('student');
    expect(room.canDraw('student')).toBe(true);
  });

  it('reports empty when the last user leaves', () => {
    const room = new Room('r');
    room.join(host, 'host-key');
    expect(room.leave('host').empty).toBe(true);
  });
});

describe('returning after a disconnect', () => {
  it('holds the host role and gives it back to the same key only', () => {
    const room = roomWithHostAndStudent();
    expect(room.disconnect('host').hostAway).toBe(true);
    expect(room.hostId).toBeNull();

    room.join({ id: 'impostor', username: 'Teacher' }, 'other-key');
    expect(room.hostId).toBeNull();
    expect(room.canDraw('impostor')).toBe(false);

    room.join({ id: 'host-2', username: 'Teacher' }, 'host-key');
    expect(room.hostId).toBe('host-2');
    expect(room.canDraw('host-2')).toBe(true);
  });

  it('replaces the old connection when the same key joins twice', () => {
    const room = roomWithHostAndStudent();
    expect(room.join({ id: 'host-2', username: 'Teacher' }, 'host-key')).toEqual({ ok: true, replacedId: 'host' });
    expect(room.users.map((u) => u.id)).toEqual(['host-2', 'student']);
    expect(room.canDraw('host')).toBe(false);
    // The late disconnect of the old socket must not disturb the new one.
    expect(room.disconnect('host').hostAway).toBe(false);
    expect(room.hostId).toBe('host-2');
  });

  it('gives drawing permission back', () => {
    const room = roomWithHostAndStudent();
    room.togglePermission('host', 'student');
    room.disconnect('student');
    expect(room.allowedDrawers).toEqual(['host']);
    room.join({ id: 'student-2', username: 'Sam' }, 'student-key');
    expect(room.canDraw('student-2')).toBe(true);
  });

  it('never exposes session keys in the snapshot', () => {
    expect(JSON.stringify(roomWithHostAndStudent().snapshot())).not.toContain('-key');
  });

  it('promotes someone after the grace period and discards empty rooms later', () => {
    const store = new RoomStore();
    const room = store.create('r');
    room.join(host, 'host-key');
    room.join(student, 'student-key');
    room.disconnect('host');
    const away = room.hostAwaySince!;
    expect(store.sweep(away + HOST_GRACE_MS - 1)).toEqual([]);
    expect(store.sweep(away + HOST_GRACE_MS)).toEqual([{ room, newHost: student }]);
    expect(room.hostId).toBe('student');

    room.disconnect('student');
    const empty = room.emptySince!;
    store.sweep(empty + EMPTY_ROOM_HOLD_MS - 1);
    expect(store.size).toBe(1);
    store.sweep(empty + EMPTY_ROOM_HOLD_MS);
    expect(store.size).toBe(0);
  });
});

describe('lock and remove', () => {
  it('a locked room admits only people who were already in it', () => {
    const room = roomWithHostAndStudent();
    expect(room.setLocked('student', true)).toBe(false);
    expect(room.setLocked('host', true)).toBe(true);
    expect(room.join({ id: 'x', username: 'X' }, 'new-key')).toEqual({ ok: false, reason: 'locked' });
    room.disconnect('student');
    expect(room.join({ id: 'student-2', username: 'Sam' }, 'student-key').ok).toBe(true);
  });

  it('only the host removes people, and their key stays out', () => {
    const room = roomWithHostAndStudent();
    expect(room.removeUser('student', 'host')).toBe(false);
    expect(room.removeUser('host', 'host')).toBe(false);
    expect(room.removeUser('host', 'student')).toBe(true);
    expect(room.users.map((u) => u.id)).toEqual(['host']);
    expect(room.join({ id: 'student-2', username: 'New name' }, 'student-key')).toEqual({ ok: false, reason: 'removed' });
  });
});

describe('memory limits', () => {
  const chunk = Array.from({ length: 2_000 }, () => 1);

  function fill(room: Room, prefix: string): void {
    for (let n = 0; ; n++) {
      const id = `${prefix}${n}`;
      if (room.addShape('host', { ...stroke(id, 1), points: [] } as Shape) !== 'ok') return;
      for (let i = 0; i < 10; i++) if (room.extendStroke('host', id, chunk) !== 'ok') return;
    }
  }

  it('stops at the room limit and reports it once per stroke', () => {
    const room = roomWithHostAndStudent();
    fill(room, 's');
    expect(room.size).toBe(LIMITS.pointsPerRoom);
    room.addShape('host', { ...stroke('last', 1), points: [] } as Shape);
    expect(room.extendStroke('host', 'last', [1, 1])).toBe('full');
    expect(room.extendStroke('host', 'last', [1, 1])).toBe('ignored');
  });

  it('limits a single stroke', () => {
    const room = roomWithHostAndStudent();
    room.addShape('host', { ...stroke('a', 1), points: [] } as Shape);
    for (let i = 0; i < 10; i++) expect(room.extendStroke('host', 'a', chunk)).toBe('ok');
    expect(room.extendStroke('host', 'a', [1, 1])).toBe('too_long');
  });

  it('shares one budget between rooms, counts cleared boards and gives it back', () => {
    const budget = { used: 0, limit: 50_000 };
    const a = new Room('a', budget);
    a.join(host, 'host-key');
    fill(a, 'a');
    expect(budget.used).toBeGreaterThan(45_000);
    a.clear('host');
    expect(budget.used).toBeGreaterThan(45_000);

    const b = new Room('b', budget);
    b.join(host, 'host-key');
    fill(b, 'b');
    expect(budget.used).toBeLessThanOrEqual(budget.limit);
    a.dispose();
    b.dispose();
    expect(budget.used).toBe(0);
  });

  it('only lets people change the shape they are drawing', () => {
    const room = roomWithHostAndStudent();
    room.togglePermission('host', 'student');
    room.addShape('host', stroke('a', 10));
    expect(room.extendStroke('student', 'a', [1, 1])).toBe('ignored');
    room.addShape('host', stroke('b', 10));
    expect(room.extendStroke('host', 'a', [1, 1])).toBe('ignored');
    expect(room.extendStroke('host', 'b', [1, 1])).toBe('ok');
  });
});

describe('permissions', () => {
  it('lets only the host toggle drawing permission', () => {
    const room = roomWithHostAndStudent();
    expect(room.togglePermission('student', 'student')).toBe(false);
    expect(room.togglePermission('host', 'student')).toBe(true);
    expect(room.canDraw('student')).toBe(true);
    expect(room.togglePermission('host', 'student')).toBe(true);
    expect(room.canDraw('student')).toBe(false);
  });

  it('rejects drawing and camera changes from viewers', () => {
    const room = roomWithHostAndStudent();
    expect(room.addShape('student', stroke('a', 10))).toBe('ignored');
    expect(room.setView('student', { centerX: 1, centerY: 1, width: 800 })).toBe(false);
    expect(room.shapes).toHaveLength(0);
  });
});

describe('drawing history', () => {
  it('extends strokes and supports undo/redo', () => {
    const room = roomWithHostAndStudent();
    room.addShape('host', stroke('a', 10));
    room.extendStroke('host', 'a', [30, 30]);
    expect((room.shapes[0] as { points: number[] }).points).toEqual([10, 10, 20, 15, 30, 30]);

    room.addShape('host', stroke('b', 50));
    expect(room.undo('host')).toBe(true);
    expect(room.shapes.map((s) => s.id)).toEqual(['a']);
    expect(room.extendStroke('host', 'b', [1, 1])).toBe('ignored');
    expect(room.redo('host')).toBe(true);
    expect(room.shapes.map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('clear can be undone', () => {
    const room = roomWithHostAndStudent();
    room.addShape('host', stroke('a', 10));
    room.clear('host');
    expect(room.shapes).toHaveLength(0);
    room.undo('host');
    expect(room.shapes).toHaveLength(1);
  });

  it('undo snapshots are not changed by later drawing', () => {
    const room = roomWithHostAndStudent();
    room.togglePermission('host', 'student');
    room.addShape('host', stroke('a', 10));
    room.addShape('student', stroke('b', 20));
    room.extendStroke('host', 'a', [99, 99]);
    room.undo('host');
    expect((room.shapes[0] as { points: number[] }).points).toEqual([10, 10, 20, 15]);
  });
});

describe('pages', () => {
  const doc = {
    fileUrl: '/files/00000000-0000-0000-0000-000000000000.pdf',
    kind: 'pdf' as const,
    pages: [
      { width: 794, height: 1123 },
      { width: 794, height: 1123 },
    ],
  };

  it('replaces the untouched default board on first import', () => {
    const room = roomWithHostAndStudent();
    room.importDocument('host', doc);
    expect(room.pages).toHaveLength(2);
    expect(room.pages[1]!.background).toEqual({ kind: 'pdf', url: doc.fileUrl, pageNumber: 2 });
  });

  it('only imports files uploaded to this room, with a matching type', () => {
    const room = roomWithHostAndStudent();
    expect(room.importDocument('host', { ...doc, fileUrl: '/files/11111111-1111-1111-1111-111111111111.pdf' })).toBe(false);
    expect(room.importDocument('host', { ...doc, kind: 'image', pages: [doc.pages[0]!] })).toBe(false);
  });

  it('appends when the board already has drawings', () => {
    const room = roomWithHostAndStudent();
    room.addShape('host', stroke('a', 10));
    room.importDocument('host', doc);
    expect(room.pages).toHaveLength(5);
  });

  it('removing a page deletes its drawings and moves lower drawings up', () => {
    const room = roomWithHostAndStudent();
    const pageStep = A4_HEIGHT + PAGE_GAP;
    room.addShape('host', stroke('on-first', 100));
    room.addShape('host', stroke('on-second', pageStep + 100));
    room.addShape('host', stroke('on-third', pageStep * 2 + 100));

    expect(room.removePage('host', room.pages[1]!.id)).toBe(true);
    expect(room.pages).toHaveLength(2);
    expect(room.shapes.map((s) => s.id)).toEqual(['on-first', 'on-third']);
    const third = room.shapes[1] as { points: number[] };
    expect(third.points[1]).toBe(pageStep + 100);
  });

  it('only the host removes pages, and never the last one', () => {
    const room = roomWithHostAndStudent();
    expect(room.removePage('student', room.pages[0]!.id)).toBe(false);
    room.removePage('host', room.pages[0]!.id);
    room.removePage('host', room.pages[0]!.id);
    expect(room.removePage('host', room.pages[0]!.id)).toBe(false);
    expect(room.pages).toHaveLength(1);
  });
});

describe('validation', () => {
  it('rejects malformed shapes', () => {
    expect(parse(shapeSchema, { id: 'x', type: 'pencil', color: 'red', strokeWidth: 3, points: [] })).toBeUndefined();
    expect(parse(shapeSchema, { id: 'x', type: 'blob', color: '#000', strokeWidth: 3 })).toBeUndefined();
    expect(parse(shapeSchema, stroke('ok', 1))).toBeDefined();
    expect(parse(resizeSchema, stroke('ok', 1))).toBeUndefined();
  });

  it('rejects oversized imports', () => {
    const pages = Array.from({ length: 1000 }, () => ({ width: 794, height: 1123 }));
    expect(parse(importDocumentSchema, { fileUrl: '/files/x.pdf', kind: 'pdf', pages })).toBeUndefined();
  });
});
