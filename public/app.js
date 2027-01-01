// Neptune Client · dashboard (vanilla JS, no build). Live state over Server-Sent Events.
// Looks and behaves like NeptuneX: Unified Trading with the "thinking" stream, the chat,
// the settings panel, a folding sidebar and the phone menu.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (n, d = 2) => Math.abs(Number(n) || 0).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = (n) => `${n >= 0 ? '+' : '−'}$${num(n)}`;
const pctf = (n) => `${n >= 0 ? '+' : '−'}${num(n)}%`;
const fmtN = (v) => (v == null ? '—' : Number(v).toLocaleString('es-ES', { maximumFractionDigits: 8 }));
const tone = (n) => (n > 0 ? 'up' : n < 0 ? 'down' : '');
const time = (ms) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const clock = (ms) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const day = (ms) => new Date(ms).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' }).replace('.', '');
const ago = (ms) => {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`;
};
const STRAT = { neptunex: 'NeptuneX', trail: 'NeptuneX', '3k': 'Estrategia 3K', bigcap: 'NeptuneX', phases: 'Pivot & Phases', manual: 'Manual', 'neptunex-ia': 'NeptuneX', grub: 'Trades de Grub', punk: 'Punk', propio: 'Trades propios', scalper: 'Scalper', oscillator: 'Oscillator' };
const stratName = (k) => S?.strategies?.[k]?.name || STRAT[k] || String(k || 'Estrategia 3K');

const I = {
  blocks: '<svg viewBox="0 0 24 24"><rect width="7" height="7" x="14" y="3" rx="1"/><path d="M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="m5 12 7-7 7 7M12 19V5"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>',
  retry: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>',
  sliders: '<svg viewBox="0 0 24 24"><path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  bot: '<svg viewBox="0 0 24 24"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2M20 14h2M15 13v2M9 13v2"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="m6 3 14 9-14 9V3z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M14 4h4v16h-4zM6 4h4v16H6z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg>',
  share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  zap: '<svg viewBox="0 0 24 24"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>',
};
// The NeptuneX "thinking" sparkle: 13 dots, each with its own rhythm.
const THINK = `<span class="ai-think"><svg viewBox="0 0 24 24">${[[12, 3.2, 1.62, 1.7, 0.1], [17.6, 5.4, 1.25, 1.3, 0.9], [20.6, 10.6, 1.69, 2.1, 0.4], [19.4, 16.4, 1.25, 1.5, 1.3], [15, 20.3, 1.56, 1.9, 0.7], [9, 20.4, 1.25, 1.4, 0.2], [4.6, 16.6, 1.62, 2, 1.1], [3.3, 10.8, 1.25, 1.6, 0.5], [6.2, 5.6, 1.5, 1.8, 1.5], [12.8, 8.6, 1.12, 1.2, 0.3], [8.6, 12.6, 1.06, 1.45, 1], [15.6, 13, 1.12, 1.35, 0.6], [11.6, 15.8, 1, 1.75, 1.4]]
  .map(([cx, cy, r, d, dl]) => `<circle cx="${cx}" cy="${cy}" r="${r}" style="animation-duration:${d}s;animation-delay:-${dl}s"/>`).join('')}</svg></span>`;

let S = null;
let view = 'trading';
let draft = null; // unsaved settings while the panel is open
let setTab = null; // open settings tab, or null
let helpQ = '';
let streamQ = '';
let logQ = '';
let lastEvId = null;
// Chat history, NeptuneX style: several conversations kept in this browser, newest first.
const CHATS_KEY = 'neptune-chats';
let chats = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(CHATS_KEY) || 'null');
    if (saved?.list) return saved;
    const old = JSON.parse(localStorage.getItem('neptune-chat') || '[]'); // v2.0 single chat
    return old.length ? { cur: 'c1', list: [{ id: 'c1', title: '', at: Date.now(), messages: old }] } : { cur: null, list: [] };
  } catch { return { cur: null, list: [] }; }
})();
const curChat = () => chats.list.find((c) => c.id === chats.cur);
let chatLog = curChat()?.messages || [];
/** A short title: the first question, without the question marks and cut to a few words. */
const chatTitle = (c) => {
  if (c.title) return c.title;
  const q = (c.messages.find((m) => m.role === 'user')?.content || '').replace(/\s+/g, ' ').replace(/^[¿¡\s]+|[?!.\s]+$/g, '').trim();
  if (!q) return 'Chat nuevo';
  const short = q.split(' ').slice(0, 5).join(' ');
  const t = short.length > 30 ? `${short.slice(0, 29).trimEnd()}…` : short.length < q.length ? `${short}…` : short;
  return t.charAt(0).toUpperCase() + t.slice(1);
};
function saveChats() {
  chats.list = chats.list.filter((c) => c.messages.length).slice(0, 50);
  try { localStorage.setItem(CHATS_KEY, JSON.stringify(chats)); localStorage.removeItem('neptune-chat'); } catch {}
  chrome();
}
function newChat() {
  chats.cur = null;
  chatLog = [];
  go('asistente');
}
function openChat(id) {
  const c = chats.list.find((x) => x.id === id);
  if (!c) return;
  chats.cur = id;
  chatLog = c.messages;
  go('asistente');
}
function deleteChat(id) {
  chats.list = chats.list.filter((c) => c.id !== id);
  if (chats.cur === id) { chats.cur = null; chatLog = []; }
  saveChats();
  if (view === 'asistente') renderChat();
}
/** The conversation a new message goes into: created on the first message. */
function ensureChat() {
  let c = curChat();
  if (!c) {
    c = { id: `c${Date.now().toString(36)}`, title: '', at: Date.now(), messages: chatLog };
    chats.list.unshift(c);
    chats.cur = c.id;
  }
  return c;
}
let chatBusy = false;
let chatAbort = null;

async function api(method, path, body, signal) {
  const r = await fetch(path, { method, signal, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401) location.href = '/login';
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Error');
  return d;
}
// The panel is usually opened over plain http, where browsers hide navigator.clipboard
// (it needs HTTPS or localhost): fall back to a selected textarea.
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return toast('Copiado');
    }
  } catch {}
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  toast(ok ? 'Copiado' : 'No se pudo copiar: selecciona el texto y cópialo a mano', !ok);
}
function toast(text, err = false) {
  const t = $('#toast');
  t.textContent = text;
  t.className = `toast show${err ? ' err' : ''}`;
  clearTimeout(toast.h);
  toast.h = setTimeout(() => (t.className = 'toast'), 2600);
}
// Connection code for the Plataforma: "NEP-" + base64url({ u: webhook URL, s: signing key }).
const connectCode = (u, sec) => 'NEP-' + btoa(JSON.stringify({ u, s: sec })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const lastHook = () => S.events.find((e) => e.kind === 'webhook');
const unreal = (t) => (t.status === 'open' ? (t.side === 'LONG' ? t.last - t.entry : t.entry - t.last) * t.qtyOpen : 0);
const marginOf = (t) => t.margin || (t.entry * t.qty) / (t.leverage || 1);

// ------------------------------------------------------------------ stream (NeptuneX feed)

/** Level, source and css of an event, as NeptuneX labels its feed. */
function evMeta(e) {
  if (e.kind === 'webhook') return ['Señal', 'webhook', 'lv-signal'];
  if (['open', 'fill', 'tp', 'be', 'close'].includes(e.level)) return ['Ejecución', 'trader', 'lv-exec'];
  if (['skip', 'cancel', 'warn', 'error'].includes(e.level)) return ['Riesgo', 'protección', 'lv-risk'];
  return ['Sistema', 'cliente', 'lv-sys'];
}
const evText = (e) => e.text || e.event || '';
function evRows(list, q = '') {
  const query = q.trim().toLowerCase();
  const shown = query ? list.filter((e) => `${evText(e)} ${evMeta(e).join(' ')}`.toLowerCase().includes(query)) : list;
  if (!shown.length) return `<div class="empty">${query ? 'Ningún evento coincide con la búsqueda.' : 'Aún no hay eventos en el stream.'}</div>`;
  return shown.map((e) => {
    const [lv, src, cls] = evMeta(e);
    return `<div class="ev"><div class="ev-top"><span class="ev-lv ${cls}">${lv}</span><span class="ev-src">${src}</span><span class="ev-t">${clock(e.at)}</span></div><p>${esc(evText(e))}</p></div>`;
  }).join('');
}
function thinkBar() {
  const e = S.events[0];
  const fresh = e && e.id !== lastEvId;
  lastEvId = e?.id;
  return `<button class="think-bar" data-stream>
    <span class="tb-ic">${I.blocks}</span>
    <span class="tb-line"><span class="tb-word shimmer">Thinking</span><span class="tb-msg${fresh ? ' in' : ''}">${e ? esc(evText(e)) : 'Esperando señales de las estrategias…'}</span></span>
    <span class="open-stream">Abrir stream</span>
  </button>`;
}
function renderStream() {
  const box = $('#stream');
  if (!$('#streamList', box)) {
    box.innerHTML = `<div class="stream-box">
      <div class="stream-h"><div><div class="k">Stream unificado</div><h2>Stream en vivo</h2>
        <p>Todo lo que pasa en tu Neptune Client en un solo sitio: señales de las estrategias, ejecuciones en Bitunix y protecciones.</p>
        <div class="stream-pills"><span id="streamCount"></span><span>Señales + Trader + Protección</span></div></div>
        <button class="round-x" data-stream-close aria-label="Cerrar">${I.x}</button></div>
      <div class="stream-body">
        <label class="search">${I.search}<input id="streamQ" placeholder="Filtrar eventos del stream…" value="${esc(streamQ)}" autocomplete="off" /></label>
        <div id="streamList"></div>
      </div></div>`;
  }
  $('#streamCount').textContent = `${S.events.length} eventos`;
  $('#streamList').innerHTML = evRows(S.events, streamQ);
}

// ------------------------------------------------------------------ Unified Trading

function curveSvg(points) {
  if (points.length < 2) return '<div class="empty">La curva aparece con las primeras operaciones cerradas.</div>';
  const w = 900, h = 190, pd = 12;
  const ys = points.map((p) => p[1]);
  const min = Math.min(0, ...ys), max = Math.max(0, ...ys);
  const x = (i) => (i / (points.length - 1)) * w;
  const y = (v) => h - pd - ((v - min) / (max - min || 1)) * (h - pd * 2);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  return `<svg class="curve" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <defs><linearGradient id="cf" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#29bfff" stop-opacity=".16"/><stop offset="1" stop-color="#29bfff" stop-opacity="0"/></linearGradient></defs>
    <line x1="0" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="rgba(255,255,255,.18)" stroke-dasharray="2 5"/>
    <path d="${d}L${w},${h}L0,${h}Z" fill="url(#cf)" stroke="none"/>
    <path d="${d}" fill="none" stroke="#29bfff" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
  </svg>`;
}
const pill = (label, value, cls = '') => `<span class="pill ${cls}">${label} <b>${value}</b></span>`;
const tile = (label, value, cls = '') => `<div class="tile"><div class="k">${label}</div><div class="v ${cls}">${value}</div></div>`;

// The performance chart starts closed; the choice is remembered in this browser.
let chartOpen = (() => { try { return localStorage.getItem('nc-chart') === 'open'; } catch { return false; } })();

// 48 h of hourly closes per symbol (Bitunix, through the client), refreshed every 5 min.
const sparks = {};
let sparkAt = 0;
let sparkKey = '';
function loadSparks() {
  const syms = [...new Set(S.trades.filter((t) => t.status === 'open' || t.status === 'pending').map((t) => t.symbol))].sort();
  const key = syms.join(',');
  if (!syms.length || (key === sparkKey && Date.now() - sparkAt < 300_000)) return;
  sparkKey = key;
  sparkAt = Date.now();
  api('GET', `/api/closes?symbols=${encodeURIComponent(key)}`).then((d) => { Object.assign(sparks, d); rerenderSoft(); }).catch(() => {});
}
const movePct = (t) => (t.entry ? ((t.last - t.entry) / t.entry) * 100 * (t.side === 'SHORT' ? -1 : 1) : 0);
const fmtP = (t, v) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('es-ES', { minimumFractionDigits: Math.min(t?.priceDecimals ?? 2, 6), maximumFractionDigits: Math.min(t?.priceDecimals ?? 6, 6) }));
const shortP = (v) => { const n = Number(v); const a = Math.abs(n); return n.toLocaleString('en-US', { maximumFractionDigits: a >= 1000 ? 1 : a >= 1 ? 4 : 6 }); };

/** NeptuneX mini chart: a white line fading in from the left, a dot on the live price. */
function sparkline(closes, live, w = 96, h = 30) {
  const v = [...(closes || [])];
  if (live) v.push(live);
  if (v.length < 2) return `<svg width="${w}" height="${h}"></svg>`;
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || hi * 0.01 || 1, pad = 4;
  const pts = v.map((x, i) => [(i / (v.length - 1)) * (w - pad * 2) + pad, pad + (1 - (x - lo) / span) * (h - pad * 2)]);
  const id = `sp${Math.random().toString(36).slice(2, 8)}`;
  const [lx, ly] = pts.at(-1);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".55" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></linearGradient></defs>
    <path d="${pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')}" fill="none" stroke="url(#${id})" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${lx}" cy="${ly}" r="2.6" fill="#fff"/></svg>`;
}

