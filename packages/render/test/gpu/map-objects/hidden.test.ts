import { Container, Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { MapObjectLayer, type MapObjectSprite } from '../../../src/gpu/map-objects/index.js';
import { TextureCache } from '../../../src/gpu/textures/texture-cache.js';
import { FRAME_0, FRAME_1, tallSprites, WIDE } from './support.js';

const object = (decor: boolean): MapObjectSprite => ({
  x: 0,
  y: 0,
  source: Texture.WHITE.source,
  frames: [FRAME_0, FRAME_1],
  scale: 1,
  decor,
  phase: 0,
});

describe('MapObjectLayer.setHidden', () => {
  it('draws neither decor nor tall objects while hidden, and brings both back unbuilt', () => {
    const spriteLayer = new Container();
    const layer = new MapObjectLayer(spriteLayer, new TextureCache());
    layer.set([object(true), object(false)]);
    const decorVisible = () => layer.decorContainer.children[0]?.visible;

    layer.update(WIDE, 0);
    expect([decorVisible(), tallSprites(spriteLayer).length]).toEqual([true, 1]);

    layer.setHidden(true);
    layer.update(WIDE, 0);
    expect([decorVisible(), tallSprites(spriteLayer).length]).toEqual([false, 0]);

    layer.setHidden(false);
    layer.update(WIDE, 0);
    expect([decorVisible(), tallSprites(spriteLayer).length]).toEqual([true, 1]);
    layer.destroy();
  });
});
