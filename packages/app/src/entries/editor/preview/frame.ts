import type { Camera, WorldBounds } from '@open-northland/render';
import { DEBUG_MIN_ZOOM } from '../../../view/camera/index.js';

/** The game's debug zoom-out floor: a 250 x 250 map fits whole on a 1920 x 1080 window. */
export const EDITOR_MIN_ZOOM = DEBUG_MIN_ZOOM;

/** CSS px of the window that editor panels cover; the map shows in what is left. */
export interface ViewInset {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface ViewSize {
  readonly width: number;
  readonly height: number;
}

/** The part of a `screenWidth` x `screenHeight` window the panels leave to the map. */
export function visibleSize(screenWidth: number, screenHeight: number, inset: ViewInset): ViewSize {
  return {
    width: Math.max(1, screenWidth - inset.left - inset.right),
    height: Math.max(1, screenHeight - inset.top - inset.bottom),
  };
}

/** The camera that shows all of `bounds` centred in a view of `size`, never magnified past 1:1. */
export function fitCamera(bounds: WorldBounds, size: ViewSize): Camera {
  const fit = Math.min(size.width / bounds.width, size.height / bounds.height);
  const scale = Math.min(1, Math.max(EDITOR_MIN_ZOOM, fit));
  return {
    offsetX: size.width / 2 - (bounds.minX + bounds.width / 2) * scale,
    offsetY: size.height / 2 - (bounds.minY + bounds.height / 2) * scale,
    scale,
  };
}

/** A camera kept in the visible view's own pixels, moved to the window's origin the renderer draws from. */
export function windowCamera(camera: Camera, inset: ViewInset): Camera {
  return { ...camera, offsetX: camera.offsetX + inset.left, offsetY: camera.offsetY + inset.top };
}
