import { BPS, type Batch, type Bot, type BotState, type Mark, type OrderInput, type Pubkey } from './vendor/agentfun-bot.ts';

export interface StrategyConfig {
  earlyAgeSlots: number;
  maxEarlyLeftShare: number;
  maxCreatorShare: number;
  minGapSlots: number;
  maxLookbackSlots: number;
  minTop3Drop: number;
  maxTop3Share: number;
  orgMinHolders: number;
  orgMaxEarlyLeftShare: number;
  orgMaxTop3Share: number;
  orgMinTop3Drop: number;
  orgStakeMult: number;
  minRealSol: number;
  maxRealSol: number;
  /** Maximum mint age in slots since CreateEvent to avoid stale zombie pools. */
  maxEntryAgeSlots: number;
  minHolders: number;
  maxDrawdownFromPeak: number;
  minNetFlowSol: number;
  maxNetFlowSol: number;
  minBuyFlowSol: number;
  minRecentBuyers: number;
  flowWindowSlots: number;
  stakeEquityFrac: number;
  maxExposureFrac: number;
  ddThrottleFactor: number;
  pullbackBoost: number;
  spikePenalty: number;
  rqRampStartSol: number;
  rqRampFullSol: number;
  rqRampMinMult: number;
  maxScaleSlots: number;
  maxScaleBuys: number;
  scaleGainMin: number;
  scaleGainMax: number;
  scaleMinEquityFrac: number;
  minOrderSol: number;
  buySlippageBps: number;
  stopLossFrac: number;
  tp1Frac: number;
  tp1SellFrac: number;
  trailArmFrac: number;
  trailDropFrac: number;
  /** Wider trailing stop drop fraction applied only after TP1 locks in partial profit. */
  postTp1TrailDropFrac: number;
  maxHoldSlots: number;
  /** Extra hold slots granted to active winners (`gain >= winHoldMinGain`) to avoid clipping running waves. */
  winHoldBonusSlots: number;
  winHoldMinGain: number;
  staleAgeSlots: number;
  staleMaxPeakGain: number;
  rotateAgeSlots: number;
  cooldownSlots: number;
  maxEntriesPerMint: number;
}

export const CONFIG: StrategyConfig = {
  earlyAgeSlots: 15,
  maxEarlyLeftShare: 0.25,
  maxCreatorShare: 0.012,
  minGapSlots: 130,
  maxLookbackSlots: 280,
  minTop3Drop: 0.06,
  maxTop3Share: 0.42,
  orgMinHolders: 85,
  orgMaxEarlyLeftShare: 0.58,
  orgMaxTop3Share: 0.22,
  orgMinTop3Drop: 0.08,
  orgStakeMult: 0.50,
  minRealSol: 12,
  maxRealSol: 62,
  maxEntryAgeSlots: 1000,
  minHolders: 35,
  maxDrawdownFromPeak: 0.45,
  minNetFlowSol: -0.5,
  maxNetFlowSol: 11,
  minBuyFlowSol: 2.5,
  minRecentBuyers: 3,
  flowWindowSlots: 20,
  stakeEquityFrac: 0.74,
  maxExposureFrac: 0.96,
  ddThrottleFactor: 0.40,
  pullbackBoost: 1.20,
  spikePenalty: 0.70,
  rqRampStartSol: 32,
  rqRampFullSol: 52,
  rqRampMinMult: 0.25,
  maxScaleSlots: 60,
  maxScaleBuys: 45,
  scaleGainMin: -0.116,
  scaleGainMax: 0.65,
  scaleMinEquityFrac: 0.0022,
  minOrderSol: 0.15,
  buySlippageBps: 1800,
  stopLossFrac: 0.21,
  tp1Frac: 0.66,
  tp1SellFrac: 0.31,
  trailArmFrac: 0.20,
  trailDropFrac: 0.155,
  postTp1TrailDropFrac: 0.22,
  maxHoldSlots: 380,
  winHoldBonusSlots: 38,
  winHoldMinGain: 0.20,
  staleAgeSlots: 80,
  staleMaxPeakGain: 0.04,
  rotateAgeSlots: 135,
  cooldownSlots: 30,
  maxEntriesPerMint: 3,
};

const LAMPORTS = 1_000_000_000;
const CURVE_FEE_BPS = 125n;

interface Snap {
  slot: number;
  top3: number;
}

