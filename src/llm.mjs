// Neptune Client · the assistant. Any OpenAI-compatible chat API (OpenAI, OpenRouter, Ollama,
// vLLM, SGLang, LM Studio…): base URL + model in the settings, the key in secrets. It answers
// about THIS client only: its settings, its trades and its log go in the system prompt. It is
// read-only: it never opens, closes or changes anything.
import { db } from './store.mjs';
import { LIMITS, maxOpen, stats, strategyName } from './engine.mjs';

const configured = () => Boolean(db.settings.llm?.baseUrl && db.settings.llm?.model);

function context() {
  const s = db.settings;
  const st = stats();
  const act = db.trades.filter((t) => t.status === 'open' || t.status === 'pending');
  const closed = db.trades.filter((t) => t.status === 'closed').slice(-15);
  const trade = (t) => ({
    estrategia: strategyName(t.strategy || '3k'), par: t.symbol, lado: t.side, estado: t.status, entrada: t.entry, stop: t.stop,
    objetivo: t.tp, tps: t.tps?.map((x) => `TP${x.n} ${x.price} ${Math.round(x.pct)}%${x.done ? ' hecho' : ''}`), apalancamiento: t.leverage,
    tamano: t.qty, abierto: t.qtyOpen, resultado_usdt: +Number(t.realized).toFixed(4), break_even: t.beDone, salida: t.exitReason,
  });
  return {
    modo: s.mode === 'real' ? 'real (Bitunix)' : 'simulación',
    seguir_senales_price_action: s.enabled ? 'activo' : 'en pausa',
    ajustes: {
      cuenta_por_operacion: s.size?.mode === 'usdt' ? `${s.size.usdt} USDT fijos` : `${s.accountPct} %`,
      cuenta_por_operacion_scalper: s.size?.mode === 'usdt' ? `${s.size.scalperUsdt || s.size.usdt} USDT fijos` : `${s.scalperPct || s.accountPct} %`,
      // 2.24.0: the strategies with their own size (Oscillator); they do not use the general one
      tamano_propio_por_estrategia: Object.fromEntries(Object.entries(s.own || {}).map(([k, o]) => [strategyName(k), { margen_por_operacion: o.mode === 'usdt' ? `${o.usdt} USDT fijos` : `${o.pct} %`, apalancamiento: `${o.lev}x`, a_la_vez: o.max }])),
      operaciones_a_la_vez: maxOpen(),
      maximo_por_direccion: db.settings.maxSide || 'sin límite',
      perdida_maxima_del_dia: [s.dayLoss?.pct > 0 && `${s.dayLoss.pct} % de la cuenta`, s.dayLoss?.usdt > 0 && `${s.dayLoss.usdt} USDT`].filter(Boolean).join(' o ') || 'desactivada',
      apalancamiento: s.leverage.auto ? 'el de la estrategia' : `${s.leverage.value}x`,
      stop: s.sl.auto ? 'el de la estrategia' : `${s.sl.pct} % del precio`,
      take_profit: s.tp.auto ? 'los de la estrategia' : `${s.tp.pct} % del precio`,
      break_even: s.be.mode === 'strategy' ? 'el de la estrategia' : s.be.mode === 'off' ? 'desactivado' : `al avanzar ${s.be.pct} %`,
      // 2.16.0: the strategies with their own exits; the rest use the three above
      salidas_propias_por_estrategia: Object.fromEntries(Object.entries(s.exits || {}).filter(([, e]) => e.own === true).map(([k, e]) => [strategyName(k), {
        stop: e.sl.auto ? 'el de la estrategia' : `${e.sl.pct} % del precio`,
        take_profit: e.tp.auto ? 'los de la estrategia' : `${e.tp.pct} % del precio`,
        break_even: e.be.mode === 'strategy' ? 'el de la estrategia' : e.be.mode === 'off' ? 'desactivado' : `al avanzar ${e.be.pct} %`,
      }])),
    },
    limites_fijos: { ...LIMITS, maxOpen: undefined, maxOpenCap: undefined, una_por_par: true },
    estrategias: Object.entries(db.strategies).map(([k, v]) => ({ clave: k, nombre: v.name, señales: v.signals })),
    // of the current mode, since the last «Empezar de cero»
    estadisticas: { desde: st.since ? new Date(st.since).toISOString() : 'el principio', cerradas: st.trades, acierto: `${Math.round(st.winRate * 100)} %`, resultado_usdt: +st.pnl.toFixed(2), hoy_usdt: +st.todayPnl.toFixed(2) },
    activas: act.map(trade),
    ultimas_cerradas: closed.map(trade),
    registro: db.events.slice(0, 25).map((e) => `${new Date(e.at).toISOString().slice(11, 19)} ${e.text || e.event}`),
  };
}