/** NeptuneX trade chart: the closes as a glowing white line ending on a breathing dot, every level tagged on the right axis. */
function tradeChart(closes, live, levels, W, H = 240) {
  const series = [...(closes || [])];
  if (live) series.push(live);
  if (W < 200 || series.length < 2) return `<div class="tc-empty" style="height:${H}px">Cargando el precio de las últimas 48 h…</div>`;
  const AX = W < 420 ? 104 : 128;
  const marks = levels.filter((l) => Number.isFinite(l.value) && l.value > 0);
  const all = [...series, ...marks.map((l) => l.value)];
  let lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.01;
  lo -= pad; hi += pad;
  const pw = W - AX;
  const X = (i) => 6 + (i / (series.length - 1)) * (pw - 18);
  const Y = (v) => 10 + (1 - (v - lo) / (hi - lo)) * (H - 20);
  const d = series.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const last = series.at(-1);
  const ex = X(series.length - 1), ey = Y(last);
  const tags = [...marks.map((l) => ({ y: Y(l.value), text: `${l.label}  ${shortP(l.value)}`, color: l.color })), { y: ey, text: shortP(last), pill: true }].sort((a, b) => a.y - b.y);
  for (let i = 1; i < tags.length; i++) tags[i].y = Math.max(tags[i].y, tags[i - 1].y + 20);
  const over = tags.length ? tags.at(-1).y - (H - 8) : 0;
  if (over > 0) { tags.forEach((t) => (t.y -= over)); for (let i = tags.length - 2; i >= 0; i--) tags[i].y = Math.min(tags[i].y, tags[i + 1].y - 20); }
  tags.forEach((t) => (t.y = Math.max(10, t.y)));
  const mono = 'font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12"';
  return `<svg width="${W}" height="${H}" class="tc">
    <defs><linearGradient id="tcl" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${pw}" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".15"/><stop offset=".6" stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff"/></linearGradient>
      <linearGradient id="tca" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".07"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <filter id="tcg" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    ${[0.2, 0.4, 0.6, 0.8].map((f) => `<line x1="0" x2="${pw}" y1="${10 + f * (H - 20)}" y2="${10 + f * (H - 20)}" stroke="#fff" stroke-opacity=".035"/>`).join('')}
    ${marks.map((l) => `<line x1="0" x2="${pw}" y1="${Y(l.value)}" y2="${Y(l.value)}" stroke="${l.color}" stroke-opacity=".55" stroke-dasharray="4 4"/>`).join('')}
    <path d="${d} L${ex.toFixed(1)},${H} L${X(0).toFixed(1)},${H} Z" fill="url(#tca)" stroke="none"/>
    <path d="${d}" pathLength="1" fill="none" stroke="url(#tcl)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" filter="url(#tcg)" class="${tradeChart.drawn ? '' : 'tc-draw'}"/>
    <circle cx="${ex}" cy="${ey}" r="4" fill="#fff" class="tc-ring"/><circle cx="${ex}" cy="${ey}" r="3" fill="#fff" filter="url(#tcg)"/>
    <line x1="${ex}" x2="${pw}" y1="${ey}" y2="${ey}" stroke="#fff" stroke-opacity=".3" stroke-dasharray="1 3"/>
    <line x1="${pw}" x2="${pw}" y1="0" y2="${H}" stroke="#fff" stroke-opacity=".07"/>
    ${tags.map((t) => (t.pill
      ? `<rect x="${pw + 4}" y="${t.y - 10}" width="${AX - 6}" height="20" rx="10" fill="#fff"/><text x="${pw + 12}" y="${t.y + 4}" fill="#000" font-weight="700" ${mono}>${t.text}</text>`
      : `<rect x="${pw + 4}" y="${t.y - 10}" width="${AX - 6}" height="20" rx="10" fill="#000" stroke="${t.color}" stroke-opacity=".45"/><text x="${pw + 12}" y="${t.y + 4}" fill="${t.color}" font-weight="600" ${mono}>${esc(t.text)}</text>`)).join('')}
  </svg>`;
}

/** NeptuneX target ladder: SL · entry · TP1 · TP2 on one track, the live price riding on it, the move still needed. */
function ladder(t) {
  const short = t.side === 'SHORT';
  const stops = [
    ...(t.stop ? [{ key: 'SL', value: t.stop, color: '#ff8a8a' }] : []),
    { key: 'Entrada', value: t.entry, color: '#e5e5e5' },
    ...t.tps.map((x, i) => ({ key: `TP${x.n ?? i + 1}`, value: x.price, color: '#7ee0a3', done: x.done })),
    ...(t.tp && !t.tps.some((x) => x.price === t.tp) ? [{ key: 'Objetivo', value: t.tp, color: '#7ee0a3' }] : []),
  ].filter((x) => Number.isFinite(x.value) && x.value > 0);
  if (stops.length < 2) return '';
  const sg = (v) => (short ? -v : v);
  const lo = Math.min(...stops.map((x) => sg(x.value))), hi = Math.max(...stops.map((x) => sg(x.value)));
  const at = (v) => Math.max(0, Math.min(1, (sg(v) - lo) / (hi - lo || 1)));
  const lp = t.last ? at(t.last) : null, ep = at(t.entry);
  const move = (v) => (t.last ? ((v - t.last) / t.last) * 100 * (short ? -1 : 1) : null);
  const lastOnRow = [];
  const placed = stops.map((x) => ({ x, pos: at(x.value) })).sort((a, b) => a.pos - b.pos).map((it) => {
    let row = 0;
    while (lastOnRow[row] !== undefined && it.pos - lastOnRow[row] < 0.16) row++;
    lastOnRow[row] = it.pos;
    return { ...it, row };
  });
  const rows = Math.max(1, lastOnRow.length);
  return `<div class="lad">
    <div class="lad-h"><span>Objetivos</span><span>${short ? 'Short' : 'Long'} · movimiento que falta desde el precio actual</span></div>
    <div class="lad-track">
      ${lp !== null ? `<div class="lad-fill ${lp >= ep ? 'up' : 'down'}" style="left:${Math.min(ep, lp) * 100}%;width:${Math.abs(lp - ep) * 100}%"></div>` : ''}
      ${stops.map((x) => `<span class="lad-stop" style="left:${at(x.value) * 100}%;border-color:${x.color}${x.done ? `;background:${x.color}` : ''}"></span>`).join('')}
      ${lp !== null ? `<span class="lad-live" style="left:${lp * 100}%"><i></i><b></b></span>` : ''}
    </div>
    <div class="lad-labels" style="height:${rows * 58}px">
      ${placed.map(({ x, pos, row }) => {
        const al = pos < 0.08 ? 'l' : pos > 0.92 ? 'r' : 'c';
        const m = move(x.value);
        return `<div class="lad-l ${al}" style="left:${pos * 100}%;top:${row * 58}px"><div class="lad-k" style="color:${x.color}">${x.key}${x.done ? ' ✓' : ''}</div><div class="lad-p">${shortP(x.value)}</div>${x.key !== 'Entrada' && m !== null ? `<div class="lad-m">${m >= 0 ? '+' : ''}${m.toFixed(2)}%</div>` : ''}</div>`;
      }).join('')}
    </div>
  </div>`;
}

// Manual trade ticket: pair + side → the real numbers right away (even the "automatic" ones) → open.
let man = null;
const MAN_COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE'];
const manSymbol = () => { let c = (man?.coin || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c && !/(USDT|USDC)$/.test(c)) c += 'USDT'; return c; };
function openManual(coin = '') {
  man = { coin, side: 'LONG', plan: null, busy: false, loading: false, error: '', seq: 0 };
  $('#manual').hidden = false;
  renderManual();
  if (coin) manRefresh(); else $('#manCoin')?.focus();
}
function closeManual() { $('#manual').hidden = true; man = null; }
let manTimer = null;
function manRefresh(delay = 0) {
  clearTimeout(manTimer);
  manTimer = setTimeout(async () => {
    if (!man) return;
    const sym = manSymbol();
    if (!sym || sym.length < 6) { Object.assign(man, { plan: null, error: '', loading: false }); return renderManual(true); }
    const seq = ++man.seq;
    man.loading = true; renderManual(true);
    let plan = null, error = '';
    try { plan = await api('POST', '/api/trade/plan', { symbol: sym, side: man.side }); } catch (e) { error = e.message; }
    if (!man || seq !== man.seq) return;
    Object.assign(man, { plan, error, loading: false });
    if (plan && !sparks[plan.symbol]) api('GET', `/api/closes?symbols=${plan.symbol}`).then((d) => { Object.assign(sparks, d); if (man) renderManual(true); }).catch(() => {});
    renderManual(true);
  }, delay);
}
function manBody() {
  const s = S.settings;
  const p = man.plan;
  const long = man.side === 'LONG';
  const real = s.mode === 'real';
  const P = (v) => (p ? fmtP(p, v) : '—');
  const src = (auto, txt) => `<span class="mt-src">${auto ? `Auto en señales · aquí ${txt}` : `Tu ajuste${txt ? ` · ${txt}` : ''}`}</span>`;
  const beTxt = s.be.mode === 'off' ? 'Sin break-even' : `Al avanzar +${fmtN(s.be.pct)}%`;
  const row = (k, v, tag = '', cls = '') => `<div class="mt-row"><span class="mt-k">${k}${tag}</span><span class="mt-v ${cls}">${v}</span></div>`;
  const chart = p && sparks[p.symbol] ? sparkline(sparks[p.symbol], p.price, 320, 64) : '';
  const move = p ? (() => { const c = sparks[p.symbol]; return c?.length ? ((p.price - c[0]) / c[0]) * 100 : null; })() : null;
  return `
    <div class="mt-grid">
      <div class="mt-left">
        <label class="mt-label">Par</label>
        <div class="mt-pair"><input id="manCoin" value="${esc(man.coin)}" placeholder="BTC" autocomplete="off" spellcheck="false" /><span>USDT · Perpetuo</span></div>
        <div class="mt-chips">${MAN_COINS.map((c) => `<button class="mt-chip ${manSymbol() === `${c}USDT` ? 'on' : ''}" data-man-coin="${c}">${c}</button>`).join('')}</div>
        <div class="mt-quote">
          <div><div class="mt-px">${p ? fmtP(p, p.price) : man.loading ? '<span class="shimmer">Cargando…</span>' : '—'}</div>
          <div class="mt-sub">${p ? `Último precio en Bitunix${move !== null ? ` · <span class="${tone(move)}">${pctf(move)} 48 h</span>` : ''}` : 'Escribe un par o elige uno'}</div></div>
          <div class="mt-spark">${chart}</div>
        </div>
        <label class="mt-label">Dirección</label>
        <div class="seg mt-seg"><button type="button" class="${long ? 'on' : ''}" data-man-side="LONG">Long</button><button type="button" class="${!long ? 'on' : ''}" data-man-side="SHORT">Short</button></div>
        <p class="mt-hint">${long ? 'Long: ganas si el precio sube.' : 'Short: ganas si el precio baja.'}</p>
        ${man.error ? `<div class="mt-err">${esc(man.error)}</div>` : ''}
      </div>
      <div class="mt-right">
        <div class="mt-card">
          <div class="mt-card-h"><span>Resumen de la orden</span><button class="mt-link" data-settings="piloto">${I.sliders}Editar en Ajustes</button></div>
          ${row('Tipo', `Limit · ${fmtN(p?.slipPct ?? 0.1)}% ${long ? 'sobre' : 'bajo'} el último`)}
          ${row('Entrada', P(p?.entry), '', 'mono')}
          ${row('Cantidad', p ? `${fmtN(p.qty)} ${esc(p.coin)}` : '—', '', 'mono')}
          ${row('Valor', p ? `$${num(p.notional)}` : '—', '', 'mono')}
          ${row('Margen', p ? `$${num(p.margin)}` : '—', src(false, s.size?.mode === 'usdt' ? `${fmtN(s.size.usdt)} USDT fijos` : `${fmtN(s.accountPct)}% de ${p ? `$${num(p.balance)}` : 'la cuenta'}`), 'mono')}
          ${row('Apalancamiento', `${p ? p.leverage : s.leverage.value}x`, src(s.leverage.auto, `${s.leverage.value}x`))}
          <div class="mt-sep"></div>
          ${row('Stop loss', P(p?.sl), src(s.sl.auto, `${fmtN(s.sl.pct)}%`), 'mono down')}
          ${row('Objetivo', P(p?.tp), src(s.tp.auto, `${fmtN(s.tp.pct)}%`), 'mono up')}
          ${row('Break-even', beTxt, src(s.be.mode === 'strategy', s.be.mode === 'strategy' ? `+${fmtN(s.be.pct)}%` : ''))}
          ${row('Caduca', `${p?.expiryMin ?? 15} min sin llenarse`)}
          <div class="mt-sep"></div>
          <div class="mt-rr">
            <div><span>Pérdida al stop</span><b class="down">${p ? `−$${num(p.risk)}` : '—'}</b></div>
            <div><span>Ganancia al objetivo</span><b class="up">${p ? `+$${num(p.reward)}` : '—'}</b></div>
            <div><span>Ratio</span><b>${p && p.risk ? `1 : ${num(p.reward / p.risk)}` : '—'}</b></div>
          </div>
        </div>
        <button class="pill-btn mt-go" id="manGo" ${!p || man.busy || man.loading ? 'disabled' : ''}>
          ${man.busy ? 'Enviando…' : p ? `Abrir ${long ? 'long' : 'short'} ${esc(p.coin)}${real ? ' · REAL' : ''}` : 'Elige un par'}
        </button>
        <p class="mt-foot">${real ? '<b class="down">Modo real:</b> la orden va a tu cuenta de Bitunix.' : 'Simulación: precios reales, sin dinero.'} Los valores <i>auto</i> siguen a la estrategia en las señales; en una operación manual se usan tus %.</p>
      </div>
    </div>`;
}
function renderManual(soft = false) {
  if (!man) return;
  const box = $('#manual');
  if (soft && $('#manBody')) {
    const had = document.activeElement?.id === 'manCoin';
    const pos = $('#manCoin')?.selectionStart;
    $('#manBody').innerHTML = manBody();
    if (had) { const inp = $('#manCoin'); inp.focus(); inp.setSelectionRange(pos, pos); }
    return;
  }
  box.innerHTML = `<div class="stream-box trade-box mt-box">
    <div class="stream-h"><div><div class="k">Trading manual</div><h2>Nueva operación</h2></div>
      <div class="mt-h-r"><span class="chip ${S.settings.mode === 'real' ? 'real' : ''}">${S.settings.mode === 'real' ? 'REAL' : 'Simulación'}</span><button class="round-x" data-man-close aria-label="Cerrar">${I.x}</button></div></div>
    <div class="stream-body" id="manBody">${manBody()}</div></div>`;
}

