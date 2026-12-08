// Neptune Client · Telegram alerts: a message to the user's chat when a trade opens (its entry
// fills), closes, moves its stop to break-even or takes a partial profit. The bot token lives in
// secrets; the chat id and which events to send, in the settings.
import { db } from './store.mjs';
import { onEvent, strategyName } from './engine.mjs';

const ready = () => Boolean(db.secrets.telegramToken && db.settings.telegram?.chatId);

export function telegramPublic() {
  const t = db.settings.telegram || {};
  return { chatId: t.chatId || '', hasToken: Boolean(db.secrets.telegramToken), open: t.open !== false, close: t.close !== false, be: t.be !== false, tp: Boolean(t.tp), ready: ready() };
}

const esc = (v) => String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

/** Sends one message; throws with Telegram's own reason. */
export async function sendTelegram(text, { token = db.secrets.telegramToken, chatId = db.settings.telegram?.chatId } = {}) {
  if (!token || !chatId) throw new Error('Falta el token del bot o el chat ID');
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
    signal: AbortSignal.timeout(10_000),
  }).catch((e) => { throw new Error(`No se pudo llegar a Telegram: ${e.message}`); });
  const d = await r.json().catch(() => ({}));
  if (!d.ok) throw new Error(`Telegram: ${d.description || r.status}`);
}

const KIND = { fill: 'open', close: 'close', be: 'be', tp: 'tp' };

function message(e, t) {
  const mode = t?.mode === 'real' ? '' : ' · simulación';
  const head = t ? `<b>${esc(t.coin || t.symbol)} ${t.side === 'LONG' ? 'Long' : 'Short'}</b> · ${esc(strategyName(t.strategy))}${mode}` : '';
  const sign = (n) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(2)} USDT`;
  switch (e.level) {
    case 'fill':
      return `🟢 <b>Operación abierta</b>\n${head}\nEntrada ${t.entry} · ${t.qty} (${t.leverage}x)\nStop ${t.stop}${t.tps?.length ? ` · ${t.tps.map((x) => `TP${x.n ?? ''} ${x.price}`).join(' · ')}` : ''}${t.tp ? ` · objetivo ${t.tp}` : ''}`;
    case 'close':
      return `${t && t.realized >= 0 ? '✅' : '🔴'} <b>Operación cerrada</b>\n${head}\n${t ? `Resultado <b>${sign(t.realized)}</b>${t.exitReason ? ` · ${esc(t.exitReason)}` : ''}` : esc(e.text)}`;
    case 'be':
      return `🛡 <b>Stop a break-even</b>\n${head}\nStop en ${t ? t.stop : ''} · la operación ya no puede perder`;
    case 'tp':
      return `🎯 <b>Take profit</b>\n${head}\n${esc(e.text)}`;
    default:
      return esc(e.text);
  }
}

export function startNotify() {
  onEvent((e) => {
    const kind = KIND[e.level];
    const cfg = db.settings.telegram || {};
    if (!kind || !ready() || cfg[kind] === false || (kind === 'tp' && !cfg.tp)) return;
    const t = e.tradeId ? db.trades.find((x) => x.id === e.tradeId) : null;
    sendTelegram(message(e, t)).catch((err) => console.error('telegram:', err.message));
  });
}
