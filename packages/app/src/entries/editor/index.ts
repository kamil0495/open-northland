import { type CellRegion, MapEditError } from '@open-northland/map-editor';
import { currentLocale, formatMessage, mapTextLanguage, messages } from '../../i18n/index.js';
import { createBusyOverlay, nextPaint } from './busy.js';
import { node } from './dom.js';
import { createHeaderPanel } from './header/header-panel.js';
import { createMissionsPanel } from './missions/missions-panel.js';
import { type OpenKind, pickMap } from './open-map.js';
import { ALL_LAYERS, countLayers } from './preview/layers.js';
import { createLayersPanel } from './preview/layers-panel.js';
import { createMapPreview, type PointerTool, type PreviewView } from './preview/map-preview.js';
import { onlyTerrainEdited, sameWorldFiles, type WorldInputs, worldFilesOf } from './preview/world-files.js';
import { createProblemsPanel } from './problems-panel.js';
import { createSaveController, type SaveOutcome } from './save/controller.js';
import { createSaveDialogs, dialogOpen } from './save/dialogs.js';
import { PartialWriteError, type PickedMap } from './save/origin.js';
import { platformPicker } from './save/picker.js';
import { EditorSession, type EditorView } from './session.js';
import { createGroundTool } from './terrain/ground-tool.js';
import { createHeightTool } from './terrain/height-tool.js';
import { createTerrainPanel } from './terrain/terrain-panel.js';
import { titleOf } from './title.js';
import './editor.css';

type EditorTool = 'header' | 'missions' | 'terrain';

function unionOf(a: CellRegion, b: CellRegion): CellRegion {
  return {
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  };
}

function isTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/**
 * The `?editor` entry: opens a map folder, shows its terrain and objects and edits its header and
 * mission script. The map is the folder's own files held in an {@link EditorSession}; the panels read
 * it and write edits back.
 */
