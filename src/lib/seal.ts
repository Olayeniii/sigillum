import type { ClaimInput, ClaimResult, ConfigFacts, Verdict } from './claims'
import { computeBudgetInstructions, priorityFeeLamports, humanWalletSignError, humanLaunchError, type LaunchWallet } from './launch.ts'

const effectiveLocked = (f: ConfigFacts) => f.permanentLockedPct + f.vestingLockedPct

/** The Sigillum Seal: a receipt that travels. A public seal link re-reads
 * the pool live and re-issues the verdicts, a badge carries the result
 * beside a launch anywhere, and an optional on-chain attestation anchors
 * the receipt hash in a memo transaction. Simulation sends nothing; the
 * creator's own wallet signs and anchors it when they choose. */

export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
/** Compute cap for the memo attestation; simulation uses well under this. */
export const SEAL_COMPUTE_LIMIT = 80_000

export function sealPath(pool: string, claims: ClaimInput, anchorTx?: string): string {
  const q = new URLSearchParams({
    s: 'seal', a: pool,
    locked: String(claims.lockedPct), fee: String(claims.creatorFeePct), grad: String(claims.migrationQuote),
  })
  if (anchorTx && isValidSignature(anchorTx)) q.set('tx', anchorTx)
  return `/?${q.toString()}`
}

export function sealUrl(origin: string, pool: string, claims: ClaimInput, anchorTx?: string): string {
  return `${origin.replace(/\/$/, '')}${sealPath(pool, claims, anchorTx)}`
}

export const isValidSignature = (sig: string) => /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(sig.trim())
export const anchorTxUrl = (sig: string) => `https://solscan.io/tx/${sig}`

/** Pull this pool's Sigillum memo out of transaction log messages. */
export function extractSealMemo(logs: string[] | null | undefined, pool: string): string | null {
  const prefix = `sigillum:v1:${pool}:`
  for (const log of logs || []) {
    const at = log.indexOf(prefix)
    if (at >= 0) {
      const memo = log.slice(at).match(/^sigillum:v1:[1-9A-HJ-NP-Za-km-z]{32,44}:[0-9a-f]{64}/)?.[0]
      if (memo) return memo
    }
  }
  return null
}

/** Claims carried by a seal link; anything missing or malformed falls back
 * to the defaults rather than guessing a claim the creator never made. */
export function parseSealClaims(params: URLSearchParams, defaults: ClaimInput): ClaimInput {
  const num = (key: string, fallback: number) => {
    const raw = params.get(key)
    if (raw == null || raw.trim() === '') return fallback
    const v = Number(raw)
    return Number.isFinite(v) && v >= 0 ? v : fallback
  }
  return {
    lockedPct: num('locked', defaults.lockedPct),
    creatorFeePct: num('fee', defaults.creatorFeePct),
    migrationQuote: num('grad', defaults.migrationQuote),
  }
}

export function verdictCounts(results: ClaimResult[]): Record<Verdict, number> {
  const counts: Record<Verdict, number> = { TRUE: 0, FALSE: 0, UNKNOWN: 0 }
  results.forEach(r => { counts[r.verdict]++ })
  return counts
}

