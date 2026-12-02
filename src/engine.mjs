// The strategy engine. Each Estrategia 3K setup that arrives by webhook becomes, at most,
// ONE trade (keyed by its setupId, never repeated):
//   pending  → a LIMIT entry at the setup's price, with its stop and final target attached;
//              cancelled if it does not fill in time or if the strategy closes the setup.
//   open     → partial take-profits as reduce-only LIMIT orders (up to 5, each its % of the
//              size); stop to break-even or to the previous TP; the rest closes at the
//              setup's target or its stop.
//   closed / cancelled.
// 'paper' simulates every fill on live Bitunix mark prices; 'real' places the orders on the
// user's Bitunix account (stop and target live on the exchange even if the bot stops).
import crypto from 'node:crypto';
import { bitunix } from './bitunix.mjs';
import { addEvent, db, saveTrades } from './store.mjs';

const listeners = new Set();
export const onChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const changed = () => listeners.forEach((fn) => fn());

const creds = () => ({ apiKey: db.secrets.apiKey, apiSecret: db.secrets.apiSecret });
const floor = (n, d) => Math.floor(n * 10 ** d + 1e-9) / 10 ** d;
const fmt = (n, d = 2) => Number(n).toFixed(d);
const dayStart = () => new Date(new Date().toISOString().slice(0, 10)).getTime();
// A short, stable id per setup: Bitunix refuses a second order with the same clientId.
const cid = (setupId, tag) => `nep${crypto.createHash('sha1').update(`${setupId}:${tag}`).digest('hex').slice(0, 20)}`;

export function log(level, text, extra = {}) {
  addEvent({ id: crypto.randomUUID(), at: Date.now(), kind: 'log', level, text, ...extra });
  changed();
}

const pnl = (t, exit, qty) => (t.side === 'LONG' ? exit - t.entry : t.entry - exit) * qty;
const riskOf = (t) => Math.abs(t.entry - t.sl) * t.qty;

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
    if (t.mode === 'paper') db.settings.paperBalance = +(db.settings.paperBalance + t.realized).toFixed(4);
  }
}

export function stats() {
  const closed = db.trades.filter((t) => t.status === 'closed');
  const wins = closed.filter((t) => t.realized > 0).length;
  const today = closed.filter((t) => t.closedAt >= dayStart());
  let eq = 0;
  return {
    trades: closed.length,
    open: db.trades.filter((t) => t.status === 'open').length,
    pending: db.trades.filter((t) => t.status === 'pending').length,
    winRate: closed.length ? wins / closed.length : 0,
    pnl: closed.reduce((s, t) => s + t.realized, 0),
    r: closed.reduce((s, t) => s + t.r, 0),
    todayR: today.reduce((s, t) => s + t.r, 0),
    curve: [...closed].sort((a, b) => a.closedAt - b.closedAt).slice(-200).map((t) => [t.closedAt, +(eq += t.realized).toFixed(4)]),
  };
}

const live = () => db.trades.filter((t) => t.status === 'open' || t.status === 'pending');

/** Why a new setup is not taken, or null. */
function refuse(d, s) {
  if (db.trades.some((t) => t.setupId === d.setupId)) return 'ya recibido (no se repite)';
  if (!s.enabled) return 'el bot está en pausa';
  if (!s.grades.includes(d.grade)) return `grado ${d.grade} desactivado`;
  if (!s.sides.includes(d.side)) return `${d.side} desactivado`;
  if (s.coins.length && !s.coins.includes(d.coin)) return `${d.coin} no está en tu lista`;
  if (s.excludeCoins.includes(d.coin)) return `${d.coin} está excluida`;
  const act = live();
  if (act.length + inflight.size / 2 >= s.maxOpen) return `ya hay ${act.length} operaciones activas (máximo ${s.maxOpen})`;
  if (act.some((t) => t.symbol === d.pair)) return `ya hay una operación activa en ${d.pair}`;
  if (stats().todayR <= -Math.abs(s.maxDailyLossR)) return `límite de pérdida diaria (${s.maxDailyLossR}R) alcanzado`;
  const age = (Date.now() - Date.parse(d.openedAt)) / 1000;
  if (Number.isFinite(age) && age > s.maxAgeSec) return `el setup llegó tarde (${Math.round(age)} s)`;
  if (!(d.entry > 0 && d.sl > 0 && d.tp > 0)) return 'setup incompleto';
  if (d.side === 'LONG' ? !(d.sl < d.entry && d.entry < d.tp) : !(d.tp < d.entry && d.entry < d.sl)) return 'niveles del setup incoherentes';
  if (s.mode === 'real' && (!db.secrets.apiKey || !db.secrets.apiSecret)) return 'faltan tus claves de Bitunix';
  return null;
}

