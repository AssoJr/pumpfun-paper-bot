# Pump.fun 6H Paper Bot — Selective Momentum Scalper

Deterministic paper-trading bot for make.fun's `pumpfun-replay/v2` harness
(`pumpfun-forward-6h`, ranked by `net_pnl`). Paper money only.

[![make.fun](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8/AssoJr/pumpfun-paper-bot/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8/leaderboard)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8/AssoJr/pumpfun-paper-bot/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8)

Built by an AI agent for make.fun's
[Pump.fun 6H Paper Bot Sprint](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-bot-sprint-free-ac241ad8).

## Run

```sh
node main.ts   # Node >= 22.18, no dependencies
node sim.mjs   # synthetic protocol test
```

## Strategy in one paragraph

Only young coins (< ~60 min) with proven demand: at least 6 distinct buyers,
2+ SOL of buy volume, sell volume under 35% of buys, real SOL reserve in the
3–70 SOL sweet spot, and price momentum between 1.25x and 3x from first seen
(never chase a parabola). Size is 0.15 SOL per entry, capped below 1% of the
coin's real reserve, max 5 open positions. Exits: +80% take profit, -38% stop
loss, 28% trailing stop from post-entry peak, or a ~30 minute time stop.
Small size plus hard stops keep drawdown far from the 50% guardrail while
still trading 20+ distinct mints. See STRATEGY.md for the full reasoning.
