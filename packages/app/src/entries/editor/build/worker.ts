import type { MessageEndpoint } from '../../../session/worker/port.js';
import type { BuildReply, BuildRequest } from './protocol.js';
import { serveBuilds } from './serve.js';

// A dedicated worker's global scope posts and listens as its `Worker` does from the other side; the
// DOM typings the app compiles against describe a window instead.
const scope = globalThis as unknown as MessageEndpoint;
const serve = serveBuilds((reply: BuildReply) => scope.postMessage(reply, []));
scope.addEventListener('message', (event) => void serve(event.data as BuildRequest));
