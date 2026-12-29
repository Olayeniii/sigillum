<p align="center">
  <img src="readme-assets/hero.png" alt="Sigillum. Claims are easy to make. Verify them." width="100%">
</p>

<p align="center">
  <img src="readme-assets/badges.svg" alt="Meteora DBC, Solana mainnet read-only, tests 5 of 5, true false unknown">
</p>

<h1 align="center">Sigillum</h1>

<p align="center">
  <strong>Launch claim receipts for Meteora DBC.</strong><br>
  Paste a launch. Read the config. See what is true before you buy.
</p>

<p align="center">
  <a href="https://sigillum.iyforge.xyz"><strong>Live app</strong></a> ·
  <a href="#how-to-run">How to run</a> ·
  <a href="#proof-a-real-pool">Proof</a> ·
  <a href="#honest-limits">Honest limits</a>
</p>

---

## The problem

Every launch says the same things: liquidity locked, anti-sniper fees, fair creator fees, mint revoked.

On Meteora DBC, only 10% of migrated liquidity has to stay locked, and that lock can last just one day. After graduation, the other 90% can be claimable. So "liquidity locked" can be technically present and still mean 90% withdrawable.

Buyers cannot tell from the claim. Honest creators cannot prove their claim either. The answer is sitting in the on-chain PoolConfig, but nobody reads a config for fun.

Sigillum reads it for you and issues a receipt.

## The story in three screens

### 1. The claim

Paste a pool, config, or token address and state the claims being made. The Shortfall bar shows the gap at a glance: solid is config, outline is claim, and the empty space is the shortfall. The bar that does not reach is the product.

![Paste a launch and state its claims](readme-assets/story-1-claim.png)

### 2. The config

Fixed claims only. Every verdict names the config field behind it, so a result can be checked instead of trusted. Anything that is not in the config is not guessed.

![How a verdict is earned, field by field](readme-assets/story-2-config.png)

### 3. The receipt

One shareable receipt: each claim, what the config actually says, and a verdict of TRUE, FALSE, or UNKNOWN. Copy it, download the JSON, or print it. Sample data is labelled SAMPLE everywhere and is never presented as a live read.

![The launch claim receipt](readme-assets/story-3-receipt.png)

## What Sigillum checks

| Claim | Config field | Verdict rule |
| --- | --- | --- |
| Locked liquidity % | Partner and creator permanent-locked % plus initialized liquidity vesting % | Claimable % is shown, never hidden |
| Creator trading-fee share % | `creator_trading_fee_percentage` | Creator share of bonding-curve trading fees, not the fee itself |
| Anti-sniper fee decay | `pool_fees.base_fee` scheduler mode and factors | Zero factors means a constant fee. The deprecated rate-limiter mode is never relabelled as decay |
| Mint authority revoked | `token_update_authority` | Immutable is TRUE, mint-retained is FALSE, update-only is UNKNOWN |
| Migration threshold | `migration_quote_threshold` | Converted only for known quote mints (SOL, USDC), otherwise UNKNOWN |
| "Team won't sell" | Not in config | Always UNKNOWN. Intent is not a config field |

Unknown stays unknown, never guessed. A failed RPC read issues no verdict at all.

## Proof: a real pool

Read from Solana mainnet with the official Meteora DBC SDK, slot 487371116.

- Pool: `A95th9YTiZrGYRsZ4eBXLvMLpr7pfqPVWwY1LFQ8f27U`
- Config: `7wr6arSoaxQEppcSakvouxpKF9bfcYLCRRn4HNMxj2cZ`
- Permanent locked: 0%
- Creator vesting: 11%, one-day cliff
- Claimable: **89%**
- Creator trading-fee share: 100%
- Base fee: constant 0.25%, no decay
- Token authority: immutable
- Migration threshold: 12 SOL, migrated

Against a claim of "liquidity is 100% locked", the receipt says **FALSE**, 89 points short. That is the whole point of Sigillum in one read: the claim sounded safe, the config told a different story.

Try it yourself from the Verify screen with "Try a real mainnet DBC pool", or open the live app and paste any DBC pool, config, or token address.

## Who it serves

- **Buyers** checking a launch before they buy, in seconds, with no wallet connection.
- **Honest creators** who want their claims to carry proof instead of adjectives.
- **Launchpads** that want a receipt beside a launch instead of a promise.

## How it works

![Sigillum architecture](readme-assets/architecture.svg)

Sigillum is a static React app. Reads go from the browser to a public Solana RPC endpoint through the official `@meteora-ag/dynamic-bonding-curve-sdk`. There is no backend, no wallet connection, no signing, and no keys. Claim verdicts are computed locally from the decoded PoolConfig, and the receipt states what was checked and what was not.

Stack: React, TypeScript, Vite, Tailwind CSS, Motion, Lucide.

## How to run

Prerequisites: Node 18 or newer, npm. No secrets and no environment variables are required. Reads use the public Solana mainnet RPC endpoint.

```bash
npm install
npm run dev
```

Then open the local address Vite prints. To verify the build:

```bash
npm test
npm run build
npm run preview
```

`npm run build` typechecks and produces a static `dist/` that can be served by any static host.

## Honest limits

- **Verified claim is not a safe token.** A TRUE receipt means that claim matches the config at read time. It says nothing about price, team intent, or whether you should buy.
- Locked % is permanent locked plus initialized liquidity vesting at migration, with the vesting schedule named in the receipt. What is locked on day one can differ after vesting unlocks.
- Migration threshold conversion covers known quote mints only (SOL, USDC). Other quote mints return UNKNOWN for that claim.
- Update-only token authority modes are UNKNOWN for "mint authority revoked", not rounded up to TRUE.
- Fixed claims only. Free-text marketing claims are not interpreted, because a wrong interpretation would be worse than an honest UNKNOWN.
- The receipt reflects the configuration at read time. Configs and pools can change after migration, so re-read before acting on an old receipt.

## Roadmap

- Embeddable verified-against-config badge for launch pages
- Graduation simulation to DAMM v2, showing what unlocks and when
- More fixed claim types as DBC fields prove reliable enough to verdict

## Builder

Built by **Ifeolayeni**, Founder and Builder at DESK.

- Live: https://sigillum.iyforge.xyz
- X: https://x.com/lordhegambit

---

<p align="center">
  <em>Verify Claims. Build Trust.</em><br>
  Unknown stays unknown.
</p>
