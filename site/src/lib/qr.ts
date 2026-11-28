// A minimal QR code encoder (#230): byte mode, error correction L or M, versions 1-40, the standard mask
// penalty. Dependency-free and DOM-free, so the join link's QR code is drawn in the page with no external service
// and the encoder is unit tested (qr.test.ts decodes known vectors). The algorithm follows ISO/IEC 18004 as laid
// out by Project Nayuki's reference encoder (MIT): data codewords, Reed-Solomon blocks, interleaving, function
// patterns, then the mask with the lowest penalty.

export type QrEcl = "L" | "M";
export type QrCode = {
  readonly version: number;
  /** modules per side (17 + 4 * version), without the quiet zone */
  readonly size: number;
  readonly mask: number;
  /** `modules[y][x]`: true = dark */
  readonly modules: readonly (readonly boolean[])[];
};

// Per version (index 1-40): error correction codewords per block, and the number of blocks.
const ECC_PER_BLOCK: Readonly<Record<QrEcl, readonly number[]>> = {
  L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
};
const NUM_BLOCKS: Readonly<Record<QrEcl, readonly number[]>> = {
  L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
};
/** The two format bits of each level (ISO/IEC 18004 table 12). */
const ECL_BITS: Readonly<Record<QrEcl, number>> = { L: 1, M: 0 };

const at = (list: readonly number[], i: number): number => {
  const v = list[i];
  if (v === undefined) throw new RangeError(`no table entry ${i}`);
  return v;
};

/** Data modules of a version (everything but the function patterns and the format and version areas). */
export function rawDataModules(version: number): number {
  let result = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const numAlign = Math.floor(version / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (version >= 7) result -= 36;
  }
  return result;
}

/** How a version's codewords split into Reed-Solomon blocks (a decoder needs the same layout). */
export function blockLayout(version: number, ecl: QrEcl): { numBlocks: number; eccLen: number; rawCodewords: number } {
  return { numBlocks: at(NUM_BLOCKS[ecl], version), eccLen: at(ECC_PER_BLOCK[ecl], version), rawCodewords: Math.floor(rawDataModules(version) / 8) };
}

const dataCodewords = (version: number, ecl: QrEcl): number =>
  Math.floor(rawDataModules(version) / 8) - at(ECC_PER_BLOCK[ecl], version) * at(NUM_BLOCKS[ecl], version);

/* ---------- Reed-Solomon over GF(2^8), polynomial 0x11D ---------- */

function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

