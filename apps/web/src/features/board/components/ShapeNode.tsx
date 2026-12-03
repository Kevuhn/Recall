import { memo } from 'react';
import { Circle, Line, Rect } from 'react-konva';
import type { Shape } from '@recall/shared';

/** One drawn shape. Memoised so only shapes that change re-render. */
export const ShapeNode = memo(function ShapeNode({ shape }: { shape: Shape }) {
  switch (shape.type) {
    case 'pencil':
    case 'eraser':
      return (
        <Line
          points={shape.points}
          stroke={shape.type === 'eraser' ? '#000000' : shape.color}
          strokeWidth={shape.strokeWidth}
          tension={0.5}
          lineCap="round"
          lineJoin="round"
          // The eraser cuts through earlier ink on the drawing layer only, so
          // imported pages underneath (a separate layer) are never erased.
          globalCompositeOperation={shape.type === 'eraser' ? 'destination-out' : 'source-over'}
          listening={false}
          perfectDrawEnabled={false}
        />
      );
    case 'rect':
      return (
        <Rect
          x={shape.x}
          y={shape.y}
          width={shape.width}
          height={shape.height}
          stroke={shape.color}
          strokeWidth={shape.strokeWidth}
          listening={false}
        />
      );
    case 'circle':
      return (
        <Circle
          x={shape.x}
          y={shape.y}
          radius={shape.radius}
          stroke={shape.color}
          strokeWidth={shape.strokeWidth}
          listening={false}
        />
      );
  }
});