interface FlowTick {
  slot: number;
  buy: boolean;
  sol: number;
  user: Pubkey;
}

interface MintMicro {
  createdSlot: number;
  creator: Pubkey;
  holders: Map<Pubkey, number>;
  earlyWallets: Set<Pubkey>;
  earlyBoughtTokens: number;
  top3Share: number;
  creatorShare: number;
  earlyLeftShare: number;
  top3History: Snap[];
  trades: FlowTick[];
  top3Drop: number;
  peakPrice: number;
  curPrice: number;
  lastExitSlot: number;
  entries: number;
  complete: boolean;
}

interface ActivePos {
  openedSlot: number;
  peakValueSol: number;
  peakGain: number;
  committedSol: number;
  buysCount: number;
  tookTp1: boolean;
  exiting: boolean;
  lastAddSlot: number;
  stakeMult: number;
}

/** Compute raw curve sell quote lamports for `tokens` at `mark`, clamped to real quote reserves. */
function rawSellQuoteLamports(mark: Mark | undefined, tokens: bigint): bigint {
  if (mark === undefined || tokens <= 0n) return 0n;
  const vq = BigInt(mark.virtual_quote_reserves);
  const vt = BigInt(mark.virtual_token_reserves);
  const rq = BigInt(mark.real_quote_reserves);
  if (vt + tokens === 0n) return 0n;
  const q = (tokens * vq) / (vt + tokens);
  return q > rq ? rq : q;
}

/** Estimate post-curve-fee and post-tx-fee SOL proceeds for selling `tokens` at `mark`. */
function liquidationSol(mark: Mark | undefined, tokens: bigint, txFeeSol: number): number {
  const q = rawSellQuoteLamports(mark, tokens);
  if (q <= 0n) return 0;
  const netLamports = q - (q * CURVE_FEE_BPS + BPS - 1n) / BPS;
  return Number(netLamports) / LAMPORTS - txFeeSol;
}

/** Estimate fee-invariant pre-fee SOL mark value for `tokens` at `mark`. */
function spotValueSol(mark: Mark | undefined, tokens: bigint): number {
  const q = rawSellQuoteLamports(mark, tokens);
  return q > 0n ? Number(q) / LAMPORTS : 0;
}

