// Neptune Client launcher (2.2.0): runs the newest version the auto-update downloaded into DATA_DIR/app/<version>,
// or the one built into the image. A downloaded version that fails to start 3 times in a row (it never stayed up 2
// minutes) is marked bad and the launcher goes back to the previous good one, or to the built-in one.
// Only src/, public/ and package.json are updated this way: a change to the Dockerfile or docker-compose.yml still
// needs "git pull && docker compose up -d --build".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
const APP = path.join(DATA_DIR, 'app');
const BOOT = path.join(APP, 'boot.json');
const builtIn = JSON.parse(fs.readFileSync(path.join(here, '../package.json'), 'utf8')).version;

const parts = (v) => String(v || '0').split('.').map((x) => parseInt(x, 10) || 0);
const newer = (a, b) => {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
const has = (v) => v && fs.existsSync(path.join(APP, v, 'src', 'server.mjs'));

let st = {};
try {
  st = JSON.parse(fs.readFileSync(BOOT, 'utf8'));
} catch {}
const save = () => {
  try {
    fs.mkdirSync(APP, { recursive: true });
    fs.writeFileSync(`${BOOT}.tmp`, JSON.stringify(st, null, 2));
    fs.renameSync(`${BOOT}.tmp`, BOOT);
  } catch (e) {
    console.error('[boot]', e.message);
  }
};

let run = null; // the downloaded version to run, or null for the built-in one
if (st.version && newer(st.version, builtIn) && has(st.version)) {
  if (!st.good && (st.tries || 0) >= 3) {
    console.error(`[boot] Neptune ${st.version} no arrancó 3 veces: vuelvo a la versión anterior.`);
    st = { ...st, bad: st.version, version: st.prev && newer(st.prev, builtIn) && has(st.prev) ? st.prev : null, good: true, tries: 0 };
    save();
    run = st.version;
  } else {
    if (!st.good) {
      st.tries = (st.tries || 0) + 1;
      save();
    }
    run = st.version;
  }
}
process.env.NEPTUNE_BOOT = BOOT;
process.env.NEPTUNE_BUILTIN = builtIn;
if (run) process.env.NEPTUNE_BOOT_VERSION = run;
await import(pathToFileURL(run ? path.join(APP, run, 'src', 'server.mjs') : path.join(here, 'server.mjs')).href);
