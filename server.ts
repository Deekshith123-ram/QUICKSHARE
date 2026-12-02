import express from 'express';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs';
import { WebSocketServer, WebSocket } from 'ws';
import healthHandler from './api/health.ts';
import iceServersHandler from './api/ice-servers.ts';
import signalRegisterHandler from './api/signal/register.ts';
import signalHeartbeatHandler from './api/signal/heartbeat.ts';
import signalPairHandler from './api/signal/pair.ts';
import signalRtcHandler from './api/signal/rtc.ts';
import { sendJson } from './api/_lib/http.ts';

type PlatformType = 'Android' | 'iPhone' | 'Windows' | 'Mac' | 'Linux' | 'Web';

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  name: string;
  platform: PlatformType;
  discoverable: boolean;
  pairingCode: string;
  connectedAt: number;
  pairedWith: Set<string>;
  trustedIds: Set<string>;
  lastSeen: number;
  backgroundCapable: boolean;
  signalStrength?: number;
  discoverySource: 'local-network' | 'bluetooth' | 'pairing-code';
}

const VALID_PLATFORMS = new Set<string>([
  'Android',
  'iPhone',
  'Windows',
  'Mac',
  'Linux',
  'Web',
]);

function sanitizeText(input: unknown, maxLen: number, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function sanitizePlatform(input: unknown): PlatformType {
  if (input === 'iOS') return 'iPhone';
  if (input === 'macOS') return 'Mac';
  if (typeof input === 'string' && VALID_PLATFORMS.has(input)) {
    return input as PlatformType;
  }
  return 'Web';
}

function sanitizeIdArray(input: unknown, maxCount: number): Set<string> {
  const result = new Set<string>();
  if (!Array.isArray(input)) return result;
  for (const item of input.slice(0, maxCount)) {
    const id = sanitizeText(item, 64, '');
    if (id) result.add(id);
  }
  return result;
}

function sanitizeSignalStrength(input: unknown): number | undefined {
  if (typeof input !== 'number' || !Number.isFinite(input)) return undefined;
  if (input < -120 || input > 0) return undefined;
  return Math.round(input);
}

function generatePairingCode(existingCodes: Set<string>): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    const num = crypto.randomInt(100000, 999999);
    const code = String(num);
    if (!existingCodes.has(code)) {
      return code;
    }
  }
  return String(crypto.randomInt(100000, 999999));
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const port = Number(process.env.PORT) || 3000;

  app.all('/api/health', (req, res) => {
    void healthHandler(req, res);
  });
  app.all('/api/ice-servers', (req, res) => {
    void iceServersHandler(req, res);
  });
  app.all('/api/signal/register', (req, res) => {
    void signalRegisterHandler(req, res);
  });
  app.all('/api/signal/heartbeat', (req, res) => {
    void signalHeartbeatHandler(req, res);
  });
  app.all('/api/signal/pair', (req, res) => {
    void signalPairHandler(req, res);
  });
  app.all('/api/signal/rtc', (req, res) => {
    void signalRtcHandler(req, res);
  });
  app.get('/api/download-debug-apk', (_req, res) => {
    const apkPath = path.resolve(
      process.cwd(),
      'android/app/build/outputs/apk/debug/app-debug.apk'
    );
    if (!fs.existsSync(apkPath)) {
      sendJson(res, 404, {
        error: 'APK_NOT_FOUND',
        message: 'Debug APK has not been built in this workspace.',
      });
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Cache-Control', 'no-store');
    res.download(apkPath, 'QuickShare-debug.apk');
  });
  app.use('/api', (req, res) => {
    sendJson(res, 404, {
      error: 'NOT_FOUND',
      message: `API route not found: ${req.originalUrl.split('?')[0]}`,
    });
  });

  app.use(express.json({ limit: '64kb' }));

  const clients = new Map<string, ConnectedClient>();
  const codeToClientId = new Map<string, string>();
  const codeLookupAttempts = new Map<string, { count: number; resetAt: number }>();
  const pendingPairTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 2 * 1024 * 1024,
  });

  function safeSend(ws: WebSocket, payload: Record<string, unknown>) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function pairKey(a: string, b: string): string {
    return a < b ? `${a}:${b}` : `${b}:${a}`;
  }

  function clearPairTimer(a: string, b: string) {
    const key = pairKey(a, b);
    const timer = pendingPairTimers.get(key);
    if (timer) {
      clearTimeout(timer);
      pendingPairTimers.delete(key);
    }
  }

  function serializePeersFor(viewerId: string) {
    const viewer = clients.get(viewerId);
    const list: Array<Record<string, unknown>> = [];
    for (const peer of clients.values()) {
      if (peer.id === viewerId) continue;
      const isPaired = viewer ? viewer.pairedWith.has(peer.id) : false;
      const isMutuallyTrusted =
        Boolean(viewer && viewer.trustedIds.has(peer.id) && peer.trustedIds.has(viewer.id));
      if (!peer.discoverable && !isPaired) continue;

      const record: Record<string, unknown> = {
        id: peer.id,
        name: peer.name,
        platform: peer.platform,
        discoverable: peer.discoverable,
        connectedAt: peer.connectedAt,
        paired: isPaired,
        trusted: isMutuallyTrusted,
        backgroundCapable: peer.backgroundCapable,
        connectionStatus: isPaired ? 'connected' : 'available',
        discoverySource: peer.discoverySource,
      };
      if (typeof peer.signalStrength === 'number') {
        record.signalStrength = peer.signalStrength;
      }
      list.push(record);
    }
    return list;
  }

  function broadcastDeviceDirectory() {
    for (const client of clients.values()) {
      safeSend(client.ws, {
        type: 'devices:list',
        devices: serializePeersFor(client.id),
      });
    }
  }

  wss.on('connection', (ws) => {
    let clientId: string | null = null;

    ws.on('message', (raw, isBinary) => {
      if (isBinary) return;

      let msg: Record<string, unknown>;
      try {
        const parsed = JSON.parse(raw.toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        msg = parsed as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'device:register') {
        const requestedId = sanitizeText(msg.deviceId, 64, '');
        const assignedId = requestedId || crypto.randomUUID();
        const name = sanitizeText(msg.name, 48, 'QuickShare Device');
        const platform = sanitizePlatform(msg.platform);
        const discoverable = typeof msg.discoverable === 'boolean' ? msg.discoverable : true;
        const trustedIds = sanitizeIdArray(msg.trustedIds, 50);
        const requestedPairedIds = sanitizeIdArray(msg.pairedPeerIds, 50);
        const prevCodeCandidate = sanitizeText(msg.previousPairingCode, 16, '').replace(/\D/g, '');
        const signalStrength = sanitizeSignalStrength(msg.signalStrength);
        const backgroundCapable = typeof msg.backgroundCapable === 'boolean' ? msg.backgroundCapable : true;

        const existing = clients.get(assignedId);
        if (existing) {
          codeToClientId.delete(existing.pairingCode);
          if (existing.ws !== ws && existing.ws.readyState === WebSocket.OPEN) {
            existing.ws.close(1000, 'Session replaced');
          }
        }

        const existingCodes = new Set(codeToClientId.keys());
        let pairingCode = '';
        if (
          prevCodeCandidate.length === 6 &&
          (!codeToClientId.has(prevCodeCandidate) || codeToClientId.get(prevCodeCandidate) === assignedId)
        ) {
          pairingCode = prevCodeCandidate;
        } else {
          pairingCode = generatePairingCode(existingCodes);
        }

        const restoredPairs = existing ? existing.pairedWith : new Set<string>();

        // Reconnect mutually trusted or previously paired peers automatically
        for (const other of clients.values()) {
          if (other.id === assignedId) continue;
          const mutuallyTrusted = trustedIds.has(other.id) && other.trustedIds.has(assignedId);
          const previouslyPaired =
            requestedPairedIds.has(other.id) && other.pairedWith.has(assignedId);
          if (mutuallyTrusted || previouslyPaired) {
            restoredPairs.add(other.id);
            other.pairedWith.add(assignedId);
          }
        }

        const clientRecord: ConnectedClient = {
          id: assignedId,
          ws,
          name,
          platform,
          discoverable,
          pairingCode,
          connectedAt: Date.now(),
          pairedWith: restoredPairs,
          trustedIds,
          lastSeen: Date.now(),
          backgroundCapable,
          signalStrength,
          discoverySource: 'local-network',
        };

        clientId = assignedId;
        clients.set(assignedId, clientRecord);
        codeToClientId.set(pairingCode, assignedId);

        safeSend(ws, {
          type: 'device:registered',
          deviceId: assignedId,
          pairingCode,
          devices: serializePeersFor(assignedId),
        });

        // Notify peers that this device is reachable for any pending deliveries
        for (const peer of clients.values()) {
          if (peer.id !== assignedId) {
            safeSend(peer.ws, {
              type: 'peer:online',
              peerId: assignedId,
              peerName: name,
              peerPlatform: platform,
              backgroundCapable,
            });
          }
        }

        broadcastDeviceDirectory();
        return;
      }

      if (!clientId) return;
      const sender = clients.get(clientId);
      if (!sender) return;
      sender.lastSeen = Date.now();

      if (type === 'ping') {
        safeSend(ws, { type: 'pong', timestamp: Date.now() });
        return;
      }

      if (type === 'device:update') {
        if (msg.name !== undefined) {
          sender.name = sanitizeText(msg.name, 48, sender.name);
        }
        if (typeof msg.discoverable === 'boolean') {
          sender.discoverable = msg.discoverable;
        }
        if (msg.trustedIds !== undefined) {
          sender.trustedIds = sanitizeIdArray(msg.trustedIds, 50);
        }
        if (typeof msg.backgroundCapable === 'boolean') {
          sender.backgroundCapable = msg.backgroundCapable;
        }
        if (msg.signalStrength !== undefined) {
          sender.signalStrength = sanitizeSignalStrength(msg.signalStrength);
        }
        broadcastDeviceDirectory();
        return;
      }

      if (type === 'code:refresh') {
        codeToClientId.delete(sender.pairingCode);
        const newCode = generatePairingCode(new Set(codeToClientId.keys()));
        sender.pairingCode = newCode;
        codeToClientId.set(newCode, sender.id);
        safeSend(sender.ws, {
          type: 'code:updated',
          pairingCode: newCode,
        });
        return;
      }

      if (type === 'pair:by-code') {
        const now = Date.now();
        const limiter = codeLookupAttempts.get(sender.id) || { count: 0, resetAt: now + 60_000 };
        if (now > limiter.resetAt) {
          limiter.count = 0;
          limiter.resetAt = now + 60_000;
        }
        limiter.count += 1;
        codeLookupAttempts.set(sender.id, limiter);

        if (limiter.count > 20) {
          safeSend(sender.ws, {
            type: 'pair:error',
            code: 'rate-limited',
            message: 'Too many pairing attempts. Wait a moment and try again.',
          });
          return;
        }

        const rawCode = sanitizeText(msg.code, 16, '').replace(/\D/g, '');
        if (rawCode.length !== 6) {
          safeSend(sender.ws, {
            type: 'pair:error',
            code: 'invalid-code',
            message: 'Enter a valid 6-digit pairing code.',
          });
          return;
        }

        const targetId = codeToClientId.get(rawCode);
        if (!targetId || targetId === sender.id) {
          safeSend(sender.ws, {
            type: 'pair:error',
            code: 'not-found',
            message: 'No active device matched that pairing code.',
          });
          return;
        }

        const target = clients.get(targetId);
        if (!target) {
          safeSend(sender.ws, {
            type: 'pair:error',
            code: 'offline',
            message: 'Target device is currently offline.',
          });
          return;
        }

        sender.pairedWith.add(target.id);
        target.pairedWith.add(sender.id);

        safeSend(sender.ws, {
          type: 'pair:confirmed',
          peer: {
            id: target.id,
            name: target.name,
            platform: target.platform,
            discoverable: target.discoverable,
            connectedAt: target.connectedAt,
            paired: true,
            connectionStatus: 'connected',
          },
        });

        safeSend(target.ws, {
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

        broadcastDeviceDirectory();
        return;
      }

      if (type === 'pair:request') {
        const targetId = sanitizeText(msg.targetId, 64, '');
        const target = clients.get(targetId);
        if (!target || target.id === sender.id) {
          safeSend(ws, {
            type: 'pair:error',
            code: 'offline',
            message: 'Device is no longer available nearby.',
          });
          return;
        }

        // If mutually trusted already, restore connection directly
        if (sender.trustedIds.has(target.id) && target.trustedIds.has(sender.id)) {
          sender.pairedWith.add(target.id);
          target.pairedWith.add(sender.id);

          safeSend(sender.ws, {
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
          safeSend(target.ws, {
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
          broadcastDeviceDirectory();
          return;
        }

        const key = pairKey(sender.id, target.id);
        clearPairTimer(sender.id, target.id);
        const timer = setTimeout(() => {
          pendingPairTimers.delete(key);
          safeSend(sender.ws, {
            type: 'pair:timeout',
            peerId: target.id,
            peerName: target.name,
          });
        }, 30_000);
        pendingPairTimers.set(key, timer);

        safeSend(target.ws, {
          type: 'pair:incoming',
          peer: {
            id: sender.id,
            name: sender.name,
            platform: sender.platform,
          },
        });
        return;
      }

      if (type === 'pair:respond') {
        const targetId = sanitizeText(msg.targetId, 64, '');
        const accept = Boolean(msg.accept);
        const trust = Boolean(msg.trust);
        const target = clients.get(targetId);
        if (!target) return;

        clearPairTimer(sender.id, target.id);

        if (accept) {
          sender.pairedWith.add(target.id);
          target.pairedWith.add(sender.id);
          if (trust) {
            sender.trustedIds.add(target.id);
          }

          safeSend(sender.ws, {
            type: 'pair:confirmed',
            peer: {
              id: target.id,
              name: target.name,
              platform: target.platform,
              discoverable: target.discoverable,
              connectedAt: target.connectedAt,
              paired: true,
              trusted: sender.trustedIds.has(target.id) && target.trustedIds.has(sender.id),
              connectionStatus: 'connected',
            },
          });
          safeSend(target.ws, {
            type: 'pair:confirmed',
            peer: {
              id: sender.id,
              name: sender.name,
              platform: sender.platform,
              discoverable: sender.discoverable,
              connectedAt: sender.connectedAt,
              paired: true,
              trusted: sender.trustedIds.has(target.id) && target.trustedIds.has(sender.id),
              connectionStatus: 'connected',
            },
          });
          broadcastDeviceDirectory();
        } else {
          safeSend(target.ws, {
            type: 'pair:declined',
            peerId: sender.id,
            peerName: sender.name,
          });
        }
        return;
      }

      if (type === 'pair:disconnect') {
        const targetId = sanitizeText(msg.targetId, 64, '');
        clearPairTimer(sender.id, targetId);
        sender.pairedWith.delete(targetId);
        const target = clients.get(targetId);
        if (target) {
          target.pairedWith.delete(sender.id);
          safeSend(target.ws, {
            type: 'pair:disconnected',
            peerId: sender.id,
          });
        }
        safeSend(sender.ws, {
          type: 'pair:disconnected',
          peerId: targetId,
        });
        broadcastDeviceDirectory();
        return;
      }

      if (
        type === 'rtc:signal' ||
        type === 'transfer:offer' ||
        type === 'transfer:accept' ||
        type === 'transfer:decline' ||
        type === 'transfer:cancel' ||
        type === 'transfer:pause' ||
        type === 'transfer:resume' ||
        type === 'transfer:relay-chunk' ||
        type === 'transfer:file-done' ||
        type === 'transfer:complete' ||
        type === 'transfer:ack'
      ) {
        const targetId = sanitizeText(msg.targetId, 64, '');
        const target = clients.get(targetId);
        if (!target) {
          safeSend(ws, {
            type: 'transfer:peer-offline',
            targetId,
            transferId: sanitizeText(msg.transferId, 64, ''),
          });
          return;
        }

        if (type === 'transfer:accept') {
          sender.pairedWith.add(target.id);
          target.pairedWith.add(sender.id);
        }

        safeSend(target.ws, {
          ...msg,
          senderId: sender.id,
          senderName: sender.name,
          senderPlatform: sender.platform,
          senderPaired: target.pairedWith.has(sender.id),
          senderTrusted: target.trustedIds.has(sender.id) && sender.trustedIds.has(target.id),
        });
        return;
      }
    });

    ws.on('close', () => {
      if (!clientId) return;
      const existing = clients.get(clientId);
      if (existing && existing.ws === ws) {
        codeToClientId.delete(existing.pairingCode);
        clients.delete(clientId);
        codeLookupAttempts.delete(clientId);
        for (const peer of clients.values()) {
          clearPairTimer(clientId, peer.id);
          if (peer.pairedWith.has(clientId)) {
            safeSend(peer.ws, {
              type: 'peer:offline',
              peerId: clientId,
            });
          }
        }
        broadcastDeviceDirectory();
      }
    });
  });

  const heartbeatInterval = setInterval(() => {
    const cutoff = Date.now() - 90_000;
    for (const [id, client] of clients.entries()) {
      if (client.lastSeen < cutoff && client.ws.readyState !== WebSocket.OPEN) {
        codeToClientId.delete(client.pairingCode);
        clients.delete(id);
      }
    }
  }, 30_000);

  server.on('close', () => {
    clearInterval(heartbeatInterval);
    for (const timer of pendingPairTimers.values()) {
      clearTimeout(timer);
    }
    pendingPairTimers.clear();
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    if (process.env.DISABLE_HMR === 'true') {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
export class ErrorOverlay {}
export function createHotContext() {
  return {
    accept() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
    data: {},
  };
}
export function injectQuery(url) {
  return url;
}
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
`);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(`QuickShare server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start QuickShare server:', err);
  process.exit(1);
});