function rsDivisor(degree: number): number[] {
  const result: number[] = Array.from({ length: degree }, () => 0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMul(result[j] ?? 0, root);
      if (j + 1 < result.length) result[j] = (result[j] ?? 0) ^ (result[j + 1] ?? 0);
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function rsRemainder(data: readonly number[], divisor: readonly number[]): number[] {
  const result: number[] = divisor.map(() => 0);
  for (const b of data) {
    const factor = b ^ (result.shift() ?? 0);
    result.push(0);
    divisor.forEach((coef, i) => {
      result[i] = (result[i] ?? 0) ^ gfMul(coef, factor);
    });
  }
  return result;
}

/* ---------- codewords ---------- */

/** The data codewords: byte mode, the length, the bytes, the terminator and the pad bytes. */
function dataBytes(bytes: Uint8Array, version: number, ecl: QrEcl): number[] {
  const bits: number[] = [];
  const push = (value: number, len: number): void => {
    for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  const capacity = dataCodewords(version, ecl) * 8;
  push(0, Math.min(4, capacity - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((acc, bit) => (acc << 1) | bit, 0));
  return out;
}

/** Splits the data into blocks, adds each block's error correction and interleaves them. */
function withEcc(data: readonly number[], version: number, ecl: QrEcl): number[] {
  const numBlocks = at(NUM_BLOCKS[ecl], version);
  const eccLen = at(ECC_PER_BLOCK[ecl], version);
  const raw = Math.floor(rawDataModules(version) / 8);
  const numShort = numBlocks - (raw % numBlocks);
  const shortLen = Math.floor(raw / numBlocks);
  const divisor = rsDivisor(eccLen);
  const blocks: number[][] = [];
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
    k += dat.length;
    const ecc = rsRemainder(dat, divisor);
    if (i < numShort) dat.push(0);
    blocks.push([...dat, ...ecc]);
  }
  const out: number[] = [];
  const len = blocks[0]?.length ?? 0;
  for (let i = 0; i < len; i++) {
    blocks.forEach((block, j) => {
      // the padding byte of the short blocks is not part of the stream
      if (i !== shortLen - eccLen || j >= numShort) out.push(block[i] ?? 0);
    });
  }
  return out;
}

/* ---------- the matrix ---------- */

const bit = (x: number, i: number): boolean => ((x >>> i) & 1) !== 0;

export function alignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const size = version * 4 + 17;
  const numAlign = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + numAlign * 3 + 5) / (numAlign * 4 - 4)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
  return result;
}

/** The 15 format bits (level and mask, BCH-coded and masked) as placed in the symbol. */
export function formatBits(ecl: QrEcl, mask: number): number {
  const data = (ECL_BITS[ecl] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

class Matrix {
  readonly size: number;
  readonly dark: boolean[][];
  readonly fixed: boolean[][];
  readonly version: number;
  constructor(version: number) {
    this.version = version;
    this.size = version * 4 + 17;
    this.dark = Array.from({ length: this.size }, () => Array.from({ length: this.size }, () => false));
    this.fixed = Array.from({ length: this.size }, () => Array.from({ length: this.size }, () => false));
  }
  get(x: number, y: number): boolean {
    return this.dark[y]?.[x] ?? false;
  }
  setFunction(x: number, y: number, dark: boolean): void {
    const row = this.dark[y];
    const fixedRow = this.fixed[y];
    if (row === undefined || fixedRow === undefined) return;
    row[x] = dark;
    fixedRow[x] = true;
  }
  isFunction(x: number, y: number): boolean {
    return this.fixed[y]?.[x] ?? true;
  }
  flip(x: number, y: number): void {
    const row = this.dark[y];
    if (row !== undefined) row[x] = !row[x];
  }
  set(x: number, y: number, dark: boolean): void {
    const row = this.dark[y];
    if (row !== undefined) row[x] = dark;
  }
}

function drawFunctionPatterns(m: Matrix, ecl: QrEcl): void {
  const { size } = m;
  for (let i = 0; i < size; i++) {
    m.setFunction(6, i, i % 2 === 0);
    m.setFunction(i, 6, i % 2 === 0);
  }
  const finder = (cx: number, cy: number): void => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) m.setFunction(x, y, dist !== 2 && dist !== 4);
      }
    }
  };
  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);
  const align = alignmentPositions(m.version);
  const n = align.length;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      const cx = align[i] ?? 0;
      const cy = align[j] ?? 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) m.setFunction(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  drawFormat(m, ecl, 0); // reserves the format area; drawn for real once the mask is chosen
  if (m.version >= 7) {
    let rem = m.version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (m.version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      m.setFunction(a, b, bit(bits, i));
      m.setFunction(b, a, bit(bits, i));
    }
  }
}

function drawFormat(m: Matrix, ecl: QrEcl, mask: number): void {
  const bits = formatBits(ecl, mask);
  const { size } = m;
  for (let i = 0; i <= 5; i++) m.setFunction(8, i, bit(bits, i));
  m.setFunction(8, 7, bit(bits, 6));
  m.setFunction(8, 8, bit(bits, 7));
  m.setFunction(7, 8, bit(bits, 8));
  for (let i = 9; i < 15; i++) m.setFunction(14 - i, 8, bit(bits, i));
  for (let i = 0; i < 8; i++) m.setFunction(size - 1 - i, 8, bit(bits, i));
  for (let i = 8; i < 15; i++) m.setFunction(8, size - 15 + i, bit(bits, i));
  m.setFunction(8, size - 8, true); // the dark module
}

/** Places the codewords in the zig-zag order: two-module columns from the right, skipping the timing column. */
function drawCodewords(m: Matrix, data: readonly number[]): void {
  const { size } = m;
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!m.isFunction(x, y) && i < data.length * 8) {
          m.set(x, y, bit(data[i >>> 3] ?? 0, 7 - (i & 7)));
          i++;
        }
      }
    }
  }
}

