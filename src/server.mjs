// Neptune (open source, MIT): receives the Estrategia 3K webhooks on your VPS, runs the
// strategy on Bitunix (simulated or real) and serves the dashboard. Node 20+, no dependencies.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, addEvent, firstTime, saveSecrets, saveSettings, DEFAULT_SETTINGS, newHookSecret } from './store.mjs';
import { closeManually, log, onChange, onSetupClose, onSetupOpen, start, stats } from './engine.mjs';
import { bitunix } from './bitunix.mjs';

const PORT = Number(process.env.PORT || 8080);
const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
let PASSWORD = process.env.DASHBOARD_PASSWORD || '';
if (!PASSWORD) {
  PASSWORD = db.secrets.dashboardPassword || crypto.randomBytes(9).toString('base64url');
  if (!db.secrets.dashboardPassword) saveSecrets({ dashboardPassword: PASSWORD });
  console.log(`\n  Contraseña de Neptune: ${PASSWORD}\n`);
}

// A password changed from the panel is kept as a scrypt hash in secrets and wins over
// DASHBOARD_PASSWORD. "node src/password.mjs reset" removes it (back to the .env one).
const hashPassword = (pw) => {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt:${salt}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`;
};
function passwordOk(pw) {
  const h = db.secrets.passwordHash;
  if (!h) return same(pw, PASSWORD);
  const [, salt, hex] = h.split(':');
  return crypto.timingSafeEqual(crypto.scryptSync(String(pw), salt, 32), Buffer.from(hex, 'hex'));
}

// ------------------------------------------------------------------ helpers

const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
};
function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Session cookie: "<expiry>.<hmac>" signed with the session key.
const COOKIE = 'neptune_session';
const sign = (v) => crypto.createHmac('sha256', db.secrets.sessionKey).update(v).digest('base64url');
function authed(req) {
  const raw = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!raw) return false;
  const [exp, mac] = raw.split('.');
  return Number(exp) > Date.now() && mac && same(mac, sign(exp));
}
const sessionCookie = () => {
  const exp = String(Date.now() + 30 * 86_400_000);
  return `${COOKIE}=${exp}.${sign(exp)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${30 * 86400}`;
};
const tries = new Map();
function slowDown(ip) {
  const now = Date.now();
  const list = (tries.get(ip) || []).filter((t) => now - t < 15 * 60_000);
  list.push(now);
  tries.set(ip, list);
  return list.length > 10;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
function serveFile(res, name) {
  const file = path.join(PUBLIC, name);
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) return send(res, 404, { error: 'not found' });
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

const mask = (v) => (v ? `${String(v).slice(0, 4)}••••${String(v).slice(-4)}` : '');
function snapshot() {
  return {
    settings: db.settings,
    secrets: {
      paSecret: Boolean(db.secrets.paSecret),
      hookSecret: db.secrets.paSecret || '', // only logged-in sessions get the snapshot: it builds the connection code
      apiKey: mask(db.secrets.apiKey),
      apiSecret: Boolean(db.secrets.apiSecret),
    },
    trades: db.trades.slice(-150).reverse(),
    events: db.events.slice(0, 120),
    stats: stats(),
    version: VERSION,
    now: Date.now(),
  };
}

// Live updates for the dashboard (Server-Sent Events).
const streams = new Set();
let pending = null;
onChange(() => {
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    const msg = `data: ${JSON.stringify(snapshot())}\n\n`;
    for (const s of streams) s.write(msg);
  }, 300);
});

// ------------------------------------------------------------------ webhook

async function webhook(req, res) {
  const body = await readBody(req).catch(() => null);
  if (body === null) return send(res, 413, { error: 'too large' });
  const secret = db.secrets.paSecret;
  if (!secret) return send(res, 503, { error: 'Pon tu clave whsec_ en el panel del bot.' });
  const sig = `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;
  // Generic header; the older name is still accepted.
  const given = req.headers['x-webhook-signature'] || req.headers['x-priceaction-signature'] || '';
  if (!same(sig, given)) return send(res, 401, { error: 'bad signature' });
  let msg;
  try {
    msg = JSON.parse(body);
  } catch {
    return send(res, 400, { error: 'bad json' });
  }
  if (!(msg && typeof msg.id === 'string' && typeof msg.event === 'string' && msg.data && typeof msg.data === 'object')) {
    return send(res, 400, { error: 'Formato de webhook no reconocido' });
  }
  send(res, 200, { ok: true }); // answer at once; work after
  if (!firstTime(msg.id)) return;
  addEvent({ id: msg.id, at: Date.now(), kind: 'webhook', event: msg.event, text: msg.text, data: msg.data });
  const d = msg.data || {};
  try {
    if (msg.event === 'threek' && d.status === 'open' && !d.test) await onSetupOpen(d);
    else if (msg.event === 'threek' && d.status === 'closed') await onSetupClose(d);
    else log('info', msg.text || `Recibido: ${msg.event}`);
  } catch (e) {
    log('error', `Error procesando ${msg.event}: ${e.message}`);
  }
}

// ------------------------------------------------------------------ settings

const num = (v, min, max, def) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const coins = (v) => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[\s,]+/)).map((c) => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '')).filter(Boolean))].slice(0, 50);

