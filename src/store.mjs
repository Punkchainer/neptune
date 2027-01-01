// Small JSON storage in DATA_DIR (a Docker volume): settings, secrets, trades, events.
// Writes are atomic (temp file + rename), so a crash never leaves a half-written file.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DEFAULT_GROUPS } from './groups.mjs';

export const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const DEFAULT_SETTINGS = {
  // Master switch: when off, signals are logged but nothing is opened.
  enabled: true,
  // 'paper' = simulated with live Bitunix prices; 'real' = orders on your Bitunix account.
  mode: 'paper',
  paperBalance: 1000,
  // Autopilot: the strategies drive every trade. The user only chooses these.
  accountPct: 5, // margin per trade, % of the balance
  scalperPct: 0, // 2.11.0: the Scalper's own % of the balance per trade; 0 = accountPct
  // Smart Money (NeptuneX's 4h SMC strategy, BTC/ETH/BCH/SOL): premium, outside maxOpen, its own % of the account it
  // trades on; with its own Bitunix keys (secrets.smApiKey / smApiSecret) it goes to that account by itself
  smart: { enabled: true, pct: 10 },
  // Which strategies' signals this client follows (2.3.0): all on by default; one turned off is blocked here (its new
  // signals are logged and not opened; trades already open keep following their strategy until they close).
  // 2.4.0: Big Cap became NeptuneX, the main strategy (its signals come as 'neptunex'): no 'bigcap' switch any more.
  follow: { neptunex: true, '3k': true },
  followV: 3, // 2 = the Big Cap switch became the NeptuneX one; 3 = Punk removed (2.7.7): see migrate()
  // pct = accountPct of the balance; usdt = this fixed margin per trade. scalperUsdt (2.19.0): the Scalper's own; 0 = usdt
  size: { mode: 'pct', usdt: 20, scalperUsdt: 0 },
  maxOpen: 12, // trades open or pending at once (1–20), one per pair
  maxSide: 0, // 2.7.6: trades open at once on the same side; 0 = no limit
  // 2.20.0: the user's own daily loss limit, % of the account and / or USDT (whichever comes first); 0 = off, the default
  dayLoss: { pct: 0, usdt: 0 },
  halfSide: false, // 2.12.0: at most half of NeptuneX's and the Scalper's trades in one direction; off by default since 2.13.0
  halfSideV: 2, // 2 = the default became off (2.13.0, PunkChainer 2026-12-19: "que abra full para todo el mundo"): see migrate()
  nxMax: 0, // 2.10.0: NeptuneX trades at once set here (1–10, overrides Price Action's); 0 = the one chosen in Price Action
  scalperMax: 0, // 2.18.0: the same for the Scalper (1–10); 0 = the one chosen when connecting it in Price Action
  maxOpenV: 4, // 4 = the default became 12 (10 before, then 8, then 5): see migrate()
  leverage: { auto: true, value: 10 }, // auto = the strategy's leverage
  sl: { auto: true, pct: 2 }, // auto = the strategy's stop; else % of the price from the entry
  tp: { auto: true, pct: 4 }, // auto = the strategy's take-profits and exits; else one target at % of the price
  be: { mode: 'percent', pct: 1 }, // percent (stop to entry once the price moved pct %) | strategy | off
  // 2.16.0: a strategy's own sl / tp / be, by strategy key: { own, sl, tp, be }. No entry, or own false = the three above.
  exits: {},
  // 2.21.0: a strategy's own size, leverage and number of trades: { [key]: { pct, lev, max, mode, usdt } } (2.24.0:
  // mode 'usdt' = that fixed margin instead of the %; missing or 'pct' = the %). Oscillator needs its entry here:
  // without one its signals are not opened (never with the general size).
  own: {},
  // 2.17.0: the user's answer to each training report (src/improvements.mjs): { [id]: { state, at, prev } }
  improvements: {},
  // At TP1 (2.6.0, PunkChainer 2026-12-13): stop to break-even on the trade's average entry, and add the starting size
  // again at market (the winner doubles; the added part rides to the final target or the strategy's close).
  tp1: { be: true, add: false },
  // Coin groups for NeptuneX's signals (2.7.0, src/groups.mjs): on / off and a fixed leverage per group.
  groups: DEFAULT_GROUPS,
  // 2.15.0: coins this client never opens (any strategy; your own manual trades still can). Each client its own list.
  blacklist: [],
  beV: 2, // 2 = the default became percent (strategy before): see migrate()
  // Assistant (any OpenAI-compatible API: OpenAI, OpenRouter, Ollama, vLLM, SGLang…). The key lives in secrets.
  llm: { baseUrl: '', model: '' },
  // Telegram alerts (the bot token lives in secrets): which events send a message.
  telegram: { chatId: '', open: true, close: true, be: true, tp: false },
};


function file(name) {
  return path.join(DATA_DIR, `${name}.json`);
}

export function load(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8'));
  } catch {
    return structuredClone(fallback);
  }
}