/** Mask pattern `mask` at module (x, y): true = invert. */
export function maskBit(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0:
      return (x + y) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (x + y) % 3 === 0;
    case 4:
      return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function applyMask(m: Matrix, mask: number): void {
  for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (!m.isFunction(x, y) && maskBit(mask, x, y)) m.flip(x, y);
}

/* ---------- the penalty (ISO/IEC 18004 7.8.3) ---------- */

function penalty(m: Matrix): number {
  const { size } = m;
  let result = 0;
  const addHistory = (len: number, history: number[]): void => {
    history.pop();
    history.unshift(history[0] === 0 ? len + size : len);
  };
  const countPatterns = (h: readonly number[]): number => {
    const n = h[1] ?? 0;
    const core = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n;
    return (core && (h[0] ?? 0) >= n * 4 && (h[6] ?? 0) >= n ? 1 : 0) + (core && (h[6] ?? 0) >= n * 4 && (h[0] ?? 0) >= n ? 1 : 0);
  };
  const terminate = (color: boolean, len: number, history: number[]): number => {
    let run = len;
    if (color) {
      addHistory(run, history);
      run = 0;
    }
    addHistory(run + size, history);
    return countPatterns(history);
  };
  for (const vertical of [false, true]) {
    for (let a = 0; a < size; a++) {
      let color = false;
      let run = 0;
      const history = [0, 0, 0, 0, 0, 0, 0];
      for (let b = 0; b < size; b++) {
        const dark = vertical ? m.get(a, b) : m.get(b, a);
        if (dark === color) {
          run++;
          if (run === 5) result += 3;
          else if (run > 5) result++;
        } else {
          addHistory(run, history);
          if (!color) result += countPatterns(history) * 40;
          color = dark;
          run = 1;
        }
      }
      result += terminate(color, run, history) * 40;
    }
  }
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = m.get(x, y);
      if (c === m.get(x + 1, y) && c === m.get(x, y + 1) && c === m.get(x + 1, y + 1)) result += 3;
    }
  }
  let dark = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (m.get(x, y)) dark++;
  const total = size * size;
  result += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return result;
}

/* ---------- the encoder ---------- */

/**
 * Encodes `text` (UTF-8, byte mode) at the smallest version that holds it. `mask` forces a mask pattern (tests);
 * by default the one with the lowest penalty wins. Throws a RangeError when the text is too long for version 40.
 */
export function encodeQr(text: string, options: { ecl?: QrEcl; mask?: number } = {}): QrCode {
  const ecl = options.ecl ?? "M";
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  for (; version <= 40; version++) {
    const needBits = 4 + (version < 10 ? 8 : 16) + bytes.length * 8;
    if (needBits <= dataCodewords(version, ecl) * 8 && bytes.length < (version < 10 ? 256 : 65536)) break;
  }
  if (version > 40) throw new RangeError("text too long for a QR code");
  const m = new Matrix(version);
  drawFunctionPatterns(m, ecl);
  drawCodewords(m, withEcc(dataBytes(bytes, version, ecl), version, ecl));
  let mask = options.mask ?? -1;
  if (mask < 0) {
    let best = Number.POSITIVE_INFINITY;
    for (let k = 0; k < 8; k++) {
      applyMask(m, k);
      drawFormat(m, ecl, k);
      const score = penalty(m);
      if (score < best) {
        best = score;
        mask = k;
      }
      applyMask(m, k);
    }
  }
  applyMask(m, mask);
  drawFormat(m, ecl, mask);
  return { version, size: m.size, mask, modules: m.dark.map((row) => [...row]) };
}

/** An SVG path (one `M x y h1 v1 h-1 z` square per dark module), offset by the quiet zone. */
export function qrPath(code: QrCode, quiet = 4): string {
  const parts: string[] = [];
  code.modules.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) parts.push(`M${x + quiet} ${y + quiet}h1v1h-1z`);
    });
  });
  return parts.join("");
}
