import type { AnalysisErrorResponse, AnalysisSuccessResponse } from '@reframe/shared';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeStyle, env, GEMINI_MODEL } from './gemini.js';
import { installGracefulShutdown } from './shutdown.js';

export interface AnalysisRateLimitOptions {
  windowMs?: number;
  limit?: number;
}

export type TrustProxySetting = false | 1 | 'loopback';

export interface CreateAppOptions {
  clientDistDir?: string;
  analysisRateLimit?: AnalysisRateLimitOptions;
  analysisBodyTimeoutMs?: number;
  maxConcurrentAnalyses?: number;
  trustProxy?: TrustProxySetting;
}

export interface ServerTimeoutOptions {
  requestTimeoutMs?: number;
  headersTimeoutMs?: number;
  keepAliveTimeoutMs?: number;
}

const DEFAULT_MAX_CONCURRENT_ANALYSES = 4;

export function resolveTrustProxy(value: string | undefined): TrustProxySetting {
  const normalized = value?.trim().toLowerCase();

  if (!normalized || normalized === 'false' || normalized === '0') {
    return false;
  }

  if (normalized === 'loopback') {
    return 'loopback';
  }

  if (normalized === '1') {
    return 1;
  }

  throw new RangeError(
    'TRUST_PROXY must be unset, "false", "loopback", or "1"',
  );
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

function resolveMaxConcurrentAnalyses(value: number | undefined): number {
  return resolvePositiveInteger(
    value,
    DEFAULT_MAX_CONCURRENT_ANALYSES,
    'maxConcurrentAnalyses',
  );
}

const DEFAULT_ANALYSIS_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_ANALYSIS_RATE_LIMIT_MAX = 20;
const DEFAULT_ANALYSIS_BODY_TIMEOUT_MS = 30_000;
export const DEFAULT_REQUEST_TIMEOUT_MS = 60_000;
export const DEFAULT_HEADERS_TIMEOUT_MS = 15_000;
export const DEFAULT_KEEP_ALIVE_TIMEOUT_MS = 5_000;

export function configureServerTimeouts(
  server: Server,
  options: ServerTimeoutOptions = {},
): Server {
  const requestTimeoutMs = resolvePositiveInteger(
    options.requestTimeoutMs,
    DEFAULT_REQUEST_TIMEOUT_MS,
    'requestTimeoutMs',
  );
  const headersTimeoutMs = resolvePositiveInteger(
    options.headersTimeoutMs,
    DEFAULT_HEADERS_TIMEOUT_MS,
    'headersTimeoutMs',
  );
  const keepAliveTimeoutMs = resolvePositiveInteger(
    options.keepAliveTimeoutMs,
    DEFAULT_KEEP_ALIVE_TIMEOUT_MS,
    'keepAliveTimeoutMs',
  );

  if (headersTimeoutMs > requestTimeoutMs) {
    throw new RangeError('headersTimeoutMs must not exceed requestTimeoutMs');
  }

  server.requestTimeout = requestTimeoutMs;
  server.headersTimeout = headersTimeoutMs;
  server.keepAliveTimeout = keepAliveTimeoutMs;

  return server;
}

function readHttpStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }

  const status = (error as { status?: unknown }).status;
  if (typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599) {
    return status;
  }

  const statusCode = (error as { statusCode?: unknown }).statusCode;
  if (
    typeof statusCode === 'number' &&
    Number.isInteger(statusCode) &&
    statusCode >= 400 &&
    statusCode <= 599
  ) {
    return statusCode;
  }

  return undefined;
}

function errorCodeForStatus(status: number): string {
  if (status === 413) {
    return 'image_too_large';
  }
  if (status === 408) {
    return 'request_timeout';
  }
  if (status === 404) {
    return 'not_found';
  }
  return 'invalid_request';
}

export const DEFAULT_CLIENT_DIST_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'client',
  'dist',
);

const ASSET_DIRECTORY_PREFIX = '/assets/';
const STATIC_ASSET_EXTENSIONS = new Set([
  '.avif',
  '.cjs',
  '.css',
  '.eot',
  '.gif',
  '.ico',
  '.jpeg',
  '.jpg',
  '.js',
  '.json',
  '.map',
  '.mjs',
  '.mp3',
  '.mp4',
  '.otf',
  '.pdf',
  '.png',
  '.svg',
  '.ttf',
  '.txt',
  '.wasm',
  '.wav',
  '.webm',
  '.webmanifest',
  '.webp',
  '.woff',
  '.woff2',
  '.xml',
]);

function isStaticAssetRequest(pathname: string): boolean {
  if (pathname.startsWith(ASSET_DIRECTORY_PREFIX)) {
    return true;
  }

  return STATIC_ASSET_EXTENSIONS.has(extname(pathname).toLowerCase());
}

const { PORT } = env;