function cleanSettings(b) {
  const s = db.settings;
  const tps = (Array.isArray(b.takeProfits) ? b.takeProfits : s.takeProfits)
    .map((x) => ({ r: num(x.r, 0.1, 20, 1), pct: num(x.pct, 1, 100, 50) }))
    .sort((a, b2) => a.r - b2.r)
    .slice(0, 5);
  const total = tps.reduce((n, x) => n + x.pct, 0);
  if (total > 100) throw new Error(`Los TP suman ${total} % de cobro; el máximo es 100 %.`);
  return {
    ...s,
    enabled: b.enabled ?? s.enabled,
    paperBalance: num(b.paperBalance, 10, 1e9, s.paperBalance),
    grades: Array.isArray(b.grades) ? b.grades.filter((g) => ['CONF+', 'CONF', 'WATCH', 'ENTRADA'].includes(g)) : s.grades,
    sides: Array.isArray(b.sides) ? b.sides.filter((x) => x === 'LONG' || x === 'SHORT') : s.sides,
    coins: b.coins !== undefined ? coins(b.coins) : s.coins,
    excludeCoins: b.excludeCoins !== undefined ? coins(b.excludeCoins) : s.excludeCoins,
    sizing: b.sizing === 'risk' ? 'risk' : b.sizing === 'margin' ? 'margin' : s.sizing,
    marginUsdt: num(b.marginUsdt, 1, 1e7, s.marginUsdt),
    riskPct: num(b.riskPct, 0.05, 10, s.riskPct),
    leverage: Math.round(num(b.leverage, 1, 125, s.leverage)),
    marginMode: b.marginMode === 'CROSS' ? 'CROSS' : 'ISOLATION',
    takeProfits: tps,
    breakeven: {
      enabled: b.breakeven?.enabled ?? s.breakeven.enabled,
      afterTp: Math.round(num(b.breakeven?.afterTp, 1, 5, s.breakeven.afterTp)),
      offsetPct: num(b.breakeven?.offsetPct, 0, 2, s.breakeven.offsetPct),
    },
    trailToPrevTp: b.trailToPrevTp ?? s.trailToPrevTp,
    closeWithStrategy: b.closeWithStrategy ?? s.closeWithStrategy,
    maxOpen: Math.round(num(b.maxOpen, 1, 20, s.maxOpen)),
    maxAgeSec: Math.round(num(b.maxAgeSec, 10, 3600, s.maxAgeSec)),
    entryExpiryMin: Math.round(num(b.entryExpiryMin, 1, 1440, s.entryExpiryMin)),
    maxDailyLossR: num(b.maxDailyLossR, 0.5, 50, s.maxDailyLossR),
    mode: s.mode, // changed only through /api/mode
  };
}

