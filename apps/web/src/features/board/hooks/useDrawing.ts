import { useCallback, useEffect, useRef } from 'react';
import type Konva from 'konva';
import { pageAt, type DocumentLayout, type DrawTool, type Shape } from '@recall/shared';
import { newId } from '../../../lib/id';
import type { RoomActions, ShapesUpdater } from './useRoom';

interface Options {
  layout: DocumentLayout;
  enabled: boolean;
  tool: DrawTool;
  color: string;
  strokeWidth: number;
  actions: RoomActions;
  updateShapesLocally: ShapesUpdater;
}

/**
 * Pointer handling for drawing. Local state and network updates are batched
 * to one per animation frame; strokes send only their new points.
 */
export function useDrawing({ layout, enabled, tool, color, strokeWidth, actions, updateShapesLocally }: Options) {
  const current = useRef<Shape | null>(null);
  const unsentPoints = useRef<number[]>([]);
  const dirty = useRef(false);
  const frame = useRef<number | null>(null);

  const flush = useCallback(() => {
    frame.current = null;
    const shape = current.current;
    if (!shape || !dirty.current) return;
    dirty.current = false;

    const show = (snapshot: Shape) => updateShapesLocally((shapes) => shapes.map((s) => (s.id === snapshot.id ? snapshot : s)));

    if ('points' in shape) {
      show({ ...shape, points: [...shape.points] });
      if (unsentPoints.current.length > 0) {
        actions.extendStroke(shape.id, unsentPoints.current);
        unsentPoints.current = [];
      }
    } else {
      const snapshot = { ...shape };
      show(snapshot);
      actions.updateShape(snapshot);
    }
  }, [actions, updateShapesLocally]);

  const schedule = useCallback(() => {
    dirty.current = true;
    if (frame.current === null) frame.current = requestAnimationFrame(flush);
  }, [flush]);

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  const pointer = (e: Konva.KonvaEventObject<PointerEvent>) => e.target.getStage()?.getRelativePointerPosition() ?? null;

  const onPointerDown = useCallback(
    (e: Konva.KonvaEventObject<PointerEvent>) => {
      if (!enabled || e.evt.button > 0) return;
      const pos = pointer(e);
      if (!pos || !pageAt(layout, pos.x, pos.y)) return;

      const base = {
        id: newId(),
        color,
        strokeWidth: tool === 'eraser' ? strokeWidth * 3 : strokeWidth,
      };
      let shape: Shape;
      if (tool === 'pencil' || tool === 'eraser') shape = { ...base, type: tool, points: [pos.x, pos.y] };
      else if (tool === 'rect') shape = { ...base, type: 'rect', x: pos.x, y: pos.y, width: 0, height: 0 };
      else shape = { ...base, type: 'circle', x: pos.x, y: pos.y, radius: 0 };

      current.current = shape;
      unsentPoints.current = [];
      updateShapesLocally((shapes) => [...shapes, shape]);
      actions.drawShape(shape);
    },
    [enabled, layout, tool, color, strokeWidth, actions, updateShapesLocally],
  );

  const onPointerMove = useCallback(
    (e: Konva.KonvaEventObject<PointerEvent>) => {
      const shape = current.current;
      if (!shape) return;
      const pos = pointer(e);
      if (!pos) return;
      const x = Math.max(0, Math.min(layout.width, pos.x));
      const y = Math.max(0, Math.min(layout.height, pos.y));

      switch (shape.type) {
        case 'pencil':
        case 'eraser':
          shape.points.push(x, y);
          unsentPoints.current.push(x, y);
          break;
        case 'rect':
          shape.width = x - shape.x;
          shape.height = y - shape.y;
          break;
        case 'circle':
          shape.radius = Math.hypot(x - shape.x, y - shape.y);
          break;
      }
      schedule();
    },
    [layout, schedule],
  );

  const onPointerUp = useCallback(() => {
    if (!current.current) return;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    flush();
    current.current = null;
  }, [flush]);

  /** Stops the current drawing without sending anything more. */
  const cancel = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    current.current = null;
    dirty.current = false;
    unsentPoints.current = [];
  }, []);

  return { handlers: { onPointerDown, onPointerMove, onPointerUp }, cancel };
}
