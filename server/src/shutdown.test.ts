import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request, type ClientRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import {
  createGracefulShutdown,
  installGracefulShutdown,
  type GracefulShutdownController,
} from './shutdown.js';

interface HttpResponse {
  status: number;
  body: string;
}

interface StartedRequest {
  response: Promise<HttpResponse>;
  request: ClientRequest;
}

function startRequest(port: number, path = '/'): StartedRequest {
  let resolveResponse!: (value: HttpResponse) => void;
  let rejectResponse!: (reason?: unknown) => void;
  const response = new Promise<HttpResponse>((resolve, reject) => {
    resolveResponse = resolve;
    rejectResponse = reject;
  });

  const clientRequest = request(
    {
      host: '127.0.0.1',
      port,
      path,
      method: 'GET',
      headers: { connection: 'close' },
    },
    (incomingResponse) => {
      let responseBody = '';
      incomingResponse.setEncoding('utf8');
      incomingResponse.on('data', (chunk: string) => {
        responseBody += chunk;
      });
      incomingResponse.on('end', () => {
        resolveResponse({
          status: incomingResponse.statusCode ?? 0,
          body: responseBody,
        });
      });
    },
  );

  clientRequest.on('error', rejectResponse);
  clientRequest.end();

  return { response, request: clientRequest };
}

async function listen(server: Server): Promise<number> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return (server.address() as AddressInfo).port;
}

async function forceClose(server: Server): Promise<void> {
  if (!server.listening) {
    return;
  }

  const closed = once(server, 'close');
  server.closeAllConnections();
  server.close();
  await closed;
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((promiseResolve) => {
    resolve = promiseResolve;
  });

  return { promise, resolve };
}

function installTestShutdown(
  server: Server,
  overrides: { gracePeriodMs?: number; deadlineMs?: number } = {},
): {
  controller: GracefulShutdownController;
  exited: Promise<number>;
  exitCalls: () => number;
  logs: () => string[];
} {
  const logs: string[] = [];
  let exitCode = 0;
  let calls = 0;
  let resolveExit!: (code: number) => void;
  const exited = new Promise<number>((resolve) => {
    resolveExit = resolve;
  });

  const controller = installGracefulShutdown(server, {
    gracePeriodMs: overrides.gracePeriodMs ?? 100,
    deadlineMs: overrides.deadlineMs ?? 500,
    logger: (message) => logs.push(message),
    exit: (code) => {
      calls += 1;
      exitCode = code;
      resolveExit(code);
    },
  });

  return {
    controller,
    exited,
    exitCalls: () => calls,
    logs: () => logs,
  };
}

async function runSignalTest(signal: NodeJS.Signals): Promise<void> {
  const server = createServer((_incoming, response) => {
    response.end('ok');
  });
  await listen(server);
  const shutdown = installTestShutdown(server);

  try {
    process.emit(signal);
    const code = await shutdown.exited;

    assert.equal(code, 0);
    assert.equal(shutdown.exitCalls(), 1);
    assert.equal(server.listening, false);
    assert.ok(shutdown.logs().some((message) => message.includes(signal)));
  } finally {
    shutdown.controller.dispose();
    await forceClose(server);
  }
}

test('handles SIGTERM shutdown', async () => {
  await runSignalTest('SIGTERM');
});

test('handles SIGINT shutdown', async () => {
  await runSignalTest('SIGINT');
});

test('ignores duplicate shutdown signals and exits once', async () => {
  const server = createServer((_incoming, response) => {
    response.end('ok');
  });
  await listen(server);
  const shutdown = installTestShutdown(server);

  try {
    process.emit('SIGTERM');
    process.emit('SIGTERM');
    process.emit('SIGINT');

    const code = await shutdown.exited;

    assert.equal(code, 0);
    assert.equal(shutdown.exitCalls(), 1);
    assert.equal(
      shutdown.logs().filter((message) => message.startsWith('Shutting down')).length,
      1,
    );
  } finally {
    shutdown.controller.dispose();
    await forceClose(server);
  }
});

test('drains an in-flight request and rejects new connections during shutdown', async () => {
  const started = deferred();
  let release!: () => void;
  const server = createServer((_incoming, response) => {
    started.resolve();
    release = () => {
      response.end('finished');
    };
  });
  const port = await listen(server);
  const shutdown = installTestShutdown(server);

  try {
    const inFlight = startRequest(port, '/slow');
    await started.promise;

    process.emit('SIGTERM');
    assert.equal(server.listening, false);

    const rejected = startRequest(port, '/new');
    await assert.rejects(rejected.response);

    release();
    const response = await inFlight.response;
    assert.equal(response.status, 200);
    assert.equal(response.body, 'finished');

    const code = await shutdown.exited;
    assert.equal(code, 0);
    assert.equal(shutdown.exitCalls(), 1);
  } finally {
    shutdown.controller.dispose();
    await forceClose(server);
  }
});

test('enforces the final shutdown deadline when close stalls', async () => {
  let closeAllCalls = 0;
  const stalledServer = {
    close: () => undefined,
    closeIdleConnections: () => undefined,
    closeAllConnections: () => {
      closeAllCalls += 1;
    },
  } as unknown as Server;
  const controller = createGracefulShutdown(stalledServer, {
    gracePeriodMs: 10,
    deadlineMs: 30,
    logger: () => undefined,
  });

  try {
    const code = await controller.shutdown('SIGTERM');

    assert.equal(code, 1);
    assert.equal(closeAllCalls, 2);
  } finally {
    controller.dispose();
  }
});

test('rejects invalid shutdown timing options', () => {
  const server = createServer();

  assert.throws(
    () => createGracefulShutdown(server, { gracePeriodMs: 0 }),
    RangeError,
  );
  assert.throws(
    () =>
      createGracefulShutdown(server, {
        gracePeriodMs: 100,
        deadlineMs: 50,
      }),
    RangeError,
  );
});
