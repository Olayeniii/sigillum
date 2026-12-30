import test from 'node:test'; import assert from 'node:assert';
import { sealPath, sealUrl, parseSealClaims, verdictCounts, sealHeadline, badgeSvg, sealEmbedHtml, canonicalSealPayload, sha256Hex, sealMemo, SEAL_COMPUTE_LIMIT } from '../src/lib/seal.ts';
import { evaluateClaims, SAMPLE_FACTS, REAL_EXAMPLE_POOL } from '../src/lib/claims.ts';

const claims = { lockedPct: 100, creatorFeePct: 50, migrationQuote: 12 };
const facts = { ...SAMPLE_FACTS, source: 'live', pool: REAL_EXAMPLE_POOL, config: 'cfg', baseMint: 'mint', tokenName: 'AGENT8', tokenSymbol: 'AGENT8', slot: 123 };
const results = evaluateClaims(facts, claims);

test('seal link carries pool and claims, round-trips', () => {
  const url = sealUrl('https://sigillum.iyforge.xyz/', REAL_EXAMPLE_POOL, claims);
  assert.ok(url.startsWith('https://sigillum.iyforge.xyz/?s=seal'));
  const params = new URL(url).searchParams;
  assert.equal(params.get('a'), REAL_EXAMPLE_POOL);
  assert.deepEqual(parseSealClaims(params, { lockedPct: 1, creatorFeePct: 2, migrationQuote: 3 }), claims);
  assert.ok(sealPath(REAL_EXAMPLE_POOL, claims).includes('locked=100'));
});

test('malformed seal claims fall back, never guessed', () => {
  const params = new URLSearchParams('locked=abc&fee=-5');
  assert.deepEqual(parseSealClaims(params, claims), claims);
});

test('headline and counts state verdicts plainly', () => {
  const c = verdictCounts(results);
  assert.equal(c.TRUE + c.FALSE + c.UNKNOWN, 6);
  assert.ok(sealHeadline(facts, results).includes('$AGENT8'));
  assert.ok(sealHeadline(facts, results).includes('10% locked'));
});

test('badge svg escapes token text and shows slot', () => {
  const svg = badgeSvg({ ...facts, tokenSymbol: '<x>' }, results);
  assert.ok(svg.includes('&lt;x&gt;'));
  assert.ok(!svg.includes('<x>'));
  assert.ok(svg.includes('SIGILLUM SEAL'));
  assert.ok(svg.includes('slot 123'));
});

test('embed links to the live seal', () => {
  const html = sealEmbedHtml('https://sigillum.iyforge.xyz/?s=seal&a=x', facts, results);
  assert.ok(html.includes('href="https://sigillum.iyforge.xyz/?s=seal&amp;a=x"'));
  assert.ok(html.includes('Sigillum Seal'));
});

test('canonical payload is deterministic and memo anchors its hash', async () => {
  const a = canonicalSealPayload(facts, claims, results);
  const b = canonicalSealPayload({ ...facts }, { ...claims }, evaluateClaims(facts, claims));
  assert.equal(a, b);
  const hash = await sha256Hex(a);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(sealMemo(REAL_EXAMPLE_POOL, hash), `sigillum:v1:${REAL_EXAMPLE_POOL}:${hash}`);
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('anchored seal link carries tx only when signature is valid', async () => {
  const { extractSealMemo, anchorTxUrl, isValidSignature } = await import('../src/lib/seal.ts');
  const sig = '5'.repeat(88);
  assert.ok(isValidSignature(sig));
  assert.ok(sealPath(REAL_EXAMPLE_POOL, claims, sig).includes(`tx=${sig}`));
  assert.ok(!sealPath(REAL_EXAMPLE_POOL, claims, 'not-a-sig').includes('tx='));
  assert.equal(anchorTxUrl(sig), `https://solscan.io/tx/${sig}`);
  const hash = 'a'.repeat(64);
  const memo = sealMemo(REAL_EXAMPLE_POOL, hash);
  assert.equal(extractSealMemo([`Program log: Memo (len 124): "${memo}"`], REAL_EXAMPLE_POOL), memo);
  assert.equal(extractSealMemo([`Program log: "${memo}"`], 'OtherPool1111111111111111111111111111111'), null);
  assert.equal(extractSealMemo([], REAL_EXAMPLE_POOL), null);
});

test('seal compute limit covers memo simulation with headroom', () => {
  assert.ok(SEAL_COMPUTE_LIMIT >= 60000 && SEAL_COMPUTE_LIMIT <= 200000);
});
