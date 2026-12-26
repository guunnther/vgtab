import { serve } from '@hono/node-server';
import { createApp } from './app';

const port = Number(process.env.PORT ?? 8787);
const hostname = process.env.HOST ?? '0.0.0.0';
const { app } = createApp();

console.log(`VGTab API listening on http://${hostname}:${port}`);
serve({
  fetch: app.fetch,
  port,
  hostname,
});