let tradeOpen = null; // id of the trade shown in the detail window
function renderTrade() {
  const box = $('#trade');
  const t = S.trades.find((x) => x.id === tradeOpen);
  if (!t || !(t.status === 'open' || t.status === 'pending')) { box.hidden = true; tradeOpen = null; return; }
  const u = unreal(t) + t.realized;
  const roi = (u / marginOf(t)) * 100;
  const pend = t.status === 'pending';
  const cell = (k, v, cls = '') => `<div><div class="k">${k}</div><div class="dv ${cls}">${v}</div></div>`;
  if (!$('#tradeChart', box)) {
    box.innerHTML = `<div class="stream-box trade-box">
      <div class="stream-h"><div><div class="k">Operación abierta</div><h2>Detalles de la operación</h2><p>La posición en vivo: precio, protección, tamaño y las últimas 48 horas.</p></div>
        <button class="round-x" data-trade-close aria-label="Cerrar">${I.x}</button></div>
      <div class="stream-body" id="tradeBody"><div class="dcard"><div class="dcard-h"><span>Últimas 48 h · 1 h</span><span id="tradeMove"></span></div><div id="tradeChart"></div></div><div id="tradeRest"></div></div></div>`;
    tradeChart.drawn = false;
  }
  $('#tradeMove').textContent = `${pctf(movePct(t))} vs entrada`;
  const W = $('#tradeChart').clientWidth;
  $('#tradeChart').innerHTML = tradeChart(sparks[t.symbol], t.last, [
    { value: t.entry, color: '#e5e5e5', label: 'Entrada' },
    ...(t.stop ? [{ value: t.stop, color: '#ff8a8a', label: 'SL' }] : []),
    ...t.tps.map((x, i) => ({ value: x.price, color: '#7ee0a3', label: `TP${x.n ?? i + 1}` })),
    ...(t.tp && !t.tps.some((x) => x.price === t.tp) ? [{ value: t.tp, color: '#7ee0a3', label: 'Objetivo' }] : []),
  ], W);
  if (sparks[t.symbol]?.length) tradeChart.drawn = true;
  $('#tradeRest').innerHTML = `${ladder(t)}
    <div class="dcard dgrid">${cell('Símbolo', esc(t.symbol))}${cell('Lado', `<span class="side ${t.side}">${t.side === 'LONG' ? 'Long' : 'Short'}</span>`)}${cell('Entrada', fmtP(t, t.entry), 'mono')}${cell('Precio', fmtP(t, t.last), 'mono')}${cell('P&L', pend ? '—' : usd(u), `mono ${tone(u)}`)}${cell('ROI', pend ? '—' : pctf(roi), `mono ${tone(roi)}`)}</div>
    <div class="dcard dgrid">${cell('Cantidad', `${pend ? 0 : fmtN(t.qtyOpen)} / ${fmtN(t.qty)}`, 'mono')}${cell('Apalancamiento', `${t.leverage}x`)}${cell('Stop loss', `${fmtP(t, t.stop)}${t.beDone ? ' · BE' : ''}`, 'mono')}${cell('Margen', `$${num(marginOf(t))}`, 'mono')}${cell('Abierta', pend ? `pendiente · caduca ${time(t.expiresAt)}` : ago(t.openedAt))}${cell('Estrategia', esc(stratName(t.strategy)))}</div>
    <div class="dact">${pend ? '' : `<button class="sbtn" data-share="${t.id}">${I.share}Compartir</button>`}<button class="sbtn warn" data-close-trade="${t.id}">${pend ? 'Cancelar la orden' : 'Cerrar la posición'}</button></div>`;
}

/** Opens the NeptuneX share card (ROI banner with the QR to priceaction.ai) for a trade. */
function shareCard(id) {
  const t = S.trades.find((x) => x.id === id);
  if (!t || !window.NXShare) return;
  const closed = t.status === 'closed';
  const fills = (t.fills || []).filter((f) => f.qty > 0);
  const q = fills.reduce((n, f) => n + f.qty, 0);
  const exit = closed ? (q ? fills.reduce((n, f) => n + f.price * f.qty, 0) / q : t.last) : t.last;
  const u = closed ? t.realized : unreal(t) + t.realized;
  window.NXShare.open({ symbol: t.symbol, side: t.side, leverage: t.leverage, roi: (u / marginOf(t)) * 100, entry: t.entry, price: exit, closed, at: closed ? t.closedAt : Date.now(), lang: 'es' });
}

function trading() {
  const st = S.stats;
  const s = S.settings;
  const act = S.trades.filter((t) => t.status === 'open' || t.status === 'pending');
  const open = act.filter((t) => t.status === 'open');
  const closed = S.trades.filter((t) => t.status === 'closed' || t.status === 'cancelled');
  const openPnl = open.reduce((n, t) => n + unreal(t), 0);
  const avg = st.trades ? st.pnl / st.trades : 0;
  const ys = st.curve.map((p) => p[1]);
  const real = s.mode === 'real';

  return `
  <div class="ut-head">
    <div><h1>Unified Trading</h1><p>${real ? 'Ejecuta en tu cuenta de Bitunix las señales que llegan de Price Action.' : 'Ejecuta en simulación las señales que llegan de Price Action, con precios reales de Bitunix. Sin dinero.'} No opera por su cuenta.</p></div>
    <div class="ut-actions">
      ${real ? '' : `<button class="pill-btn ghost" id="testSetup">${I.zap}Señal de prueba</button>`}
      <button class="pill-btn ghost" data-manual>${I.plus}Operación manual</button>
      <button class="pill-btn ghost" id="toggleAuto">${s.enabled ? I.pause : I.play}${s.enabled ? 'Pausar' : 'Activar'}</button>
      <button class="pill-btn" data-settings="piloto">${I.sliders}Ajustes</button>
    </div>
  </div>
  ${!s.enabled ? '<div class="notice">En pausa: las señales de Price Action se registran pero no se abren. Las operaciones manuales sí se pueden abrir.</div>' : ''}
  ${S.dayStop ? `<div class="notice">Sin entradas nuevas hasta las 00:00 UTC: ${esc(S.dayStop)}. Las operaciones abiertas siguen con su stop y su objetivo. Se cambia en Ajustes › Señales.</div>` : ''}

  ${(S.improvements || []).filter((x) => x.state === 'pending' && s.follow?.[x.strategy] !== false).map(improvementCard).join('')}

  <div class="pills">
    ${real ? pill('Cuenta', 'Bitunix') : pill('Saldo', `$${num(s.paperBalance)}`)}
    ${pill('P&L abierto', usd(openPnl), tone(openPnl))}
    ${pill('Realizado', usd(st.pnl), tone(st.pnl))}
    ${pill('Hoy', pctf(st.todayRoi ?? 0), tone(st.todayRoi ?? 0))}
    ${pill('Posiciones', open.length)}
    ${pill('Órdenes', act.length - open.length)}
    ${pill('Piloto', s.enabled ? 'activo' : 'pausa', s.enabled ? 'on' : '')}
  </div>

  ${thinkBar()}

  <section class="card">
    <div class="card-h run-h"><div><div class="k">ROI</div><h3>Rendimiento</h3><p>Abierto ${usd(openPnl)} · Realizado ${usd(st.pnl)} · ${st.trades} cerradas</p><p class="dim">${sinceText()}</p></div><div class="card-act"><button class="x-btn" data-reset="">Empezar de cero</button><span class="badge">${usd(st.pnl)}</span><button class="show-btn" data-chart-tog>${chartOpen ? 'Ocultar' : 'Mostrar'}</button></div></div>
    <div class="tiles">${tile('P&L en vivo', usd(openPnl), tone(openPnl))}${tile('Realizado', usd(st.pnl), tone(st.pnl))}${tile('Ganadoras', st.wins, 'up')}${tile('Perdedoras', st.losses, 'down')}</div>
    ${chartOpen ? `<div class="chart">
      <div class="chart-h"><div><div>Progresión del resultado</div><div class="dim">Curva del resultado realizado acumulado.</div></div>
        <div class="mini"><div><span class="k">Acierto</span><b class="up">${num(st.winRate * 100, 1)}%</b></div><div><span class="k">Media</span><b class="${tone(avg)}">${usd(avg)}</b></div><div><span class="k">Rango</span><b>${ys.length ? `${usd(Math.min(...ys))} / ${usd(Math.max(...ys))}` : '—'}</b></div></div></div>
      ${curveSvg(st.curve)}
    </div>` : ''}
  </section>

  <section class="card">
    <div class="card-h"><div><div class="k">Posiciones</div><h3>Operaciones abiertas</h3></div><span class="pill">${act.length} activas</span></div>
    ${act.length ? `<div class="list">
      <div class="row head pos"><span>Símbolo</span><span class="md-hide">48 h</span><span class="lg-only">Precio</span><span>P&L · ROI</span><span class="lg-only">Stop · BE</span><span class="lg-only">Margen</span><span class="lg-only">Abierta</span><span></span></div>
      ${act.map((t) => {
        const u = unreal(t) + t.realized;
        const roi = (u / marginOf(t)) * 100;
        const pend = t.status === 'pending';
        return `<div class="row pos click" data-trade="${t.id}">
          <span class="sym"><b>${esc(t.coin)} <span class="side ${t.side}">${t.side === 'LONG' ? 'Long' : 'Short'}</span></b><small>${esc(stratName(t.strategy))} · ${t.leverage}x</small><small class="px-m">${fmtP(t, t.last)} <span class="${tone(movePct(t))}">${pctf(movePct(t))}</span></small></span>
          <span class="md-hide spark-cell" title="Últimas 48 h (1 h)">${sparkline(sparks[t.symbol], t.last)}</span>
          <span class="two lg-only"><span class="px">${fmtP(t, t.last)}</span><small class="${tone(movePct(t))}">${pctf(movePct(t))} vs entrada</small></span>
          <span class="two"><span class="${pend ? 'wait' : tone(u)}">${pend ? 'limit pendiente' : usd(u)}</span><small class="${tone(roi)}">${pend ? `caduca ${time(t.expiresAt)}` : pctf(roi)}</small></span>
          <span class="two lg-only"><span class="px">${fmtP(t, t.stop)}</span><small>${t.beDone ? 'en break-even' : 'sin BE'}</small></span>
          <span class="two lg-only"><span>$${num(marginOf(t))}</span><small>${pend ? 0 : fmtN(t.qtyOpen)}/${fmtN(t.qty)}</small></span>
          <span class="lg-only">${pend ? '—' : ago(t.openedAt)}</span>
          <span class="row-act">${pend ? '' : `<button class="share-btn" data-share="${t.id}" title="Compartir" aria-label="Compartir ${esc(t.coin)}">${I.share}</button>`}<button class="x-btn" data-close-trade="${t.id}">${pend ? 'Cancelar' : 'Cerrar'}</button></span>
          <div class="tps">${t.tps.map((x) => `<span class="tp${x.done ? ' done' : ''}">TP${x.n ?? ''} ${fmtP(t, x.price)}</span>`).join('')}${t.tp ? `<span class="tp">Objetivo ${fmtP(t, t.tp)}</span>` : '<span class="tp">el resto lo cierra la estrategia</span>'}</div>
        </div>`;
      }).join('')}</div>` : '<div class="empty">Sin operaciones abiertas · el piloto espera la próxima señal</div>'}
  </section>

  <div class="grid2">
    <section class="card">
      <div class="card-h"><div><div class="k">Estrategias</div><h3>Resultado por estrategia</h3><p>${sinceText()}</p></div></div>
      ${Object.keys(st.byStrategy).length ? `<div class="list">
        <div class="row head bystrat"><span>Estrategia</span><span class="md-hide">Ops</span><span>Acierto</span><span>Resultado</span><span></span></div>
        ${Object.entries(st.byStrategy).map(([k, v]) => `<div class="row bystrat"><span>${esc(stratName(k))}</span><span class="md-hide">${v.trades}</span><span>${Math.round((v.wins / v.trades) * 100)}%</span><span class="${tone(v.pnl)}">${usd(v.pnl)}</span><button class="x-btn" data-reset="${esc(k)}" title="${S.runs.by[k] ? `Cuenta desde ${when(S.runs.by[k])}` : 'Empezar esta estrategia de cero'}">De cero</button></div>`).join('')}
      </div>` : '<div class="empty">Aún no hay operaciones cerradas</div>'}
    </section>
    <section class="card">
      <div class="card-h"><div><div class="k">Actividad</div><h3>Últimos eventos</h3></div><button class="open-stream" data-stream>Abrir stream</button></div>
      <div class="list">${evRows(S.events.slice(0, 5))}</div>
    </section>
  </div>`;
}

// ------------------------------------------------------------------ results by test (2.22.0)

const FEW = 50; // fewer closed trades than this say little about a configuration
const modeName = (m) => (m === 'real' ? 'Real' : 'Simulación');
const when = (ms) => `${day(ms)} ${time(ms)}`;
const sinceText = () => `${modeName(S.settings.mode)}${S.runs.since ? ` · desde ${when(S.runs.since)}` : ''}${S.runs.partial ? ' · últimas 500 guardadas' : ''}`;

