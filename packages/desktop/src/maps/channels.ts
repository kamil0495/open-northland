/** IPC channels for atomic installed-map snapshots and pack replacement. */
export const LIST_MAPS_CHANNEL = 'maps:list';
export const READ_MAP_CHANNEL = 'maps:read';
export const COMMIT_MAPS_CHANNEL = 'maps:commit';
export const READ_MAP_FILE_CHANNEL = 'maps:read-file';

export const PICK_LOCAL_MAP_CHANNEL = 'maps:pick';
export const CANCEL_LOCAL_MAP_PICK_CHANNEL = 'maps:cancel-pick';
export const READ_MAP_SOURCE_CHANNEL = 'maps:read-source';
export const DROP_LOCAL_MAP_CHANNEL = 'maps:drop';

/** The editor's way to open a map it can write back to, and to write it. */
export const OPEN_MAP_FILES_CHANNEL = 'map-files:open';
export const CHOOSE_MAP_FOLDER_CHANNEL = 'map-files:choose-folder';
export const CHOOSE_MAP_FILE_CHANNEL = 'map-files:choose-file';
export const WRITE_MAP_FOLDER_CHANNEL = 'map-files:write-folder';
export const WRITE_MAP_FILE_CHANNEL = 'map-files:write-file';
