import type { IncomingMessage, ServerResponse } from 'http';
import {
  extractBearerToken,
  handleApiError,
  handlePreflight,
  readJsonBody,
  sendJson,
  verifyDeviceToken,
} from '../_lib/http.ts';
import { getSignalStore, sanitizeText } from '../_lib/store.ts';

const ALLOWED_SIGNAL_TYPES = new Set([
  'rtc:signal',
  'transfer:offer',
  'transfer:accept',
  'transfer:decline',
  'transfer:cancel',
  'transfer:pause',
  'transfer:resume',
  'transfer:file-done',
  'transfer:complete',
  'transfer:ack',
]);

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (handlePreflight(req, res)) return;

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Use POST.' });
    return;
  }

  try {
    const store = getSignalStore();
    const secret = await store.getOrCreateSessionSecret();
    const token = extractBearerToken(req);
    const senderId = token ? verifyDeviceToken(token, secret) : null;

    if (!senderId) {
      sendJson(res, 401, { error: 'UNAUTHORIZED', message: 'Valid session token required.' });
      return;
    }

    const sender = await store.getDevice(senderId);
    if (!sender) {
      sendJson(res, 404, { error: 'SESSION_EXPIRED', message: 'Device registration expired.' });
      return;
    }

    // Strict 32 KB limit: Vercel Functions only carry WebRTC SDP/ICE & tiny control metadata.
    const body = await readJsonBody(req, 32 * 1024);
    const msgType = sanitizeText(body.type, 48, '');

    if (msgType === 'transfer:relay-chunk') {
      sendJson(res, 413, {
        error: 'RELAY_NOT_SUPPORTED_ON_VERCEL',
        message:
          'File payload chunks cannot be routed through Vercel Serverless Functions. Transfers use direct WebRTC DataChannel peer-to-peer.',
      });
      return;
    }

    if (!ALLOWED_SIGNAL_TYPES.has(msgType)) {
      sendJson(res, 400, { error: 'INVALID_SIGNAL_TYPE', message: 'Unsupported signaling message type.' });
      return;
    }

    const targetId = sanitizeText(body.targetId, 64, '');
    const target = targetId ? await store.getDevice(targetId) : null;

    if (!target) {
      sendJson(res, 200, {
        delivered: false,
        offlineEvent: {
          type: 'transfer:peer-offline',
          targetId,
          transferId: sanitizeText(body.transferId, 64, ''),
        },
      });
      return;
    }

    if (msgType === 'transfer:accept') {
      if (!sender.pairedWith.includes(target.id)) sender.pairedWith.push(target.id);
      if (!target.pairedWith.includes(sender.id)) target.pairedWith.push(sender.id);
      await Promise.all([store.putDevice(sender, 120), store.putDevice(target, 120)]);
    }

    await store.pushEvent(target.id, {
      ...body,
      type: msgType,
      senderId: sender.id,
      senderName: sender.name,
      senderPlatform: sender.platform,
      senderPaired: target.pairedWith.includes(sender.id),
      senderTrusted:
        target.trustedIds.includes(sender.id) && sender.trustedIds.includes(target.id),
    });

    sendJson(res, 200, { delivered: true });
  } catch (err) {
    handleApiError(res, err);
  }
}
