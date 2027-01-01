// Neptune Client · the autopilot engine.
// It follows the strategies' signals (NeptuneX, Estrategia 3K and any new one that
// arrives with a `strategy` name). Each signal becomes, at most, ONE trade (keyed by its
// setupId, never repeated):
//   pending → a LIMIT entry at the signal's price (plus a tiny slippage margin), with its stop
//             and, if there is one, its final target attached on the exchange; cancelled if it
//             does not fill in time or if the strategy closes the trade first.
//   open    → the strategy drives it: its partial take-profits, its break-even and its close.
//             The user can replace only the stop, the target and the break-even with a % of the
//             price, the size (% of the account) and the leverage.
//   closed / cancelled.
// 'paper' simulates every fill on live Bitunix prices; 'real' places the orders on the user's
// Bitunix account (stop and target live on the exchange even if the client stops).
import { ownsExit } from './improvements.mjs';
import { counted, movedToday } from './results.mjs';
import { groupOf, groupName, isNeptunexStrategy } from './groups.mjs';
import { referralOk, releaseSlot, reportProfit } from './referral.mjs';
import crypto from 'node:crypto';
import { bitunix } from './bitunix.mjs';
import { addEvent, db, saveStrategies, saveTrades } from './store.mjs';

const listeners = new Set();
export const onChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
export const changed = () => listeners.forEach((fn) => fn());

// Fixed safety (not settings): the autopilot keeps them for everybody.
export const LIMITS = {
  maxOpen: 12, // default trades OPEN at once (the user's setting, 1–maxOpenCap); pending entries have their own cap of the same size (2.7.4)
  maxOpenCap: 20,
  maxAgeSec: 180, // older signals are ignored
  entryExpiryMin: 15, // an entry limit not filled by then is cancelled (unless the signal gives its own: expiresAt)
  maxEntryExpiryH: 48, // the longest a signal may keep its entry limit waiting (2.5.0)
  slipPct: 0.1, // the entry may fill up to this % worse than the strategy's price
  beOffsetPct: 0.05, // break-even = entry + this % (fees)
  liqFrac: 0.8, // 2.14.0: the stop never further than this share of the way from the entry to Bitunix's liquidation price
};

/** Trades open at once: the user's setting (Ajustes › Tamaño y riesgo). Since 2.7.4 only filled trades count. */
export const maxOpen = () => Math.min(LIMITS.maxOpenCap, Math.max(1, Math.round(Number(db.settings.maxOpen) || LIMITS.maxOpen)));
/** Entry limits waiting at once (2.7.4): as many as trades open at once. Pending limits used to take the open trades'
 * slots, so most of them were orders that never filled (NeptuneX AI places its 1h limits hours ahead). */
export const maxPending = () => maxOpen();
/** 2.7.6: trades open at once on the same side (LONG or SHORT); 0 = no limit (the default). Ten shorts at once are one bet
 * on the market going down: when BTC turned up on 2026-12-16 they all hit their stops together (PunkChainer). */
export const maxSide = () => {
  const n = Math.round(Number(db.settings.maxSide) || 0);
  return n > 0 ? Math.min(LIMITS.maxOpenCap, n) : 0;
};

const STRATEGY_NAMES = { neptunex: 'NeptuneX', trail: 'NeptuneX', '3k': 'Estrategia 3K', bigcap: 'NeptuneX', phases: 'Smart Money', smartmoney: 'Smart Money', manual: 'Manual', 'neptunex-ia': 'NeptuneX', grub: 'Trades de Grub', punk: 'Punk', propio: 'Trades propios', scalper: 'Scalper', oscillator: 'Oscillator' };
/** Strategies whose signals are never opened. Punk was removed in 2.7.7 and is back in 2.8.0 (PunkChainer, 2026-12-17):
 * its signals are only the entry (stop and targets as sent); the follow-ups of the owner's account are not sent. */
export const REMOVED = new Set();
/** Premium strategies: outside the trades-at-once limit, their own size and, with its keys, their own Bitunix account. */
export const PREMIUM = new Set(['phases', 'smartmoney']);
export const isPremium = (k) => PREMIUM.has(String(k || ''));
/** 2.9.3: strategies with their own limit, outside the client's trades-at-once, entries-waiting and per-side limits, both
 * ways (PunkChainer, 2026-12-19: "los límites de cada estrategia no afectan a los otros, puede tener 10 en NeptuneX y 6 en
 * Scalper"). Smart Money as before, and the Scalper, whose limit is the one set when connecting it in Price Action. One
 * trade per pair still holds for every strategy (Bitunix one-way). */
export const ownLimit = (k) => isPremium(k) || String(k || '') === 'scalper' || Boolean(ownOf(k)) || (String(k || '') === 'neptunex' && nxMax() > 0);
/** 2.21.0: a strategy's own { pct, lev, max, mode, usdt } (settings.own), or null. */
export const ownOf = (k) => (Object.hasOwn(db.settings.own || {}, String(k || '')) ? db.settings.own[String(k)] : null);
/** Strategies opened only with their own size and exits, never with the general ones. */
const NEEDS_OWN = new Set(['oscillator']);
/** 2.23.0: did the user turn the Oscillator on here? Price Action sends its trades only to the clients that say so. */
export const oscillatorOn = () => follows('oscillator') && Boolean(ownOf('oscillator')) && db.settings.exits?.oscillator?.own === true;
/** 2.10.0: the user's own number of NeptuneX trades at once (Ajustes; 0 = the one chosen in Price Action, 4 to start).
 * With a number it overrides Price Action's (PunkChainer, 2026-12-19: "pueden sobreescribir los settings desde su
 * cliente"): this client tells Price Action (referral.mjs reportLimits), NeptuneX goes outside the other limits like the
 * Scalper, and at most half of it in one direction (rounded up), as in Price Action. */
