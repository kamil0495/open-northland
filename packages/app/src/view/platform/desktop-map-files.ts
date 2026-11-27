import type { DesktopMapPick } from './desktop-bridge.js';

/** A place a native dialog picked, named to the shell by this token only. */
export interface DesktopMapTarget {
  readonly token: string;
  readonly name: string;
}

export type DesktopMapFilesPick =
  | (Extract<DesktopMapPick, { readonly kind: 'picked' }> & { readonly target?: DesktopMapTarget })
  | Exclude<DesktopMapPick, { readonly kind: 'picked' }>;

export type DesktopTargetChoice =
  | { readonly kind: 'chosen'; readonly target: DesktopMapTarget }
  | { readonly kind: 'cancelled' };

export type DesktopWriteResult =
  | { readonly kind: 'written' }
  | {
      readonly kind: 'failed';
      readonly written: readonly string[];
      readonly failed: string;
      readonly total: number;
      readonly message: string;
    };

export interface DesktopFileToWrite {
  readonly path: string;
  readonly bytes: Uint8Array;
}

/** The map editor's file access in the desktop shell. */
export interface DesktopMapFiles {
  open(kind: 'archive' | 'folder'): Promise<DesktopMapFilesPick>;
  chooseFolder(): Promise<DesktopTargetChoice>;
  chooseFile(suggestedName: string): Promise<DesktopTargetChoice>;
  writeFolder(token: string, files: readonly DesktopFileToWrite[]): Promise<DesktopWriteResult>;
  writeFile(token: string, bytes: Uint8Array): Promise<DesktopWriteResult>;
}

export function desktopMapFiles(): DesktopMapFiles | null {
  return typeof window === 'undefined' ? null : (window.desktop?.mapFiles ?? null);
}
