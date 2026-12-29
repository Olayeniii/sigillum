import type { ConfigFacts } from './claims'

// PublicNode first: fast + CORS-open for getAccountInfo. api.mainnet-beta rate-limits
// browser IPs (429) and was swallowed as "not found". It stays as fallback, and is
// the only one of the two that allows getProgramAccounts (base-mint lookup).
const RPCS = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com']
const KNOWN_QUOTES: Record<string, { decimals: number; symbol: string }> = {
  So11111111111111111111111111111111111111112: { decimals: 9, symbol: 'SOL' },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { decimals: 6, symbol: 'USDC' },
}
const num = (v: any) => Number(v ?? 0)

/** Read-only Meteora DBC read via official SDK + public RPC. Accepts pool, config, or base mint.
 * Throws on any failed read; caller must show error, never a verdict. */
export async function readLaunch(addressInput: string): Promise<ConfigFacts> {
  const addr = addressInput.trim()
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) throw new Error('That does not look like a Solana address.')
  const [{ createSolanaRpc, address }, { DynamicBondingCurveClient }] = await Promise.all([
    import('@solana/kit'), import('@meteora-ag/dynamic-bonding-curve-sdk'),
  ])
  const clients = RPCS.map((u) => { const rpc: any = createSolanaRpc(u); return { rpc, client: new DynamicBondingCurveClient(rpc) as any } })
  const target = address(addr as any)
  let rpcErrors = 0
  // Try each RPC; a thrown RPC error is not "not found", keep counting it.
  const attempt = async (fn: (c: any) => Promise<any>) => {
    for (const { client } of clients) {
      try { const r = await fn(client); if (r) return r } catch { rpcErrors++ }
    }
    return null
  }

  let pool: any = null, poolAddr: string | undefined, cfg: any = null, cfgAddr: string | undefined
  pool = await attempt((c) => c.state.getPool(target)); if (pool) poolAddr = addr
  if (!pool) { cfg = await attempt((c) => c.state.getPoolConfig(target)); if (cfg) cfgAddr = addr }
  if (!pool && !cfg) {
    const found = await attempt((c) => c.state.getPoolByBaseMint(target))
    if (found) { pool = found.account ?? found.pool ?? found; poolAddr = String(found.publicKey ?? found.address ?? '') || undefined }
  }
  if (!pool && !cfg) {
    if (rpcErrors >= clients.length * 2) throw new Error('Solana RPC did not answer, so nothing was verified. Wait a few seconds and try again.')
    throw new Error(addr.endsWith('pump')
      ? 'That is a pump.fun mint, not a Meteora DBC launch. Paste a Meteora DBC pool or config address. Nothing was verified.'
      : 'No Meteora DBC pool, config, or base mint found at that address. Nothing was verified.')
  }
  if (pool && !cfg) {
    cfgAddr = String(pool.poolState.config)
    cfg = await attempt((c) => c.state.getPoolConfig(address(cfgAddr as any)))
    if (!cfg) throw new Error('Found the DBC pool but its config did not load. Nothing was verified. Try again.')
  }
  const rpc = clients[0].rpc
  const ps = pool?.poolState
  const quoteMint = String(cfg.quoteMint)
  const known = KNOWN_QUOTES[quoteMint]
  const vesting = (v: any) => (v?.isInitialized ? num(v.vestingPercentage) : 0)
  const vestingNote = (v: any, who: string) => v?.isInitialized
    ? `${who} vesting ${num(v.vestingPercentage)}%, cliff ${num(v.cliffDurationFromMigrationTime)}s, ${num(v.numberOfPeriods)} period(s).`
    : ''
  const bf = cfg.poolFees.baseFee
  let slot: number | undefined
  try { slot = Number(await rpc.getSlot().send()) } catch { slot = undefined }
  return {
    source: 'live', pool: poolAddr, config: cfgAddr, baseMint: ps ? String(ps.baseMint) : undefined,
    quoteMint, creator: ps ? String(ps.creator) : undefined,
    permanentLockedPct: num(cfg.partnerPermanentLockedLiquidityPercentage) + num(cfg.creatorPermanentLockedLiquidityPercentage),
    vestingLockedPct: vesting(cfg.partnerLiquidityVestingInfo) + vesting(cfg.creatorLiquidityVestingInfo),
    claimablePct: num(cfg.partnerLiquidityPercentage) + num(cfg.creatorLiquidityPercentage),
    vestingNote: [vestingNote(cfg.partnerLiquidityVestingInfo, 'Partner'), vestingNote(cfg.creatorLiquidityVestingInfo, 'Creator')].filter(Boolean).join(' ') || 'No liquidity vesting configured.',
    creatorTradingFeePct: num(cfg.creatorTradingFeePercentage),
    cliffFeePct: num(bf.cliffFeeNumerator) / 10_000_000,
    baseFeeMode: num(bf.baseFeeMode),
    feeDecayConfigured: num(bf.firstFactor) > 0 || num(bf.secondFactor) > 0 || num(bf.thirdFactor) > 0,
    dynamicFeeInitialized: !!cfg.poolFees.dynamicFee?.initialized,
    tokenUpdateAuthority: num(cfg.tokenUpdateAuthority),
    migrationQuoteThresholdRaw: String(cfg.migrationQuoteThreshold),
    quoteDecimals: known?.decimals ?? null, quoteSymbol: known?.symbol ?? 'quote',
    migrationOption: num(cfg.migrationOption),
    isMigrated: ps ? !!ps.isMigrated : null,
    quoteReserveRaw: ps ? String(ps.quoteReserve) : undefined,
    readAt: new Date().toISOString(), slot,
  }
}
