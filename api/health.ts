import type { IncomingMessage, ServerResponse } from 'http';
import { getRedisConfig, isRunningOnVercel } from './_lib/store.ts';
import { handlePreflight, sendJson } from './_lib/http.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (handlePreflight(req, res)) return;

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Use GET.' });
    return;
  }

  const onVercel = isRunningOnVercel();
  const redis = getRedisConfig();
  const sharedStoreConfigured = Boolean(redis) || !onVercel;

  const payload = {
    ok: sharedStoreConfigured,
    status: sharedStoreConfigured ? 'ok' : 'degraded',
    service: 'QuickShare',
    runtime: onVercel ? 'vercel-serverless' : 'node-ws',
    websocketSupported: !onVercel,
    externalWsConfigured: Boolean(process.env.VITE_SIGNALING_WS_URL),
    sharedStoreConfigured,
    sharedStoreBackend: redis ? 'upstash-redis' : onVercel ? 'unconfigured' : 'local-memory',
    directWebRtcSupported: true,
    relayViaFunctionsSupported: false,
    timestamp: Date.now(),
  };

  if (req.method === 'HEAD') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end();
    return;
  }

  sendJson(res, 200, payload);
}
