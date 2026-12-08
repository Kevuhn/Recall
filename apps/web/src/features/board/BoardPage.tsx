import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type Konva from 'konva';
import { UserX, WifiOff } from 'lucide-react';
import { layoutPages, type DrawTool, type PageRect, type Tool } from '@recall/shared';
import { ImportButton } from '../import/ImportButton';
import { BoardStage } from './components/BoardStage';
import { Sidebar } from './components/Sidebar';
import { Toolbar } from './components/Toolbar';
import { useCamera } from './hooks/useCamera';
import { useDrawing } from './hooks/useDrawing';
import { useElementSize } from './hooks/useElementSize';
import { useRoom } from './hooks/useRoom';
import { zoomAt } from './utils/camera';
import { exportPdf } from './utils/exportPdf';

interface Props {
  roomId: string;
  username: string;
  onLeave: () => void;
}

export function BoardPage({ roomId, username, onLeave }: Props) {
  const [notice, setNotice] = useState<string | null>(null);
  const cancelDrawing = useRef<() => void>(() => {});
  const onDrawRejected = useCallback((message: string) => {
    cancelDrawing.current();
    setNotice(message);
  }, []);
  const room = useRoom(roomId, username, onDrawRejected);
  const { isHost, canDraw, actions } = room;

  const [tool, setTool] = useState<Tool>('pencil');
  const [color, setColor] = useState('#000000');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [spaceHeld, setSpaceHeld] = useState(false);

  const stageRef = useRef<Konva.Stage>(null);
  const inkLayerRef = useRef<Konva.Layer>(null);
  const [areaRef, viewport] = useElementSize<HTMLDivElement>();

  const layout = useMemo(() => layoutPages(room.pages), [room.pages]);
  const docSize = useMemo(() => ({ width: layout.width, height: layout.height }), [layout]);

  const { camera, moveCamera, isLinked, relink, unlink } = useCamera({
    viewport,
    doc: docSize,
    isHost,
    hostView: room.hostView,
    onHostViewChange: actions.updateView,
  });

  const panning = !canDraw || tool === 'pan' || spaceHeld;
  const drawing = useDrawing({
    layout,
    enabled: !panning,
    tool: (tool === 'pan' ? 'pencil' : tool) as DrawTool,
    color,
    strokeWidth,
    actions,
    updateShapesLocally: room.updateShapesLocally,
  });
  useEffect(() => {
    cancelDrawing.current = drawing.cancel;
  }, [drawing.cancel]);

  // Keep the URL shareable: /?room=<id>
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    window.history.replaceState(null, '', url);
  }, [roomId]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Keyboard: hold Space to pan, Ctrl/Cmd+Z / Ctrl+Y / Ctrl+Shift+Z for history.
  useEffect(() => {
    const isTyping = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    const down = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setSpaceHeld(true);
      } else if (canDraw && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) actions.redo();
        else actions.undo();
      } else if (canDraw && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        actions.redo();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [canDraw, actions]);

  /** Ctrl/Cmd + wheel (and trackpad pinch) zooms; plain wheel scrolls the pages. */
  const onWheel = useCallback(
    (e: Konva.KonvaEventObject<WheelEvent>) => {
      e.evt.preventDefault();
      const stage = e.target.getStage();
      const pointer = stage?.getPointerPosition();
      if (!pointer) return;
      if (e.evt.ctrlKey || e.evt.metaKey) {
        const factor = Math.exp(-e.evt.deltaY * 0.01);
        moveCamera(zoomAt(camera, pointer, factor));
      } else {
        const dx = e.evt.shiftKey ? e.evt.deltaY : e.evt.deltaX;
        const dy = e.evt.shiftKey ? 0 : e.evt.deltaY;
        moveCamera({ ...camera, x: camera.x - dx, y: camera.y - dy });
      }
    },
    [camera, moveCamera],
  );

  const onDragMove = useCallback(
    (e: Konva.KonvaEventObject<DragEvent>) => {
      const stage = e.target;
      if (stage !== stage.getStage()) return;
      moveCamera({ x: stage.x(), y: stage.y(), scale: camera.scale });
    },
    [camera.scale, moveCamera],
  );

  const goToPage = useCallback(
    (rect: PageRect) => moveCamera({ ...camera, y: 24 - rect.y * camera.scale }),
    [camera, moveCamera],
  );

  const download = useCallback(async () => {
    if (!stageRef.current || !inkLayerRef.current) return;
    setNotice('Preparing PDF…');
    try {
      await exportPdf(stageRef.current, inkLayerRef.current, layout, `recall-${roomId}.pdf`);
      setNotice(null);
    } catch (err) {
      console.error('PDF export failed', err);
      setNotice('PDF export failed.');
    }
  }, [layout, roomId]);

  // Unmounting runs useRoom's cleanup, which tells the server we left.
  const leave = onLeave;

  const role = isHost ? 'Host' : canDraw ? 'Drawer' : 'Viewer';

  return (
    <div className="relative flex h-screen w-full overflow-hidden bg-gray-200">
      <main className="relative flex flex-1 flex-col overflow-hidden">
        {room.joined && (
          <Toolbar
            role={role}
            canDraw={canDraw}
            tool={tool}
            onToolChange={setTool}
            color={color}
            onColorChange={setColor}
            strokeWidth={strokeWidth}
            onStrokeWidthChange={setStrokeWidth}
            onUndo={actions.undo}
            onRedo={actions.redo}
            onClear={actions.clear}
            onAddPage={actions.addBlankPage}
            importButton={<ImportButton onNotice={setNotice} />}
            follow={isHost ? undefined : { isLinked, onToggle: isLinked ? unlink : relink, onSync: relink }}
          />
        )}

        <div ref={areaRef} className={`relative flex-1 ${panning ? 'cursor-grab' : 'cursor-crosshair'}`}>
          {room.joined && viewport.width > 0 && (
            <BoardStage
              stageRef={stageRef}
              inkLayerRef={inkLayerRef}
              size={viewport}
              camera={camera}
              layout={layout}
              shapes={room.shapes}
              draggable={panning}
              onWheel={onWheel}
              onDragMove={onDragMove}
              {...drawing.handlers}
            />
          )}
        </div>

        {!room.connected && room.joined && (
          <div className="absolute left-1/2 top-20 z-30 flex -translate-x-1/2 items-center gap-2 rounded-lg bg-amber-100 px-4 py-2 text-sm font-medium text-amber-800 shadow">
            <WifiOff size={16} /> Connection lost — reconnecting…
          </div>
        )}
        {room.connected && room.joined && room.hostId === null && (
          <div className="absolute left-1/2 top-20 z-30 flex -translate-x-1/2 items-center gap-2 rounded-lg bg-amber-100 px-4 py-2 text-sm font-medium text-amber-800 shadow">
            <UserX size={16} /> Host disconnected. Waiting for them to return…
          </div>
        )}
        {notice && (
          <div className="absolute bottom-6 left-1/2 z-30 max-w-md -translate-x-1/2 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
            {notice}
          </div>
        )}
        {!room.joined && (
          <div className="absolute inset-0 z-30 flex items-center justify-center">
            <div className="rounded-xl bg-white p-6 text-center shadow-lg">
              <p className="mb-4 text-slate-700">{room.error ?? 'Joining room…'}</p>
              <button onClick={leave} className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium hover:bg-slate-200">
                Back
              </button>
            </div>
          </div>
        )}
      </main>

      {room.joined && (
        <Sidebar
          roomId={roomId}
          myId={room.myId}
          hostId={room.hostId}
          isHost={isHost}
          locked={room.locked}
          users={room.users}
          allowedDrawers={room.allowedDrawers}
          pages={layout.pages}
          onTogglePermission={actions.togglePermission}
          onRemoveUser={actions.removeUser}
          onSetLocked={actions.setLocked}
          onGoToPage={goToPage}
          onRemovePage={actions.removePage}
          onDownload={download}
          onLeave={leave}
        />
      )}
    </div>
  );
}
