import test from 'node:test'; import assert from 'node:assert';
import { LAUNCH_DEFAULTS, validateLaunchInput, launchClaims, liquiditySplit, encodeWireTransaction } from '../src/lib/launch.ts';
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
