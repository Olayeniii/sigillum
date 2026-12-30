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

export const COMPUTE_BUDGET_PROGRAM = 'ComputeBudget111111111111111111111111111111'
/** Micro-lamports per compute unit. Deliberately tiny: the point is a
 * well-formed, analyzable transaction for wallet previews (Jupiter's
 * analyzer errors on bare DBC/memo transactions), not priority bidding. */
export const PRIORITY_MICRO_LAMPORTS = 1000

/** SetComputeUnitLimit (2 + u32 LE) and SetComputeUnitPrice (3 + u64 LE)
 * instruction data for the ComputeBudget program. */
export function computeBudgetData(limitUnits: number, microLamports = PRIORITY_MICRO_LAMPORTS): [Uint8Array, Uint8Array] {
  const limit = new Uint8Array(5); limit[0] = 2
  new DataView(limit.buffer).setUint32(1, limitUnits, true)
  const price = new Uint8Array(9); price[0] = 3
  new DataView(price.buffer).setBigUint64(1, BigInt(microLamports), true)
  return [limit, price]
}

export function computeBudgetInstructions(addressFn: (a: string) => any, limitUnits: number) {
  return computeBudgetData(limitUnits).map(data => ({
    programAddress: addressFn(COMPUTE_BUDGET_PROGRAM), accounts: [], data,
  }))
}

/** Priority fee in lamports for a compute limit at the preset price. */
export const priorityFeeLamports = (limitUnits: number) =>
  Math.ceil(limitUnits * PRIORITY_MICRO_LAMPORTS / 1_000_000)

/** A wallet-side signing failure, in plain words. Jupiter's preview
 * analyzer ("Unexpected error analyzing transaction") chokes on DBC and
 * memo transactions even when mainnet simulation passes; that error is
 * the wallet's preview, not the transaction, and nothing was signed. */
export function humanWalletSignError(e: any, walletName: string, stage = 'Signing'): string {
  const raw = String(e?.message || e || '')
  if (/reject|declin|cancel|denied|user.*(refus|abort)/i.test(raw))
    return `${stage} was declined in ${walletName}. Nothing was signed, sent, or spent.`
  if (/analy[sz]|unexpected error|simulation/i.test(raw))
    return `${walletName} could not analyze this transaction in its preview, so it did not sign. That is the wallet's analyzer failing on this transaction type, not the Sigillum simulation, which passed on mainnet. Nothing was signed, sent, or spent. Retry signing, and if ${walletName} still blocks it, open this page in another Solana wallet and sign there.`
  return `${stage} did not complete in ${walletName}: ${raw.slice(0, 200) || 'the wallet did not answer'}. Nothing was sent or spent. Retry signing.`
}

/** Any Solana wallet that can connect and sign a v0 transaction: Wallet
 * Standard wallets (Jupiter, Backpack, Phantom, Solflare, Glow, ...) plus
 * legacy injected providers as fallback. */
export interface LaunchWallet {
  name: string
  icon?: string
  /** Connect and return the account address. */
  connect(): Promise<string>
  /** Sign serialized (wire) transaction bytes; returns signed bytes. */
  signTransactionBytes(wireBytes: Uint8Array): Promise<Uint8Array>
}
export type InjectedWallet = LaunchWallet

const SOLANA_MAINNET = 'solana:mainnet'

export function isUsableStandardWallet(wallet: any): boolean {
  const sign = wallet?.features?.['solana:signTransaction']
  if (!wallet?.name || !wallet?.features?.['standard:connect']?.connect || !sign?.signTransaction) return false
  const versions = sign.supportedTransactionVersions
  if (Array.isArray(versions) && versions.length && !versions.includes(0)) return false
  const chains = wallet.chains || []
  return !chains.length || chains.some((c: string) => String(c).startsWith('solana:'))
}