let resetFor = null; // { strategy: key or null, mode } of the window
function openReset(strategy) {
  const real = S.settings.mode === 'real';
  resetFor = { strategy: strategy || null, mode: S.settings.mode };
  const n = strategy ? S.stats.byStrategy[strategy]?.trades || 0 : S.stats.trades;
  $('#resetBox').innerHTML = `<h3>Empezar de cero${strategy ? ` · ${esc(stratName(strategy))}` : ''}</h3>
    <p>Los resultados de <b>${strategy ? esc(stratName(strategy)) : 'todas las estrategias'}</b> en <b>${real ? 'real' : 'simulación'}</b> empiezan a contar desde ahora.${n ? ` La prueba de hasta hoy (${n} ${n === 1 ? 'operación' : 'operaciones'}) se guarda en Historial con sus ajustes.` : ''}</p>
    <p class="mut">No se borra ninguna operación. Las que están abiertas siguen igual, pero no cuentan en la prueba nueva. Tu pérdida máxima del día no cambia.</p>
    ${n ? '<div class="field"><label>Nombre de la prueba que termina (opcional)</label><input class="input" id="resetName" maxlength="60" autocomplete="off" placeholder="Por ejemplo: take profit 1,5 % a 10x" /></div>' : ''}
    ${!real && !strategy ? `<div class="field"><label>Saldo de la simulación para empezar (USDT)</label><input class="input" id="resetBal" inputmode="decimal" autocomplete="off" value="${esc(String(S.runs.balance).replace('.', ','))}" /></div>` : ''}
    <div class="dlg-act"><button class="btn" data-close>Cancelar</button><button class="btn pri" id="resetGo">Empezar de cero</button></div>`;
  $('#resetModal').hidden = false;
}

const openRuns = new Set(); // the saved tests with their settings unfolded
function runsCard() {
  const list = S.runs.list;
  return `<section class="card">
    <div class="card-h run-h"><div><div class="k">Comparar</div><h3>Pruebas guardadas</h3><p>Cada vez que empiezas de cero, la prueba anterior se guarda aquí con sus ajustes. El ROI es el resultado sobre el margen usado: sirve para comparar pruebas de distinto tamaño.</p></div><div class="card-act"><button class="show-btn" data-reset="">Empezar de cero</button></div></div>
    ${list.length ? `<div class="list">
      <div class="row head runs"><span>Prueba</span><span class="md-hide">Ops</span><span class="md-hide">Acierto</span><span class="md-hide">ROI</span><span>Resultado</span><span></span></div>
      ${list.map((r) => `<div class="row runs">
        <span class="sym"><b>${esc(r.name || (r.strategy ? stratName(r.strategy) : 'Todas las estrategias'))}</b><small>${modeName(r.mode)}${r.name ? ` · ${esc(r.strategy ? stratName(r.strategy) : 'todas')}` : ''} · ${when(r.from)} a ${when(r.to)}</small>
          <small class="run-m">${r.trades} ops · ${Math.round((r.wins / r.trades) * 100)}% acierto · ROI ${pctf(r.roi)}</small>
          ${r.trades < FEW ? `<small class="wait">Menos de ${FEW} operaciones: aún no dice mucho</small>` : ''}${r.changed ? '<small class="wait">Cambiaste ajustes durante la prueba</small>' : ''}${r.partial ? '<small class="wait">Solo las últimas operaciones: Neptune guarda 500</small>' : ''}</span>
        <span class="md-hide">${r.trades}</span><span class="md-hide">${Math.round((r.wins / r.trades) * 100)}%</span><span class="md-hide ${tone(r.roi)}">${pctf(r.roi)}</span><span class="${tone(r.pnl)}">${usd(r.pnl)}</span>
        <span class="row-act"><button class="x-btn" data-run="${esc(r.id)}">${openRuns.has(r.id) ? 'Ocultar' : 'Ajustes'}</button></span>
        ${openRuns.has(r.id) ? `<div class="run-conf"><div>${r.conf.map((c) => `<span class="tp">${esc(c)}</span>`).join('')}</div>${Object.keys(r.by || {}).length ? `<div>${Object.entries(r.by).map(([k, v]) => `<span class="tp">${esc(stratName(k))}: ${v.trades} ops · ${Math.round((v.wins / v.trades) * 100)}% · <b class="${tone(v.pnl)}">${usd(v.pnl)}</b></span>`).join('')}</div>` : ''}</div>` : ''}
      </div>`).join('')}</div>` : '<div class="empty">Aún no hay pruebas guardadas</div>'}
  </section>`;
}

function historial() {
  const st = S.stats;
  const closed = S.trades.filter((t) => t.status === 'closed' || t.status === 'cancelled');
  return `<div class="ut-head"><div><h1>Historial</h1><p>Todas las operaciones cerradas y las entradas que no llegaron a llenarse.</p></div></div>
  <div class="pills">${pill('Cerradas', st.trades)}${pill('Resultado', usd(st.pnl), tone(st.pnl))}${pill('Acierto', `${num(st.winRate * 100, 1)}%`)}${pill('Ganadoras', st.wins, 'up')}${pill('Perdedoras', st.losses, 'down')}${pill('Cuenta', sinceText())}</div>
  ${runsCard()}
  <section class="card">
    <div class="card-h"><div><div class="k">Archivo</div><h3>Historial</h3></div><span class="pill">${closed.length}</span></div>
    ${closed.length ? `<div class="list">
      <div class="row head hist"><span>Símbolo</span><span class="lg-only">Estrategia</span><span class="lg-only">Entrada</span><span class="md-hide">Salida</span><span>Resultado</span><span class="lg-only">Fecha</span><span></span></div>
      ${closed.slice(0, 300).map((t) => `<div class="row hist">
        <span class="sym"><b>${esc(t.coin)} <span class="side ${t.side}">${t.side === 'LONG' ? 'Long' : 'Short'}</span></b><small>${day(t.closedAt || t.createdAt)} ${time(t.closedAt || t.createdAt)} · ${t.mode === 'real' ? 'real' : 'sim'}</small></span>
        <span class="lg-only">${esc(stratName(t.strategy))}</span>
        <span class="lg-only">${fmtP(t, t.entry)}</span>
        <span class="md-hide dim">${esc(t.exitReason || '')}</span>
        <span class="${t.status === 'cancelled' ? 'dim' : tone(t.realized)}">${t.status === 'cancelled' ? 'no entró' : usd(t.realized)}</span>
        <span class="lg-only dim">${day(t.closedAt || t.createdAt)}</span>
        <span class="row-act">${t.status === 'closed' ? `<button class="share-btn" data-share="${t.id}" title="Compartir" aria-label="Compartir ${esc(t.coin)}">${I.share}</button>` : ''}</span>
      </div>`).join('')}</div>` : '<div class="empty">Aún no hay operaciones cerradas</div>'}
  </section>`;
}

function registro() {
  return `<div class="ut-head"><div><h1>Registro</h1><p>Cada señal recibida y cada acción del piloto automático. Últimos ${S.events.length} eventos.</p></div></div>
  <section class="card"><label class="search">${I.search}<input id="logQ" placeholder="Filtrar eventos…" value="${esc(logQ)}" autocomplete="off" /></label><div class="list" id="logList">${evRows(S.events, logQ)}</div></section>`;
}

// ------------------------------------------------------------------ chat (NeptuneX)

function md(text) {
  return esc(text)
    .replace(/```([\s\S]*?)```/g, '<pre>$1</pre>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\n/g, '<br>');
}
function chat() {
  const l = S.llm;
  const empty = !chatLog.length && !chatBusy;
  const ideas = ['¿Cómo van mis operaciones?', 'Abre BTC long', '¿Por qué no se abrió la última señal?', 'Resume el día'];
  const lastA = chatLog.map((m) => m.role).lastIndexOf('assistant');
  return `<div class="chat${empty ? ' is-empty' : ''}">
    <div class="chat-scroll" id="chatScroll"><div class="thread${empty ? ' empty-t' : ''}" id="thread">
      ${empty ? `<div class="hello"><span class="mark dim"></span><h2>¿En qué te ayudo?</h2></div>` : `<div class="msgs">
        ${chatLog.map((m, i) => (m.role === 'user'
          ? `<div class="msg user"><div class="bub">${esc(m.content)}</div></div>`
          : m.kind === 'trade'
            ? tradeCard(m, i)
            : m.pending
            ? `<div class="msg assistant" id="liveMsg">${thinkBlock(m)}<div class="ans">${md(m.content)}</div></div>`
            : `<div class="msg assistant"><div class="ans">${md(m.content)}</div><div class="msg-act"><button data-copy-msg="${i}" title="Copiar">${I.copy}</button>${i === lastA ? `<button id="chatRetry" title="Reintentar">${I.retry}</button>` : ''}</div></div>`)).join('')}
      </div>`}
    </div></div>
    <div class="composer-wrap">
      ${empty && l.ready ? `<div class="suggest">${ideas.map((q) => `<button data-ask="${esc(q)}">${esc(q)}</button>`).join('')}</div>` : ''}
      ${l.ready ? '' : '<div class="chat-setup">Conecta un modelo para empezar · <button data-settings="asistente">Configurar el asistente</button></div>'}
      <form class="composer" id="chatForm">
        <textarea id="chatIn" rows="1" placeholder="Pregunta a Neptune" ${l.ready ? '' : 'disabled'}></textarea>
        ${l.ready ? `<button type="button" class="c-model" data-settings="asistente" title="Cambiar el modelo">${esc(l.model)}<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button>` : ''}
        <button class="c-round" id="chatSend" type="${chatBusy ? 'button' : 'submit'}" ${l.ready ? '' : 'disabled'} title="${chatBusy ? 'Detener' : 'Enviar'}">${chatBusy ? I.stop : I.up}</button>
      </form>
    </div>
  </div>`;
}
// NeptuneX "Thinking": the sparkle and the word while the answer is on its way; a click opens
// the model's reasoning as it streams in.
let thinkOpen = false;
const thinkBlock = (m) => `<div class="think"><button type="button" class="think-tog" data-think-tog aria-expanded="${thinkOpen}">${THINK}<span>Thinking</span></button>
  ${thinkOpen ? `<div class="think-txt" id="thinkTxt">${esc(m.thinking || 'Trabajando en la respuesta…')}</div>` : ''}</div>`;
/** Repaints only the message being written, at most once a frame. */
function paintLive(m) {
  if (paintLive.q) return;
  paintLive.q = requestAnimationFrame(() => {
    paintLive.q = 0;
    const box = $('#liveMsg');
    if (!box || view !== 'asistente') return;
    $('.ans', box).innerHTML = md(m.content);
    const t = $('#thinkTxt');
    if (t) { t.textContent = m.thinking || 'Trabajando en la respuesta…'; t.scrollTop = t.scrollHeight; }
    const sc = $('#chatScroll');
    if (sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 160) sc.scrollTop = sc.scrollHeight;
  });
}
function renderChat() {
  const input = $('#chatIn');
  const val = input?.value ?? '';
  const focused = document.activeElement === input;
  $('#view').innerHTML = chat();
  const ni = $('#chatIn');
  if (ni) { ni.value = val; grow(ni); if (focused) ni.focus(); }
  const sc = $('#chatScroll');
  if (sc) sc.scrollTop = sc.scrollHeight;
}
const grow = (ta) => { ta.style.height = 'auto'; ta.style.height = `${Math.min(192, ta.scrollHeight)}px`; };
async function ask(q) {
  if (!q.trim() || chatBusy) return;
  const c = ensureChat();
  c.messages.push({ role: 'user', content: q.trim() });
  c.at = Date.now();
  chats.list = [c, ...chats.list.filter((x) => x !== c)];
  saveChats();
  const ni = $('#chatIn');
  if (ni) ni.value = '';
  const intent = parseTrade(q);
  if (intent) return tradeTurn(c, intent);
  await answer();
}

// ------------------------------------------------------------------ trades from the chat (as NeptuneX)
// "abre SOL long", "short ETH", "compra BTC", "cierra BTC"… The answer shows the real numbers and
// nothing is sent until the user confirms it.
const T_CLOSE = ['close', 'cerrar', 'cierra', 'cierre'];
const T_OPEN = { open: '', abrir: '', abre: '', buy: 'LONG', long: 'LONG', compra: 'LONG', comprar: 'LONG', sell: 'SHORT', short: 'SHORT', vende: 'SHORT', vender: 'SHORT' };
const T_SIDE = { long: 'LONG', buy: 'LONG', compra: 'LONG', largo: 'LONG', short: 'SHORT', sell: 'SHORT', venta: 'SHORT', corto: 'SHORT' };
function parseTrade(text) {
  const w = (text.toLowerCase().match(/[a-záéíóúñ0-9]+/g) || []).filter((x) => !['un', 'una', 'en', 'de', 'a', 'el', 'la', 'mi', 'posicion', 'posición', 'operacion', 'operación', 'trade'].includes(x));
  if (w.length < 2 || w.length > 3) return null;
  let [verb, coin, extra = ''] = w;
  if (T_SIDE[coin] && extra) [coin, extra] = [extra, coin]; // "abre long SOL"
  let sym = coin.toUpperCase();
  if (!/^[A-Z0-9]{2,20}$/.test(sym) || T_SIDE[coin]) return null;
  if (!/(USDT|USDC)$/.test(sym)) sym += 'USDT';
  if (T_CLOSE.includes(verb) && !extra) return { action: 'close', symbol: sym };
  if (verb in T_OPEN) {
    let side = T_OPEN[verb];
    if (extra) {
      if (!T_SIDE[extra] || (side && T_SIDE[extra] !== side)) return null;
      side = T_SIDE[extra];
    }
    return { action: 'open', symbol: sym, side };
  }
  return null;
}
async function tradeTurn(c, intent) {
  const m = { role: 'assistant', kind: 'trade', intent, state: 'thinking', content: '' };
  c.messages.push(m);
  renderChat();
  const coin = intent.symbol.replace(/(USDT|USDC)$/, '');
  const say = (text, state = 'done', ok = true, payload = null) => {
    Object.assign(m, { content: text, state, ok, payload });
    saveChats();
    if (view === 'asistente' && c.id === chats.cur) renderChat();
  };
  await new Promise((r) => setTimeout(r, 500)); // a beat of thinking
  if (intent.action === 'close') {
    const t = S.trades.find((x) => x.symbol === intent.symbol && (x.status === 'open' || x.status === 'pending'));
    if (!t) {
      const open = S.trades.filter((x) => x.status === 'open' || x.status === 'pending').map((x) => x.coin).join(', ') || 'ninguna';
      return say(`No hay ninguna operación activa en **${coin}**. Activas ahora: ${open}.`, 'done', false);
    }
    if (t.status === 'pending') return say(`**${coin}** tiene una orden **${t.side === 'LONG' ? 'long' : 'short'}** pendiente a ${fmtN(t.entry)} que aún no ha entrado. Cancelarla la quita de ${t.mode === 'real' ? 'Bitunix' : 'la simulación'}.`, 'ask', true, { action: 'close', id: t.id });
    const u = unreal(t) + t.realized;
    const roi = (u / marginOf(t)) * 100;
    return say(`Tienes un **${t.side === 'LONG' ? 'long' : 'short'}** en **${coin}**: ${fmtN(t.qtyOpen)} @ ${fmtN(t.entry)}, ahora ${fmtN(t.last)}. ROI **${pctf(roi)}**, P&L **${usd(u)}**.\nCerrarla la cierra entera a mercado; su stop y sus TPs se van con ella.`, 'ask', true, { action: 'close', id: t.id });
  }
  if (!intent.side) return say(`¿Hacia dónde abro **${coin}**? Dime \`abre ${coin} long\` o \`abre ${coin} short\`.`, 'done', false);
  try {
    const p = await api('POST', '/api/trade/plan', { symbol: intent.symbol, side: intent.side });
    const real = p.mode === 'real';
    say(`Abriría un **${p.side === 'LONG' ? 'long' : 'short'}** en **${p.coin}**${real ? ' en tu cuenta **REAL** de Bitunix' : ' en simulación'}: **${fmtN(p.qty)}** a ${fmtN(p.entry)} (último ${fmtN(p.price)}), **${p.leverage}x**, margen ≈ **$${num(p.margin)}** (${p.pct}% de $${num(p.balance)}).\nStop **${fmtN(p.sl)}** (−${p.slPct}%) · objetivo **${fmtN(p.tp)}** (+${p.tpPct}%), y tu regla de break-even.`, 'ask', true, { action: 'open', symbol: p.symbol, side: p.side });
  } catch (e) {
    say(`No puedo abrir **${coin}**: ${e.message}.`, 'done', false);
  }
}
function tradeCard(m, i) {
  if (m.state === 'thinking') return `<div class="msg assistant"><div class="think"><span class="think-tog">${THINK}<span>Thinking</span></span></div></div>`;
  const act = m.state === 'ask'
    ? `<div class="tc-act"><button class="sbtn pri" data-trade-ok="${i}">${m.payload?.action === 'close' ? 'Cerrar' : 'Confirmar'}</button><button class="sbtn" data-trade-no="${i}">Cancelar</button></div>`
    : m.state === 'sending' ? `<div class="tc-res">${THINK}<span>Enviando…</span></div>`
    : m.result ? `<div class="tc-res ${m.ok ? 'up' : 'down'}">${m.ok ? '✓' : '✗'} ${md(m.result)}</div>` : '';
  return `<div class="msg assistant"><div class="ans">${md(m.content)}</div>${act}</div>`;
}
async function tradeDecide(i, ok) {
  const c = curChat();
  const m = c?.messages[i];
  if (!m || m.state !== 'ask') return;
  const coin = (m.payload?.symbol || m.intent.symbol).replace(/(USDT|USDC)$/, '');
  const finish = (result, good) => { Object.assign(m, { state: 'done', result, ok: good }); saveChats(); renderChat(); };
  if (!ok) return finish('Cancelado, no se envió nada.', true);
  m.state = 'sending';
  renderChat();
  try {
    if (m.payload.action === 'close') {
      S = await api('POST', `/api/trades/${m.payload.id}/close`);
      finish(`Hecho: **${coin}** cerrada.`, true);
    } else {
      const r = await api('POST', '/api/trade/open', { symbol: m.payload.symbol, side: m.payload.side });
      finish(`Enviada: **${r.trade.side === 'LONG' ? 'long' : 'short'} ${coin}** ${fmtN(r.trade.qty)} a ${fmtN(r.trade.entry)} (${r.trade.leverage}x)${r.trade.mode === 'real' ? ' en Bitunix' : ' en simulación'}. La ves en Unified Trading.`, true);
    }
  } catch (e) {
    finish(`No se pudo: ${e.message}.`, false);
  }
}
async function answer() {
  const c = ensureChat(); // the answer lands in this chat even if the user opens another meanwhile
  const history = c.messages.map(({ role, content }) => ({ role, content }));
  const m = { role: 'assistant', content: '', thinking: '', pending: true };
  c.messages.push(m);
  chatBusy = true;
  thinkOpen = false;
  chatAbort = new AbortController();
  renderChat();
  try {
    const r = await fetch('/api/llm/chat', { method: 'POST', signal: chatAbort.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stream: true, messages: history }) });
    if (r.status === 401) location.href = '/login';
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Error');
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        if (!line.trim()) continue;
        const o = JSON.parse(line);
        if (o.error) throw new Error(o.error);
        if (o.r) m.thinking += o.r;
        if (o.c) m.content += o.c;
        if (c.id === chats.cur) paintLive(m);
      }
    }
  } catch (e) {
    if (e.name !== 'AbortError') m.content = m.content ? `${m.content}\n\n(No pude terminar: ${e.message})` : `No pude responder: ${e.message}`;
  }
  delete m.pending;
  m.thinking = m.thinking.slice(-6000); // kept with the chat, trimmed for the browser storage
  m.content = m.content.trim() || (chatAbort?.signal.aborted ? '(detenido)' : '(sin respuesta)');
  c.messages.splice(0, Math.max(0, c.messages.length - 80));
  chatBusy = false;
  chatAbort = null;
  saveChats();
  if (view === 'asistente') renderChat();
}

