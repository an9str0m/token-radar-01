// Token Launch Radar — the value model, the farm plans and the board checks.
//
// Everything on the board is derived from the sealed snapshot's own ten fields at run time.
// No protocol is named in this file: the peer multiples come from the tokened protocols the
// snapshot itself carries, and the ranking falls out of TVL, seven-day growth and the time a
// protocol has run with no token recorded. The same input always gives the same board.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface RadarRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  tvl_usd: number;
  change_7d: number | null;
  category: string | null;
  chains: string[];
  listed_at: string | null;
  watchlist: boolean;
  multiple: number;
  peers: number;
  momentum: number;
  maturity: number;
  base_value_usd: number;
  category_tokened: number;
  category_total: number;
  farm_steps: string[];
}

export interface RadarData {
  as_of: string;
  floor_usd: number;
  protocol_count: number;
  pre_token_count: number;
  tokened_count: number;
  watchlist_count: number;
  global_multiple: number;
  rows: RadarRow[];
}

/** The model's stated constants. One place, so the dashboard can quote them verbatim. */
export const MODEL = {
  /** A peer's market-cap/TVL is winsorised into this band before any median: past it, TVL no
   *  longer measures the peer's business (one snapshot peer records a ratio above 400). */
  ratioFloor: 0.005,
  ratioCap: 3,
  /** Category weight in the blend is peers / (peers + peerBlendK); the rest is the global median. */
  peerBlendK: 8,
  /** Momentum: a 20% weekly TVL rise earns a 5% uplift, symmetric, capped at +/-10%. Current
   *  TVL already reflects the move, so the factor only leans on it. */
  momentumPerPoint: 0.0025,
  momentumMin: 0.9,
  momentumMax: 1.1,
  /** Persistence: +2% per year tracked with no token, capped at +10%. A proxy for staying
   *  power, stated as such — not evidence that a launch is near. */
  maturityPerYear: 0.02,
  maturityMax: 1.1,
} as const;

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/** The snapshot's own watchlist definition, minus its $50M floor. A wrapped, staked or bridged
 *  product of a token that already trades is not a launch that does not exist yet — the record
 *  says so itself — and neither is an exchange's own product or a later version of a tokened
 *  protocol. Every test below runs on the ten fields the snapshot carries; the floor is the
 *  only part of the house's definition this radar drops, because early is the point. */
const WRAPPER_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPER_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && WRAPPER_CATEGORIES.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (WRAPPER_WORD.test(p.name)) return false;
  for (const exchange of EXCHANGE_NAMES) {
    if (p.name === exchange) return false;
    if (p.name.startsWith(exchange) && !/[A-Za-z]/.test(p.name.charAt(exchange.length))) return false;
  }
  return true;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Median market-cap/TVL of the snapshot's priced peers (a recorded token AND a market cap),
 *  overall and per category. Ratios are winsorised first; a category's median is blended with
 *  the global median by peers / (peers + peerBlendK), so one wild peer cannot carry a board. */
export function peerMultiples(snapshot: Snapshot): { global: number; byCategory: Map<string, { multiple: number; peers: number }> } {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (isPreToken(p) || p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const ratio = Math.min(MODEL.ratioCap, Math.max(MODEL.ratioFloor, p.mcap_usd / p.tvl_usd));
    all.push(ratio);
    if (p.category !== null) {
      const list = ratios.get(p.category) ?? [];
      list.push(ratio);
      ratios.set(p.category, list);
    }
  }
  const global = all.length > 0 ? median(all) : 0.2;
  const byCategory = new Map<string, { multiple: number; peers: number }>();
  for (const [category, list] of ratios) {
    const own = median(list);
    const weight = list.length / (list.length + MODEL.peerBlendK);
    byCategory.set(category, { multiple: own * weight + global * (1 - weight), peers: list.length });
  }
  return { global, byCategory };
}

/** How many of a category's protocols record a token at all: context, never a probability. */
export function categoryTokenCounts(snapshot: Snapshot): Map<string, { tokened: number; total: number }> {
  const counts = new Map<string, { tokened: number; total: number }>();
  for (const p of snapshot.protocols) {
    if (p.category === null) continue;
    const entry = counts.get(p.category) ?? { tokened: 0, total: 0 };
    entry.total += 1;
    if (!isPreToken(p)) entry.tokened += 1;
    counts.set(p.category, entry);
  }
  return counts;
}