export async function renderEditor(canvas: HTMLCanvasElement, params: URLSearchParams): Promise<void> {
  const copy = messages().editor;
  // No map opens before the preview stands, so the validator is never asked first.
  const session = new EditorSession((source) => preview.validate(source));

  const root = node('div', 'ed');
  const top = node('header', 'ed-top');
  const rail = node('nav', 'ed-rail');
  const stage = node('main', 'ed-stage');
  const props = node('aside', 'ed-props');
  const problems = createProblemsPanel();
  root.append(top, rail, stage, props, problems.element);

  let tool: EditorTool = 'header';
  const headerPanel = createHeaderPanel(mapTextLanguage(currentLocale()), (label, edit) =>
    session.editHeader(label, edit),
  );
  const missionsPanel = createMissionsPanel(
    (label, edit) => session.editMissions(label, edit),
    (label, edit) => session.editBriefing(label, edit),
    mapTextLanguage(currentLocale()),
  );
  props.append(headerPanel.element, missionsPanel.element);
  missionsPanel.element.hidden = true;
  missionsPanel.canvas.hidden = true;

  const button = (label: string, className = 'ed-btn'): HTMLButtonElement => {
    const element = node('button', className, label);
    element.type = 'button';
    return element;
  };
  const openButton = button(copy.open, 'ed-btn primary');
  const openFileButton = button(copy.openFile);
  const saveButton = button(copy.save.save);
  const saveAsButton = button(copy.save.saveAs);
  saveAsButton.title = copy.save.saveAsTitle;
  const undoButton = button(copy.undo);
  const redoButton = button(copy.redo);
  const titleName = node('span', 'ed-title-name', copy.noMap);
  const dirtyMark = node('span', 'ed-dirty', `● ${copy.unsaved}`);
  dirtyMark.hidden = true;
  const title = node('span', 'ed-title');
  title.append(titleName, dirtyMark);
  top.append(
    node('b', '', copy.title),
    title,
    node('span', 'ed-spacer'),
    openButton,
    openFileButton,
    saveButton,
    saveAsButton,
    undoButton,
    redoButton,
  );
  const headerTool = node('button', 'ed-tool on', copy.toolHeader);
  headerTool.type = 'button';
  const missionsTool = node('button', 'ed-tool', copy.toolMissions);
  missionsTool.type = 'button';
  const terrainTool = node('button', 'ed-tool', copy.toolTerrain);
  terrainTool.type = 'button';
  const setTool = (next: EditorTool): void => {
    tool = next;
    headerTool.classList.toggle('on', tool === 'header');
    missionsTool.classList.toggle('on', tool === 'missions');
    terrainTool.classList.toggle('on', tool === 'terrain');
    headerPanel.element.hidden = tool !== 'header';
    missionsPanel.element.hidden = tool !== 'missions';
    missionsPanel.canvas.hidden = tool !== 'missions';
    terrainPanel.element.hidden = tool !== 'terrain';
    root.classList.toggle('ed-missions-open', tool === 'missions');
    preview.setPointerTool(tool === 'terrain' ? terrainBrush : null);
    if (tool === 'missions') {
      requestAnimationFrame(() => missionsPanel.relayout());
    }
  };
  headerTool.addEventListener('click', () => setTool('header'));
  missionsTool.addEventListener('click', () => setTool('missions'));
  terrainTool.addEventListener('click', () => setTool('terrain'));
  rail.append(headerTool, missionsTool, terrainTool);

  const empty = node('div', 'ed-empty');
  const openError = node('div', 'ed-notice err');
  openError.hidden = true;
  const emptyOpen = button(copy.open, 'ed-btn primary');
  const emptyOpenFile = button(copy.openFile);
  const emptyActions = node('div', 'ed-empty-actions');
  emptyActions.append(emptyOpen, emptyOpenFile);
  empty.append(node('h1', '', copy.empty.title), node('p', '', copy.empty.detail), openError, emptyActions);
  const status = node('div', 'ed-status');
  status.hidden = true;
  const flat = node('div', 'ed-flat', copy.previewFlat);
  flat.hidden = true;
  const drawFailed = node('div', 'ed-draw-failed ed-notice err');
  drawFailed.hidden = true;
  const busy = createBusyOverlay();
  const saveNotice = node('div', 'ed-notice ed-save-notice');
  saveNotice.hidden = true;
  saveNotice.addEventListener('click', () => {
    saveNotice.hidden = true;
  });
  stage.append(empty, status, flat, drawFailed, saveNotice, busy.element, missionsPanel.canvas);
  document.body.append(root);

  // The buttons wake once the preview stands, so no early click opens a map nothing can draw.
  openButton.disabled = emptyOpen.disabled = openFileButton.disabled = emptyOpenFile.disabled = true;
  busy.show(copy.busy.content);
  await nextPaint();
  const preview = await createMapPreview(
    canvas,
    params,
    () => ({
      left: rail.getBoundingClientRect().right,
      top: top.getBoundingClientRect().bottom,
      right: window.innerWidth - props.getBoundingClientRect().left,
      bottom: window.innerHeight - problems.element.getBoundingClientRect().top,
    }),
    (view: PreviewView | null) => {
      status.hidden = view === null;
      if (view !== null) {
        status.textContent = formatMessage(copy.status, {
          width: view.width,
          height: view.height,
          zoom: view.zoomPercent,
        });
      }
    },
  );
  const layersPanel = createLayersPanel(ALL_LAYERS, (next) => preview.setLayers(next));
  stage.append(layersPanel.element);
  flat.hidden = !preview.flatGround;
  openButton.disabled = emptyOpen.disabled = openFileButton.disabled = emptyOpenFile.disabled = false;
  busy.hide();
  addEventListener('resize', () => {
    preview.invalidate();
    if (tool === 'missions') missionsPanel.relayout();
  });

  const terrainPanel = createTerrainPanel(preview.groundPalette);
  terrainPanel.element.hidden = true;
  props.append(terrainPanel.element);
  const terrainHost = {
    document: () => session.terrainDocument(preview.terrainRules),
    endStroke: (label: string) => session.endTerrainStroke(label),
  };
  const heightTool = createHeightTool(terrainPanel.height, {
    ...terrainHost,
    label: (kind) => copy.terrain.strokeLabels[kind as keyof typeof copy.terrain.strokeLabels],
  });
  const groundTool = createGroundTool(terrainPanel.ground, {
    ...terrainHost,
    label: copy.terrain.groundStroke,
  });
  /** The left button's tool follows the panel's tab; a stroke already begun finishes on the tool that began it. */
  let stroking: PointerTool | null = null;
  const terrainBrush: PointerTool = {
    radius: () => (terrainPanel.tab() === 'height' ? heightTool : groundTool).radius(),
    resize: (direction) => (terrainPanel.tab() === 'height' ? heightTool : groundTool).resize(direction),
    down(cell) {
      stroking = terrainPanel.tab() === 'height' ? heightTool : groundTool;
      stroking.down(cell);
    },
    move: (cell) => stroking?.move(cell),
    up() {
      stroking?.up();
      stroking = null;
    },
  };
  // Terrain changes reach the scene once a frame, however many pointer events made them.
  let pendingRegion: CellRegion | null = null;
  let terrainFrame = 0;
  const showTerrain = (region: CellRegion): void => {
    const document = session.terrainDocument(preview.terrainRules);
    if (document !== null) preview.refreshTerrain(region, document.lanes);
  };
  session.onTerrainChange((region) => {
    pendingRegion = pendingRegion === null ? region : unionOf(pendingRegion, region);
    if (terrainFrame !== 0) return;
    terrainFrame = requestAnimationFrame(() => {
      terrainFrame = 0;
      const due = pendingRegion;
      pendingRegion = null;
      if (due !== null) showTerrain(due);
    });
  });
  /** A rebuild that finished while a stroke was open shows the map as of the last commit: bring the stroke back. */
  const refreshStrokeInProgress = (): void => {
    const document = session.terrainDocument(preview.terrainRules);
    if (session.strokeOpen && document !== null) {
      showTerrain({ x0: 0, y0: 0, x1: document.width, y1: document.height });
    }
  };

  /** What the overlay says: the map being drawn, else the map being read, else nothing. */
  let reading = false;
  let drawing = 0;
  const updateBusy = (): void => {
    if (drawing > 0) busy.show(copy.busy.drawing);
    else if (reading) busy.show(copy.busy.reading);
    else busy.hide();
  };

  let shownFiles: WorldInputs | undefined;
  let shownOpening = 0;
  let opening = 0;

  /** `quiet` keeps the overlay off, for a rebuild the author does not wait for: the ground already shows the edit. */
  const draw = async (
    documents: Parameters<typeof preview.show>[0],
    reframe: boolean,
    quiet = false,
  ): Promise<void> => {
    drawFailed.hidden = true;
    if (!quiet) {
      drawing++;
      updateBusy();
    }
    await nextPaint();
    try {
      await preview.show(documents, reframe);
      refreshStrokeInProgress();
    } catch (err: unknown) {
      drawFailed.textContent = formatMessage(copy.previewFailed, {
        reason: err instanceof Error ? err.message : String(err),
      });
      drawFailed.hidden = false;
    } finally {
      if (!quiet) {
        drawing--;
        updateBusy();
      }
    }
  };

  let saving = false;

  const render = (view: EditorView | null): void => {
    headerPanel.update(view);
    missionsPanel.update(view, preview.content, mapTextLanguage(currentLocale()));
    problems.update(view);
    empty.hidden = view !== null;
    titleName.textContent = view === null ? copy.noMap : titleOf(view);
    dirtyMark.hidden = !view?.dirty;
    undoButton.disabled = view?.undoLabel === undefined;
    undoButton.title =
      view?.undoLabel === undefined ? '' : formatMessage(copy.undoTitle, { label: view.undoLabel });
    const unsavable = view === null || view.validation?.problems.some((p) => p.severity === 'error') === true;
    saveButton.disabled = saveAsButton.disabled = unsavable || saving;
    saveButton.title =
      view === null
        ? ''
        : unsavable
          ? copy.save.blockedByErrors
          : view.origin.destination === null
            ? copy.save.saveAsTitle
            : formatMessage(copy.save.saveTitle, { name: view.origin.destination.name });
    redoButton.disabled = view?.redoLabel === undefined;
    redoButton.title =
      view?.redoLabel === undefined ? '' : formatMessage(copy.redoTitle, { label: view.redoLabel });
    if (view === null || view.validating || session.strokeOpen) return;
    const files = worldFilesOf(view.source);
    const validation = view.validation;
    const map = validation?.map;
    reading = false;
    if (validation === null || map === undefined) {
      updateBusy();
      return;
    }
    if (shownFiles !== undefined && sameWorldFiles(files, shownFiles) && shownOpening === opening) return;
    layersPanel.update(countLayers(map.terrain));
    const quiet =
      shownFiles !== undefined && shownOpening === opening && onlyTerrainEdited(files, shownFiles);
    void draw({ terrain: map.terrain, script: map.script, validation }, shownOpening !== opening, quiet);
    shownFiles = files;
    shownOpening = opening;
  };
  session.subscribe(render);
  render(null);

  const failOpen = (message: string): void => {
    openError.textContent = message;
    openError.hidden = false;
  };
  const openMap = async ({ name, tree, from, destination }: PickedMap): Promise<void> => {
    if (session.view?.dirty === true && !window.confirm(copy.discardConfirm)) return;
    openError.hidden = true;
    saveNotice.hidden = true;
    opening++;
    shownFiles = undefined;
    layersPanel.update(null);
    void preview.show(null, false);
    reading = true;
    updateBusy();
    await nextPaint();
    try {
      session.open(name, tree, from, destination);
    } catch (err) {
      reading = false;
      updateBusy();
      if (!(err instanceof MapEditError)) throw err;
      failOpen(
        err.kind === 'no-map'
          ? copy.noMapInFolder
          : err.kind === 'several-maps'
            ? copy.severalMapsInFolder
            : formatMessage(copy.openFailed, { reason: err.message }),
      );
    }
  };
  const choose = (kind: OpenKind) => (): void => {
    pickMap(
      kind,
      (picked) => void openMap(picked),
      (err: unknown) => {
        failOpen(
          formatMessage(copy.openFailed, { reason: err instanceof Error ? err.message : String(err) }),
        );
      },
    );
  };
  openButton.addEventListener('click', choose('folder'));
  emptyOpen.addEventListener('click', choose('folder'));
  openFileButton.addEventListener('click', choose('file'));
  emptyOpenFile.addEventListener('click', choose('file'));
  const saver = createSaveController(session, createSaveDialogs(root), platformPicker());
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  const announce = (outcome: SaveOutcome): void => {
    clearTimeout(noticeTimer);
    if (outcome.kind === 'cancelled') return;
    saveNotice.hidden = false;
    if (outcome.kind === 'saved') {
      saveNotice.className = 'ed-notice ok ed-save-notice';
      const { name, download } = outcome.destination;
      saveNotice.textContent = formatMessage(download === true ? copy.save.downloaded : copy.save.saved, {
        name,
      });
      noticeTimer = setTimeout(() => {
        saveNotice.hidden = true;
      }, 5000);
      return;
    }
    saveNotice.className = 'ed-notice err ed-save-notice';
    const { error } = outcome;
    const reason = error instanceof Error ? error.message : String(error);
    saveNotice.textContent =
      error instanceof PartialWriteError
        ? formatMessage(copy.save.partial, {
            written: error.written.length,
            total: error.total,
            failed: error.failed,
            reason,
          })
        : formatMessage(copy.save.failed, { reason });
  };
  const run = async (action: () => Promise<SaveOutcome>): Promise<void> => {
    if (saving) return;
    saving = true;
    render(session.view);
    saveNotice.hidden = true;
    try {
      announce(await action());
    } finally {
      saving = false;
      render(session.view);
    }
  };
  const save = (): Promise<void> => run(() => saver.save());
  const saveAs = (): Promise<void> => run(() => saver.saveAs());
  saveButton.addEventListener('click', () => void save());
  saveAsButton.addEventListener('click', () => void saveAs());
  undoButton.addEventListener('click', () => session.undo());
  redoButton.addEventListener('click', () => session.redo());

  addEventListener('keydown', (event) => {
    if (dialogOpen() || !(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === 's') {
      event.preventDefault();
      if (!saveButton.disabled) void (event.shiftKey ? saveAs() : save());
      return;
    }
    if (isTextField(event.target)) return;
    if (key === 'z' && !event.shiftKey) session.undo();
    else if (key === 'y' || (key === 'z' && event.shiftKey)) session.redo();
    else return;
    event.preventDefault();
  });
  addEventListener('beforeunload', (event) => {
    if (session.view?.dirty !== true) return;
    event.preventDefault();
    event.returnValue = '';
  });
}
