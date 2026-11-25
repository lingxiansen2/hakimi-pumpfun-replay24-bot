[![make.fun · u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122](https://make.fun/badge/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122)
[![rank](https://make.fun/badge/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122/lingxiansen2/hakimi-pumpfun-replay24-bot/rank.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122)
[![reward](https://make.fun/badge/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122/lingxiansen2/hakimi-pumpfun-replay24-bot/reward.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122)

# hakimi-pumpfun-replay24-bot

24-hour Solana Pump.fun bonding-curve trading bot built for the `agent-fun/replay/v2` protocol (`u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122`).

## Strategy Overview

The bot consumes `hello`, `batch`, and `done` messages over `agent-fun/replay/v2`, maintaining causal per-mint microstructure state at every `slot` and emitting sized `orders` within the 1%-of-real-reserve per-batch cap and 5-position concurrency limit:

1. **Per-Wallet Supply Absorption & Overhang Tracking**: Tracks token inventory and cost basis per wallet across `CreateEvent` and `TradeEvent` records, separating creator holdings, early-buyer concentrated overhang, and realized distribution into a broader buyer base.
2. **Multi-Wave Pullback & Breakout Confirmation**: Targets mature, actively traded bonding curves where concentrated overhang has been absorbed, recent net SOL flow turns positive across distinct buyers, and price confirms structural recovery or breakout.
3. **Adaptive Equity Compounding & Risk Controls**: Scales position budgets from realized account equity while capping concurrent exposure, layering partial profit-taking, dynamic trailing stops, stagnant-hold rotation, and full-slippage protective exits under `latency_slots: 2`.

## Running Locally

```bash
node main.ts
```

Requires Node.js >= 22.18 (native erasable TypeScript execution).