/** Whole days between two YYYY-MM-DD dates, or null when either side is missing. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.max(0, Math.round((end - start) / 86_400_000));
}

export interface Scored {
  implied: number;
  base: number;
  multiple: number;
  peers: number;
  momentum: number;
  maturity: number;
}

/** The implied launch value of one pre-token protocol, with every factor exposed for the page. */
export function scoreProtocol(
  p: SnapshotProtocol,
  snapshot: Snapshot,
  multiples: { global: number; byCategory: Map<string, { multiple: number; peers: number }> },
): Scored {
  const peer = p.category !== null ? multiples.byCategory.get(p.category) : undefined;
  const multiple = peer?.multiple ?? multiples.global;
  const peers = peer?.peers ?? 0;
  const momentum =
    p.change_7d === null ? 1 : Math.min(MODEL.momentumMax, Math.max(MODEL.momentumMin, 1 + p.change_7d * MODEL.momentumPerPoint));
  const days = ageDays(snapshot.as_of, p.listed_at);
  const maturity = days === null ? 1 : Math.min(MODEL.maturityMax, 1 + MODEL.maturityPerYear * (days / 365.25));
  const base = p.tvl_usd * multiple;
  const implied = Math.max(1, Math.round(base * momentum * maturity));
  return { implied, base: Math.round(base), multiple, peers, momentum, maturity };
}

// ---------- farm plans ----------

function money(usd: number): string {
  if (usd >= 1_000_000_000) return `$${(usd / 1_000_000_000).toFixed(1)}B`;
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(1)}M`;
  if (usd >= 1_000) return `$${(usd / 1_000).toFixed(0)}K`;
  return `$${usd}`;
}

type StepFn = (p: SnapshotProtocol) => string;

const chainOf = (p: SnapshotProtocol): string => p.chains[0] ?? 'its main chain';
const chainList = (p: SnapshotProtocol): string =>
  p.chains.length <= 1 ? chainOf(p) : `${p.chains.slice(0, 3).join(', ')}${p.chains.length > 3 ? ` and ${p.chains.length - 3} more chains` : ''}`;

const openAccount: StepFn = (p) =>
  `Open ${p.name} on ${chainOf(p)} and connect a fresh wallet you use only for pre-token farming, so the activity is easy to track. Cost: $0 plus about $1 of gas to fund the wallet. Time: 10 minutes, once.`;
const keepLog: StepFn = (p) =>
  `Keep a dated log of every ${p.name} action, balance and screenshot in a notes file. If a snapshot or claim is ever announced, the log is your proof of early use. Cost: $0. Time: 2 minutes after each session.`;
const watchChannels: StepFn = (p) =>
  `Follow ${p.name}'s official announcements and check them twice a week for points, quests or a token announcement; never act on a third-party link. Cost: $0. Time: 10 minutes a week.`;

