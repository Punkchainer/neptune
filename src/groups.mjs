// Coin groups for NeptuneX's signals (2.7.0, PunkChainer 2026-12-14: "crear grupos en el cliente para que seleccionen
// si tradearlas o no y el apalancamiento", "eso nada más afecta a NeptuneX"). Each group can be switched off (its new
// NeptuneX signals are not opened) and given its own fixed leverage; by default every group is on and uses the general
// leverage setting. Other strategies (3K, Punk, manual trades) never look at the groups.
export const COIN_GROUPS = [
  { key: 'principales', name: 'Principales', coins: ['BTC', 'ETH', 'SOL', 'BCH', 'LINK', 'DOT', 'ETC', 'NEAR', 'UNI', 'LDO', 'ENS', 'ENA', 'HYPE'] },
  { key: 'altcoins', name: 'Altcoins', coins: ['AAVE', 'ADA', 'ALGO', 'APT', 'ARB', 'AVAX', 'CAKE', 'LPT', 'RENDER', 'TAO', 'STX', 'XLM'] },
  { key: 'memes', name: 'Memes', coins: ['1000PEPE', 'WIF', 'FARTCOIN', 'DOGE'] },
  { key: 'acciones', name: 'Acciones', coins: ['NVDA', 'TSLA', 'SAMSUNG', 'AAPL', 'MSTR', 'SKHYNIX', 'AMD', 'MSFT', 'HYUNDAI', 'INTC', 'SPCX',
    'SNDK', 'MU', 'CRCL', 'GOOGL', 'META', 'MRVL', 'ORCL', 'BABA', 'NFLX', 'GLW', 'IBM', 'DIS', 'CRM', 'MCD'] },
  { key: 'otras', name: 'Otras', coins: [] }, // every coin not in a group above
];

/** The group a coin (or pair) belongs to. */
export function groupOf(coinOrPair) {
  const c = String(coinOrPair || '').toUpperCase().replace(/(USDT|USDC|USD)$/, '');
  return (COIN_GROUPS.find((g) => g.coins.includes(c)) || COIN_GROUPS.at(-1)).key;
}

export const groupName = (key) => COIN_GROUPS.find((g) => g.key === key)?.name || key;

/** Defaults: all on, the general leverage (fixed: false). */
export const DEFAULT_GROUPS = Object.fromEntries(COIN_GROUPS.map((g) => [g.key, { on: true, fixed: false, lev: 10 }]));

/** NeptuneX's own signals (its old names included): the only ones the groups apply to. */
export const isNeptunexStrategy = (k) => ['neptunex', 'neptunex-ia', 'trail', 'bigcap'].includes(String(k || ''));
