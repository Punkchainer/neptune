// Bitunix futures API (https://fapi.bitunix.com). Signed requests:
//   digest = sha256(nonce + timestamp + apiKey + sortedQueryParams + compactBody)
//   sign   = sha256(digest + apiSecret)
import crypto from 'node:crypto';

const BASE = 'https://fapi.bitunix.com';
const sha256 = (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');

function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])]));
}
const compact = (body) => (body === undefined ? '' : JSON.stringify(canonical(body)));

async function request({ method, path, query, body, creds, base = BASE }) {
  const url = new URL(base + path);
  for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  const headers = { 'content-type': 'application/json', language: 'en-US' };
  if (creds) {
    if (!creds.apiKey || !creds.apiSecret) throw new Error('Faltan la API key y el secret de Bitunix');
    const nonce = crypto.randomBytes(16).toString('hex');
    const timestamp = String(Date.now());
    const params = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + v).join('');
    headers['api-key'] = creds.apiKey;
    headers.nonce = nonce;
    headers.timestamp = timestamp;
    headers.sign = sha256(sha256(nonce + timestamp + creds.apiKey + params + compact(body)) + creds.apiSecret);
  }
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method,
      headers,
      body: method === 'POST' ? compact(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    let env;
    try {
      env = JSON.parse(text);
    } catch {
      throw new Error(`Bitunix respondió algo inesperado (${res.status})`);
    }
    if (Number(env.code) === 0) return env.data;
    const msg = env.msg || `código ${env.code}`;
    if (attempt < 3 && /too\s+frequent|rate\s+limit/i.test(msg)) {
      await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
      continue;
    }
    throw new Error(`Bitunix: ${msg}`);
  }
}

const pairCache = new Map();

const closeCache = new Map();

