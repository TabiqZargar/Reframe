import type { AnalysisErrorResponse, AnalysisSuccessResponse } from '@reframe/shared';
import express, { type NextFunction, type Request, type Response } from 'express';
import { analyzeStyle, env, GEMINI_MODEL } from './gemini.js';

const { PORT } = env;
const app = express();

app.use(express.json({ limit: '4mb' }));

app.get('/api/health', (_request, response) => {
  response.json({
    status: 'ok',
    service: 'reframe',
    uptime: Number(process.uptime().toFixed(2)),
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/analyze-style', async (request, response) => {
  const result = await analyzeStyle(request.body);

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
});

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  const status =
    typeof error === 'object' && error !== null && 'status' in error && error.status === 413
      ? 413
      : 400;

  const body: AnalysisErrorResponse = {
    ok: false,
    error: status === 413 ? 'image_too_large' : 'invalid_request',
  };
  response.status(status).json(body);
});

app.listen(PORT, () => {
  console.log(`ReFrame API ready on http://localhost:${PORT}`);
});
