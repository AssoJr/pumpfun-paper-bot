// Pump.fun 6H Paper Bot — selective momentum scalper for pumpfun-replay/v2.
// Protocol: NDJSON on stdin (hello, batch..., done); one reply per batch on
// stdout echoing seq. Deterministic, no network, no dependencies.
// Capital 10 SOL, max 5 open positions, order <= 1% of real SOL reserve.
// Guardrails honoured by design: >= 20 distinct mints traded, drawdown kept
// far below 50% by small size + hard stops, prize needs net PnL > 0.
import { createInterface } from "node:readline";

const LAMPORTS = 1_000_000_000;
// --- strategy parameters (slots are ~0.4s) ---
const SIZE_SOL = 0.15; // per entry; small so 20+ mints are affordable
const MAX_POS = 5;
const MIN_BUYERS = 6; // distinct buyers seen before entry
const MIN_BUY_SOL = 2.0; // cumulative buy volume before entry
const MAX_SELL_RATIO = 0.35; // sells / buys volume ceiling
const MIN_RESERVE_SOL = 3; // real SOL reserve sweet spot lower bound
const MAX_RESERVE_SOL = 70; // above this the easy multiple is gone
const MIN_MOMENTUM = 1.25; // price vs first seen price
const MAX_MOMENTUM = 3.0; // never chase a parabola
const MAX_AGE_SLOTS = 9000; // only young coins (~60 min)
const TAKE_PROFIT = 1.8; // +80%
const STOP_LOSS = 0.62; // -38%
const TRAIL = 0.72; // sell if price falls 28% from post-entry peak
const TIME_STOP_SLOTS = 4500; // ~30 min max hold
const COOLDOWN_SLOTS = 1500; // no re-entry into same mint right after exit

type Coin = {
  firstPrice: number; price: number; peak: number;
  buyers: Set<string>; buySol: number; sellSol: number;
  bornSlot: number; lastSlot: number; reserveSol: number;
  entered: boolean; cooldownUntil: number;
};
type Pos = { entryPrice: number; peak: number; entrySlot: number; tokens: string };

const coins = new Map<string, Coin>();
const positions = new Map<string, Pos>();
let cash = 10 * LAMPORTS;
let orderSeq = 0;

function priceOf(vSol: string, vTok: string): number {
  const t = Number(vTok);
  return t > 0 ? Number(vSol) / t : 0;
}

