import { put, get, list } from '@vercel/blob';

export const config = {
  api: { bodyParser: { sizeLimit: '4mb' } }
};

const PATH = 'psnl/live.json';

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-psnl-password');
  res.setHeader('Cache-Control', 'no-store');
}

function readPassword(req, body) {
  const header = String(req.headers['x-psnl-password'] || '');
  const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const fromBody = String(body?.password || body?.data?.password || '');
  return (header || auth || fromBody).trim();
}

async function readLive() {
  try {
    const blob = await get(PATH, { useCache: false });
    if (blob?.stream) {
      const text = await new Response(blob.stream).text();
      if (text) return JSON.parse(text);
    }
  } catch {}
  try {
    const { blobs } = await list({ prefix: PATH, limit: 5 });
    const url = blobs[0]?.url;
    if (!url) return null;
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

function publicLive(live) {
  if (!live || typeof live !== 'object') return live;
  const copy = { ...live };
  delete copy.password;
  delete copy.pendingPassword;
  delete copy.resetToken;
  return copy;
}

async function writeLive(data) {
  const json = JSON.stringify(data);
  if (json.length > 4500000) {
    const err = new Error('Site is too large to publish. Use a smaller photo or video.');
    err.status = 413;
    throw err;
  }
  await put(PATH, json, {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
    cacheControlMaxAge: 0
  });
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method === 'GET') {
    const live = await readLive();
    if (!live?.pages) return res.status(404).json({ ok: false });
    return res.status(200).json(publicLive(live));
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const action = String(body?.action || '').trim();
  const existing = await readLive();

  if (action === 'login') {
    if (!existing?.pages) return res.status(404).json({ ok: false, error: 'Site data not found.' });
    const password = readPassword(req, body);
    const needed = String(existing.password || '').trim();
    if (!password || password !== needed) return res.status(401).json({ ok: false, error: 'Wrong password' });
    return res.status(200).json({ ok: true, authVersion: Number(existing.authVersion || 0) });
  }

  if (action === 'request-password') {
    const password = readPassword(req, body);
    const nextPassword = String(body?.nextPassword || '');
    const token = String(body?.token || '').trim();
    if (nextPassword.length < 4 || !token) {
      return res.status(400).json({ ok: false, error: 'Invalid password change request.' });
    }
    const base = existing?.pages ? existing : body?.data;
    if (!base?.pages) return res.status(404).json({ ok: false, error: 'Site data not found.' });
    const needed = String(base.password || '').trim();
    if (!password || password !== needed) return res.status(401).json({ ok: false, error: 'Wrong password' });
    base.pendingPassword = { token, password: nextPassword, requestedAt: Date.now() };
    try {
      await writeLive(base);
    } catch (err) {
      return res.status(err.status || 500).json({ ok: false, error: String(err.message || err) });
    }
    return res.status(200).json({ ok: true });
  }

  if (action === 'confirm-password') {
    const token = String(body?.token || '').trim();
    const pending = existing?.pendingPassword;
    if (!token || !pending?.token || pending.token !== token) {
      return res.status(400).json({ ok: false, error: 'Invalid or expired authorization link.' });
    }
    if (Date.now() - Number(pending.requestedAt || 0) > 24 * 60 * 60 * 1000) {
      delete existing.pendingPassword;
      try { await writeLive(existing); } catch {}
      return res.status(400).json({ ok: false, error: 'Authorization link expired. Please request a new password change.' });
    }
    existing.password = String(pending.password || existing.password);
    existing.authVersion = (Number(existing.authVersion) || 0) + 1;
    delete existing.pendingPassword;
    try {
      await writeLive(existing);
    } catch (err) {
      return res.status(err.status || 500).json({ ok: false, error: String(err.message || err) });
    }
    return res.status(200).json({ ok: true, authVersion: existing.authVersion });
  }

  if (action === 'cancel-password') {
    const token = String(body?.token || '').trim();
    if (existing?.pendingPassword?.token && existing.pendingPassword.token === token) {
      delete existing.pendingPassword;
      try {
        await writeLive(existing);
      } catch (err) {
        return res.status(err.status || 500).json({ ok: false, error: String(err.message || err) });
      }
    }
    return res.status(200).json({ ok: true });
  }

  const incoming = body?.data;
  const password = readPassword(req, body);
  if (!incoming?.pages) return res.status(400).json({ ok: false, error: 'Missing site data' });
  if (existing?.pages) {
    const needed = String(existing.password || '').trim();
    if (!password || password !== needed) return res.status(401).json({ ok: false, error: 'Wrong password' });
    incoming.password = existing.password;
    incoming.authVersion = Number(existing.authVersion || 0);
    if (existing.pendingPassword) incoming.pendingPassword = existing.pendingPassword;
    else delete incoming.pendingPassword;
  } else if (!password || password !== String(incoming.password || '').trim()) {
    return res.status(401).json({ ok: false, error: 'Wrong password' });
  }
  incoming.publishedAt = Date.now();
  try {
    await writeLive(incoming);
  } catch (err) {
    return res.status(err.status || 500).json({ ok: false, error: String(err.message || err) });
  }
  return res.status(200).json({ ok: true, publishedAt: incoming.publishedAt });
}