export function sealHeadline(facts: ConfigFacts, results: ClaimResult[]): string {
  const c = verdictCounts(results)
  const token = facts.tokenSymbol ? `$${facts.tokenSymbol}` : facts.tokenName || 'DBC launch'
  return `${token} · ${effectiveLocked(facts)}% locked · ${c.TRUE} TRUE / ${c.FALSE} FALSE / ${c.UNKNOWN} UNKNOWN`
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Standalone badge a creator can drop beside a launch. It states the
 * locked share and verdict counts; the seal link behind it re-verifies. */
export function badgeSvg(facts: ConfigFacts, results: ClaimResult[]): string {
  const c = verdictCounts(results)
  const token = esc(facts.tokenSymbol ? `$${facts.tokenSymbol}` : facts.tokenName || 'DBC launch')
  const slot = facts.slot ? `slot ${facts.slot}` : 'live read'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="96" viewBox="0 0 400 96" role="img" aria-label="Sigillum Seal for ${token}">
  <rect width="400" height="96" rx="16" fill="#171D27"/>
  <rect x="1" y="1" width="398" height="94" rx="15" fill="none" stroke="#B79B68" stroke-opacity=".55"/>
  <circle cx="42" cy="48" r="24" fill="none" stroke="#B79B68" stroke-width="2"/>
  <text x="42" y="57" text-anchor="middle" font-family="Georgia, serif" font-size="26" fill="#B79B68">S</text>
  <text x="82" y="34" font-family="Helvetica, Arial, sans-serif" font-size="11" letter-spacing="2.5" fill="#B79B68">SIGILLUM SEAL</text>
  <text x="82" y="56" font-family="Helvetica, Arial, sans-serif" font-size="17" font-weight="600" fill="#F3F0E8">${token} · ${effectiveLocked(facts)}% locked</text>
  <text x="82" y="76" font-family="Helvetica, Arial, sans-serif" font-size="12" fill="#C9CBD2">${c.TRUE} TRUE · ${c.FALSE} FALSE · ${c.UNKNOWN} UNKNOWN · ${esc(slot)}</text>
</svg>`
}

/** Self-contained embed snippet: styled anchor, no external assets, links
 * straight to the live seal so a click re-verifies instead of trusting. */
export function sealEmbedHtml(url: string, facts: ConfigFacts, results: ClaimResult[]): string {
  return `<a href="${esc(url)}" style="display:inline-flex;align-items:center;gap:10px;background:#171D27;color:#F3F0E8;border:1px solid #B79B68;border-radius:999px;padding:8px 16px;font-family:Helvetica,Arial,sans-serif;font-size:13px;text-decoration:none"><span style="color:#B79B68;font-family:Georgia,serif;font-size:16px">S</span>Sigillum Seal · ${esc(sealHeadline(facts, results))}</a>`
}

export function sealEmbedMarkdown(url: string, facts: ConfigFacts, results: ClaimResult[]): string {
  return `[Sigillum Seal · ${sealHeadline(facts, results)}](${url})`
}

/** Deterministic receipt payload. Field order is fixed so the same read
 * always hashes to the same attestation. */
export function canonicalSealPayload(facts: ConfigFacts, claims: ClaimInput, results: ClaimResult[]): string {
  return JSON.stringify({
    v: 1, pool: facts.pool || null, config: facts.config || null, baseMint: facts.baseMint || null,
    slot: facts.slot ?? null, readAt: facts.readAt,
    claims: { lockedPct: claims.lockedPct, creatorFeePct: claims.creatorFeePct, migrationQuote: claims.migrationQuote },
    lockedPct: effectiveLocked(facts), claimablePct: facts.claimablePct,
    verdicts: results.map(r => [r.id, r.verdict]),
  })
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

export const sealMemo = (pool: string, hash: string) => `sigillum:v1:${pool}:${hash}`

const RPCS = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com']
const toBase64 = (bytes: Uint8Array) => {
  let bin = ''
  bytes.forEach(b => { bin += String.fromCharCode(b) })
  return btoa(bin)
}

export interface SealSimulation {
  memo: string
  hash: string
  unitsConsumed: number | null
  /** Base network fee for one signature; memo attestation has no rent. */
  estimatedFeeLamports: number
  payerBalanceLamports: number
}

export interface PreparedSeal extends SealSimulation {
  payer: string
  wireBytes: Uint8Array
  rpcUrl: string
}

async function rpcWithBlockhash(payer: string) {
  const kit: any = await import('@solana/kit')
  let lastError: any = null
  for (const url of RPCS) {
    try {
      const rpc: any = kit.createSolanaRpc(url)
      const [bh, balance] = await Promise.all([
        rpc.getLatestBlockhash().send(),
        rpc.getBalance(kit.address(payer)).send().then((b: any) => Number(b.value)).catch(() => 0),
      ])
      return { kit, rpc, rpcUrl: url, blockhash: bh.value, balance }
    } catch (e) { lastError = e }
  }
  throw new Error(`Solana RPC did not answer, so nothing was simulated or sent. ${lastError?.message || ''}`.trim())
}

/** Build + simulate the memo attestation. Nothing is signed and nothing is
 * sent; this proves the transaction lands and prices it before signing. */
export async function prepareSealAttestation(
  payerAddress: string, facts: ConfigFacts, claims: ClaimInput, results: ClaimResult[],
): Promise<PreparedSeal> {
  const payer = payerAddress.trim()
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(payer)) throw new Error('That does not look like a Solana wallet address.')
  if (!facts.pool) throw new Error('Seal needs a live pool read first.')
  const hash = await sha256Hex(canonicalSealPayload(facts, claims, results))
  const memo = sealMemo(facts.pool, hash)
  const { kit, rpc, rpcUrl, blockhash, balance } = await rpcWithBlockhash(payer)
  const { address, createNoopSigner, pipe, createTransactionMessage,
    setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash,
    appendTransactionMessageInstructions, compileTransaction } = kit
  const signer = createNoopSigner(address(payer))
  const instruction = {
    programAddress: address(MEMO_PROGRAM),
    accounts: [{ address: signer.address, role: 2 }], // readonly signer
    data: new TextEncoder().encode(memo),
  }
  // Legacy transaction with an explicit compute budget: the most widely
  // analyzable shape. A bare v0 memo transaction makes Jupiter's preview
  // analyzer report "Unexpected error analyzing transaction" even though
  // mainnet simulation passes.
  const message = pipe(
    createTransactionMessage({ version: 'legacy' }),
    (m: any) => setTransactionMessageFeePayerSigner(signer, m),
    (m: any) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m: any) => appendTransactionMessageInstructions(
      [...computeBudgetInstructions(address, SEAL_COMPUTE_LIMIT), instruction], m),
  )
  const compiled = compileTransaction(message)
  const signatures = Object.keys(compiled.signatures)
  const wireBytes = new Uint8Array(1 + signatures.length * 64 + compiled.messageBytes.length)
  wireBytes[0] = signatures.length
  wireBytes.set(compiled.messageBytes, 1 + signatures.length * 64)
  const sim = await rpc.simulateTransaction(toBase64(wireBytes), {
    encoding: 'base64', sigVerify: false, replaceRecentBlockhash: false,
  }).send()
  if (sim.value.err) {
    throw new Error(`Attestation simulation failed, nothing was sent: ${JSON.stringify(sim.value.err)}. Check the payer wallet holds enough SOL for the network fee.`)
  }
  return {
    memo, hash, payer, wireBytes, rpcUrl,
    unitsConsumed: sim.value.unitsConsumed != null ? Number(sim.value.unitsConsumed) : null,
    estimatedFeeLamports: 5000 * signatures.length + priorityFeeLamports(SEAL_COMPUTE_LIMIT),
    payerBalanceLamports: balance,
  }
}

export async function simulateSealAttestation(
  payerAddress: string, facts: ConfigFacts, claims: ClaimInput, results: ClaimResult[],
): Promise<SealSimulation> {
  const { memo, hash, unitsConsumed, estimatedFeeLamports, payerBalanceLamports } =
    await prepareSealAttestation(payerAddress, facts, claims, results)
  return { memo, hash, unitsConsumed, estimatedFeeLamports, payerBalanceLamports }
}

/** Creator signs in their own wallet; Sigillum broadcasts and confirms.
 * The transaction is rebuilt with a fresh blockhash and re-simulated first,
 * and must carry the exact memo that was simulated on screen. */
export async function signAndSendSealAttestation(
  wallet: LaunchWallet, prepared: PreparedSeal,
  facts: ConfigFacts, claims: ClaimInput, results: ClaimResult[],
): Promise<string> {
  const fresh = await prepareSealAttestation(prepared.payer, facts, claims, results)
  if (fresh.memo !== prepared.memo) throw new Error('The receipt changed since simulation. Simulate again before signing; nothing was sent.')
  const kit: any = await import('@solana/kit')
  let raw: Uint8Array
  try { raw = await wallet.signTransactionBytes(fresh.wireBytes) }
  catch (e: any) { throw new Error(humanWalletSignError(e, wallet.name, 'Seal signing')) }
  if (!new TextDecoder().decode(raw).includes(fresh.memo))
    throw new Error('The wallet changed the seal memo. Nothing was sent and no SOL was spent. Simulate again and retry signing.')
  try {
    const rpc: any = kit.createSolanaRpc(fresh.rpcUrl)
    const sim = await rpc.simulateTransaction(toBase64(raw), {
      encoding: 'base64', sigVerify: true, replaceRecentBlockhash: false,
    }).send()
    if (sim.value.err) throw Object.assign(new Error(`simulation failed: ${JSON.stringify(sim.value.err)}`), { context: { logs: sim.value.logs || [] } })
  } catch (e: any) { throw new Error(humanLaunchError(e, 'Seal anchor')) }
  let signature = ''
  let lastError: any = null
  for (const url of [fresh.rpcUrl, ...RPCS.filter(u => u !== fresh.rpcUrl)]) {
    try {
      const rpc: any = kit.createSolanaRpc(url)
      signature = String(await rpc.sendTransaction(toBase64(raw), { encoding: 'base64', preflightCommitment: 'confirmed' }).send())
      break
    } catch (e) { lastError = e }
  }
  if (!signature) throw new Error(`Signed, but broadcast failed: ${lastError?.message || 'RPC did not answer'}. Check the wallet before retrying.`)
  for (let attempt = 0; attempt < 40; attempt++) {
    for (const url of RPCS) {
      try {
        const rpc: any = kit.createSolanaRpc(url)
        const status = await rpc.getSignatureStatuses([signature]).send()
        const s = status.value?.[0]
        if (s?.err) throw new Error(`Seal transaction failed on-chain: ${JSON.stringify(s.err)}`)
        if (s?.confirmationStatus === 'confirmed' || s?.confirmationStatus === 'finalized') return signature
        break
      } catch (e: any) {
        if (/failed on-chain/.test(e?.message || '')) throw e
      }
    }
    await new Promise(r => setTimeout(r, 1500))
  }
  throw new Error(`Transaction sent (${signature}) but confirmation timed out. Check it on Solscan before anchoring again; do not anchor twice.`)
}

export interface SealAnchor { tx: string; anchored: boolean; slot: number | null; memo: string | null }

/** Verify an anchor transaction really carries this pool's Sigillum memo. */
export async function verifySealAnchor(tx: string, pool: string): Promise<SealAnchor> {
  const sig = tx.trim()
  if (!isValidSignature(sig)) return { tx: sig, anchored: false, slot: null, memo: null }
  const kit: any = await import('@solana/kit')
  for (const url of RPCS) {
    try {
      const rpc: any = kit.createSolanaRpc(url)
      const found = await rpc.getTransaction(sig, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }).send()
      if (!found) continue
      const memo = extractSealMemo(found.meta?.logMessages, pool)
      return { tx: sig, anchored: !!memo && !found.meta?.err, slot: found.slot != null ? Number(found.slot) : null, memo }
    } catch { /* try next RPC */ }
  }
  return { tx: sig, anchored: false, slot: null, memo: null }
}