export const NX_MAX_CAP = 10;
export const nxMax = () => Math.min(NX_MAX_CAP, Math.max(0, Math.round(Number(db.settings.nxMax) || 0)));
/** 2.18.0: the same for the Scalper (PunkChainer, 2026-12-22): 0 = the one chosen when connecting it in Price Action. */
export const scalperMax = () => Math.min(NX_MAX_CAP, Math.max(0, Math.round(Number(db.settings.scalperMax) || 0)));
export const strategyName = (k) => STRATEGY_NAMES[k] || String(k || 'Desconocida').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
/** The strategy a signal belongs to: its own `strategy` field, else what its format says. */
export function strategyOf(d) {
  const s = String(d.strategy || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
  // the trades a user opens from a Grub post (Price Action's «Abrir Trade») used to come as Punk: they are Grub's
  if (s === 'punk' && String(d.tradeId || d.setupId || '').startsWith('pa-grub-')) return 'grub';
  if (s) return s;
  if (d.source === 'neptunex') return 'neptunex';
  if (d.grade) return '3k';
  return 'desconocida';
}

const creds = () => ({ apiKey: db.secrets.apiKey, apiSecret: db.secrets.apiSecret });
/** Smart Money has its own Bitunix account when both of its keys are saved. */
export const smartOwn = () => Boolean(db.secrets.smApiKey && db.secrets.smApiSecret);
const smartCreds = () => ({ apiKey: db.secrets.smApiKey, apiSecret: db.secrets.smApiSecret });
/** Does this client follow the strategy's signals? (settings.follow; 'trail', 'bigcap' and 'neptunex-ia' are NeptuneX; a new strategy: yes) */
export const follows = (k) => {
  const key = k === 'trail' || k === 'bigcap' || k === 'neptunex-ia' ? 'neptunex' : k;
  if (REMOVED.has(key)) return false;
  return db.settings.follow?.[key] !== false;
};

/** 2.16.0: the stop, target and break-even rules of a strategy's new trades: its own (settings.exits) when it has them, else
 * the general ones. Manual trades always use the general ones. Everything else in the settings is the same. */
export const withExits = (s, k) => {
  const e = s.exits?.[k === 'trail' || k === 'bigcap' || k === 'neptunex-ia' ? 'neptunex' : k];
  return e?.own === true ? { ...s, sl: { ...s.sl, ...e.sl }, tp: { ...s.tp, ...e.tp }, be: { ...s.be, ...e.be } } : s;
};

/** 2.17.0: a trade opened with an accepted training report (improvements.mjs) ends only by its own target or stop: the
 * strategy's break-even, stop moves and close follow its old partial targets. */
const keepsOwnExit = (t) => t?.rules?.ownExit === true && t.status === 'open';

/** The account a strategy trades on: 'smart' (Smart Money with its own keys) or 'main'. */
const accountFor = (strategy) => (isPremium(strategy) && smartOwn() ? 'smart' : 'main');
/** The keys of the account a trade lives on (trades from before accounts existed are on the main one). */
const credsOf = (t) => (t?.account === 'smart' ? smartCreds() : creds());
const floor = (n, d) => Math.floor(n * 10 ** d + 1e-9) / 10 ** d;
const fmt = (n, d = 2) => Number(n).toFixed(d);
const dayStart = () => new Date(new Date().toISOString().slice(0, 10)).getTime();
// A short, stable id per setup: Bitunix refuses a second order with the same clientId.
const cid = (setupId, tag) => `nep${crypto.createHash('sha1').update(`${setupId}:${tag}`).digest('hex').slice(0, 20)}`;

const eventHooks = new Set();
/** Called with every log event (the Telegram alerts listen here). */
export const onEvent = (fn) => (eventHooks.add(fn), () => eventHooks.delete(fn));

export function log(level, text, extra = {}) {
  const e = { id: crypto.randomUUID(), at: Date.now(), kind: 'log', level, text, ...extra };
  addEvent(e);
  changed();
  for (const fn of eventHooks) {
    try { fn(e); } catch {}
  }
}

const pnl = (t, exit, qty) => (t.side === 'LONG' ? exit - t.entry : t.entry - exit) * qty;
const riskOf = (t) => Math.abs(t.entry - t.sl) * t.qty;

/** 2.9.2: a Scalper (2.10.0: or NeptuneX) trade that ends here frees its slot in Price Action (twice is harmless). */
const freeSlot = (strategy, setupId) => {
  if (!setupId) return;
  if (strategy === 'scalper' || (strategy === 'neptunex' && String(setupId).startsWith('nx-'))) releaseSlot(setupId).catch(() => {}); // 2.10.0: NeptuneX too
};

/** Books `qty` of a trade closed at `price` (both modes). */
function book(t, price, qty, why) {
  const q = Math.min(qty, t.qtyOpen);
  if (q <= 0) return;
  const p = pnl(t, price, q);
  t.qtyOpen = +(t.qtyOpen - q).toFixed(10);
  t.realized += p;
  t.fills.push({ at: Date.now(), price, qty: q, why, pnl: p });
  t.r = riskOf(t) > 0 ? t.realized / riskOf(t) : 0;
  if (t.qtyOpen <= 1e-12) {
    t.qtyOpen = 0;
    t.status = 'closed';
    t.closedAt = Date.now();
    t.exitReason = why;
    freeSlot(t.strategy, t.setupId);
    if (t.mode === 'paper') db.settings.paperBalance = +(db.settings.paperBalance + t.realized).toFixed(4);
  }
}

/** 2.22.0: of the current mode only (simulation and real never add up) and since its last «Empezar de cero». */
export function stats() {
  const closed = counted();
  const wins = closed.filter((t) => t.realized > 0).length;
  const today = closed.filter((t) => t.closedAt >= dayStart());
  let eq = 0;
  const by = {};
  for (const t of closed) {
    const k = t.strategy || '3k';
    by[k] ??= { trades: 0, wins: 0, pnl: 0 };
    by[k].trades++;
    by[k].pnl += t.realized;
    if (t.realized > 0) by[k].wins++;
  }
  return {
    trades: closed.length,
    wins,
    losses: closed.length - wins,
    open: db.trades.filter((t) => t.status === 'open').length,
    pending: db.trades.filter((t) => t.status === 'pending').length,
    winRate: closed.length ? wins / closed.length : 0,
    pnl: closed.reduce((s, t) => s + t.realized, 0),
    r: closed.reduce((s, t) => s + t.r, 0),
    todayPnl: today.reduce((s, t) => s + t.realized, 0),
    // PunkChainer, 2026-12-16: "Hoy" in % (no USDT): today's closed trades' result over the margin they used (ROI)
    todayRoi: (() => {
      const m = today.reduce((s, t) => s + (Number(t.margin) || 0), 0);
      return m > 0 ? (today.reduce((s, t) => s + t.realized, 0) / m) * 100 : 0;
    })(),
    byStrategy: by,
    since: db.runs.cuts[db.settings.mode === 'real' ? 'real' : 'paper'].at,
    curve: [...closed].sort((a, b) => a.closedAt - b.closedAt).slice(-300).map((t) => [t.closedAt, +(eq += t.realized).toFixed(4)]),
  };
}

const live = () => db.trades.filter((t) => t.status === 'open' || t.status === 'pending');

/** Finds the trade a follow-up signal is about: by its setupId, else by pair and side (one trade per pair). */
function findTrade(d, statuses = ['open', 'pending']) {
  const pair = String(d.pair || d.symbol || '').toUpperCase();
  let live = db.trades.filter((x) => statuses.includes(x.status));
  // a follow-up that names its strategy only touches that strategy's trades (Smart Money may share a pair on its account)
  const k = d.strategy ? strategyOf(d) : null;
  if (k && live.some((x) => x.strategy === k)) live = live.filter((x) => x.strategy === k);
  // Oscillator's follow-ups only by id: its close must never reach another strategy's trade on the same pair
  if (NEEDS_OWN.has(k)) return live.find((x) => x.strategy === k && x.setupId === d.setupId);
  const bySetup = d.setupId ? live.find((x) => x.setupId === d.setupId) : null;
  // a close whose setupId does not match any trade (the strategy lost the opening's id, e.g. after a restart):
  // by pair and side, as tp and be (one active trade per pair, so it is unambiguous)
  return bySetup ?? live.find((x) => x.symbol === pair && (!d.side || x.side === d.side));
}

function noteStrategy(key) {
  const s = (db.strategies[key] ??= { name: strategyName(key), firstSeen: Date.now(), signals: 0 });
  s.signals++;
  s.lastSeen = Date.now();
  saveStrategies();
  return s.signals === 1;
}

/** Margin of one trade: a fixed USDT amount (never more than the balance) or a % of the balance. */
// 2.11.0: the Scalper has its own % of the account (settings.scalperPct; 0 = the general accountPct)
const pctFor = (s, strategy) => (String(strategy || '') === 'scalper' && Number(s.scalperPct) > 0 ? Number(s.scalperPct) : s.accountPct);
// 2.24.0: or its own fixed amount, never more than the balance (PunkChainer, 2027-01-01: "una cantidad fija al bot del oscillator")
export const ownMargin = (balance, own) => (own.mode === 'usdt' && Number(own.usdt) > 0 ? Math.min(Number(own.usdt), balance) : balance * (own.pct / 100));
// 2.19.0: and its own fixed amount (settings.size.scalperUsdt; 0 = the general one)
const usdtFor = (s, strategy) => (String(strategy || '') === 'scalper' && Number(s.size.scalperUsdt) > 0 ? Number(s.size.scalperUsdt) : Number(s.size.usdt) || 0);
export const marginOf = (s, balance, strategy) => (s.size?.mode === 'usdt' ? Math.min(usdtFor(s, strategy), balance) : balance * (pctFor(s, strategy) / 100));

const balanceNow = (s, account = 'main') =>
  s.mode === 'real' ? bitunix.available(account === 'smart' ? smartCreds() : creds()).catch(() => 0) : Promise.resolve(s.paperBalance);

/**
 * 2.20.0: the user's daily loss limit (settings.dayLoss: % of the account and / or USDT, 0 = off; PunkChainer, 2026-12-23).
 * What counts is every close booked today (UTC, partial TPs included) in the current mode and account. The WORST point of
 * the day is what is compared, so once reached it holds until 00:00 UTC even if a trade still open then closes in profit;
 * raising the limit or setting it to 0 lifts it at once.
 */
function dayLoss(s, account) {
  const from = dayStart();
  const mine = db.trades.filter((t) => t.mode === s.mode && (t.account || 'main') === account);
  const fills = mine.flatMap((t) => (t.fills || []).filter((f) => f.at >= from)).sort((a, b) => a.at - b.at);
  let sum = 0;
  let worst = 0;
  for (const f of fills) {
    sum += Number(f.pnl) || 0;
    worst = Math.max(worst, -sum);
  }
  return { sum, worst, mine };
}
const dayLossOn = (s) => Number(s.dayLoss?.pct) > 0 || Number(s.dayLoss?.usdt) > 0;

/** Why the daily loss limit stops new entries, or null. `balance` = what balanceNow() gives for that account. */
function dayLossWhy(s, account, balance) {
  if (!dayLossOn(s)) return null;
  const { sum, worst, mine } = dayLoss(s, account);
  if (!(worst > 0)) return null;
  const { pct, usdt } = s.dayLoss;
  if (usdt > 0 && worst >= usdt) return `llegaste a tu pérdida máxima del día (${fmtNum(usdt)} USDT)`;
  if (!(pct > 0) || !(balance > 0)) return null; // no balance (Bitunix did not answer): the % cannot be judged
  // The account at the start of the day: real = available + the margin in use; paper = its balance, which only takes a
  // trade's result when it closes whole, so what the open ones already booked is added. Then today's result is undone.
  const act = mine.filter((t) => t.status === 'open' || t.status === 'pending');
  const used = s.mode === 'real'
    ? act.reduce((a, t) => a + (Number(t.margin) || 0) * (t.status === 'open' && t.qty > 0 ? t.qtyOpen / t.qty : 1), 0)
    : act.reduce((a, t) => a + (Number(t.realized) || 0), 0);
  // a simulated balance set again today with «Empezar de cero» neither lifts the limit nor reaches it
  const start = balance + used - sum - (s.mode === 'paper' ? movedToday() : 0);
  return start > 0 && worst >= start * (pct / 100) ? `llegaste a tu pérdida máxima del día (${fmtNum(pct)} % de la cuenta)` : null;
}
const fmtNum = (n) => String(+Number(n).toFixed(2)).replace('.', ',');

let dayStop = null; // { day, why } while the limit holds, for the dashboard
export const dayStopPublic = () => (dayStop && dayStop.day === dayStart() && dayLossOn(db.settings) ? dayStop.why : null);
const dayBalance = new Map(); // account -> { at, sig, value }: asked again each minute, or as soon as its trades change

/** 2.20.0: with the daily loss limit reached, the entries still waiting are cancelled (yours by hand are not touched). */
async function capDayLoss() {
  const s = db.settings;
  let why = null;
  if (dayLossOn(s)) {
    for (const account of ['main', 'smart']) {
      const { worst, mine } = dayLoss(s, account);
      if (!(worst > 0)) continue;
      // a balance from before a close would miss the margin it gave back, and the account would look smaller than it is
      const sig = `${s.mode} ${mine.filter((t) => t.status === 'open' || t.status === 'pending').map((t) => `${t.id}:${t.status}:${t.qtyOpen}`).join()}`;
      let b = dayBalance.get(account);
      if (s.dayLoss.pct > 0 && (!b || b.sig !== sig || s.mode === 'paper' || Date.now() - b.at > 60_000)) {
        // just closed: give Bitunix a few seconds to return the margin before judging the %
        const last = Math.max(0, ...mine.flatMap((t) => (t.fills || []).map((f) => f.at)));
        if (s.mode === 'real' && Date.now() - last < 5000) b = null;
        else {
          b = { at: Date.now(), sig, value: await balanceNow(s, account) };
          dayBalance.set(account, b);
        }
      }
      const w = dayLossWhy(s, account, b?.value || 0);
      if (!w) continue;
      why ??= w;
      for (const t of live().filter((x) => x.status === 'pending' && x.strategy !== 'manual' && x.mode === s.mode && (x.account || 'main') === account)) {
        try {
          // filled a moment ago on Bitunix: not cancelled, the next pass marks it open
          if (t.mode === 'real' && (await bitunix.positions(credsOf(t), t.symbol)).some((x) => x.side === t.side && x.qty > 0)) continue;
          if (t.status === 'pending') await cancelPending(t, w);
        } catch (e) {
          log('error', `${t.symbol}: no pude cancelar la entrada (${e.message}).`, { tradeId: t.id });
        }
      }
    }
  }
  const before = dayStopPublic();
  dayStop = why ? { day: dayStart(), why } : null;
  if (why && !before) log('warn', `Sin entradas nuevas hasta las 00:00 UTC: ${why}. Las operaciones abiertas siguen con su stop y su objetivo.`);
  else if (!why && before) changed();
}

/** Why a new signal is not taken, or null. */
async function refuse(d, s) {
  if (db.trades.some((t) => t.setupId === d.setupId)) return 'ya recibida (no se repite)';
  if (!s.enabled && !d.manual) return 'el piloto automático está en pausa';
  if (NEEDS_OWN.has(d.strategy) && (!ownOf(d.strategy) || s.exits?.[d.strategy]?.own !== true)) return 'no tiene su propio tamaño y sus salidas en tus ajustes';
  const premium = isPremium(d.strategy);
  const outside = ownLimit(d.strategy);
  if (premium && !d.manual && s.smart?.enabled === false) return 'Smart Money está desactivada en tus ajustes';
  const account = accountFor(d.strategy);
  // Smart Money and the Scalper are outside the limit of trades at once (2.9.3): only the others count
  const act = live().filter((t) => !ownLimit(t.strategy));
  // the others being opened right now count too (this signal's own reservation does not): checked before any
  // await, so a burst of signals can never get past the limit together
  const opening = [...reserving].filter(([id, k]) => id !== d.setupId && !ownLimit(k) && !act.some((t) => t.setupId === id)).length;
  // 2.7.4: open trades and waiting entries have separate caps (a signal being opened waits as an entry first)
  const nOpen = act.filter((t) => t.status === 'open').length;
  const nPending = act.length - nOpen + opening;
  if (!outside && nOpen >= maxOpen()) return `ya hay ${nOpen} operaciones abiertas (máximo ${maxOpen()})`;
  if (!outside && nPending >= maxPending()) return `ya hay ${nPending} entradas esperando a llenarse (máximo ${maxPending()})`;
  const side = d.side === 'LONG' ? 'LONG' : 'SHORT';
  const nSide = act.filter((t) => t.status === 'open' && t.side === side).length;
  if (!outside && maxSide() && nSide >= maxSide()) return `ya hay ${nSide} ${side} abiertas (máximo ${maxSide()} por dirección)`;
  // the user's own number for NeptuneX (2.10.0) and for the Scalper (2.18.0)
  const own = d.strategy === 'neptunex' ? nxMax() : d.strategy === 'scalper' ? scalperMax() : (ownOf(d.strategy)?.max ?? 0);
  if (own > 0) {
    const name = strategyName(d.strategy);
    const mine = live().filter((t) => t.strategy === d.strategy);
    const mineOpening = [...reserving].filter(([id, k]) => id !== d.setupId && k === d.strategy && !mine.some((t) => t.setupId === id)).length;
    if (mine.length + mineOpening >= own) return `ya hay ${mine.length + mineOpening} operaciones de ${name} (tu máximo ${own})`;
    const half = Math.ceil(own / 2);
    const mineSide = mine.filter((t) => t.side === side).length;
    if (db.settings.halfSide === true && mineSide >= half) return `ya hay ${mineSide} ${side} de ${name} (como mucho la mitad, ${half}, en un sentido)`;
  }
  // one trade per pair and account (Bitunix one-way): Smart Money on its own account may share a pair with the others
  if (live().some((t) => t.symbol === d.pair && (t.account || 'main') === account)) return `ya hay una operación activa en ${d.pair}`;
  const age = (Date.now() - Date.parse(d.openedAt)) / 1000;
  if (Number.isFinite(age) && age > LIMITS.maxAgeSec) return `la señal llegó tarde (${Math.round(age)} s)`;
  if (!(d.entry > 0)) return 'señal incompleta';
  if (s.mode === 'real' && (!db.secrets.apiKey || !db.secrets.apiSecret)) return 'faltan tus claves de Bitunix';
  if (s.mode === 'real' && !referralOk()) return 'tu cuenta de Bitunix no está verificada como referida de PunkChainer';
  const balance = await balanceNow(s, account);
  return d.manual ? null : dayLossWhy(s, account, balance);
}

/**
 * The plan of one trade from the signal and the user's settings: stop, final target and the
 * strategy's partial take-profits (each closes `share` % of the starting size).
 */
function plan(d, s, entry, pair) {
  const dir = d.side === 'LONG' ? 1 : -1;
  const round = (v) => +Number(v).toFixed(pair.priceDecimals);
  const sl = s.sl.auto && d.sl > 0 ? round(d.sl) : round(entry * (1 - dir * (s.sl.pct / 100)));
  const tps = [];
  let tp = null;
  if (s.tp.auto) {
    const list = Array.isArray(d.tps) && d.tps.length
      ? d.tps.map((x, i) => ({ n: Number(x.n) || i + 1, price: Number(x.price), share: Number(x.share) || 0 }))
      : d.tp > 0 ? [{ n: 1, price: Number(d.tp), share: 100 }] : [];
    let total = 0;
    for (const x of list.filter((v) => v.price > 0).sort((a, b) => a.n - b.n)) {
      total += x.share;
      if (total >= 99.5) {
        tp = round(x.price); // the last one closes everything: it is the final target
        break;
      }
      tps.push({ n: x.n, price: round(x.price), share: x.share });
    }
  } else {
    tp = round(entry * (1 + dir * (s.tp.pct / 100)));
  }
  return { sl, tp, tps };
}

// Signals (and pairs) being opened right now: checked and reserved synchronously, so two
// copies of the same signal arriving at the same time can never both get through.
const inflight = new Set();
const reserving = new Map(); // setupId -> strategy of the signals being opened (each holds one slot of its limit)

/** A new signal, normalised from any strategy's format. */
export async function onSignalOpen(raw) {
  const d = {
    ...raw,
    strategy: strategyOf(raw),
    pair: String(raw.pair || raw.symbol || '').toUpperCase(),
    side: raw.side === 'SHORT' ? 'SHORT' : raw.side === 'LONG' ? 'LONG' : null,
    entry: Number(raw.entry),
    sl: Number(raw.sl) || null,
    openedAt: raw.openedAt || raw.at || new Date().toISOString(),
  };
  d.setupId = String(raw.setupId || raw.tradeId || `${d.strategy}-${d.pair}-${d.openedAt}`);
  d.coin = raw.coin || d.pair.replace(/(USDT|USDC|USD)$/, '');
  if (!d.pair || !d.side) return log('skip', 'Señal sin par o sin lado: ignorada.');
  if (!d.manual && REMOVED.has(d.strategy)) return log('skip', `${d.pair} ${d.side}: esa estrategia ya no existe, no se abre.`, { setupId: d.setupId });
  if (!d.manual && noteStrategy(d.strategy)) log('info', `Estrategia nueva detectada: ${strategyName(d.strategy)}. ${follows(d.strategy) ? 'El piloto automático la sigue.' : 'La tienes desactivada en tus ajustes.'}`);
  const s = db.settings;
  if (!d.manual && !follows(d.strategy)) return freeSlot(d.strategy, d.setupId), log('skip', `${strategyName(d.strategy)} · ${d.pair} ${d.side}: no se abre, has desactivado esta estrategia en tus ajustes.`, { setupId: d.setupId });
  // 2.15.0: the client's own blacklist, any strategy (a trade the user opens by hand still goes through)
  if (!d.manual && (s.blacklist || []).includes(String(d.coin).toUpperCase()))
    return freeSlot(d.strategy, d.setupId), log('skip', `${strategyName(d.strategy)} · ${d.pair} ${d.side}: no se abre, ${String(d.coin).toUpperCase()} está en tu lista negra.`, { setupId: d.setupId });
  // NeptuneX's coin groups (2.7.0): a group switched off does not open its coins
  if (!d.manual && isNeptunexStrategy(d.strategy) && s.groups?.[groupOf(d.coin)]?.on === false)
    return log('skip', `${strategyName(d.strategy)} · ${d.pair} ${d.side}: no se abre, tienes apagado el grupo ${groupName(groupOf(d.coin))}.`, { setupId: d.setupId });
  const busy = inflight.has(d.setupId) ? 'ya recibida (no se repite)' : inflight.has(d.pair) ? `ya hay una operación activa en ${d.pair}` : null;
  if (busy) return freeSlot(d.strategy, d.setupId), log('skip', `${strategyName(d.strategy)} · ${d.pair} ${d.side}: no se abre, ${busy}.`, { setupId: d.setupId });
  // reserve the slot BEFORE any await: refuse() waits for the balance (Bitunix), and signals that arrived meanwhile
  // used to pass the limit check together, so a burst could open more trades than the limit
  inflight.add(d.setupId);
  inflight.add(d.pair);
  reserving.set(d.setupId, d.strategy);
  try {
    const why = await refuse(d, s);
    if (why) return freeSlot(d.strategy, d.setupId), log('skip', `${strategyName(d.strategy)} · ${d.pair} ${d.side}: no se abre, ${why}.`, { setupId: d.setupId });
    try {
      return await openTrade(d, s);
    } finally {
      // openTrade gave up (no price, size below the minimum, Bitunix refused…): the slot goes back too
      if (!db.trades.some((t) => t.setupId === d.setupId)) freeSlot(d.strategy, d.setupId);
    }
  } finally {
    inflight.delete(d.setupId);
    inflight.delete(d.pair);
    reserving.delete(d.setupId);
  }
}

/**
 * When an entry limit not filled is cancelled: the signal's own expiresAt (2.5.0; NeptuneX IA leaves its 1h limits
 * waiting for hours, and cancels them itself when they stop being valid), never more than maxEntryExpiryH; else 15 min.
 */
function expiryOf(d) {
  const now = Date.now();
  const raw = d.expiresAt;
  const at = typeof raw === 'number' ? raw : typeof raw === 'string' ? Date.parse(raw) : NaN;
  if (Number.isFinite(at) && at > now + 60_000) return Math.min(at, now + LIMITS.maxEntryExpiryH * 3_600_000);
  return now + LIMITS.entryExpiryMin * 60_000;
}

async function openTrade(d, s) {
  let pair, price;
  try {
    pair = await bitunix.pair(d.pair);
    price = (await bitunix.prices([d.pair]))[d.pair];
  } catch (e) {
    return log('skip', `${d.pair}: ${e.message}.`);
  }
  if (!price) return log('skip', `${d.pair}: no cotiza en Bitunix futuros.`);
  const long = d.side === 'LONG';
  const dir = long ? 1 : -1;
  // A tiny margin over the strategy's price so a fast market still fills, never more than slipPct.
  const entry = +(d.entry * (1 + dir * (LIMITS.slipPct / 100))).toFixed(pair.priceDecimals);
  const ex = d.manual ? s : withExits(s, d.strategy);
  const { sl, tp, tps } = plan(d, ex, d.entry, pair);
  if (long ? !(sl < entry) : !(sl > entry)) return log('skip', `${d.pair}: el stop no está del lado correcto.`);
  if (tp !== null && (long ? !(tp > entry) : !(tp < entry))) return log('skip', `${d.pair}: el objetivo no está del lado correcto.`);
  if (long ? price <= sl || (tp && price >= tp) : price >= sl || (tp && price <= tp)) return log('skip', `${d.pair}: el precio ya está fuera de la operación.`);

  // NeptuneX's coin groups (2.7.0): a group with its own fixed leverage uses it; else the general setting
  const g = !d.manual && isNeptunexStrategy(d.strategy) ? s.groups?.[groupOf(d.coin)] : null;
  const mineOwn = d.manual ? null : ownOf(d.strategy);
  const want = mineOwn ? mineOwn.lev : g?.fixed && Number(g.lev) > 0 ? Number(g.lev) : s.leverage.auto ? Number(d.leverage) || s.leverage.value : s.leverage.value;
  const lev = Math.max(1, Math.min(Math.round(want), pair.maxLeverage));
  const account = accountFor(d.strategy);
  const balance = await balanceNow(s, account);
  // Smart Money: its own % of the account it trades on; the others: the user's size (% or fixed USDT)
  const margin = isPremium(d.strategy) && !d.manual ? balance * (Number(s.smart?.pct ?? 10) / 100) : mineOwn ? ownMargin(balance, mineOwn) : marginOf(s, balance, d.manual ? '' : d.strategy);
  const qty = floor((margin * lev) / entry, pair.qtyDecimals);
  if (!(qty > 0) || qty < pair.minQty) return log('skip', `${d.pair}: el tamaño (${qty}) es menor que el mínimo de Bitunix (${pair.minQty}). Sube el tamaño por operación.`);

  // Bitunix is one-way: an order on a pair with a position opened outside this client would add to it or cut it
  if (s.mode === 'real' && NEEDS_OWN.has(d.strategy)) {
    const busy = await bitunix.positions(credsOf({ account }), d.pair).catch(() => null);
    if (!busy) return log('skip', `${d.pair}: no pude comprobar tus posiciones en Bitunix; no se abre.`);
    if (busy.some((x) => x.qty > 0)) return log('skip', `${d.pair}: ya tienes una posición en Bitunix en esa moneda; no se abre.`);
  }

  // The strategy's partial TPs, each its share of the starting size (never leaving less than the minimum).
  let left = qty;
  const parts = [];
  for (const x of tps) {
    const q = Math.min(floor(qty * (x.share / 100), pair.qtyDecimals), floor(left, pair.qtyDecimals));
    if (q < pair.minQty || left - q < pair.minQty) continue;
    left = +(left - q).toFixed(10);
    parts.push({ n: x.n, pct: x.share, price: x.price, qty: q, done: false, orderId: null });
  }

  const t = {
    id: crypto.randomUUID(),
    setupId: d.setupId,
    strategy: d.strategy,
    account,
    symbol: d.pair,
    coin: d.coin,
    side: d.side,
    mode: s.mode,
    leverage: lev,
    margin: +margin.toFixed(4),
    signalEntry: d.entry,
    entry,
    sl,
    tp,
    stop: sl,
    tps: parts,
    rules: {
      ...(!d.manual && ownsExit(d.strategy) ? { ownExit: true } : {}),
      sl: ex.sl.auto && !d.manual ? 'strategy' : `${ex.sl.pct}%`,
      tp: ex.tp.auto && !d.manual ? 'strategy' : `${ex.tp.pct}%`,
      // a manual trade has no strategy to send its break-even: 'strategy' becomes your % rule
      be: ex.be.mode === 'percent' || (d.manual && ex.be.mode === 'strategy') ? { mode: 'percent', pct: ex.be.pct } : { mode: ex.be.mode === 'off' ? 'off' : 'strategy' },
    },
    qty,
    qtyOpen: 0,
    realized: 0,
    r: 0,
    beDone: false,
    fills: [],
    status: 'pending',
    createdAt: Date.now(),
    expiresAt: expiryOf(d),
    openedAt: Date.now(),
    priceDecimals: pair.priceDecimals,
    qtyDecimals: pair.qtyDecimals,
    minQty: pair.minQty,
    last: price,
  };

  // Recorded BEFORE any order goes out: a retry or a restart finds it and never repeats it.
  db.trades.push(t);
  saveTrades();
  if (s.mode === 'real') {
    try {
      await bitunix.prepare(credsOf(t), d.pair, lev, 'ISOLATION');
      t.entryOrderId = await bitunix.openLimit(credsOf(t), { symbol: d.pair, side: d.side, qty, price: entry, sl: t.sl, tp: t.tp, clientId: cid(d.setupId, 'entry') });
    } catch (e) {
      t.status = 'cancelled';
      t.exitReason = `Bitunix no aceptó la orden: ${e.message}`;
      saveTrades();
      return log('error', `${d.pair}: Bitunix no aceptó la orden (${e.message}).`);
    }
  }
  saveTrades();
  const tpText = parts.map((x) => `TP${x.n} ${x.price} (${Math.round(x.pct)} %)`).join(' · ');
  log('open', `${s.mode === 'real' ? 'REAL' : 'Simulación'} · ${strategyName(d.strategy)}${account === 'smart' ? ' (cuenta Smart Money)' : ''} · ${d.side} ${d.pair} a ${entry} · stop ${t.sl}${tpText ? ` · ${tpText}` : ''}${t.tp ? ` · objetivo ${t.tp}` : ' · el resto lo cierra la estrategia'} · ${qty} (${lev}x).`, { tradeId: t.id });
}

/** The entry filled: from now on the TPs are live (real: reduce-only limit orders). */
async function filled(t, entryPrice, positionId) {
  t.status = 'open';
  t.openedAt = Date.now();
  t.qtyOpen = t.qty;
  if (entryPrice && entryPrice !== t.entry) t.entry = entryPrice; // a fill can be better than the limit
  t.positionId = positionId || t.positionId;
  if (t.mode === 'real') {
    for (const x of t.tps) {
      if (x.orderId) continue;
      try {
        x.orderId = await bitunix.tpLimit(credsOf(t), { symbol: t.symbol, side: t.side, qty: x.qty, price: x.price, positionId: t.positionId, clientId: cid(t.setupId, `tp${x.n}`) });
      } catch (e) {
        log('warn', `${t.symbol}: no pude poner el TP${x.n} (${e.message}); lo cerraré a mercado al tocarlo.`, { tradeId: t.id });
      }
    }
  }
  if (t.mode === 'real' && t.syncStops) {
    // 2.8.1: its stop / targets were changed while it waited: put the new ones on the position
    await bitunix.setStop(credsOf(t), { symbol: t.symbol, positionId: t.positionId, sl: t.stop, tp: t.tp }).catch((e) =>
      log('warn', `${t.symbol}: Bitunix no tomó el stop / objetivo cambiados (${e.message}); el cliente cerrará si el precio llega a ${t.stop}.`, { tradeId: t.id }),
    );
    t.syncStops = false;
  }
  saveTrades();
  log('fill', `${t.symbol} ${t.side}: entrada ejecutada a ${t.entry}.`, { tradeId: t.id });
  if (!ownLimit(t.strategy)) await capPending();
}

/** 2.7.4: with the open trades at the limit, the entries still waiting are cancelled at once, so a burst of fills
 * never takes the account past maxOpen (Smart Money is outside the limit, as before). */
async function capPending() {
  const act = live().filter((t) => !ownLimit(t.strategy));
  const nOpen = act.filter((t) => t.status === 'open').length;
  // 2.7.6: with maxSide, a side at its limit cancels the entries of that side still waiting
  const full = (side) => maxSide() && act.filter((t) => t.status === 'open' && t.side === side).length >= maxSide();
  const all = nOpen >= maxOpen();
  if (!all && !full('LONG') && !full('SHORT')) return;
  for (const t of act.filter((x) => x.status === 'pending' && (all || full(x.side)))) {
    try {
      // filled a moment ago on Bitunix: not cancelled, the next pass marks it open (its stop and target are on the exchange)
      if (t.mode === 'real' && (await bitunix.positions(credsOf(t), t.symbol)).some((x) => x.side === t.side && x.qty > 0)) continue;
      await cancelPending(t, all ? `ya hay ${nOpen} operaciones abiertas, el máximo` : `ya hay ${maxSide()} ${t.side} abiertas, el máximo por dirección`);
    } catch (e) {
      log('error', `${t.symbol}: no pude cancelar la entrada (${e.message}).`, { tradeId: t.id });
    }
  }
}

async function cancelPending(t, why) {
  if (t.mode === 'real') await bitunix.cancel(credsOf(t), t.symbol, [t.entryOrderId]);
  t.status = 'cancelled';
  t.closedAt = Date.now();
  t.exitReason = why;
  freeSlot(t.strategy, t.setupId);
  saveTrades();
  log('cancel', `${t.symbol} ${t.side}: entrada cancelada (${why}).`, { tradeId: t.id });
}

async function closeRest(t, price, why) {
  if (t.mode === 'real') {
    await bitunix.cancel(credsOf(t), t.symbol, t.tps.filter((x) => !x.done).map((x) => x.orderId));
    if (t.positionId) await bitunix.closeAll(credsOf(t), t.positionId);
  }
  book(t, price, t.qtyOpen, why);
  saveTrades();
  log('close', `${t.symbol} ${t.side} cerrada (${why}) · ${t.realized >= 0 ? '+' : ''}${fmt(t.realized)} USDT.`, { tradeId: t.id });
}

const priceOf = async (t) => (await bitunix.prices([t.symbol]))[t.symbol] ?? t.last;

/** The strategy closed its trade: the autopilot closes what is left (or cancels the entry). */
// 2.12.0: the profit alerts (PunkChainer, 2026-12-19: "cuando las posiciones vayan ganando 20 % … cada 10 % avise 1 sola vez")
const PROFIT_STRATEGIES = new Set(['neptunex', 'scalper']);
const PROFIT_FIRST = 20;
const PROFIT_EVERY = 10;

export async function onSignalClose(d) {
  // 2.12.0: the user closed it from a profit alert in Price Action: only the very trade it named, never by pair
  if (d.exact === true && d.setupId) {
    const own = db.trades.find((x) => x.status === 'open' && x.setupId === String(d.setupId));
    if (!own) return log('info', `${String(d.pair || d.symbol || '')}: pediste cerrarla desde Price Action, pero ya no está abierta.`);
    try {
      return await closeRest(own, await priceOf(own), 'cerrada por ti desde el aviso de ganancias');
    } catch (e) {
      return log('error', `${own.symbol}: no pude cerrar (${e.message}).`);
    }
  }
  // A cancelled signal (2.6.1) only ever touches the very trade it opened: matched by its setupId, never by pair and
  // side, so a cancel for an order this client already dropped can't close another live trade on the same coin.
  if (d.cancelled === true && d.setupId) {
    const own = db.trades.find((x) => ['open', 'pending'].includes(x.status) && x.setupId === String(d.setupId));
    if (!own) return log('info', `${String(d.pair || d.symbol || '')}: señal cancelada, pero no tengo esa operación abierta (nada que hacer).`);
    try {
      if (own.status === 'pending') return await cancelPending(own, 'la señal se canceló');
      return await closeRest(own, await priceOf(own), 'señal cancelada');
    } catch (e) {
      return log('error', `${own.symbol}: no pude cancelar (${e.message}).`);
    }
  }
  const t = findTrade(d);
  if (!t) return;
  try {
    if (t.status === 'pending') return await cancelPending(t, 'la estrategia cerró la operación');
    if (keepsOwnExit(t)) return log('info', `${t.symbol}: la estrategia cerró su trade; el tuyo sigue hasta tu objetivo (${t.tp}) o tu stop (${t.stop}).`, { tradeId: t.id });
    await closeRest(t, await priceOf(t), 'cierre de la estrategia');
  } catch (e) {
    log('error', `${t.symbol}: no pude cerrar (${e.message}).`);
  }
}

/** The strategy took a partial profit: take the same part now if its limit did not fill yet. */
export async function onSignalTp(d) {
  const t = findTrade(d, ['open']);
  if (!t || t.rules?.tp !== 'strategy') return;
  const n = Number(d.n);
  const x = t.tps.find((v) => v.n === n);
  try {
    if (x && !x.done) {
      const price = await priceOf(t);
      if (t.mode === 'real') {
        await bitunix.cancel(credsOf(t), t.symbol, [x.orderId]);
        await bitunix.closePart(credsOf(t), { symbol: t.symbol, side: t.side, qty: x.qty, positionId: t.positionId });
      }
      x.done = true;
      book(t, price, x.qty, `TP${n}`);
      saveTrades();
      log('tp', `${t.symbol}: TP${n} de la estrategia, cobrado el ${Math.round(x.pct)} % a ${price}.`, { tradeId: t.id });
      if (t.status === 'open' && t.tps[0]?.done && !t.tp1Done) await atTp1(t, price);
    } else if (!x && n >= Number(d.total || n) && t.qtyOpen > 0 && t.tp === null) {
      await closeRest(t, await priceOf(t), `TP${n} final de la estrategia`);
    }
  } catch (e) {
    log('error', `${t.symbol}: no pude cobrar el TP${n} (${e.message}).`);
  }
}

/**
 * TP1 reached (settings.tp1): the stop moves to break-even (2.6.2: no more doubling at TP1; the add-on code is off).
 * Before 2.6.2 it also added the starting size again at market and moved the stop to break-even on the
 * new average entry. If the price comes back, the added part leaves at zero and TP1's profit stays banked; the added
 * part rides to the final target (or the strategy's close). Once per trade; an add-on that fails still gets the BE.
 */
async function atTp1(t, price) {
  t.tp1Done = true;
  saveTrades();
  const rule = db.settings.tp1 || {};
  // the add-on is the user's own size for this trade (their % or fixed USDT, their leverage), only with its switch on
  // 2.6.2: doubling at TP1 is gone (the owner, 2026-12-13: "eliminamos la técnica de meterle el doble en TP1");
  // only the break-even stays. The add-on below never runs.
  if (false && rule.add === true) {
    const add = floor(t.qty, t.qtyDecimals);
    if (add >= (t.minQty || 0) && price > 0) {
      try {
        let avg = (t.entry * t.qtyOpen + price * add) / (t.qtyOpen + add);
        if (t.mode === 'real') {
          await bitunix.addMarket(credsOf(t), { symbol: t.symbol, side: t.side, qty: add, clientId: cid(t.setupId, 'tp1add') });
          const pos = (await bitunix.positions(credsOf(t), t.symbol).catch(() => [])).find((x) => x.side === t.side && x.qty > 0);
          if (pos?.entry) avg = pos.entry;
          if (pos?.positionId) t.positionId = pos.positionId;
          // the position's stop and target cover the added part too
          await bitunix.setStop(credsOf(t), { symbol: t.symbol, positionId: t.positionId, sl: t.stop, tp: t.tp }).catch(() => {});
        }
        // what is left now has one average entry: the TP1 already booked kept the old one
        t.entry = +avg.toFixed(t.priceDecimals + 2);
        t.qtyOpen = +(t.qtyOpen + add).toFixed(10);
        t.added = add;
        saveTrades();
        log('open', `${t.symbol}: TP1 tocado, entra el doble · +${add} a ${price} (entrada media ${+avg.toFixed(t.priceDecimals)}).`, { tradeId: t.id });
      } catch (e) {
        log('warn', `${t.symbol}: TP1 tocado pero no pude añadir el doble (${e.message}).`, { tradeId: t.id });
      }
    }
  }
  // the user's settings always rule: no BE here if their break-even is off ("sin break-even") or this switch is off
  if (rule.be !== false && t.rules?.be?.mode !== 'off' && t.status === 'open') {
    // the BE goes on the average entry, so it must move even if a BE was already set on the first entry
    t.beDone = false;
    if (!(await toBreakeven(t, 'TP1 tocado'))) log('info', `${t.symbol}: TP1 tocado; el stop (${t.stop}) ya protege más que el break-even.`, { tradeId: t.id });
  }
  changed();
}

/**
 * 2.14.0, on every real open trade:
 *  1. Liquidation: Bitunix asks more maintenance margin on small coins (BILL at 20x liquidated at 2.48 %, the Scalper's
 *     stop was at 3.68 %), and a worse fill or a higher leverage moves it closer too. A stop past (or near) the
 *     liquidation price never fires: it is pulled in to LIMITS.liqFrac of the way from the entry to the liquidation.
 *     Already beyond that level: closed at market, as the stop would have.
 *  2. Its stop on Bitunix: once a minute the client checks that Bitunix holds the stop it keeps (a break-even that did
 *     not reach the exchange, as OP and HYPE on 2026-12-19) and puts it there if not. A tighter one on Bitunix is kept.
 * Returns true when it closed the trade.
 */
async function guardStop(t, pos, p) {
  const long = t.side === 'LONG';
  const d = t.priceDecimals ?? 8;
  let force = false;
  if (pos.liq > 0 && t.entry > 0 && (long ? pos.liq < t.entry : pos.liq > t.entry)) {
    const k = 10 ** d;
    const raw = long ? t.entry - (t.entry - pos.liq) * LIMITS.liqFrac : t.entry + (pos.liq - t.entry) * LIMITS.liqFrac;
    const safe = long ? Math.ceil(raw * k - 1e-9) / k : Math.floor(raw * k + 1e-9) / k; // rounded towards the entry
    if (long ? t.stop < safe : t.stop > safe) {
      if (p && (long ? p <= safe : p >= safe)) {
        log('warn', `${t.symbol}: el precio (${p}) ya está casi en la liquidación de Bitunix (${pos.liq}); cierro antes de que la liquiden.`, { tradeId: t.id });
        await closeRest(t, p, 'stop (cerca de la liquidación)');
        return true;
      }
      log('warn', `${t.symbol}: el stop ${t.stop} quedaba más allá o muy cerca de la liquidación de Bitunix (${pos.liq}); lo acerco a ${safe}.`, { tradeId: t.id });
      t.stop = safe;
      t.liqGuard = pos.liq;
      force = true;
      saveTrades();
      changed();
    }
  }
  if (!force && Date.now() - (t.stopSyncAt ?? 0) < 60_000) return false;
  t.stopSyncAt = Date.now();
  try {
    const orders = await bitunix.tpslOrders(credsOf(t), t.symbol, t.positionId);
    const slo = orders.find((o) => o.slPrice != null);
    const tighter = slo && (long ? slo.slPrice >= t.stop : slo.slPrice <= t.stop);
    if (!tighter) {
      await bitunix.setStop(credsOf(t), { symbol: t.symbol, positionId: t.positionId, sl: t.stop, tp: t.tp });
      if (!force) log('info', `${t.symbol}: Bitunix tenía el stop en ${slo ? slo.slPrice : '(ninguno)'}; puesto en ${t.stop}.`, { tradeId: t.id });
    }
  } catch (e) {
    log('warn', `${t.symbol}: no pude comprobar el stop en Bitunix (${e.message}); el cliente cerrará si el precio llega a ${t.stop}.`, { tradeId: t.id });
  }
  return false;
}

/** Moves this trade's stop to ITS OWN entry (+ fees), if that protects more than its stop now. */
async function toBreakeven(t, why) {
  const long = t.side === 'LONG';
  const off = t.entry * (LIMITS.beOffsetPct / 100);
  const stop = +(long ? t.entry + off : t.entry - off).toFixed(t.priceDecimals);
  if (!(long ? stop > t.stop : stop < t.stop)) return false;
  const p = t.last;
  if (p && (long ? p <= stop : p >= stop)) {
    await closeRest(t, p, 'break-even'); // already past it: closing is what the stop would do
    return true;
  }
  t.stop = stop;
  t.beDone = true;
  if (t.mode === 'real') {
    await bitunix.setStop(credsOf(t), { symbol: t.symbol, positionId: t.positionId, sl: t.stop, tp: t.tp }).catch((e) =>
      log('warn', `${t.symbol}: Bitunix no movió el stop (${e.message}); el cliente cerrará si el precio vuelve a ${t.stop}.`),
    );
  }
  saveTrades();
  log('be', `${t.symbol}: stop a break-even (${t.stop}) · ${why}.`, { tradeId: t.id });
  changed();
  return true;
}

/**
 * The strategy moved its stop to break-even: follow it unless the trade's BE rule is 'off'. With the
 * % rule too, whichever comes first protects (BE only tightens the stop): a % rule alone missed the
 * strategy's early BEs (news guard, profit lock) and left the user on the original stop.
 */
export async function onSignalBe(d) {
  const t = findTrade(d, ['open']);
  if (!t) return log('info', `${d.pair || d.symbol || '?'}: la estrategia movió su stop a break-even (no tienes esa operación abierta).`);
  if (keepsOwnExit(t)) return log('info', `${t.symbol}: break-even de la estrategia; este trade usa el tuyo (al avanzar ${t.rules.be?.pct} %).`, { tradeId: t.id });
  const mode = t.rules?.be?.mode ?? 'strategy';
  if (mode === 'off') return log('info', `${t.symbol}: break-even de la estrategia; tu regla es sin break-even.`, { tradeId: t.id });
  if (!(await toBreakeven(t, 'la estrategia'))) log('info', `${t.symbol}: break-even de la estrategia; tu stop (${t.stop}) ya protege más.`, { tradeId: t.id });
}

/**
 * 2.8.1 (PunkChainer, 2026-12-17: "si mi bot quiere cerrar antes o modificar el sl o el tp también puede"): an
 * "update" signal moves the stop and / or the targets of a trade (open or still waiting). d.sl: the new stop;
 * d.tps: the new targets as prices, nearest first; the last one closes what is left, the others share the rest equally.
 * Found by setupId, else by pair (and side when it comes). Nothing else of the trade changes.
 */
export async function onSignalUpdate(d) {
  const t = findTrade(d, ['open', 'pending']);
  if (!t) return log('info', `${d.pair || d.symbol || '?'}: cambio de stop / objetivos, pero no tienes esa operación.`);
  if (keepsOwnExit(t)) return log('info', `${t.symbol}: la estrategia movió su stop; este trade sigue con tu objetivo y tu stop.`, { tradeId: t.id });
  const long = t.side === 'LONG';
  const round = (v) => +Number(v).toFixed(t.priceDecimals);
  const p = t.last || (await priceOf(t).catch(() => null));
  const ref = t.status === 'open' && p ? p : t.entry; // open: against the price now; waiting: against its entry
  const sl = Number(d.sl) > 0 ? round(d.sl) : null;
  const tpsIn = Array.isArray(d.tps) ? d.tps.map((x) => Number(typeof x === 'object' ? x?.price : x)).filter((x) => x > 0).map(round) : null;
  if (sl === null && !tpsIn?.length) return log('info', `${t.symbol}: cambio sin stop ni objetivos: nada que hacer.`, { tradeId: t.id });
  if (sl !== null && (long ? !(sl < ref) : !(sl > ref))) return log('warn', `${t.symbol}: el stop nuevo (${sl}) tiene que estar ${long ? 'por debajo' : 'por encima'} de ${ref}; no lo cambio.`, { tradeId: t.id });
  if (tpsIn?.length && tpsIn.some((x) => (long ? !(x > ref) : !(x < ref)))) return log('warn', `${t.symbol}: los objetivos nuevos tienen que estar ${long ? 'por encima' : 'por debajo'} de ${ref}; no los cambio.`, { tradeId: t.id });
  // 2.12.1 (PunkChainer, 2026-12-19: "volvemos a tener problemas con el be"): an open trade's stop never gets worse from a
  // signal. The Scalper's paper entry undercut the client's own break-even (real entry + fees): EIGEN 0.07928 -> 0.07917.
  let slNew = sl;
  if (sl !== null && t.status === 'open' && Number(t.stop) > 0 && (long ? sl < t.stop : sl > t.stop)) {
    log('info', `${t.symbol}: la estrategia pide el stop en ${sl}, pero el tuyo (${t.stop}) ya protege más; lo dejo.`, { tradeId: t.id });
    slNew = null;
    if (!tpsIn?.length) return;
  }
  const said = [];
  if (slNew !== null) {
    if (t.status === 'pending') t.sl = slNew;
    t.stop = slNew;
    said.push(`stop ${slNew}`);
  }
  if (tpsIn?.length) {
    const list = [...tpsIn].sort((a, b) => (long ? a - b : b - a));
    const finalTp = list.pop();
    const done = t.tps.filter((x) => x.done);
    const old = t.tps.filter((x) => !x.done);
    if (t.mode === 'real' && t.status === 'open') await bitunix.cancel(credsOf(t), t.symbol, old.map((x) => x.orderId));
    const base = t.status === 'open' ? t.qtyOpen : t.qty;
    const share = list.length ? 1 / (list.length + 1) : 0;
    let left = base;
    const parts = [];
    let n = done.length;
    for (const price of list) {
      const q = Math.min(floor(base * share, t.qtyDecimals), floor(left, t.qtyDecimals));
      if (q < t.minQty || left - q < t.minQty) continue;
      left = +(left - q).toFixed(10);
      parts.push({ n: ++n, pct: +(share * 100).toFixed(2), price, qty: q, done: false, orderId: null });
    }
    if (t.mode === 'real' && t.status === 'open') {
      for (const x of parts) {
        try {
          x.orderId = await bitunix.tpLimit(credsOf(t), { symbol: t.symbol, side: t.side, qty: x.qty, price: x.price, positionId: t.positionId, clientId: cid(t.setupId, `tp${x.n}u${Date.now() % 100000}`) });
        } catch (e) {
          log('warn', `${t.symbol}: no pude poner el TP${x.n} nuevo (${e.message}); lo cerraré a mercado al tocarlo.`, { tradeId: t.id });
        }
      }
    }
    t.tps = [...done, ...parts];
    t.tp = finalTp;
    said.push(`objetivos ${[...parts.map((x) => x.price), finalTp].join(' / ')}`);
  }
  if (t.mode === 'real') {
    if (t.status === 'open') {
      await bitunix.setStop(credsOf(t), { symbol: t.symbol, positionId: t.positionId, sl: t.stop, tp: t.tp }).catch((e) =>
        log('warn', `${t.symbol}: Bitunix no tomó el cambio (${e.message}); el cliente cerrará si el precio llega a ${t.stop}.`, { tradeId: t.id }),
      );
    } else {
      t.syncStops = true; // still waiting: its entry order carries the old ones; set on Bitunix once it fills
    }
  }
  saveTrades();
  log('info', `${t.symbol} ${t.side}: cambiado ${said.join(' y ')}.`, { tradeId: t.id });
  changed();
}

/**
 * A trade the user asks for in the chat ("abre SOL long"): what would be opened, with the real
 * numbers, before anything is sent. Manual trades use the user's own % stop and target and the
 * fixed leverage (there is no strategy to take them from).
 */
export async function planManual(symbol, side) {
  const s = db.settings;
  const sym = String(symbol || '').toUpperCase();
  if (!/^[A-Z0-9]{2,20}$/.test(sym)) throw new Error('Par no válido');
  if (side !== 'LONG' && side !== 'SHORT') throw new Error('Falta el lado: long o short');
  if (live().some((t) => t.symbol === sym)) throw new Error(`ya hay una operación activa en ${sym}`);
  const nOpen = live().filter((t) => t.status === 'open' && !ownLimit(t.strategy)).length;
  if (nOpen >= maxOpen()) throw new Error(`ya hay ${nOpen} operaciones abiertas (máximo ${maxOpen()})`);
  if (s.mode === 'real' && (!db.secrets.apiKey || !db.secrets.apiSecret)) throw new Error('faltan tus claves de Bitunix');
  if (s.mode === 'real' && !referralOk()) throw new Error('tu cuenta de Bitunix no está verificada como referida de PunkChainer');
  let pair, price;
  try {
    pair = await bitunix.pair(sym);
    price = (await bitunix.prices([sym]))[sym];
  } catch {
    throw new Error(`${sym} no cotiza en Bitunix futuros`);
  }
  if (!price) throw new Error(`${sym} no cotiza en Bitunix futuros`);
  const dir = side === 'LONG' ? 1 : -1;
  const round = (v) => +Number(v).toFixed(pair.priceDecimals);
  const entry = round(price * (1 + dir * (LIMITS.slipPct / 100)));
  const sl = round(price * (1 - dir * (s.sl.pct / 100)));
  const tp = round(price * (1 + dir * (s.tp.pct / 100)));
  const lev = Math.max(1, Math.min(Math.round(s.leverage.value), pair.maxLeverage));
  const balance = await balanceNow(s);
  const margin = marginOf(s, balance);
  const qty = floor((margin * lev) / entry, pair.qtyDecimals);
  if (!(qty > 0) || qty < pair.minQty) throw new Error(`el tamaño (${qty}) es menor que el mínimo de Bitunix (${pair.minQty}); sube el tamaño por operación`);
  return {
    symbol: sym, coin: sym.replace(/(USDT|USDC)$/, ''), side, price, entry, sl, tp, leverage: lev, margin: +margin.toFixed(2), qty,
    balance: +Number(balance).toFixed(2), pct: s.accountPct, slPct: s.sl.pct, tpPct: s.tp.pct, mode: s.mode,
    notional: +(qty * entry).toFixed(2), risk: +(Math.abs(entry - sl) * qty).toFixed(2), reward: +(Math.abs(tp - entry) * qty).toFixed(2),
    priceDecimals: pair.priceDecimals, minQty: pair.minQty, maxLeverage: pair.maxLeverage, expiryMin: LIMITS.entryExpiryMin, slipPct: LIMITS.slipPct,
    // the user's settings say "the strategy's": a manual trade has none, so it uses the % behind them
    auto: { leverage: s.leverage.auto, sl: s.sl.auto, tp: s.tp.auto }, be: s.be,
  };
}

/** Opens what planManual showed: goes through the same path as a strategy signal. */
export async function openManual(symbol, side) {
  const p = await planManual(symbol, side);
  const setupId = `manual-${crypto.randomUUID()}`;
  await onSignalOpen({ manual: true, strategy: 'manual', setupId, pair: p.symbol, coin: p.coin, side, entry: p.price, sl: p.sl, tp: p.tp, leverage: p.leverage, openedAt: new Date().toISOString() });
  const t = db.trades.find((x) => x.setupId === setupId);
  if (!t || t.status === 'cancelled') throw new Error(t?.exitReason || db.events[0]?.text || 'no se pudo abrir');
  return t;
}

export async function closeManually(id) {
  const t = db.trades.find((x) => x.id === id && (x.status === 'open' || x.status === 'pending'));
  if (!t) throw new Error('Esa operación no está activa');
  if (t.status === 'pending') return cancelPending(t, 'cancelada a mano');
  await closeRest(t, await priceOf(t), 'cierre manual');
}

/** One pass: fills, expiries, TPs, break-even by %, stop and target. */
export async function manage() {
  await capPending();
  await capDayLoss();
  const act = live();
  if (!act.length) return;
  const prices = await bitunix.prices([...new Set(act.map((t) => t.symbol))]);
  for (const t of act) {
    if (t.status !== 'open' && t.status !== 'pending') continue; // cancelled in this same pass (capPending)
    const p = prices[t.symbol];
    if (!p) continue;
    t.last = p;
    const long = t.side === 'LONG';
    const reached = (level) => level != null && (long ? p >= level : p <= level);
    const against = (level) => (long ? p <= level : p >= level);
    try {
      if (t.status === 'pending') {
        if (t.mode === 'paper') {
          if (against(t.sl)) await cancelPending(t, 'el precio tocó el stop antes de entrar');
          else if (long ? p <= t.entry : p >= t.entry) await filled(t, long ? Math.min(p, t.entry) : Math.max(p, t.entry));
          else if (Date.now() > t.expiresAt) await cancelPending(t, 'no se llenó a tiempo');
          continue;
        }
        // Real: the position appears once the limit order fills.
        if ((t.checkedAt ?? 0) > Date.now() - 4000) continue;
        t.checkedAt = Date.now();
        const pos = (await bitunix.positions(credsOf(t), t.symbol)).find((x) => x.side === t.side && x.qty > 0);
        if (pos) await filled(t, pos.entry || t.entry, pos.positionId);
        else if (Date.now() > t.expiresAt) await cancelPending(t, 'no se llenó a tiempo');
        continue;
      }

      // ---- open, 2.12.0: profit alert (NeptuneX and Scalper) at +20 % of the margin, then once per further 10 %
      if (PROFIT_STRATEGIES.has(t.strategy) && t.entry > 0) {
        const roi = ((p - t.entry) / t.entry) * (long ? 1 : -1) * (Number(t.leverage) || 1) * 100;
        const step = roi >= PROFIT_FIRST ? Math.floor(roi / PROFIT_EVERY) * PROFIT_EVERY : 0;
        if (step > (t.profitStep ?? 0)) {
          t.profitStep = step;
          saveTrades();
          log('info', `${t.symbol}: va ganando un ${roi.toFixed(1)} % (aviso de +${step} % a Price Action).`, { tradeId: t.id });
          reportProfit(t, roi, step).catch(() => {});
        }
      }

      // ---- open: break-even by % of the price, when that is the rule
      const be = t.rules?.be;
      if (be?.mode === 'percent' && !t.beDone && reached(t.entry * (1 + (long ? 1 : -1) * (be.pct / 100)))) {
        await toBreakeven(t, `el precio avanzó ${be.pct} %`);
        if (t.status !== 'open') continue;
      }

      if (t.mode === 'real') {
        if ((t.checkedAt ?? 0) > Date.now() - 4000) continue;
        t.checkedAt = Date.now();
        const pos = (await bitunix.positions(credsOf(t), t.symbol)).find((x) => x.positionId === t.positionId);
        if (!pos) {
          // It left the exchange without this client closing it: its stop or target, or closed by hand in Bitunix.
          // 2.9.1: book the real close price from Bitunix's history; it used to assume the stop (user, 2026-12-18: a
          // «close all» by hand in profit showed as ten full stop losses). The history can lag a few seconds: wait up to
          // 2 minutes for it, then fall back to the old guess.
          const hist = await bitunix.closedPosition(credsOf(t), t.symbol, t.positionId).catch(() => null);
          if (!hist) {
            t.goneAt ??= Date.now();
            if (Date.now() - t.goneAt < 120_000) continue;
          }
          await bitunix.cancel(credsOf(t), t.symbol, t.tps.filter((x) => !x.done).map((x) => x.orderId));
          let price;
          let why;
          if (hist) {
            // closePrice is the average of every close of the position (TPs included): the rest closed at
            // (closePrice × filled qty − what is already booked) / what was still open.
            const done = t.fills.reduce((a, f) => a + f.price * f.qty, 0);
            const rest = t.qtyOpen > 0 ? (hist.close * t.qty - done) / t.qtyOpen : hist.close;
            price = +(rest > 0 && Math.abs(rest / hist.close - 1) < 0.5 ? rest : hist.close).toFixed(t.priceDecimals ?? 8);
            const near = (lvl) => lvl != null && Math.abs(price / lvl - 1) <= 0.0015;
            why = near(t.tp) ? 'objetivo (Bitunix)' : near(t.stop) ? (t.beDone ? 'break-even (Bitunix)' : 'stop (Bitunix)') : 'cerrada fuera del bot (Bitunix)';
          } else {
            const atTp = t.tp != null && Math.abs(p - t.tp) < Math.abs(p - t.stop);
            price = atTp ? t.tp : t.stop;
            why = atTp ? 'objetivo (Bitunix)' : t.beDone ? 'break-even (Bitunix)' : 'stop (Bitunix)';
          }
          delete t.goneAt;
          book(t, price, t.qtyOpen, why);
          const how = why.startsWith('cerrada fuera') ? ' (no la cerró el bot: a mano o desde otra app)' : '';
          log('close', `${t.symbol} ${t.side} cerrada en Bitunix a ${price}${how} · ${t.realized >= 0 ? '+' : ''}${fmt(t.realized)} USDT${hist ? '' : ' aprox.'}`, { tradeId: t.id });
          continue;
        }
        if (await guardStop(t, pos, p)) continue;
        // TP limits that filled: the position shrank by their size.
        const openOrders = await bitunix.pendingOrderIds(credsOf(t), t.symbol).catch(() => null);
        for (const x of t.tps) {
          if (x.done) continue;
          let gone = x.orderId && openOrders && !openOrders.has(x.orderId);
          if (gone) {
            // 2.7.3: a TP order that left the book is not always a filled one. When the stop hits, Bitunix drops the
            // TP orders with the position, and a strategy close cancels them too; both were booked as a TP1 that never
            // happened (WIF, UNI, DOGE, BCH on 2026-12-16). Count it only if the position is still there and smaller.
            const now = (await bitunix.positions(credsOf(t), t.symbol).catch(() => null))?.find((y) => y.positionId === t.positionId);
            if (!now || t.status !== 'open') break; // closed meanwhile: the next pass books the close at its stop
            if (now.qty > t.qtyOpen - x.qty / 2) {
              // cancelled, not filled: the client takes this TP itself when the price gets there
              log('warn', `${t.symbol}: la orden del TP${x.n ?? ''} desapareció sin llenarse; lo cobraré yo al llegar a ${x.price}.`, { tradeId: t.id });
              x.orderId = null;
              gone = false;
            }
          }
          const noOrderHit = !x.orderId && reached(x.price);
          if (!gone && !noOrderHit) break;
          if (noOrderHit) await bitunix.closePart(credsOf(t), { symbol: t.symbol, side: t.side, qty: x.qty, positionId: t.positionId });
          x.done = true;
          book(t, x.price, x.qty, `TP${x.n ?? ''}`);
          log('tp', `${t.symbol}: TP${x.n ?? ''} a ${x.price}, cobrado el ${Math.round(x.pct)} %.`, { tradeId: t.id });
        }
        if (t.status === 'open' && t.tps[0]?.done && !t.tp1Done) await atTp1(t, p);
        // Client-side guard for a moved stop that Bitunix did not take.
        if (t.stop !== t.sl && against(t.stop)) await closeRest(t, p, t.beDone ? 'break-even' : 'stop movido');
        continue;
      }

      // Paper: the same rules on live prices.
      if (against(t.stop)) {
        await closeRest(t, t.stop, t.stop === t.sl ? 'stop' : 'break-even');
        continue;
      }
      for (const x of t.tps) {
        if (x.done) continue;
        if (!reached(x.price)) break;
        x.done = true;
        book(t, x.price, x.qty, `TP${x.n ?? ''}`);
        log('tp', `${t.symbol}: TP${x.n ?? ''} a ${x.price}, cobrado el ${Math.round(x.pct)} %.`, { tradeId: t.id });
      }
      if (t.status === 'open' && t.tps[0]?.done && !t.tp1Done) await atTp1(t, p);
      if (t.status === 'open' && reached(t.tp)) await closeRest(t, t.tp, 'objetivo');
    } catch (e) {
      log('error', `${t.symbol}: ${e.message}`);
    }
  }
  saveTrades();
  changed();
}

let busy = false;
/** No trade being opened nor managed right now: the auto-update restarts only then. */
export const idle = () => !busy && inflight.size === 0 && reserving.size === 0;
export function start() {
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await manage();
    } catch (e) {
      console.error('[manage]', e.message);
    } finally {
      busy = false;
    }
  }, 3000);
}
