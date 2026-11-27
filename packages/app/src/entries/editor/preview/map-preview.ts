import type { TerrainMapFile } from '@open-northland/data';
import {
  type Camera,
  createWindowPixiApp,
  type TerrainTextureSet,
  terrainWorldBounds,
  type WorldBounds,
  type WorldRenderer,
} from '@open-northland/render';
import { halfCellMapFromCells, type WorldSnapshot } from '@open-northland/sim';
import { loadRealTerrain, MissingTerrainError } from '../../../content/map/terrain.js';
import { runBareMap, terrainSceneFor } from '../../../game/world/index.js';
import { clampCameraToBounds, panCamera, zoomCameraAt } from '../../../view/camera/index.js';
import { createWorldRenderer } from '../../../view/runtime/world-bootstrap.js';
import { readStoredSettings, windowBacking } from '../../../view/settings/store.js';
import { EDITOR_MIN_ZOOM, fitCamera, type ViewInset, visibleSize, windowCamera } from './frame.js';

/** Per wheel notch, as in the game's view. */
const WHEEL_ZOOM_STEP = 1.1;

export interface PreviewView {
  /** The map's cells across and down, and the zoom as a percentage. */
  readonly width: number;
  readonly height: number;
  readonly zoomPercent: number;
}

export interface MapPreview {
  /**
   * Draws `terrain`, framing the whole map when `reframe` is set and keeping the author's view
   * otherwise. `null` clears the view.
   */
  show(terrain: TerrainMapFile | null, reframe: boolean): void;
  /** The panels moved or the window resized: the map's visible part changed. */
  invalidate(): void;
  /** True when the ground drew from flat colours because the game's textures are not installed. */
  readonly flatGround: boolean;
  dispose(): void;
}

interface Shown {
  readonly bounds: WorldBounds;
  readonly width: number;
  readonly height: number;
}

/**
 * The editor's map view: the decoded terrain drawn by the game's own renderer, panned by dragging and
 * zoomed by the wheel inside the part of the window the panels leave free. The map has no entities of its
 * own here, so the snapshot is an unplayed bare world.
 */
export async function createMapPreview(
  canvas: HTMLCanvasElement,
  params: URLSearchParams,
  insetOf: () => ViewInset,
  onView: (view: PreviewView | null) => void,
): Promise<MapPreview> {
  const app = await createWindowPixiApp(canvas, windowBacking(readStoredSettings(), window.devicePixelRatio));
  const renderer: WorldRenderer = await createWorldRenderer(app, params, undefined);
  let textures: TerrainTextureSet | undefined;
  let flatGround = false;
  try {
    textures = await loadRealTerrain();
  } catch (err) {
    if (!(err instanceof MissingTerrainError)) throw err;
    flatGround = true;
  }

  let shown: Shown | null = null;
  let snapshot: WorldSnapshot | null = null;
  let camera: Camera = { offsetX: 0, offsetY: 0, scale: 1 };
  let dirty = false;
  let frame = 0;
  let drag: { readonly x: number; readonly y: number } | null = null;

  const viewSize = () => visibleSize(app.screen.width, app.screen.height, insetOf());
  const clamped = (next: Camera): Camera => {
    if (shown === null) return next;
    const size = viewSize();
    return clampCameraToBounds(next, shown.bounds, size.width, size.height);
  };
  const report = (): void => {
    onView(
      shown === null
        ? null
        : {
            width: shown.width,
            height: shown.height,
            zoomPercent: Math.round((camera.scale ?? 1) * 100),
          },
    );
  };
  const touch = (next: Camera): void => {
    camera = clamped(next);
    dirty = true;
    report();
  };

  const draw = (): void => {
    frame = requestAnimationFrame(draw);
    if (!dirty || shown === null || snapshot === null) return;
    dirty = false;
    renderer.update({ snapshot, camera: windowCamera(camera, insetOf()), tick: 0 });
  };
  frame = requestAnimationFrame(draw);

  const localPoint = (event: MouseEvent): { readonly x: number; readonly y: number } => {
    const inset = insetOf();
    return { x: event.clientX - inset.left, y: event.clientY - inset.top };
  };
  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    if (shown === null || event.deltaY === 0) return;
    const { x, y } = localPoint(event);
    touch(
      zoomCameraAt(camera, event.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP, x, y, EDITOR_MIN_ZOOM),
    );
  };
  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 && event.button !== 1) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY };
    event.preventDefault();
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (drag === null) return;
    touch(panCamera(camera, event.clientX - drag.x, event.clientY - drag.y));
    drag = { x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (): void => {
    drag = null;
  };
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);

  return {
    flatGround,
    show(terrain, reframe) {
      if (terrain === null) {
        shown = null;
        snapshot = null;
        report();
        return;
      }
      const bounds = terrainWorldBounds(terrain.width, terrain.height);
      snapshot = runBareMap(0, halfCellMapFromCells(terrain)).snapshot();
      renderer.setTerrain(terrainSceneFor(terrain), textures);
      shown = { bounds, width: terrain.width, height: terrain.height };
      touch(reframe ? fitCamera(bounds, viewSize()) : camera);
    },
    invalidate() {
      if (shown !== null) touch(camera);
    },
    dispose() {
      cancelAnimationFrame(frame);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      app.destroy(false, { children: true });
    },
  };
}
