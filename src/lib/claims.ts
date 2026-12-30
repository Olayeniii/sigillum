export type Verdict = 'TRUE' | 'FALSE' | 'UNKNOWN'
export interface ClaimInput { lockedPct: number; creatorFeePct: number; migrationQuote: number }
export interface ConfigFacts {
  source: 'live' | 'sample'
  pool?: string; config?: string; baseMint?: string; quoteMint?: string; creator?: string
  tokenName?: string; tokenSymbol?: string
  permanentLockedPct: number; vestingLockedPct: number; claimablePct: number
  vestingNote: string
  creatorTradingFeePct: number
  cliffFeePct: number; baseFeeMode: number; feeDecayConfigured: boolean; dynamicFeeInitialized: boolean
  tokenUpdateAuthority: number
  migrationQuoteThresholdRaw: string; quoteDecimals: number | null; quoteSymbol: string
  migrationOption: number; isMigrated: boolean | null; quoteReserveRaw?: string
  readAt: string; slot?: number
}
export interface ClaimResult {
  id: string; claim: string; config: string; verdict: Verdict; why: string
  bar?: { solidPct: number; claimedPct: number; solidLabel: string; shortLabel: string }
}
export const effectiveLocked = (f: ConfigFacts) => f.permanentLockedPct + f.vestingLockedPct

export function evaluateClaims(f: ConfigFacts, input: ClaimInput): ClaimResult[] {
  const locked = effectiveLocked(f)
  const threshold = f.quoteDecimals == null ? null : Number(BigInt(f.migrationQuoteThresholdRaw)) / 10 ** f.quoteDecimals
  const authority: ClaimResult = f.tokenUpdateAuthority === 1
    ? { id: 'authority', claim: 'Mint authority revoked', config: 'Token authority: immutable', verdict: 'TRUE', why: 'Config token_update_authority = 1 (immutable). No mint or update authority is retained.' }
    : f.tokenUpdateAuthority === 3 || f.tokenUpdateAuthority === 4
      ? { id: 'authority', claim: 'Mint authority revoked', config: `Token authority mode ${f.tokenUpdateAuthority}: mint authority retained`, verdict: 'FALSE', why: 'Config retains mint authority (creator or partner). The claim does not match.' }
      : { id: 'authority', claim: 'Mint authority revoked', config: `Token authority mode ${f.tokenUpdateAuthority}: update authority only`, verdict: 'UNKNOWN', why: 'Config names an update authority but does not by itself prove mint authority state. Unknown stays unknown.' }
  const decay: ClaimResult = f.baseFeeMode === 2
    ? { id: 'decay', claim: 'Anti-sniper fee decay', config: 'Base fee mode: rate limiter (deprecated)', verdict: 'UNKNOWN', why: 'Rate-limiter mode is deprecated for new configs and is not fee decay. Sigillum does not relabel it.' }
    : f.feeDecayConfigured
      ? { id: 'decay', claim: 'Anti-sniper fee decay', config: `${f.baseFeeMode === 1 ? 'Exponential' : 'Linear'} scheduler from ${f.cliffFeePct}% cliff fee`, verdict: 'TRUE', why: 'Fee scheduler factors are configured, so the base fee decays from the cliff.' }
      : { id: 'decay', claim: 'Anti-sniper fee decay', config: `Constant ${f.cliffFeePct}% base fee, scheduler factors zero`, verdict: 'FALSE', why: 'No scheduler decay is configured. A constant fee is not anti-sniper decay.' }
  return [
    {
      id: 'locked', claim: `Liquidity is ${input.lockedPct}% locked`,
      config: `${locked}% locked at migration (${f.permanentLockedPct}% permanent + ${f.vestingLockedPct}% vesting) · ${f.claimablePct}% claimable`,
      verdict: locked >= input.lockedPct ? 'TRUE' : 'FALSE',
      why: locked >= input.lockedPct ? 'Locked share reaches the claimed share.' : `Config locks ${locked}%, not ${input.lockedPct}%. ${f.vestingNote}`,
      bar: { solidPct: Math.min(locked, 100), claimedPct: Math.min(input.lockedPct, 100), solidLabel: `${locked}% LOCKED`, shortLabel: `${Math.max(0, input.lockedPct - locked)} points short` },
    },
    {
      id: 'creator-fee', claim: `Creator trading fee is at most ${input.creatorFeePct}%`,
      config: `Creator share of trading fees: ${f.creatorTradingFeePct}%`,
      verdict: f.creatorTradingFeePct <= input.creatorFeePct ? 'TRUE' : 'FALSE',
      why: 'creator_trading_fee_percentage is the creator share of bonding-curve trading fees, not the fee itself.',
    },
    decay, authority,
    threshold == null
      ? { id: 'migration', claim: `Graduates at ${input.migrationQuote} quote`, config: `Migration threshold raw ${f.migrationQuoteThresholdRaw}, quote decimals unknown`, verdict: 'UNKNOWN', why: 'Quote mint decimals are not in the known set, so Sigillum will not convert or guess.' }
      : {
          id: 'migration', claim: `Graduates at ${input.migrationQuote} ${f.quoteSymbol}`,
          config: `Migration quote threshold: ${threshold} ${f.quoteSymbol} to DAMM v${f.migrationOption === 1 ? '2' : '1'}`,
          verdict: Math.abs(threshold - input.migrationQuote) < 0.000001 ? 'TRUE' : 'FALSE',
          why: 'migration_quote_threshold is read directly from PoolConfig.',
        },
    { id: 'team', claim: "Team won't sell", config: 'Not in config', verdict: 'UNKNOWN', why: 'Intent is not a config field. Unknown stays unknown, never guessed.' },
  ]
}

export const SAMPLE_FACTS: ConfigFacts = {
  source: 'sample', quoteMint: 'So11111111111111111111111111111111111111112',
  permanentLockedPct: 0, vestingLockedPct: 10, claimablePct: 90, vestingNote: 'Sample vesting note.',
  creatorTradingFeePct: 50, cliffFeePct: 1, baseFeeMode: 0, feeDecayConfigured: true, dynamicFeeInitialized: false,
  tokenUpdateAuthority: 1, migrationQuoteThresholdRaw: '85000000000', quoteDecimals: 9, quoteSymbol: 'SOL',
  migrationOption: 1, isMigrated: false, readAt: 'Sample, not a live read',
}
export const REAL_EXAMPLE_POOL = 'A95th9YTiZrGYRsZ4eBXLvMLpr7pfqPVWwY1LFQ8f27U'
