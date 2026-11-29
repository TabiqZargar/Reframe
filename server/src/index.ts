import express from 'express';
import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
});

const { PORT } = envSchema.parse(process.env);

const app = express();

app.get('/api/health', (_request, response) => {
  response.json({
    status: 'ok',
    service: 'reframe',
    uptime: Number(process.uptime().toFixed(2)),
    timestamp: new Date().toISOString(),
  });
});

app.listen(PORT, () => {
  console.log(`ReFrame API ready on http://localhost:${PORT}`);
});
