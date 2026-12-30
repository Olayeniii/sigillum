import type { ClaimInput, ClaimResult, ConfigFacts, Verdict } from './claims'

const effectiveLocked = (f: ConfigFacts) => f.permanentLockedPct + f.vestingLockedPct

/** The Sigillum Seal: a receipt that travels. A public seal link re-reads
 * the pool live and re-issues the verdicts, a badge carries the result
 * beside a launch anywhere, and an optional on-chain attestation anchors
 * the receipt hash in a memo transaction. Simulation here sends nothing. */

export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'

export function sealPath(pool: string, claims: ClaimInput): string {
  const q = new URLSearchParams({
    s: 'seal', a: pool,
    locked: String(claims.lockedPct), fee: String(claims.creatorFeePct), grad: String(claims.migrationQuote),
  })
  return `/?${q.toString()}`
}

export function sealUrl(origin: string, pool: string, claims: ClaimInput): string {
  return `${origin.replace(/\/$/, '')}${sealPath(pool, claims)}`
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

/** Simulate the memo attestation transaction for a payer. Nothing is
 * signed and nothing is sent; this only proves the transaction lands and
 * prices it, so the creator can decide with the cost on screen. */
export async function simulateSealAttestation(
  payerAddress: string, facts: ConfigFacts, claims: ClaimInput, results: ClaimResult[],
): Promise<SealSimulation> {
  const payer = payerAddress.trim()
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(payer)) throw new Error('That does not look like a Solana wallet address.')
  if (!facts.pool) throw new Error('Seal needs a live pool read first.')
  const hash = await sha256Hex(canonicalSealPayload(facts, claims, results))
  const memo = sealMemo(facts.pool, hash)
  const kit: any = await import('@solana/kit')
  const { createSolanaRpc, address, createNoopSigner, pipe, createTransactionMessage,
    setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash,
    appendTransactionMessageInstruction, compileTransaction } = kit
  const signer = createNoopSigner(address(payer))
  const instruction = {
    programAddress: address(MEMO_PROGRAM),
    accounts: [{ address: signer.address, role: 2 }], // readonly signer
    data: new TextEncoder().encode(memo),
  }
  let rpc: any = null, blockhash: any = null, balance = 0, lastError: any = null
  for (const url of RPCS) {
    try {
      const candidate: any = createSolanaRpc(url)
      const [bh, bal] = await Promise.all([
        candidate.getLatestBlockhash().send(),
        candidate.getBalance(address(payer)).send().then((b: any) => Number(b.value)).catch(() => 0),
      ])
      rpc = candidate; blockhash = bh.value; balance = bal; break
    } catch (e) { lastError = e }
  }
  if (!rpc) throw new Error(`Solana RPC did not answer, so nothing was simulated. ${lastError?.message || ''}`.trim())
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m: any) => setTransactionMessageFeePayerSigner(signer, m),
    (m: any) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m: any) => appendTransactionMessageInstruction(instruction, m),
  )
  const compiled = compileTransaction(message)
  const signatures = Object.keys(compiled.signatures)
  const wire = new Uint8Array(1 + signatures.length * 64 + compiled.messageBytes.length)
  wire[0] = signatures.length
  wire.set(compiled.messageBytes, 1 + signatures.length * 64)
  const sim = await rpc.simulateTransaction(toBase64(wire), {
    encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true,
  }).send()
  if (sim.value.err) {
    throw new Error(`Attestation simulation failed, nothing was sent: ${JSON.stringify(sim.value.err)}. Check the payer wallet holds enough SOL for the network fee.`)
  }
  return {
    memo, hash,
    unitsConsumed: sim.value.unitsConsumed != null ? Number(sim.value.unitsConsumed) : null,
    estimatedFeeLamports: 5000 * signatures.length,
    payerBalanceLamports: balance,
  }
}
