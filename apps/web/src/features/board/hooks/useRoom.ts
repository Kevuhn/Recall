import { useCallback, useEffect, useMemo, useState } from 'react';
import { LIMITS, type CircleShape, type Page, type RectShape, type Shape, type User, type View } from '@recall/shared';
import { sessionKeyFor } from '../../../lib/sessionKey';
import { socket } from '../../../lib/socket';

export type ShapesUpdater = (update: (shapes: Shape[]) => Shape[]) => void;

/**
 * Joins a room and keeps its state in sync with the server. Rejoins
 * automatically after a reconnect, using a session key to get the same role back.
 * `onDrawRejected` must be stable.
 */
export function useRoom(roomId: string, username: string, onDrawRejected: (message: string) => void) {
  const [myId, setMyId] = useState<string | undefined>(socket.id);
  const [connected, setConnected] = useState(socket.connected);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [shapes, setShapes] = useState<Shape[]>([]);
  const [pages, setPages] = useState<Page[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [allowedDrawers, setAllowedDrawers] = useState<string[]>([]);
  const [hostId, setHostId] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [hostView, setHostView] = useState<View | null>(null);

  useEffect(() => {
    const join = () => {
      setMyId(socket.id);
      setConnected(true);
      socket.emit('join_room', { roomId, username, sessionKey: sessionKeyFor(roomId) });
    };

    socket.on('connect', join);
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setError('Can’t reach Recall right now. Retrying…'));
    // A rejoin can be refused too, so always go back to the message screen.
    const showError = (message: string) => {
      setJoined(false);
      setError(message);
    };
    socket.on('room_error', showError);
    socket.on('removed', showError);
    socket.on('room_state', (state) => {
      setShapes(state.shapes);
      setPages(state.pages);
      setUsers(state.users);
      setAllowedDrawers(state.allowedDrawers);
      setHostId(state.hostId);
      setLocked(state.locked);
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
    socket.on('draw_rejected', ({ id, shape, message }) => {
      setShapes((prev) => prev.flatMap((s) => (s.id === id ? (shape ?? []) : s)));
      onDrawRejected(message);
    });
    socket.on('shapes_replaced', setShapes);
    socket.on('pages_updated', setPages);
    socket.on('view_updated', setHostView);
    socket.on('room_users', setUsers);
    socket.on('host_changed', (data) => setHostId(data.hostId));
    socket.on('lock_changed', setLocked);
    socket.on('permissions_updated', setAllowedDrawers);

    if (socket.connected) join();
    else socket.connect();

    return () => {
      socket.emit('leave_room');
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [roomId, username, onDrawRejected]);

  const isHost = !!myId && myId === hostId;
  const canDraw = !!myId && allowedDrawers.includes(myId);

  const updateShapesLocally: ShapesUpdater = useCallback((update) => setShapes(update), []);

  const actions = useMemo(
    () => ({
      drawShape: (shape: Shape) => socket.emit('draw_shape', shape),
      updateShape: (shape: RectShape | CircleShape) => socket.emit('update_shape', shape),
      extendStroke: (id: string, points: number[]) => {
        for (let i = 0; i < points.length; i += LIMITS.pointsPerMessage) {
          socket.emit('extend_stroke', { id, points: points.slice(i, i + LIMITS.pointsPerMessage) });
        }
      },
      clear: () => socket.emit('clear_canvas'),
      undo: () => socket.emit('undo'),
      redo: () => socket.emit('redo'),
      updateView: (view: View) => socket.emit('update_view', view),
      togglePermission: (userId: string) => socket.emit('toggle_draw_permission', userId),
      removeUser: (userId: string) => socket.emit('remove_user', userId),
      setLocked: (value: boolean) => socket.emit('set_locked', value),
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
    locked,
    hostView,
    isHost,
    canDraw,
    updateShapesLocally,
    actions,
  };
}

export type RoomActions = ReturnType<typeof useRoom>['actions'];