export function createApp(options: CreateAppOptions = {}) {
  const maxConcurrentAnalyses = resolveMaxConcurrentAnalyses(
    options.maxConcurrentAnalyses,
  );
  const analysisBodyTimeoutMs = resolvePositiveInteger(
    options.analysisBodyTimeoutMs,
    DEFAULT_ANALYSIS_BODY_TIMEOUT_MS,
    'analysisBodyTimeoutMs',
  );
  let activeAnalyses = 0;

  const tryAcquireAnalysisPermit = (): (() => void) | null => {
    if (activeAnalyses >= maxConcurrentAnalyses) {
      return null;
    }

    activeAnalyses += 1;
    let released = false;

    return () => {
      if (released) {
        return;
      }

      released = true;
      activeAnalyses -= 1;
    };
  };

  const clientDistDir = resolve(options.clientDistDir ?? DEFAULT_CLIENT_DIST_DIR);
  const clientIndexPath = join(clientDistDir, 'index.html');
  const hasFrontendBuild = existsSync(clientIndexPath);
  const analysisRateLimit = options.analysisRateLimit ?? {};
  const trustProxy = options.trustProxy ?? resolveTrustProxy(env.TRUST_PROXY);
  const app = express();
  app.set('trust proxy', trustProxy);
  const analysisLimiter = rateLimit({
    validate: {
      xForwardedForHeader: false,
      forwardedHeader: false,
    },
    windowMs: analysisRateLimit.windowMs ?? DEFAULT_ANALYSIS_RATE_LIMIT_WINDOW_MS,
    limit: analysisRateLimit.limit ?? DEFAULT_ANALYSIS_RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_request, response) => {
      const body: AnalysisErrorResponse = { ok: false, error: 'rate_limit_exceeded' };
      response.status(429).json(body);
    },
  });
  const jsonBodyParser = express.json({ limit: '4mb' });
  const parseAnalysisBody = (
    request: Request,
    response: Response,
    next: NextFunction,
  ) => {
    if (request.complete) {
      jsonBodyParser(request, response, next);
      return;
    }

    let timedOut = false;
    let timer: NodeJS.Timeout | undefined;
    const cleanup = () => {
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      response.off('finish', cleanup);
      response.off('close', cleanup);
    };

    response.once('finish', cleanup);
    response.once('close', cleanup);

    timer = setTimeout(() => {
      timedOut = true;
      cleanup();

      if (response.headersSent || response.writableEnded || response.destroyed) {
        return;
      }

      const body: AnalysisErrorResponse = { ok: false, error: 'request_timeout' };
      response.status(408).json(body);
      response.once('finish', () => request.destroy());
    }, analysisBodyTimeoutMs);
    timer.unref();

    jsonBodyParser(request, response, (error) => {
      cleanup();

      if (timedOut || response.destroyed) {
        return;
      }

      next(error);
    });
  };

  app.use(helmet({ contentSecurityPolicy: false }));

  app.get('/api/health', (_request, response) => {
    response.json({
      status: 'ok',
      service: 'reframe',
      uptime: Number(process.uptime().toFixed(2)),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/ready', (_request, response) => {
    if (env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 0) {
      response.json({ ok: true, status: 'ready', service: 'reframe' });
      return;
    }

    response.status(503).json({ ok: false, status: 'not_ready', service: 'reframe' });
  });

  app.post('/api/analyze-style', analysisLimiter, parseAnalysisBody, async (request, response, next) => {
    const controller = new AbortController();
    const onClose = () => {
      if (!response.writableFinished) {
        controller.abort();
      }
    };
    const canWriteResponse = () =>
      !controller.signal.aborted && !response.destroyed && !response.writableEnded;
    let releaseAnalysisPermit: (() => void) | null = null;

    response.on('close', onClose);

    try {
      if (controller.signal.aborted) {
        return;
      }

      releaseAnalysisPermit = tryAcquireAnalysisPermit();

      if (!releaseAnalysisPermit) {
        if (canWriteResponse()) {
          const body: AnalysisErrorResponse = { ok: false, error: 'analysis_overloaded' };
          response.status(503).json(body);
        }
        return;
      }

      if (controller.signal.aborted) {
        return;
      }

      const result = await analyzeStyle(request.body, { signal: controller.signal });

      if (!result.ok && 'cancelled' in result) {
        return;
      }

      if (!canWriteResponse()) {
        return;
      }

      if (!result.ok) {
        const body: AnalysisErrorResponse = { ok: false, error: result.error };
        response.status(result.status).json(body);
        return;
      }

      const body: AnalysisSuccessResponse = {
        ok: true,
        model: GEMINI_MODEL,
        profile: result.profile,
        prompts: result.prompts,
      };
      response.json(body);
    } catch (error) {
      if (canWriteResponse()) {
        next(error);
      }
    } finally {
      releaseAnalysisPermit?.();
      response.off('close', onClose);
    }
  });

  app.use(jsonBodyParser);

  app.use('/api', (_request, response) => {
    const body: AnalysisErrorResponse = { ok: false, error: 'not_found' };
    response.status(404).json(body);
  });

  if (hasFrontendBuild) {
    app.use(express.static(clientDistDir, { index: false, dotfiles: 'deny', redirect: false }));

    app.use((request: Request, response: Response, next: NextFunction) => {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        next();
        return;
      }

      if (request.path === '/api' || request.path.startsWith('/api/')) {
        next();
        return;
      }

      if (isStaticAssetRequest(request.path)) {
        response.status(404).type('text/plain; charset=utf-8').send('Not found');
        return;
      }

      response.sendFile(clientIndexPath, (error) => {
        if (error) {
          next(error);
        }
      });
    });
  } else {
    app.use((_request, response) => {
      const body: AnalysisErrorResponse = { ok: false, error: 'frontend_build_missing' };
      response.status(503).json(body);
    });
  }

  app.use((error: unknown, _request: Request, response: Response, next: NextFunction) => {
    if (response.headersSent) {
      next(error);
      return;
    }

    const status = readHttpStatus(error);

    if (status !== undefined && status >= 400 && status <= 499) {
      const body: AnalysisErrorResponse = { ok: false, error: errorCodeForStatus(status) };
      response.status(status).json(body);
      return;
    }

    const errorName = error instanceof Error ? error.name : 'UnknownError';
    console.error(`Unexpected request error (${errorName})`);

    const body: AnalysisErrorResponse = { ok: false, error: 'internal_error' };
    response.status(500).json(body);
  });

  return app;
}

export const app = createApp();
export default app;

const isEntryPoint =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  const server = app.listen(PORT, () => {
    console.log(`ReFrame listening on port ${PORT}`);
  });
  configureServerTimeouts(server);
  installGracefulShutdown(server);
}
