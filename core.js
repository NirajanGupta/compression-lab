// core.js - information-theory core of the Compression Lab.
// Everything here is implemented from scratch (no compression library).
// Logarithms are base 2; entropies are in bits.
(function (root) {
  'use strict';

  // Count tokens and sort the entries in JavaScript string order.
  function countSymbols(tokens) {
    const m = new Map();
    for (const token of tokens) m.set(token, (m.get(token) || 0) + 1);
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  }

  function entropy(ps) {
    let h = 0;
    for (const p of ps) if (p > 0) h -= p * Math.log2(p);
    return h;
  }

  // Huffman tree. entries = [[symbol, weight], ...] (already sorted alphabetically).
  // Tie-breaking rule: merge the two lightest nodes; ties go to the node created
  // earliest (original symbols first, in sorted order). The first node removed
  // becomes the LEFT child (bit 0), the second the RIGHT child (bit 1).
  // Single-symbol source: the symbol gets the codeword "0" (see README).
  function huffman(entries, recordSteps = true) {
    const nodes = entries.map(([sym, w], i) => ({ id: i, sym, label: sym, w, left: null, right: null }));
    const steps = [];
    const codes = new Map();
    if (nodes.length === 0) return { root: null, codes, steps };
    if (nodes.length === 1) {
      codes.set(nodes[0].sym, '0');
      return { root: nodes[0], codes, steps };
    }
    const compare = (a, b) => a.w - b.w || a.id - b.id;
    const leaves = nodes.sort(compare);
    const merged = [];
    let leafIndex = 0;
    let mergedIndex = 0;
    function takeLightest() {
      const leaf = leaves[leafIndex];
      const branch = merged[mergedIndex];
      if (leaf && (!branch || compare(leaf, branch) <= 0)) return leaves[leafIndex++];
      return merged[mergedIndex++];
    }
    const describe = (node) => node.label + ' (' + fmt(node.w) + ')';
    // Merged weights are nondecreasing, so the second queue stays sorted.
    for (let index = 0; index < leaves.length - 1; index++) {
      const a = takeLightest();
      const b = takeLightest();
      const n = {
        id: leaves.length + index, sym: null, w: a.w + b.w, left: a, right: b
      };
      merged.push(n);
      if (recordSteps) {
        n.label = a.label + b.label;
        const remaining = leaves.slice(leafIndex).concat(merged.slice(mergedIndex)).sort(compare);
        steps.push({ a: describe(a), b: describe(b), w: n.w, label: n.label, remaining: remaining.map(describe) });
      }
    }
    const root = merged[merged.length - 1];
    (function walk(n, path) {
      if (n.sym !== null && !n.left) { codes.set(n.sym, path); return; }
      walk(n.left, path + '0');
      walk(n.right, path + '1');
    })(root, '');
    return { root, codes, steps };
  }

  function fmt(x) { return Number.isInteger(x) ? String(x) : String(+x.toPrecision(6)); }

  // Expected length of an optimal Huffman code for probabilities ps, computed
  // with the two-queue method (O(k log k)); L = sum of all merged weights.
  // Convention: a single symbol costs 1 bit (matches huffman() above).
  function huffmanL(ps) {
    const k = ps.length;
    if (k === 0) return 0;
    if (k === 1) return 1;
    const a = ps.slice().sort((x, y) => x - y);
    const q = [];
    let i = 0, qi = 0, L = 0;
    const take = () => (i < a.length && (qi >= q.length || a[i] <= q[qi]) ? a[i++] : q[qi++]);
    for (let m = 0; m < k - 1; m++) {
      const x = take(), y = take();
      L += x + y;
      q.push(x + y);
    }
    return L;
  }

  // Probabilities of all n-blocks of an i.i.d. source with pmf ps.
  function blockProbs(ps, n) {
    let cur = [1];
    for (let t = 0; t < n; t++) {
      const next = [];
      for (const c of cur) for (const p of ps) next.push(c * p);
      cur = next;
    }
    return cur;
  }

  // For n = 1..maxN (while k^n <= cap): bits per source symbol of Huffman on n-blocks.
  function blockCurve(ps, maxN, cap) {
    cap = cap || 50000;
    const H = entropy(ps);
    const out = [];
    for (let n = 1; n <= maxN; n++) {
      if (Math.pow(ps.length, n) > cap) break;
      const probabilities = blockProbs(ps, n);
      if (probabilities.includes(0)) break;
      const Ln = huffmanL(probabilities);
      out.push({ n, Ln, perSymbol: Ln / n, upper: H + 1 / n });
    }
    return out;
  }

  function shannonLengths(ps) {
    return ps.map((p) => Math.max(1, Math.ceil(-Math.log2(p) - 1e-12)));
  }
  function kraftSum(lens) { return lens.reduce((s, l) => s + Math.pow(2, -l), 0); }
  function expectedLength(ps, lens) { return ps.reduce((s, p, i) => s + p * lens[i], 0); }

  function encode(tokens, codes) {
    let out = '';
    for (const token of tokens) {
      if (!codes.has(token)) throw new Error('Token missing from the codebook.');
      out += codes.get(token);
    }
    return out;
  }
  // Walk the tree bit by bit. Single-symbol source: every "0" is that symbol.
  function decode(bits, root) {
    if (/[^01]/.test(bits)) throw new Error('Expected a binary payload.');
    if (bits && !root) throw new Error('Cannot decode a payload without a codebook.');
    if (!root) return '';
    if (!root.left) {
      if (bits.includes('1')) throw new Error('The only codeword is 0.');
      return root.sym.repeat(bits.length);
    }
    let out = '', n = root;
    for (const b of bits) {
      n = b === '0' ? n.left : n.right;
      if (!n.left) { out += n.sym; n = root; }
    }
    if (n !== root) throw new Error('The payload ends inside a codeword.');
    return out;
  }

  // Both texts are tokenized by Unicode code point. The shuffle is repeatable.
  function shuffledText(text) {
    const tokens = [...text];
    let state = 0x72a14d6b;
    for (let i = tokens.length - 1; i > 0; i--) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      const j = Math.floor((state >>> 0) / 4294967296 * (i + 1));
      [tokens[i], tokens[j]] = [tokens[j], tokens[i]];
    }
    return tokens.join('');
  }

  function analyzePairPayload(text, symbolCode) {
    const symbols = [...text];
    const pairs = [];
    for (let i = 0; i + 1 < symbols.length; i += 2) {
      pairs.push(symbols[i] + symbols[i + 1]);
    }
    const tail = symbols.length % 2 ? symbols[symbols.length - 1] : '';
    const entries = countSymbols(pairs);
    const pairCode = huffman(entries, entries.length <= 16);
    const counts = entries.map(([pair, count]) => ({
      pair, count, probability: count / pairs.length, codeword: pairCode.codes.get(pair)
    }));
    const symbolBits = encode(symbols, symbolCode.codes).length;
    const pairBits = encode(pairs, pairCode.codes);
    const tailBits = encode(tail, symbolCode.codes);
    const pairEntropy = pairs.length ? entropy(counts.map((row) => row.probability)) : null;
    const averagePairLength = pairs.length ? pairBits.length / pairs.length : null;
    const recovered = decode(pairBits, pairCode.root) + decode(tailBits, symbolCode.root);
    return {
      symbolBits, pairBits, tail, tailBits, counts, pairCount: pairs.length, pairEntropy,
      averagePairLength, steps: pairCode.steps,
      kraft: kraftSum(counts.map((row) => row.codeword.length)),
      payloadBits: pairBits.length + tailBits.length, roundTripOk: recovered === text
    };
  }

  function comparePairCoding(original, comparison) {
    const entries = countSymbols(original);
    const comparisonEntries = countSymbols(comparison);
    if (!entries.length) throw new Error('Enter some text to compare.');
    if (entries.length !== comparisonEntries.length || entries.some(([token, count], i) =>
      token !== comparisonEntries[i][0] || count !== comparisonEntries[i][1])) {
      throw new Error('The comparison must contain exactly the same characters with the same counts.');
    }
    const symbolCode = huffman(entries, false);
    return {
      symbolCount: entries.reduce((sum, [, count]) => sum + count, 0),
      original: analyzePairPayload(original, symbolCode),
      comparison: analyzePairPayload(comparison, symbolCode)
    };
  }

  // Parse "A:0.8, B:0.2" or "A=4, B=1". Returns {entries, normalized} or throws Error.
  function parseDistribution(str) {
    const parts = str.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
    const entries = [];
    const seen = new Set();
    for (const part of parts) {
      const m = part.match(/^(.+?)\s*[:=]\s*([0-9]*\.?[0-9]+(?:[eE][-+]?\d+)?)$/);
      if (!m) throw new Error('Cannot read "' + part + '". Use the form  A:0.8, B:0.2');
      const sym = m[1], w = parseFloat(m[2]);
      if (seen.has(sym)) throw new Error('Symbol "' + sym + '" appears twice');
      if (!Number.isFinite(w)) throw new Error('Weights must be finite.');
      seen.add(sym);
      if (w > 0) entries.push([sym, w]);
    }
    if (entries.length === 0) throw new Error('Need at least one symbol with positive weight');
    const max = entries.reduce((largest, [, weight]) => Math.max(largest, weight), 0);
    const scaledTotal = entries.reduce((s, [, weight]) => s + weight / max, 0);
    const total = max * scaledTotal;
    const normalized = Math.abs(total - 1) > 1e-9;
    entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const probabilities = entries.map(([s, w]) => [s, (w / max) / scaledTotal]);
    if (probabilities.some(([, p]) => p === 0)) throw new Error('The relative weights are too far apart.');
    return { entries: probabilities, normalized };
  }

  const api = { countSymbols, entropy, huffman, huffmanL, blockProbs, blockCurve,
    shannonLengths, kraftSum, expectedLength, encode, decode, parseDistribution,
    shuffledText, comparePairCoding };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Core = api;
})(typeof self !== 'undefined' ? self : this);
