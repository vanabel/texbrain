/**
 * Cloudflare Realtime TURN: mint short-lived iceServers for y-webrtc.
 *
 * Env (server only — never expose to the browser bundle):
 *   TEXBRAIN_TURN_KEY_ID          — TURN key uid from Cloudflare dashboard
 *   TEXBRAIN_TURN_KEY_API_TOKEN   — TURN key secret (shown once at creation)
 *
 * Optional TTL seconds (default 86400): TEXBRAIN_TURN_TTL
 *
 * Also reads the same keys from a local `.env` next to package.json if present.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const ENDPOINT =
  'https://rtc.live.cloudflare.com/v1/turn/keys';

/** @type {{ iceServers: unknown; expiresAt: number } | null} */
let cache = null;

function loadDotEnvOnce() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  let text = '';
  try {
    text = fs.readFileSync(envPath, 'utf8');
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    // PM2 may inject empty strings for unset keys — treat those as unset.
    if (process.env[key] !== undefined && String(process.env[key]).trim() !== '') continue;
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadDotEnvOnce();

export function turnConfigured() {
  const id = process.env.TEXBRAIN_TURN_KEY_ID?.trim();
  const token = process.env.TEXBRAIN_TURN_KEY_API_TOKEN?.trim();
  return Boolean(id && token);
}

/**
 * @returns {Promise<{ iceServers: unknown[] } | null>}
 */
export async function mintIceServers() {
  const id = process.env.TEXBRAIN_TURN_KEY_ID?.trim();
  const token = process.env.TEXBRAIN_TURN_KEY_API_TOKEN?.trim();
  if (!id || !token) return null;

  const ttl = Math.max(300, Number(process.env.TEXBRAIN_TURN_TTL || 86400) || 86400);
  const now = Date.now();
  // Reuse until halfway through TTL (or at least 2 minutes).
  if (cache && cache.expiresAt > now + 120_000) {
    return { iceServers: /** @type {unknown[]} */ (cache.iceServers) };
  }

  const url = `${ENDPOINT}/${encodeURIComponent(id)}/credentials/generate-ice-servers`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ ttl })
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Cloudflare TURN ${res.status}: ${body.slice(0, 200)}`);
  }

  const data = await res.json();
  const iceServers = Array.isArray(data?.iceServers) ? data.iceServers : null;
  if (!iceServers?.length) {
    throw new Error('Cloudflare TURN response missing iceServers');
  }

  cache = {
    iceServers,
    expiresAt: now + Math.floor(ttl * 500)
  };
  return { iceServers };
}

/**
 * HTTP handler for GET/POST `/__texbrain_turn`.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
export async function handleTurnHttp(req, res) {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }
  if (method !== 'GET' && method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'text/plain' });
    res.end('Method not allowed');
    return;
  }

  if (!turnConfigured()) {
    res.writeHead(503, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify({ configured: false, iceServers: [] }));
    return;
  }

  try {
    const payload = await mintIceServers();
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify({ configured: true, ...payload }));
  } catch (err) {
    console.error('[texbrain-turn]', err instanceof Error ? err.message : err);
    res.writeHead(502, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify({ configured: true, error: 'turn_mint_failed', iceServers: [] }));
  }
}
