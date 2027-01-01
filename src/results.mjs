// Neptune Client · results by test (2.22.0). «Empezar de cero» never deletes a trade: it saves the summary of what was
// counted until then and moves the date the results count from, for everything or for one strategy, in simulation and in
// real apart. The open trades and the daily loss limit (engine.dayLoss) do not depend on this.
import crypto from 'node:crypto';
import { db, saveRuns, saveSettings } from './store.mjs';
import { LIMITS, ownOf, strategyName, withExits } from './engine.mjs';

const KEEP = 200; // saved tests; the oldest go first
const keyOf = (t) => t.strategy || '3k';
const bornAt = (t) => Number(t.createdAt || t.openedAt) || 0;
const es = (n) => String(+Number(n).toFixed(2)).replace('.', ',');

/** Where the results of a mode count from: { at, by: { strategy: at }, conf }. */
const cutOf = (mode) => db.runs.cuts[mode === 'real' ? 'real' : 'paper'];
const sinceOf = (cut, k) => Math.max(cut.at, Object.hasOwn(cut.by, k) ? cut.by[k] : 0);

/** The closed trades that count now in a mode. By the date a trade was CREATED: one opened before the reset used the
 * settings of the test before, so it never mixes into the new one. */
export function counted(mode = db.settings.mode) {
  const cut = cutOf(mode);
  return db.trades.filter((t) => t.status === 'closed' && t.mode === mode && bornAt(t) >= sinceOf(cut, keyOf(t)));
}

function sum(list) {
  const wins = list.filter((t) => t.realized > 0).length;
  const pnl = list.reduce((a, t) => a + t.realized, 0);
  const margin = list.reduce((a, t) => a + (Number(t.margin) || 0), 0);
  // roi = the result over the margin used: the only figure that compares tests of a different size
  return { trades: list.length, wins, pnl: +pnl.toFixed(4), roi: margin > 0 ? +((pnl / margin) * 100).toFixed(2) : 0 };
}

const ownSize = (o) => (o.mode === 'usdt' ? `${es(o.usdt)} USDT` : `${es(o.pct)} %`);
/** The settings that change a result, in words, for a strategy (or the general ones). Never keys or tokens. */
function confOf(strategy) {
  const s = db.settings;
  const exits = (x) => [
    `Stop: ${x.sl.auto ? 'estrategia' : `${es(x.sl.pct)} %`}`,
    `Take profit: ${x.tp.auto ? 'estrategia' : `${es(x.tp.pct)} %`}`,
    `Break-even: ${x.be.mode === 'off' ? 'no' : x.be.mode === 'strategy' ? 'estrategia' : `al +${es(x.be.pct)} %`}`,
  ];
  const own = strategy ? ownOf(strategy) : null;
  const usdt = strategy === 'scalper' && s.size.scalperUsdt > 0 ? s.size.scalperUsdt : s.size.usdt;
  const pct = strategy === 'scalper' && s.scalperPct > 0 ? s.scalperPct : s.accountPct;
  const max = strategy === 'neptunex' && s.nxMax > 0 ? s.nxMax : strategy === 'scalper' ? s.scalperMax || 'el de Price Action' : s.maxOpen || LIMITS.maxOpen;
  const out = [
    `Tamaño: ${own ? ownSize(own) : s.size.mode === 'usdt' ? `${es(usdt)} USDT` : `${es(pct)} %`}`,
    `Apalancamiento: ${own ? `${own.lev}x` : s.leverage.auto ? 'estrategia' : `${s.leverage.value}x`}`,
    ...exits(strategy ? withExits(s, strategy) : s),
    `A la vez: ${own ? own.max : max}`,
  ];
  if (s.tp1.be || s.tp1.add) out.push(`En TP1: ${[s.tp1.be && 'stop a la entrada', s.tp1.add && 'añade tamaño'].filter(Boolean).join(' y ')}`);
  if (s.maxSide > 0) out.push(`Por dirección: ${s.maxSide}`);
  if (s.halfSide) out.push('Mitad por sentido: sí');
  if (!own && (!strategy || strategy === 'neptunex')) {
    const g = Object.entries(s.groups || {}).filter(([, x]) => x.on === false || x.fixed);
    if (g.length) out.push(`Grupos: ${g.map(([k, x]) => `${k} ${x.on === false ? 'apagado' : `${x.lev}x`}`).join(', ')}`);
  }
  if (!strategy) {
    if (s.size.mode === 'usdt' ? s.size.scalperUsdt > 0 : s.scalperPct > 0) out.push(`Tamaño del Scalper: ${s.size.mode === 'usdt' ? `${es(s.size.scalperUsdt)} USDT` : `${es(s.scalperPct)} %`}`);
    if (s.nxMax > 0) out.push(`Máximo NeptuneX: ${s.nxMax}`);
    if (s.scalperMax > 0) out.push(`Máximo Scalper: ${s.scalperMax}`);
    for (const [k, o] of Object.entries(s.own || {})) out.push(`${strategyName(k)}: ${ownSize(o)}, ${o.lev}x, ${o.max} a la vez`);
    for (const [k, e] of Object.entries(s.exits || {})) if (e.own === true) out.push(`Salidas de ${strategyName(k)}: ${exits(withExits(s, k)).join(', ')}`);
    const off = Object.entries(s.follow || {}).filter(([, v]) => v === false).map(([k]) => strategyName(k));
    if (off.length) out.push(`Apagadas: ${off.join(', ')}`);
  }
  if (s.blacklist?.length) out.push(`Lista negra: ${s.blacklist.slice(0, 12).join(', ')}${s.blacklist.length > 12 ? '…' : ''}`);
  return out;
}

