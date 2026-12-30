// Neptune Client · referrals only (user, 2026-12-08). Real trading is for Bitunix accounts
// registered with PunkChainer's referral link: the client reads the UID behind the API keys
// and asks Price Action, signed with the webhook secret Price Action knows. Simulation is free.
//
// ON by default since 2026-12-08 (Price Action's /api/integrations/client/verify is live).
// NEPTUNE_REFERRAL_URL overrides the endpoint.
import { ownsExit } from './improvements.mjs';
import crypto from 'node:crypto';
import https from 'node:https';
import { bitunix } from './bitunix.mjs';
import { oscillatorOn } from './engine.mjs';
import { db, load, save } from './store.mjs';

export const referralOn = () => true;
const URL_ = () => process.env.NEPTUNE_REFERRAL_URL || 'https://priceaction.ai/api/integrations/client/verify';
const DAY = 24 * 3600_000;
const GRACE = 3 * DAY; // Price Action unreachable: the last good answer still counts this long

let state = load('referral', { ok: false, uid: null, reason: 'unchecked', message: '', at: 0, okAt: 0 });

export function referralPublic() {
  return { on: referralOn(), ok: referralOk(), uid: state.uid ? `…${String(state.uid).slice(-4)}` : null, reason: state.reason, message: state.message, at: state.at, referralUrl: state.referralUrl || null };
}

/** May this client trade for real right now? (always yes while the check is off) */
export function referralOk() {
  if (!referralOn()) return true;
  return Boolean(state.ok && (Date.now() - state.at < DAY + GRACE || Date.now() - state.okAt < GRACE));
}

function remember(patch) {
  state = { ...state, ...patch, at: Date.now(), ...(patch.ok ? { okAt: Date.now() } : {}) };
  save('referral', state);
  return state;
}

/** Asks Price Action. Throws only on bad keys; an unreachable Price Action keeps the last answer. */
export async function checkReferral() {
  const secret = db.secrets.paSecret;
  if (!secret) return remember({ ok: false, reason: 'no_secret', message: 'Conecta primero el webhook de Price Action.' });
  if (!db.secrets.apiKey || !db.secrets.apiSecret) return remember({ ok: false, reason: 'no_keys', message: 'Guarda primero tus claves de Bitunix.' });
  let uid;
  try {
    uid = await bitunix.uid({ apiKey: db.secrets.apiKey, apiSecret: db.secrets.apiSecret });
  } catch (e) {
    return remember({ ok: false, reason: 'keys', message: `No se pudo leer tu cuenta de Bitunix: ${e.message}` });
  }
  const body = JSON.stringify({ uid, ts: Date.now() });
  try {
    const headers = {
      'content-type': 'application/json',
      'x-client-key': crypto.createHash('sha256').update(secret).digest('hex'),
      'x-webhook-signature': `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`,
    };
    // Price Action checks that this call comes from the IP of the webhook it sends the
    // signals to (an IPv4 almost always): ask over IPv4 first, so a dual-stack VPS does
    // not show up with its IPv6 address.
    let first = null;
    const r = await post4(URL_(), headers, body).catch((e4) => {
      first = e4;
      return fetch(URL_(), { method: 'POST', headers, body, signal: AbortSignal.timeout(15_000) })
        .then(async (x) => ({ status: x.status, text: await x.text() }))
        .catch((e) => { throw new Error(netWhy(e, first)); });
    });
    let d = {};
    try { d = JSON.parse(r.text); } catch {}
    if (r.status >= 500 || r.status === 429 || d.reason === 'unavailable') throw new Error(d.message || `Price Action respondió ${r.status}`);
    return remember({ ok: d.ok === true, uid, reason: d.reason || (d.ok ? 'ok' : 'denied'), message: d.message || '', referralUrl: d.referralUrl || null });
  } catch (e) {
    // Unreachable: keep the verdict we had (referralOk() applies the grace period).
    state = { ...state, uid, message: `No se pudo conectar con priceaction.ai: ${e.message}` };
    save('referral', state);
    return state;
  }
}

