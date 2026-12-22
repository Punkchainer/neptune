// 2.17.0 (PunkChainer, 2026-12-22: "que el usuario reciba este informe en el cliente y acepte o no la modificación"): what
// a strategy's training found, as a report the user accepts or declines here. Nothing changes until they accept; what they
// had before is kept, so it can be undone at any time. Only new trades change.
import { db, saveSettings } from './store.mjs';

export const IMPROVEMENTS = [
  {
    id: 'scalper-tp15',
    strategy: 'scalper',
    date: '2026-12-22',
    title: 'El Scalper encontró una salida mejor',
    lead: 'Revisó 215 de sus trades cerrados con velas de 1 minuto y probó otras salidas. La mejor: cobrar todo en un solo objetivo a +1,5 % del precio, en vez de repartirlo en varios.',
    rows: [ // ROI net per trade, % of the margin, at 20x, estimated fees included
      { name: 'Todos (215)', before: -5.0, after: -1.5 },
      { name: 'Los 129 más antiguos', before: -6.8, after: -3.9 },
      { name: 'Los 86 más recientes', before: -2.2, after: 2.2 },
    ],
    base: 'ROI neto medio por trade sobre el margen, a 20x, con comisiones estimadas. «Antes» = los objetivos del Scalper con break-even a +1 %; «Después» = un objetivo a +1,5 % con el mismo break-even.',
    changes: [
      'Take profit del Scalper: un solo objetivo a +1,5 % del precio que cierra toda la operación (+30 % del margen a 20x, antes de comisiones).',
      'Stop: el mismo de cada señal. Break-even: al avanzar +1 %.',
      'La operación la cierran tu objetivo o tu stop: ya no la mueven ni la cierran los objetivos del plan anterior.',
      'Se abren las mismas señales y con tu mismo tamaño. NeptuneX, las demás estrategias y las operaciones ya abiertas no cambian.',
    ],
    warning: 'Es una simulación con unos 4 días de trades, sin deslizamiento, y la media de todos sigue siendo negativa: pierde menos, pero no garantiza ganancias. En real puede salir peor. Puedes deshacerlo cuando quieras.',
    exits: { own: true, sl: { auto: true }, tp: { auto: false, pct: 1.5 }, be: { mode: 'percent', pct: 1 } },
  },
];

const find = (id) => IMPROVEMENTS.find((x) => x.id === id);
const stateOf = (id) => db.settings.improvements?.[id]?.state || 'pending';

/** For the panel: each report with the user's answer. */
export const improvementsPublic = () => IMPROVEMENTS.map(({ exits, ...x }) => ({ ...x, state: stateOf(x.id), at: db.settings.improvements?.[x.id]?.at || null }));

/**
 * Does this strategy's trade end only by its own target / stop here (accepted report)? Then the strategy's break-even,
 * stop moves and close, which follow its old partial targets, must not touch it. False again if the user went back to
 * the general exits or to the strategy's targets in Ajustes.
 */
export const ownsExit = (strategy) => IMPROVEMENTS.some((x) => {
  const e = db.settings.exits?.[x.strategy];
  return x.strategy === strategy && stateOf(x.id) === 'accepted' && e?.own === true && e.tp?.auto === false;
});

/** accept | decline | undo. Returns the new state. */
export function decide(id, action) {
  const x = find(id);
  if (!x) throw new Error('No encuentro ese informe.');
  const s = db.settings;
  const old = s.improvements?.[id] || {};
  const exits = { ...(s.exits || {}) };
  let next;
  if (action === 'accept') {
    if (old.state === 'accepted') return 'accepted';
    next = { state: 'accepted', at: Date.now(), prev: exits[x.strategy] ? structuredClone(exits[x.strategy]) : null };
    exits[x.strategy] = { own: true, sl: { ...s.sl, ...x.exits.sl }, tp: { ...x.exits.tp }, be: { ...x.exits.be } };
  } else if (action === 'decline') {
    if (old.state === 'accepted') throw new Error('Ya lo aceptaste: usa «Deshacer».');
    next = { state: 'declined', at: Date.now(), prev: null };
  } else if (action === 'undo') {
    if (old.state !== 'accepted') throw new Error('No hay nada que deshacer.');
    if (old.prev) exits[x.strategy] = old.prev;
    else delete exits[x.strategy]; // it had none of its own: the general ones again
    next = { state: 'declined', at: Date.now(), prev: null };
  } else throw new Error('Respuesta no válida.');
  saveSettings({ ...s, exits, improvements: { ...(s.improvements || {}), [id]: next } });
  return next.state;
}