const GROUP_STEPS: Record<string, StepFn[]> = {
  dex: [
    openAccount,
    (p) => `Swap a small, fixed amount on ${p.name} every week, rotating between the main pairs on ${chainList(p)} so the volume looks like real use, not one burst. Cost: about $100 of rotating capital plus $1-5 of gas a week. Time: 15 minutes a week for at least 8 weeks.`,
    (p) => `Add $100-250 of liquidity to one of ${p.name}'s main pools and leave it there; depth is the metric a young DEX with ${money(p.tvl_usd)} of TVL notices first. Cost: the deposit, which stays withdrawable, plus impermanent-loss risk. Time: 20 minutes to set up, then a monthly check.`,
    (p) => `Use ${p.name} on each of its chains (${chainList(p)}) at least twice; multi-chain activity is cheap breadth if eligibility ever counts distinct chains. Cost: $1-5 of bridge and gas fees per extra chain. Time: 30 minutes once.`,
    watchChannels,
    keepLog,
  ],
  lending: [
    openAccount,
    (p) => `Supply $100-250 to a core market on ${p.name} (${chainOf(p)}) and leave it supplied; sustained balances over weeks are the record that matters. Cost: the deposit, which stays withdrawable, plus under $1 of gas. Time: 15 minutes to set up.`,
    (p) => `Borrow a small amount against your supply on ${p.name} and repay it in full within the week, so the wallet shows both sides of the market. Cost: a few cents of interest plus gas. Time: 10 minutes, repeated monthly.`,
    (p) => `Repeat the supply on a second chain ${p.name} runs on (${chainList(p)}) if gas is cheap there, for a second independent record. Cost: another $100 deposit plus $1-3 of gas. Time: 15 minutes once.`,
    watchChannels,
    keepLog,
  ],
  perps: [
    openAccount,
    (p) => `Deposit $100-200 of collateral on ${p.name} and open small positions you close the same day, building a history of trades rather than one large bet. Cost: the collateral plus trading fees of roughly 0.05-0.1% a round trip. Time: 20 minutes twice a week.`,
    (p) => `Trade at least two different markets on ${p.name} so the record is not a single pair, and keep each position small enough that a loss is a farming cost, not a setback. Cost: fees only, about $1-3 a week at this size. Time: included above.`,
    (p) => `If ${p.name} runs a vault or liquidity pool, stake $50-100 there for a month; vault shares are the simplest durable footprint. Cost: the stake, withdrawable under the vault's terms. Time: 10 minutes to set up.`,
    watchChannels,
    keepLog,
  ],
  yield: [
    openAccount,
    (p) => `Deposit $100-250 into ${p.name}'s main vault or strategy on ${chainOf(p)} and leave it for at least a month; time-weighted balances are what a points program can see. Cost: the deposit plus under $2 of gas. Time: 15 minutes to set up.`,
    (p) => `Split a second, smaller deposit across another of ${p.name}'s strategies so the wallet is not riding on a single pool. Cost: another $50-100 plus gas. Time: 10 minutes once.`,
    (p) => `Claim or compound any rewards ${p.name} already pays on a fixed weekly rhythm; a regular cadence reads as a real user. Cost: under $1 of gas a claim. Time: 5 minutes a week.`,
    watchChannels,
    keepLog,
  ],
  bridge: [
    openAccount,
    (p) => `Bridge $50-100 to or from ${chainOf(p)} through ${p.name} once a month, in both directions over time, rather than in one large move. Cost: the bridge fee, usually 0.05-0.3%, plus gas on both chains. Time: 10 minutes a trip.`,
    (p) => `Use ${p.name} for a route you actually need (funding another farm on ${chainList(p)}) so the volume is genuine. Cost: the same fees you would pay anyway. Time: no extra time.`,
    (p) => `Keep each transfer modest and spaced out; ten small crossings over two months read better than one large one and cost about the same. Cost: roughly $5-15 of fees in total. Time: spread over the farming window.`,
    watchChannels,
    keepLog,
  ],
  staking: [
    (p) => `First check ${p.name}'s own pages for a points or incentive program in its own name, not only a wrapper of another protocol's token; if you cannot confirm one, farm a different protocol instead. Cost: $0. Time: 5 minutes, before any deposit.`,
    openAccount,
    (p) => `Stake $100-250 of the underlying asset through ${p.name} on ${chainOf(p)} and hold the position; duration is the signal a staking protocol can measure. Cost: the stake, subject to the protocol's unbonding period, plus gas. Time: 15 minutes to set up.`,
    (p) => `Use the receipt token ${p.name} issues in one mainstream money market or DEX pool, so the position shows up in two protocols' records at once. Cost: under $2 of gas, plus the usual pool risks. Time: 15 minutes once.`,
    (p) => `Restake or re-deposit any rewards monthly instead of withdrawing them, which compounds both the balance and the activity record. Cost: under $1 of gas a month. Time: 5 minutes a month.`,
    watchChannels,
    keepLog,
  ],
  generic: [
    openAccount,
    (p) => `Use ${p.name}'s core product on ${chainOf(p)} once a week in a small, consistent way: the same action a real user repeats, at a size you can sustain for two months. Cost: $50-150 of working capital plus $1-5 of gas a week. Time: 15 minutes a week.`,
    (p) => `Hold a balance or position in ${p.name} continuously rather than dipping in once; with ${money(p.tvl_usd)} of TVL tracked, durable balances are the record most likely to be counted. Cost: the balance itself, withdrawable under the product's terms. Time: 10 minutes to set up.`,
    (p) => `Try ${p.name} on a second chain it supports (${chainList(p)}) for a separate, cheap activity record. Cost: $1-5 of bridge and gas fees. Time: 20 minutes once.`,
    watchChannels,
    keepLog,
  ],
};