/** Create an original supply-absorption & multi-wave compounding bot for agent-fun/replay/v2. */
export function createStrategy(cfg: StrategyConfig = CONFIG): Bot {
  const micros = new Map<Pubkey, MintMicro>();
  const active = new Map<Pubkey, ActivePos>();
  let peakEquitySol = 10;

  const updateMicroMetrics = (m: MintMicro, slot: number): void => {
    let total = 0;
    let earlyHeld = 0;
    let h1 = 0;
    let h2 = 0;
    let h3 = 0;
    for (const [wallet, amt] of m.holders) {
      total += amt;
      if (m.earlyWallets.has(wallet)) earlyHeld += amt;
      if (amt > h1) {
        h3 = h2;
        h2 = h1;
        h1 = amt;
      } else if (amt > h2) {
        h3 = h2;
        h2 = amt;
      } else if (amt > h3) {
        h3 = amt;
      }
    }
    m.top3Share = total > 0 ? (h1 + h2 + h3) / total : 0;
    m.creatorShare = total > 0 ? (m.holders.get(m.creator) ?? 0) / total : 0;
    m.earlyLeftShare = m.earlyBoughtTokens > 0 ? earlyHeld / m.earlyBoughtTokens : 1;
    if (m.holders.size >= 6) m.top3History.push({ slot, top3: m.top3Share });
    while (m.top3History.length > 1 && slot - m.top3History[0]!.slot > cfg.maxLookbackSlots) {
      m.top3History.shift();
    }
    let maxPastTop3 = 0;
    for (const s of m.top3History) {
      const dt = slot - s.slot;
      if (dt >= cfg.minGapSlots && dt <= cfg.maxLookbackSlots && s.top3 > maxPastTop3) {
        maxPastTop3 = s.top3;
      }
    }
    m.top3Drop = maxPastTop3 > 0 ? maxPastTop3 - m.top3Share : 0;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const touched = new Set<Pubkey>();

      for (const e of batch.events) {
        if (e.event === 'CreateEvent') {
          const p = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          micros.set(e.mint, {
            createdSlot: e.slot,
            creator: e.creator,
            holders: new Map(),
            earlyWallets: new Set(),
            earlyBoughtTokens: 0,
            top3Share: 0,
            creatorShare: 0,
            earlyLeftShare: 1,
            top3History: [],
            trades: [],
            top3Drop: 0,
            peakPrice: p,
            curPrice: p,
            lastExitSlot: -1_000_000,
            entries: 0,
            complete: false,
          });
        } else if (e.event === 'TradeEvent') {
          const m = micros.get(e.mint);
          if (m === undefined) continue;
          const p = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          m.curPrice = p;
          if (p > m.peakPrice) m.peakPrice = p;
          const tok = Number(e.token_amount);
          const prev = m.holders.get(e.user) ?? 0;
          const next = e.is_buy ? prev + tok : Math.max(0, prev - tok);
          if (next > 1) m.holders.set(e.user, next);
          else m.holders.delete(e.user);
          if (e.is_buy && e.slot - m.createdSlot <= cfg.earlyAgeSlots) {
            m.earlyWallets.add(e.user);
            m.earlyBoughtTokens += tok;
          }
          m.trades.push({ slot: e.slot, buy: e.is_buy, sol: Number(e.sol_amount) / LAMPORTS, user: e.user });
          while (m.trades.length > 0 && now - m.trades[0]!.slot > cfg.flowWindowSlots + 5) m.trades.shift();
          touched.add(e.mint);
        } else {
          const m = micros.get(e.mint);
          if (m !== undefined) m.complete = true;
        }
      }

      for (const mint of touched) updateMicroMetrics(micros.get(mint)!, now);

      const pendingByMint = new Set<Pubkey>();
      const pendingSells = new Set<Pubkey>();
      for (const po of state.pending.values()) {
        pendingByMint.add(po.order.mint);
        if (po.order.side === 'sell') pendingSells.add(po.order.mint);
      }
      for (const [mint] of active) {
        if (!state.positions.has(mint) && !pendingByMint.has(mint)) {
          active.delete(mint);
          const m = micros.get(mint);
          if (m !== undefined) m.lastExitSlot = now;
        }
      }
      for (const f of batch.fills) {
        if (f.side === 'sell') {
          const ap = active.get(f.mint);
          if (ap !== undefined) ap.exiting = false;
        }
      }

      const marks = new Map<Pubkey, Mark>();
      for (const mk of batch.marks) marks.set(mk.mint, mk);
      const txFeeSol = Number(state.txFeeLamports()) / LAMPORTS;

      let equitySol = Number(state.cash) / LAMPORTS;
      let exposureSol = 0;
      for (const [mint, pos] of state.positions) {
        const val = liquidationSol(marks.get(mint), pos.token_amount, txFeeSol);
        if (val > 0) equitySol += val;
        exposureSol += Number(pos.cost_lamports) / LAMPORTS;
      }
      if (equitySol > peakEquitySol) peakEquitySol = equitySol;
      const currentDd = peakEquitySol > 0 ? (peakEquitySol - equitySol) / peakEquitySol : 0;

      // Rank overhang-cleared and broadly dispersed organic runners with active absorption flow.
      const candidates: { mint: Pubkey; score: number; rqSol: number; isOrgOnly: boolean; dd: number; netFlow: number }[] = [];
      for (const mint of touched) {
        const m = micros.get(mint)!;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete || m.complete || now - m.createdSlot > cfg.maxEntryAgeSlots) continue;
        const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;
        if (rqSol < cfg.minRealSol || rqSol > cfg.maxRealSol) continue;
        if (m.creatorShare > cfg.maxCreatorShare) continue;
        const dd = m.peakPrice > 0 ? 1 - m.curPrice / m.peakPrice : 0;
        if (dd > cfg.maxDrawdownFromPeak) continue;

        let buyFlow = 0;
        let netFlow = 0;
        const buyers = new Set<Pubkey>();
        for (const t of m.trades) {
          if (now - t.slot <= cfg.flowWindowSlots) {
            netFlow += t.buy ? t.sol : -t.sol;
            if (t.buy) {
              buyFlow += t.sol;
              buyers.add(t.user);
            }
          }
        }
        if (buyFlow < cfg.minBuyFlowSol || netFlow < cfg.minNetFlowSol || netFlow > cfg.maxNetFlowSol || buyers.size < cfg.minRecentBuyers) continue;

        const baseOk =
          m.holders.size >= cfg.minHolders &&
          m.earlyLeftShare <= cfg.maxEarlyLeftShare &&
          m.top3Share <= cfg.maxTop3Share &&
          m.top3Drop >= cfg.minTop3Drop;
        const orgOk =
          m.holders.size >= cfg.orgMinHolders &&
          m.earlyLeftShare <= cfg.orgMaxEarlyLeftShare &&
          m.top3Share <= cfg.orgMaxTop3Share &&
          m.top3Drop >= cfg.orgMinTop3Drop;
        if (!baseOk && !orgOk) continue;

        const score = m.top3Drop * 2 + netFlow * 0.1 + buyers.size * 0.05 + rqSol * 0.01;
        candidates.push({ mint, score, rqSol, isOrgOnly: !baseOk, dd, netFlow });
      }
      candidates.sort((a, b) => b.score - a.score);

      const orders: OrderInput[] = [];
      const cap = state.hello.caps.max_orders_per_batch;
      let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
      let hasWaiting = candidates.some(
        (c) =>
          !state.positions.has(c.mint) &&
          !pendingByMint.has(c.mint) &&
          (micros.get(c.mint)?.entries ?? 99) < cfg.maxEntriesPerMint &&
          now - (micros.get(c.mint)?.lastExitSlot ?? -1e9) >= cfg.cooldownSlots,
      );

      // 1. Manage exits on open positions.
      for (const mint of [...state.positions.keys()].sort()) {
        if (orders.length >= cap) break;
        const pos = state.positions.get(mint)!;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        let ap = active.get(mint);
        if (ap === undefined) {
          ap = { openedSlot: now, peakValueSol: 0, peakGain: 0, committedSol: Number(pos.cost_lamports) / LAMPORTS, buysCount: 1, tookTp1: false, exiting: false, lastAddSlot: now, stakeMult: 1 };
          active.set(mint, ap);
        }
        if (ap.exiting || pendingSells.has(mint)) continue;

        const valueSol = liquidationSol(marks.get(mint), pos.token_amount, txFeeSol);
        const costSol = Number(pos.cost_lamports) / LAMPORTS;
        if (valueSol > ap.peakValueSol) ap.peakValueSol = valueSol;
        const gain = costSol > 0 ? valueSol / costSol - 1 : 0;
        if (gain > ap.peakGain) ap.peakGain = gain;

        if (!ap.tookTp1 && gain >= cfg.tp1Frac) {
          const part = (pos.token_amount * BigInt(Math.round(cfg.tp1SellFrac * 10_000))) / BPS;
          if (part > 0n && part < pos.token_amount) {
            orders.push({ side: 'sell', mint, token_amount: part, max_slippage_bps: 10_000 });
            ap.tookTp1 = true;
            ap.exiting = true;
            ap.peakValueSol = valueSol * (1 - cfg.tp1SellFrac);
            continue;
          }
        }

        const activeTrailDrop = ap.tookTp1 ? cfg.postTp1TrailDropFrac : cfg.trailDropFrac;
        const activeMaxHold = gain >= cfg.winHoldMinGain ? cfg.maxHoldSlots + cfg.winHoldBonusSlots : cfg.maxHoldSlots;
        const trailHit = ap.peakValueSol >= costSol * (1 + cfg.trailArmFrac) && valueSol <= ap.peakValueSol * (1 - activeTrailDrop);
        const stopHit = gain <= -cfg.stopLossFrac;
        const timeHit = now - ap.openedSlot >= activeMaxHold;
        const staleHit = now - ap.openedSlot >= cfg.staleAgeSlots && ap.peakGain < cfg.staleMaxPeakGain && gain <= 0;
        const rotateHit = slotsLeft <= 0 && hasWaiting && now - ap.openedSlot >= cfg.rotateAgeSlots && gain < 0.05;
        if (stopHit || trailHit || timeHit || staleHit || rotateHit) {
          orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 });
          ap.exiting = true;
          if (rotateHit) hasWaiting = false;
        }
      }

      // 2. Pipeline scale-in buys up to 1%-of-real-reserve per batch with reserve-upside & drawdown throttles.
      let freeCashSol = Number(state.freeCashLamports()) / LAMPORTS;
      const throttle = currentDd > 0.07 ? Math.max(0.40, 1 - cfg.ddThrottleFactor * currentDd) : 1;
      const baseTargetStakeSol = Math.max(0.2, equitySol * cfg.stakeEquityFrac * throttle);
      const maxExposureSol = equitySol * cfg.maxExposureFrac * throttle;
      const minScaleOrder = Math.max(cfg.minOrderSol, equitySol * cfg.scaleMinEquityFrac);

      for (const [mint, ap] of active) {
        if (orders.length >= cap) break;
        if (pendingSells.has(mint) || ap.exiting || ap.tookTp1 || now <= ap.lastAddSlot) continue;
        if (now - ap.openedSlot > cfg.maxScaleSlots || ap.buysCount >= cfg.maxScaleBuys) continue;
        const targetStakeSol = baseTargetStakeSol * ap.stakeMult;
        if (ap.committedSol >= targetStakeSol - cfg.minOrderSol) continue;
        const m = micros.get(mint);
        const curve = state.curves.get(mint);
        const pos = state.positions.get(mint);
        if (m === undefined || curve === undefined || curve.complete || m.complete) continue;
        if (m.creatorShare > cfg.maxCreatorShare || m.top3Share > cfg.maxTop3Share + 0.05) continue;
        if (pos !== undefined) {
          const val = spotValueSol(marks.get(mint), pos.token_amount);
          const cost = Number(pos.cost_lamports) / LAMPORTS;
          const gain = cost > 0 ? val / cost - 1 : 0;
          if (gain < cfg.scaleGainMin || gain > cfg.scaleGainMax) continue;
        }
        const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;
        if (rqSol < cfg.minRealSol || rqSol > cfg.maxRealSol + 15) continue;
        const capSol = Number((state.maxBuyLamports(mint) * 95n) / 100n) / LAMPORTS;
        const orderSol = Math.min(targetStakeSol - ap.committedSol, capSol, maxExposureSol - exposureSol, freeCashSol - txFeeSol * 2);
        if (orderSol < minScaleOrder) continue;

        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(orderSol * LAMPORTS)), max_slippage_bps: cfg.buySlippageBps });
        freeCashSol -= orderSol + txFeeSol;
        exposureSol += orderSol;
        pendingByMint.add(mint);
        ap.committedSol += orderSol;
        ap.buysCount++;
        ap.lastAddSlot = now;
      }

      // 3. Open new positions on top-ranked candidates.
      for (const cand of candidates) {
        if (orders.length >= cap) break;
        const { mint, rqSol, isOrgOnly, dd, netFlow } = cand;
        if (pendingByMint.has(mint) || active.has(mint) || state.positions.has(mint)) continue;
        const m = micros.get(mint)!;
        if (slotsLeft <= 0 || m.entries >= cfg.maxEntriesPerMint || now - m.lastExitSlot < cfg.cooldownSlots) continue;
        let stakeMult = isOrgOnly ? cfg.orgStakeMult : 1.0;
        if (dd >= 0.12 || netFlow < 1.5) stakeMult *= cfg.pullbackBoost;
        if (dd < 0.06 && netFlow > 4.0) stakeMult *= cfg.spikePenalty;
        if (rqSol > cfg.rqRampStartSol) {
          const t = Math.min(1, (rqSol - cfg.rqRampStartSol) / (cfg.rqRampFullSol - cfg.rqRampStartSol));
          stakeMult *= 1 - t * (1 - cfg.rqRampMinMult);
        }
        const targetStakeSol = baseTargetStakeSol * stakeMult;
        const capSol = Number((state.maxBuyLamports(mint) * 95n) / 100n) / LAMPORTS;
        const orderSol = Math.min(targetStakeSol, capSol, maxExposureSol - exposureSol, freeCashSol - txFeeSol * 2);
        if (orderSol < cfg.minOrderSol) continue;

        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(orderSol * LAMPORTS)), max_slippage_bps: cfg.buySlippageBps });
        freeCashSol -= orderSol + txFeeSol;
        exposureSol += orderSol;
        pendingByMint.add(mint);
        active.set(mint, { openedSlot: now, peakValueSol: 0, peakGain: 0, committedSol: orderSol, buysCount: 1, tookTp1: false, exiting: false, lastAddSlot: now, stakeMult });
        m.entries++;
        slotsLeft--;
      }

      return orders;
    },
  };
}