// ------------------------------------------------------------------ settings panel (NeptuneX)

const TABS = [
  ['piloto', 'Señales', 'Neptune ejecuta las señales de Price Action: tú eliges tamaño, apalancamiento, stop, take profit y break-even.', I.sliders],
  ['conexion', 'Conexión', 'De dónde llegan las señales, tu cuenta de Bitunix y el modo.', I.link],
  ['avisos', 'Avisos', 'Un mensaje de Telegram cuando se abre, se cierra o pasa a break-even una operación.', I.bell],
  ['asistente', 'Asistente', 'El modelo de lenguaje del chat. Cualquier API compatible con OpenAI.', I.bot],
  ['cuenta', 'Cuenta', 'Contraseña del panel y sesión.', I.user],
];
const sw = (on, key) => `<button class="switch" role="switch" aria-checked="${Boolean(on)}" data-sw="${key}"><span></span></button>`;
const seg = (key, val, opts) => `<div class="seg">${opts.map(([v, l]) => `<button type="button" class="${String(val) === String(v) ? 'on' : ''}" data-seg="${key}" data-val="${v}">${l}</button>`).join('')}</div>`;
// NeptuneX settings controls: small right-aligned inputs, the unit inside the box.
const numin = (key, value, unit) => `<label class="sin-wrap"><input class="sin" inputmode="decimal" data-f="${key}" value="${value}" autocomplete="off" />${unit ? `<span>${unit}</span>` : ''}</label>`;
const txt = (id, value, ph, type = 'text') => `<input class="sin wide" id="${id}" type="${type}" value="${esc(value)}" placeholder="${esc(ph)}" autocomplete="off" spellcheck="false" />`;
const srow = (title, sub, right) => `<div class="srow"><div class="srow-l"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div><div class="srow-r">${right}</div></div>`;
const group = (...rows) => `<div class="sgroup">${rows.filter(Boolean).join('')}</div>`;
const val = (v) => `<span class="val">${v}</span>`;

/** The strategies to switch on / off: NeptuneX, Estrategia 3K, Punk (back in 2.8.0) and Scalper (2.9.0) always, plus any other seen ('trail' and 'bigcap',
 * the old names, count as NeptuneX: Big Cap became NeptuneX in 2.4.0, and 2.5.0 NeptuneX is its AI's 1h entries). */
// 2.23.0: the Oscillator, off until the user turns it on here. Only then does Price Action send its trades to this client.
const OSC = { pct: 1, lev: 10, max: 3, mode: 'pct', usdt: 20 }; // proposed the first time
const oscOn = (s) => s.follow?.oscillator !== false && Boolean(s.own?.oscillator) && s.exits?.oscillator?.own === true;
function oscSwitch() {
  if (oscOn(draft)) { draft.follow.oscillator = false; return; }
  if (!confirm(`En la prueba con 3 años de datos, los avisos del Oscillator perdieron de media un 0,14 % por operación.${S.settings.mode === 'real' ? '\n\nEstás en modo REAL: abrirá operaciones con tu dinero en Bitunix.' : ''}\n\n¿Encenderlo? Se aplica al pulsar Guardar.`)) return;
  draft.follow.oscillator = true;
  (draft.own ??= {}).oscillator ??= { ...OSC };
  const e = (draft.exits ??= {}).oscillator;
  if (e?.own !== true) draft.exits.oscillator = { own: true, sl: { ...draft.sl, auto: true }, tp: { ...draft.tp, auto: true }, be: { ...draft.be, mode: 'off' } };
}
const oscFixed = (o) => o.mode === 'usdt';
const oscSize = (o) => oscFixed(o) ? `Las que tenga abiertas a la vez pueden sumar hasta ${num((o.usdt ?? OSC.usdt) * o.lev * o.max, 0)} USDT en posiciones.` : `Las que tenga abiertas a la vez pueden sumar hasta ${num((o.pct / 100) * o.lev * o.max * 100, 0)} % de tu saldo en posiciones.`;
function oscSection(s) {
  const on = oscOn(s);
  const o = s.own?.oscillator || OSC;
  return `<div class="set-sec">Oscillator</div>
    ${group(
      srow('Operar los avisos del Oscillator', on ? 'Encendido: cada aviso del oscilador en velas de 15 minutos y 1 hora abre una operación.' : 'Apagado: no se abre ninguna de sus operaciones.', `<button class="switch" role="switch" aria-checked="${on}" data-osc><span></span></button>`),
      on ? srow('Tamaño por operación', 'El suyo propio: un % de tu saldo disponible o siempre la misma cantidad.', seg('own.oscillator.mode', oscFixed(o) ? 'usdt' : 'pct', [['pct', '% cuenta'], ['usdt', 'USDT fijo']])) : '',
      on && !oscFixed(o) ? srow('% de la cuenta', 'Margen de cada operación del Oscillator sobre tu saldo disponible.', numin('own.oscillator.pct', o.pct, '%')) : '',
      on && oscFixed(o) ? srow('Margen por operación', 'Lo que pone de margen en cada operación; con el apalancamiento, la posición es mayor. Si te queda menos saldo disponible, usa el que quede.', numin('own.oscillator.usdt', o.usdt ?? OSC.usdt, 'USDT')) : '',
      on ? srow('Apalancamiento', 'El suyo propio, distinto del general.', numin('own.oscillator.lev', o.lev, 'x')) : '',
      on ? srow('Operaciones a la vez', `${oscSize(o)} Va aparte de los otros límites.`, numin('own.oscillator.max', o.max, '')) : '',
    )}
    <p class="hint">Opera 19 monedas con el stop y el objetivo de cada aviso, y cierra a las 24 horas si no llegó a ninguno. En la prueba con 3 años de datos perdió de media un 0,14 % por operación: empieza en simulación y mira tus propios resultados. Necesita un webhook conectado en Price Action con plan Plus o Pro.</p>`;
}
function followList(seen) {
  const base = [['neptunex', { name: 'NeptuneX' }], ['3k', { name: 'Estrategia 3K' }], ['punk', { name: 'Punk' }], ['scalper', { name: 'Scalper' }]];
  const by = {};
  for (const [k0, v] of seen) {
    const k = k0 === 'trail' || k0 === 'bigcap' || k0 === 'neptunex-ia' ? 'neptunex' : k0;
    const o = by[k];
    by[k] = !o ? v : { ...o, signals: (o.signals || 0) + (v.signals || 0), lastSeen: [o.lastSeen, v.lastSeen].filter(Boolean).sort().pop() };
  }
  const out = base.map(([k, v]) => [k, { ...v, ...(by[k] || {}), name: v.name }]);
  for (const [k, v] of Object.entries(by)) if (!out.some(([x]) => x === k) && !['phases', 'smartmoney', 'manual', 'oscillator'].includes(k)) out.push([k, v]);
  return out;
}

/** 2.17.0: a training report: what it found, what would change, and the user's answer. */
function improvementCard(x) {
  const pc = (n) => `<b class="${tone(n)}">${n > 0 ? '+' : n < 0 ? '−' : ''}${fmtN(Math.abs(n)).replace('.', ',')} %</b>`;
  return `<section class="card imp">
    <div class="card-h"><div><div class="k">Resultado del entrenamiento · Scalper</div><h3>${esc(x.title)}</h3><p>${esc(x.lead)}</p></div></div>
    <div class="imp-t"><div class="imp-r k"><span>Simulación</span><span>Antes</span><span>Después</span></div>
      ${x.rows.map((r) => `<div class="imp-r"><span>${esc(r.name)}</span><span>${pc(r.before)}</span><span>${pc(r.after)}</span></div>`).join('')}</div>
    <p class="hint">${esc(x.base)}</p>
    <div class="imp-l"><b>Si aceptas</b><ul>${x.changes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>
    <p class="hint">${esc(x.warning)}</p>
    <div class="imp-a">${x.state === 'accepted'
      ? `<span class="tag ok">Aceptada</span><button class="pill-btn ghost" data-imp="${x.id}" data-act="undo">Deshacer</button>`
      : `<button class="pill-btn" data-imp="${x.id}" data-act="accept">Aceptar el cambio</button>${x.state === 'pending' ? `<button class="pill-btn ghost" data-imp="${x.id}" data-act="decline">No, seguir igual</button>` : '<span class="tag">No aceptada</span>'}`}</div>
  </section>`;
}

