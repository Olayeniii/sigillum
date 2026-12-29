import test from 'node:test'; import assert from 'node:assert';
import { evaluateClaims, SAMPLE_FACTS } from '../src/lib/claims.ts';
const input={lockedPct:100,creatorFeePct:50,migrationQuote:85};
test('sample locked falls short',()=>{const r=evaluateClaims(SAMPLE_FACTS,input);assert.equal(r[0].verdict,'FALSE');assert.equal(r[0].bar.solidPct,10)});
test('unknown stays unknown',()=>{const r=evaluateClaims(SAMPLE_FACTS,input);assert.equal(r.at(-1).verdict,'UNKNOWN')});
test('immutable authority true, update-only unknown',()=>{
 assert.equal(evaluateClaims(SAMPLE_FACTS,input)[3].verdict,'TRUE');
 assert.equal(evaluateClaims({...SAMPLE_FACTS,tokenUpdateAuthority:0},input)[3].verdict,'UNKNOWN');
 assert.equal(evaluateClaims({...SAMPLE_FACTS,tokenUpdateAuthority:3},input)[3].verdict,'FALSE')});
test('constant fee is not decay',()=>{assert.equal(evaluateClaims({...SAMPLE_FACTS,feeDecayConfigured:false},input)[2].verdict,'FALSE')});
test('unknown quote decimals unknown migration',()=>{assert.equal(evaluateClaims({...SAMPLE_FACTS,quoteDecimals:null},input)[4].verdict,'UNKNOWN')});