export function save(name, value, mode = 0o600) {
  const tmp = `${file(name)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode });
  fs.renameSync(tmp, file(name));
}

// Settings from before 2.0 (the customisable kit) to the autopilot ones.
function migrate(old) {
  if (!old || typeof old !== 'object') return {};
  const out = { ...old };
  // the default went from 5 to 8 (2026-12-08): a 5 saved before then was the old default, not a choice
  if (![2, 3, 4].includes(old.maxOpenV)) { if (old.maxOpen === undefined || Number(old.maxOpen) === 5) out.maxOpen = 8; out.maxOpenV = 2; }
  // and from 8 to 10 (PunkChainer, 2026-12-12): an 8 saved before then was the default, not a choice
  if (out.maxOpenV === 2) { if (out.maxOpen === undefined || Number(out.maxOpen) === 8) out.maxOpen = 10; out.maxOpenV = 3; }
  // and from 10 to 12 (PunkChainer, 2026-12-12): a 10 saved before then was the default, not a choice
  if (out.maxOpenV !== 4) { if (out.maxOpen === undefined || Number(out.maxOpen) === 10) out.maxOpen = 12; out.maxOpenV = 4; }
  if (typeof old.leverage === 'number') out.leverage = { auto: true, value: old.leverage };
  if (old.breakeven && !old.be) out.be = { mode: old.breakeven.enabled === false ? 'off' : 'strategy', pct: 1 };
  // the default went from strategy to percent (2026-12-09): a strategy saved before then was the old default
  if (old.beV !== 2) { if (!out.be || out.be.mode === 'strategy') out.be = { mode: 'percent', pct: Number(out.be?.pct) || 1 }; out.beV = 2; }
  // Big Cap is NeptuneX now (2.4.0): what the user chose for Big Cap is what they get for NeptuneX, so whoever had
  // Trail off and Big Cap on keeps receiving it
  if (old.followV !== 2) {
    const f = { ...(out.follow || {}) };
    if ('bigcap' in f) f.neptunex = f.bigcap !== false;
    delete f.bigcap;
    out.follow = f;
    out.followV = 2;
  }
  // 3 (2.7.7) deleted the Punk switch; Punk is back since 2.8.0, so 2.8.2 keeps whatever the user set for it
  if (old.followV !== 3) out.followV = 3;
  // 2.13.0: «Mitad por sentido» became off by default; a true saved before then was the old default, not a choice
  if (old.halfSideV !== 2) { out.halfSide = false; out.halfSideV = 2; }
  const keep = new Set(Object.keys(DEFAULT_SETTINGS));
  return Object.fromEntries(Object.entries(out).filter(([k]) => keep.has(k)));
}

const merge = (base, over) => {
  const out = { ...base };
  for (const [k, v] of Object.entries(over || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' ? merge(base[k], v) : v;
  }
  return out;
};

export const db = {
  settings: merge(DEFAULT_SETTINGS, migrate(load('settings', {}))),
  strategies: load('strategies', {}), // every strategy seen in a signal: name, first / last seen, signals
  secrets: load('secrets', {}),
  trades: load('trades', []),
  events: load('events', []),
  seen: load('seen', []),
  runs: loadRuns(),
};

/** 2.22.0: where the results count from in each mode, and the summaries of the saved tests (src/results.mjs). */
function loadRuns() {
  const r = load('runs', {});
  const cut = (c) => ({ at: Number(c?.at) || 0, by: c?.by || {}, conf: c?.conf || null, confBy: c?.confBy || {}, balance: Number(c?.balance) || 0 });
  return { cuts: { paper: cut(r?.cuts?.paper), real: cut(r?.cuts?.real) }, moved: r?.moved || null, list: Array.isArray(r?.list) ? r.list : [] };
}
export function saveRuns() {
  save('runs', db.runs);
}

// The trades opened from a Grub post, which came as Punk, are Grub's (their follow-ups name 'grub', see
// engine.strategyOf). Punk itself is back in 2.8.0 (PunkChainer, 2026-12-17) and stays in the strategies list.
{
  let moved = 0;
  for (const t of db.trades) if (t.strategy === 'punk' && String(t.setupId || '').startsWith('pa-grub-')) { t.strategy = 'grub'; moved++; }
  if (moved) save('trades', db.trades);
}

// The session key signs the dashboard cookie; made once, kept in secrets.
if (!db.secrets.sessionKey) {
  db.secrets.sessionKey = crypto.randomBytes(32).toString('hex');
  save('secrets', db.secrets);
}
// The webhook signing key is made here too: the connection code carries it to the Plataforma,
// so the user never copies a key by hand.
export const newHookSecret = () => `whsec_${crypto.randomBytes(24).toString('base64url')}`;
if (!db.secrets.paSecret) {
  db.secrets.paSecret = newHookSecret();
  save('secrets', db.secrets);
}

export function saveSettings(next) {
  db.settings = merge(DEFAULT_SETTINGS, migrate(next));
  save('settings', db.settings);
  return db.settings;
}

export function saveStrategies() {
  save('strategies', db.strategies);
}

export function saveSecrets(patch) {
  db.secrets = { ...db.secrets, ...patch };
  save('secrets', db.secrets);
}

export function saveTrades() {
  // Keep every open trade and the last 500 closed ones.
  const open = db.trades.filter((t) => t.status === 'open');
  const closed = db.trades.filter((t) => t.status !== 'open').slice(-500);
  db.trades = [...closed, ...open].sort((a, b) => a.openedAt - b.openedAt);
  save('trades', db.trades);
}

export function addEvent(e) {
  db.events.unshift(e);
  db.events = db.events.slice(0, 300);
  save('events', db.events);
}

/** True the first time an event id is seen (webhook retries are ignored). */
export function firstTime(id) {
  if (db.seen.includes(id)) return false;
  db.seen.push(id);
  db.seen = db.seen.slice(-1000);
  save('seen', db.seen);
  return true;
}