/** "fetch failed" says nothing: the real network error (DNS, refused, timeout, certificate…) and what to do. */
function netWhy(e, first) {
  const errs = [e?.cause, e, first?.cause, first].filter(Boolean);
  const code = errs.map((x) => x.code).find(Boolean) || '';
  const raw = errs.map((x) => x.message).find((m) => m && m !== 'fetch failed') || e?.message || 'error de red';
  const hint = /ENOTFOUND|EAI_AGAIN/.test(code) ? 'tu servidor no resuelve el nombre (DNS)'
    : /ECONNREFUSED|ECONNRESET|EHOSTUNREACH|ENETUNREACH/.test(code) ? 'la conexión está bloqueada (cortafuegos, proxy o red)'
    : /TIMEOUT|ETIMEDOUT/i.test(code + raw) ? 'no responde a tiempo (cortafuegos o red lenta)'
    : /CERT|SSL|TLS|SELF_SIGNED/i.test(code + raw) ? 'certificado no válido (hora del sistema mal o un proxy intercepta HTTPS)'
    : '';
  return `${hint ? `${hint}. ` : ''}${code ? `${code} · ` : ''}${raw}`;
}

/** POST over IPv4 only → { status, text }. */
function post4(url, headers, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method: 'POST', family: 4, headers: { ...headers, 'content-length': Buffer.byteLength(body) }, timeout: 15_000 }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode || 0, text }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end(body);
  });
}

export function startReferral(onDenied) {
  if (!referralOn()) return;
  const run = async () => {
    if (db.settings.mode !== 'real') return;
    const before = referralOk();
    await checkReferral().catch(() => {});
    if (before && !referralOk()) onDenied?.(state.message);
  };
  setTimeout(run, 10_000);
  setInterval(run, 12 * 3600_000).unref();
}

/**
 * 2.9.2: a Scalper trade that ended here without Price Action closing it (stopped or closed by hand in Bitunix, an
 * entry that never filled, or a signal this client did not open) frees its slot in Price Action, which counts the
 * Scalper trades each webhook has open (user, 2026-12-18: ten trades closed by hand kept the account "full").
 * Fire and forget, signed like the referral check.
 */
export async function releaseSlot(tradeId) {
  const secret = db.secrets.paSecret;
  if (!secret || !tradeId) return;
  const url = URL_().replace(/\/verify$/, '/released');
  const body = JSON.stringify({ tradeId: String(tradeId), ts: Date.now() });
  const headers = {
    'content-type': 'application/json',
    'x-client-key': crypto.createHash('sha256').update(secret).digest('hex'),
    'x-webhook-signature': `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`,
  };
  await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(15_000) }).catch(() => null);
}


/** Signed POST to Price Action's client endpoint next to /verify (fire and forget). */
async function postSigned(pathName, payload) {
  const secret = db.secrets.paSecret;
  if (!secret) return null;
  const url = URL_().replace(/\/verify$/, `/${pathName}`);
  const body = JSON.stringify({ ...payload, ts: Date.now() });
  const headers = {
    'content-type': 'application/json',
    'x-client-key': crypto.createHash('sha256').update(secret).digest('hex'),
    'x-webhook-signature': `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`,
  };
  return fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(15_000) }).catch(() => null);
}

/**
 * 2.12.0: a NeptuneX or Scalper trade is winning 20 % of its margin, then each further 10 % (30, 40…): Price Action's
 * agent tells the user once per step and offers to close it (PunkChainer, 2026-12-19). Its "close" comes back as a
 * close with this setupId and exact: true (only this very trade).
 */
export async function reportProfit(t, roi, step) {
  await postSigned('profit', {
    tradeId: String(t.setupId), strategy: t.strategy, symbol: t.symbol, side: t.side, leverage: t.leverage,
    entry: t.entry, price: t.last, roi: +Number(roi).toFixed(2), step, mode: t.mode,
  });
}

/**
 * 2.10.0: tells Price Action this client's own number of NeptuneX trades at once (settings.nxMax; 0 = none, Price
 * Action's own number applies). PunkChainer, 2026-12-19: NeptuneX starts at 4 in Price Action and "pueden sobreescribir
 * los settings desde su cliente". Sent when it changes, at start and twice a day.
 */
export async function reportLimits() {
  const n = Math.min(10, Math.max(0, Math.round(Number(db.settings.nxMax) || 0)));
  // 2.18.0: and the Scalper's (settings.scalperMax, 0 = Price Action's)
  const sc = Math.min(10, Math.max(0, Math.round(Number(db.settings.scalperMax) || 0)));
  // 2.12.0: also the half-per-direction switch, which Price Action applies to NeptuneX and the Scalper for this webhook
  await postSigned('limits', { nxMax: n, scalperMax: sc, halfSide: db.settings.halfSide === true, scalperOwnExit: ownsExit('scalper'),
    oscillator: oscillatorOn() }); // 2.23.0: off unless the user turned it on
}

export function startLimits() {
  setTimeout(() => reportLimits().catch(() => {}), 20_000);
  setInterval(() => reportLimits().catch(() => {}), 12 * 3600_000).unref();
}
