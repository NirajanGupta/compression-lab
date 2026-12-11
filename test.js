// Run with:  node test.js
const assert = require('assert');
const C = require('./core.js');
const close = (a, b, eps = 1e-3) => assert(Math.abs(a - b) < eps, `${a} vs ${b}`);

function analyze(text) {
  const counts = C.countSymbols(text);
  const n = [...text].length;
  const ps = counts.map(([, c]) => c / n);
  const h = C.huffman(counts);
  const lens = counts.map(([s]) => h.codes.get(s).length);
  return { counts, ps, h, lens, H: C.entropy(ps), L: C.expectedLength(ps, lens) };
}

// 1. Worked example from the project guide (Idea 1, Example 1): counts A15 B7 C6 D6 E5.
{
  const text = 'A'.repeat(15) + 'B'.repeat(7) + 'C'.repeat(6) + 'D'.repeat(6) + 'E'.repeat(5);
  const r = analyze(text);
  close(r.H, 2.186);
  close(r.L, 87 / 39);
  assert.deepStrictEqual(r.lens, [1, 3, 3, 3, 3]);
  close(C.kraftSum(r.lens), 1, 1e-12);
  assert(r.H <= r.L && r.L < r.H + 1);
  assert.strictEqual(C.decode(C.encode(text, r.h.codes), r.h.root), text);
}

// 2. Block coding, p = (0.8, 0.2): guide gives L1=1, L2=1.56, L3=2.184, L4=2.963.
{
  const cur = C.blockCurve([0.8, 0.2], 4);
  [1, 1.56, 2.184, 2.963].forEach((v, i) => close(cur[i].Ln, v));
  cur.forEach((r) => assert(r.perSymbol >= C.entropy([0.8, 0.2]) && r.perSymbol < r.upper));
}

// 3. Textbook example 5.1 (0.9, 0.1): L2 = 1.29.
close(C.blockCurve([0.9, 0.1], 2)[1].Ln, 1.29);

// 4. Uniform source on 2^m symbols: every length m, L = H.
{
  const r = analyze('abcdefgh');
  assert.deepStrictEqual(r.lens, Array(8).fill(3));
  close(r.L, r.H, 1e-12);
}

// 5. Edge case: one distinct symbol -> codeword "0", H = 0, L = 1 = H + 1.
{
  const r = analyze('AAAA');
  assert.strictEqual(r.h.codes.get('A'), '0');
  assert.strictEqual(r.H, 0);
  assert.strictEqual(C.decode(C.encode('AAAA', r.h.codes), r.h.root), 'AAAA');
}

// 6. Round trip on assorted inputs, including unicode and spaces.
for (const t of ['hello world', 'a', 'ab', 'mississippi river', 'héllo wörld ✓✓✓', 'x'.repeat(100) + 'y']) {
  const r = analyze(t);
  assert.strictEqual(C.decode(C.encode(t, r.h.codes), r.h.root), t);
  if (r.counts.length > 1) close(C.kraftSum(r.lens), 1, 1e-12);
}

// 7. Distribution parser.
{
  const d = C.parseDistribution('A:0.8, B:0.2');
  assert.strictEqual(d.normalized, false);
  assert.throws(() => C.parseDistribution('A:x'));
  assert.throws(() => C.parseDistribution('A:1, A:2'));
  assert.throws(() => C.parseDistribution('A:1e999'));
  assert.deepStrictEqual(C.parseDistribution('A:1e308, B:1e308').entries, [['A', 0.5], ['B', 0.5]]);
  assert.strictEqual(C.parseDistribution('A:3, B:1').normalized, true);
}

// 8. Cross-check the fast two-queue L against the tree-based code on random pmfs.
for (let t = 0; t < 50; t++) {
  const k = 2 + Math.floor(Math.random() * 20);
  const w = Array.from({ length: k }, () => Math.random() + 0.01);
  const s = w.reduce((a, b) => a + b, 0);
  const ps = w.map((x) => x / s);
  const h = C.huffman(ps.map((p, i) => ['s' + String(i).padStart(2, '0'), p]));
  const lens = ps.map((_, i) => h.codes.get('s' + String(i).padStart(2, '0')).length);
  close(C.expectedLength(ps, lens), C.huffmanL(ps), 1e-9);
}

// Regression fixture: same character counts, different complete-pair counts.
{
  const { symbolCount, original, comparison } = C.comparePairCoding('ABABCDCD', 'ABACBDCD');
  assert.strictEqual(symbolCount, 8);
  assert.strictEqual(original.symbolBits, 16);
  assert.strictEqual(comparison.symbolBits, 16);
  assert.deepStrictEqual(original.counts, [
    { pair: 'AB', count: 2, probability: 0.5, codeword: '0' },
    { pair: 'CD', count: 2, probability: 0.5, codeword: '1' }
  ]);
  assert.strictEqual(original.pairBits, '0011');
  assert.strictEqual(comparison.pairBits, '00011011');
  assert.strictEqual(original.payloadBits, 4);
  assert.strictEqual(comparison.payloadBits, 8);
  for (const result of [original, comparison]) {
    close(result.pairEntropy, result.averagePairLength, 1e-12);
    close(result.kraft, 1, 1e-12);
    assert(result.roundTripOk);
  }
}

