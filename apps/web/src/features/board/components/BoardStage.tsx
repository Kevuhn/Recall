import { useMemo, type RefObject } from 'react';
import type Konva from 'konva';
import { Layer, Stage } from 'react-konva';
import type { Camera, DocumentLayout, Shape } from '@recall/shared';
import type { Size } from '../utils/camera';
import { PageView } from './PageView';
import { ShapeNode } from './ShapeNode';

interface Props {
  stageRef: RefObject<Konva.Stage | null>;
  inkLayerRef: RefObject<Konva.Layer | null>;
  size: Size;
  camera: Camera;
  layout: DocumentLayout;
  shapes: Shape[];
  draggable: boolean;
  onWheel: (e: Konva.KonvaEventObject<WheelEvent>) => void;
  onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onPointerDown: (e: Konva.KonvaEventObject<PointerEvent>) => void;
  onPointerMove: (e: Konva.KonvaEventObject<PointerEvent>) => void;
  onPointerUp: () => void;
}

/** Konva stage: pages (with imported material) on one layer, ink on another. */
export function BoardStage({
  stageRef,
  inkLayerRef,
  size,
  camera,
  layout,
  shapes,
  draggable,
  onWheel,
  onDragMove,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: Props) {
  // Document-space band that is on screen, plus one screen of slack above and below.
  const visibleTop = -camera.y / camera.scale - size.height / camera.scale;
  const visibleBottom = (size.height - camera.y) / camera.scale + size.height / camera.scale;

  // Render PDFs sharp for the current zoom, in coarse steps so zooming doesn't re-render constantly.
  const pixelRatio = useMemo(() => {
    const wanted = camera.scale * (window.devicePixelRatio || 1);
    return Math.min(3, Math.max(1, Math.ceil(wanted * 2) / 2));
  }, [camera.scale]);

  return (
    <Stage
      ref={stageRef}
      width={size.width}
      height={size.height}
      x={camera.x}
      y={camera.y}
      scaleX={camera.scale}
      scaleY={camera.scale}
      draggable={draggable}
      onWheel={onWheel}
      onDragMove={onDragMove}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      style={{ touchAction: 'none' }}
    >
      <Layer listening={false}>
        {layout.pages.map((rect) => (
          <PageView
            key={rect.page.id}
            rect={rect}
            pixelRatio={pixelRatio}
            visible={rect.y + rect.height >= visibleTop && rect.y <= visibleBottom}
          />
        ))}
      </Layer>
      <Layer ref={inkLayerRef} listening={false}>
        {shapes.map((shape) => (
          <ShapeNode key={shape.id} shape={shape} />
        ))}
      </Layer>
    </Stage>
  );
}
