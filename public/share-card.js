/*
 * NeptuneX share card: a black banner with minimal white trading candles in the background, the NeptuneX
 * wordmark) with the trade's ROI, and a QR code to https://priceaction.ai.
 * No dependencies; the same file runs in the NeptuneX web app and in Neptune Client.
 *
 *   NXShare.open({ symbol, side, leverage, roi, entry, price, closed, at, lang })
 *
 * side: 'long' | 'short'; roi in percent; price = last price (open) or exit price (closed);
 * at = date (ms or ISO); lang = 'en' | 'es'. Brand files are read from ./brand/ next to this script.
 */
(function () {
  if (window.NXShare) return;
  const BASE = (document.currentScript && document.currentScript.src.replace(/[^/]*$/, '')) || '/';
  // QR for https://priceaction.ai (version 2, level M), one row per string.
  const QR = '1111111011001010001111111,1000001001000110101000001,1011101011111101101011101,1011101001111111001011101,1011101001110010001011101,1000001011010110001000001,1111111010101010101111111,0000000001010000100000000,1010001101101011000100101,0110100101101101111101011,1111111010010001011111101,1010100111001001001001000,0101111110110001101000001,0110110011000001101100011,1111111000110111010001101,0010100100000010010111000,1110111011011001111110010,0000000011001100100010001,1111111010101110101010001,1000001001111011100010001,1011101001100111111110001,1011101001000101010010110,1011101010110000110111011,1000001001100100100110000,1111111010011100100001001';
  const T = {
    en: { long: 'Long', short: 'Short', entry: 'Entry price', last: 'Last price', exit: 'Exit price', closedTag: 'Closed', share: 'Share', save: 'Download', copy: 'Copy image', copied: 'Image copied', close: 'Close', title: 'Share trade', text: 'My trade with NeptuneX' },
    es: { long: 'Long', short: 'Short', entry: 'Precio de entrada', last: '\u00daltimo precio', exit: 'Precio de salida', closedTag: 'Cerrada', share: 'Compartir', save: 'Descargar', copy: 'Copiar imagen', copied: 'Imagen copiada', close: 'Cerrar', title: 'Compartir operaci\u00f3n', text: 'Mi operaci\u00f3n con NeptuneX' },
  };
  const FONT = '"Geist Variable", system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const UP = '#34d399', DOWN = '#f87171';
  const W = 1200, H = 1260, PAD = 72, SPLIT = 900;  // a bit wider (user, 2026-12-14)

  const img = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  let brand = null;
  const loadBrand = () => (brand ||= Promise.all([img(BASE + 'brand/neptunex-mark.svg?v=6'), img(BASE + 'brand/neptunex-wordmark.png')]));
  const SITE = 'priceaction.ai';

  const fmtPrice = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return '\u2014';
    const d = n >= 1000 ? 2 : n >= 1 ? 4 : n >= 0.01 ? 5 : 8;
    return n.toLocaleString('en-US', { minimumFractionDigits: Math.min(2, d), maximumFractionDigits: d });
  };
  const fmtDate = (at) => {
    const d = at ? new Date(at) : new Date();
    const t = Number.isNaN(d.getTime()) ? new Date() : d;
    const p = (x) => String(x).padStart(2, '0');
    return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}`;
  };

  /* White trading candles, minimal, with an elegant soft shadow (user, 2026-12-14: "una blanca minimalista como velas
     de trading con efecto de sombra elegante"): a rising run of white candlesticks on the right, the bearish ones
     outlined, each casting a blurred shadow down and to the left, over a faint floor line. Seeded, so every card is
     the same. */
  function candles(ctx, X0, X1, YT, YB) {
    let s = 23;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const N = 13, step = (X1 - X0) / N, bw = step * 0.46;
    // a rising path with pullbacks, as closes from 0 (bottom) to 1 (top)
    const c = [0.08];
    for (let i = 1; i <= N; i++) c.push(Math.min(0.96, Math.max(0.04, c[i - 1] + (rnd() < 0.68 ? 1 : -0.85) * (0.04 + rnd() * 0.09))));
    const y = (v) => YB - v * (YB - YT);
    const bars = [];
    for (let i = 0; i < N; i++) {
      const o = c[i], cl = c[i + 1], hi = Math.max(o, cl) + 0.01 + rnd() * 0.05, lo = Math.min(o, cl) - 0.01 - rnd() * 0.05;
      bars.push({ x: X0 + step * (i + 0.5), o, cl, hi, lo, a: 0.35 + 0.65 * (i / (N - 1)) });
    }
    const draw = (b, shadow) => {
      const x = b.x, top = y(Math.max(b.o, b.cl)), bot = y(Math.min(b.o, b.cl)), h = Math.max(4, bot - top), up = b.cl >= b.o;
      ctx.save();
      if (shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.fillStyle = `rgba(255,255,255,${(0.05 * b.a).toFixed(3)})`;
        ctx.filter = 'blur(14px)';
        ctx.translate(-18, 26);
      } else {
        ctx.shadowColor = `rgba(255,255,255,${(0.28 * b.a).toFixed(3)})`; ctx.shadowBlur = 28;
        ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
      }
      const col = shadow ? ctx.fillStyle : `rgba(255,255,255,${b.a.toFixed(3)})`;
      ctx.fillStyle = col; ctx.strokeStyle = col;
      ctx.fillRect(x - 1.25, y(b.hi), 2.5, y(b.lo) - y(b.hi));
      if (up || shadow) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - bw / 2, top, bw, h, 3) : ctx.rect(x - bw / 2, top, bw, h); ctx.fill(); }
      else { ctx.fillStyle = '#000'; ctx.fillRect(x - bw / 2, top, bw, h); ctx.lineWidth = 2.5; ctx.strokeRect(x - bw / 2 + 1.25, top + 1.25, bw - 2.5, h - 2.5); }
      ctx.restore();
    };
    bars.forEach((b) => draw(b, true));
    // floor: a hairline fading out to both sides, and the candles' reflection on it
    const fl = ctx.createLinearGradient(X0 - 60, 0, X1 + 60, 0);
    fl.addColorStop(0, 'rgba(255,255,255,0)'); fl.addColorStop(0.5, 'rgba(255,255,255,0.18)'); fl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fl; ctx.fillRect(X0 - 60, YB + 40, X1 - X0 + 120, 1.5);
    bars.forEach((b) => draw(b, false));
  }

  function fitFont(ctx, text, weight, size, max) {
    let s = size;
    do { ctx.font = `${weight} ${s}px ${FONT}`; s -= 4; } while (ctx.measureText(text).width > max && s > 24);
  }

  async function render(o) {
    const L = T[o.lang] || T.en;
    try { await Promise.all([document.fonts?.load(`600 40px "Geist Variable"`), document.fonts?.load(`400 40px "Geist Variable"`)]); } catch {}
    const [mark, word] = await loadBrand();
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.textBaseline = 'alphabetic';

    // background: black, with the white candles on the right
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, SPLIT); ctx.clip();
    candles(ctx, 600, 1150, 150, 760);
    const fade = ctx.createLinearGradient(0, 0, 860, 0);
    fade.addColorStop(0, 'rgba(0,0,0,0.92)'); fade.addColorStop(0.55, 'rgba(0,0,0,0.6)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fade; ctx.fillRect(0, 0, W, SPLIT);
    const low = ctx.createLinearGradient(0, SPLIT - 220, 0, SPLIT);
    low.addColorStop(0, 'rgba(0,0,0,0)'); low.addColorStop(1, 'rgba(0,0,0,0.85)');
    ctx.fillStyle = low; ctx.fillRect(0, SPLIT - 220, W, 220);
    ctx.restore();

    // Neptune's planet on the left, then the NeptuneX wordmark (user, 2026-12-14: "el planeta de neptune elegante a la
    // izquierda"; no glow): the planet, a hairline and the wordmark, both on one optical centre line.
    const LH = 54, MH = 84, top = 60, mid = top + MH / 2;
    let wx = PAD;
    if (mark) {
      const mw = MH;  // the 2026-12-25 mark is square
      ctx.drawImage(mark, PAD, top, mw, MH);
      wx = PAD + mw + 26;
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(wx, mid - 26, 2, 52);
      wx += 26;
    }
    if (word) ctx.drawImage(word, wx, mid - LH / 2, LH * (1594 / 368), LH);
    else { ctx.font = `600 56px ${FONT}`; ctx.fillStyle = '#fff'; ctx.fillText('NeptuneX', wx, mid + 20); }

    // symbol | side leverage
    const up = Number(o.roi) >= 0, tone = up ? UP : DOWN;
    const sym = String(o.symbol || '').toUpperCase();
    fitFont(ctx, sym, 500, 68, 560);
    ctx.fillStyle = '#fff'; ctx.fillText(sym, PAD, 340);
    let x = PAD + ctx.measureText(sym).width + 26;
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x, 292, 2, 52);
    x += 26;
    const side = String(o.side || '').toLowerCase() === 'short' ? L.short : L.long;
    const lev = Number(o.leverage) > 0 ? ` ${Math.round(Number(o.leverage))}X` : '';
    ctx.font = `400 40px ${FONT}`;
    ctx.fillStyle = String(o.side || '').toLowerCase() === 'short' ? DOWN : UP;
    ctx.fillText(side + lev, x, 336);

    // ROI
    const roi = Number(o.roi) || 0;
    const roiText = `${roi >= 0 ? '+' : '\u2212'}${Math.abs(roi).toFixed(2)}%`;
    fitFont(ctx, roiText, 600, 156, W - PAD * 2);
    ctx.fillStyle = tone;
    ctx.fillText(roiText, PAD - 4, 520);
    // "ROI" tag, white chip as on the site
    ctx.font = `500 24px ${FONT}`;
    const tag = 'ROI', tw = ctx.measureText(tag).width + 24;
    ctx.fillStyle = '#fff'; ctx.fillRect(PAD, 560, tw, 38);
    ctx.fillStyle = '#000'; ctx.fillText(tag, PAD + 12, 588);
    // only a closed trade says so
    if (o.closed) {
      const ct = L.closedTag, cw = ctx.measureText(ct).width + 24, cx = PAD + tw + 10;
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.strokeRect(cx + 1, 561, cw - 2, 36);
      ctx.fillStyle = '#d4d4d4'; ctx.fillText(ct, cx + 12, 588);
    }

    // prices
    const row = (label, value, y) => {
      ctx.font = `400 34px ${FONT}`; ctx.fillStyle = '#8a8a8a'; ctx.fillText(label, PAD, y);
      const lw = ctx.measureText(label).width;
      ctx.font = `500 34px ${FONT}`; ctx.fillStyle = '#fff'; ctx.fillText(value, PAD + lw + 22, y);
    };
    row(L.entry, fmtPrice(o.entry), 740);
    row(o.closed ? L.exit : L.last, fmtPrice(o.price), 800);

    // bottom band: date, link and QR
    ctx.fillStyle = '#0b0b0b'; ctx.fillRect(0, SPLIT, W, H - SPLIT);

    // the tagline, in English in every language
    ctx.font = `600 44px ${FONT}`; ctx.fillStyle = '#fff'; ctx.fillText('AI Trading', PAD, 1010);
    ctx.font = `400 30px ${FONT}`; ctx.fillStyle = '#a1a1a1'; ctx.fillText('The Future of Trading is Today', PAD, 1056);
    ctx.font = `400 28px ${FONT}`; ctx.fillStyle = '#8a8a8a'; ctx.fillText(fmtDate(o.at), PAD, 1196);
    // the site, always written out (user, 2026-12-14: "debes poner priceaction.ai")
    ctx.font = `600 38px ${FONT}`; ctx.fillStyle = '#fff'; ctx.fillText(SITE, PAD, 1140);

    const rows = QR.split(','), n = rows.length, box = 236, qx = W - PAD - box, qy = 960, q = 16;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(qx, qy, box, box, 20) : ctx.rect(qx, qy, box, box); ctx.fill();
    const cell = (box - q * 2) / n;
    ctx.fillStyle = '#000';
    rows.forEach((r, yy) => { for (let xx = 0; xx < n; xx++) if (r[xx] === '1') ctx.fillRect(qx + q + xx * cell, qy + q + yy * cell, Math.ceil(cell), Math.ceil(cell)); });
    return cv;
  }

  const CSS = `
  .nxs{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.78);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);font-family:${FONT};animation:nxs-in .15s ease-out}
  @keyframes nxs-in{from{opacity:0}to{opacity:1}}
  .nxs-box{position:relative;display:flex;flex-direction:column;gap:14px;width:min(500px,100%);max-height:100%;padding:16px;background:#0b0b0b;border:1px solid rgba(255,255,255,.1);border-radius:24px;color:#fff}
  .nxs-h{display:flex;align-items:center;justify-content:space-between;font-size:14px;color:#d4d4d4}
  .nxs-x{width:32px;height:32px;border:0;border-radius:99px;background:#1c1c1c;color:#fff;font-size:18px;line-height:1;cursor:pointer}
  .nxs-x:hover{background:#2a2a2a}
  .nxs-img{display:block;width:100%;height:auto;max-height:min(64vh,560px);object-fit:contain;border-radius:14px;background:#000}
  .nxs-load{aspect-ratio:${W}/${H};max-height:min(64vh,560px);border-radius:14px;background:#000;display:grid;place-items:center;color:#8a8a8a;font-size:13px}
  .nxs-act{display:flex;gap:8px;flex-wrap:wrap}
  .nxs-act button{flex:1;min-width:110px;height:40px;border:0;border-radius:99px;background:#1c1c1c;color:#fff;font:500 14px ${FONT};cursor:pointer;transition:background-color .15s}
  .nxs-act button:hover{background:#2a2a2a}
  .nxs-act button.main{background:#fff;color:#000}
  .nxs-act button.main:hover{background:#e6e6e6}
  .nxs-note{font-size:12px;color:#8a8a8a;text-align:center;min-height:16px}`;

  async function open(o) {
    o = o || {};
    const L = T[o.lang] || T.en;
    if (!document.getElementById('nxs-css')) { const s = document.createElement('style'); s.id = 'nxs-css'; s.textContent = CSS; document.head.appendChild(s); }
    const root = document.createElement('div');
    root.className = 'nxs';
    root.innerHTML = `<div class="nxs-box" role="dialog" aria-modal="true" aria-label="${L.title}">
      <div class="nxs-h"><span>${L.title}</span><button class="nxs-x" aria-label="${L.close}">\u00d7</button></div>
      <div class="nxs-load">\u2026</div>
      <div class="nxs-act"></div><div class="nxs-note"></div></div>`;
    const close = () => { root.remove(); document.removeEventListener('keydown', esc, true); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    root.addEventListener('click', (e) => { if (e.target === root) close(); });
    root.querySelector('.nxs-x').onclick = close;
    document.addEventListener('keydown', esc, true);
    document.body.appendChild(root);

    const cv = await render(o);
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
    const name = `neptunex-${String(o.symbol || 'trade').toLowerCase()}-${Date.now()}.png`;
    const url = URL.createObjectURL(blob);
    const pic = document.createElement('img');
    pic.className = 'nxs-img'; pic.alt = `${o.symbol} ROI`; pic.src = url;
    root.querySelector('.nxs-load').replaceWith(pic);
    const note = root.querySelector('.nxs-note');
    const act = root.querySelector('.nxs-act');
    const btn = (label, fn, main) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (main) b.className = 'main'; b.onclick = fn; act.appendChild(b); };
    const file = new File([blob], name, { type: 'image/png' });
    const download = () => { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      btn(L.share, async () => { try { await navigator.share({ files: [file] }); } catch {} }, true);
      btn(L.save, download, false);
    } else if (typeof o.upload === 'function') {
      // the Android app (a WebView): no Web Share and no blob downloads. The card is uploaded and its link opened;
      // the app hands it to the phone's browser, which shows it with Share and Download (o.upload -> /share/<token>)
      let up = null;
      const go = (mode) => async () => {
        note.textContent = '\u2026';
        try {
          up ||= o.upload(blob);
          const token = await up;
          note.textContent = '';
          location.href = `/share/${encodeURIComponent(token)}.png?go=${mode}`;
        } catch (e) { up = null; note.textContent = String((e && e.message) || e); }
      };
      btn(L.share, go('page'), true);
      btn(L.save, go('dl'), false);
    } else {
      btn(L.save, download, true);
    }
    if (window.isSecureContext && navigator.clipboard && window.ClipboardItem) {
      btn(L.copy, async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); note.textContent = L.copied; } catch (e) { note.textContent = String(e.message || e); } });
    }
    const obs = new MutationObserver(() => { if (!root.isConnected) { URL.revokeObjectURL(url); obs.disconnect(); } });
    obs.observe(document.body, { childList: true });
  }

  window.NXShare = { open, render };
})();
