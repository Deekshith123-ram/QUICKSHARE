import type { IncomingMessage, ServerResponse } from 'http';
import {
  extractBearerToken,
  handleApiError,
  handlePreflight,
  readJsonBody,
  sendJson,
  verifyDeviceToken,
} from '../_lib/http.ts';
import {
  generateSixDigitCode,
  getSignalStore,
  sanitizeText,
} from '../_lib/store.ts';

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

    const body = await readJsonBody(req, 16 * 1024);
    const action = sanitizeText(body.type, 40, '');

    if (action === 'code:refresh') {
      await store.deleteCodeMapping(sender.pairingCode);
      let nextCode = generateSixDigitCode();
      for (let i = 0; i < 10; i++) {
        const owner = await store.getDeviceIdByCode(nextCode);
        if (!owner) break;
        nextCode = generateSixDigitCode();
      }
      sender.pairingCode = nextCode;
      sender.lastSeen = Date.now();
      await store.putDevice(sender, 120);
      await store.setCodeMapping(nextCode, sender.id, 900);
      sendJson(res, 200, { type: 'code:updated', pairingCode: nextCode });
      return;
    }

    if (action === 'pair:by-code') {
      const attempts = await store.incrementCodeRateLimit(sender.id, 60);
      if (attempts > 20) {
        sendJson(res, 429, {
          type: 'pair:error',
          code: 'rate-limited',
          message: 'Too many pairing attempts. Wait a moment and try again.',
        });
        return;
      }

      const rawCode = sanitizeText(body.code, 16, '').replace(/\D/g, '');
      if (rawCode.length !== 6) {
        sendJson(res, 400, {
          type: 'pair:error',
          code: 'invalid-code',
          message: 'Enter a valid 6-digit pairing code.',
        });
        return;
      }

      const targetId = await store.getDeviceIdByCode(rawCode);
      if (!targetId || targetId === sender.id) {
        sendJson(res, 404, {
          type: 'pair:error',
          code: 'not-found',
          message: 'No active device matched that pairing code.',
        });
        return;
      }

      const target = await store.getDevice(targetId);
      if (!target) {
        sendJson(res, 404, {
          type: 'pair:error',
          code: 'offline',
          message: 'Target device is currently offline.',
        });
        return;
      }

      if (!sender.pairedWith.includes(target.id)) sender.pairedWith.push(target.id);
      if (!target.pairedWith.includes(sender.id)) target.pairedWith.push(sender.id);
      await Promise.all([store.putDevice(sender, 120), store.putDevice(target, 120)]);

      const targetPeer = {
        id: target.id,
        name: target.name,
        platform: target.platform,
        discoverable: target.discoverable,
        connectedAt: target.connectedAt,
        paired: true,
        connectionStatus: 'connected',
      };

      await store.pushEvent(target.id, {
        type: 'pair:confirmed',
        peer: {
          id: sender.id,
          name: sender.name,
          platform: sender.platform,
          discoverable: sender.discoverable,
          connectedAt: sender.connectedAt,
          paired: true,
          connectionStatus: 'connected',
        },
      });

      sendJson(res, 200, { type: 'pair:confirmed', peer: targetPeer });
      return;
    }

    if (action === 'pair:request') {
      const targetId = sanitizeText(body.targetId, 64, '');
      const target = targetId ? await store.getDevice(targetId) : null;
      if (!target || target.id === sender.id) {
        sendJson(res, 404, {
          type: 'pair:error',
          code: 'offline',
          message: 'Device is no longer available nearby.',
        });
        return;
      }

      const mutuallyTrusted =
        sender.trustedIds.includes(target.id) && target.trustedIds.includes(sender.id);
      if (mutuallyTrusted) {
        if (!sender.pairedWith.includes(target.id)) sender.pairedWith.push(target.id);
        if (!target.pairedWith.includes(sender.id)) target.pairedWith.push(sender.id);
        await Promise.all([store.putDevice(sender, 120), store.putDevice(target, 120)]);

        await store.pushEvent(target.id, {
          type: 'pair:confirmed',
          peer: {
            id: sender.id,
            name: sender.name,
            platform: sender.platform,
            discoverable: sender.discoverable,
            connectedAt: sender.connectedAt,
            paired: true,
            trusted: true,
            connectionStatus: 'connected',
          },
        });

        sendJson(res, 200, {
          type: 'pair:confirmed',
          peer: {
            id: target.id,
            name: target.name,
            platform: target.platform,
            discoverable: target.discoverable,
            connectedAt: target.connectedAt,
            paired: true,
            trusted: true,
            connectionStatus: 'connected',
          },
        });
        return;
      }

      await store.pushEvent(target.id, {
        type: 'pair:incoming',
        peer: {
          id: sender.id,
          name: sender.name,
          platform: sender.platform,
        },
      });
      sendJson(res, 200, { ok: true });
      return;
    }

    if (action === 'pair:respond') {
      const targetId = sanitizeText(body.targetId, 64, '');
      const accept = Boolean(body.accept);
      const trust = Boolean(body.trust);
      const target = targetId ? await store.getDevice(targetId) : null;
      if (!target) {
        sendJson(res, 404, { error: 'TARGET_OFFLINE', message: 'Peer device is offline.' });
        return;
      }

      if (accept) {
        if (!sender.pairedWith.includes(target.id)) sender.pairedWith.push(target.id);
        if (!target.pairedWith.includes(sender.id)) target.pairedWith.push(sender.id);
        if (trust && !sender.trustedIds.includes(target.id)) {
          sender.trustedIds.push(target.id);
        }
        await Promise.all([store.putDevice(sender, 120), store.putDevice(target, 120)]);

        const mutuallyTrusted =
          sender.trustedIds.includes(target.id) && target.trustedIds.includes(sender.id);
        await store.pushEvent(target.id, {
          type: 'pair:confirmed',
          peer: {
            id: sender.id,
            name: sender.name,
            platform: sender.platform,
            discoverable: sender.discoverable,
            connectedAt: sender.connectedAt,
            paired: true,
            trusted: mutuallyTrusted,
            connectionStatus: 'connected',
          },
        });
        sendJson(res, 200, {
          type: 'pair:confirmed',
          peer: {
            id: target.id,
            name: target.name,
            platform: target.platform,
            discoverable: target.discoverable,
            connectedAt: target.connectedAt,
            paired: true,
            trusted: mutuallyTrusted,
            connectionStatus: 'connected',
          },
        });
      } else {
        await store.pushEvent(target.id, {
          type: 'pair:declined',
          peerId: sender.id,
          peerName: sender.name,
        });
        sendJson(res, 200, { ok: true });
      }
      return;
    }

    if (action === 'pair:disconnect') {
      const targetId = sanitizeText(body.targetId, 64, '');
      sender.pairedWith = sender.pairedWith.filter((id) => id !== targetId);
      await store.putDevice(sender, 120);
      const target = targetId ? await store.getDevice(targetId) : null;
      if (target) {
        target.pairedWith = target.pairedWith.filter((id) => id !== sender.id);
        await store.putDevice(target, 120);
        await store.pushEvent(target.id, {
          type: 'pair:disconnected',
          peerId: sender.id,
        });
      }
      sendJson(res, 200, { type: 'pair:disconnected', peerId: targetId });
      return;
    }

    sendJson(res, 400, { error: 'UNKNOWN_ACTION', message: 'Unsupported pairing action.' });
  } catch (err) {
    handleApiError(res, err);
  }
}
