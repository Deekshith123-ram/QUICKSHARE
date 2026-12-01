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
  getSignalStore,
  sanitizeIdArray,
  sanitizeText,
  serializePeersForDevice,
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
    const deviceId = token ? verifyDeviceToken(token, secret) : null;

    if (!deviceId) {
      sendJson(res, 401, { error: 'UNAUTHORIZED', message: 'Valid session token required.' });
      return;
    }

    const body = await readJsonBody(req, 16 * 1024);
    const device = await store.getDevice(deviceId);
    if (!device) {
      sendJson(res, 404, { error: 'SESSION_EXPIRED', message: 'Device registration expired; re-registering.' });
      return;
    }

    if (body.name !== undefined) {
      device.name = sanitizeText(body.name, 48, device.name);
    }
    if (typeof body.discoverable === 'boolean') {
      device.discoverable = body.discoverable;
    }
    if (typeof body.backgroundCapable === 'boolean') {
      device.backgroundCapable = body.backgroundCapable;
    }
    if (body.trustedIds !== undefined) {
      device.trustedIds = sanitizeIdArray(body.trustedIds, 50);
    }
    device.lastSeen = Date.now();

    await store.putDevice(device, 120);
    await store.setCodeMapping(device.pairingCode, device.id, 900);

    const [allDevices, events] = await Promise.all([
      store.listActiveDevices(),
      store.drainEvents(device.id),
    ]);

    sendJson(res, 200, {
      pairingCode: device.pairingCode,
      devices: serializePeersForDevice(device, allDevices),
      events,
    });
  } catch (err) {
    handleApiError(res, err);
  }
}