/** The stop, target and break-even rows: the general ones (at = '') or a strategy's own (at = 'exits.<key>.', 2.16.0). */
function exitRows(r, at = '') {
  return [
    srow('Stop loss', r.sl.auto ? 'El stop exacto de cada señal.' : 'A un % fijo del precio de entrada.', seg(`${at}sl.auto`, r.sl.auto, [[true, 'Estrategia'], [false, '%']])),
    r.sl.auto ? '' : srow('Stop loss %', 'Distancia desde la entrada, % del precio.', numin(`${at}sl.pct`, r.sl.pct, '%')),
    srow('Take profit', r.tp.auto ? 'Los TPs parciales de la estrategia.' : 'Un solo objetivo a un % del precio.', seg(`${at}tp.auto`, r.tp.auto, [[true, 'Estrategia'], [false, '%']])),
    r.tp.auto ? '' : srow('Take profit %', 'Distancia desde la entrada, % del precio.', numin(`${at}tp.pct`, r.tp.pct, '%')),
    srow('Break-even', r.be.mode === 'strategy' ? 'Cuando la estrategia mueve su stop a BE, el tuyo va a tu entrada.' : r.be.mode === 'off' ? 'El stop no se mueve a la entrada.' : 'Al avanzar el precio un %, o cuando la estrategia mueve su stop a BE (lo que llegue antes), el stop va a tu entrada.', seg(`${at}be.mode`, r.be.mode, [['strategy', 'Estrategia'], ['percent', '%'], ['off', 'No']])),
    r.be.mode === 'percent' ? srow('Break-even al avanzar', '% del precio a favor que activa el BE.', numin(`${at}be.pct`, r.be.pct, '%')) : '',
  ];
}
const exitText = (r) => `SL ${r.sl.auto ? 'estrategia' : `${fmtN(r.sl.pct)}%`} · TP ${r.tp.auto ? 'estrategia' : `${fmtN(r.tp.pct)}%`} · BE ${r.be.mode === 'off' ? 'no' : r.be.mode === 'strategy' ? 'estrategia' : `+${fmtN(r.be.pct)}%`}`;

function setPiloto() {
  const s = draft;
  const L = S.limits;
  const strategies = Object.entries(S.strategies || {});
  return `
    ${group(srow('Seguir las señales de Price Action', s.enabled ? 'Abre las operaciones que manda Price Action. Neptune no decide nada por su cuenta.' : 'En pausa: registra las señales pero no abre nada.', sw(s.enabled, 'enabled')))}
    <div class="set-sec">Tamaño y riesgo</div>
    ${group(
      srow('Tamaño por operación', s.size?.mode === 'usdt' ? 'Un margen fijo en USDT en cada operación.' : 'Un % de tu saldo disponible en cada operación.', seg('size.mode', s.size?.mode || 'pct', [['pct', '% cuenta'], ['usdt', 'USDT fijo']])),
      s.size?.mode === 'usdt'
        ? srow('Margen por operación', 'Lo que se pone de margen en cada operación (con el apalancamiento, la posición es mayor).', numin('size.usdt', s.size.usdt, 'USDT'))
        : srow('% de la cuenta', 'Margen de cada operación sobre tu saldo disponible.', numin('accountPct', s.accountPct, '%')),
      s.size?.mode === 'usdt'
        ? srow('Margen por operación · Scalper', 'Margen fijo de cada trade del Scalper. 0 = el mismo importe que las demás.', numin('size.scalperUsdt', s.size.scalperUsdt ?? 0, 'USDT'))
        : srow('% de la cuenta · Scalper', 'Margen de cada trade del Scalper sobre tu saldo disponible. 0 = el mismo % que las demás.', numin('scalperPct', s.scalperPct ?? 0, '%')),
      srow('Operaciones a la vez', `Abiertas a la vez, de 1 a ${L.maxOpenCap}; las entradas pendientes no cuentan (hasta otras tantas esperando, se cancelan al llegar al máximo). Una sola por par. Los trades del Scalper van aparte (su límite es tu «Máximo Scalper» o, con 0, el que ya tenías en Price Action), y los de NeptuneX también si pones tu «Máximo NeptuneX».`, numin('maxOpen', s.maxOpen ?? L.maxOpen, '')),
      srow('Máximo NeptuneX', 'Operaciones de NeptuneX a la vez, de 1 a 10: este número manda sobre el que elegiste en Price Action y va aparte de los otros límites (como mucho la mitad en un sentido). 0 = el de Price Action (4 al empezar).', numin('nxMax', s.nxMax ?? 0, '')),
      srow('Máximo Scalper', 'Operaciones del Scalper a la vez, de 1 a 10: va aparte de los otros límites. 0 = el que ya tenías en Price Action (3 si lo acabas de conectar). Para recibir sus trades, conéctalo en Price Action (Agente Scalper).', numin('scalperMax', s.scalperMax ?? 0, '')),
      srow('Mitad por sentido', s.halfSide !== true ? 'Sin control: NeptuneX y el Scalper pueden usar todos sus huecos en el mismo sentido (long o short).' : 'NeptuneX y el Scalper abren como mucho la mitad de sus operaciones en un mismo sentido (long o short).', sw(s.halfSide === true, 'halfSide')),
      srow('Máximo por dirección', 'Operaciones abiertas a la vez en el mismo sentido (long o short); al llegar, se cancelan las entradas de ese sentido que esperan. 0 = sin límite. No cuenta los del Scalper ni, si pones tu máximo de NeptuneX, los de NeptuneX.', numin('maxSide', s.maxSide ?? 0, '')),
      srow('Pérdida máxima del día · %', 'Si las operaciones cerradas hoy pierden este % de la cuenta, no se abre nada más hasta las 00:00 UTC y se cancelan las entradas que esperan. Las abiertas siguen con su stop y su objetivo. 0 = desactivada.', numin('dayLoss.pct', s.dayLoss?.pct ?? 0, '%')),
      srow('Pérdida máxima del día · USDT', 'Lo mismo, con una cantidad fija. Si pones las dos, cuenta la que llegue antes. 0 = desactivada.', numin('dayLoss.usdt', s.dayLoss?.usdt ?? 0, 'USDT')),
      srow('Apalancamiento', s.leverage.auto ? 'Cada señal trae el suyo.' : 'El mismo para todas las operaciones.', seg('leverage.auto', s.leverage.auto, [[true, 'Estrategia'], [false, 'Fijo']])),
      s.leverage.auto ? '' : srow('Apalancamiento fijo', 'Para todas las operaciones.', numin('leverage.value', s.leverage.value, 'x')),
      s.mode === 'paper' ? srow('Saldo de la simulación', 'Con qué saldo opera el modo simulación.', numin('paperBalance', s.paperBalance, 'USDT')) : '',
    )}
    <div class="set-sec">Smart Money · premium</div>
    ${group(
      srow('Seguir Smart Money', s.smart?.enabled === false ? 'No se abren sus señales.' : 'Ruptura de áreas SMC en 4h, solo BTC, ETH, BCH y SOL. No cuenta en el límite de operaciones a la vez.', sw(s.smart?.enabled !== false, 'smart.enabled')),
      s.smart?.enabled === false ? '' : srow('% de la cuenta', `Margen de cada operación de Smart Money sobre el saldo de ${S.secrets.smApiKey ? 'su propia cuenta' : 'tu cuenta'}. Con 10 % a 10x la posición es tu saldo entero.`, numin('smart.pct', s.smart?.pct ?? 10, '%')),
      s.smart?.enabled === false ? '' : srow('Cuenta', S.secrets.smApiKey ? 'Su propia cuenta de Bitunix: las señales van allí solas.' : 'La principal. Puedes darle su propia cuenta en Ajustes › Bitunix.', `<span class="tag ${S.secrets.smApiKey ? 'ok' : ''}">${S.secrets.smApiKey ? 'propia' : 'principal'}</span>`),
    )}
    ${oscSection(s)}
    <div class="set-sec">Salidas generales</div>
    ${group(
      ...exitRows(s),
      srow('Break-even en TP1', 'Al cobrar el TP1, el stop pasa a la entrada media.', sw(s.tp1?.be !== false, 'tp1.be')),
    )}
    ${(S.improvements || []).length ? `<div class="set-sec">Mejoras del entrenamiento</div>${S.improvements.map(improvementCard).join('')}` : ''}
    <div class="set-sec">Salidas por estrategia</div>
    ${followList(strategies).filter(([k]) => s.follow?.[k] !== false).map(([k, v]) => {
      const e = s.exits?.[k];
      const own = e?.own === true;
      return group(
        srow(esc(v.name), `${own ? 'Propias' : 'Las generales'}: ${exitText(own ? e : s)}`, seg(`exits.${k}.own`, own, [[false, 'Generales'], [true, 'Propias']])),
        ...(own ? exitRows(e, `exits.${k}.`) : []),
      );
    }).join('')}
    <p class="hint">Con «Propias», esa estrategia usa su stop, su take profit y su break-even; por ejemplo, el stop de la estrategia con un take profit tuyo. Con «Generales» usa los de arriba. Vale para las operaciones nuevas: las abiertas no cambian.</p>
    <div class="set-sec">Estrategias</div>
    ${group(...followList(strategies).map(([k, v]) => {
      const on = s.follow?.[k] !== false;
      const seen = v.signals ? `${v.signals} señales · última ${day(v.lastSeen)} ${time(v.lastSeen)}` : 'Esperando señales';
      return srow(esc(v.name), on ? seen : 'Desactivada: sus señales nuevas no se abren.', sw(on, `follow.${k}`));
    }))}
    <p class="hint">Elige qué estrategias quieres recibir: las apagadas se bloquean aquí y sus señales nuevas no se abren (las operaciones ya abiertas siguen hasta cerrarse). Si llega una estrategia nueva, se sigue con estos mismos ajustes.</p>
    <div class="set-sec">Monedas de NeptuneX</div>
    ${group(...(S.coinGroups || []).map((g) => {
      const gs = s.groups?.[g.key] || { on: true, fixed: false, lev: 10 };
      const coins = g.coins.join(', ');
      if (gs.on === false) return srow(esc(g.name), `Apagado: NeptuneX no abre sus monedas. ${esc(coins)}`, sw(false, `groups.${g.key}.on`));
      const lev = gs.fixed ? `apalancamiento fijo ${gs.lev}x` : 'apalancamiento general';
      return srow(esc(g.name), `${esc(coins)} · ${lev}`, `<span class="grp-r">${seg(`groups.${g.key}.fixed`, Boolean(gs.fixed), [[false, 'General'], [true, 'Fijo']])}${gs.fixed ? numin(`groups.${g.key}.lev`, gs.lev, 'x') : ''}${sw(true, `groups.${g.key}.on`)}</span>`);
    }))}
    <p class="hint">Solo para las señales de NeptuneX: apaga un grupo para no operar sus monedas, o dale su propio apalancamiento (Fijo). «General» usa el apalancamiento de Tamaño y riesgo. Las operaciones ya abiertas no cambian.</p>
    <div class="set-sec">Lista negra de monedas</div>
    ${group(srow('Monedas que no se abren', (s.blacklist || []).length ? `${(s.blacklist || []).length} en la lista: ninguna estrategia las abre en tu cuenta.` : 'Vacía: se abren todas las monedas que lleguen.', `<input class="sin wide" id="blacklist" value="${esc((s.blacklist || []).join(', '))}" placeholder="PEPE, DOGE, WIF" autocomplete="off" spellcheck="false" />`))}
    <p class="hint">Escribe las monedas separadas por comas (por ejemplo <b>PEPE, DOGE</b>) y pulsa Guardar. Vale para todas las estrategias (NeptuneX, Scalper, 3K…) y solo en tu Neptune: los demás usuarios siguen recibiéndolas. Las operaciones ya abiertas siguen hasta cerrarse, y tus trades manuales se pueden abrir igual.</p>
    <div class="set-sec">Seguridad fija</div>
    ${group(
      srow('Deslizamiento máximo', 'Sobre el precio de entrada de la estrategia.', val(`${L.slipPct}%`)),
      srow('Entrada sin llenar', 'Se cancela pasado este tiempo.', val(`${L.entryExpiryMin} min`)),
    )}`;
}
function setConexion() {
  const code = connectCode(`${location.origin}/webhook`, S.secrets.hookSecret);
  const linked = Boolean(lastHook());
  const localHost = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/.test(location.hostname);
  const real = S.settings.mode === 'real';
  return `
    <div class="set-sec">Señales</div>
    ${group(
      srow('Estado', linked ? 'Ya llegan señales a tu Neptune.' : 'Esperando la primera señal.', `<span class="tag ${linked ? 'ok' : ''}">${linked ? 'conectada' : 'esperando'}</span>`),
      srow('Código de conexión', 'Pégalo en la Plataforma: Configuración › Webhooks › Kit de Desarrollo.', `<div class="inl"><input class="sin wide mono" readonly value="${esc(code)}" /><button class="sbtn pri" data-copy="${esc(code)}">Copiar</button></div>`),
      srow('Generar uno nuevo', 'El código actual deja de valer.', '<button class="sbtn" id="rotateHook">Regenerar</button>'),
    )}
    ${S.referral?.on ? `<div class="set-sec">Cuenta referida</div>
    ${group(srow('Verificación', S.referral.ok ? `Cuenta de Bitunix ${esc(S.referral.uid || '')} verificada: puedes operar en real.` : esc(S.referral.message || 'El modo real es solo para cuentas registradas con el enlace de referido de PunkChainer.'), `<div class="inl"><span class="tag ${S.referral.ok ? 'ok' : ''}">${S.referral.ok ? 'verificada' : 'sin verificar'}</span><button class="sbtn" id="refCheck">Verificar</button></div>`))}
    ${!S.referral.ok && S.referral.referralUrl ? `<p class="hint">Regístrate en Bitunix con el <a class="linkbtn" href="${esc(S.referral.referralUrl)}" target="_blank" rel="noopener">enlace de referido</a> y crea las claves en esa cuenta.</p>` : ''}` : ''}
    ${localHost ? '<p class="hint">Estás entrando por una dirección local: abre el panel con la dirección pública de tu VPS para que el código lleve la dirección correcta.</p>' : ''}
    <div class="set-sec">Cuenta de Bitunix</div>
    ${group(
      srow('API key', S.secrets.apiKey ? `Guardada: ${esc(S.secrets.apiKey)}` : 'Con permiso de futuros, sin permiso de retiro.', txt('apiKey', '', S.secrets.apiKey ? 'Escribe para cambiarla' : 'API key')),
      srow('Secret', S.secrets.apiSecret ? 'Guardado.' : 'Solo se guarda en tu servidor.', txt('apiSecret', '', S.secrets.apiSecret ? '••••••••' : 'Secret', 'password')),
      srow('Conexión', 'Comprueba las claves contra Bitunix.', '<div class="inl"><button class="sbtn" id="testKeys">Probar</button><button class="sbtn pri" id="saveKeys">Guardar claves</button></div>'),
    )}
    <p class="hint">Cuenta en modo one-way. Si puedes, limita la key a la IP de tu VPS.</p>
    <div class="set-sec">Cuenta de Smart Money (opcional)</div>
    ${group(
      srow('API key', S.secrets.smApiKey ? `Guardada: ${esc(S.secrets.smApiKey)}. Smart Money opera en esta cuenta.` : 'Vacía: Smart Money opera en tu cuenta principal. Usa una subcuenta de Bitunix para separarla.', txt('smApiKey', '', S.secrets.smApiKey ? 'Escribe para cambiarla' : 'API key')),
      srow('Secret', S.secrets.smApiSecret ? 'Guardado.' : 'Solo se guarda en tu servidor.', txt('smApiSecret', '', S.secrets.smApiSecret ? '••••••••' : 'Secret', 'password')),
      srow('Conexión', 'Las señales de Smart Money se enrutan solas a esta cuenta.', `<div class="inl">${S.secrets.smApiKey ? '<button class="sbtn" id="testSmKeys">Probar</button><button class="sbtn" id="clearSmKeys">Usar la principal</button>' : ''}<button class="sbtn pri" id="saveSmKeys">Guardar claves</button></div>`),
    )}
    <div class="set-sec">Modo</div>
    ${group(srow(real ? 'Modo real' : 'Simulación', real ? 'Las nuevas operaciones se abren en tu cuenta de Bitunix.' : 'En papel con precios reales de Bitunix. Sin dinero.', `<button class="sbtn ${real ? '' : 'warn'}" id="modeBtn">${real ? 'Volver a simulación' : 'Pasar a real'}</button>`))}`;
}
function setAsistente() {
  const l = S.llm;
  return `
    ${group(
      srow('Estado', 'OpenAI, OpenRouter, Ollama, vLLM, SGLang, LM Studio… o Anthropic.', `<span class="tag ${l.ready ? 'ok' : ''}">${l.ready ? 'listo' : 'sin configurar'}</span>`),
      srow('URL base', S.settings.llm.baseUrl ? 'Guardada. Escribe otra para cambiarla.' : 'La dirección de la API, terminada en /v1.', txt('llmUrl', '', S.settings.llm.baseUrl ? 'Guardada (oculta)' : 'https://api.openai.com/v1')),
      srow('Modelo', 'El nombre exacto del modelo.', txt('llmModel', draft.llm.model, 'gpt-4o-mini')),
      srow('API key', l.hasKey ? 'Guardada en tu servidor.' : 'Opcional en modelos locales.', `<div class="inl">${txt('llmKey', '', l.hasKey ? '••••••••' : 'sk-…', 'password')}${l.hasKey ? `<button class="sbtn icon" id="llmClearKey" title="Borrar key">${I.x}</button>` : ''}</div>`),
      srow('Probar', 'Envía un mensaje corto al modelo.', '<button class="sbtn" id="llmTest">Probar conexión</button>'),
    )}
    <p class="hint">Al preguntar, tus ajustes, operaciones y registro se envían al modelo que elijas. El asistente solo lee: nunca abre ni cierra nada.</p>`;
}
function setAvisos() {
  const tg = S.telegram;
  const d = draft.telegram;
  return `
    <div class="set-sec">Telegram</div>
    ${group(
      srow('Estado', tg.ready ? 'Los avisos están activos.' : 'Pon el token de tu bot y tu chat ID.', `<span class="tag ${tg.ready ? 'ok' : ''}">${tg.ready ? 'activo' : 'sin configurar'}</span>`),
      srow('Token del bot', tg.hasToken ? 'Guardado en tu servidor. Escribe otro para cambiarlo.' : 'Te lo da @BotFather al crear el bot.', `<div class="inl">${txt('tgToken', '', tg.hasToken ? '••••••••' : '123456:ABC…', 'password')}${tg.hasToken ? `<button class="sbtn icon" id="tgClear" title="Borrar token">${I.x}</button>` : ''}</div>`),
      srow('Chat ID', 'Tu número de chat (o el de un grupo / canal).', txt('tgChat', d.chatId, '123456789')),
      srow('Probar', 'Envía un mensaje de prueba.', '<button class="sbtn" id="tgTest">Enviar prueba</button>'),
    )}
    <div class="set-sec">Qué avisar</div>
    ${group(
      srow('Operación abierta', 'Cuando la entrada se ejecuta.', sw(d.open, 'telegram.open')),
      srow('Operación cerrada', 'Por stop, objetivo, la estrategia o a mano, con el resultado.', sw(d.close, 'telegram.close')),
      srow('Break-even', 'Cuando el stop pasa a tu entrada.', sw(d.be, 'telegram.be')),
      srow('Take profits parciales', 'Cada TP cobrado.', sw(d.tp, 'telegram.tp')),
    )}
    <p class="hint">¿Cómo se consigue el token y el chat ID? Mira <button class="linkbtn" data-v="ayuda" data-help="telegram">Ayuda › Avisos por Telegram</button>.</p>`;
}
function setCuenta() {
  return `
    <div class="set-sec">Contraseña</div>
    ${group(
      srow('Contraseña actual', '', txt('pwCur', '', '••••••••', 'password')),
      srow('Nueva contraseña', 'Mínimo 8 caracteres.', txt('pwNew', '', '••••••••', 'password')),
      srow('Repite la nueva', 'Cierra la sesión en los demás navegadores.', `<div class="inl">${txt('pwRep', '', '••••••••', 'password')}<button class="sbtn pri" id="pwGo">Guardar</button></div>`),
    )}
    <div class="set-sec">Sesión</div>
    ${group(
      srow('Cerrar sesión', 'Sal del panel en este navegador.', '<button class="sbtn warn" id="logoutMenu">Salir</button>'),
    )}
    <div class="set-sec">Versión</div>
    ${group(
      srow('Versión', `Neptune Client · MIT · open source${updText() ? ` · ${updText()}` : ''}`, val(`v${esc(S.version)}`)),
      srow('Actualización automática', 'Cada 15 minutos busca la versión nueva y se instala sola cuando no hay ninguna operación abriéndose. Tus ajustes, claves y operaciones se conservan.', '<span class="tag ok">siempre activa</span>'),
      srow('Buscar ahora', 'Comprueba si hay una versión nueva y, si la hay, la instala.', '<button class="sbtn" id="updNow">Buscar</button>'),
    )}`;
}
function updText() {
  const u = S.update || {};
  const v = u.latest ? `v${esc(u.latest)}` : '';
  return {
    current: 'estás en la última versión',
    checking: 'buscando versión nueva…',
    downloading: `descargando ${v}…`,
    restarting: `instalando ${v}: se reinicia en unos segundos`,
    ready: `${v} descargada: reinicia Neptune para aplicarla`,
    failed: esc(u.error || ''),
    error: esc(u.error || ''),
    unsupported: 'actualiza con git pull (ver Ayuda)',
  }[u.status] || '';
}
const dirty = () => setTab === 'piloto' ? JSON.stringify(draft) !== JSON.stringify({ ...S.settings, llm: draft.llm }) : setTab === 'asistente' || setTab === 'avisos';
function renderSettings(bodyOnly = false) {
  const box = $('#settings');
  const [id, title, sub] = TABS.find((t) => t[0] === setTab);
  const body = { piloto: setPiloto, conexion: setConexion, avisos: setAvisos, asistente: setAsistente, cuenta: setCuenta }[id]();
  const saves = id === 'piloto' || id === 'asistente' || id === 'avisos';
  if (bodyOnly && $('#setBody')) {
    const sc = $('#setBody').scrollTop;
    $('#setBody').innerHTML = body;
    $('#setBody').scrollTop = sc;
    $('#setSave') && ($('#setSave').disabled = !dirty());
    return;
  }
  box.innerHTML = `<div class="set-box">
    <aside class="set-nav"><div class="ttl">Ajustes</div>${TABS.map(([t, l, , ic]) => `<button class="set-tab${t === id ? ' on' : ''}" data-tab="${t}">${ic}<span>${l}</span></button>`).join('')}</aside>
    <div class="set-main">
      <header class="set-h"><div><h2>${title}</h2><p>${sub}</p></div>
        <div class="set-h-act">${saves ? `<button class="set-save" id="setSave" ${dirty() ? '' : 'disabled'}>Guardar</button>` : ''}<button class="round-x" data-set-close aria-label="Cerrar">${I.x}</button></div></header>
      <div class="set-body" id="setBody">${body}</div>
    </div></div>`;
}
function openSettings(tab = 'piloto') {
  setTab = tab;
  draft = structuredClone({ ...S.settings, llm: { ...S.settings.llm } });
  closeSheet();
  $('#menu').hidden = true;
  $('#settings').hidden = false;
  renderSettings();
}
function closeSettings() {
  setTab = null;
  $('#settings').hidden = true;
  $('#settings').innerHTML = '';
}