/** Take-profit plan for a trade: prices from the entry, quantities from the size. */
function planTps(s, entry, sl, tp, side, qty, pair) {
  const long = side === 'LONG';
  const risk1 = Math.abs(entry - sl);
  let left = qty;
  const out = [];
  for (const x of (s.takeProfits || []).filter((v) => v.r > 0 && v.pct > 0).sort((a, b) => a.r - b.r).slice(0, 5)) {
    const price = +(long ? entry + risk1 * x.r : entry - risk1 * x.r).toFixed(pair.priceDecimals);
    if (long ? price >= tp : price <= tp) continue; // beyond the target: the target handles it
    const q = Math.min(floor(qty * (x.pct / 100), pair.qtyDecimals), floor(left, pair.qtyDecimals));
    // Never leave less than the minimum for the rest of the position.
    if (q < pair.minQty || left - q < pair.minQty) continue;
    left = +(left - q).toFixed(10);
    out.push({ r: x.r, pct: x.pct, price, qty: q, done: false, orderId: null });
  }
  return out;
}

// Setups (and pairs) being opened right now: checked and reserved synchronously, so two
// copies of the same setup arriving at the same time can never both get through.
const inflight = new Set();

export async function onSetupOpen(d) {
  const s = db.settings;
  const why = inflight.has(d.setupId) ? 'ya recibido (no se repite)' : inflight.has(d.pair) ? `ya hay una operación activa en ${d.pair}` : refuse(d, s);
  if (why) return log('skip', `${d.pair} ${d.side}: no se abre, ${why}.`, { setupId: d.setupId });
  inflight.add(d.setupId);
  inflight.add(d.pair);
  try {
    return await openSetup(d, s);
  } finally {
    inflight.delete(d.setupId);
    inflight.delete(d.pair);
  }
}

async function openSetup(d, s) {

  let pair, price;
  try {
    pair = await bitunix.pair(d.pair);
    price = (await bitunix.prices([d.pair]))[d.pair];
  } catch (e) {
    return log('skip', `${d.pair}: ${e.message}.`);
  }
  if (!price) return log('skip', `${d.pair}: no cotiza en Bitunix futuros.`);
  const long = d.side === 'LONG';
  if (long ? price <= d.sl || price >= d.tp : price >= d.sl || price <= d.tp) return log('skip', `${d.pair}: el precio ya está fuera del setup.`);

  const entry = +Number(d.entry).toFixed(pair.priceDecimals);
  const lev = Math.max(1, Math.min(Number(s.leverage) || 1, pair.maxLeverage));
  let qty;
  if (s.sizing === 'risk') {
    const balance = s.mode === 'real' ? await bitunix.available(creds()).catch(() => 0) : s.paperBalance;
    qty = (balance * (s.riskPct / 100)) / Math.abs(entry - d.sl);
  } else {
    qty = (s.marginUsdt * lev) / entry;
  }
  qty = floor(qty, pair.qtyDecimals);
  if (!(qty > 0) || qty < pair.minQty) return log('skip', `${d.pair}: el tamaño (${qty}) es menor que el mínimo de Bitunix (${pair.minQty}). Sube el margen.`);

  const t = {
    id: crypto.randomUUID(),
    setupId: d.setupId,
    symbol: d.pair,
    coin: d.coin,
    side: d.side,
    grade: d.grade,
    mode: s.mode,
    leverage: lev,
    entry,
    sl: +Number(d.sl).toFixed(pair.priceDecimals),
    tp: +Number(d.tp).toFixed(pair.priceDecimals),
    stop: +Number(d.sl).toFixed(pair.priceDecimals),
    tps: planTps(s, entry, d.sl, d.tp, d.side, qty, pair),
    qty,
    qtyOpen: 0,
    realized: 0,
    r: 0,
    beDone: false,
    fills: [],
    status: 'pending',
    createdAt: Date.now(),
    expiresAt: Date.now() + s.entryExpiryMin * 60_000,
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
      await bitunix.prepare(creds(), d.pair, lev, s.marginMode);
      t.entryOrderId = await bitunix.openLimit(creds(), { symbol: d.pair, side: d.side, qty, price: entry, sl: t.sl, tp: t.tp, clientId: cid(d.setupId, 'entry') });
    } catch (e) {
      t.status = 'cancelled';
      t.exitReason = `Bitunix no aceptó la orden: ${e.message}`;
      saveTrades();
      return log('error', `${d.pair}: Bitunix no aceptó la orden limit (${e.message}).`);
    }
  }
  saveTrades();
  const tpText = t.tps.map((x, i) => `TP${i + 1} ${x.price} (${x.pct} %)`).join(' · ');
  log('open', `${s.mode === 'real' ? 'REAL' : 'Simulación'} · limit ${d.side} ${d.pair} a ${entry} · stop ${t.sl}${tpText ? ` · ${tpText}` : ''} · objetivo ${t.tp} · ${qty} (${lev}x).`, { tradeId: t.id });
}

