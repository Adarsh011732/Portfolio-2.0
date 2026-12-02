import crypto from 'node:crypto';
import { MongoClient } from 'mongodb';
import { getSessionSecret } from './security.js';

let cachedClient = null;
let cachedDb = null;

/**
 * Reuses existing connection in warm serverless invocations.
 * Creates a new connection only on cold starts.
 */
export async function connectToDatabase() {
  if (cachedClient && cachedDb) {
    return { client: cachedClient, db: cachedDb };
  }

  let uri = process.env.MONGODB_URI;
  if (!uri) {
    try {
      const fs = await import('fs');
      const path = await import('path');
      const candidates = [
        path.resolve(process.cwd(), '.env'),
        path.resolve(process.cwd(), 'backend', '.env')
      ];
      for (const p of candidates) {
        if (fs.existsSync(p)) {
          const lines = fs.readFileSync(p, 'utf8').split('\n');
          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
              const [k, ...v] = trimmed.split('=');
              if (!process.env[k.trim()]) {
                process.env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
              }
            }
          }
          break;
        }
      }
      uri = process.env.MONGODB_URI;
    } catch {}
  }

  if (!uri) {
    throw new Error('MONGODB_URI environment variable is not set. Add it in Vercel Dashboard → Settings → Environment Variables.');
  }

  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db('portfolio');

  cachedClient = client;
  cachedDb = db;
  return { client, db };
}

// ─── Portfolio CRUD ─────────────────────────────────────────

export async function getPortfolio() {
  const { db } = await connectToDatabase();
  const doc = await db.collection('portfolio').findOne({ _type: 'main' });
  if (doc) {
    const { _id, _type, ...data } = doc;
    return data;
  }
  return null;
}

export async function savePortfolio(data) {
  const { db } = await connectToDatabase();
  await db.collection('portfolio').updateOne(
    { _type: 'main' },
    { $set: { ...data, _type: 'main', _updatedAt: new Date().toISOString() } },
    { upsert: true }
  );
  return true;
}

// ─── OTP Management ─────────────────────────────────────────

const OWNER_OTP_ID = 'owner-otp';
const OTP_TTL_MS = 5 * 60 * 1000;

function hashOtp(code) {
  return crypto.createHmac('sha256', getSessionSecret()).update(`owner-otp:${code}`).digest('hex');
}

export async function setActiveOtp(code) {
  const { db } = await connectToDatabase();
  await db.collection('auth').updateOne(
    { _id: OWNER_OTP_ID },
    { $set: { codeHash: hashOtp(code), expiresAt: new Date(Date.now() + OTP_TTL_MS) } },
    { upsert: true }
  );
}

export async function consumeActiveOtp(code) {
  const { db } = await connectToDatabase();
  const consumed = await db.collection('auth').findOneAndDelete({
    _id: OWNER_OTP_ID,
    codeHash: hashOtp(code),
    expiresAt: { $gt: new Date() }
  });
  return Boolean(consumed);
}

export async function discardActiveOtp(code) {
  const { db } = await connectToDatabase();
  await db.collection('auth').deleteOne({ _id: OWNER_OTP_ID, codeHash: hashOtp(code) });
}

// ─── Passkey Management ─────────────────────────────────────

export async function getStoredPasskey() {
  const { db } = await connectToDatabase();
  const doc = await db.collection('auth').findOne({ _type: 'passkey' });
  return doc?.passkey || null;
}

export async function setStoredPasskey(passkey) {
  const { db } = await connectToDatabase();
  await db.collection('auth').updateOne(
    { _type: 'passkey' },
    { $set: { _type: 'passkey', passkey, updatedAt: new Date().toISOString() } },
    { upsert: true }
  );
}

// ─── In-Memory Cache (per warm function instance) ───────────

const cacheStore = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CACHE_ENTRIES = 500;

export function getCachedData(key, forceRefresh = false) {
  if (forceRefresh) return null;
  const entry = cacheStore.get(key);
  if (entry && (Date.now() - entry.timestamp < CACHE_TTL_MS)) {
    return entry.data;
  }
  return null;
}

export function setCachedData(key, data) {
  // Bound the cache so hostile key variety cannot grow memory without limit
  if (cacheStore.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cacheStore.keys().next().value;
    cacheStore.delete(oldestKey);
  }
  cacheStore.set(key, { data, timestamp: Date.now() });
}

// ─── Rate Limiting (MongoDB-backed, serverless safe) ────────

let ensureRateLimitTtl;

export async function takeRateLimit(key, { max, windowMs }) {
  const { db } = await connectToDatabase();
  const collection = db.collection('rate_limits');
  ensureRateLimitTtl ??= collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    .catch(error => console.warn('[Rate limits] Automatic cleanup unavailable:', error.code));
  await ensureRateLimitTtl;

  const now = Date.now();
  const expired = { $lte: [{ $ifNull: ['$windowStart', 0] }, now - windowMs] };
  const update = [
    { $set: {
      windowStart: { $cond: [expired, now, '$windowStart'] },
      count: { $cond: [expired, 1, { $min: [{ $add: [{ $ifNull: ['$count', 0] }, 1] }, max + 1] }] }
    } },
    { $set: { expiresAt: { $toDate: { $add: ['$windowStart', windowMs] } } } }
  ];
  const select = { _id: key };
  const options = { returnDocument: 'after', upsert: true };
  let state;
  try {
    state = await collection.findOneAndUpdate(select, update, options);
  } catch (error) {
    if (error.code !== 11000) throw error;
    state = await collection.findOneAndUpdate(select, update, options);
  }

  return {
    allowed: state.count <= max,
    retryAfterMs: Math.max(0, state.windowStart + windowMs - now)
  };
}

export async function clearRateLimit(key) {
  const { db } = await connectToDatabase();
  await db.collection('rate_limits').deleteOne({ _id: key });
}