// ------------------------------------------------------------------ render & chrome

function chrome() {
  const real = S.settings.mode === 'real';
  const m = $('#mode');
  m.className = `chip${real ? ' real' : ''}`;
  $('.lbl', m).textContent = `${real ? 'Real' : 'Simulación'}${S.settings.enabled ? '' : ' · pausa'}`;
  $('.dot', m).className = `dot${S.settings.enabled ? ' live' : ' off'}`;
  $('#hook').innerHTML = `<span class="dot ${lastHook() ? '' : 'off'}"></span>Señales <b>${lastHook() ? 'ok' : 'esperando'}</b>`;
  $('#sbMode').textContent = `${real ? 'real' : 'simulación'} · ${S.settings.enabled ? 'piloto activo' : 'en pausa'}`;
  $('#ver').textContent = S.version || '2.0';
  const on = (c) => (view === 'asistente' && c.id === chats.cur ? ' on' : '');
  const list = chats.list.filter((c) => c.messages.length);
  $('#sbChats').innerHTML = list.length ? list.map((c) => `<div class="conv${on(c)}" data-chat="${c.id}" role="button" tabindex="0">
      <svg viewBox="0 0 24 24"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>
      <div class="conv-t"><p>${esc(chatTitle(c))}</p></div>
      <button class="conv-x" data-chat-del="${c.id}" aria-label="Borrar conversación">${I.x}</button></div>`).join('') : '<div class="conv-empty">Aún no hay conversaciones.</div>';
  $('#mChats').innerHTML = list.length ? list.map((c) => `<button class="m-chatrow${on(c)}" data-chat="${c.id}"><span>${esc(chatTitle(c))}</span></button>`).join('') : '<div class="m-chatrow dim">Aún no hay conversaciones</div>';
  $$('[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === view && (b.classList.contains('nav-i') || b.classList.contains('m-item'))));
}

function render() {
  if (!S) return;
  chrome();
  if (!$('#stream').hidden) renderStream();
  loadSparks();
  if (tradeOpen) renderTrade();
  const v = $('#view');
  v.classList.toggle('chatmode', view === 'asistente');
  // Views that hold the user's input or reading position are not redrawn on live updates.
  if (view === 'asistente') { if (render.lastView !== 'asistente') renderChat(); render.lastView = view; return; }
  if (view === 'ayuda') { if (render.lastView !== 'ayuda') v.innerHTML = window.NeptuneHelp.html(helpQ); render.lastView = view; return; }
  if (view === 'registro' && render.lastView === 'registro') { $('#logList').innerHTML = evRows(S.events, logQ); return; }
  v.innerHTML = view === 'registro' ? registro() : view === 'historial' ? historial() : trading();
  render.lastView = view;
}
const rerender = () => { render.lastView = null; render(); };
const rerenderSoft = () => { if (view === 'trading') rerender(); if (tradeOpen) renderTrade(); };

function go(v) {
  view = v;
  closeSheet();
  $('#menu').hidden = true;
  scrollTo(0, 0);
  rerender();
}
const openSheet = () => { $('#sheet').hidden = false; };
const closeSheet = () => { $('#sheet').hidden = true; };
function foldSidebar(closed) {
  document.documentElement.classList.toggle('sb-closed', closed);
  try { localStorage.setItem('nc-sb', closed ? 'closed' : 'open'); } catch {}
}

function setPath(obj, path, val) {
  const ks = path.split('.');
  let o = obj;
  for (const k of ks.slice(0, -1)) o = o[k];
  o[ks.at(-1)] = val;
}
/** A strategy that gets its own exits for the first time starts from the general ones. */
function seedExits(path) {
  const k = /^exits\.([^.]+)\.own$/.exec(path)?.[1];
  if (k) (draft.exits ??= {})[k] ??= structuredClone({ own: false, sl: draft.sl, tp: draft.tp, be: draft.be });
}
const getPath = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);

// ------------------------------------------------------------------ events

document.addEventListener('submit', (e) => {
  if (e.target.id !== 'chatForm') return;
  e.preventDefault();
  ask($('#chatIn').value);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!$('#resetModal').hidden) $('#resetModal').hidden = true;
    else if (man) closeManual();
    else if (tradeOpen) { $('#trade').hidden = true; tradeOpen = null; }
    else if (!$('#stream').hidden) $('#stream').hidden = true;
    else if (setTab) closeSettings();
    else closeSheet();
  }
  if (e.target.id === 'chatIn' && e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    ask(e.target.value);
  }
});

