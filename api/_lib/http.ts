import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import { SharedStoreConfigError } from './store.ts';

export async function signDeviceToken(deviceId: string, secret: string, ttlMs = 24 * 60 * 60 * 1000): Promise<string> {
  const exp = Date.now() + ttlMs;
  const payload = Buffer.from(JSON.stringify({ deviceId, exp }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyDeviceToken(token: string, secret: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      deviceId?: string;
      exp?: number;
    };
    if (!parsed.deviceId || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed.deviceId;
  } catch {
    return null;
  }
}

export function extractBearerToken(req: IncomingMessage): string | null {
  const auth = req.headers.authorization;
  if (typeof auth !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match ? match[1].trim() : null;
}

export async function readJsonBody(req: IncomingMessage, maxBytes = 32 * 1024): Promise<Record<string, unknown>> {
  const existingBody = (req as IncomingMessage & { body?: unknown }).body;
  if (existingBody && typeof existingBody === 'object' && !Array.isArray(existingBody)) {
    const size = Buffer.byteLength(JSON.stringify(existingBody), 'utf8');
    if (size > maxBytes) {
      throw new PayloadTooLargeError(`Payload exceeds ${maxBytes} byte serverless limit.`);
    }
    return existingBody as Record<string, unknown>;
  }
  if (typeof existingBody === 'string') {
    if (Buffer.byteLength(existingBody, 'utf8') > maxBytes) {
      throw new PayloadTooLargeError(`Payload exceeds ${maxBytes} byte serverless limit.`);
    }
    const parsed = JSON.parse(existingBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new BadRequestError('Invalid JSON body.');
    }
    return parsed as Record<string, unknown>;
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        reject(new PayloadTooLargeError(`Payload exceeds ${maxBytes} byte serverless limit.`));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) {
          resolve({});
          return;
        }
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new BadRequestError('Request body must be a JSON object.'));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new BadRequestError('Malformed JSON body.'));
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

export class BadRequestError extends Error {
  statusCode = 400;
  code = 'BAD_REQUEST';
}

export class PayloadTooLargeError extends Error {
  statusCode = 413;
  code = 'PAYLOAD_TOO_LARGE';
}

export function applyCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
}

export function handlePreflight(req: IncomingMessage, res: ServerResponse): boolean {
  applyCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

export function sendJson(res: ServerResponse, statusCode: number, data: Record<string, unknown>): void {
  applyCorsHeaders(res);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

export function handleApiError(res: ServerResponse, err: unknown): void {
  if (err instanceof SharedStoreConfigError) {
    sendJson(res, err.statusCode, { error: err.code, message: err.message });
    return;
  }
  if (err instanceof PayloadTooLargeError) {
    sendJson(res, err.statusCode, { error: err.code, message: err.message });
    return;
  }
  if (err instanceof BadRequestError) {
    sendJson(res, err.statusCode, { error: err.code, message: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  sendJson(res, 500, { error: 'INTERNAL_ERROR', message });
}