// ------------------------------------------------------------------ routes

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;
  try {
    if (req.method === 'POST' && p === '/webhook') return await webhook(req, res);
    if (p === '/health') return send(res, 200, { ok: true });

    if (req.method === 'GET' && (p === '/login' || p === '/login.html')) return serveFile(res, 'login.html');
    if (req.method === 'GET' && ['/app.css', '/favicon.svg'].includes(p)) return serveFile(res, p.slice(1));
    if (req.method === 'POST' && p === '/api/login') {
      if (slowDown(ip)) return send(res, 429, { error: 'Demasiados intentos. Espera 15 minutos.' });
      const { password } = JSON.parse((await readBody(req)) || '{}');
      if (!password || !passwordOk(password)) return send(res, 401, { error: 'Contraseña incorrecta.' });
      return send(res, 200, { ok: true }, { 'set-cookie': sessionCookie() });
    }

    if (!authed(req)) {
      if (p.startsWith('/api/')) return send(res, 401, { error: 'Inicia sesión' });
      res.writeHead(302, { location: '/login' });
      return res.end();
    }

    if (req.method === 'GET' && (p === '/' || p === '/index.html')) return serveFile(res, 'index.html');
    if (req.method === 'GET' && (p === '/app.js' || p === '/help.js')) return serveFile(res, p.slice(1));
    if (req.method === 'POST' && p === '/api/logout') return send(res, 200, { ok: true }, { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0` });
    if (req.method === 'GET' && p === '/api/state') return send(res, 200, snapshot());
    if (req.method === 'PUT' && p === '/api/password') {
      if (slowDown(ip)) return send(res, 429, { error: 'Demasiados intentos. Espera 15 minutos.' });
      const { current, next } = JSON.parse((await readBody(req)) || '{}');
      if (!current || !passwordOk(current)) return send(res, 400, { error: 'La contraseña actual no es correcta.' });
      if (typeof next !== 'string' || next.length < 8) return send(res, 400, { error: 'La nueva contraseña necesita al menos 8 caracteres.' });
      if (next.length > 200) return send(res, 400, { error: 'La nueva contraseña es demasiado larga.' });
      // New session key: every other browser is signed out; this one gets a fresh cookie.
      saveSecrets({ passwordHash: hashPassword(next), sessionKey: crypto.randomBytes(32).toString('hex') });
      log('info', 'Contraseña del panel cambiada. Las demás sesiones se han cerrado.');
      return send(res, 200, { ok: true }, { 'set-cookie': sessionCookie() });
    }
    if (req.method === 'GET' && p === '/api/stream') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify(snapshot())}\n\n`);
      streams.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
      req.on('close', () => {
        clearInterval(ping);
        streams.delete(res);
      });
      return;
    }
    if (req.method === 'PUT' && p === '/api/settings') {
      const b = JSON.parse((await readBody(req)) || '{}');
      try {
        saveSettings(cleanSettings(b));
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
      log('info', 'Ajustes guardados.');
      return send(res, 200, snapshot());
    }
    if (req.method === 'POST' && p === '/api/settings/reset') {
      saveSettings({ ...DEFAULT_SETTINGS, mode: db.settings.mode, paperBalance: db.settings.paperBalance });
      return send(res, 200, snapshot());
    }
    if (req.method === 'PUT' && p === '/api/secrets') {
      const b = JSON.parse((await readBody(req)) || '{}');
      const patch = {};
      if (typeof b.paSecret === 'string' && b.paSecret.trim()) patch.paSecret = b.paSecret.trim();
      if (typeof b.apiKey === 'string' && b.apiKey.trim()) patch.apiKey = b.apiKey.trim();
      if (typeof b.apiSecret === 'string' && b.apiSecret.trim()) patch.apiSecret = b.apiSecret.trim();
      saveSecrets(patch);
      log('info', 'Claves guardadas.');
      return send(res, 200, snapshot());
    }
    if (req.method === 'POST' && p === '/api/secrets/rotate') {
      saveSecrets({ paSecret: newHookSecret() });
      log('warn', 'Código de conexión nuevo: el anterior deja de valer. Pégalo otra vez en la Plataforma.');
      return send(res, 200, snapshot());
    }
    if (req.method === 'POST' && p === '/api/exchange/test') {
      try {
        const available = await bitunix.available({ apiKey: db.secrets.apiKey, apiSecret: db.secrets.apiSecret });
        return send(res, 200, { ok: true, available });
      } catch (e) {
        return send(res, 200, { ok: false, error: e.message });
      }
    }
    if (req.method === 'POST' && p === '/api/mode') {
      const b = JSON.parse((await readBody(req)) || '{}');
      if (b.mode === 'real') {
        if (String(b.confirm || '').trim().toUpperCase() !== 'ACEPTO') return send(res, 400, { error: 'Escribe ACEPTO para confirmar.' });
        if (!db.secrets.apiKey || !db.secrets.apiSecret) return send(res, 400, { error: 'Primero guarda tus claves de Bitunix.' });
      }
      saveSettings({ ...db.settings, mode: b.mode === 'real' ? 'real' : 'paper' });
      log('warn', b.mode === 'real' ? 'Modo REAL activado: las nuevas operaciones usan tu cuenta de Bitunix.' : 'Modo simulación activado.');
      return send(res, 200, snapshot());
    }
    const close = p.match(/^\/api\/trades\/([\w-]+)\/close$/);
    if (req.method === 'POST' && close) {
      try {
        await closeManually(close[1]);
        return send(res, 200, snapshot());
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }
    if (req.method === 'POST' && p === '/api/test-setup') {
      // A fake setup on BTC to see the whole flow (simulation only).
      if (db.settings.mode !== 'paper') return send(res, 400, { error: 'La prueba solo funciona en simulación.' });
      const price = (await bitunix.prices(['BTCUSDT'])).BTCUSDT;
      const side = Math.random() > 0.5 ? 'LONG' : 'SHORT';
      const k = side === 'LONG' ? 1 : -1;
      await onSetupOpen({
        setupId: `test-${Date.now()}`, pair: 'BTCUSDT', coin: 'BTC', side, grade: db.settings.grades[0] || 'CONF',
        entry: +(price * (1 - 0.0003 * k)).toFixed(1), sl: +(price * (1 - 0.004 * k)).toFixed(1), tp: +(price * (1 + 0.012 * k)).toFixed(1), rr: 3,
        openedAt: new Date().toISOString(),
      });
      return send(res, 200, snapshot());
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Error interno' });
  }
});

server.listen(PORT, () => {
  console.log(`Neptune v${VERSION} en el puerto ${PORT} · modo ${db.settings.mode}`);
  start();
});