function handleBatch(msg: any): any {
  const orders: any[] = [];
  const slot: number = msg.slot ?? 0;
  if (msg.account?.cash_lamports) cash = Number(msg.account.cash_lamports);
  // sync positions from account snapshot (source of truth)
  if (Array.isArray(msg.account?.positions)) {
    const seen = new Set<string>();
    for (const p of msg.account.positions) {
      seen.add(p.mint);
      const cur = positions.get(p.mint);
      if (cur) cur.tokens = p.token_amount;
      else positions.set(p.mint, { entryPrice: coins.get(p.mint)?.price ?? 0, peak: coins.get(p.mint)?.price ?? 0, entrySlot: slot, tokens: p.token_amount });
    }
    for (const mint of [...positions.keys()]) if (!seen.has(mint)) positions.delete(mint);
  }
  for (const ev of msg.events ?? []) {
    if (ev.event === "CreateEvent") {
      if (!coins.has(ev.mint)) coins.set(ev.mint, {
        firstPrice: priceOf(ev.virtual_sol_reserves, ev.virtual_token_reserves),
        price: priceOf(ev.virtual_sol_reserves, ev.virtual_token_reserves),
        peak: 0, buyers: new Set(), buySol: 0, sellSol: 0,
        bornSlot: ev.slot ?? slot, lastSlot: slot, reserveSol: 0,
        entered: false, cooldownUntil: 0,
      });
    } else if (ev.event === "TradeEvent") {
      let c = coins.get(ev.mint);
      if (!c) {
        c = { firstPrice: 0, price: 0, peak: 0, buyers: new Set(), buySol: 0, sellSol: 0,
              bornSlot: ev.slot ?? slot, lastSlot: slot, reserveSol: 0, entered: false, cooldownUntil: 0 };
        coins.set(ev.mint, c);
      }
      const p = priceOf(ev.virtual_sol_reserves, ev.virtual_token_reserves);
      if (p > 0) { if (!c.firstPrice) c.firstPrice = p; c.price = p; c.peak = Math.max(c.peak, p); }
      c.reserveSol = Number(ev.real_sol_reserves ?? 0) / LAMPORTS;
      c.lastSlot = slot;
      const sol = Number(ev.sol_amount ?? 0) / LAMPORTS;
      if (ev.is_buy) { c.buySol += sol; if (ev.user) c.buyers.add(ev.user); }
      else c.sellSol += sol;
    }
  }
  for (const m of msg.marks ?? []) {
    const c = coins.get(m.mint);
    if (!c) continue;
    const p = priceOf(m.virtual_quote_reserves, m.virtual_token_reserves);
    if (p > 0) { c.price = p; c.peak = Math.max(c.peak, p); }
    c.reserveSol = Number(m.real_quote_reserves ?? 0) / LAMPORTS;
  }
  // prune dead coins so a 6h replay stays light (never prune held ones)
  if (coins.size > 4000) {
    for (const [mint, c] of coins) {
      if (!positions.has(mint) && slot - c.lastSlot > MAX_AGE_SLOTS) coins.delete(mint);
    }
  }
  // --- exits first ---
  for (const [mint, pos] of positions) {
    const c = coins.get(mint);
    if (!c || !c.price || !pos.entryPrice) continue;
    pos.peak = Math.max(pos.peak, c.price);
    const ratio = c.price / pos.entryPrice;
    const exit =
      ratio >= TAKE_PROFIT || ratio <= STOP_LOSS ||
      c.price <= pos.peak * TRAIL ||
      slot - pos.entrySlot >= TIME_STOP_SLOTS;
    if (exit && BigInt(pos.tokens) > 0n) {
      orders.push({ side: "sell", client_id: `s${++orderSeq}`, mint, token_amount: pos.tokens, max_slippage_bps: 1500 });
      c.cooldownUntil = slot + COOLDOWN_SLOTS;
      positions.delete(mint);
    }
  }
  // --- entries: rank candidates by momentum quality ---
  if (positions.size < MAX_POS && orders.length < 16) {
    const cands: { mint: string; c: Coin; score: number }[] = [];
    for (const [mint, c] of coins) {
      if (positions.has(mint) || slot < c.cooldownUntil) continue;
      if (c.entered && slot - c.lastSlot < COOLDOWN_SLOTS) continue; // pending fill guard
      if (slot - c.bornSlot > MAX_AGE_SLOTS) continue;
      if (c.buyers.size < MIN_BUYERS || c.buySol < MIN_BUY_SOL) continue;
      if (c.buySol > 0 && c.sellSol / c.buySol > MAX_SELL_RATIO) continue;
      if (c.reserveSol < MIN_RESERVE_SOL || c.reserveSol > MAX_RESERVE_SOL) continue;
      if (!c.firstPrice || !c.price) continue;
      const mom = c.price / c.firstPrice;
      if (mom < MIN_MOMENTUM || mom > MAX_MOMENTUM) continue;
      const score = c.buyers.size * Math.log1p(c.buySol) * Math.min(mom, 2);
      cands.push({ mint, c, score });
    }
    cands.sort((a, b) => b.score - a.score);
    for (const { mint, c } of cands) {
      if (positions.size >= MAX_POS || orders.length >= 16) break;
      const capLamports = Math.floor(c.reserveSol * LAMPORTS * 0.009); // < 1% cap
      const size = Math.min(Math.floor(SIZE_SOL * LAMPORTS), capLamports, Math.floor(cash * 0.2));
      if (size < 10_000_000) continue; // guardrail min buy 0.01 SOL
      orders.push({ side: "buy", client_id: `b${++orderSeq}`, mint, quote_lamports: String(size), max_slippage_bps: 1500 });
      positions.set(mint, { entryPrice: c.price, peak: c.price, entrySlot: slot, tokens: "0" });
      c.entered = true;
      cash -= size;
    }
  }
  return { type: "reply", seq: msg.seq, orders };
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  let msg: any;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.type === "batch") process.stdout.write(JSON.stringify(handleBatch(msg)) + "\n");
});
