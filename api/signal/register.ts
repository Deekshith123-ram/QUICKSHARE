import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import {
  extractBearerToken,
  handleApiError,
  handlePreflight,
  readJsonBody,
  sendJson,
  signDeviceToken,
  verifyDeviceToken,
} from '../_lib/http.ts';
import {
  generateSixDigitCode,
  getSignalStore,
  sanitizeIdArray,
  sanitizePlatform,
  sanitizeText,
  serializePeersForDevice,
  type StoredDevice,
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
    const body = await readJsonBody(req, 16 * 1024);

    const requestedId = sanitizeText(body.deviceId, 64, '');
    const existingToken = extractBearerToken(req);
    const verifiedTokenId = existingToken ? verifyDeviceToken(existingToken, secret) : null;

    const assignedId = requestedId || crypto.randomUUID();
    const existingDevice = await store.getDevice(assignedId);
    const prevCodeCandidate = sanitizeText(body.previousPairingCode, 16, '').replace(/\D/g, '');
    const requestedPairedIds = sanitizeIdArray(body.pairedPeerIds, 50);

    // Check if the device can safely recover its previous pairing code
    let pairingCode = '';
    if (prevCodeCandidate.length === 6) {
      const codeOwner = await store.getDeviceIdByCode(prevCodeCandidate);
      if (
        codeOwner === assignedId ||
        (!codeOwner && verifiedTokenId === assignedId)
      ) {
        pairingCode = prevCodeCandidate;
      }
    }
    if (!pairingCode && existingDevice?.pairingCode) {
      pairingCode = existingDevice.pairingCode;
    }
    if (!pairingCode) {
      for (let i = 0; i < 10; i++) {
        const candidate = generateSixDigitCode();
        const owner = await store.getDeviceIdByCode(candidate);
        if (!owner || owner === assignedId) {
          pairingCode = candidate;
          break;
        }
      }
      if (!pairingCode) pairingCode = generateSixDigitCode();
    }

    const name = sanitizeText(body.name, 48, 'QuickShare Device');
    const platform = sanitizePlatform(body.platform);
    const discoverable = typeof body.discoverable === 'boolean' ? body.discoverable : true;
    const backgroundCapable = typeof body.backgroundCapable === 'boolean' ? body.backgroundCapable : true;
    const trustedIds = sanitizeIdArray(body.trustedIds, 50);

    const allDevices = await store.listActiveDevices();
    const restoredPairs = new Set<string>(existingDevice?.pairedWith || []);

    // Recover mutual pairs & trusted peers
    const trustedSet = new Set(trustedIds);
    for (const peer of allDevices) {
      if (peer.id === assignedId) continue;
      const mutuallyTrusted = trustedSet.has(peer.id) && peer.trustedIds.includes(assignedId);
      const previouslyPaired =
        (requestedPairedIds.includes(peer.id) || peer.pairedWith.includes(assignedId)) &&
        (verifiedTokenId === assignedId || mutuallyTrusted || existingDevice?.pairedWith.includes(peer.id));
      if (mutuallyTrusted || previouslyPaired) {
        restoredPairs.add(peer.id);
        if (!peer.pairedWith.includes(assignedId)) {
          peer.pairedWith.push(assignedId);
          await store.putDevice(peer, 120);
        }
      }
    }

    const deviceRecord: StoredDevice = {
      id: assignedId,
      name,
      platform,
      discoverable,
      backgroundCapable,
      pairingCode,
      connectedAt: existingDevice?.connectedAt || Date.now(),
      pairedWith: Array.from(restoredPairs),
      trustedIds,
      lastSeen: Date.now(),
    };

    await store.putDevice(deviceRecord, 120);
    await store.setCodeMapping(pairingCode, assignedId, 900);

    // Notify online peers so pending deliveries can auto-retry
    await Promise.all(
      allDevices
        .filter((peer) => peer.id !== assignedId)
        .map((peer) =>
          store.pushEvent(peer.id, {
            type: 'peer:online',
            peerId: assignedId,
            peerName: name,
            peerPlatform: platform,
            backgroundCapable,
          })
        )
    );

    const updatedAll = await store.listActiveDevices();
    const sessionToken = await signDeviceToken(assignedId, secret);

    sendJson(res, 200, {
      type: 'device:registered',
      deviceId: assignedId,
      pairingCode,
      sessionToken,
      storeBackend: store.storeBackend,
      devices: serializePeersForDevice(deviceRecord, updatedAll),
    });
  } catch (err) {
    handleApiError(res, err);
  }
}
