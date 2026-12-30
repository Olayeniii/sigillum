import type { ClaimInput } from './claims'

/** Mainnet creator launch: the creator's own wallet signs a Meteora DBC
 * config + pool creation. Sigillum never holds keys and never launches a
 * token itself. Preset claims are written into the config, then the pool is
 * read back and receipted with the same verifier. */

export interface LaunchInput {
  name: string
  symbol: string
  uri: string
  supply: number
  permanentLockPct: number
  creatorFeePct: number
  startFeePct: number
  endFeePct: number
  decayMinutes: number
  graduationSol: number
}

export const LAUNCH_DEFAULTS: LaunchInput = {
  name: '', symbol: '', uri: 'https://sigillum.iyforge.xyz/logo-mark.png',
  supply: 1_000_000_000, permanentLockPct: 90, creatorFeePct: 50,
  startFeePct: 20, endFeePct: 0.25, decayMinutes: 10, graduationSol: 85,
}

export function validateLaunchInput(i: LaunchInput): string[] {
  const errs: string[] = []
  if (!i.name.trim() || i.name.trim().length > 32) errs.push('Token name is required (32 characters max).')
  if (!/^[A-Za-z0-9]{1,10}$/.test(i.symbol.trim())) errs.push('Symbol must be 1-10 letters or numbers.')
  if (i.uri && !/^https?:\/\/.+/.test(i.uri.trim())) errs.push('Metadata URI must be an http(s) URL.')
  if (!(i.supply >= 1_000_000 && i.supply <= 100_000_000_000)) errs.push('Supply must be between 1 million and 100 billion.')
  if (!(i.permanentLockPct >= 10 && i.permanentLockPct <= 100)) errs.push('Permanent lock must be 10-100% (DBC requires at least 10% locked).')
  if (!(i.creatorFeePct >= 0 && i.creatorFeePct <= 100)) errs.push('Creator fee share must be 0-100%.')
  if (!(i.startFeePct > 0 && i.startFeePct <= 99)) errs.push('Starting anti-sniper fee must be above 0% and at most 99%.')
  if (!(i.endFeePct > 0 && i.endFeePct < i.startFeePct)) errs.push('Ending fee must be above 0% and below the starting fee, so the fee actually decays.')
  if (!(i.decayMinutes >= 1 && i.decayMinutes <= 1440)) errs.push('Decay window must be 1 minute to 24 hours.')
  if (!(i.graduationSol > 0 && i.graduationSol <= 10_000)) errs.push('Graduation threshold must be above 0 SOL.')
  return errs
}

/** The claims the preset writes into config; the receipt checks exactly these. */
export function launchClaims(i: LaunchInput): ClaimInput {
  return { lockedPct: i.permanentLockPct, creatorFeePct: i.creatorFeePct, migrationQuote: i.graduationSol }
}

/** Liquidity split: creator is partner and creator; locked share is permanent. */
export function liquiditySplit(i: LaunchInput) {
  return {
    partnerLiquidityPercentage: 0,
    partnerPermanentLockedLiquidityPercentage: 0,
    creatorLiquidityPercentage: 100 - i.permanentLockPct,
    creatorPermanentLockedLiquidityPercentage: i.permanentLockPct,
  }
}

/** Wire-format transaction bytes with empty (zero) signatures left for the
 * wallet to fill. Signature count is a compact-u16; counts here are < 128. */
export function encodeWireTransaction(signatures: (Uint8Array | null)[], messageBytes: Uint8Array): Uint8Array {
  if (signatures.length >= 128) throw new Error('Too many signers.')
  const out = new Uint8Array(1 + signatures.length * 64 + messageBytes.length)
  out[0] = signatures.length
  signatures.forEach((s, idx) => { if (s) out.set(s.slice(0, 64), 1 + idx * 64) })
  out.set(messageBytes, 1 + signatures.length * 64)
  return out
}

export const toBase64 = (bytes: Uint8Array) => {
  let bin = ''
  bytes.forEach(b => { bin += String.fromCharCode(b) })
  return btoa(bin)
}

export interface InjectedWallet {
  name: string
  publicKey?: { toString(): string } | null
  connect(): Promise<{ publicKey: { toString(): string } }>
  signTransaction(tx: any): Promise<any>
}

export function detectWallets(): InjectedWallet[] {
  const w = window as any
  const found: InjectedWallet[] = []
  const phantom = w.phantom?.solana || (w.solana?.isPhantom ? w.solana : null)
  if (phantom) found.push(Object.assign(phantom, { name: 'Phantom' }))
  if (w.solflare?.isSolflare) found.push(Object.assign(w.solflare, { name: 'Solflare' }))
  else if (w.solana && !phantom) found.push(Object.assign(w.solana, { name: 'Solana wallet' }))
  return found
}

const RPC = 'https://solana-rpc.publicnode.com'
const WSOL = 'So11111111111111111111111111111111111111112'

export interface PreparedLaunch {
  pool: string
  config: string
  baseMint: string
  wireBytes: Uint8Array
  unitsConsumed: number | null
  /** Lamports the payer loses in simulation: rent + network fee. */
  estimatedCostLamports: number | null
  payerBalanceLamports: number
}

/** Build + simulate the create-config-and-pool transaction. Nothing is
 * signed by the wallet and nothing is sent here. */
