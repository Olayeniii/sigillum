<p align="center">
  <img src="public/logo-mark.png" alt="Sigillum seal mark" width="96">
</p>

<h1 align="center">Sigillum</h1>

<p align="center">
  <strong>Launch it locked. Prove it after.</strong><br>
  Launch claim receipts for Meteora DBC: launch with the claims written into
  the config, or paste any launch and check its claims against the config.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Meteora-DBC-B79B68" alt="Meteora DBC">
  <img src="https://img.shields.io/badge/Solana-mainnet-171D27" alt="Solana mainnet">
  <img src="https://img.shields.io/badge/verdicts-TRUE%20%2F%20FALSE%20%2F%20UNKNOWN-668A73" alt="TRUE, FALSE, UNKNOWN verdicts">
  <img src="https://img.shields.io/badge/tests-31%2F31-171D27" alt="Tests 31 of 31">
</p>

<p align="center">
  <a href="https://sigillum.iyforge.xyz"><strong>Live app</strong></a> ·
  <a href="https://sigillum.iyforge.xyz/?s=launch"><strong>Launch with a receipt</strong></a> ·
  <a href="#proof-a-real-pool-read-live">Proof</a> ·
  <a href="#how-to-run">How to run</a> ·
  <a href="#honest-limits">Honest limits</a>
</p>

---

## The problem

Every token launch says the same things: liquidity locked, anti-sniper fees,
fair creator fees, mint revoked. On Meteora DBC those promises live or die in
one on-chain PoolConfig, and almost nobody reads it before buying.

So "liquidity is 100% locked" can sit on a launch page while the config locks
11% and leaves 89% claimable after graduation. The claim sounds safe. The
config tells a different story. Honest creators have the mirror problem: their
claims are true, but they have nothing to show for it except adjectives.

Sigillum closes both sides of that gap. Creators launch with the claims
written into the config itself. Anyone can then read that config back and get
a receipt: each claim, what the config actually says, and a verdict of TRUE,
FALSE, or UNKNOWN. Unknown stays unknown, never guessed. A verified claim is
not a safe token.

## What Sigillum does

### 1. Verify a launch

Paste a Meteora DBC pool, config, or token address and state the claims being
made. Sigillum reads the actual PoolConfig from Solana mainnet through the
official `@meteora-ag/dynamic-bonding-curve-sdk`, resolves the token name and
symbol from mint metadata, and receipts six fixed claims. The Shortfall bar
shows the locked-liquidity gap at a glance: solid is config, outline is
claim, and the empty space is the shortfall. No wallet connection is needed,
and a failed RPC read issues no verdict at all.

![Live mainnet receipt for AGENT8: 89 points short, three FALSE verdicts](readme-assets/receipt-live.png)

