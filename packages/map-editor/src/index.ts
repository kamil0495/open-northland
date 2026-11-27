export {
  applyHeaderEdit,
  type MapHeaderEdit,
  type MapHeaderView,
  readMapHeader,
} from './header/header.js';
export { EditHistory, type MapEdit } from './history.js';
export { type LostFeature, lostInFormat } from './save/capabilities.js';
export {
  changedFiles,
  type ExportedFile,
  exportedFiles,
  exportMapSource,
  folderLayoutOf,
  type MapExport,
  type SaveFormat,
} from './save/export.js';
export {
  MapEditError,
  type MapEditFailure,
  type MapSource,
  openMapSource,
  readSourceFile,
  writeSourceFile,
} from './source/source.js';
export { type MapProblem, type MapValidation, validateMapSource } from './validate.js';