export const bitunix = {
  /**
   * The UID of the Bitunix account behind the API keys (the master account's for a
   * sub-account key). Only the spot API has it: GET /api/spot/v1/user/info → data.uid.
   */
  async uid(creds) {
    const d = await request({ method: 'GET', path: '/api/spot/v1/user/info', creds, base: 'https://openapi.bitunix.com' });
    const uid = d?.uid ?? d?.userId;
    if (uid === undefined || uid === null || uid === '') throw new Error('Bitunix no devolvió el UID de la cuenta');
    return String(uid);
  },
  /** The last 48 hourly closes of a symbol, oldest first (public, cached 5 min). */
  async closes(symbol) {
    const hit = closeCache.get(symbol);
    if (hit && Date.now() - hit.at < 300_000) return hit.c;
    const data = await request({ method: 'GET', path: '/api/v1/futures/market/kline', query: { symbol, interval: '1h', limit: 48 } });
    const c = (data || []).map((k) => [Number(k.time), Number(k.close)]).filter(([t, v]) => t && v > 0).sort((x, y) => x[0] - y[0]).map(([, v]) => v);
    closeCache.set(symbol, { at: Date.now(), c });
    return c;
  },

  /** { symbol: markPrice } for these symbols (public). */
  async prices(symbols) {
    if (!symbols.length) return {};
    let data;
    try {
      data = await request({ method: 'GET', path: '/api/v1/futures/market/tickers', query: { symbols: symbols.join(',') } });
    } catch (e) {
      // One delisted symbol must not stop the others: ask one by one.
      if (symbols.length === 1) throw e;
      const parts = await Promise.all(symbols.map((sym) => this.prices([sym]).catch(() => ({}))));
      return Object.assign({}, ...parts);
    }
    const out = {};
    for (const t of data || []) {
      const p = Number(t.markPrice ?? t.lastPrice ?? t.last);
      if (Number.isFinite(p) && p > 0) out[t.symbol] = p;
    }
    return out;
  },

  /** Contract rules: minimum size and decimals (public, cached 1 h). */
  async pair(symbol) {
    const hit = pairCache.get(symbol);
    if (hit && Date.now() - hit.at < 3_600_000) return hit.p;
    const data = await request({ method: 'GET', path: '/api/v1/futures/market/trading_pairs', query: { symbols: symbol } });
    const raw = (data || []).find((x) => x.symbol === symbol);
    if (!raw) throw new Error(`${symbol} no está en Bitunix futuros`);
    const p = {
      minQty: Number(raw.minTradeVolume) || 0,
      qtyDecimals: Number(raw.basePrecision ?? 3),
      priceDecimals: Number(raw.quotePrecision ?? 4),
      maxLeverage: Number(raw.maxLeverage) || 125,
    };
    pairCache.set(symbol, { p, at: Date.now() });
    return p;
  },

  async available(creds) {
    const d = await request({ method: 'GET', path: '/api/v1/futures/account', query: { marginCoin: 'USDT' }, creds });
    const a = Array.isArray(d) ? d[0] : d;
    return Number(a?.available ?? a?.availableBalance ?? 0);
  },

  async prepare(creds, symbol, leverage, marginMode) {
    // Best effort: Bitunix refuses a change while a position is open on the symbol.
    await request({ method: 'POST', path: '/api/v1/futures/account/change_margin_mode', body: { symbol, marginMode, marginCoin: 'USDT' }, creds }).catch(() => {});
    await request({ method: 'POST', path: '/api/v1/futures/account/change_leverage', body: { symbol, leverage, marginCoin: 'USDT' }, creds }).catch(() => {});
  },

  /**
   * LIMIT entry at the setup's price, with its stop and final target attached on the
   * exchange. `clientId` is derived from the setup, so the same setup can never be sent twice.
   */
  async openLimit(creds, { symbol, side, qty, price, sl, tp, clientId }) {
    const d = await request({
      method: 'POST',
      path: '/api/v1/futures/trade/place_order',
      creds,
      body: {
        symbol,
        side: side === 'LONG' ? 'BUY' : 'SELL',
        tradeSide: 'OPEN',
        orderType: 'LIMIT',
        price: String(price),
        effect: 'GTC',
        qty: String(qty),
        clientId,
        slPrice: String(sl),
        slStopType: 'MARK_PRICE',
        slOrderType: 'MARKET',
        // No final target when the strategy exits on its own (trailing): only the stop.
        ...(tp != null ? { tpPrice: String(tp), tpStopType: 'MARK_PRICE', tpOrderType: 'MARKET' } : {}),
      },
    });
    return String(d?.orderId ?? '');
  },

  /** A take-profit as a reduce-only LIMIT order on an open position. */
  async tpLimit(creds, { symbol, side, qty, price, positionId, clientId }) {
    const d = await request({
      method: 'POST',
      path: '/api/v1/futures/trade/place_order',
      creds,
      body: {
        symbol,
        side: side === 'LONG' ? 'SELL' : 'BUY',
        tradeSide: 'CLOSE',
        orderType: 'LIMIT',
        price: String(price),
        effect: 'GTC',
        qty: String(qty),
        positionId,
        reduceOnly: true,
        clientId,
      },
    });
    return String(d?.orderId ?? '');
  },

  /** Cancels orders by id (ignores the ones already filled or gone). */
  cancel(creds, symbol, orderIds) {
    const list = orderIds.filter(Boolean).map((orderId) => ({ orderId }));
    if (!list.length) return Promise.resolve();
    return request({ method: 'POST', path: '/api/v1/futures/trade/cancel_orders', body: { symbol, orderList: list }, creds }).catch(() => {});
  },

  /** Ids of this symbol's orders still waiting on the book. */
  async pendingOrderIds(creds, symbol) {
    const d = await request({ method: 'GET', path: '/api/v1/futures/trade/get_pending_orders', query: { symbol }, creds });
    const list = Array.isArray(d) ? d : d?.orderList || [];
    return new Set(list.map((o) => String(o.orderId)));
  },

  /** Adds to an open position at market (same side): the TP1 add-on. */
  addMarket(creds, { symbol, side, qty, clientId }) {
    return request({
      method: 'POST',
      path: '/api/v1/futures/trade/place_order',
      creds,
      body: { symbol, side: side === 'LONG' ? 'BUY' : 'SELL', tradeSide: 'OPEN', orderType: 'MARKET', qty: String(qty), clientId },
    });
  },

  /** Closes part of a position at market. */
  closePart(creds, { symbol, side, qty, positionId }) {
    return request({
      method: 'POST',
      path: '/api/v1/futures/trade/place_order',
      creds,
      body: { symbol, side: side === 'LONG' ? 'SELL' : 'BUY', tradeSide: 'CLOSE', orderType: 'MARKET', qty: String(qty), positionId },
    });
  },

  closeAll(creds, positionId) {
    return request({ method: 'POST', path: '/api/v1/futures/trade/flash_close_position', body: { positionId }, creds });
  },

  /**
   * Moves the position's stop (break-even) and keeps its target.
   * 2.14.0: the stop and target set with the entry order live on Bitunix as their own TP/SL orders, and the position
   * TP/SL call answered "Success" without touching them (OP, HYPE on 2026-12-19: the client's break-even never reached
   * Bitunix). Those orders are modified now; the position call is only the fallback when there are none.
   */
  async setStop(creds, { symbol, positionId, sl, tp }) {
    const orders = await this.tpslOrders(creds, symbol, positionId).catch(() => []);
    const slo = orders.find((o) => o.slPrice != null);
    const tpo = orders.find((o) => o.tpPrice != null);
    if (!slo) {
      return request({
        method: 'POST',
        path: '/api/v1/futures/tpsl/position/modify_order',
        creds,
        body: { symbol, positionId, slPrice: String(sl), slStopType: 'MARK_PRICE', ...(tp != null ? { tpPrice: String(tp), tpStopType: 'MARK_PRICE' } : {}) },
      });
    }
    await request({
      method: 'POST',
      path: '/api/v1/futures/tpsl/modify_order',
      creds,
      body: { orderId: slo.id, slPrice: String(sl), slStopType: 'MARK_PRICE', slOrderType: 'MARKET', ...(slo.slQty ? { slQty: String(slo.slQty) } : {}) },
    });
    if (tp != null && tpo && Number(tpo.tpPrice) !== Number(tp)) {
      await request({
        method: 'POST',
        path: '/api/v1/futures/tpsl/modify_order',
        creds,
        body: { orderId: tpo.id, tpPrice: String(tp), tpStopType: 'MARK_PRICE', tpOrderType: 'MARKET', ...(tpo.tpQty ? { tpQty: String(tpo.tpQty) } : {}) },
      }).catch(() => {});
    }
  },

  /** 2.14.0: the TP/SL orders Bitunix holds for this position ({ id, slPrice, tpPrice, slQty, tpQty }). */
  async tpslOrders(creds, symbol, positionId) {
    const d = await request({ method: 'GET', path: '/api/v1/futures/tpsl/get_pending_orders', query: { symbol }, creds });
    const list = Array.isArray(d) ? d : d?.orderList || [];
    return list
      .filter((o) => !positionId || String(o.positionId) === String(positionId))
      .map((o) => ({ id: String(o.id), slPrice: o.slPrice != null ? Number(o.slPrice) : null, tpPrice: o.tpPrice != null ? Number(o.tpPrice) : null, slQty: o.slQty, tpQty: o.tpQty }));
  },

  /**
   * 2.9.1: a closed position as Bitunix recorded it (its history), to book the real close price when the position
   * left the exchange without this client closing it (its stop or target, or closed by hand). null if not there yet.
   */
  async closedPosition(creds, symbol, positionId) {
    const d = await request({
      method: 'GET',
      path: '/api/v1/futures/position/get_history_positions',
      query: { symbol, positionId, limit: 10 },
      creds,
    });
    const p = (Array.isArray(d) ? d : d?.positionList || []).find((x) => String(x.positionId) === String(positionId));
    if (!p) return null;
    const close = Number(p.closePrice);
    return close > 0 ? { close, pnl: Number(p.realizedPNL ?? 0), fee: Number(p.fee ?? 0), at: Number(p.mtime) || Date.now() } : null;
  },

  async positions(creds, symbol) {
    const d = await request({ method: 'GET', path: '/api/v1/futures/position/get_pending_positions', query: { symbol }, creds });
    return (Array.isArray(d) ? d : d?.positionList || []).map((p) => ({
      positionId: String(p.positionId),
      symbol: p.symbol,
      side: /^(LONG|BUY)$/i.test(p.side) ? 'LONG' : 'SHORT',
      qty: Number(p.qty ?? p.positionAmt ?? 0),
      entry: Number(p.avgOpenPrice ?? p.entryPrice ?? 0),
      liq: Number(p.liqPrice ?? 0), // 2.14.0: Bitunix's liquidation price (0 = unknown)
    }));
  },
};
