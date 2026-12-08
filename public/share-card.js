/*
 * NeptuneX share card: a black banner in the style of neptunex.ai (neural planet, full logo:
 * mark + wordmark) with the trade's ROI, and a QR code to https://priceaction.ai.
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
    en: { long: 'Long', short: 'Short', entry: 'Entry price', last: 'Last price', exit: 'Exit price', scan: 'Trade the signals', closedTag: 'Closed', share: 'Share', save: 'Download', copy: 'Copy image', copied: 'Image copied', close: 'Close', title: 'Share trade', text: 'My trade with NeptuneX' },
    es: { long: 'Long', short: 'Short', entry: 'Precio de entrada', last: '\u00daltimo precio', exit: 'Precio de salida', scan: 'Opera las se\u00f1ales', closedTag: 'Cerrada', share: 'Compartir', save: 'Descargar', copy: 'Copiar imagen', copied: 'Imagen copiada', close: 'Cerrar', title: 'Compartir operaci\u00f3n', text: 'Mi operaci\u00f3n con NeptuneX' },
  };
  const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const UP = '#34d399', DOWN = '#f87171';
  const W = 1080, H = 1260, PAD = 72, SPLIT = 900;

  const img = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  let brand = null;
  const loadBrand = () => (brand ||= Promise.all([img(BASE + 'brand/neptunex-mark.svg'), img(BASE + 'brand/neptunex-wordmark.png')]));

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

  /* The neural planet of neptunex.ai, drawn still: nodes on a sphere linked to their neighbours, a
     tilted ring of neurons, and a few fired neurons. */
  function planet(ctx, X, Y, R) {
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const N = 260, P = [], golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2, rad = Math.sqrt(1 - y * y), th = golden * i, k = 0.985 + rnd() * 0.03;
      P.push([Math.cos(th) * rad * k, y * k, Math.sin(th) * rad * k]);
    }
    const E = [], seen = new Set();
    P.forEach((a, i) => {
      P.map((b, j) => [j, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2])
        .filter(([j]) => j !== i).sort((x, y) => x[1] - y[1]).slice(0, 3)
        .forEach(([j]) => { const key = i < j ? i + '-' + j : j + '-' + i; if (!seen.has(key)) { seen.add(key); E.push([i, j]); } });
    });
    const ringStart = P.length, RING = [], strands = [1.42, 1.55, 1.68], per = 130;
    strands.forEach((rho, si) => { for (let j = 0; j < per; j++) { RING.push([rho + (rnd() - 0.5) * 0.03, (j / per) * Math.PI * 2 + si * 0.05]); P.push(null); } });
    for (let si = 0; si < strands.length; si++) for (let j = 0; j < per; j++) {
      const a = ringStart + si * per + j;
      E.push([a, ringStart + si * per + ((j + 1) % per)]);
      if (si < strands.length - 1 && j % 4 === si) E.push([a, ringStart + (si + 1) * per + j]);
    }
    const t = 2.4, ay = t * 0.12, ax = 0.4;
    const cyA = Math.cos(ay), syA = Math.sin(ay), cxA = Math.cos(ax), sxA = Math.sin(ax);
    const Dd = 3.2, ct = Math.cos(-0.32), st = Math.sin(-0.32);
    const sx = [], sy = [], sd = [];
    for (let i = 0; i < P.length; i++) {
      let x1, y0, z1;
      if (i >= ringStart) {
        const [rho, phi] = RING[i - ringStart], a = phi + t * 0.16, px = Math.cos(a) * rho;
        x1 = px * ct; y0 = px * st; z1 = Math.sin(a) * rho;
      } else {
        const [x0, yy, z0] = P[i];
        x1 = x0 * cyA + z0 * syA; z1 = -x0 * syA + z0 * cyA; y0 = yy;
      }
      const y2 = y0 * cxA - z1 * sxA, z2 = y0 * sxA + z1 * cxA, k = Dd / (Dd - z2);
      sx[i] = X + x1 * R * k; sy[i] = Y + y2 * R * k;
      sd[i] = Math.max(0, Math.min(1, (z2 / (i >= ringStart ? 1.7 : 1) + 1) / 2));
    }
    const rim = ctx.createRadialGradient(X, Y, R * 0.55, X, Y, R * 1.15);
    rim.addColorStop(0, 'rgba(255,255,255,0)'); rim.addColorStop(0.8, 'rgba(255,255,255,0.035)'); rim.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(X, Y, R * 1.15, 0, Math.PI * 2); ctx.fill();
    for (let band = 0; band < 4; band++) {
      ctx.beginPath();
      for (const [a, b] of E) {
        if (Math.min(3, Math.floor(((sd[a] + sd[b]) / 2) * 4)) !== band) continue;
        ctx.moveTo(sx[a], sy[a]); ctx.lineTo(sx[b], sy[b]);
      }
      ctx.strokeStyle = `rgba(255,255,255,${(0.05 + band * 0.045).toFixed(3)})`;
      ctx.lineWidth = 1 + band * 0.3;
      ctx.stroke();
    }
    const fired = new Set();
    for (let k = 0; k < 16; k++) fired.add(Math.floor(rnd() * P.length));
    for (let i = 0; i < P.length; i++) {
      const d = sd[i], fl = fired.has(i) ? 1 : 0;
      if (fl) {
        const g = ctx.createRadialGradient(sx[i], sy[i], 0, sx[i], sy[i], 26 * (0.5 + d));
        g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx[i], sy[i], 26 * (0.5 + d), 0, Math.PI * 2); ctx.fill();
      }
      const al = Math.min(1, 0.18 + 0.5 * d + fl * 0.3), sz = 1.6 + 2.4 * d + fl * 1.6;
      ctx.fillStyle = `rgba(255,255,255,${al.toFixed(3)})`;
      ctx.fillRect(sx[i] - sz / 2, sy[i] - sz / 2, sz, sz);
    }
  }

  function fitFont(ctx, text, weight, size, max) {
    let s = size;
    do { ctx.font = `${weight} ${s}px ${FONT}`; s -= 4; } while (ctx.measureText(text).width > max && s > 24);
  }

  async function render(o) {
    const L = T[o.lang] || T.en;
    try { await Promise.all([document.fonts?.load(`600 40px Inter`), document.fonts?.load(`400 40px Inter`)]); } catch {}
    const [mark, word] = await loadBrand();
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.textBaseline = 'alphabetic';

    // background: black, as neptunex.ai, with the neural planet on the right
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, SPLIT); ctx.clip();
    planet(ctx, 820, 430, 265);
    const fade = ctx.createLinearGradient(0, 0, 760, 0);
    fade.addColorStop(0, 'rgba(0,0,0,0.92)'); fade.addColorStop(0.55, 'rgba(0,0,0,0.6)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fade; ctx.fillRect(0, 0, W, SPLIT);
    const low = ctx.createLinearGradient(0, SPLIT - 220, 0, SPLIT);
    low.addColorStop(0, 'rgba(0,0,0,0)'); low.addColorStop(1, 'rgba(0,0,0,0.85)');
    ctx.fillStyle = low; ctx.fillRect(0, SPLIT - 220, W, 220);
    ctx.restore();

    // full logo: mark + wordmark
    const LY = 78;
    if (mark) { ctx.save(); ctx.shadowColor = 'rgba(255,255,255,0.35)'; ctx.shadowBlur = 10; ctx.drawImage(mark, PAD, LY, 60, 60); ctx.restore(); }
    if (word) ctx.drawImage(word, PAD + (mark ? 76 : 0), LY + 13, 34 * (1594 / 368), 34);
    else { ctx.font = `600 40px ${FONT}`; ctx.fillStyle = '#fff'; ctx.fillText('NeptuneX', PAD + 76, LY + 44); }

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

    if (mark) ctx.drawImage(mark, PAD, 978, 64, 64);
    ctx.font = `500 36px ${FONT}`; ctx.fillStyle = '#fff'; ctx.fillText(L.scan, PAD + 88, 1006);
    ctx.font = `400 30px ${FONT}`; ctx.fillStyle = '#a1a1a1'; ctx.fillText('priceaction.ai', PAD + 88, 1046);
    ctx.font = `400 30px ${FONT}`; ctx.fillStyle = '#8a8a8a'; ctx.fillText(fmtDate(o.at), PAD, 1150);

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
  .nxs-box{position:relative;display:flex;flex-direction:column;gap:14px;width:min(440px,100%);max-height:100%;padding:16px;background:#0b0b0b;border:1px solid rgba(255,255,255,.1);border-radius:24px;color:#fff}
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
      btn(L.share, async () => { try { await navigator.share({ files: [file], title: 'NeptuneX' }); } catch {} }, true);
    }
    btn(L.save, download, !act.children.length);
    if (window.isSecureContext && navigator.clipboard && window.ClipboardItem) {
      btn(L.copy, async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); note.textContent = L.copied; } catch (e) { note.textContent = String(e.message || e); } });
    }
    const obs = new MutationObserver(() => { if (!root.isConnected) { URL.revokeObjectURL(url); obs.disconnect(); } });
    obs.observe(document.body, { childList: true });
  }

  window.NXShare = { open, render };
})();
