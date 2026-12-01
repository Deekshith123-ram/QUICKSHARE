import type { IncomingMessage, ServerResponse } from 'http';
import { handlePreflight, sendJson } from './_lib/http.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (handlePreflight(req, res)) return;

  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Use GET.' });
    return;
  }

  const rawStun =
    process.env.STUN_URLS ||
    process.env.VITE_STUN_URLS ||
    'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302';

  const stunList = rawStun
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.startsWith('stun:') || s.startsWith('stuns:'));

  const iceServers: Array<Record<string, unknown>> = [];
  if (stunList.length > 0) {
    iceServers.push({ urls: stunList });
  }

  const turnUrl = (process.env.TURN_URL || '').trim();
  const turnUsername = (process.env.TURN_USERNAME || '').trim();
  const turnCredential = (process.env.TURN_CREDENTIAL || '').trim();

  if (turnUrl && (turnUrl.startsWith('turn:') || turnUrl.startsWith('turns:'))) {
    const turnEntry: Record<string, unknown> = { urls: turnUrl };
    if (turnUsername) turnEntry.username = turnUsername;
    if (turnCredential) turnEntry.credential = turnCredential;
    iceServers.push(turnEntry);
  }

  sendJson(res, 200, {
    iceServers,
    turnConfigured: Boolean(turnUrl),
  });
}
