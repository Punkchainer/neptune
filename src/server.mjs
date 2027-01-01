// Neptune Client (open source, MIT): receives the strategies' signals (NeptuneX,
// Estrategia 3K and new ones) on your VPS, follows them in autopilot on Bitunix (simulated or
// real), serves the dashboard and the assistant (any OpenAI-compatible LLM). Node 20+, no dependencies.
import { decide, improvementsPublic, ownsExit } from './improvements.mjs';
import { COIN_GROUPS } from './groups.mjs';
import { resetResults, runsPublic } from './results.mjs';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, addEvent, firstTime, saveSecrets, saveSettings, DEFAULT_SETTINGS, newHookSecret } from './store.mjs';
import { closeManually, dayStopPublic, openManual, planManual, LIMITS, NX_MAX_CAP, log, onChange, oscillatorOn, onSignalBe, onSignalClose, onSignalOpen, onSignalTp, onSignalUpdate, start, stats, strategyName } from './engine.mjs';
import { checkReferral, referralOk, referralOn, referralPublic, reportLimits, startLimits, startReferral } from './referral.mjs';
import { sendTelegram, startNotify, telegramPublic } from './notify.mjs';
import { chat as llmChat, chatStream as llmStream, llmPublic, test as llmTest } from './llm.mjs';
import { bitunix } from './bitunix.mjs';
import { checkUpdate, startUpdates, updatePublic } from './update.mjs';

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
      smApiKey: mask(db.secrets.smApiKey),
      smApiSecret: Boolean(db.secrets.smApiSecret),
    },
    llm: llmPublic(),
    telegram: telegramPublic(),
    referral: referralPublic(),
    limits: LIMITS,
    coinGroups: COIN_GROUPS,
    improvements: improvementsPublic(),
    strategies: Object.fromEntries(Object.entries(db.strategies).map(([k, v]) => [k, { ...v, name: strategyName(k) }])),
    trades: db.trades.slice(-150).reverse(),
    events: db.events.slice(0, 120),
    stats: stats(),
    runs: runsPublic(),
    dayStop: dayStopPublic(),
    version: VERSION,
    update: updatePublic(),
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
  // "there is a new version": only a trigger, what gets installed always comes from the official GitHub repo
  if (msg.event === 'client_update' || d.kind === 'client_update') return void checkUpdate('webhook');
  try {
    // Any strategy's signal: open, partial take-profit, break-even or close (old 3K format included).
    const kind = d.kind || (d.status === 'open' ? 'open' : d.status === 'closed' ? 'close' : d.status);
    if (kind === 'open' && !d.test) await onSignalOpen(d);
    else if (kind === 'close' || d.status === 'closed') await onSignalClose(d);
    else if (kind === 'tp') await onSignalTp(d);
    else if (kind === 'be') await onSignalBe(d);
    else if (kind === 'update') await onSignalUpdate(d);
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
const pct = (o, cur, min, max) => ({ auto: o?.auto ?? cur.auto, pct: num(o?.pct, min, max, cur.pct) });

/** Blacklist (2.15.0): coin names, upper case, without the quote («btcusdt», «BTC/USDT» → BTC), no repeats, at most 200. */
function cleanCoins(list) {
  const out = [];
  for (const x of list) {
    const c = String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(USDT|USDC|USD)$/, '');
    if (c && c.length <= 20 && !out.includes(c)) out.push(c);
  }
  return out.slice(0, 200);
}

const beRule = (o, cur) => ({ mode: ['strategy', 'percent', 'off'].includes(o?.mode) ? o.mode : cur.mode, pct: num(o?.pct, 0.1, 100, cur.pct) });

/** 2.16.0: each strategy's own stop, target and break-even, with the same limits as the general ones. */
function cleanExits(list, s) {
  const out = { ...(s.exits || {}) };
  for (const [k, e] of Object.entries(list && typeof list === 'object' && !Array.isArray(list) ? list : {})) {
    if (!/^[a-z0-9_-]{1,32}$/.test(k) || !e || typeof e !== 'object') continue;
    const cur = { sl: s.sl, tp: s.tp, be: s.be, ...(Object.hasOwn(out, k) ? out[k] : {}) };
    out[k] = { own: typeof e.own === 'boolean' ? e.own : cur.own === true, sl: pct(e.sl, cur.sl, 0.1, 50), tp: pct(e.tp, cur.tp, 0.1, 500), be: beRule(e.be, cur.be) };
  }
  return Object.fromEntries(Object.entries(out).slice(0, 50));
}

