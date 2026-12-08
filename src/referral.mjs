// Neptune Client · referrals only (user, 2026-12-08). Real trading is for Bitunix accounts
// registered with PunkChainer's referral link: the client reads the UID behind the API keys
// and asks Price Action, signed with the webhook secret Price Action knows. Simulation is free.
//
// PREPARED, OFF: it switches on with NEPTUNE_REFERRAL_CHECK=1 (once Price Action has
// /api/integrations/client/verify live). NEPTUNE_REFERRAL_URL overrides the endpoint.
import crypto from 'node:crypto';
import { bitunix } from './bitunix.mjs';
import { db, load, save } from './store.mjs';

export const referralOn = () => process.env.NEPTUNE_REFERRAL_CHECK === '1';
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
    const r = await fetch(URL_(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-client-key': crypto.createHash('sha256').update(secret).digest('hex'),
        'x-webhook-signature': `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`,
      },
      body,
      signal: AbortSignal.timeout(15_000),
    });
    const d = await r.json().catch(() => ({}));
    if (r.status >= 500 || r.status === 429 || d.reason === 'unavailable') throw new Error(d.message || `Price Action respondió ${r.status}`);
    return remember({ ok: d.ok === true, uid, reason: d.reason || (d.ok ? 'ok' : 'denied'), message: d.message || '', referralUrl: d.referralUrl || null });
  } catch (e) {
    // Unreachable: keep the verdict we had (referralOk() applies the grace period).
    state = { ...state, uid, message: `No se pudo verificar ahora (${e.message}).` };
    save('referral', state);
    return state;
  }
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
