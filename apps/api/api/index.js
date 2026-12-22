// Vercel Function entry: every request is rewritten here (see vercel.json) and handled
// by the compiled NestJS application from `dist/` (built by `nest build`).
import { getServerlessHandler } from '../dist/src/serverless.js';

export default async function handler(req, res) {
  const app = await getServerlessHandler();
  return app(req, res);
}