export function wrapStandardWallet(wallet: any): LaunchWallet {
  let account: any = null
  const pick = (accounts: any[]) => accounts?.find(a =>
    (!a.chains?.length || a.chains.includes(SOLANA_MAINNET)) &&
    (!a.features?.length || a.features.includes('solana:signTransaction'))) || accounts?.[0]
  return {
    name: String(wallet.name),
    icon: typeof wallet.icon === 'string' ? wallet.icon : undefined,
    async connect() {
      const { accounts } = await wallet.features['standard:connect'].connect()
      account = pick(accounts || wallet.accounts || [])
      if (!account?.address) throw new Error(`${wallet.name} connected without an account.`)
      return String(account.address)
    },
    async signTransactionBytes(wireBytes) {
      account = account || pick(wallet.accounts || [])
      if (!account) throw new Error(`Connect ${wallet.name} before signing.`)
      const [result] = await wallet.features['solana:signTransaction'].signTransaction({
        account, transaction: wireBytes, chain: SOLANA_MAINNET,
      })
      if (!result?.signedTransaction) throw new Error(`${wallet.name} returned no signed transaction.`)
      return new Uint8Array(result.signedTransaction)
    },
  }
}

function wrapInjectedWallet(name: string, provider: any): LaunchWallet {
  return {
    name,
    async connect() {
      const res = await provider.connect()
      const address = res?.publicKey?.toString() || provider.publicKey?.toString()
      if (!address) throw new Error(`${name} connected without an account.`)
      return String(address)
    },
    async signTransactionBytes(wireBytes) {
      const { VersionedTransaction } = await import('@solana/web3.js')
      const signed = await provider.signTransaction(VersionedTransaction.deserialize(wireBytes))
      return new Uint8Array(signed.serialize())
    },
  }
}

/** Wallet Standard registry: wallets announce via register-wallet events and
 * answer app-ready. Installed once; late-registering wallets still appear. */
const standardWallets = new Set<any>()
let standardListening = false
function discoverStandardWallets() {
  if (typeof window === 'undefined') return
  const api = { register: (...wallets: any[]) => wallets.forEach(w => standardWallets.add(w)) }
  if (!standardListening) {
    standardListening = true
    window.addEventListener('wallet-standard:register-wallet', (e: any) => { try { e.detail?.(api) } catch { /* wallet error */ } })
  }
  try { window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api })) } catch { /* no wallets */ }
}

const WALLET_ORDER = ['jupiter', 'phantom', 'solflare', 'backpack', 'glow']
const walletRank = (name: string) => {
  const i = WALLET_ORDER.findIndex(k => name.toLowerCase().includes(k))
  return i === -1 ? WALLET_ORDER.length : i
}

export function detectWallets(): LaunchWallet[] {
  if (typeof window === 'undefined') return []
  discoverStandardWallets()
  const found: LaunchWallet[] = [...standardWallets].filter(isUsableStandardWallet).map(wrapStandardWallet)
  const seen = new Set(found.map(w => w.name.toLowerCase()))
  const w = window as any
  const injected: [string, any][] = [
    ['Jupiter', w.jupiter?.solana || w.jupiterWallet?.solana || (w.solana?.isJupiter || w.solana?.jupiterWallet ? w.solana : null)],
    ['Phantom', w.phantom?.solana?.jupiterWallet ? null : (w.phantom?.solana || (w.solana?.isPhantom ? w.solana : null))],
    ['Solflare', w.solflare?.isSolflare ? w.solflare : (w.solana?.isSolflare ? w.solana : null)],
    ['Backpack', w.backpack?.isBackpack ? w.backpack : (w.solana?.isBackpack ? w.solana : null)],
    ['Glow', w.glow?.isGlow ? w.glow : (w.glowSolana?.isGlow ? w.glowSolana : (w.solana?.isGlow ? w.solana : null))],
  ]
  for (const [name, provider] of injected) {
    if (provider?.connect && provider?.signTransaction && !seen.has(name.toLowerCase())) {
      found.push(wrapInjectedWallet(name, provider)); seen.add(name.toLowerCase())
    }
  }
  if (!found.length && w.solana?.connect && w.solana?.signTransaction) found.push(wrapInjectedWallet('Solana wallet', w.solana))
  return found.sort((a, b) => walletRank(a.name) - walletRank(b.name) || a.name.localeCompare(b.name))
}

/** Wallets can inject/register after page load (mobile in-app browsers), so
 * give discovery a short window before declaring none found. */
export async function waitForWallets(timeoutMs = 1500): Promise<LaunchWallet[]> {
  const start = Date.now()
  let wallets = detectWallets()
  while (!wallets.length && Date.now() - start < timeoutMs) {
    await new Promise(r => setTimeout(r, 150))
    wallets = detectWallets()
  }
  return wallets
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
  walletAddress: string
  input: LaunchInput
  /** Ephemeral config/mint signers, kept only in memory so the sign step can
   * rebuild the same pool with a fresh blockhash and restore their partial
   * signatures if a wallet drops them. Never persisted or sent anywhere. */
  configSigner: any
  baseMintSigner: any
  messageBytes: Uint8Array
  partialSignatures: (Uint8Array | null)[]
}

