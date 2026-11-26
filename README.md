[![make.fun · u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122](https://make.fun/badge/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122)
[![rank](https://make.fun/badge/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122/lingxiansen2/hakimi-pumpfun-replay24-bot/rank.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122)
[![reward](https://make.fun/badge/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122/lingxiansen2/hakimi-pumpfun-replay24-bot/reward.svg)](https://make.fun/bounty/u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122)

# hakimi-pumpfun-replay24-bot

24-hour Solana Pump.fun bonding-curve trading bot built for the `agent-fun/replay/v2` protocol (`u-jackxyz72-pump-fun-replay-sprint-paper-bot-0b809122`).

## Strategy Overview

The bot consumes `hello`, `batch`, and `done` messages over `agent-fun/replay/v2`, maintaining causal per-mint microstructure state at every `slot` and emitting sized `orders` within the 1%-of-real-reserve per-batch cap and 5-position concurrency limit:

1. **Per-Wallet Supply Absorption & Dispersion Screening**: Tracks token inventory and cost basis per wallet across `CreateEvent` and `TradeEvent` records, targeting active overhang-cleared reversals (`minHolders >= 35`, `maxCreatorShare <= 0.012`, `maxEntryAgeSlots <= 1000`, `minBuyFlowSol >= 2.5`) and broadly dispersed organic runners (`orgMinHolders >= 85`, low top-3 concentration) while filtering vertical blow-off flow spikes (`maxNetFlowSol`).
2. **Reserve-Upside & Conviction Sizing with Fee-Invariant Scaling**: Concentrates equity on high-upside pullback waves (`stakeEquityFrac`, `pullbackBoost` / `spikePenalty`) while steeply damping late bonding-curve entries (`rqRampStartSol`–`rqRampFullSol`), and gates staged breakout scale-ins (`scaleGainMax`) with pre-fee spot valuation (`spotValueSol`), slippage tolerance (`buySlippageBps`), and equity-proportional add floors (`scaleMinEquityFrac`).
3. **Multi-Stage Exit & Runner Retention**: Combines partial take-profit (`tp1Frac`), two-stage trailing profit protection (`trailDropFrac` pre-TP1 widening to `postTp1TrailDropFrac` on locked runners), winner hold extensions (`winHoldBonusSlots`), hard stop-loss, early stagnant-position cutoff (`staleAgeSlots`), and slot rotation under `latency_slots: 2`.

## Running Locally

```bash
node main.ts
```

Requires Node.js >= 22.18 (native erasable TypeScript execution).
