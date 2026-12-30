import test from 'node:test'; import assert from 'node:assert';
import { parseMetaplexMetadata, parseToken2022Mint, parseTokenMetadataAccount } from '../src/lib/metadata.ts';
const str = s => { const b = new TextEncoder().encode(s); const out = new Uint8Array(4 + b.length); new DataView(out.buffer).setUint32(0, b.length, true); out.set(b, 4); return out };
const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length } return out };
test('metaplex name and symbol', () => {
  const data = cat(new Uint8Array(65), str('AGENT8'), str('AGENT8'), str('https://example.invalid/x.json'));
  assert.deepEqual(parseMetaplexMetadata(data), { name: 'AGENT8', symbol: 'AGENT8' });
});
test('metaplex malformed stays null', () => {
  assert.equal(parseMetaplexMetadata(new Uint8Array(40)), null);
  assert.equal(parseMetaplexMetadata(cat(new Uint8Array(65), str(''), str(''))), null);
});
test('token-2022 inline metadata extension', () => {
  const body = cat(new Uint8Array(64), str('Example Token'), str('EXT'), str(''));
  const tlv = new Uint8Array(4 + body.length);
  new DataView(tlv.buffer).setUint16(0, 19, true); new DataView(tlv.buffer).setUint16(2, body.length, true); tlv.set(body, 4);
  const mint = cat(new Uint8Array(166), tlv);
  assert.deepEqual(parseToken2022Mint(mint).metadata, { name: 'Example Token', symbol: 'EXT' });
});
test('token-2022 metadata pointer', () => {
  const body = cat(new Uint8Array(32), new Uint8Array(32).fill(7));
  const tlv = new Uint8Array(4 + body.length);
  new DataView(tlv.buffer).setUint16(0, 18, true); new DataView(tlv.buffer).setUint16(2, body.length, true); tlv.set(body, 4);
  const { pointer } = parseToken2022Mint(cat(new Uint8Array(166), tlv));
  assert.equal(pointer.length, 32); assert.equal(pointer[0], 7);
});
test('standalone token metadata account', () => {
  const data = cat(new Uint8Array(64), str('Pointed'), str('PNT'), str(''));
  assert.deepEqual(parseTokenMetadataAccount(data), { name: 'Pointed', symbol: 'PNT' });
});
