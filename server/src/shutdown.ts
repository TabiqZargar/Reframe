import type { Server } from 'node:http';

export const DEFAULT_SHUTDOWN_GRACE_MS = 10_000;
export const DEFAULT_SHUTDOWN_DEADLINE_MS = 15_000;

export interface GracefulShutdownOptions {
  gracePeriodMs?: number;
  deadlineMs?: number;
  logger?: (message: string) => void;
  exit?: (code: number) => void;
}

export interface GracefulShutdownController {
  shutdown: (signal?: string) => Promise<number>;
  dispose: () => void;
  isShuttingDown: () => boolean;
}

function resolvePositiveInteger(
  value: number | undefined,
  fallback: number,
  name: string,
): number {
  const resolved = value === undefined ? fallback : value;

  if (!Number.isInteger(resolved) || resolved < 1) {
    throw new RangeError(`${name} must be a positive integer`);
  }

  return resolved;
}

function errorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.length > 0) {
      return code;
    }
  }

  return error instanceof Error ? error.name : 'UnknownError';
}

export function createGracefulShutdown(
  server: Server,
  options: GracefulShutdownOptions = {},
): GracefulShutdownController {
  const gracePeriodMs = resolvePositiveInteger(
    options.gracePeriodMs,
    DEFAULT_SHUTDOWN_GRACE_MS,
    'gracePeriodMs',
  );
  const deadlineMs = resolvePositiveInteger(
    options.deadlineMs,
    DEFAULT_SHUTDOWN_DEADLINE_MS,
    'deadlineMs',
  );
  const log = options.logger ?? ((message: string) => console.info(message));

  if (deadlineMs < gracePeriodMs) {
    throw new RangeError('deadlineMs must not be less than gracePeriodMs');
  }

  let shutdownPromise: Promise<number> | null = null;
  let drainTimer: NodeJS.Timeout | undefined;
  let deadlineTimer: NodeJS.Timeout | undefined;

  const shutdown = (signal = 'SIGTERM'): Promise<number> => {
    if (shutdownPromise) {
      return shutdownPromise;
    }

    log(`Shutting down (${signal}); draining in-flight requests.`);

    shutdownPromise = new Promise<number>((resolve) => {
      let settled = false;
      let deadlineReached = false;

      const settle = (code: number) => {
        if (settled) {
          return;
        }

        settled = true;

        if (drainTimer) {
          clearTimeout(drainTimer);
          drainTimer = undefined;
        }
        if (deadlineTimer) {
          clearTimeout(deadlineTimer);
          deadlineTimer = undefined;
        }

        resolve(code);
      };

      server.close((error) => {
        if (error && errorCode(error) !== 'ERR_SERVER_NOT_RUNNING') {
          log(`HTTP server close failed (${errorCode(error)}).`);
        }

        settle(deadlineReached ? 1 : 0);
      });

      server.closeIdleConnections();

      drainTimer = setTimeout(() => {
        log('Shutdown grace period elapsed; closing remaining connections.');
        server.closeAllConnections();
      }, gracePeriodMs);

      deadlineTimer = setTimeout(() => {
        deadlineReached = true;
        log('Shutdown deadline reached; forcing shutdown.');
        server.closeAllConnections();
        settle(1);
      }, deadlineMs);
    });

    return shutdownPromise;
  };

  return {
    shutdown,
    dispose: () => {
      if (shutdownPromise) {
        return;
      }

      if (drainTimer) {
        clearTimeout(drainTimer);
        drainTimer = undefined;
      }
      if (deadlineTimer) {
        clearTimeout(deadlineTimer);
        deadlineTimer = undefined;
      }
    },
    isShuttingDown: () => shutdownPromise !== null,
  };
}

export function installGracefulShutdown(
  server: Server,
  options: GracefulShutdownOptions = {},
): GracefulShutdownController {
  const controller = createGracefulShutdown(server, options);
  const exit = options.exit ?? ((code: number) => process.exit(code));
  let exitCalled = false;

  const finish = (code: number) => {
    if (exitCalled) {
      return;
    }

    exitCalled = true;
    exit(code);
  };

  const handleSignal = (signal: NodeJS.Signals) => {
    if (controller.isShuttingDown()) {
      return;
    }

    void controller.shutdown(signal).then(finish);
  };

  const onSigterm = () => handleSignal('SIGTERM');
  const onSigint = () => handleSignal('SIGINT');

  process.on('SIGTERM', onSigterm);
  process.on('SIGINT', onSigint);

  return {
    shutdown: controller.shutdown,
    dispose: () => {
      process.off('SIGTERM', onSigterm);
      process.off('SIGINT', onSigint);
      controller.dispose();
    },
    isShuttingDown: controller.isShuttingDown,
  };
}
