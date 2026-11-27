import type { ContentSet } from '@open-northland/data';
import type { CellRegion, MapSource, MapValidation, TerrainRules } from '@open-northland/map-editor';
import {
  type Camera,
  createWindowPixiApp,
  elevationLiftPerUnit,
  TILE_HALF_H,
  TILE_HALF_W,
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
import { sceneGroundLanes, type TerrainLaneView } from './scene-ground.js';
import { groundPaletteOf, type PaletteEntry, terrainRulesOf } from './terrain-rules.js';

export type { TerrainLaneView } from './scene-ground.js';

/** Per wheel notch, as in the game's view. */
const WHEEL_ZOOM_STEP = 1.1;
/** Lifting the pointer back onto the ground it is over settles within a few passes on any slope. */
const PICK_PASSES = 4;
/** Cells around an edited region whose lanes are copied too: shading and lift read that far. */
const TERRAIN_COPY_REACH = 2;

export interface PreviewView {
  /** The map's cells across and down, and the zoom as a percentage. */
  readonly width: number;
  readonly height: number;
  readonly zoomPercent: number;
}

/** A cell of the map the pointer is over. */
export interface CellPick {
  readonly x: number;
  readonly y: number;
}

/** What the left mouse button does on the map while a tool is active; the other buttons still pan. */
export interface PointerTool {
  /** Cells from the brush centre to its edge, which the ring on the map shows. */
  radius(): number;
  down(cell: CellPick): void;
  move(cell: CellPick): void;
  up(): void;
  /** Alt and the wheel: one notch larger (`1`) or smaller (`-1`). */
  resize(direction: 1 | -1): void;
}

export interface MapPreview {
  /** What each ground pattern is and how ground families meet, from the game's content; null when it is not installed. */
  readonly terrainRules: TerrainRules | null;
  /** Installed game content for mission name pickers; null when `content/` is missing. */
  readonly content: ContentSet | null;
  /** The grounds the author can paint; empty when the game's content is not installed. */
  readonly groundPalette: readonly PaletteEntry[];
  /** Hands the left button to `tool`, or back to panning with `null`. */
  setPointerTool(tool: PointerTool | null): void;
  /**
   * Redraws the ground in `region` from the live `lanes` and moves the lanes the scene was built from along
   * with them. The next rebuild of the scene lifts the placed objects to the new ground.
   */
  refreshTerrain(region: CellRegion, lanes: TerrainLaneView): void;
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
  readonly terrain: MapDocuments['terrain'];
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
    if (tool !== null && event.altKey) {
      tool.resize(event.deltaY < 0 ? 1 : -1);
      showRing(pickCell(event));
      return;
    }
    const { x, y } = localPoint(event);
    touch(
      zoomCameraAt(camera, event.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP, x, y, EDITOR_MIN_ZOOM),
    );
  };
  const terrainRules = terrainRulesOf(art?.ir);
  let tool: PointerTool | null = null;
  let painting = false;
  const ring = createBrushRing();

  /** The cell under the pointer: the one whose lifted vertex lies nearest, found by lifting the point back. */
  const pickCell = (event: MouseEvent): CellPick | null => {
    if (shown === null) return null;
    const { x, y } = localPoint(event);
    const scale = camera.scale ?? 1;
    const worldX = (x - camera.offsetX) / scale;
    const worldY = (y - camera.offsetY) / scale;
    const { width, height, elevation } = shown.terrain;
    let cell: CellPick = { x: 0, y: 0 };
    let lift = 0;
    for (let pass = 0; pass < PICK_PASSES; pass++) {
      const row = Math.max(0, Math.min(height - 1, Math.round((worldY + lift) / TILE_HALF_H)));
      const stagger = row & 1;
      const col = Math.max(0, Math.min(width - 1, Math.round((worldX / TILE_HALF_W - stagger) / 2)));
      cell = { x: col, y: row };
      lift = (elevation?.[row * width + col] ?? 0) * elevationLiftPerUnit();
    }
    return cell;
  };
  const showRing = (cell: CellPick | null): void => {
    if (tool === null || cell === null || shown === null) {
      ring.hide();
      return;
    }
    const { width, elevation } = shown.terrain;
    const scale = camera.scale ?? 1;
    const inset = insetOf();
    const lift = (elevation?.[cell.y * width + cell.x] ?? 0) * elevationLiftPerUnit();
    const reach = tool.radius() + 0.5;
    ring.show(
      inset.left + camera.offsetX + (2 * cell.x + (cell.y & 1)) * TILE_HALF_W * scale,
      inset.top + camera.offsetY + (cell.y * TILE_HALF_H - lift) * scale,
      reach * 2 * TILE_HALF_W * scale,
      reach * TILE_HALF_H * scale,
    );
  };

  const onPointerDown = (event: PointerEvent): void => {
    const paints = tool !== null && event.button === 0;
    if (!paints && event.button !== 0 && event.button !== 1 && event.button !== 2) return;
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
    if (paints) {
      const cell = pickCell(event);
      if (cell === null) return;
      painting = true;
      tool?.down(cell);
      showRing(cell);
      return;
    }
    drag = { x: event.clientX, y: event.clientY };
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (drag !== null) {
      touch(panCamera(camera, event.clientX - drag.x, event.clientY - drag.y));
      drag = { x: event.clientX, y: event.clientY };
      showRing(null);
      return;
    }
    if (tool === null) return;
    const cell = pickCell(event);
    if (painting && cell !== null) tool.move(cell);
    showRing(cell);
  };
  const onPointerUp = (): void => {
    drag = null;
    if (!painting) return;
    painting = false;
    tool?.up();
  };
  const onPointerLeave = (): void => ring.hide();
  const onContextMenu = (event: Event): void => event.preventDefault();
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('contextmenu', onContextMenu);

  const retire = (): void => {
    shown?.scene.dispose();
    shown = null;
  };

  return {
    flatGround: art === null,
    terrainRules,
    content: art?.content ?? null,
    groundPalette: groundPaletteOf(art?.ir),
    setPointerTool(next) {
      if (painting) tool?.up();
      painting = false;
      tool = next;
      canvas.style.cursor = next === null ? '' : 'crosshair';
      if (next === null) ring.hide();
    },
    refreshTerrain(region, lanes) {
      const current = shown;
      if (current === null) return;
      const { terrain } = current;
      const elevation = terrain.elevation as number[] | undefined;
      const brightness = terrain.brightness as number[] | undefined;
      if (elevation === undefined || brightness === undefined) return;
      const reach = TERRAIN_COPY_REACH;
      const x0 = Math.max(0, region.x0 - reach);
      const x1 = Math.min(lanes.width, region.x1 + reach);
      const y0 = Math.max(0, region.y0 - reach);
      const y1 = Math.min(terrain.height, region.y1 + reach);
      const groundLanes = sceneGroundLanes(terrain);
      let ground = false;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const at = y * lanes.width + x;
          elevation[at] = lanes.heights[at] as number;
          brightness[at] = lanes.brightness[at] as number;
          if (groundLanes !== null) ground = groundLanes.copy(lanes, at) || ground;
        }
      }
      current.scene.refreshTerrain({ x0, y0, x1, y1 }, ground);
      dirty = true;
    },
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
      shown = { scene, terrain, bounds, width: terrain.width, height: terrain.height };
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
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('contextmenu', onContextMenu);
      ring.dispose();
      retire();
      builds.dispose();
      app.destroy(false, { children: true });
    },
  };
}

/** The brush outline over the map: an ellipse, because a row is a cell tall and half a cell wide on screen. */
function createBrushRing() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'ed-brush-ring');
  svg.style.display = 'none';
  const outline = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
  svg.append(outline);
  document.body.append(svg);
  return {
    show(cx: number, cy: number, rx: number, ry: number): void {
      svg.style.display = '';
      outline.setAttribute('cx', String(cx));
      outline.setAttribute('cy', String(cy));
      outline.setAttribute('rx', String(rx));
      outline.setAttribute('ry', String(ry));
    },
    hide(): void {
      svg.style.display = 'none';
    },
    dispose(): void {
      svg.remove();
    },
  };
}