/** The first date the results of these trades cover. store.mjs keeps the last 500 finished trades, so a very long test
 * loses its first ones: `partial` says so instead of showing a figure that looks complete. */
function coverage(list, since) {
  const done = db.trades.filter((t) => t.status !== 'open');
  const first = list.length ? Math.min(...list.map(bornAt)) : 0;
  const partial = done.length >= 500 && Math.min(...done.map(bornAt)) > since;
  return { from: partial || !since ? first : since, partial };
}

/**
 * «Empezar de cero»: saves the test that ends here and starts another. strategy null = everything. In simulation, a reset
 * of everything can also set the balance again. Returns the saved test, or null when there was nothing to save.
 */
export function resetResults({ mode, strategy = null, name = '', balance = null }) {
  const now = Date.now();
  const cut = cutOf(mode);
  const list = counted(mode).filter((t) => !strategy || keyOf(t) === strategy);
  const conf = confOf(strategy);
  let run = null;
  if (list.length) {
    const since = strategy ? sinceOf(cut, strategy) : cut.at;
    const before = strategy ? cut.confBy[strategy] ?? cut.conf : cut.conf;
    const by = {};
    if (!strategy) for (const k of new Set(list.map(keyOf))) by[k] = sum(list.filter((t) => keyOf(t) === k));
    run = {
      id: crypto.randomUUID(), name, mode, strategy, ...coverage(list, since), to: now, ...sum(list), by, conf,
      // the settings at the start were others: the result is not of one configuration only
      changed: Boolean(before && JSON.stringify(before) !== JSON.stringify(conf)),
    };
    db.runs.list = [run, ...db.runs.list].slice(0, KEEP);
  }
  if (strategy) {
    cut.by[strategy] = now;
    cut.confBy[strategy] = conf;
  } else {
    cut.at = now;
    cut.conf = conf;
    cut.by = {};
    // each strategy compares with its own words, not with the general ones
    cut.confBy = Object.fromEntries([...new Set([...Object.keys(db.strategies), ...db.trades.map(keyOf)])].map((k) => [k, confOf(k)]));
    if (mode === 'paper' && balance !== null) {
      // what the balance moved by hand today is undone when the daily loss limit is judged (engine.dayLossWhy)
      const day = today();
      const moved = balance - db.settings.paperBalance;
      db.runs.moved = { day, by: (db.runs.moved?.day === day ? db.runs.moved.by : 0) + moved };
      cut.balance = balance;
    }
  }
  saveRuns(); // first: if this fails, the balance is still the old one
  if (!strategy && mode === 'paper' && balance !== null) saveSettings({ ...db.settings, paperBalance: balance });
  return run;
}

const today = () => new Date().toISOString().slice(0, 10);
/** How much the resets of today changed the simulated balance. */
export const movedToday = () => (db.runs.moved?.day === today() ? db.runs.moved.by : 0);

/** For the dashboard: where the current results count from and the saved tests. */
export function runsPublic() {
  const cut = cutOf(db.settings.mode);
  return { since: cut.at, by: cut.by, balance: db.runs.cuts.paper.balance || 1000, partial: coverage([], cut.at).partial, list: db.runs.list };
}