const SYSTEM = `Eres el asistente de Neptune Client, un cliente que ejecuta en Bitunix, desde el servidor del usuario, las señales que envía Price Action (NeptuneX, Estrategia 3K y otras). Neptune Client no opera por su cuenta: solo abre lo que manda Price Action o lo que el usuario abre a mano.
Responde en el idioma del usuario, breve y claro. Usa solo los datos del contexto; si algo no está ahí, dilo.
Tú no abres ni cierras nada por tu cuenta. Si el usuario quiere operar, dile que lo escriba así en este chat: "abre SOL long", "short ETH", "compra BTC" o "cierra BTC"; el chat le enseña la operación con los números reales y solo se envía cuando la confirma. También puede usar el botón "Operación manual" de Unified Trading. Para cambiar ajustes: Ajustes › Señales (el Oscillator se enciende ahí y viene apagado; % de la cuenta, apalancamiento, stop, take profit y break-even). Los avisos de Telegram se configuran en Ajustes › Avisos (la guía está en Ayuda › Avisos por Telegram).
No des consejos de inversión ni prometas resultados.`;

export function llmPublic() {
  return { baseUrl: db.settings.llm?.baseUrl || '', model: db.settings.llm?.model || '', hasKey: Boolean(db.secrets.llmKey), ready: configured() };
}

async function call(messages, maxTokens = 700) {
  if (!configured()) throw new Error('Configura primero la URL y el modelo del asistente.');
  const url = `${db.settings.llm.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 90_000);
  try {
    const r = await fetch(url, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', ...(db.secrets.llmKey ? { authorization: `Bearer ${db.secrets.llmKey}` } : {}) },
      body: JSON.stringify({ model: db.settings.llm.model, messages, max_tokens: maxTokens, temperature: 0.3 }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error?.message || `El modelo respondió ${r.status}`);
    return String(d.choices?.[0]?.message?.content ?? '').trim();
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'El modelo tardó demasiado en responder.' : e.message);
  } finally {
    clearTimeout(timer);
  }
}

function prompt(history) {
  const msgs = (Array.isArray(history) ? history : [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!msgs.length || msgs.at(-1).role !== 'user') throw new Error('Escribe una pregunta.');
  return [{ role: 'system', content: `${SYSTEM}\n\nContexto actual (JSON):\n${JSON.stringify(context())}` }, ...msgs];
}

/** One answer for a conversation (the last 12 messages), with the client's live context. */
export const chat = (history) => call(prompt(history));

/**
 * The same answer, streamed: onPart('reasoning' | 'content', text) for every piece, as the
 * model writes it. Reasoning models send their thinking in delta.reasoning_content (vLLM,
 * SGLang, DeepSeek), delta.reasoning (OpenRouter, Ollama) or inside <think>…</think>.
 */
export async function chatStream(history, onPart, signal) {
  const messages = prompt(history);
  if (!configured()) throw new Error('Configura primero la URL y el modelo del asistente.');
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  signal?.addEventListener('abort', stop);
  let timer = setTimeout(stop, 90_000);
  try {
    const r = await fetch(`${db.settings.llm.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', ...(db.secrets.llmKey ? { authorization: `Bearer ${db.secrets.llmKey}` } : {}) },
      body: JSON.stringify({ model: db.settings.llm.model, messages, max_tokens: 4000, temperature: 0.3, stream: true }),
    });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      throw new Error(d.error?.message || `El modelo respondió ${r.status}`);
    }
    const dec = new TextDecoder();
    let buf = '';
    let inThink = false;
    const content = (text) => {
      // split <think>…</think> out of the visible answer
      let rest = text;
      while (rest) {
        const tag = inThink ? '</think>' : '<think>';
        const i = rest.indexOf(tag);
        const part = i < 0 ? rest : rest.slice(0, i);
        if (part) onPart(inThink ? 'reasoning' : 'content', part);
        if (i < 0) break;
        inThink = !inThink;
        rest = rest.slice(i + tag.length);
      }
    };
    for await (const chunk of r.body) {
      clearTimeout(timer);
      timer = setTimeout(stop, 90_000); // the limit is for silence, not for long answers
      buf += dec.decode(chunk, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        let d;
        try { d = JSON.parse(data); } catch { continue; }
        const delta = d.choices?.[0]?.delta || {};
        const think = delta.reasoning_content ?? delta.reasoning;
        if (think) onPart('reasoning', String(think));
        if (delta.content) content(String(delta.content));
      }
    }
  } catch (e) {
    if (signal?.aborted) return;
    throw new Error(e.name === 'AbortError' ? 'El modelo tardó demasiado en responder.' : e.message);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

// Reasoning models spend tokens thinking first: leave room, and an empty answer still means it is reachable.
export const test = async () => (await call([{ role: 'user', content: 'Responde solo: OK' }], 300)) || 'conectado';