document.addEventListener('click', async (e) => {
  if (!e.target.closest('#menu, [data-menu]')) $('#menu').hidden = true;
  if (e.target.id === 'settings') return closeSettings(); // backdrop
  if (e.target.id === 'stream') { $('#stream').hidden = true; return; }
  if (e.target.id === 'manual') return closeManual();
  if (e.target.id === 'trade') { $('#trade').hidden = true; tradeOpen = null; return; }
  const row = e.target.closest('[data-trade]');
  if (row && !e.target.closest('button')) { tradeOpen = row.dataset.trade; $('#trade').innerHTML = ''; $('#trade').hidden = false; return renderTrade(); }
  if (e.target.closest('.composer') && !e.target.closest('button, textarea')) $('#chatIn')?.focus();
  const conv = e.target.closest('.conv');
  if (conv && !e.target.closest('.conv-x')) return openChat(conv.dataset.chat);
  const el = e.target.closest('button');
  if (!el) return;
  try {
    if (el.dataset.copyCode !== undefined) return copyText(el.closest('.h-code').querySelector('code').textContent);
    if (el.dataset.help) { if (!$('#settings').hidden) closeSettings(true); go('ayuda'); return setTimeout(() => document.getElementById(`h-${el.dataset.help}`)?.scrollIntoView({ block: 'start' }), 50); }
    if (el.dataset.v) return go(el.dataset.v);
    if (el.dataset.settings) { if (man) closeManual(); return openSettings(el.dataset.settings); }
    if (el.dataset.tab) {
      const keep = draft;
      openSettings(el.dataset.tab);
      if (keep) draft = keep; // unsaved changes survive switching tabs
      return renderSettings();
    }
    if (el.dataset.setClose !== undefined) return closeSettings();
    if (el.dataset.stream !== undefined) { streamQ = ''; $('#stream').innerHTML = ''; $('#stream').hidden = false; return renderStream(); }
    if (el.dataset.streamClose !== undefined) { $('#stream').hidden = true; return; }
    if (el.dataset.sheetClose !== undefined) return closeSheet();
    if (el.id === 'mOpen') return openSheet();
    if (el.id === 'sbFold') return foldSidebar(true);
    if (el.id === 'sbOpen') return document.documentElement.classList.contains('sb-closed') && foldSidebar(false);
    if (el.dataset.menu !== undefined) { $('#menu').hidden = !$('#menu').hidden; return; }
    if (el.dataset.thinkTog !== undefined) {
      thinkOpen = !thinkOpen;
      const live = chatLog.find((x) => x.pending);
      if (live) $('#liveMsg .think').outerHTML = thinkBlock(live);
      return;
    }
    if (el.dataset.manual !== undefined) return openManual();
    if (el.dataset.manClose !== undefined) return closeManual();
    if (el.dataset.manCoin) { man.coin = el.dataset.manCoin; return manRefresh(); }
    if (el.dataset.manSide) { man.side = el.dataset.manSide; return manRefresh(); }
    if (el.id === 'manGo') {
      man.busy = true; renderManual(true);
      try {
        const r = await api('POST', '/api/trade/open', { symbol: man.plan.symbol, side: man.plan.side });
        closeManual();
        toast(`${r.trade.side === 'LONG' ? 'Long' : 'Short'} ${r.trade.symbol} enviado${r.trade.mode === 'real' ? ' a Bitunix' : ' (simulación)'}`);
        return go('trading');
      } catch (err) { man.busy = false; man.error = `No se pudo abrir: ${err.message}.`; return renderManual(true); }
    }
    if (el.dataset.tradeClose !== undefined) { $('#trade').hidden = true; tradeOpen = null; return; }
    if (el.dataset.chartTog !== undefined) {
      chartOpen = !chartOpen;
      try { localStorage.setItem('nc-chart', chartOpen ? 'open' : 'closed'); } catch {}
      return rerender();
    }
    if (el.dataset.tradeOk) return tradeDecide(Number(el.dataset.tradeOk), true);
    if (el.dataset.tradeNo) return tradeDecide(Number(el.dataset.tradeNo), false);
    if (el.dataset.chat) return openChat(el.dataset.chat);
    if (el.dataset.chatDel) { if (confirm('¿Borrar este chat?')) deleteChat(el.dataset.chatDel); return; }
    if (el.dataset.newChat !== undefined) return newChat();
    if (el.dataset.ask) return ask(el.dataset.ask);
    if (el.dataset.copyMsg) return copyText(chatLog[Number(el.dataset.copyMsg)]?.content || '');
    if (el.id === 'chatRetry') { if (chatLog.at(-1)?.role === 'assistant') chatLog.pop(); return answer(); }
    if (el.id === 'chatSend' && chatBusy) { chatAbort?.abort(); return; }
    if (el.dataset.osc !== undefined) { oscSwitch(); return renderSettings(true); }
    if (el.dataset.sw) { setPath(draft, el.dataset.sw, !getPath(draft, el.dataset.sw)); return renderSettings(true); }
    if (el.dataset.seg) { const v = el.dataset.val; seedExits(el.dataset.seg); setPath(draft, el.dataset.seg, v === 'true' ? true : v === 'false' ? false : v); return renderSettings(true); }
    if (el.id === 'setSave') {
      if (setTab === 'avisos') {
        S = await api('PUT', '/api/telegram', { token: $('#tgToken').value, chatId: $('#tgChat').value, open: draft.telegram.open, close: draft.telegram.close, be: draft.telegram.be, tp: draft.telegram.tp });
        toast('Avisos guardados');
      } else if (setTab === 'asistente') {
        S = await api('PUT', '/api/llm', { baseUrl: $('#llmUrl').value.trim() || S.settings.llm.baseUrl, model: $('#llmModel').value, apiKey: $('#llmKey').value });
        toast('Asistente guardado');
      } else {
        S = await api('PUT', '/api/settings', draft);
        toast('Ajustes guardados');
      }
      draft = structuredClone({ ...S.settings, llm: { ...S.settings.llm } });
      renderSettings();
      return rerender();
    }
    if (el.dataset.imp) {
      const act = el.dataset.act;
      if (setTab && dirty() && !confirm('Tienes ajustes sin guardar y se perderán. ¿Seguir?')) return;
      el.disabled = true;
      try { S = await api('POST', '/api/improvements', { id: el.dataset.imp, action: act }); } finally { el.disabled = false; }
      toast(act === 'accept' ? 'Aceptada: vale para los trades nuevos del Scalper' : act === 'undo' ? 'Deshecho: vuelven tus salidas de antes' : 'Nada cambia. La tienes en Ajustes › Señales');
      if (setTab) { draft = structuredClone({ ...S.settings, llm: { ...S.settings.llm } }); renderSettings(); }
      return rerender();
    }
    if (el.id === 'updNow') { toast('Buscando versión nueva…'); S = await api('POST', '/api/update/check'); toast(updText() || 'Hecho', S.update?.status === 'error' || S.update?.status === 'failed'); return renderSettings(); }
    if (el.id === 'toggleAuto') { S = await api('PUT', '/api/settings', { ...S.settings, enabled: !S.settings.enabled }); toast(S.settings.enabled ? 'Siguiendo las señales de Price Action' : 'En pausa: las señales no se abren'); return rerender(); }
    if (el.dataset.copy) return copyText(el.dataset.copy);
    if (el.id === 'rotateHook') {
      if (!confirm('El código actual dejará de valer y tendrás que pegarlo otra vez en la Plataforma. ¿Seguir?')) return;
      S = await api('POST', '/api/secrets/rotate'); toast('Código nuevo listo'); return renderSettings();
    }
    if (el.id === 'saveKeys') { S = await api('PUT', '/api/secrets', { apiKey: $('#apiKey').value, apiSecret: $('#apiSecret').value }); toast('Claves guardadas'); return renderSettings(); }
    if (el.id === 'saveSmKeys') { S = await api('PUT', '/api/secrets', { smApiKey: $('#smApiKey').value, smApiSecret: $('#smApiSecret').value }); toast('Cuenta de Smart Money guardada'); return renderSettings(); }
    if (el.id === 'clearSmKeys') { S = await api('PUT', '/api/secrets', { smClear: true }); toast('Smart Money vuelve a la cuenta principal'); return renderSettings(); }
    if (el.id === 'testSmKeys') { const r = await api('POST', '/api/exchange/test?account=smart'); return toast(r.ok ? `Cuenta Smart Money · disponible ${Number(r.available).toFixed(2)} USDT` : r.error, !r.ok); }
    if (el.id === 'testKeys') { const r = await api('POST', '/api/exchange/test'); return toast(r.ok ? `Conectado · disponible ${Number(r.available).toFixed(2)} USDT` : r.error, !r.ok); }
    if (el.id === 'refCheck') { toast('Verificando…'); S = await api('POST', '/api/referral/check'); toast(S.referral.ok ? 'Cuenta verificada' : S.referral.message || 'Sin verificar', !S.referral.ok); return renderSettings(); }
    if (el.id === 'tgTest') { toast('Enviando…'); const r = await api('POST', '/api/telegram/test'); return toast(r.ok ? 'Mensaje enviado: mira tu Telegram' : r.error, !r.ok); }
    if (el.id === 'tgClear') { S = await api('PUT', '/api/telegram', { clearToken: true }); toast('Token borrado'); return renderSettings(); }
    if (el.id === 'llmClearKey') { S = await api('PUT', '/api/llm', { clearKey: true }); toast('Key borrada'); return renderSettings(); }
    if (el.id === 'llmTest') { toast('Probando…'); const r = await api('POST', '/api/llm/test'); return toast(r.ok ? `El modelo responde: ${r.reply}` : r.error, !r.ok); }
    if (el.id === 'modeBtn') {
      if (S.settings.mode === 'real') { S = await api('POST', '/api/mode', { mode: 'paper' }); toast('Simulación activada'); renderSettings(); return rerender(); }
      $('#realConfirm').value = '';
      $('#realModal').hidden = false;
      return $('#realConfirm').focus();
    }
    if (el.id === 'realGo') { S = await api('POST', '/api/mode', { mode: 'real', confirm: $('#realConfirm').value }); $('#realModal').hidden = true; toast('Modo REAL activado'); if (setTab) renderSettings(); return rerender(); }
    if (el.dataset.reset !== undefined) return openReset(el.dataset.reset);
    if (el.dataset.run) { openRuns.has(el.dataset.run) ? openRuns.delete(el.dataset.run) : openRuns.add(el.dataset.run); return rerender(); }
    if (el.id === 'resetGo') {
      const bal = $('#resetBal') ? Number($('#resetBal').value.trim().replace(',', '.')) : undefined;
      if (bal !== undefined && !(bal >= 10)) return toast('El saldo tiene que ser de 10 USDT o más', true);
      el.disabled = true;
      try { S = await api('POST', '/api/results/reset', { ...resetFor, name: $('#resetName')?.value || '', balance: bal }); } finally { el.disabled = false; }
      $('#resetModal').hidden = true;
      toast('Los resultados empiezan de cero');
      return rerender();
    }
    if (el.dataset.close !== undefined) { el.closest('.dlg').hidden = true; return; }
    if (el.dataset.share) return shareCard(el.dataset.share);
    if (el.dataset.closeTrade) { if (!confirm('¿Cerrar o cancelar esta operación?')) return; S = await api('POST', `/api/trades/${el.dataset.closeTrade}/close`); toast('Hecho'); return rerender(); }
    if (el.id === 'testSetup') { S = await api('POST', '/api/test-setup'); toast('Señal de prueba enviada'); return go('trading'); }
    if (el.id === 'pwGo') {
      if ($('#pwNew').value !== $('#pwRep').value) return toast('Las contraseñas nuevas no coinciden', true);
      await api('PUT', '/api/password', { current: $('#pwCur').value, next: $('#pwNew').value });
      ['#pwCur', '#pwNew', '#pwRep'].forEach((q) => ($(q).value = ''));
      return toast('Contraseña cambiada');
    }
    if (el.id === 'logoutMenu') { await api('POST', '/api/logout'); location.href = '/login'; }
  } catch (err) {
    toast(err.message, true);
  }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'chatIn') return grow(el);
  if (el.id === 'streamQ') { streamQ = el.value; $('#streamList').innerHTML = evRows(S.events, streamQ); return; }
  if (el.id === 'logQ') { logQ = el.value; $('#logList').innerHTML = evRows(S.events, logQ); return; }
  if (el.id === 'helpQ') {
    helpQ = el.value;
    const pos = el.selectionStart;
    $('#view').innerHTML = window.NeptuneHelp.html(helpQ);
    const q = $('#helpQ');
    q.focus();
    q.setSelectionRange(pos, pos);
    return;
  }
  if (el.id === 'llmModel') { draft.llm.model = el.value; return; }
  if (el.id === 'blacklist') {
    draft.blacklist = [...new Set(el.value.toUpperCase().split(/[\s,;]+/).map((c) => c.replace(/[^A-Z0-9]/g, '').replace(/(USDT|USDC|USD)$/, '')).filter(Boolean))];
    if ($('#setSave')) $('#setSave').disabled = !dirty();
    return;
  }
  if (el.id === 'tgChat') { draft.telegram.chatId = el.value.trim(); return; }
  if (el.id === 'manCoin') { man.coin = el.value; man.error = ''; return manRefresh(450); }
  if (!draft || !el.dataset.f) return;
  const n = Number(String(el.value).replace(',', '.'));
  el.classList.toggle('bad', !Number.isFinite(n) || el.value.trim() === '');
  if (Number.isFinite(n) && el.value.trim() !== '') setPath(draft, el.dataset.f, n);
  if ($('#setSave')) $('#setSave').disabled = !dirty();
});

function connect() {
  const es = new EventSource('/api/stream');
  es.onmessage = (m) => { S = JSON.parse(m.data); render(); };
  es.onerror = () => { es.close(); setTimeout(connect, 3000); };
}
function endBoot() {
  const html = document.documentElement;
  if (!html.classList.contains('booting')) return;
  try { sessionStorage.removeItem('neptune-boot'); } catch {}
  setTimeout(() => { $('#boot').classList.add('fade'); setTimeout(() => html.classList.remove('booting'), 500); }, 900);
}
api('GET', '/api/state').then((d) => { S = d; render(); endBoot(); connect(); }).catch(endBoot);