/** The entry filled: from now on the TPs are live (real: reduce-only limit orders). */
async function filled(t, entryPrice, positionId) {
  t.status = 'open';
  t.openedAt = Date.now();
  t.qtyOpen = t.qty;
  if (entryPrice && entryPrice !== t.entry) {
    // Real fills can be better than the limit: TPs keep their planned prices.
    t.entry = entryPrice;
  }
  t.positionId = positionId || t.positionId;
  if (t.mode === 'real') {
    for (const [i, x] of t.tps.entries()) {
      if (x.orderId) continue;
      try {
        x.orderId = await bitunix.tpLimit(creds(), { symbol: t.symbol, side: t.side, qty: x.qty, price: x.price, positionId: t.positionId, clientId: cid(t.setupId, `tp${i + 1}`) });
      } catch (e) {
        log('warn', `${t.symbol}: no pude poner el TP${i + 1} (${e.message}); lo cerraré a mercado al tocarlo.`, { tradeId: t.id });
      }
    }
  }
  saveTrades();
  log('fill', `${t.symbol} ${t.side}: entrada ejecutada a ${t.entry}.`, { tradeId: t.id });
}

async function cancelPending(t, why) {
  if (t.mode === 'real') await bitunix.cancel(creds(), t.symbol, [t.entryOrderId]);
  t.status = 'cancelled';
  t.closedAt = Date.now();
  t.exitReason = why;
  saveTrades();
  log('cancel', `${t.symbol} ${t.side}: orden limit cancelada (${why}).`, { tradeId: t.id });
}

async function closeRest(t, price, why) {
  if (t.mode === 'real') {
    await bitunix.cancel(creds(), t.symbol, t.tps.filter((x) => !x.done).map((x) => x.orderId));
    if (t.positionId) await bitunix.closeAll(creds(), t.positionId);
  }
  book(t, price, t.qtyOpen, why);
  saveTrades();
  log('close', `${t.symbol} ${t.side} cerrada (${why}) · ${t.realized >= 0 ? '+' : ''}${fmt(t.realized)} USDT · ${t.r >= 0 ? '+' : ''}${fmt(t.r)}R.`, { tradeId: t.id });
}

export async function onSetupClose(d) {
  const t = db.trades.find((x) => (x.status === 'open' || x.status === 'pending') && x.setupId === d.setupId);
  if (!t) return;
  try {
    if (t.status === 'pending') return await cancelPending(t, 'la estrategia cerró el setup');
    if (!db.settings.closeWithStrategy) return log('info', `${t.symbol}: la estrategia cerró el setup; tu operación sigue con sus órdenes.`);
    const price = (await bitunix.prices([t.symbol]))[t.symbol] ?? t.last;
    await closeRest(t, price, 'cierre de la estrategia');
  } catch (e) {
    log('error', `${t.symbol}: no pude cerrar (${e.message}).`);
  }
}

export async function closeManually(id) {
  const t = db.trades.find((x) => x.id === id && (x.status === 'open' || x.status === 'pending'));
  if (!t) throw new Error('Esa operación no está activa');
  if (t.status === 'pending') return cancelPending(t, 'cancelada a mano');
  const price = (await bitunix.prices([t.symbol]))[t.symbol] ?? t.last;
  await closeRest(t, price, 'cierre manual');
}

/** Moves the stop after the n-th TP (0-based): break-even or the previous TP. */
async function protect(t, n) {
  const s = db.settings;
  const long = t.side === 'LONG';
  let stop = null;
  let why = '';
  if (s.trailToPrevTp && n >= 1) {
    stop = t.tps[n - 1].price;
    why = `TP${n}`;
  } else if (s.breakeven.enabled && n + 1 >= (s.breakeven.afterTp || 1) && !t.beDone) {
    const off = t.entry * (s.breakeven.offsetPct / 100);
    stop = +(long ? t.entry + off : t.entry - off).toFixed(t.priceDecimals);
    why = 'break-even';
    t.beDone = true;
  }
  if (stop === null || !(long ? stop > t.stop : stop < t.stop)) return;
  t.stop = stop;
  if (t.mode === 'real') {
    await bitunix.setStop(creds(), { symbol: t.symbol, positionId: t.positionId, sl: t.stop, tp: t.tp }).catch((e) =>
      log('warn', `${t.symbol}: Bitunix no movió el stop (${e.message}); el bot cerrará si el precio vuelve a ${t.stop}.`),
    );
  }
  log('be', `${t.symbol}: stop movido a ${why} (${t.stop}).`, { tradeId: t.id });
}