/** 2.21.0: a strategy's own size (% of the balance or, 2.24.0, a fixed USDT margin), leverage and trades at once; null removes it. */
function cleanOwn(list, s) {
  const out = { ...(s.own || {}) };
  for (const [k, e] of Object.entries(list && typeof list === 'object' && !Array.isArray(list) ? list : {})) {
    if (!/^[a-z0-9_-]{1,32}$/.test(k)) continue;
    if (e === null) delete out[k];
    else if (typeof e === 'object') out[k] = { pct: num(e.pct, 0.1, 100, out[k]?.pct ?? 1), lev: Math.round(num(e.lev, 1, 125, out[k]?.lev ?? 5)), max: Math.round(num(e.max, 1, LIMITS.maxOpenCap, out[k]?.max ?? 1)),
      mode: ['pct', 'usdt'].includes(e.mode) ? e.mode : out[k]?.mode ?? 'pct', usdt: num(e.usdt, 1, 1e7, out[k]?.usdt ?? 20) };
  }
  return out;
}

function cleanSettings(b) {
  const s = db.settings;
  return {
    ...s,
    enabled: b.enabled ?? s.enabled,
    paperBalance: num(b.paperBalance, 10, 1e9, s.paperBalance),
    accountPct: num(b.accountPct, 0.5, 100, s.accountPct),
    scalperPct: b.scalperPct === 0 || b.scalperPct === '0' ? 0 : num(b.scalperPct, 0.5, 100, s.scalperPct ?? 0),
    smart: { enabled: b.smart?.enabled ?? s.smart.enabled, pct: num(b.smart?.pct, 0.5, 100, s.smart.pct) },
    follow: Object.fromEntries(Object.entries({ ...s.follow, ...(b.follow && typeof b.follow === 'object' ? b.follow : {}) })
      .filter(([k]) => /^[a-z0-9_-]{1,32}$/.test(k)).map(([k, v]) => [k, v !== false])),
    size: { mode: b.size?.mode === 'usdt' ? 'usdt' : b.size?.mode === 'pct' ? 'pct' : s.size.mode, usdt: num(b.size?.usdt, 1, 1e7, s.size.usdt),
      scalperUsdt: b.size?.scalperUsdt === 0 || b.size?.scalperUsdt === '0' ? 0 : num(b.size?.scalperUsdt, 1, 1e7, s.size.scalperUsdt ?? 0) },
    maxOpen: Math.round(num(b.maxOpen, 1, LIMITS.maxOpenCap, s.maxOpen ?? LIMITS.maxOpen)),
    maxSide: Math.round(num(b.maxSide, 0, LIMITS.maxOpenCap, s.maxSide ?? 0)),
    dayLoss: { pct: num(b.dayLoss?.pct, 0, 100, s.dayLoss?.pct ?? 0), usdt: num(b.dayLoss?.usdt, 0, 1e7, s.dayLoss?.usdt ?? 0) },
    nxMax: Math.round(num(b.nxMax, 0, NX_MAX_CAP, s.nxMax ?? 0)),
    scalperMax: Math.round(num(b.scalperMax, 0, NX_MAX_CAP, s.scalperMax ?? 0)),
    halfSide: typeof b.halfSide === 'boolean' ? b.halfSide : s.halfSide === true,
    blacklist: Array.isArray(b.blacklist) ? cleanCoins(b.blacklist) : (s.blacklist || []),
    leverage: { auto: b.leverage?.auto ?? s.leverage.auto, value: Math.round(num(b.leverage?.value, 1, 125, s.leverage.value)) },
    groups: Object.fromEntries(Object.entries(s.groups || {}).filter(([k]) => COIN_GROUPS.some((x) => x.key === k)).map(([k, g]) => {
      const n = b.groups?.[k];
      return [k, { on: (n?.on ?? g.on) !== false, fixed: Boolean(n?.fixed ?? g.fixed), lev: Math.round(num(n?.lev, 1, 125, g.lev)) }];
    })),
    sl: pct(b.sl, s.sl, 0.1, 50),
    tp: pct(b.tp, s.tp, 0.1, 500),
    be: beRule(b.be, s.be),
    // 2.23.0: the switch of the panel was never saved
    tp1: { ...s.tp1, be: typeof b.tp1?.be === 'boolean' ? b.tp1.be : s.tp1.be },
    exits: cleanExits(b.exits, s),
    own: cleanOwn(b.own, s),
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
    if (req.method === 'GET' && ['/app.css', '/ui.css', '/favicon.svg', '/mark.svg'].includes(p)) return serveFile(res, p.slice(1));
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
    if (req.method === 'GET' && ['/app.js', '/help.js', '/share-card.js', '/brand/neptunex-mark.svg', '/brand/neptunex-wordmark.png'].includes(p)) return serveFile(res, p.slice(1));
    if (req.method === 'POST' && p === '/api/logout') return send(res, 200, { ok: true }, { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0` });
    if (req.method === 'GET' && p === '/api/state') return send(res, 200, snapshot());
    if (req.method === 'GET' && p === '/api/closes') {
      const syms = [...new Set(String(url.searchParams.get('symbols') || '').split(',').filter((x) => /^[A-Z0-9]{2,20}$/.test(x)))].slice(0, 10);
      const out = {};
      await Promise.all(syms.map(async (sym) => { out[sym] = await bitunix.closes(sym).catch(() => []); }));
      return send(res, 200, out);
    }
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
        const nxBefore = db.settings.nxMax ?? 0;
        const scBefore = db.settings.scalperMax ?? 0;
        const halfBefore = db.settings.halfSide === true;
        const ownBefore = ownsExit('scalper');
        const oscBefore = oscillatorOn();
        saveSettings(cleanSettings(b));
        if ((db.settings.nxMax ?? 0) !== nxBefore || (db.settings.scalperMax ?? 0) !== scBefore || (db.settings.halfSide === true) !== halfBefore || ownsExit('scalper') !== ownBefore || oscillatorOn() !== oscBefore) reportLimits().catch(() => {});
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
      log('info', 'Ajustes guardados.');
      return send(res, 200, snapshot());
    }
    // 2.17.0: the user's answer to a training report: accept | decline | undo
    if (req.method === 'POST' && p === '/api/improvements') {
      const b = JSON.parse((await readBody(req)) || '{}');
      try {
        const st = decide(String(b.id || ''), String(b.action || ''));
        log('info', st === 'accepted' ? 'Mejora del Scalper aceptada: sus trades nuevos usan un objetivo a +1,5 %.' : b.action === 'undo' ? 'Mejora del Scalper deshecha: vuelven tus salidas de antes en los trades nuevos.' : 'Mejora del Scalper no aceptada: nada cambia.');
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
      reportLimits().catch(() => {});
      return send(res, 200, snapshot());
    }
    if (req.method === 'POST' && p === '/api/update/check') {
      await checkUpdate('manual');
      return send(res, 200, snapshot());
    }
    if (req.method === 'POST' && p === '/api/settings/reset') {
      saveSettings({ ...DEFAULT_SETTINGS, mode: db.settings.mode, paperBalance: db.settings.paperBalance, llm: db.settings.llm, telegram: db.settings.telegram });
      reportLimits().catch(() => {});
      return send(res, 200, snapshot());
    }
    // 2.22.0: «Empezar de cero»: the results count from now on; no trade is deleted or touched
    if (req.method === 'POST' && p === '/api/results/reset') {
      const b = JSON.parse((await readBody(req)) || '{}');
      const { mode } = db.settings;
      if (b.mode !== mode) return send(res, 409, { error: 'El modo ha cambiado. Vuelve a intentarlo.' });
      const strategy = b.strategy ? String(b.strategy) : null;
      if (strategy && !db.trades.some((t) => (t.strategy || '3k') === strategy)) return send(res, 400, { error: 'No conozco esa estrategia.' });
      const balance = mode === 'paper' && !strategy && b.balance !== undefined && b.balance !== null ? Number(b.balance) : null;
      if (balance !== null && !(balance >= 10 && balance <= 1e9)) return send(res, 400, { error: 'El saldo tiene que ser de 10 USDT o más.' });
      const run = resetResults({ mode, strategy, balance, name: String(b.name || '').trim().slice(0, 60) });
      log('info', `Resultados desde cero (${mode === 'real' ? 'real' : 'simulación'}${strategy ? `, ${strategyName(strategy)}` : ''}).${run ? ` Prueba guardada en Historial: ${run.trades} operaciones.` : ''}`);
      return send(res, 200, snapshot());
    }
    if (req.method === 'PUT' && p === '/api/secrets') {
      const b = JSON.parse((await readBody(req)) || '{}');
      const patch = {};
      if (typeof b.paSecret === 'string' && b.paSecret.trim()) patch.paSecret = b.paSecret.trim();
      if (typeof b.apiKey === 'string' && b.apiKey.trim()) patch.apiKey = b.apiKey.trim();
      if (typeof b.apiSecret === 'string' && b.apiSecret.trim()) patch.apiSecret = b.apiSecret.trim();
      // Smart Money's own Bitunix account (optional): both keys, or smClear to go back to the main account
      if (b.smClear) Object.assign(patch, { smApiKey: '', smApiSecret: '' });
      else if (typeof b.smApiKey === 'string' && b.smApiKey.trim() && typeof b.smApiSecret === 'string' && b.smApiSecret.trim()) {
        Object.assign(patch, { smApiKey: b.smApiKey.trim(), smApiSecret: b.smApiSecret.trim() });
      } else if ((b.smApiKey || '').trim() || (b.smApiSecret || '').trim()) return send(res, 400, { error: 'Pon la API key y el secret de la cuenta de Smart Money.' });
      saveSecrets(patch);
      log('info', 'Claves guardadas.');
      return send(res, 200, snapshot());
    }
    if (req.method === 'POST' && p === '/api/referral/check') {
      if (!referralOn()) return send(res, 200, snapshot());
      await checkReferral();
      return send(res, 200, snapshot());
    }
    if (req.method === 'POST' && p === '/api/secrets/rotate') {
      saveSecrets({ paSecret: newHookSecret() });
      log('warn', 'Código de conexión nuevo: el anterior deja de valer. Pégalo otra vez en la Plataforma.');
      return send(res, 200, snapshot());
    }
    if (req.method === 'POST' && p === '/api/exchange/test') {
      try {
        const smart = url.searchParams.get('account') === 'smart';
        const available = await bitunix.available(smart ? { apiKey: db.secrets.smApiKey, apiSecret: db.secrets.smApiSecret } : { apiKey: db.secrets.apiKey, apiSecret: db.secrets.apiSecret });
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
        if (referralOn()) {
          const r = await checkReferral();
          if (!referralOk()) return send(res, 403, { error: r.message || 'Tu cuenta de Bitunix no está verificada como referida.', referralUrl: r.referralUrl || null });
        }
      }
      saveSettings({ ...db.settings, mode: b.mode === 'real' ? 'real' : 'paper' });
      log('warn', b.mode === 'real' ? 'Modo REAL activado: las nuevas operaciones usan tu cuenta de Bitunix.' : 'Modo simulación activado.');
      return send(res, 200, snapshot());
    }
    // Trades asked for in the chat: the plan first (nothing is sent), then the order once confirmed.
    if (req.method === 'POST' && (p === '/api/trade/plan' || p === '/api/trade/open')) {
      const b = JSON.parse((await readBody(req)) || '{}');
      try {
        if (p === '/api/trade/plan') return send(res, 200, await planManual(b.symbol, b.side));
        const t = await openManual(b.symbol, b.side);
        return send(res, 200, { ok: true, trade: { id: t.id, symbol: t.symbol, side: t.side, entry: t.entry, qty: t.qty, leverage: t.leverage, mode: t.mode } });
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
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
      // A fake NeptuneX signal on BTC to see the whole flow (simulation only).
      if (db.settings.mode !== 'paper') return send(res, 400, { error: 'La prueba solo funciona en simulación.' });
      const price = (await bitunix.prices(['BTCUSDT'])).BTCUSDT;
      const side = Math.random() > 0.5 ? 'LONG' : 'SHORT';
      const k = side === 'LONG' ? 1 : -1;
      const at = (f) => +(price * (1 + f * k)).toFixed(1);
      await onSignalOpen({
        source: 'neptunex', strategy: 'neptunex', setupId: `test-${Date.now()}`, symbol: 'BTCUSDT', coin: 'BTC', side, leverage: 10,
        entry: +price.toFixed(1), sl: at(-0.006), tps: [{ n: 1, price: at(0.004), share: 50 }, { n: 2, price: at(0.012), share: 25 }],
        openedAt: new Date().toISOString(),
      });
      return send(res, 200, snapshot());
    }
    if (req.method === 'PUT' && p === '/api/telegram') {
      const b = JSON.parse((await readBody(req)) || '{}');
      const t = db.settings.telegram || {};
      const chatId = String(b.chatId ?? t.chatId ?? '').trim().slice(0, 40);
      if (chatId && !/^-?\d+$|^@\w{4,}$/.test(chatId)) return send(res, 400, { error: 'El chat ID es un número (o @canal)' });
      const token = typeof b.token === 'string' ? b.token.trim() : '';
      if (token && !/^\d+:[\w-]{20,}$/.test(token)) return send(res, 400, { error: 'El token no tiene el formato de BotFather (123456:ABC…)' });
      const flag = (k, d) => (typeof b[k] === 'boolean' ? b[k] : t[k] ?? d);
      saveSettings({ ...db.settings, telegram: { chatId, open: flag('open', true), close: flag('close', true), be: flag('be', true), tp: flag('tp', false) } });
      if (token) saveSecrets({ telegramToken: token });
      if (b.clearToken) saveSecrets({ telegramToken: '' });
      log('info', 'Avisos de Telegram guardados.');
      return send(res, 200, snapshot());
    }
    if (req.method === 'POST' && p === '/api/telegram/test') {
      try {
        await sendTelegram('👋 <b>Neptune Client</b>\nLos avisos de Telegram funcionan. Te escribiré cuando se abra, se cierre o pase a break-even una operación.');
        return send(res, 200, { ok: true });
      } catch (e) {
        return send(res, 200, { ok: false, error: e.message });
      }
    }
    if (req.method === 'PUT' && p === '/api/llm') {
      const b = JSON.parse((await readBody(req)) || '{}');
      const baseUrl = String(b.baseUrl ?? db.settings.llm.baseUrl).trim().slice(0, 300);
      if (baseUrl && !/^https?:\/\//i.test(baseUrl)) return send(res, 400, { error: 'La URL debe empezar por http:// o https://' });
      saveSettings({ ...db.settings, llm: { baseUrl, model: String(b.model ?? db.settings.llm.model).trim().slice(0, 120) } });
      if (typeof b.apiKey === 'string' && b.apiKey.trim()) saveSecrets({ llmKey: b.apiKey.trim() });
      if (b.clearKey) saveSecrets({ llmKey: '' });
      log('info', 'Asistente configurado.');
      return send(res, 200, snapshot());
    }
    if (req.method === 'POST' && p === '/api/llm/test') {
      try {
        return send(res, 200, { ok: true, reply: await llmTest() });
      } catch (e) {
        return send(res, 200, { ok: false, error: e.message });
      }
    }
    if (req.method === 'POST' && p === '/api/llm/chat') {
      const b = JSON.parse((await readBody(req, 200_000)) || '{}');
      if (!b.stream) {
        try {
          return send(res, 200, { reply: await llmChat(b.messages) });
        } catch (e) {
          return send(res, 400, { error: e.message });
        }
      }
      // Streamed: one JSON object per line, {r: reasoning} / {c: content} / {error}.
      res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      const ctl = new AbortController();
      res.on('close', () => ctl.abort());
      try {
        await llmStream(b.messages, (kind, text) => res.write(JSON.stringify(kind === 'reasoning' ? { r: text } : { c: text }) + '\n'), ctl.signal);
      } catch (e) {
        res.write(JSON.stringify({ error: e.message }) + '\n');
      }
      return res.end();
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Error interno' });
  }
});

server.listen(PORT, () => {
  console.log(`Neptune Client v${VERSION} en el puerto ${PORT} · modo ${db.settings.mode}`);
  start();
  startNotify();
  startUpdates();
  startLimits();
  startReferral((why) => {
    saveSettings({ ...db.settings, mode: 'paper' });
    log('warn', `Modo simulación: ${why || 'tu cuenta de Bitunix ya no está verificada como referida'}. Las operaciones abiertas siguen gestionándose.`);
  });
});
