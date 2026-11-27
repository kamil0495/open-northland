import { openMapSource } from '@open-northland/map-editor';
import { describe, expect, it } from 'vitest';
import { treeOf } from '../../../../../map-import/test/support/folder.js';
import { plaintextMap } from '../../../../../map-import/test/support/maps.js';
import type { BuildReply } from '../../../../src/entries/editor/build/protocol.js';
import { serveBuilds } from '../../../../src/entries/editor/build/serve.js';

function server(): { replies: BuildReply[]; serve: ReturnType<typeof serveBuilds> } {
  const replies: BuildReply[] = [];
  return { replies, serve: serveBuilds((reply) => replies.push(reply)) };
}

const source = openMapSource(treeOf(plaintextMap('Wyspa')));

describe('serveBuilds', () => {
  it('answers a validation with the importer verdict', async () => {
    const { replies, serve } = server();

    await serve({ kind: 'validate', id: 1, tree: source.tree, folder: source.folder });

    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatchObject({ kind: 'validated', id: 1 });
    const reply = replies[0];
    if (reply?.kind !== 'validated') throw new Error('expected a validation');
    expect(reply.validation.map?.meta.name).toEqual({ pol: 'Wyspa' });
  });

  it('builds no world without the game content', async () => {
    const { replies, serve } = server();
    await serve({ kind: 'init', art: null });
    await serve({ kind: 'validate', id: 1, tree: source.tree, folder: source.folder });

    await serve({ kind: 'world', id: 1 });

    expect(replies.at(-1)).toMatchObject({ kind: 'failed', id: 1 });
  });

  it('refuses a world for a map a later validation replaced', async () => {
    const { replies, serve } = server();
    await serve({ kind: 'validate', id: 1, tree: source.tree, folder: source.folder });
    await serve({ kind: 'validate', id: 2, tree: source.tree, folder: source.folder });

    await serve({ kind: 'world', id: 1 });

    expect(replies.at(-1)).toMatchObject({ kind: 'failed', id: 1 });
  });
});
