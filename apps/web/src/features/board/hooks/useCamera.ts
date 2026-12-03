import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Camera, View } from '@recall/shared';
import { cameraToView, clampCamera, initialCamera, viewToCamera, type Size } from '../utils/camera';

interface Options {
  viewport: Size;
  doc: Size;
  isHost: boolean;
  hostView: View | null;
  /** Called (at most once per frame) when the host's camera moves. */
  onHostViewChange: (view: View) => void;
}

/**
 * Owns this client's camera. The host broadcasts its view; other users follow
 * it while "linked" and detach as soon as they pan or zoom themselves.
 *
 * The camera is derived during render (host view or own position, clamped to
 * the current window and document size) so it is always valid without effects.
 */
export function useCamera({ viewport, doc, isHost, hostView, onHostViewChange }: Options) {
  const [own, setOwn] = useState<Camera | null>(null);
  const [isLinked, setIsLinked] = useState(true);
  const following = !isHost && isLinked && hostView !== null;
  const hasSize = viewport.width > 0 && doc.width > 0;

  const camera = useMemo<Camera>(() => {
    if (!hasSize) return { x: 0, y: 0, scale: 1 };
    if (following) return clampCamera(viewToCamera(hostView, viewport), viewport, doc);
    return own ? clampCamera(own, viewport, doc) : initialCamera(viewport, doc);
  }, [hasSize, following, hostView, own, viewport, doc]);

  // Throttle host broadcasts to one per animation frame.
  const pendingView = useRef<View | null>(null);
  const frame = useRef<number | null>(null);
  const broadcast = useCallback(
    (cam: Camera) => {
      pendingView.current = cameraToView(cam, viewport);
      if (frame.current !== null) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        if (pendingView.current) onHostViewChange(pendingView.current);
      });
    },
    [viewport, onHostViewChange],
  );
  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  /** Camera moved by this user (wheel, drag, page jump). */
  const moveCamera = useCallback(
    (next: Camera) => {
      const cam = clampCamera(next, viewport, doc);
      if (!isHost) setIsLinked(false);
      setOwn(cam);
      if (isHost) broadcast(cam);
    },
    [viewport, doc, isHost, broadcast],
  );

  const relink = useCallback(() => setIsLinked(true), []);
  const unlink = useCallback(() => {
    setOwn(camera);
    setIsLinked(false);
  }, [camera]);

  return { camera, moveCamera, isLinked, relink, unlink };
}
