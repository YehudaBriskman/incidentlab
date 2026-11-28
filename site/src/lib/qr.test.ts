// The QR encoder (#230) against independent vectors: matrices made by libqrencode (`qrencode -8 -m 0 -t ASCII`),
// read back by a small decoder written here (format bits, unmask, zig-zag, de-interleave, byte mode). Each vector
// must decode to its text; the encoder must draw the very same matrix with that vector's mask; and whatever mask
// the encoder picks on its own, its output must decode back to the input.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alignmentPositions, blockLayout, encodeQr, formatBits, maskBit, type QrEcl } from "./qr.ts";

type Vector = { readonly text: string; readonly ecl: QrEcl; readonly rows: readonly string[] };

/** libqrencode output, "1" = dark, no quiet zone. */
const VECTORS: readonly Vector[] = [
  {
    text: "HELLO",
    ecl: "M",
    rows: [
      "111111101001001111111",
      "100000101111001000001",
      "101110100010101011101",
      "101110101010101011101",
      "101110100001001011101",
      "100000100001101000001",
      "111111101010101111111",
      "000000001001100000000",
      "101101110101101001011",
      "011011010111111001100",
      "100010100101000000011",
      "101100010001001111010",
      "010111111000100100101",
      "000000001111001000101",
      "111111101001100100000",
      "100000101010000111110",
      "101110100000111111011",
      "101110101011001011110",
      "101110101100101100100",
      "100000100010010110001",
      "111111101010010100000",
    ],
  },
  {
    text: "https://incidentlab.netlify.app/#/join/5H9Z8-PKXGY",
    ecl: "M",
    rows: [
      "111111100000011011111001001111111",
      "100000100011011111000110101000001",
      "101110101010110101111110001011101",
      "101110101100001110011110101011101",
      "101110101010100100100111101011101",
      "100000101011000110001110101000001",
      "111111101010101010101010101111111",
      "000000001001000100000110100000000",
      "101111100000011101000011101111100",
      "101001010101001010011101001101101",
      "101100111100000100100100011010100",
      "110101001011001010011100111011111",
      "000010100010100000110111000111000",
      "110111010010001110001001111101011",
      "001011110100101000010010111111010",
      "100100000010010010111101111011100",
      "001010110100001001010011110110001",
      "010111001000000001110011001101101",
      "011000100001000111000000010110100",
      "110011011110110101110111110111111",
      "010111111101111010000110010111011",
      "100000001000000101100110000000001",
      "100101111111001110001110001000010",
      "100100011100101100100100110111101",
      "101111100110011111010011111110000",
      "000000001001100010111000100010101",
      "111111100101111100101101101010100",
      "100000101100101010000101100011100",
      "101110101110100100101110111111000",
      "101110101011101111001000010011011",
      "101110101011111000101111001101000",
      "100000100010100010011101001011100",
      "111111101001101001000010100100010",
    ],
  },
  {
    text: "IncidentLab class QR test vector, version 7 needs version info bits! 0123456789abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    ecl: "L",
    rows: [
      "111111101000100011110010010011111100101111111",
      "100000100011001011001001000110101101001000001",
      "101110101001010100000111110010001001001011101",
      "101110101011100111101100111001100001101011101",
      "101110101100010001101111111011001111101011101",
      "100000100000010111011000110011110100001000001",
      "111111101010101010101010101010101010101111111",
      "000000000110011000001000110010000001000000000",
      "111100101010110111001111111110000111010011101",
      "111010011101010101111100100001110001100110101",
      "011101110010101101111000000011111101000001111",
      "010000001011010011000111100010001010011001001",
      "011001100001100111111010000000000111001000000",
      "101111001000110001101110111101000100011101100",
      "100001100111101101011111010011111100011001000",
      "110001011001001100010000100111001100100111110",
      "101110110101010000010000001100111011101101101",
      "011000001000110101001110010101011010000110011",
      "000101110001100111010111111101010111001101010",
      "101010010101011111111101111001010001000010000",
      "001011111110010101011111100111100101111110101",
      "001010001000111000011000110000110001100011101",
      "110010101100101000001010101010100110101011011",
      "100010001011000111111000100100001010100011000",
      "111111111110100001101111111000010101111110001",
      "001110011000111000010011101011001100110100000",
      "001000110010110111011100111010110101100010000",
      "001001000101001100000111110011111001001111110",
      "111110110010101110010100000001011001101011100",
      "101010001010001110111011000010010111001111001",
      "000011110100011000001000100111001010110101100",
      "001001011010000011001100001110100100100110001",
      "100011101011001011010111010110010010001000111",
      "100010010110100011111010010000100001000001100",
      "000010111000001010100111100101111010111110011",
      "011110000000001101100101000101001111111111000",
      "100110101011000110101111111101110000111110011",
      "000000001001010101111000111111010100100010110",
      "111111100001010000111010110111100100101010110",
      "100000100101110101111000111110111000100011111",
      "101110100111001000001111100101011101111110111",
      "101110101011100011010111000001001110101011010",
      "101110101110010110100001101001000011100000001",
      "100000101000101011010001000110010100011000001",
      "111111101001110001000001010010100001111110100",
    ],
  },
];

