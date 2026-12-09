# Strategy — Selective Momentum Scalper

## Contest shape (from the kit)

- `pumpfun-replay/v2`, forward 6h window, ranked by `net_pnl` in lamports.
- Capital 10 SOL, max 5 open positions, max 16 orders/batch, each order at
  most 1% of the coin's real SOL reserve, latency 2 slots.
- Fees ~1.25% round trip (95 + 30 bps each side) plus tx fees: overtrading
  small edges loses. Prize requires beating hold-cash (net PnL > 0).
- Guardrails: at least 20 distinct mints, max drawdown 50%, min buy 0.01 SOL.

## Why this shape wins or survives

Most pump.fun coins die within minutes; the few that run do so with broad,
real demand. The bot therefore refuses to be first: it waits for at least 6
distinct buyers and 2 SOL of buy flow with sells under 35% of buys, which
filters single-wallet wash pumps and instant dumps. Momentum 1.25x–3x from
first seen price confirms the move while refusing parabolic tops where the
next buyer is exit liquidity. Reserve 3–70 SOL keeps entries in coins liquid
enough to exit but early enough to still multiply.

## Risk math

0.15 SOL per entry is 1.5% of capital; five concurrent positions risk at
most ~7.5% of capital, and the -38% stop caps a single loss near 0.06 SOL.
Even a long losing streak cannot approach the 50% drawdown guardrail, while
small size makes 20+ distinct mints trivially reachable in 6 hours. The
+80% take profit and 28% trailing stop harvest runners before the usual
full retrace; the 30-minute time stop frees slots from dead coins.

## Determinism

No randomness, no network, no clock reads: identical input batches always
produce identical orders. Malformed lines are ignored, every batch gets
exactly one reply echoing its `seq`, orders never exceed batch/position/
reserve caps.
