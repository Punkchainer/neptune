// Auto-update (2.2.0, PunkChainer 2026-12-11): every 15 minutes, and at once when a signed "client_update" webhook
// arrives, the client looks at the version on GitHub. A newer one is downloaded (only src/, public/ and package.json,
// each file checked against GitHub's own hash and with "node --check"), saved in DATA_DIR/app/<version> and, once no
// trade is being opened, the process exits: Docker (restart: unless-stopped) starts it again and src/boot.mjs runs the
// new version. If it does not start, boot.mjs goes back to the previous one. Settings, keys and trades stay in DATA_DIR.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { DATA_DIR } from './store.mjs';
import { changed, idle, log } from './engine.mjs';

const REPO = process.env.NEPTUNE_REPO || 'Punkchainer/neptune';
const BRANCH = process.env.NEPTUNE_BRANCH || 'main';
const EVERY_MS = 15 * 60_000;
const APP = path.join(DATA_DIR, 'app');
const BOOT = process.env.NEPTUNE_BOOT || '';
const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
// Docker restarts the container when the process exits; elsewhere (node by hand) the update waits for a restart
const SUPERVISED = fs.existsSync('/.dockerenv') || process.env.NEPTUNE_SUPERVISED === '1';

const parts = (v) => String(v || '0').split('.').map((x) => parseInt(x, 10) || 0);
export const newer = (a, b) => {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

const state = { status: BOOT ? 'idle' : 'unsupported', latest: null, checkedAt: null, error: null };
export const updatePublic = () => ({ ...state });

const readBoot = () => {
  try {
    return JSON.parse(fs.readFileSync(BOOT, 'utf8'));
  } catch {
    return {};
  }
};
const writeBoot = (st) => {
  fs.mkdirSync(APP, { recursive: true });
  fs.writeFileSync(`${BOOT}.tmp`, JSON.stringify(st, null, 2));
  fs.renameSync(`${BOOT}.tmp`, BOOT);
};

async function get(url, as = 'json', accept) {
  const r = await fetch(url, {
    headers: { 'user-agent': `neptune-client/${VERSION}`, ...(accept ? { accept } : {}) },
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`GitHub respondió ${r.status}`);
  return as === 'json' ? r.json() : as === 'text' ? r.text() : Buffer.from(await r.arrayBuffer());
}

const gitSha = (buf) => crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${buf.length}\0`), buf])).digest('hex');
const WANTED = (p) => p === 'package.json' || p.startsWith('src/') || p.startsWith('public/');

/** Downloads the branch's current commit into DATA_DIR/app/<version>; returns that version. */
async function download() {
  const sha = (await get(`https://api.github.com/repos/${REPO}/commits/${BRANCH}`, 'text', 'application/vnd.github.sha')).trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('respuesta de GitHub no reconocida');
  const tree = await get(`https://api.github.com/repos/${REPO}/git/trees/${sha}?recursive=1`);
  const files = (tree.tree || []).filter((e) => e.type === 'blob' && WANTED(e.path));
  if (tree.truncated || !files.length || files.length > 400) throw new Error('lista de archivos de GitHub incompleta');
  if (!files.some((e) => e.path === 'src/server.mjs') || !files.some((e) => e.path === 'package.json')) throw new Error('a la versión de GitHub le faltan archivos');
  const tmp = path.join(APP, `.tmp-${process.pid}-${Date.now()}`);
  fs.mkdirSync(tmp, { recursive: true });
  try {
    let total = 0;
    for (let i = 0; i < files.length; i += 6) {
      await Promise.all(files.slice(i, i + 6).map(async (e) => {
        const rel = path.normalize(e.path);
        if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`ruta no válida: ${e.path}`);
        const buf = await get(`https://raw.githubusercontent.com/${REPO}/${sha}/${e.path.split('/').map(encodeURIComponent).join('/')}`, 'buf');
        if (gitSha(buf) !== e.sha) throw new Error(`${e.path} no coincide con GitHub`);
        total += buf.length;
        if (total > 50e6) throw new Error('descarga demasiado grande');
        fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
        fs.writeFileSync(path.join(tmp, rel), buf);
      }));
    }
    const version = JSON.parse(fs.readFileSync(path.join(tmp, 'package.json'), 'utf8')).version;
    if (!/^\d+\.\d+\.\d+$/.test(String(version))) throw new Error('versión no reconocida');
    for (const e of files) if (e.path.endsWith('.mjs') || e.path.endsWith('.js')) execFileSync(process.execPath, ['--check', path.join(tmp, e.path)], { stdio: 'pipe', timeout: 20_000 });
    const dest = path.join(APP, version);
    fs.rmSync(dest, { recursive: true, force: true });
    fs.renameSync(tmp, dest);
    return version;
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}

/** Keeps only the versions boot.json can still run. */
function prune(keep) {
  for (const name of fs.readdirSync(APP)) {
    if (name === 'boot.json' || name === 'boot.json.tmp' || keep.includes(name)) continue;
    fs.rmSync(path.join(APP, name), { recursive: true, force: true });
  }
}

let restarting = false;
function restartWhenIdle(version) {
  if (restarting) return;
  restarting = true;
  if (!SUPERVISED) {
    state.status = 'ready';
    log('info', `Neptune ${version} descargado: reinicia Neptune para aplicarlo.`);
    return;
  }
  state.status = 'restarting';
  log('info', `Neptune ${version} descargado: se reinicia para aplicarlo en cuanto no haya ninguna operación abriéndose.`);
  const tick = setInterval(() => {
    if (!idle()) return;
    clearInterval(tick);
    console.log(`Reiniciando para pasar a Neptune ${version}…`);
    setTimeout(() => process.exit(0), 500);
  }, 2000);
}

let running = false;
let lastError = '';
/** Looks for a newer version and installs it. why: auto | webhook | manual. Mandatory: it cannot be switched off
 * (PunkChainer, 2026-12-11: every client on the same version, so a fix reaches everybody). */
export async function checkUpdate(why = 'auto') {
  if (running || restarting) return;
  if (!BOOT) {
    state.status = 'unsupported';
    return;
  }
  running = true;
  state.status = 'checking';
  changed();
  try {
    const pkg = JSON.parse(await get(`https://raw.githubusercontent.com/${REPO}/${BRANCH}/package.json`, 'text'));
    state.latest = pkg.version;
    state.checkedAt = Date.now();
    state.error = null;
    const boot = readBoot();
    if (!newer(pkg.version, VERSION)) {
      state.status = 'current';
    } else if (boot.bad === pkg.version) {
      state.status = 'failed';
      state.error = `La versión ${pkg.version} no arrancó: sigues en la ${VERSION} hasta que salga otra.`;
    } else {
      state.status = 'downloading';
      changed();
      const version = await download();
      if (!newer(version, VERSION)) {
        state.status = 'current';
      } else {
        const cur = process.env.NEPTUNE_BOOT_VERSION || null; // null = the image's own version
        writeBoot({ version, good: false, tries: 0, prev: cur, bad: boot.bad || null, at: Date.now(), from: VERSION, why });
        prune([version, cur].filter(Boolean));
        restartWhenIdle(version);
      }
    }
    lastError = '';
  } catch (e) {
    state.status = 'error';
    state.error = `No se pudo buscar la versión nueva: ${e.message}`;
    // a GitHub outage is not repeated in the log every 15 minutes
    if (why !== 'auto' || e.message !== lastError) log('warn', state.error);
    lastError = e.message;
  } finally {
    running = false;
    changed();
  }
}

/** Checks a minute after starting and then every 15 minutes; a version that stayed up 2 minutes is marked good. */
export function startUpdates() {
  if (BOOT && process.env.NEPTUNE_BOOT_VERSION) {
    setTimeout(() => {
      const st = readBoot();
      if (st.version === process.env.NEPTUNE_BOOT_VERSION && !st.good) {
        try {
          writeBoot({ ...st, good: true, tries: 0 });
          log('info', `Neptune actualizado a la ${st.version}${st.from ? ` (desde la ${st.from})` : ''}.`);
        } catch (e) {
          console.error('[update]', e.message);
        }
      }
    }, 120_000);
  }
  setTimeout(() => checkUpdate('auto'), 180_000); // after the 2 minutes that mark this version good
  setInterval(() => checkUpdate('auto'), EVERY_MS);
}
