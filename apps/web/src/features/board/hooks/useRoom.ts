import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Page, Shape, User, View } from '@recall/shared';
import { socket } from '../../../lib/socket';

export type ShapesUpdater = (update: (shapes: Shape[]) => Shape[]) => void;

/**
 * Joins a room and keeps its state in sync with the server. Rejoins
 * automatically after a reconnect (the server forgets sockets that drop).
 */
export function useRoom(roomId: string, username: string) {
  const [myId, setMyId] = useState<string | undefined>(socket.id);
  const [connected, setConnected] = useState(socket.connected);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [shapes, setShapes] = useState<Shape[]>([]);
  const [pages, setPages] = useState<Page[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [allowedDrawers, setAllowedDrawers] = useState<string[]>([]);
  const [hostId, setHostId] = useState<string | null>(null);
  const [hostView, setHostView] = useState<View | null>(null);

  useEffect(() => {
    const join = () => {
      setMyId(socket.id);
      setConnected(true);
      socket.emit('join_room', { roomId, username });
    };

    socket.on('connect', join);
    socket.on('disconnect', () => setConnected(false));
    socket.on('room_error', setError);
    socket.on('room_state', (state) => {
      setShapes(state.shapes);
      setPages(state.pages);
      setUsers(state.users);
      setAllowedDrawers(state.allowedDrawers);
      setHostId(state.hostId);
      setHostView(state.view);
      setError(null);
      setJoined(true);
    });
    socket.on('new_shape', (shape) => setShapes((prev) => [...prev, shape]));
    socket.on('shape_updated', (shape) =>
      setShapes((prev) => prev.map((s) => (s.id === shape.id ? shape : s))),
    );
    socket.on('stroke_extended', ({ id, points }) =>
      setShapes((prev) =>
        prev.map((s) => (s.id === id && 'points' in s ? { ...s, points: [...s.points, ...points] } : s)),
      ),
    );
    socket.on('shapes_replaced', setShapes);
    socket.on('pages_updated', setPages);
    socket.on('view_updated', setHostView);
    socket.on('room_users', setUsers);
    socket.on('host_changed', (data) => setHostId(data.hostId));
    socket.on('permissions_updated', setAllowedDrawers);

    if (socket.connected) join();
    else socket.connect();

    return () => {
      socket.emit('leave_room');
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [roomId, username]);

  const isHost = !!myId && myId === hostId;
  const canDraw = !!myId && allowedDrawers.includes(myId);

  const updateShapesLocally: ShapesUpdater = useCallback((update) => setShapes(update), []);

  const actions = useMemo(
    () => ({
      drawShape: (shape: Shape) => socket.emit('draw_shape', shape),
      updateShape: (shape: Shape) => socket.emit('update_shape', shape),
      extendStroke: (id: string, points: number[]) => {
        // The server accepts at most 2,000 numbers per message.
        for (let i = 0; i < points.length; i += 2_000) {
          socket.emit('extend_stroke', { id, points: points.slice(i, i + 2_000) });
        }
      },
      clear: () => socket.emit('clear_canvas'),
      undo: () => socket.emit('undo'),
      redo: () => socket.emit('redo'),
      updateView: (view: View) => socket.emit('update_view', view),
      togglePermission: (userId: string) => socket.emit('toggle_draw_permission', userId),
      addBlankPage: () => socket.emit('add_blank_page'),
      removePage: (pageId: string) => socket.emit('remove_page', pageId),
    }),
    [],
  );

  return {
    myId,
    connected,
    joined,
    error,
    shapes,
    pages,
    users,
    allowedDrawers,
    hostId,
    hostView,
    isHost,
    canDraw,
    updateShapesLocally,
    actions,
  };
}

export type RoomActions = ReturnType<typeof useRoom>['actions'];