// Unicode code points, an odd trailing character, and a single distinct pair.
{
  const { symbolCount, original, comparison } = C.comparePairCoding('😀A😀AB', '😀B😀AA');
  assert.strictEqual(symbolCount, 5);
  assert.strictEqual(original.pairCount, 2);
  assert.strictEqual(original.pairEntropy, 0);
  assert.strictEqual(original.averagePairLength, 1);
  assert.strictEqual(original.pairBits, '00');
  assert.strictEqual(original.tail, 'B');
  assert.strictEqual(original.payloadBits, original.pairBits.length + original.tailBits.length);
  assert.strictEqual(comparison.tail, 'A');
  assert(original.roundTripOk && comparison.roundTripOk);
}

{
  const { original } = C.comparePairCoding('😀', '😀');
  assert.strictEqual(original.pairCount, 0);
  assert.strictEqual(original.pairEntropy, null);
  assert.strictEqual(original.tail, '😀');
  assert.strictEqual(original.payloadBits, 1);
  assert(original.roundTripOk);
}

{
  const text = 'A😀BBA😀C';
  const shuffled = C.shuffledText(text);
  assert.strictEqual(C.shuffledText(text), shuffled);
  assert.deepStrictEqual(C.countSymbols(text), C.countSymbols(shuffled));
  assert.throws(() => C.comparePairCoding('', ''), /Enter some text/);
  assert.throws(() => C.comparePairCoding('AABC', 'ABBC'), /same characters/);
  const { root } = C.huffman([['A', 2], ['B', 1], ['C', 1]]);
  assert.throws(() => C.decode('2', root), /binary/);
  assert.throws(() => C.decode('1', root), /inside a codeword/);
  assert.throws(() => C.decode('1', C.huffman([['A', 1]]).root), /only codeword/);
}

// Worked report trial: each text contains four of each of A, B, C, and D.
{
  const first = 'ABABABABCDCDCDCD';
  const second = 'ABACADBCBDCDABCD';
  const expectedCounts = [['A', 4], ['B', 4], ['C', 4], ['D', 4]];
  for (const text of [first, second]) {
    const single = analyze(text);
    assert.deepStrictEqual(single.counts, expectedCounts);
    close(single.H, 2, 1e-12);
    close(single.L, 2, 1e-12);
    assert.deepStrictEqual([...single.h.codes.values()], ['00', '01', '10', '11']);
  }

  const { symbolCount, original, comparison } = C.comparePairCoding(first, second);
  assert.strictEqual(symbolCount, 16);
  assert.deepStrictEqual(original.counts, [
    { pair: 'AB', count: 4, probability: 0.5, codeword: '0' },
    { pair: 'CD', count: 4, probability: 0.5, codeword: '1' }
  ]);
  assert.deepStrictEqual(comparison.counts, [
    { pair: 'AB', count: 2, probability: 0.25, codeword: '00' },
    { pair: 'AC', count: 1, probability: 0.125, codeword: '100' },
    { pair: 'AD', count: 1, probability: 0.125, codeword: '101' },
    { pair: 'BC', count: 1, probability: 0.125, codeword: '110' },
    { pair: 'BD', count: 1, probability: 0.125, codeword: '111' },
    { pair: 'CD', count: 2, probability: 0.25, codeword: '01' }
  ]);
  assert.strictEqual(original.pairBits, '00001111');
  assert.strictEqual(comparison.pairBits, '00100101110111010001');
  for (const [result, bits, entropy] of [[original, 8, 1], [comparison, 20, 2.5]]) {
    assert.strictEqual(result.symbolBits, 32);
    assert.strictEqual(result.pairCount, 8);
    assert.strictEqual(result.payloadBits, bits);
    assert.strictEqual(result.tailBits, '');
    close(result.pairEntropy, entropy, 1e-12);
    close(result.averagePairLength, entropy, 1e-12);
    close(result.kraft, 1, 1e-12);
    assert(result.roundTripOk);
  }
  const pairModel = C.blockCurve([0.25, 0.25, 0.25, 0.25], 2)[1];
  assert.deepStrictEqual(pairModel, { n: 2, Ln: 4, perSymbol: 2, upper: 2.5 });
}

// Report edge case: an odd tail plus a one-distinct-pair Huffman alphabet.
{
  const { original, comparison } = C.comparePairCoding('ABABA', 'AABBA');
  assert.strictEqual(original.pairBits, '00');
  assert.strictEqual(comparison.pairBits, '01');
  assert.strictEqual(original.pairEntropy, 0);
  assert.strictEqual(comparison.pairEntropy, 1);
  assert.strictEqual(original.kraft, 0.5);
  assert.strictEqual(comparison.kraft, 1);
  for (const result of [original, comparison]) {
    assert.strictEqual(result.symbolBits, 5);
    assert.strictEqual(result.averagePairLength, 1);
    assert.strictEqual(result.tail, 'A');
    assert.strictEqual(result.tailBits, '1');
    assert.strictEqual(result.payloadBits, 3);
    assert(result.roundTripOk);
  }
}

console.log('All tests passed.');