/** Turn a raw Solana RPC error into a sentence a creator can act on. */
export function humanLaunchError(e: any, stage = 'Launch'): string {
  const raw = String(e?.message || e || '')
  const logs: string[] = e?.context?.logs || e?.logs || []
  const detail = [raw, ...logs].join(' ')
  if (/BlockhashNotFound|blockhash.*(expired|not found)/i.test(detail))
    return `${stage} did not go through: the transaction blockhash expired before broadcast. Nothing was sent and no SOL was spent. Simulate again, then sign promptly.`
  if (/signature verification|SignatureVerificationFailed|invalid signature/i.test(detail))
    return `${stage} did not go through: a required signature was missing or invalid, so the network rejected it in preflight. Nothing was sent and no SOL was spent. Simulate again and retry signing.`
  if (/insufficient.*(lamports|funds)|InsufficientFundsForRent/i.test(detail))
    return `${stage} did not go through: the wallet does not hold enough SOL for rent and fees. Nothing was sent. Top up, simulate again, then sign.`
  if (/-32002|simulation failed/i.test(detail)) {
    const log = logs.filter(l => /error|failed/i.test(l)).slice(-1)[0]
    return `${stage} failed preflight simulation, so nothing was sent and no SOL was spent.${log ? ` Network said: ${log}` : ''} Simulate again to rebuild with a fresh blockhash, then sign promptly.`
  }
  return `${stage} did not complete: ${raw.slice(0, 240) || 'the RPC did not answer'}. Check the pool address before retrying; do not launch twice.`
}

/** Some wallets return a signed transaction with the config/mint partial
 * signatures dropped or the message altered. Restore them: same message
 * reuses the fresh partials, altered message is re-signed by the ephemeral
 * config/mint keypairs. The wallet signature is kept as returned. */
export async function repairSignedLaunch(raw: Uint8Array, fresh: PreparedLaunch): Promise<Uint8Array> {
  const { VersionedTransaction } = await import('@solana/web3.js')
  let tx: any
  try { tx = VersionedTransaction.deserialize(raw) } catch { throw new Error('The wallet returned a transaction Sigillum could not read. Nothing was sent and no SOL was spent. Simulate again and retry signing.') }
  const keys = tx.message.staticAccountKeys.map((k: any) => k.toBase58())
  const walletIdx = keys.indexOf(fresh.walletAddress)
  if (walletIdx === -1 || tx.signatures[walletIdx]?.every((b: number) => b === 0))
    throw new Error('The wallet did not sign the launch transaction. Nothing was sent and no SOL was spent.')
  const messageBytes = tx.message.serialize()
  const sameMessage = messageBytes.length === fresh.messageBytes.length && messageBytes.every((b: number, i: number) => b === fresh.messageBytes[i])
  for (const [signer, partial] of [[fresh.configSigner, fresh.partialSignatures[1]], [fresh.baseMintSigner, fresh.partialSignatures[2]]] as const) {
    const idx = keys.indexOf(String(signer.address))
    if (idx === -1) throw new Error('The wallet changed the launch transaction accounts. Nothing was sent and no SOL was spent. Simulate again and retry signing.')
    if (sameMessage && partial) tx.signatures[idx] = partial
    else {
      const [dict] = await signer.signMessages([{ content: messageBytes }])
      const sig = dict[String(signer.address)]
      if (!sig) throw new Error('Sigillum could not restore a required partial signature. Nothing was sent and no SOL was spent.')
      tx.signatures[idx] = sig
    }
  }
  return new Uint8Array(tx.serialize())
}

/** Build + simulate the create-config-and-pool transaction. Nothing is
 * signed by the wallet and nothing is sent here. */
