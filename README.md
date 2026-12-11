# Compression Lab

Explore Shannon entropy, Huffman coding, the Kraft inequality, and the source-coding bound. In text mode,
the lab compares a message with a rearrangement of the same Unicode code points. Their single-character
code has the same payload size, but their observed nonoverlapping pair distributions can differ. The app
builds separate pair codebooks and verifies both by decoding the measured payloads.

## Run

Open `index.html` in a current browser. The app runs locally without a build step, package install, or
internet connection.

Alternatively, serve the folder with Python 3:

```sh
python3 -m http.server 8000
```

Then open [localhost:8000](http://localhost:8000). This project currently uses the local run option.

## Explore the lab

1. Enter text and select **Analyze**. See the probabilities, entropy, Huffman merges, tree, and encode/decode check.
2. In **Same characters, different order**, use the repeatable shuffle or enter another arrangement and
   select **Compare texts**. Both texts must have identical character counts.
3. Compare the single-character and pair payloads. Expand each pair codebook to inspect the counts and
   codewords and, for small alphabets, the merges.
4. Use **Probability distribution** to supply a source model. The i.i.d. block chart predicts rates from
   products of the symbol probabilities. The pair experiment in text mode instead uses pairs observed in
   each message.

## Conventions

- Logs are base 2. Text symbols are Unicode code points. The first pair starts at the first code point,
  then each pair uses the next two positions.
- Initial equal-weight Huffman nodes are ordered by JavaScript string order. Subsequent ties favor
  earlier-created nodes. The first removed node gets branch 0.
- The empirical pair bound is checked in bits per complete pair: `H(P) <= L(P) < H(P) + 1` for at least two
  distinct pairs. A single distinct symbol or pair gets codeword `0`, so its length equals the upper
  endpoint. With no complete pairs the pair bound does not apply.
- The last character of an odd-length message uses its single-character codeword. Full-message rates
  include those tail bits. The pair entropy and mean pair length exclude the tail.
- Sizes count payload bits. Codebooks, the pair/tail boundary, and padding are outside the size measure.
  The round-trip check uses both codebooks and decodes the pair and tail payloads separately. The UTF-8
  comparison uses the actual UTF-8 byte count.
- The model-based chart displays up to eight block lengths and stops before enumerating more than 50,000
  blocks or if block probabilities underflow.

## Tests

Install Node.js if needed and run:

```sh
node test.js
```

The tests cover known Huffman results, the block bound, code-length cross-checks, matching character
counts with different pair payloads, Unicode, odd lengths, and invalid inputs. Add a test with the exact
inputs and independently calculated expected results from your report before submitting.

## Report and demo

`Info_theory_final.pdf` is the technical report for this project.

The report trial compares `ABABABABCDCDCDCD` with `ABACADBCBDCDABCD`. Both use 32 bits with the
single-character code. The observed pair codes use 8 and 20 bits. Run `node test.js` to verify the
hand-derived reference values, codewords, bitstreams, and decoding.