/** One pass: fills, expiries, TPs, stop and target. */
export async function manage() {
  const act = live();
  if (!act.length) return;
  const prices = await bitunix.prices([...new Set(act.map((t) => t.symbol))]);
  for (const t of act) {
    const p = prices[t.symbol];
    if (!p) continue;
    t.last = p;
    const long = t.side === 'LONG';
    const reached = (level) => (long ? p >= level : p <= level);
    const against = (level) => (long ? p <= level : p >= level);
    try {
      if (t.status === 'pending') {
        if (t.mode === 'paper') {
          if (against(t.sl)) await cancelPending(t, 'el precio tocó el stop antes de entrar');
          else if (long ? p <= t.entry : p >= t.entry) await filled(t, t.entry);
          else if (Date.now() > t.expiresAt) await cancelPending(t, 'no se llenó a tiempo');
          continue;
        }
        // Real: the position appears once the limit order fills.
        if ((t.checkedAt ?? 0) > Date.now() - 4000) continue;
        t.checkedAt = Date.now();
        const pos = (await bitunix.positions(creds(), t.symbol)).find((x) => x.side === t.side && x.qty > 0);
        if (pos) await filled(t, pos.entry || t.entry, pos.positionId);
        else if (Date.now() > t.expiresAt) await cancelPending(t, 'no se llenó a tiempo');
        continue;
      }

      // ---- open
      if (t.mode === 'real') {
        if ((t.checkedAt ?? 0) > Date.now() - 4000) continue;
        t.checkedAt = Date.now();
        const pos = (await bitunix.positions(creds(), t.symbol)).find((x) => x.positionId === t.positionId);
        if (!pos) {
          // The exchange closed it (its stop or target).
          const exit = Math.abs(p - t.tp) < Math.abs(p - t.stop) ? t.tp : t.stop;
          await bitunix.cancel(creds(), t.symbol, t.tps.filter((x) => !x.done).map((x) => x.orderId));
          book(t, exit, t.qtyOpen, exit === t.tp ? 'objetivo (Bitunix)' : 'stop (Bitunix)');
          log('close', `${t.symbol} ${t.side} cerrada en Bitunix · ${fmt(t.r)}R aprox.`, { tradeId: t.id });
          continue;
        }
        // TP limits that filled: the position shrank by their size.
        const openOrders = await bitunix.pendingOrderIds(creds(), t.symbol).catch(() => null);
        for (const [i, x] of t.tps.entries()) {
          if (x.done) continue;
          const gone = x.orderId && openOrders && !openOrders.has(x.orderId);
          const noOrderHit = !x.orderId && reached(x.price);
          if (!gone && !noOrderHit) break;
          if (noOrderHit) await bitunix.closePart(creds(), { symbol: t.symbol, side: t.side, qty: x.qty, positionId: t.positionId });
          x.done = true;
          book(t, x.price, x.qty, `TP${i + 1}`);
          log('tp', `${t.symbol}: TP${i + 1} a ${x.price}, cobrado el ${x.pct} % (${t.realized >= 0 ? '+' : ''}${fmt(t.realized)} USDT).`, { tradeId: t.id });
          await protect(t, i);
        }
        // Bot-side guard for a moved stop that Bitunix did not take.
        if (t.stop !== t.sl && against(t.stop)) await closeRest(t, p, t.beDone ? 'break-even' : 'stop movido');
        continue;
      }

      // Paper: the same rules on mark prices.
      if (against(t.stop)) {
        await closeRest(t, t.stop, t.stop === t.sl ? 'stop' : t.beDone && t.stop !== t.tps.find((x) => x.done)?.price ? 'break-even' : 'stop movido');
        continue;
      }
      for (const [i, x] of t.tps.entries()) {
        if (x.done) continue;
        if (!reached(x.price)) break;
        x.done = true;
        book(t, x.price, x.qty, `TP${i + 1}`);
        log('tp', `${t.symbol}: TP${i + 1} a ${x.price}, cobrado el ${x.pct} % (${t.realized >= 0 ? '+' : ''}${fmt(t.realized)} USDT).`, { tradeId: t.id });
        await protect(t, i);
      }
      if (t.status === 'open' && reached(t.tp)) await closeRest(t, t.tp, 'objetivo');
    } catch (e) {
      log('error', `${t.symbol}: ${e.message}`);
    }
  }
  saveTrades();
  changed();
}

let busy = false;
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
