import { MapEditError } from '@open-northland/map-editor';
import { currentLocale, formatMessage, mapTextLanguage, messages } from '../../i18n/index.js';
import { createBusyOverlay, nextPaint } from './busy.js';
import { node } from './dom.js';
import { createHeaderPanel } from './header/header-panel.js';
import { pickMapFolder } from './open-folder.js';
import { ALL_LAYERS, countLayers } from './preview/layers.js';
import { createLayersPanel } from './preview/layers-panel.js';
import { createMapPreview, type PreviewView } from './preview/map-preview.js';
import { sameWorldFiles, worldFilesOf } from './preview/world-files.js';
import { createProblemsPanel } from './problems-panel.js';
import { EditorSession, type EditorView } from './session.js';
import { titleOf } from './title.js';
import './editor.css';

function isTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/**
 * The `?editor` entry: opens a map folder, shows its terrain and objects and edits its header. The map
 * is the folder's own files held in an {@link EditorSession}; the panels read it and write edits back.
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

  const headerPanel = createHeaderPanel(mapTextLanguage(currentLocale()), (label, edit) =>
    session.editHeader(label, edit),
  );
  props.append(headerPanel.element);

  const button = (label: string, className = 'ed-btn'): HTMLButtonElement => {
    const element = node('button', className, label);
    element.type = 'button';
    return element;
  };
  const openButton = button(copy.open, 'ed-btn primary');
  const undoButton = button(copy.undo);
  const redoButton = button(copy.redo);
  const titleName = node('span', 'ed-title-name', copy.noMap);
  const dirtyMark = node('span', 'ed-dirty', `● ${copy.unsaved}`);
  dirtyMark.hidden = true;
  const title = node('span', 'ed-title');
  title.append(titleName, dirtyMark);
  top.append(node('b', '', copy.title), title, node('span', 'ed-spacer'), openButton, undoButton, redoButton);
  rail.append(node('div', 'ed-tool on', copy.toolHeader));

  const empty = node('div', 'ed-empty');
  const openError = node('div', 'ed-notice err');
  openError.hidden = true;
  const emptyOpen = button(copy.open, 'ed-btn primary');
  empty.append(node('h1', '', copy.empty.title), node('p', '', copy.empty.detail), openError, emptyOpen);
  const status = node('div', 'ed-status');
  status.hidden = true;
  const flat = node('div', 'ed-flat', copy.previewFlat);
  flat.hidden = true;
  const drawFailed = node('div', 'ed-draw-failed ed-notice err');
  drawFailed.hidden = true;
  const busy = createBusyOverlay();
  stage.append(empty, status, flat, drawFailed, busy.element);
  document.body.append(root);

  // The buttons wake once the preview stands, so no early click opens a map nothing can draw.
  openButton.disabled = emptyOpen.disabled = true;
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
  openButton.disabled = emptyOpen.disabled = false;
  busy.hide();
  addEventListener('resize', () => preview.invalidate());

  /** What the overlay says: the map being drawn, else the map being read, else nothing. */
  let reading = false;
  let drawing = 0;
  const updateBusy = (): void => {
    if (drawing > 0) busy.show(copy.busy.drawing);
    else if (reading) busy.show(copy.busy.reading);
    else busy.hide();
  };

  let shownFiles: readonly (Uint8Array | undefined)[] | undefined;
  let shownOpening = 0;
  let opening = 0;

  const draw = async (documents: Parameters<typeof preview.show>[0], reframe: boolean): Promise<void> => {
    drawFailed.hidden = true;
    drawing++;
    updateBusy();
    await nextPaint();
    try {
      await preview.show(documents, reframe);
    } catch (err: unknown) {
      drawFailed.textContent = formatMessage(copy.previewFailed, {
        reason: err instanceof Error ? err.message : String(err),
      });
      drawFailed.hidden = false;
    } finally {
      drawing--;
      updateBusy();
    }
  };

  const render = (view: EditorView | null): void => {
    headerPanel.update(view);
    problems.update(view);
    empty.hidden = view !== null;
    titleName.textContent = view === null ? copy.noMap : titleOf(view);
    dirtyMark.hidden = !view?.dirty;
    undoButton.disabled = view?.undoLabel === undefined;
    undoButton.title =
      view?.undoLabel === undefined ? '' : formatMessage(copy.undoTitle, { label: view.undoLabel });
    redoButton.disabled = view?.redoLabel === undefined;
    redoButton.title =
      view?.redoLabel === undefined ? '' : formatMessage(copy.redoTitle, { label: view.redoLabel });
    if (view === null || view.validating) return;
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
    void draw({ terrain: map.terrain, script: map.script, validation }, shownOpening !== opening);
    shownFiles = files;
    shownOpening = opening;
  };
  session.subscribe(render);
  render(null);

  const failOpen = (message: string): void => {
    openError.textContent = message;
    openError.hidden = false;
  };
  const openFolder = async (name: string, tree: Parameters<EditorSession['open']>[1]): Promise<void> => {
    if (session.view?.dirty === true && !window.confirm(copy.discardConfirm)) return;
    openError.hidden = true;
    opening++;
    shownFiles = undefined;
    layersPanel.update(null);
    void preview.show(null, false);
    reading = true;
    updateBusy();
    await nextPaint();
    try {
      session.open(name, tree);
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
  const choose = (): void => {
    pickMapFolder(
      ({ name, tree }) => void openFolder(name, tree),
      (err: unknown) => {
        failOpen(
          formatMessage(copy.openFailed, { reason: err instanceof Error ? err.message : String(err) }),
        );
      },
    );
  };
  openButton.addEventListener('click', choose);
  emptyOpen.addEventListener('click', choose);
  undoButton.addEventListener('click', () => session.undo());
  redoButton.addEventListener('click', () => session.redo());

  addEventListener('keydown', (event) => {
    if (isTextField(event.target) || !(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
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
