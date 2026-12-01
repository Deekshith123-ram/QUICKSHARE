import crypto from 'crypto';

export type PlatformType = 'Android' | 'iPhone' | 'Windows' | 'Mac' | 'Linux' | 'Web';

export interface StoredDevice {
  id: string;
  name: string;
  platform: PlatformType;
  discoverable: boolean;
  backgroundCapable: boolean;
  pairingCode: string;
  connectedAt: number;
  pairedWith: string[];
  trustedIds: string[];
  lastSeen: number;
}

export interface SignalEvent {
  type: string;
  [key: string]: unknown;
}

export class SharedStoreConfigError extends Error {
  statusCode = 503;
  code = 'SHARED_STORE_NOT_CONFIGURED';

  constructor(message: string) {
    super(message);
    this.name = 'SharedStoreConfigError';
  }
}

export interface SignalStore {
  isSharedStore: boolean;
  storeBackend: 'upstash-redis' | 'local-memory';
  getOrCreateSessionSecret(): Promise<string>;
  getDevice(id: string): Promise<StoredDevice | null>;
  putDevice(device: StoredDevice, ttlSec?: number): Promise<void>;
  listActiveDevices(): Promise<StoredDevice[]>;
  getDeviceIdByCode(code: string): Promise<string | null>;
  setCodeMapping(code: string, deviceId: string, ttlSec?: number): Promise<void>;
  deleteCodeMapping(code: string): Promise<void>;
  incrementCodeRateLimit(deviceId: string, windowSec?: number): Promise<number>;
  pushEvent(targetId: string, event: SignalEvent): Promise<void>;
  drainEvents(deviceId: string): Promise<SignalEvent[]>;
}

const VALID_PLATFORMS = new Set<string>(['Android', 'iPhone', 'Windows', 'Mac', 'Linux', 'Web']);

