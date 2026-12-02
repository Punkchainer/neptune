// Small JSON storage in DATA_DIR (a Docker volume): settings, secrets, trades, events.
// Writes are atomic (temp file + rename), so a crash never leaves a half-written file.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const DEFAULT_SETTINGS = {
  // Master switch: when off, setups are logged but nothing is opened.
  enabled: true,
  // 'paper' = simulated with live Bitunix prices; 'real' = orders on your Bitunix account.
  mode: 'paper',
  paperBalance: 1000,
  // Filters
  grades: ['CONF+', 'CONF', 'ENTRADA'],
  sides: ['LONG', 'SHORT'],
  coins: [], // only these (empty = all)
  excludeCoins: [],
  // Size
  sizing: 'margin', // 'margin' (fixed USDT margin) | 'risk' (% of balance lost if the stop is hit)
  marginUsdt: 10,
  riskPct: 1,
  leverage: 10,
  marginMode: 'ISOLATION',
  // Entry: LIMIT order at the setup's price; cancelled if not filled within these minutes.
  entryExpiryMin: 30,
  // Management
  // Partial take-profits, in R from the real entry (up to 5). What is left closes at the
  // setup's own target (or at the stop).
  takeProfits: [
    { r: 1, pct: 50 },
    { r: 2, pct: 25 },
  ],
  // Stop to break-even (+ offset for fees) once this TP is hit (1 = after the first).
  breakeven: { enabled: true, afterTp: 1, offsetPct: 0.05 },
  // After each later TP, the stop climbs to the previous TP's price.
  trailToPrevTp: false,
  closeWithStrategy: true,
  // Safety
  maxOpen: 3,
  maxAgeSec: 180,
  maxDailyLossR: 3,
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

const merge = (base, over) => {
  const out = { ...base };
  for (const [k, v] of Object.entries(over || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' ? merge(base[k], v) : v;
  }
  return out;
};

export const db = {
  settings: merge(DEFAULT_SETTINGS, load('settings', {})),
  secrets: load('secrets', {}),
  trades: load('trades', []),
  events: load('events', []),
  seen: load('seen', []),
};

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
  db.settings = merge(DEFAULT_SETTINGS, next);
  save('settings', db.settings);
  return db.settings;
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
