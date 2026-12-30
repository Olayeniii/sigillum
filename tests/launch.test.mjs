import test from 'node:test'; import assert from 'node:assert';
import { LAUNCH_DEFAULTS, validateLaunchInput, launchClaims, liquiditySplit, encodeWireTransaction, isUsableStandardWallet, wrapStandardWallet, humanLaunchError, humanWalletSignError, computeBudgetData, priorityFeeLamports } from '../src/lib/launch.ts';
const ok = { ...LAUNCH_DEFAULTS, name: 'Example Token', symbol: 'EXT' };
test('valid preset passes', () => assert.deepEqual(validateLaunchInput(ok), []));
test('lock below DBC minimum rejected', () => assert.ok(validateLaunchInput({ ...ok, permanentLockPct: 5 }).length));
test('non-decaying fee rejected', () => assert.ok(validateLaunchInput({ ...ok, endFeePct: 20 }).length));
test('bad symbol rejected', () => assert.ok(validateLaunchInput({ ...ok, symbol: 'NO WAY!' }).length));
test('liquidity split sums to 100, locked is permanent', () => {
  const s = liquiditySplit(ok);
  assert.equal(Object.values(s).reduce((a, b) => a + b, 0), 100);
  assert.equal(s.creatorPermanentLockedLiquidityPercentage, 90);
});
test('receipt claims match preset', () => assert.deepEqual(launchClaims(ok), { lockedPct: 90, creatorFeePct: 50, migrationQuote: 85 }));
test('wire encoding zero-fills unsigned wallet slot', () => {
  const wire = encodeWireTransaction([new Uint8Array(64).fill(7), null], new Uint8Array([1, 2, 3]));
  assert.equal(wire[0], 2); assert.equal(wire[1], 7);
  assert.ok(wire.slice(65, 129).every(b => b === 0));
  assert.deepEqual([...wire.slice(129)], [1, 2, 3]);
});

const fakeStandard = (name = 'Jupiter') => {
  const account = { address: '11111111111111111111111111111111', chains: ['solana:mainnet'], features: ['solana:signTransaction'] };
  return {
    name, icon: 'data:image/png;base64,x', chains: ['solana:mainnet'], accounts: [],
    features: {
      'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [account] }) },
      'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0],
        signTransaction: async ({ account: a, transaction, chain }) => {
          assert.equal(a.address, account.address); assert.equal(chain, 'solana:mainnet');
          return [{ signedTransaction: new Uint8Array([...transaction, 9]) }];
        } },
    },
  };
};
test('standard wallet (Jupiter) usable, connect + sign bytes', async () => {
  const raw = fakeStandard();
  assert.ok(isUsableStandardWallet(raw));
  const w = wrapStandardWallet(raw);
  assert.equal(w.name, 'Jupiter'); assert.ok(w.icon);
  assert.equal(await w.connect(), '11111111111111111111111111111111');
  assert.deepEqual([...await w.signTransactionBytes(new Uint8Array([1, 2]))], [1, 2, 9]);
});
test('standard wallet without solana signing or v0 rejected', () => {
  const noSign = fakeStandard('Backpack'); delete noSign.features['solana:signTransaction'];
  assert.equal(isUsableStandardWallet(noSign), false);
  const legacyOnly = fakeStandard('Glow');
  legacyOnly.features['solana:signTransaction'].supportedTransactionVersions = ['legacy'];
  assert.equal(isUsableStandardWallet(legacyOnly), false);
  const evm = fakeStandard('EVM'); evm.chains = ['eip155:1'];
  assert.equal(isUsableStandardWallet(evm), false);
});
test('RPC simulation failure decoded human, no raw -32002', () => {
  const msg = humanLaunchError(new Error('Solana error #-32002; simulation failed'));
  assert.match(msg, /nothing was sent and no SOL was spent/);
  assert.match(msg, /fresh blockhash/);
  assert.doesNotMatch(msg, /-32002/);
});
test('expired blockhash decoded human', () => {
  assert.match(humanLaunchError(new Error('BlockhashNotFound')), /blockhash expired/);
});

test('compute budget data encodes limit and price', () => {
  const [limit, price] = computeBudgetData(300000, 1000);
  assert.equal(limit[0], 2); assert.equal(new DataView(limit.buffer).getUint32(1, true), 300000);
  assert.equal(price[0], 3); assert.equal(new DataView(price.buffer).getBigUint64(1, true), 1000n);
  assert.equal(priorityFeeLamports(300000), 300);
});
test('Jupiter analyzer error explained as wallet preview, nothing spent', () => {
  const msg = humanWalletSignError(new Error('Unexpected error analyzing transaction'), 'Jupiter', 'Seal signing');
  assert.match(msg, /analyzer/); assert.match(msg, /Nothing was signed, sent, or spent/);
  assert.match(humanWalletSignError(new Error('User rejected the request'), 'Jupiter'), /declined/);
});
