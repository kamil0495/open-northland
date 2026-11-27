import { describe, expect, it } from 'vitest';
import {
  EDITOR_MIN_ZOOM,
  fitCamera,
  visibleSize,
  windowCamera,
} from '../../../../src/entries/editor/preview/frame.js';

const bounds = { minX: -34, minY: -38, width: 1000, height: 500 };

describe('visibleSize', () => {
  it('leaves the map what the panels do not cover, never less than a pixel', () => {
    expect(visibleSize(1280, 800, { left: 56, top: 40, right: 340, bottom: 150 })).toEqual({
      width: 884,
      height: 610,
    });
    expect(visibleSize(100, 100, { left: 80, top: 80, right: 80, bottom: 80 })).toEqual({
      width: 1,
      height: 1,
    });
  });
});

describe('fitCamera', () => {
  it('centres the whole map in the view', () => {
    const camera = fitCamera(bounds, { width: 500, height: 500 });
    const scale = camera.scale ?? 1;

    expect(scale).toBeCloseTo(0.5);
    expect(250 - (bounds.minX + bounds.width / 2) * scale).toBeCloseTo(camera.offsetX);
    expect(250 - (bounds.minY + bounds.height / 2) * scale).toBeCloseTo(camera.offsetY);
  });

  it('does not magnify a small map past 1:1', () => {
    expect(fitCamera(bounds, { width: 9000, height: 9000 }).scale).toBe(1);
  });

  it('zooms out to the editor floor for a map larger than the view', () => {
    expect(fitCamera({ ...bounds, width: 90000, height: 90000 }, { width: 500, height: 500 }).scale).toBe(
      EDITOR_MIN_ZOOM,
    );
  });
});

describe('windowCamera', () => {
  it('moves a view-local camera to the window origin the renderer draws from', () => {
    const camera = { offsetX: 10, offsetY: 20, scale: 0.5 };

    expect(windowCamera(camera, { left: 56, top: 40, right: 0, bottom: 0 })).toEqual({
      offsetX: 66,
      offsetY: 60,
      scale: 0.5,
    });
  });
});