export function sanitizeText(input: unknown, maxLen: number, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

export function sanitizePlatform(input: unknown): PlatformType {
  if (input === 'iOS') return 'iPhone';
  if (input === 'macOS') return 'Mac';
  if (typeof input === 'string' && VALID_PLATFORMS.has(input)) {
    return input as PlatformType;
  }
  return 'Web';
}

export function sanitizeIdArray(input: unknown, maxCount: number): string[] {
  const result = new Set<string>();
  if (!Array.isArray(input)) return [];
  for (const item of input.slice(0, maxCount)) {
    const id = sanitizeText(item, 64, '');
    if (id) result.add(id);
  }
  return Array.from(result);
}

export function generateSixDigitCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function serializePeersForDevice(
  viewer: StoredDevice,
  allDevices: StoredDevice[]
): Array<Record<string, unknown>> {
  const viewerPaired = new Set(viewer.pairedWith);
  const viewerTrusted = new Set(viewer.trustedIds);
  const list: Array<Record<string, unknown>> = [];

  for (const peer of allDevices) {
    if (peer.id === viewer.id) continue;
    const isPaired = viewerPaired.has(peer.id) || peer.pairedWith.includes(viewer.id);
    const isMutuallyTrusted = viewerTrusted.has(peer.id) && peer.trustedIds.includes(viewer.id);
    if (!peer.discoverable && !isPaired) continue;

    list.push({
      id: peer.id,
      name: peer.name,
      platform: peer.platform,
      discoverable: peer.discoverable,
      connectedAt: peer.connectedAt,
      paired: isPaired,
      trusted: isMutuallyTrusted,
      backgroundCapable: peer.backgroundCapable,
      connectionStatus: isPaired ? 'connected' : 'available',
      discoverySource: 'local-network',
    });
  }

  return list;
}

class UpstashRedisStore implements SignalStore {
  isSharedStore = true;
  storeBackend: 'upstash-redis' = 'upstash-redis';
  private baseUrl: string;
  private token: string;
  private cachedSecret: string | null = null;

  constructor(baseUrl: string, token: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.token = token;
  }

  private async pipeline(commands: Array<Array<string | number>>): Promise<Array<{ result?: unknown; error?: string }>> {
    const res = await fetch(`${this.baseUrl}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
    });
    if (res.status === 401 || res.status === 403) {
      throw new SharedStoreConfigError(
        'Shared Redis authentication failed. Verify KV_REST_API_URL/KV_REST_API_TOKEN or UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN.'
      );
    }
    if (!res.ok) {
      throw new Error(`Redis REST pipeline failed (${res.status})`);
    }
    const json = (await res.json()) as Array<{ result?: unknown; error?: string }>;
    if (!Array.isArray(json)) return [];
    const itemError = json.find((item) => typeof item?.error === 'string' && item.error.length > 0);
    if (itemError?.error) {
      if (/WRONGPASS|NOAUTH|NOPERM/i.test(itemError.error)) {
        throw new SharedStoreConfigError('Shared Redis authentication failed. Check environment credentials.');
      }
      throw new Error('Redis REST command failed.');
    }
    return json;
  }

  async getOrCreateSessionSecret(): Promise<string> {
    if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
      return process.env.SESSION_SECRET.trim();
    }
    if (this.cachedSecret) return this.cachedSecret;

    const candidate = crypto.randomBytes(32).toString('hex');
    const results = await this.pipeline([
      ['SET', 'qs:config:session_secret', candidate, 'NX'],
      ['GET', 'qs:config:session_secret'],
    ]);
    const stored = typeof results[1]?.result === 'string' ? results[1].result : candidate;
    this.cachedSecret = stored;
    return stored;
  }

  async getDevice(id: string): Promise<StoredDevice | null> {
    const res = await this.pipeline([['GET', `qs:device:${id}`]]);
    const raw = res[0]?.result;
    if (typeof raw !== 'string' || !raw) return null;
    try {
      return JSON.parse(raw) as StoredDevice;
    } catch {
      return null;
    }
  }

  async putDevice(device: StoredDevice, ttlSec = 120): Promise<void> {
    await this.pipeline([
      ['SET', `qs:device:${device.id}`, JSON.stringify(device), 'EX', ttlSec],
      ['SADD', 'qs:devices:index', device.id],
    ]);
  }

  async listActiveDevices(): Promise<StoredDevice[]> {
    const idxRes = await this.pipeline([['SMEMBERS', 'qs:devices:index']]);
    const rawIds = idxRes[0]?.result;
    const ids = Array.isArray(rawIds) ? rawIds.filter((x): x is string => typeof x === 'string') : [];
    if (ids.length === 0) return [];

    const getRes = await this.pipeline(ids.map((id) => ['GET', `qs:device:${id}`]));
    const active: StoredDevice[] = [];
    const expiredIds: string[] = [];

    for (let i = 0; i < ids.length; i++) {
      const raw = getRes[i]?.result;
      if (typeof raw === 'string' && raw) {
        try {
          active.push(JSON.parse(raw) as StoredDevice);
        } catch {
          expiredIds.push(ids[i]);
        }
      } else {
        expiredIds.push(ids[i]);
      }
    }

    if (expiredIds.length > 0) {
      await this.pipeline(expiredIds.map((id) => ['SREM', 'qs:devices:index', id]));
    }
    return active;
  }

  async getDeviceIdByCode(code: string): Promise<string | null> {
    const res = await this.pipeline([['GET', `qs:code:${code}`]]);
    const val = res[0]?.result;
    return typeof val === 'string' && val ? val : null;
  }

  async setCodeMapping(code: string, deviceId: string, ttlSec = 900): Promise<void> {
    await this.pipeline([['SET', `qs:code:${code}`, deviceId, 'EX', ttlSec]]);
  }

  async deleteCodeMapping(code: string): Promise<void> {
    if (!code) return;
    await this.pipeline([['DEL', `qs:code:${code}`]]);
  }

  async incrementCodeRateLimit(deviceId: string, windowSec = 60): Promise<number> {
    const key = `qs:rl:code:${deviceId}`;
    const res = await this.pipeline([
      ['INCR', key],
      ['TTL', key],
    ]);
    const count = Number(res[0]?.result || 1);
    const ttl = Number(res[1]?.result ?? -1);
    if (count <= 1 || ttl < 0) {
      await this.pipeline([['EXPIRE', key, windowSec]]);
    }
    return Number.isFinite(count) ? count : 1;
  }

  async pushEvent(targetId: string, event: SignalEvent): Promise<void> {
    const key = `qs:events:${targetId}`;
    await this.pipeline([
      ['RPUSH', key, JSON.stringify(event)],
      ['EXPIRE', key, 120],
    ]);
  }

  async drainEvents(deviceId: string): Promise<SignalEvent[]> {
    const key = `qs:events:${deviceId}`;
    const res = await this.pipeline([
      ['LRANGE', key, 0, 99],
      ['LTRIM', key, 100, -1],
    ]);
    const rawList = res[0]?.result;
    if (!Array.isArray(rawList)) return [];
    const events: SignalEvent[] = [];
    for (const item of rawList) {
      if (typeof item === 'string') {
        try {
          events.push(JSON.parse(item) as SignalEvent);
        } catch {
          // Skip malformed item
        }
      }
    }
    return events;
  }
}

interface LocalMemoryState {
  secret: string;
  devices: Map<string, { device: StoredDevice; expiresAt: number }>;
  codes: Map<string, { deviceId: string; expiresAt: number }>;
  rateLimits: Map<string, { count: number; expiresAt: number }>;
  events: Map<string, SignalEvent[]>;
}

const globalForStore = globalThis as unknown as { __quickshareLocalStore?: LocalMemoryState };

function getLocalMemoryState(): LocalMemoryState {
  if (!globalForStore.__quickshareLocalStore) {
    globalForStore.__quickshareLocalStore = {
      secret:
        (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) ||
        crypto.randomBytes(32).toString('hex'),
      devices: new Map(),
      codes: new Map(),
      rateLimits: new Map(),
      events: new Map(),
    };
  }
  return globalForStore.__quickshareLocalStore;
}

class LocalMemoryStore implements SignalStore {
  isSharedStore = false;
  storeBackend: 'local-memory' = 'local-memory';

  async getOrCreateSessionSecret(): Promise<string> {
    return getLocalMemoryState().secret;
  }

  async getDevice(id: string): Promise<StoredDevice | null> {
    const state = getLocalMemoryState();
    const rec = state.devices.get(id);
    if (!rec) return null;
    if (Date.now() > rec.expiresAt) {
      state.devices.delete(id);
      return null;
    }
    return rec.device;
  }

  async putDevice(device: StoredDevice, ttlSec = 120): Promise<void> {
    getLocalMemoryState().devices.set(device.id, {
      device,
      expiresAt: Date.now() + ttlSec * 1000,
    });
  }

  async listActiveDevices(): Promise<StoredDevice[]> {
    const state = getLocalMemoryState();
    const now = Date.now();
    const active: StoredDevice[] = [];
    for (const [id, rec] of state.devices.entries()) {
      if (now > rec.expiresAt) {
        state.devices.delete(id);
      } else {
        active.push(rec.device);
      }
    }
    return active;
  }

  async getDeviceIdByCode(code: string): Promise<string | null> {
    const state = getLocalMemoryState();
    const rec = state.codes.get(code);
    if (!rec) return null;
    if (Date.now() > rec.expiresAt) {
      state.codes.delete(code);
      return null;
    }
    return rec.deviceId;
  }

  async setCodeMapping(code: string, deviceId: string, ttlSec = 900): Promise<void> {
    getLocalMemoryState().codes.set(code, {
      deviceId,
      expiresAt: Date.now() + ttlSec * 1000,
    });
  }

  async deleteCodeMapping(code: string): Promise<void> {
    getLocalMemoryState().codes.delete(code);
  }

  async incrementCodeRateLimit(deviceId: string, windowSec = 60): Promise<number> {
    const state = getLocalMemoryState();
    const now = Date.now();
    const rec = state.rateLimits.get(deviceId);
    if (!rec || now > rec.expiresAt) {
      state.rateLimits.set(deviceId, { count: 1, expiresAt: now + windowSec * 1000 });
      return 1;
    }
    rec.count += 1;
    return rec.count;
  }

  async pushEvent(targetId: string, event: SignalEvent): Promise<void> {
    const state = getLocalMemoryState();
    const list = state.events.get(targetId) || [];
    list.push(event);
    if (list.length > 200) list.shift();
    state.events.set(targetId, list);
  }

  async drainEvents(deviceId: string): Promise<SignalEvent[]> {
    const state = getLocalMemoryState();
    const list = state.events.get(deviceId) || [];
    state.events.set(deviceId, []);
    return list;
  }
}

export function getRedisConfig(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (url.trim() && token.trim()) {
    return { url: url.trim(), token: token.trim() };
  }
  return null;
}

export function isRunningOnVercel(): boolean {
  return process.env.VERCEL === '1' || process.env.VERCEL === 'true';
}

export function getSignalStore(): SignalStore {
  const redis = getRedisConfig();
  if (redis) {
    return new UpstashRedisStore(redis.url, redis.token);
  }
  if (isRunningOnVercel()) {
    throw new SharedStoreConfigError(
      'Shared signaling state is not configured for multi-instance Vercel Functions. Set KV_REST_API_URL and KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN) in Vercel Environment Variables.'
    );
  }
  return new LocalMemoryStore();
}