function groupOf(category: string | null): string {
  const c = (category ?? '').toLowerCase();
  if (c.includes('dex')) return 'dex';
  if (c.includes('lending') || c.includes('cdp')) return 'lending';
  if (c.includes('perp') || c.includes('derivative') || c.includes('option')) return 'perps';
  if (c.includes('yield') || c.includes('farming')) return 'yield';
  if (c.includes('bridge')) return 'bridge';
  if (c.includes('staking') || c.includes('restaking')) return 'staking';
  return 'generic';
}

/** Five concrete steps for one protocol, each with its cost and its time, all from the snapshot's fields. */
export function farmSteps(p: SnapshotProtocol): string[] {
  const steps = GROUP_STEPS[groupOf(p.category)] ?? GROUP_STEPS.generic!;
  return steps.map((fn) => fn(p)).map((s) => (s.length > 600 ? s.slice(0, 597).trimEnd() + '...' : s));
}

// ---------- the board ----------

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const multiples = peerMultiples(snapshot);
  const tokenCounts = categoryTokenCounts(snapshot);
  const watch = new Set(snapshot.watchlist);
  const scored = snapshot.protocols
    .filter(isRankable)
    .map((p) => ({ p, s: scoreProtocol(p, snapshot, multiples) }))
    .sort((a, b) => b.s.implied - a.s.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));
  const board: BoardRow[] = [];
  const rows: RadarRow[] = [];
  scored.forEach(({ p, s }, i) => {
    const steps = farmSteps(p);
    board.push({ slug: p.slug, name: p.name, rank: i + 1, implied_value_usd: s.implied, farm_steps: steps });
    rows.push({
      slug: p.slug,
      name: p.name,
      rank: i + 1,
      implied_value_usd: s.implied,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      category: p.category,
      chains: p.chains,
      listed_at: p.listed_at,
      watchlist: watch.has(p.slug),
      multiple: Math.round(s.multiple * 1000) / 1000,
      peers: s.peers,
      momentum: Math.round(s.momentum * 1000) / 1000,
      maturity: Math.round(s.maturity * 1000) / 1000,
      base_value_usd: s.base,
      category_tokened: p.category !== null ? (tokenCounts.get(p.category)?.tokened ?? 0) : 0,
      category_total: p.category !== null ? (tokenCounts.get(p.category)?.total ?? 0) : 0,
      farm_steps: steps,
    });
  });
  const radar: RadarData = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    protocol_count: snapshot.protocols.length,
    pre_token_count: snapshot.protocols.filter(isPreToken).length,
    tokened_count: snapshot.protocols.filter((p) => !isPreToken(p)).length,
    watchlist_count: snapshot.watchlist.length,
    global_multiple: Math.round(multiples.global * 1000) / 1000,
    rows,
  };
  return { board, radar };
}

/** The gate's board rules, checked locally so a bad board never leaves the program. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, outside 100..4000`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let previous = Number.POSITIVE_INFINITY;
  let allEqual = true;
  for (let i = 0; i < board.length; i++) {
    const row = board[i]!;
    if (!slugs.has(row.slug)) return `row ${i + 1}: slug ${row.slug} is not in the snapshot`;
    if (seen.has(row.slug)) return `row ${i + 1}: slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (row.rank !== i + 1) return `row ${i + 1}: rank is ${row.rank}`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) return `row ${i + 1}: implied value is not a positive whole number`;
    if (row.implied_value_usd > previous) return `row ${i + 1}: implied value rises as rank ascends`;
    if (row.implied_value_usd !== board[0]!.implied_value_usd) allEqual = false;
    previous = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `row ${i + 1}: farm_steps holds ${row.farm_steps.length} steps`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${i + 1}: a farm step is ${len} characters, outside 20..600`;
    }
  }
  if (allEqual) return 'every implied value is the same: that is not a ranking';
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist protocol ${slug} is missing from the board`;
  }
  return null;
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) throw new Error('snapshot shape is wrong');
  return raw;
}

/** The dashboard's data, written beside the page as data.js (window.RADAR). */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
