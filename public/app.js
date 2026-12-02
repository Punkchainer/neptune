// Neptune dashboard (vanilla JS, no build). Live state over Server-Sent Events.
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (n, d = 2) => Math.abs(n).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = (n) => `${n >= 0 ? '+' : '−'}${num(n)}`;
const rr = (n) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(2)}R`;
const fmtN = (v) => Number(v).toLocaleString('es-ES', { maximumFractionDigits: 8 });
const cls = (n) => (n >= 0 ? 'up' : 'down');
const pad = (n) => String(n).padStart(2, '0');
const time = (ms) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const day = (ms) => new Date(ms).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' }).replace('.', '');
const initials = (c) => String(c || '?').slice(0, 3);

let S = null;
let view = 'panel';
let draft = null; // unsaved strategy settings
let helpQ = '';

async function api(method, path, body) {
  const r = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401) location.href = '/login';
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Error');
  return d;
}
// The panel is usually opened over plain http://IP:8080, where browsers hide
// navigator.clipboard (it needs HTTPS or localhost): fall back to a selected textarea.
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

// ------------------------------------------------------------------ pieces

function curveSvg(points) {
  if (points.length < 2) return '<div class="empty">La curva aparece con las primeras operaciones cerradas.</div>';
  const w = 600, h = 150, pd = 10;
  const ys = points.map((p) => p[1]);
  const min = Math.min(0, ...ys), max = Math.max(0, ...ys);
  const x = (i) => (i / (points.length - 1)) * w;
  const y = (v) => h - pd - ((v - min) / (max - min || 1)) * (h - pd * 2);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const col = ys.at(-1) >= 0 ? '#34d399' : '#f87171';
  return `<svg class="curve" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <defs><linearGradient id="cf" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".22"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    ${[0.25, 0.5, 0.75].map((f) => `<line x1="0" x2="${w}" y1="${h * f}" y2="${h * f}" stroke="rgba(255,255,255,.05)"/>`).join('')}
    <line x1="0" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="rgba(255,255,255,.25)" stroke-dasharray="2 4"/>
    <path d="${d}L${w},${h}L0,${h}Z" fill="url(#cf)"/>
    <path d="${d}" fill="none" stroke="${col}" stroke-width="1.8" vector-effect="non-scaling-stroke"/>
  </svg>`;
}

function ladder(t) {
  const long = t.side === 'LONG';
  const lv = [{ k: 'SL', v: t.sl }, { k: 'Entrada', v: t.entry }, ...t.tps.map((x, i) => ({ k: `TP${i + 1}`, v: x.price, done: x.done })), { k: 'Objetivo', v: t.tp }];
  if (t.stop !== t.sl) lv.push({ k: 'SL↑', v: t.stop, done: true });
  const lo = Math.min(...lv.map((l) => l.v), t.last), hi = Math.max(...lv.map((l) => l.v), t.last);
  const pos = (v) => 3 + (long ? (v - lo) / (hi - lo || 1) : 1 - (v - lo) / (hi - lo || 1)) * 94;
  const marks = lv.map((l) => ({ ...l, x: pos(l.v) })).sort((a, b) => a.x - b.x);
  marks.forEach((l, i) => (l.low = i > 0 && l.x - marks[i - 1].x < 8 && !marks[i - 1].low));
  return `<div class="ladder"><div class="lrail"></div>
    ${marks.map((l) => `<div class="mk${l.done ? ' done' : ''}${l.low ? ' low' : ''}" style="left:${l.x}%">${l.low ? '<i></i>' : ''}${esc(l.k)}${l.low ? '' : '<i></i>'}</div>`).join('')}
    <div class="now" style="left:${pos(t.last)}%" title="${esc(t.last)}"></div></div>`;
}

const unreal = (t) => (t.status === 'open' ? (t.side === 'LONG' ? t.last - t.entry : t.entry - t.last) * t.qtyOpen : 0);

function exits() {
  const done = S.trades.filter((t) => t.status === 'closed' || t.status === 'cancelled');
  const c = { objetivo: 0, tps: 0, be: 0, stop: 0, none: 0 };
  for (const t of done) {
    if (t.status === 'cancelled') { c.none++; continue; }
    if (t.fills.some((f) => /^TP/.test(f.why))) c.tps++;
    const w = t.exitReason || '';
    if (w.startsWith('objetivo')) c.objetivo++;
    else if (w === 'break-even' || w === 'stop movido') c.be++;
    else if (w.startsWith('stop')) c.stop++;
  }
  return { c, total: done.length };
}

function feedRows(list) {
  return list.length
    ? list.map((e) => `<div class="ev"><span class="t">${time(e.at)}</span><span class="lv ${esc(e.kind === 'webhook' ? 'webhook' : e.level)}"></span><span class="tx">${esc(e.text || e.event)}</span></div>`).join('')
    : '<div class="empty">Aquí verás cada aviso recibido y cada acción</div>';
}

// ------------------------------------------------------------------ views

function panel() {
  const st = S.stats;
  const act = S.trades.filter((t) => t.status === 'open' || t.status === 'pending');
  const closed = S.trades.filter((t) => t.status === 'closed' || t.status === 'cancelled');
  const live = act.reduce((s, t) => s + unreal(t) + t.realized, 0);
  const { c, total } = exits();
  const bars = [['◎', 'Objetivo', c.objetivo], ['◇', 'TP cobrado', c.tps], ['=', 'Break-even', c.be], ['×', 'Stop', c.stop], ['○', 'No entró', c.none]];
  const maxB = Math.max(1, ...bars.map((b) => b[2]));
  const open = act.filter((t) => t.status === 'open').length;
  const pend = act.length - open;
  const free = Math.max(0, S.settings.maxOpen - act.length);
  const seg = (n, label, bg, txt, lc) => (n ? `<div class="seg" style="flex:${n}"><div class="sb" style="background:${bg};color:${txt}">${pad(n)}</div><div class="sl" style="color:${lc}">${label}</div></div>` : '');
  const hook = lastHook();

  return `
  <div class="page-head"><h1>Kit de Desarrollo <span class="live-badge"><span class="dot live"></span>${S.settings.enabled ? 'En vivo' : 'En pausa'}</span></h1>
    <p>Cada setup de la Estrategia 3K entra con <b>una orden limit</b> en su precio, una sola vez. <span class="mut">TPs parciales, break-even y stop gestionados en Bitunix.</span></p></div>
  ${!S.secrets.paSecret ? `<div class="notice">Falta conectar el webhook: en 03 Conexión pega tu clave whsec_…</div>` : ''}
  ${!S.settings.enabled ? `<div class="notice">Neptune está en pausa: registra los setups pero no abre operaciones.</div>` : ''}

  <section class="panel hero lit">
    <div class="ghost" aria-hidden="true">OPEN SOURCE</div>
    <div class="hero-in">
      <div>
        <div class="eyebrow">Resultado ${S.settings.mode === 'real' ? 'real' : 'simulado'} · ${st.trades} operaciones cerradas</div>
        <div class="bignum ${cls(st.pnl)}">${usd(st.pnl)}<small>USDT</small></div>
        <div class="mut" style="margin-top:8px">${act.length ? `En curso <b class="${cls(live)}">${usd(live)}</b> · ` : ''}${S.settings.mode === 'paper' ? `saldo simulado <b class="up">${num(S.settings.paperBalance)}</b> USDT` : 'cuenta de Bitunix'}</div>
        <div class="kpis tnum">
          <div><div class="k">Total R</div><div class="v ${cls(st.r)}">${rr(st.r)}</div></div>
          <div><div class="k">Acierto</div><div class="v">${Math.round(st.winRate * 100)}%</div></div>
          <div><div class="k">Activas</div><div class="v">${pad(act.length)}<span class="dim">/${pad(S.settings.maxOpen)}</span></div></div>
          <div><div class="k">Hoy</div><div class="v ${cls(st.todayR)}">${rr(st.todayR)}</div></div>
        </div>
      </div>
      <div class="box">
        <div class="ph"><b>05 salidas</b><span class="rng">${pad(total)} ops</span></div>
        <div class="bars">${bars.map(([ic, k, n], i) => `
          <div class="bar${i === 0 ? ' sel' : ''}"><span class="ic">${ic}</span><span>${k}</span><span class="track"><span class="fill" style="width:${(n / maxB) * 100}%"></span></span><span class="n">${n}</span></div>`).join('')}
        </div>
        <div style="padding:0 12px 12px">${curveSvg(st.curve)}</div>
      </div>
    </div>
  </section>

  <section class="panel strip">
    <div class="lab">Cupo de posiciones<b>${pad(act.length)} de ${pad(S.settings.maxOpen)} en uso</b></div>
    <div class="segs">
      ${seg(open, 'Abiertas', '#34d399', '#052e1c', '#6ee7b7')}
      ${seg(pend, 'Limit pendiente', '#f59e0b', '#3b2203', '#fcd34d')}
      ${seg(free, 'Libre', '#2b2b2b', '#a3a3a3', '#8a8a8a')}
    </div>
  </section>

  <div class="grid c-main" style="margin-top:12px">
    <section class="panel">
      <div class="ph"><b>Posiciones activas</b><span>${S.settings.mode === 'real' ? 'real' : 'simulación'}</span><span class="rng">${act.length ? `01–${pad(act.length)}` : '00'}</span></div>
      <div class="rows">${act.length ? act.map((t, i) => `
        <div class="r${i === 0 ? ' sel' : ''}">
          <span class="av${t.status === 'open' ? ' fill' : ''}">${esc(initials(t.coin))}</span>
          <div style="min-width:0">
            <div class="rt"><span class="num">${pad(i + 1)}</span><span class="nm">${esc(t.coin)}</span>
              <span class="side ${t.side}">${t.side === 'LONG' ? '△' : '▽'} ${t.side}</span><span class="tag">${esc(t.grade)}</span><span class="tag">${t.leverage}x</span>
              ${t.status === 'pending' ? `<span class="tag wait">limit · caduca ${time(t.expiresAt)}</span>` : ''}</div>
            ${ladder(t)}
            <div class="rl">Entrada ${t.entry} · SL ${t.stop} · Obj. ${t.tp} · Tamaño ${t.status === 'pending' ? 0 : t.qtyOpen}/${t.qty} · Cobrado ${usd(t.realized)} · desde ${time(t.openedAt)}</div>
          </div>
          <div class="rr"><div class="pnl ${cls(unreal(t) + t.realized)}">${usd(unreal(t) + t.realized)}</div><div class="dim" style="margin:2px 0 8px">USDT</div>
            <button class="btn sm" data-close-trade="${t.id}">${t.status === 'pending' ? 'Cancelar' : 'Cerrar'}</button></div>
        </div>`).join('') : '<div class="empty">Sin operaciones activas · Neptune espera el próximo setup</div>'}</div>
    </section>

    <section class="panel">
      <div class="ph"><b>Registro en vivo</b><span class="rng">${hook ? `último aviso ${time(hook.at)}` : 'sin avisos'}</span></div>
      <div class="feed scroll" style="max-height:420px">${feedRows(S.events.slice(0, 40))}</div>
    </section>
  </div>

  <section class="panel" style="margin-top:12px">
    <div class="ph"><b>Historial</b><span class="rng">${closed.length ? `01–${pad(Math.min(40, closed.length))}` : '00'}</span></div>
    <div class="rows">${closed.length ? closed.slice(0, 40).map((t, i) => `
      <div class="r">
        <span class="av">${esc(initials(t.coin))}</span>
        <div><div class="rt"><span class="num">${pad(i + 1)}</span><span class="nm">${esc(t.coin)}</span><span class="side ${t.side}">${t.side === 'LONG' ? '△' : '▽'} ${t.side}</span><span class="tag">${t.mode === 'real' ? 'real' : 'sim'}</span></div>
          <div class="rd">${esc(t.exitReason || '')} <span class="dim">· ${day(t.closedAt || t.createdAt)} ${time(t.closedAt || t.createdAt)}</span></div></div>
        <div class="rr">${t.status === 'cancelled' ? '<div class="dim">no entró</div>' : `<div class="pnl ${cls(t.realized)}">${usd(t.realized)}</div><div class="${cls(t.r)}">${rr(t.r)}</div>`}</div>
      </div>`).join('') : '<div class="empty">Aún no hay operaciones cerradas</div>'}</div>
  </section>`;
}

const tg = (on, key) => `<button class="tg${on ? ' on' : ''}" data-tg="${key}" type="button" aria-pressed="${on}"></button>`;
const chips = (all, sel, key) => `<div class="chips">${all.map((v) => `<button type="button" class="chip${sel.includes(v) ? ' on' : ''}" data-chip="${key}" data-val="${v}">${v}</button>`).join('')}</div>`;
const ph = (n, title, extra = '') => `<div class="ph"><span class="dim">${n}</span><b>${title}</b><span class="rng">${extra}</span></div>`;

function ajustes() {
  const s = draft;
  const total = s.takeProfits.reduce((n, x) => n + Number(x.pct || 0), 0);
  return `
  <div class="page-head"><h1>Estrategia</h1><p>Cómo opera Neptune con los setups de la Estrategia 3K. <span class="mut">Los cambios valen para los setups nuevos.</span></p></div>
  <div class="grid c2" style="margin-top:14px">
    <section class="panel">${ph('01', 'Qué setups abre', s.enabled ? 'activo' : 'en pausa')}
      <div class="pb">
        <div class="opt"><div class="tx"><b>Neptune activo</b><span>En pausa registra los setups pero no abre nada.</span></div>${tg(s.enabled, 'enabled')}</div>
        <div class="field" style="margin-top:12px"><span class="lbl">Grados</span>${chips(['CONF+', 'CONF', 'ENTRADA', 'WATCH'], s.grades, 'grades')}</div>
        <div class="field"><span class="lbl">Lados</span>${chips(['LONG', 'SHORT'], s.sides, 'sides')}</div>
        <div class="field"><label>Solo estas monedas · vacío = todas</label><input class="input" data-f="coins" value="${esc(s.coins.join(', '))}" placeholder="BTC, ETH, SOL" /></div>
        <div class="field"><label>Excluir monedas</label><input class="input" data-f="excludeCoins" value="${esc(s.excludeCoins.join(', '))}" placeholder="PEPE" /></div>
      </div>
    </section>

    <section class="panel">${ph('02', 'Tamaño', s.sizing === 'risk' ? `${s.riskPct}% riesgo` : `${s.marginUsdt} USDT`)}
      <div class="pb">
        <div class="field"><span class="lbl">Cálculo del tamaño</span>${chips(['Margen fijo', 'Riesgo %'], [s.sizing === 'risk' ? 'Riesgo %' : 'Margen fijo'], 'sizing')}</div>
        ${s.sizing === 'risk'
          ? `<div class="field"><label>Riesgo por operación · % del saldo si toca el stop</label><input class="input" type="number" step="0.1" data-f="riskPct" value="${s.riskPct}" /></div>`
          : `<div class="field"><label>Margen por operación · USDT</label><input class="input" type="number" step="1" data-f="marginUsdt" value="${s.marginUsdt}" /></div>`}
        <div class="grid c2" style="gap:10px">
          <div class="field"><label>Apalancamiento</label><input class="input" type="number" min="1" max="125" data-f="leverage" value="${s.leverage}" /></div>
          <div class="field"><label>Margen</label><select class="input" data-f="marginMode"><option value="ISOLATION"${s.marginMode === 'ISOLATION' ? ' selected' : ''}>Aislado</option><option value="CROSS"${s.marginMode === 'CROSS' ? ' selected' : ''}>Cruzado</option></select></div>
        </div>
        <div class="field"><label>Saldo de la simulación · USDT</label><input class="input" type="number" data-f="paperBalance" value="${s.paperBalance}" /></div>
      </div>
    </section>

    <section class="panel lit">${ph('03', 'Take profits', `${pad(s.takeProfits.length)}/05`)}
      <div class="pb">
        <p class="hint" style="margin:0 0 12px">Cada TP se mide en R desde tu entrada (1R = distancia al stop) y cobra el % de la posición que elijas. En real son órdenes limit reduce-only. El resto se cierra en el objetivo del setup.</p>
        <div class="tp-row" style="margin-bottom:4px"><span></span><span class="lbl">Distancia · R</span><span class="lbl">% de cobro</span><span></span></div>
        ${s.takeProfits.map((x, i) => `
          <div class="tp-row"><span class="n">TP${i + 1}</span>
            <input class="input sm" type="number" step="0.1" min="0.1" data-tp="${i}" data-k="r" value="${x.r}" />
            <input class="input sm" type="number" step="1" min="1" max="100" data-tp="${i}" data-k="pct" value="${x.pct}" />
            <button class="btn sm" data-tp-del="${i}" type="button" title="Quitar" style="padding:0;justify-content:center">×</button></div>`).join('')}
        <div class="alloc">${s.takeProfits.map((x) => `<i style="flex:${x.pct}"></i>`).join('')}${total < 100 ? `<i class="rest" style="flex:${100 - total}"></i>` : ''}</div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          ${s.takeProfits.length < 5 ? '<button class="btn sm" id="tpAdd" type="button">+ Añadir TP</button>' : ''}
          <span class="hint">Cobras <b class="up">${total}%</b> en los TP · ${Math.max(0, 100 - total)}% va al objetivo${total > 100 ? ' · <b class="up">máximo 100%</b>' : ''}</span>
        </div>
      </div>
    </section>

    <section class="panel">${ph('04', 'Proteger la operación')}
      <div class="pb">
        <div class="opt"><div class="tx"><b>Stop a break-even</b><span>Mueve el stop a tu entrada, más un margen para comisiones.</span></div>${tg(s.breakeven.enabled, 'breakeven.enabled')}</div>
        <div class="grid c2" style="gap:10px;margin-top:6px">
          <div class="field"><label>Después del TP n.º</label><input class="input" type="number" min="1" max="5" data-f="breakeven.afterTp" value="${s.breakeven.afterTp}" /></div>
          <div class="field"><label>Margen comisiones · %</label><input class="input" type="number" step="0.01" data-f="breakeven.offsetPct" value="${s.breakeven.offsetPct}" /></div>
        </div>
        <div class="opt"><div class="tx"><b>Stop escalonado</b><span>Tras cada TP, el stop sube al TP anterior.</span></div>${tg(s.trailToPrevTp, 'trailToPrevTp')}</div>
        <div class="opt"><div class="tx"><b>Cerrar con la estrategia</b><span>Si la Estrategia 3K cierra el setup, cierro lo que quede.</span></div>${tg(s.closeWithStrategy, 'closeWithStrategy')}</div>
      </div>
    </section>

    <section class="panel">${ph('05', 'Límites de seguridad')}
      <div class="pb">
        <div class="grid c2" style="gap:10px">
          <div class="field"><label>Máx. operaciones activas</label><input class="input" type="number" min="1" data-f="maxOpen" value="${s.maxOpen}" /></div>
          <div class="field"><label>Pérdida máx. del día · R</label><input class="input" type="number" step="0.5" data-f="maxDailyLossR" value="${s.maxDailyLossR}" /></div>
          <div class="field"><label>Aviso caducado tras · s</label><input class="input" type="number" data-f="maxAgeSec" value="${s.maxAgeSec}" /></div>
          <div class="field"><label>Limit sin llenar · cancelar tras min</label><input class="input" type="number" data-f="entryExpiryMin" value="${s.entryExpiryMin}" /></div>
        </div>
        <p class="hint" style="margin:0">Cada setup entra con una sola orden limit en su precio. Si no se llena a tiempo, o la estrategia cierra el setup, se cancela.</p>
      </div>
    </section>
  </div>
  <div class="savebar">
    <button class="btn pri" id="save">Guardar estrategia</button>
    <button class="btn" id="discard">Descartar</button>
    <span class="grow"></span>
    <button class="btn" id="reset">Valores por defecto</button>
  </div>`;
}

function conexion() {
  const hookUrl = `${location.origin}/webhook`;
  const code = connectCode(hookUrl, S.secrets.hookSecret);
  const linked = Boolean(lastHook());
  const localHost = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/.test(location.hostname);
  const real = S.settings.mode === 'real';
  return `
  <div class="page-head"><h1>Conexión</h1><p>Tu proveedor de setups y tu cuenta de Bitunix. <span class="mut">Las claves solo se guardan en tu servidor.</span></p></div>
  <div class="grid c2" style="margin-top:14px">
    <section class="panel lit">${ph('01', 'Plataforma', linked ? 'conectada' : 'sin conectar')}
      <div class="pb">
        <div class="provider">
          <span class="prov-logo"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/></svg></span>
          <div class="grow"><b>Plataforma</b><span>Estrategia 3K · avisos firmados</span></div>
          <span class="prov-st ${linked ? 'on' : ''}"><span class="dot ${linked ? '' : 'off'}"></span>${linked ? 'Conectada' : 'Esperando'}</span>
        </div>
        <ol class="pair-steps">
          <li>Copia tu código de conexión.</li>
          <li>En la Plataforma: <b>Configuración › Webhooks › Kit de Desarrollo</b>, pégalo y pulsa Conectar.</li>
        </ol>
        <div class="field"><label>Código de conexión</label><div class="copy"><input class="input mono" readonly value="${esc(code)}" /><button class="btn pri" data-copy="${esc(code)}">Copiar</button></div></div>
        ${localHost ? `<p class="hint warn-t" style="margin:6px 0 0">Estás entrando por ${esc(location.host)}. Abre el panel con la IP pública de tu VPS para que el código lleve la dirección correcta.</p>` : ''}
        <p class="hint" style="margin:10px 0 0">El código lleva la dirección de tu Neptune y su clave de firma. No lo compartas. <button class="linkbtn" id="rotateHook">Generar uno nuevo</button></p>
      </div>
    </section>
    <section class="panel">${ph('02', 'Cuenta de Bitunix', S.secrets.apiKey ? esc(S.secrets.apiKey) : 'para el modo real')}
      <div class="pb">
        <p class="hint" style="margin:0 0 12px">API key con permiso de futuros / trading y <b class="up">sin permiso de retiro</b>. Si puedes, limítala a la IP de tu VPS. Cuenta en modo one-way.</p>
        <div class="field"><label>API key</label><input class="input" id="apiKey" autocomplete="off" /></div>
        <div class="field"><label>Secret ${S.secrets.apiSecret ? '· guardado' : ''}</label><input class="input" id="apiSecret" type="password" autocomplete="off" /></div>
        <div style="display:flex;gap:8px"><button class="btn pri" id="saveKeys">Guardar</button><button class="btn" id="testKeys">Probar conexión</button></div>
      </div>
    </section>
    <section class="panel">${ph('03', 'Modo', real ? 'real' : 'simulación')}
      <div class="pb">
        <div class="opt"><div class="tx"><b>${real ? 'Modo REAL' : 'Simulación'}</b><span>${real ? 'Las nuevas operaciones se abren en tu cuenta de Bitunix.' : 'Opera en papel con precios reales de Bitunix. Sin dinero.'}</span></div>
        <button class="btn ${real ? '' : 'warn'}" id="modeBtn">${real ? 'Volver a simulación' : 'Pasar a real'}</button></div>
        <p class="hint" style="margin:8px 0 0">Cambiar de modo no toca las operaciones ya abiertas.</p>
      </div>
    </section>
    <section class="panel">${ph('04', 'Probar el flujo')}
      <div class="pb">
        <p class="hint" style="margin:0 0 12px">Lanza un setup de prueba en BTC, en simulación, con tus TP y tu break-even.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="testSetup" ${real ? 'disabled' : ''}>Lanzar setup de prueba</button></div>
      </div>
    </section>
  </div>`;
}

function registro() {
  return `<div class="page-head"><h1>Registro</h1><p>Cada aviso recibido y cada acción de Neptune. <span class="mut">Últimos ${S.events.length} eventos.</span></p></div>
  <section class="panel" style="margin-top:14px">${ph('', 'Avisos y acciones', pad(S.events.length))}
    <div class="feed">${feedRows(S.events)}</div></section>`;
}

function statusBar() {
  const hook = lastHook();
  return `<span class="dot ${S.settings.enabled ? 'live' : 'off'}"></span><b>Neptune v${esc(S.version || '1.0')}</b><span class="hide-sm">MIT · open source</span>
    <span class="sp"></span>
    <span class="hide-sm">Último aviso <b>${hook ? time(hook.at) : '—'}</b></span>
    <span class="hide-sm">Gestión cada 3 s</span>
    <span><b>${new Date().toLocaleTimeString('es-ES')}</b></span>`;
}

// ------------------------------------------------------------------ render & events

function render() {
  if (!S) return;
  const real = S.settings.mode === 'real';
  const m = $('#mode');
  m.className = `sc${real ? ' real' : ''}`;
  $('.lbl', m).textContent = `${real ? 'Real' : 'Simulación'}${S.settings.enabled ? '' : ' · pausa'}`;
  $('.dot', m).className = `dot${S.settings.enabled ? ' live' : ' off'}`;
  $('#hook').innerHTML = `<span class="dot ${S.secrets.paSecret ? '' : 'off'}"></span>Webhook <b>${S.secrets.paSecret ? 'ok' : 'falta'}</b>`;
  $('#status').innerHTML = statusBar();
  $('#ver').textContent = S.version || '1.0';
  document.querySelectorAll('#nav button').forEach((t) => t.classList.toggle('on', t.dataset.v === view));
  if (view === 'ajustes') {
    if (!draft) draft = structuredClone(S.settings);
    if (render.lastView === 'ajustes') return; // keep the form stable while editing
  }
  if (view === 'ayuda' && render.lastView === 'ayuda') return; // don't move the reader
  $('#view').innerHTML = view === 'panel' ? panel() : view === 'ajustes' ? ajustes() : view === 'conexion' ? conexion() : view === 'ayuda' ? window.NeptuneHelp.html(helpQ) : registro();
  render.lastView = view;
}
const rerender = () => { render.lastView = null; render(); };
setInterval(() => S && ($('#status').innerHTML = statusBar()), 1000);

function setPath(obj, path, val) {
  const ks = path.split('.');
  let o = obj;
  for (const k of ks.slice(0, -1)) o = o[k];
  o[ks.at(-1)] = val;
}
const getPath = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);

document.addEventListener('click', async (e) => {
  if (!e.target.closest('#menu, [data-menu]')) $('#menu').hidden = true;
  const el = e.target.closest('button');
  if (!el) return;
  try {
    if (el.dataset.copyCode !== undefined) return copyText(el.closest('.h-code').querySelector('code').textContent);
    if (el.dataset.v) { $('#menu').hidden = true; view = el.dataset.v; draft = view === 'ajustes' ? structuredClone(S.settings) : draft; scrollTo(0, 0); return rerender(); }
    if (el.dataset.tg) { setPath(draft, el.dataset.tg, !getPath(draft, el.dataset.tg)); return rerender(); }
    if (el.dataset.chip) {
      const k = el.dataset.chip, v = el.dataset.val;
      if (k === 'sizing') draft.sizing = v === 'Riesgo %' ? 'risk' : 'margin';
      else draft[k] = draft[k].includes(v) ? draft[k].filter((x) => x !== v) : [...draft[k], v];
      return rerender();
    }
    if (el.id === 'tpAdd') { const last = draft.takeProfits.at(-1); draft.takeProfits.push({ r: last ? +(last.r + 1).toFixed(1) : 1, pct: 25 }); return rerender(); }
    if (el.dataset.tpDel) { draft.takeProfits.splice(Number(el.dataset.tpDel), 1); return rerender(); }
    if (el.id === 'save') { S = await api('PUT', '/api/settings', draft); draft = structuredClone(S.settings); toast('Estrategia guardada'); return rerender(); }
    if (el.id === 'discard') { draft = structuredClone(S.settings); return rerender(); }
    if (el.id === 'reset') { if (!confirm('¿Volver a los valores por defecto?')) return; S = await api('POST', '/api/settings/reset'); draft = structuredClone(S.settings); return rerender(); }
    if (el.dataset.copy) return copyText(el.dataset.copy);
    if (el.id === 'rotateHook') {
      if (!confirm('El código actual dejará de valer y tendrás que pegarlo otra vez en la Plataforma. ¿Seguir?')) return;
      S = await api('POST', '/api/secrets/rotate'); toast('Código nuevo listo'); return rerender();
    }
    if (el.id === 'saveKeys') { S = await api('PUT', '/api/secrets', { apiKey: $('#apiKey').value, apiSecret: $('#apiSecret').value }); toast('Claves guardadas'); return rerender(); }
    if (el.id === 'testKeys') { const r = await api('POST', '/api/exchange/test'); return toast(r.ok ? `Conectado · disponible ${Number(r.available).toFixed(2)} USDT` : r.error, !r.ok); }
    if (el.id === 'modeBtn') {
      if (S.settings.mode === 'real') { S = await api('POST', '/api/mode', { mode: 'paper' }); toast('Simulación activada'); return rerender(); }
      $('#realConfirm').value = '';
      return $('#realModal').classList.add('open');
    }
    if (el.id === 'realGo') { S = await api('POST', '/api/mode', { mode: 'real', confirm: $('#realConfirm').value }); $('#realModal').classList.remove('open'); toast('Modo REAL activado'); return rerender(); }
    if (el.dataset.close !== undefined) return el.closest('.modal').classList.remove('open');
    if (el.dataset.closeTrade) { if (!confirm('¿Cerrar o cancelar esta operación?')) return; S = await api('POST', `/api/trades/${el.dataset.closeTrade}/close`); toast('Hecho'); return rerender(); }
    if (el.id === 'testSetup') { S = await api('POST', '/api/test-setup'); view = 'panel'; toast('Setup de prueba lanzado'); return rerender(); }
    if (el.dataset.menu !== undefined) { const m = $('#menu'); m.hidden = !m.hidden; m.classList.toggle('top', el.classList.contains('top-avatar')); return; }
    if (el.id === 'pwOpen') {
      $('#menu').hidden = true;
      ['#pwCur', '#pwNew', '#pwRep'].forEach((q) => ($(q).value = ''));
      $('#pwModal').classList.add('open');
      return $('#pwCur').focus();
    }
    if (el.id === 'pwGo') {
      if ($('#pwNew').value !== $('#pwRep').value) return toast('Las contraseñas nuevas no coinciden', true);
      await api('PUT', '/api/password', { current: $('#pwCur').value, next: $('#pwNew').value });
      $('#pwModal').classList.remove('open');
      return toast('Contraseña cambiada');
    }
    if (el.id === 'logout' || el.id === 'logoutMenu') { await api('POST', '/api/logout'); location.href = '/login'; }
  } catch (err) {
    toast(err.message, true);
  }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'helpQ') {
    helpQ = el.value;
    const pos = el.selectionStart;
    rerender();
    const q = $('#helpQ');
    q.focus();
    q.setSelectionRange(pos, pos);
    return;
  }
  if (!draft) return;
  if (el.dataset.f) {
    if (el.dataset.f === 'coins' || el.dataset.f === 'excludeCoins') draft[el.dataset.f] = el.value.split(/[\s,]+/).map((c) => c.toUpperCase()).filter(Boolean);
    else setPath(draft, el.dataset.f, el.type === 'number' ? Number(el.value) : el.value);
  }
  if (el.dataset.tp !== undefined) draft.takeProfits[Number(el.dataset.tp)][el.dataset.k] = Number(el.value);
});
document.addEventListener('change', (e) => { if (e.target.dataset.tp !== undefined || e.target.tagName === 'SELECT') rerender(); });

function connect() {
  const es = new EventSource('/api/stream');
  es.onmessage = (m) => { S = JSON.parse(m.data); render(); };
  es.onerror = () => { es.close(); setTimeout(connect, 3000); };
}
function endBoot() {
  const html = document.documentElement;
  if (!html.classList.contains('booting')) return;
  try { sessionStorage.removeItem('neptune-boot'); } catch {}
  setTimeout(() => { $('#boot').classList.add('fade'); setTimeout(() => html.classList.remove('booting'), 500); }, 250);
}
api('GET', '/api/state').then((d) => { S = d; render(); endBoot(); connect(); }).catch(endBoot);