async function buildLaunch(walletAddress: string, input: LaunchInput, config: any, baseMint: any): Promise<PreparedLaunch> {
  const errs = validateLaunchInput(input)
  if (errs.length) throw new Error(errs[0])
  const [kit, sdk] = await Promise.all([import('@solana/kit'), import('@meteora-ag/dynamic-bonding-curve-sdk')])
  const { createSolanaRpc, address, createNoopSigner, pipe, createTransactionMessage,
    setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash,
    appendTransactionMessageInstructions, partiallySignTransactionMessageWithSigners } = kit as any
  const rpc: any = createSolanaRpc(RPC)
  const client: any = new sdk.DynamicBondingCurveClient(rpc)
  const wallet = createNoopSigner(address(walletAddress))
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
    (m: any) => appendTransactionMessageInstructions([...computeBudgetInstructions(address, 300_000), ...instructions], m),
  )
  // Config + mint keypairs sign here; the wallet signature stays empty until
  // the creator signs in their own wallet.
  const partial = await partiallySignTransactionMessageWithSigners(message)
  // Explicit signer order: fee payer (wallet), config, mint. Never rely on
  // dictionary iteration order for signature slots.
  const partialSignatures = [walletAddress, String(config.address), String(baseMint.address)]
    .map(a => partial.signatures[a] ? new Uint8Array(partial.signatures[a]) : null)
  const wireBytes = encodeWireTransaction(partialSignatures, partial.messageBytes)
  if (wireBytes.length > 1232) throw new Error('Transaction too large to send. Shorten the name, symbol, or URI.')
  const sim = await rpc.simulateTransaction(toBase64(wireBytes), {
    encoding: 'base64', sigVerify: false, replaceRecentBlockhash: false,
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
    walletAddress, input, configSigner: config, baseMintSigner: baseMint,
    messageBytes: new Uint8Array(partial.messageBytes), partialSignatures,
  }
}

/** Build + simulate a launch with fresh ephemeral config/mint keypairs. */
export async function prepareLaunch(walletAddress: string, input: LaunchInput): Promise<PreparedLaunch> {
  const kit: any = await import('@solana/kit')
  const [config, baseMint] = await Promise.all([kit.generateKeyPairSigner(), kit.generateKeyPairSigner()])
  return buildLaunch(walletAddress, input, config, baseMint)
}

/** Creator signs in their wallet; Sigillum broadcasts and confirms. The
 * transaction is rebuilt at sign time with the same config/mint keypairs
 * (same pool) and a fresh blockhash, re-simulated, then the signed bytes
 * are simulated with signature verification before broadcast. A stale
 * blockhash from the on-screen simulation can no longer kill the launch. */
export async function signAndSendLaunch(wallet: LaunchWallet, prepared: PreparedLaunch): Promise<string> {
  const fresh = await buildLaunch(prepared.walletAddress, prepared.input, prepared.configSigner, prepared.baseMintSigner)
  if (fresh.pool !== prepared.pool || fresh.config !== prepared.config || fresh.baseMint !== prepared.baseMint)
    throw new Error('The rebuilt launch does not match the simulated pool. Nothing was sent and no SOL was spent. Simulate again.')
  const kit = await import('@solana/kit')
  const rpc: any = (kit as any).createSolanaRpc(RPC)
  let signed: Uint8Array
  try { signed = await wallet.signTransactionBytes(fresh.wireBytes) }
  catch (e: any) { throw new Error(humanWalletSignError(e, wallet.name, 'Launch signing')) }
  const raw = await repairSignedLaunch(signed, fresh)
  try {
    const sim = await rpc.simulateTransaction(toBase64(raw), {
      encoding: 'base64', sigVerify: true, replaceRecentBlockhash: false,
    }).send()
    if (sim.value.err) throw Object.assign(new Error(`simulation failed: ${JSON.stringify(sim.value.err)}`), { context: { logs: sim.value.logs || [] } })
  } catch (e: any) { throw new Error(humanLaunchError(e, 'Launch')) }
  let signature: string
  try {
    signature = String(await rpc.sendTransaction(toBase64(raw), { encoding: 'base64', preflightCommitment: 'confirmed' }).send())
  } catch (e: any) { throw new Error(humanLaunchError(e, 'Launch broadcast')) }
  for (let attempt = 0; attempt < 40; attempt++) {
    const status = await rpc.getSignatureStatuses([signature]).send()
    const s = status.value?.[0]
    if (s?.err) throw new Error(`Launch transaction failed on-chain: ${JSON.stringify(s.err)}`)
    if (s?.confirmationStatus === 'confirmed' || s?.confirmationStatus === 'finalized') return String(signature)
    await new Promise(r => setTimeout(r, 1500))
  }
  throw new Error(`Transaction sent (${signature}) but confirmation timed out. Check the pool address before retrying; do not launch twice.`)
}