const toMatrix = (rows: readonly string[]): boolean[][] => rows.map((r) => [...r].map((c) => c === "1"));
const toRows = (modules: readonly (readonly boolean[])[]): string[] => modules.map((r) => r.map((d) => (d ? "1" : "0")).join(""));

/** The modules that hold no data: finders with separators, timing, alignment, format and version areas. */
function functionMap(version: number): boolean[][] {
  const size = version * 4 + 17;
  const map = Array.from({ length: size }, () => Array.from({ length: size }, () => false));
  const mark = (x: number, y: number): void => {
    const row = map[y];
    if (row !== undefined && x >= 0 && x < size) row[x] = true;
  };
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) mark(i, j); // top left, with its format bits
  for (let i = 0; i < 8; i++) for (let j = 0; j < 9; j++) mark(size - 8 + i, j); // top right
  for (let i = 0; i < 9; i++) for (let j = 0; j < 8; j++) mark(i, size - 8 + j); // bottom left (dark module)
  for (let i = 0; i < size; i++) {
    mark(6, i);
    mark(i, 6);
  }
  const align = alignmentPositions(version);
  const n = align.length;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark((align[i] ?? 0) + dx, (align[j] ?? 0) + dy);
    }
  }
  if (version >= 7) {
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        mark(size - 11 + j, i);
        mark(i, size - 11 + j);
      }
    }
  }
  return map;
}

/** Decodes a byte-mode symbol (no error correction: the vectors are clean). */
function decode(modules: readonly (readonly boolean[])[]): { text: string; ecl: QrEcl; mask: number; version: number } {
  const size = modules.length;
  const version = (size - 17) / 4;
  assert.ok(Number.isInteger(version) && version >= 1 && version <= 40, `size ${size}`);
  const dark = (x: number, y: number): boolean => modules[y]?.[x] ?? false;
  // The first copy of the format bits, around the top-left finder.
  const spots: Array<[number, number]> = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const format = spots.reduce((acc, [x, y], i) => acc | ((dark(x, y) ? 1 : 0) << i), 0);
  const data = (format ^ 0x5412) >>> 10;
  const ecl: QrEcl = data >>> 3 === 1 ? "L" : "M";
  const mask = data & 7;
  assert.equal(formatBits(ecl, mask), format, "the format bits are BCH-valid");
  const fixed = functionMap(version);
  const bits: number[] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (fixed[y]?.[x]) continue;
        bits.push(dark(x, y) !== maskBit(mask, x, y) ? 1 : 0);
      }
    }
  }
  const { numBlocks, eccLen, rawCodewords } = blockLayout(version, ecl);
  const codewords: number[] = [];
  for (let i = 0; i + 8 <= bits.length && codewords.length < rawCodewords; i += 8) codewords.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  const numShort = numBlocks - (rawCodewords % numBlocks);
  const shortData = Math.floor(rawCodewords / numBlocks) - eccLen;
  const blocks: number[][] = Array.from({ length: numBlocks }, () => []);
  let k = 0;
  for (let i = 0; i <= shortData; i++) {
    for (let b = 0; b < numBlocks; b++) {
      if (i === shortData && b < numShort) continue;
      blocks[b]?.push(codewords[k++] ?? 0);
    }
  }
  const stream = blocks.flat();
  const read = (() => {
    let pos = 0;
    return (len: number): number => {
      let v = 0;
      for (let i = 0; i < len; i++, pos++) v = (v << 1) | (((stream[pos >>> 3] ?? 0) >>> (7 - (pos & 7))) & 1);
      return v;
    };
  })();
  assert.equal(read(4), 0b0100, "byte mode");
  const length = read(version < 10 ? 8 : 16);
  const bytes = Uint8Array.from({ length }, () => read(8));
  return { text: new TextDecoder().decode(bytes), ecl, mask, version };
}

test("the decoder reads every libqrencode vector back to its text", () => {
  for (const v of VECTORS) {
    const got = decode(toMatrix(v.rows));
    assert.equal(got.text, v.text);
    assert.equal(got.ecl, v.ecl);
  }
});

test("the encoder draws the same matrix as libqrencode with the same mask (versions 1, 4 and 7)", () => {
  for (const v of VECTORS) {
    const { mask, version } = decode(toMatrix(v.rows));
    const code = encodeQr(v.text, { ecl: v.ecl, mask });
    assert.equal(code.version, version);
    assert.deepEqual(toRows(code.modules), [...v.rows], v.text);
  }
});

test("with its own mask choice, the encoder's output decodes back, from short codes to long UTF-8 text", () => {
  const texts = [
    "a",
    "https://incidentlab.netlify.app/#/join/5H9Z8-PKXGY",
    "x".repeat(150),
    `שלום עולם https://example.org/${"a".repeat(300)}`,
    "0123456789".repeat(60),
  ];
  for (const ecl of ["L", "M"] as const) {
    for (const text of texts) {
      const code = encodeQr(text, { ecl });
      assert.equal(code.size, code.version * 4 + 17);
      assert.ok(code.mask >= 0 && code.mask < 8);
      assert.equal(decode(code.modules).text, text, `${ecl} ${text.slice(0, 20)}`);
    }
  }
});

test("too long for version 40 is a RangeError", () => {
  assert.throws(() => encodeQr("x".repeat(3000), { ecl: "M" }), RangeError);
});
