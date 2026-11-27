import { openMapSource } from '@open-northland/map-editor';
import { describe, expect, it } from 'vitest';
import { treeOf } from '../../../../../map-import/test/support/folder.js';
import { plaintextMap } from '../../../../../map-import/test/support/maps.js';
import { createBuildClient } from '../../../../src/entries/editor/build/client.js';
import type { BuildRequest } from '../../../../src/entries/editor/build/protocol.js';
import { serveBuilds } from '../../../../src/entries/editor/build/serve.js';
import type { SessionPort } from '../../../../src/session/worker/port.js';

/** A port whose far end is the build server itself, answering as a worker would. */
function inProcessPort(): { port: SessionPort; failWorker: (error: Error) => void } {
  let receive: (message: unknown, receiveMs: number) => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const serve = serveBuilds((reply) => queueMicrotask(() => receive(reply, 0)));
  const port: SessionPort = {
    post: (message) => void serve(message as BuildRequest),
    listen: (next) => {
      receive = next;
    },
    listenFailure: (next) => {
      fail = next;
    },
    close: () => undefined,
  };
  return { port, failWorker: (error) => fail(error) };
}

const source = openMapSource(treeOf(plaintextMap('Wyspa')));

describe('createBuildClient', () => {
  it('converts a map through the worker', async () => {
    const client = createBuildClient(null, inProcessPort().port);

    const validation = await client.validate(source);

    expect(validation.problems).toEqual([]);
    expect(validation.map?.meta.name).toEqual({ pol: 'Wyspa' });
  });

  it('refuses a world for a validation it did not make', async () => {
    const client = createBuildClient(null, inProcessPort().port);

    await expect(client.world({ problems: [] })).rejects.toThrow('did not come from');
  });

  it('turns the worker failing into a refusal of what it still owed', async () => {
    const { port, failWorker } = inProcessPort();
    const client = createBuildClient(null, port);
    const pending = client.validate(source);

    failWorker(new Error('worker gone'));

    await expect(pending).rejects.toThrow('worker gone');
  });
});