export async function prepareLaunch(walletAddress: string, input: LaunchInput): Promise<PreparedLaunch> {
  const errs = validateLaunchInput(input)
  if (errs.length) throw new Error(errs[0])
  const [kit, sdk] = await Promise.all([import('@solana/kit'), import('@meteora-ag/dynamic-bonding-curve-sdk')])
  const { createSolanaRpc, address, createNoopSigner, generateKeyPairSigner, pipe, createTransactionMessage,
    setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash,
    appendTransactionMessageInstructions, partiallySignTransactionMessageWithSigners } = kit as any
  const rpc: any = createSolanaRpc(RPC)
  const client: any = new sdk.DynamicBondingCurveClient(rpc)
  const wallet = createNoopSigner(address(walletAddress))
  const [config, baseMint] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner()])
  const decaySeconds = Math.round(input.decayMinutes * 60)
  const curveConfig = sdk.buildCurve({
    token: { tokenType: 0, tokenBaseDecimal: 6, tokenQuoteDecimal: 9, tokenAuthorityOption: 1, totalTokenSupply: input.supply, leftover: 0 },
    fee: {
      baseFeeParams: {
        baseFeeMode: sdk.BaseFeeMode.FeeSchedulerExponential,
        feeSchedulerParam: {
          startingFeeBps: Math.round(input.startFeePct * 100),
          endingFeeBps: Math.max(1, Math.round(input.endFeePct * 100)),
          numberOfPeriod: Math.min(decaySeconds, 600),
          totalDuration: decaySeconds,
        },
      },
      dynamicFeeEnabled: false, collectFeeMode: 0,
      creatorTradingFeePercentage: input.creatorFeePct, poolCreationFee: 0, enableFirstSwapWithMinFee: false,
    },
    migration: { migrationOption: 1, migrationFeeOption: 0, migrationFee: { feePercentage: 0, creatorFeePercentage: 0 } },
    liquidityDistribution: liquiditySplit(input),
    lockedVesting: { totalLockedVestingAmount: 0, numberOfVestingPeriod: 0, cliffUnlockAmount: 0, totalVestingDuration: 0, cliffDurationFromMigrationTime: 0 },
    activationType: 1, percentageSupplyOnMigration: 20, migrationQuoteThreshold: input.graduationSol,
  })
  const { instructions } = await client.partner.createConfigAndPool({
    ...curveConfig,
    payer: wallet, config, feeClaimer: wallet.address, leftoverReceiver: wallet.address,
    quoteMint: address(WSOL),
    preCreatePoolParam: {
      baseMint, name: input.name.trim(), symbol: input.symbol.trim().toUpperCase(),
      uri: input.uri.trim() || LAUNCH_DEFAULTS.uri, poolCreator: wallet,
    },
  })
  const [{ value: blockhash }, balance] = await Promise.all([
    rpc.getLatestBlockhash().send(),
    rpc.getBalance(address(walletAddress)).send().then((b: any) => Number(b.value)).catch(() => 0),
  ])
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m: any) => setTransactionMessageFeePayerSigner(wallet, m),
    (m: any) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m: any) => appendTransactionMessageInstructions(instructions, m),
  )
  // Config + mint keypairs sign here; the wallet signature stays empty until
  // the creator signs in their own wallet.
  const partial = await partiallySignTransactionMessageWithSigners(message)
  const wireBytes = encodeWireTransaction(Object.values(partial.signatures), partial.messageBytes)
  if (wireBytes.length > 1232) throw new Error('Transaction too large to send. Shorten the name, symbol, or URI.')
  const sim = await rpc.simulateTransaction(toBase64(wireBytes), {
    encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true,
    accounts: { encoding: 'base64', addresses: [address(walletAddress)] },
  }).send()
  if (sim.value.err) {
    const log = (sim.value.logs || []).filter((l: string) => /error|failed/i.test(l)).slice(-1)[0]
    throw new Error(`Simulation failed, nothing was sent.${log ? ` ${log}` : ''} Check the wallet holds enough SOL for rent and fees.`)
  }
  const after = sim.value.accounts?.[0]?.lamports
  const pool = await sdk.deriveDbcPoolAddress(address(WSOL), baseMint.address, config.address)
  return {
    pool: String(pool), config: String(config.address), baseMint: String(baseMint.address),
    wireBytes, unitsConsumed: sim.value.unitsConsumed != null ? Number(sim.value.unitsConsumed) : null,
    estimatedCostLamports: after != null && balance > 0 ? balance - Number(after) : null,
    payerBalanceLamports: balance,
  }
}

/** Creator signs in their wallet; Sigillum broadcasts and confirms. */
export async function signAndSendLaunch(wallet: InjectedWallet, prepared: PreparedLaunch): Promise<string> {
  const [{ VersionedTransaction }, kit] = await Promise.all([import('@solana/web3.js'), import('@solana/kit')])
  const rpc: any = (kit as any).createSolanaRpc(RPC)
  const tx = VersionedTransaction.deserialize(prepared.wireBytes)
  const signed = await wallet.signTransaction(tx)
  const raw = signed.serialize()
  const signature = await rpc.sendTransaction(toBase64(raw), { encoding: 'base64', preflightCommitment: 'confirmed' }).send()
  for (let attempt = 0; attempt < 40; attempt++) {
    const status = await rpc.getSignatureStatuses([signature]).send()
    const s = status.value?.[0]
    if (s?.err) throw new Error(`Launch transaction failed on-chain: ${JSON.stringify(s.err)}`)
    if (s?.confirmationStatus === 'confirmed' || s?.confirmationStatus === 'finalized') return String(signature)
    await new Promise(r => setTimeout(r, 1500))
  }
  throw new Error(`Transaction sent (${signature}) but confirmation timed out. Check the pool address before retrying; do not launch twice.`)
}