*Live read, not a sample: AGENT8 claiming 100% locked reads 11% locked and
89% claimable. See [Proof](#proof-a-real-pool-read-live).*

### 2. Launch with a receipt

The Launch screen is launchpad tech for creators. Connect any Solana wallet
(Jupiter, Phantom, Solflare, Backpack, Glow, or any Wallet Standard wallet),
set the token name, symbol, and supply, and set the claims the config must
keep: permanent lock %, creator fee share cap, anti-sniper fee decay, and
graduation threshold. Sigillum builds the Meteora DBC config and pool
creation transaction and simulates it first, so the exact SOL cost is on
screen before anything is signed. The creator signs in their own wallet;
Sigillum never holds keys and never launches a token itself. Once the launch
confirms, the new pool is read back through the same verifier and receipted,
so the proof exists from the first block.

![Sigillum launch flow: claims set in the config, wallet picker, simulate before signing](readme-assets/launch-live.png)

Mainnet launch is irreversible and spends real SOL on rent and fees. The UI
says so, in those words, before signing.

### 3. The Sigillum Seal

A receipt should travel further than this app. The Seal is its shareable
form, live in the app: a public seal link and badge a creator can put
beside their launch anywhere in the Meteora ecosystem. The link carries
the pool and the claims being made; opening it re-reads the pool live and
re-issues every verdict, so anyone can re-verify instead of trusting a
screenshot. The badge states the token, the locked share, and the verdict
counts at the slot it was read, and downloads as an SVG. Copy-ready embed
and markdown snippets link straight back to the live seal.

The Seal screen also anchors the optional on-chain attestation: a memo
transaction carrying the receipt's SHA-256 hash (`sigillum:v1:<pool>:<hash>`)
on Solana mainnet, paid by the creator. Connect the payer wallet (Jupiter,
Phantom, Solflare, Backpack, Glow, or any Wallet Standard wallet), simulate
first with the fee on screen, then **Sign & anchor seal**: the wallet signs,
Sigillum broadcasts and confirms, and the seal page shows the anchored state
with the transaction link. Simulation sends nothing, signs nothing, and
spends nothing; signing spends the network fee (about 0.000005 SOL). The
anchored seal link carries the transaction, and opening it verifies the memo
against the pool before calling it anchored.

Try the seal on the real pool from [Proof](#proof-a-real-pool-read-live):
[Sigillum Seal for AGENT8](https://sigillum.iyforge.xyz/?s=seal&a=A95th9YTiZrGYRsZ4eBXLvMLpr7pfqPVWwY1LFQ8f27U&locked=100&fee=50&grad=12).

## What Sigillum checks

| Claim | Config field | Verdict rule |
| --- | --- | --- |
| Locked liquidity % | Partner and creator permanent-locked % plus initialized liquidity vesting % | Claimable % is shown, never hidden |
| Creator trading-fee share % | `creator_trading_fee_percentage` | The creator share of bonding-curve trading fees, not the fee itself |
| Anti-sniper fee decay | `pool_fees.base_fee` scheduler mode and factors | Zero factors means a constant fee. The deprecated rate-limiter mode is never relabelled as decay |
| Mint authority revoked | `token_update_authority` | Immutable is TRUE, mint-retained is FALSE, update-only is UNKNOWN |
| Migration threshold | `migration_quote_threshold` | Converted only for known quote mints (SOL, USDC), otherwise UNKNOWN |
| "Team won't sell" | Not in config | Always UNKNOWN. Intent is not a config field |

Every verdict names the config field behind it, so a result can be checked
instead of trusted.

## Proof: a real pool, read live

Read from Solana mainnet with the official Meteora DBC SDK. This is the
receipt in the screenshot above.

- Token: AGENT8 ($AGENT8), name and symbol resolved from mint metadata
- Pool: `A95th9YTiZrGYRsZ4eBXLvMLpr7pfqPVWwY1LFQ8f27U`
- Config: `7wr6arSoaxQEppcSakvouxpKF9bfcYLCRRn4HNMxj2cZ`
- Permanent locked: 0%
- Creator vesting: 11%, one-day cliff
- Claimable: **89%**
- Creator trading-fee share: 100%
- Base fee: constant 0.25%, no decay
- Token authority: immutable
- Migration threshold: 12 SOL, migrated

Against a claim of "liquidity is 100% locked", the receipt says **FALSE**, 89
points short. The creator-fee and anti-sniper claims are FALSE too; mint
revoked and graduation are TRUE; "team won't sell" stays UNKNOWN. Try it from
the Verify screen with "Try a real mainnet DBC pool".

Launch and Seal proof, on mainnet: Sigillum Demo ($SIGDEMO), a demo token
launched through Sigillum's own launch flow on 30 Dec 2026 with the default
preset (90% permanent lock, 50% creator fee share, 20% anti-sniper fee
decaying to 0.25% over 10 minutes, 85 SOL graduation), then read back
through the verifier: **5 TRUE, 0 FALSE, 1 UNKNOWN** ("team won't sell"
stays unknown). It is a labelled demo, not a product token, and is not
promoted.

- Pool: `8Rfr7ogFcPi5FwU55BAFQJmGcmNhBnG3tuVgX8FE8yPP`
- Receipt: 90% locked at migration (90% permanent, 10% claimable), creator
  trading-fee share 50%, exponential fee decay from a 20% cliff fee, token
  authority immutable, graduation at 85 SOL to DAMM v2, all TRUE
- Anchored Seal: [open the live seal](https://sigillum.iyforge.xyz/?s=seal&a=8Rfr7ogFcPi5FwU55BAFQJmGcmNhBnG3tuVgX8FE8yPP&locked=90&fee=50&grad=85&tx=2AqYuxK5izHP1KMMyPsqwxYUbJF3zc1ez42NMvG56ost9jokvyQE33hHYcQKoaFKShG1Ez3yy3gEauLUMSQcYfJo),
  which re-reads the pool and verifies the anchor memo
- Anchor transaction: `2AqYuxK5izHP1KMMyPsqwxYUbJF3zc1ez42NMvG56ost9jokvyQE33hHYcQKoaFKShG1Ez3yy3gEauLUMSQcYfJo`
  (memo `sigillum:v1:<pool>:<receipt hash>`, slot 487918290, fee 0.000005 SOL)

![SIGDEMO live receipt: five TRUE verdicts, one UNKNOWN](readme-assets/sigdemo-receipt-live.png)

![SIGDEMO Seal anchored on-chain](readme-assets/sigdemo-seal-live.png)

## Who it serves

- **Buyers** checking a launch before they buy, in seconds, with no wallet.
- **Honest creators** who want their claims to carry proof, and a launch
  flow that writes those claims into the config in the first place.
- **Launchpads and the wider Meteora ecosystem**, where a receipt beside a
  launch beats a promise on a landing page.

## Architecture

```mermaid
flowchart LR
    subgraph Browser["Sigillum (static React app, no backend)"]
        Verify["Verify screen"]
        Launch["Launch screen"]
        Seal["Seal link + badge"]
        Claims["Claim verdicts<br/>TRUE / FALSE / UNKNOWN"]
        Receipt["Receipt + Shortfall bar"]
    end
    RPC["Public Solana RPC<br/>(read-only, with fallback)"]
    SDK["Official Meteora DBC SDK"]
    Wallet["Creator wallet<br/>Wallet Standard"]
    Chain["Solana mainnet<br/>DBC config + pool"]

    Verify --> SDK --> RPC --> Chain
    RPC --> Claims --> Receipt
    Launch -->|"build + simulate"| SDK
    Launch -->|"sign"| Wallet --> Chain
    Chain -->|"read back after launch"| Verify
    Receipt --> Seal
    Seal -->|"re-read live"| Verify
    Seal -->|"simulate, sign, anchor memo"| Wallet
```

- **Static frontend, no backend.** React, TypeScript, Vite, Tailwind CSS,
  Motion, Lucide. No server holds keys, sessions, or user data.
- **Reads** go from the browser to public Solana RPC endpoints through the
  official `@meteora-ag/dynamic-bonding-curve-sdk`, with a fallback endpoint
  if the first fails. Token name and symbol come from Metaplex or Token-2022
  metadata; missing metadata falls back to the mint address, never a guess.
- **Verdicts** are computed locally from the decoded PoolConfig by a small,
  unit-tested claim engine. Sample data is labelled SAMPLE everywhere and is
  never presented as a live read.
- **Seal** encodes the pool and claims in a shareable link that re-reads
  live on open, renders a downloadable SVG badge and embed snippets, and
  builds, simulates, and anchors the memo attestation: the creator's wallet
  signs via the same Wallet Standard modal as Launch, signed bytes are
  broadcast, confirmation is polled, and the anchored seal link carries the
  transaction for memo verification. The receipt hash is SHA-256 over a
  deterministic payload, so the same read always anchors the same hash.
- **Launch** builds the DBC config and pool creation transaction in the
  browser, simulates it against mainnet to price it, and hands it to the
  creator's wallet to sign via Wallet Standard discovery, with
  injected-provider fallback. Signed bytes are broadcast, confirmation is
  polled, and the pool is read back through the verifier.

## How to run

Prerequisites: Node 18 or newer, npm. No secrets and no environment variables
are required.

```bash
npm install
npm run dev        # http://localhost:5199
npm test           # claim, metadata, launch, and seal unit tests
npm run build      # typecheck + production build to dist/
npm run preview    # serve the production build
```

Open the Verify screen and use "Try a real mainnet DBC pool", or paste any
DBC pool, config, or token address. The Launch screen is at `/?s=launch`;
connecting a wallet and simulating costs nothing, signing launches for real.
After a live read, "Get the Sigillum Seal" opens the seal link, badge, and
attestation simulation for that pool.

## Honest limits

- A verified claim is not a safe token. Sigillum receipts config claims; it
  does not judge the team, the market, or the price.
- Locked % is permanent locked plus initialized liquidity vesting at
  migration, with the vesting schedule named in the receipt. Day-one locked
  can differ from the at-migration figure.
- Migration threshold conversion covers known quote mints (SOL, USDC). Other
  quote mints return UNKNOWN for that claim.
- Token authority update-only modes are UNKNOWN for "mint revoked", because
  the config alone does not prove mint authority state.
- The deprecated rate-limiter fee mode is never relabelled as fee decay.
- Public RPC endpoints rate-limit. A failed read retries on the fallback and
  then fails honestly with no verdict, rather than guessing.
- Launch depends on the creator's wallet supporting Wallet Standard signing
  or an injected provider. On a phone, the page must be opened inside the
  wallet app's browser for the wallet to be detected.
- The seal link re-reads the pool when opened, so its verdicts are as of
  that read, not frozen at the slot on the badge. The badge is a snapshot;
  the link behind it is the proof.
- On-chain attestation anchors only when the creator signs the memo
  transaction in their own wallet; Sigillum never signs or spends for them.
  An anchored seal proves that receipt hash was anchored at that slot; the
  seal link still re-reads the pool live, so later verdicts can differ.

## Builder

Built by **Ifeolayeni**, Founder and Builder at DESK, building since 2022.
Find her on X at [@lordhegambit](https://x.com/lordhegambit).

Meteora logo shown in the app is from the official Meteora brand kit.
Sigillum is an independent tool and is not endorsed by Meteora.
