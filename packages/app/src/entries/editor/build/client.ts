import { type MapSource, type MapValidation, materialiseSource } from '@open-northland/map-editor';
import { endpointPort, type SessionPort } from '../../../session/worker/port.js';
import type { BuildArt, BuildReply, BuildRequest, BuiltWorld } from './protocol.js';

/** The editor's side of the build worker: map conversion and world building, each an answer awaited. */
export interface BuildClient {
  /** Converts `source` as the importer would. */
  validate(source: MapSource): Promise<MapValidation>;
  /** The unplayed world of a map `validate` converted; refused once a later validation replaced it. */
  world(validation: MapValidation): Promise<BuiltWorld>;
  dispose(): void;
}

interface Waiting {
  readonly resolve: (reply: BuildReply & { readonly kind: 'validated' | 'world' }) => void;
  readonly reject: (error: Error) => void;
}

function spawnPort(): SessionPort {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return endpointPort(worker, () => worker.terminate());
}

/** Starts the worker, which takes `art` once so the maps it builds do not carry it. */
export function createBuildClient(art: BuildArt | null, port: SessionPort = spawnPort()): BuildClient {
  const waiting = new Map<number, Waiting>();
  const validationIds = new WeakMap<MapValidation, number>();
  let next = 0;

  const failAll = (error: Error): void => {
    for (const [, pending] of waiting) pending.reject(error);
    waiting.clear();
  };
  port.listen((message) => {
    const reply = message as BuildReply;
    const pending = waiting.get(reply.id);
    if (pending === undefined) return;
    waiting.delete(reply.id);
    if (reply.kind === 'failed') pending.reject(new Error(reply.message));
    else pending.resolve(reply);
  });
  port.listenFailure(failAll);

  const ask = (request: BuildRequest & { readonly id: number }): Promise<BuildReply> =>
    new Promise((resolve, reject) => {
      waiting.set(request.id, { resolve, reject });
      port.post(request);
    });
  port.post({ kind: 'init', art } satisfies BuildRequest);

  return {
    async validate(source) {
      const id = ++next;
      const { tree, folder } = materialiseSource(source);
      const reply = await ask({ kind: 'validate', id, tree, folder });
      if (reply.kind !== 'validated') throw new Error('the build worker answered another question');
      validationIds.set(reply.validation, id);
      return reply.validation;
    },
    async world(validation) {
      const id = validationIds.get(validation);
      if (id === undefined) throw new Error('the validation did not come from this build worker');
      const reply = await ask({ kind: 'world', id });
      if (reply.kind !== 'world') throw new Error('the build worker answered another question');
      return reply.world;
    },
    dispose() {
      failAll(new Error('the build worker was closed'));
      port.close();
    },
  };
}
