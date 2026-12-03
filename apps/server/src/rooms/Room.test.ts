import { describe, expect, it } from 'vitest';
import { A4_HEIGHT, PAGE_GAP, type Shape } from '@recall/shared';
import { Room } from './Room.js';
import { shapeSchema, importDocumentSchema, parse } from '../socket/validate.js';

const host = { id: 'host', username: 'Teacher' };
const student = { id: 'student', username: 'Sam' };

function stroke(id: string, y: number): Shape {
  return { id, type: 'pencil', color: '#000000', strokeWidth: 3, points: [10, y, 20, y + 5] };
}

function roomWithHostAndStudent(): Room {
  const room = new Room('r1');
  room.join(host);
  room.join(student);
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
    room.join(host);
    expect(room.leave('host').empty).toBe(true);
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
    expect(room.addShape('student', stroke('a', 10))).toBe(false);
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
  });

  it('rejects oversized imports', () => {
    const pages = Array.from({ length: 1000 }, () => ({ width: 794, height: 1123 }));
    expect(parse(importDocumentSchema, { fileUrl: '/files/x.pdf', kind: 'pdf', pages })).toBeUndefined();
  });
});
