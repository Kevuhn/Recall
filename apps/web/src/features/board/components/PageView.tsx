import { memo, useEffect, useState } from 'react';
import { Group, Image, Rect, Text } from 'react-konva';
import type { PageRect } from '@recall/shared';
import { loadBackground } from '../utils/backgrounds';

interface Props {
  rect: PageRect;
  /** Only pages near the viewport load their background. */
  visible: boolean;
  /** Canvas pixels per document unit to render PDFs at. */
  pixelRatio: number;
}

/** A sheet of paper, with its imported image / PDF page if it has one. */
export const PageView = memo(function PageView({ rect, visible, pixelRatio }: Props) {
  const bg = rect.page.background;
  const [loaded, setLoaded] = useState<{ key: string; image: HTMLImageElement | HTMLCanvasElement } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const key = bg ? `${bg.url}#${bg.pageNumber ?? 1}@${pixelRatio}` : '';

  useEffect(() => {
    if (!bg || !visible) return;
    let cancelled = false;
    loadBackground(bg, rect.width, pixelRatio)
      .then((image) => {
        if (!cancelled) setLoaded({ key, image });
      })
      .catch(() => {
        if (!cancelled) setFailedKey(key);
      });
    return () => {
      cancelled = true;
    };
  }, [bg, visible, rect.width, pixelRatio, key]);

  // Keep showing an older-resolution render until the new one is ready.
  const image = bg && loaded && loaded.key.startsWith(`${bg.url}#${bg.pageNumber ?? 1}@`) ? loaded.image : null;

  return (
    <Group x={rect.x} y={rect.y} listening={false}>
      <Rect width={rect.width} height={rect.height} fill="#ffffff" shadowBlur={10} shadowColor="rgba(0,0,0,0.2)" />
      {image && <Image image={image} width={rect.width} height={rect.height} />}
      {bg && !image && (
        <Text
          width={rect.width}
          y={rect.height / 2 - 10}
          align="center"
          fontSize={16}
          fill="#94a3b8"
          text={failedKey === key ? 'Could not load this page' : 'Loading page…'}
        />
      )}
      <Rect width={rect.width} height={rect.height} stroke="#cbd5e1" strokeWidth={1} />
    </Group>
  );
});
