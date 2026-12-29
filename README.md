# Sigillum — Launch Claim Receipts for Meteora

Paste a Meteora DBC pool, config, or token address. Sigillum reads the actual
on-chain PoolConfig (official `@meteora-ag/dynamic-bonding-curve-sdk`, read-only,
public Solana RPC) and receipts fixed claims: TRUE, FALSE, or UNKNOWN.
Unknown stays unknown. A verified claim is not a safe token.

Fixed claims: locked liquidity %, creator trading-fee share %, anti-sniper
fee decay, mint authority revoked, migration quote threshold, plus
"team won't sell" which is always UNKNOWN (not in config).
Signature: The Shortfall bar — solid is config, outline is claim, the empty
space is the shortfall.

## How to run
Prerequisites: Node 18+, npm. No secrets or environment variables required.
Reads use the public Solana mainnet RPC endpoint.

```bash
npm install
npm run dev        # http://localhost:5199
npm test           # claim-verdict unit tests
npm run build      # typecheck + production build to dist/
npm run preview    # serve the production build
```

Try a real mainnet DBC pool from the Verify screen ("Try a real mainnet DBC
pool"), or open `/?demo=real`. Sample data is labelled SAMPLE everywhere and
is never presented as a live read. A failed RPC read issues no verdict.

## Deploy
Static site: deploy `dist/` to any static host (Vercel config included).
No backend, no wallet, no keys.

## Honest limits
- Quote-threshold conversion only for known quote mints (SOL, USDC);
  other quote mints return UNKNOWN for that claim.
- Locked % = permanent locked + initialized liquidity vesting at migration;
  vesting schedule is named in the receipt. Day-one locked can differ.
- Token authority update-only modes are UNKNOWN for "mint revoked".
- Rate-limiter fee mode is deprecated and never relabelled as fee decay.
