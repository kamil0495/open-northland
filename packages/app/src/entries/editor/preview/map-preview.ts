import type { MapSource, MapValidation } from '@open-northland/map-editor';
import {
  type Camera,
  createWindowPixiApp,
  terrainWorldBounds,
  type WorldBounds,
} from '@open-northland/render';
import { clampCameraToBounds, panCamera, zoomCameraAt } from '../../../view/camera/index.js';
import { graphicsShaderWarmup, linkGameRenderer } from '../../../view/graphics/shader-warmup.js';
import { readStoredSettings, windowBacking } from '../../../view/settings/store.js';
import { createBuildClient } from '../build/client.js';
import { loadEditorArt } from './art.js';
import { EDITOR_MIN_ZOOM, fitCamera, type ViewInset, visibleSize, windowCamera } from './frame.js';
import { ALL_LAYERS, type LayerVisibility } from './layers.js';
import { buildMapScene, type MapDocuments, type MapScene } from './map-scene.js';

/** Per wheel notch, as in the game's view. */
const WHEEL_ZOOM_STEP = 1.1;

export interface PreviewView {
  /** The map's cells across and down, and the zoom as a percentage. */
  readonly width: number;
  readonly height: number;
  readonly zoomPercent: number;
}

export interface MapPreview {
  /** Converts `source` as the importer would, on the build worker. */
  validate(source: MapSource): Promise<MapValidation>;
  /**
   * Draws `documents`, framing the whole map when `reframe` is set and keeping the author's view
   * otherwise; `null` clears the view. A call overtaken by a newer one draws nothing.
   */
  show(documents: MapDocuments | null, reframe: boolean): Promise<void>;
  /** Hides or shows kinds of object on the map drawn now and on those drawn later; nothing is rebuilt. */
  setLayers(layers: LayerVisibility): void;
  /** The panels moved or the window resized: the map's visible part changed. */
  invalidate(): void;
  /** True when the game's art is not installed, so the ground draws from flat colours and nothing else. */
  readonly flatGround: boolean;
  dispose(): void;
}

interface Shown {
  readonly scene: MapScene;
  readonly bounds: WorldBounds;
  readonly width: number;
  readonly height: number;
}

/**
 * The editor's map view: the map drawn by the game's own renderer, panned by dragging and zoomed by the
 * wheel inside the part of the window the panels leave free. The map stands unplayed, as at the game's
 * first frame, and is rebuilt when its terrain or placed objects change.
 */
export async function createMapPreview(
  canvas: HTMLCanvasElement,
  params: URLSearchParams,
  insetOf: () => ViewInset,
  onView: (view: PreviewView | null) => void,
): Promise<MapPreview> {
  const app = await createWindowPixiApp(canvas, windowBacking(readStoredSettings(), window.devicePixelRatio));
  // The driver links the programs on its own threads while the rest loads, so a cold Direct3D compile
  // (seconds per program) does not freeze the page. The first map waits for it, not the startup. It starts
  // after Pixi's own probe compile, which would queue behind it.
  const shaders = graphicsShaderWarmup();
  const art = await loadEditorArt(params);
  const builds = createBuildClient(art === null ? null : { ir: art.ir, content: art.content });

  let programs: Promise<unknown> | null = null;
  const programsLinked = (): Promise<unknown> =>
    (programs ??= shaders.done.then(() => linkGameRenderer(app.renderer)));

  let shown: Shown | null = null;
  let camera: Camera = { offsetX: 0, offsetY: 0, scale: 1 };
  let dirty = false;
  let frame = 0;
  let drag: { readonly x: number; readonly y: number } | null = null;
  let requests = 0;
  let layers = ALL_LAYERS;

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
    if (!dirty || shown === null) return;
    dirty = false;
    shown.scene.renderer.update({
      snapshot: shown.scene.snapshot,
      camera: windowCamera(camera, insetOf()),
      tick: 0,
    });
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

  const retire = (): void => {
    shown?.scene.dispose();
    shown = null;
  };

  return {
    flatGround: art === null,
    validate: (source) => builds.validate(source),
    setLayers(next) {
      layers = next;
      if (shown === null) return;
      shown.scene.setLayers(next);
      dirty = true;
    },
    async show(documents, reframe) {
      const request = ++requests;
      if (documents === null) {
        retire();
        report();
        return;
      }
      const [scene] = await Promise.all([
        buildMapScene(app, params, documents, art, () => builds.world(documents.validation)),
        programsLinked(),
      ]);
      if (request !== requests) {
        scene.dispose();
        return;
      }
      scene.setLayers(layers);
      retire();
      const { terrain } = documents;
      const bounds = terrainWorldBounds(terrain.width, terrain.height);
      shown = { scene, bounds, width: terrain.width, height: terrain.height };
      touch(reframe ? fitCamera(bounds, viewSize()) : camera);
      await scene.fill(() => request !== requests);
      dirty = true;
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
      retire();
      builds.dispose();
      app.destroy(false, { children: true });
    },
  };
}
