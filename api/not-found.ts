import type { IncomingMessage, ServerResponse } from 'http';
import { sendJson } from './_lib/http.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const path = (req.url || '/api').split('?')[0];
  sendJson(res, 404, {
    error: 'NOT_FOUND',
    message: `API route not found: ${path}`,
  });
}
