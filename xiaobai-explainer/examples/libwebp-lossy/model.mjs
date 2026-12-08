// The numbers the figures show, each one ported from libwebp at a cited line.
// Nothing here is invented: change a constant and the readout no longer matches the source.

// src/enc/quant_enc.c:137-157
// src/enc/quant_enc.c:137, 128 values
export const kDcTable = [
  4, 5, 6, 7, 8, 9, 10, 10, 11, 12, 13, 14, 15, 16, 17, 17,
  18, 19, 20, 20, 21, 21, 22, 22, 23, 23, 24, 25, 25, 26, 27, 28,
  29, 30, 31, 32, 33, 34, 35, 36, 37, 37, 38, 39, 40, 41, 42, 43,
  44, 45, 46, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58,
  59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74,
  75, 76, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89,
  91, 93, 95, 96, 98, 100, 101, 102, 104, 106, 108, 110, 112, 114, 116, 118,
  122, 124, 126, 128, 130, 132, 134, 136, 138, 140, 143, 145, 148, 151, 154, 157,
];
// src/enc/quant_enc.c:148, 128 values
export const kAcTable = [
  4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
  20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35,
  36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51,
  52, 53, 54, 55, 56, 57, 58, 60, 62, 64, 66, 68, 70, 72, 74, 76,
  78, 80, 82, 84, 86, 88, 90, 92, 94, 96, 98, 100, 102, 104, 106, 108,
  110, 112, 114, 116, 119, 122, 125, 128, 131, 134, 137, 140, 143, 146, 149, 152,
  155, 158, 161, 164, 167, 170, 173, 177, 181, 185, 189, 193, 197, 201, 205, 209,
  213, 217, 221, 225, 229, 234, 239, 245, 249, 254, 259, 264, 269, 274, 279, 284,
];

// src/enc/quant_enc.c:170-173, first row: luma DC and AC rounding biases
export const kBiasLumaDc = 96;

// src/enc/vp8i_enc.h:115-121
export const QFIX = 17;
export const biasOf = (b) => b << (QFIX - 8);
export const quantDiv = (n, iQ, B) => (n * iQ + B) >> QFIX;

const clip = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// src/enc/quant_enc.c:302-312, then 378-395 for one segment with no spatial modulation.
export function quantIndex(quality) {
  const c = quality / 100;
  const linear = c < 0.75 ? c * (2 / 3) : 2 * c - 1;
  const base = Math.pow(linear, 1 / 3);
  return clip(Math.trunc(127 * (1 - Math.pow(base, 1))), 0, 127);
}

// src/enc/quant_enc.c:226 (y1.q[0]) and 185-196 (ExpandMatrix, i = 0).
export function dcQuantizer(quality) {
  const q = quantIndex(quality);
  const Q = kDcTable[q];
  const iQ = Math.trunc((1 << QFIX) / Q);
  const B = biasOf(kBiasLumaDc);
  return { q, Q, iQ, B, zthresh: Math.trunc(((1 << QFIX) - 1 - B) / iQ) };
}

// src/dsp/enc.c:681-705, one coefficient, sharpen = 0 as it is for DC (kFreqSharpening[0]).
export function quantize(coeff, m) {
  const value = Math.abs(coeff);
  if (!(value > m.zthresh)) return { level: 0, rebuilt: 0, lost: coeff };
  const level = Math.min(quantDiv(value, m.iQ, m.B), 2047);
  const rebuilt = level * m.Q;
  return { level, rebuilt, lost: coeff - rebuilt };
}

// src/utils/bit_writer_utils.c:89-107
// src/utils/bit_writer_utils.c:89, 128 values
export const kNorm = [
  7, 6, 6, 5, 5, 5, 5, 4, 4, 4, 4, 4, 4, 4, 4, 3,
  3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2,
  2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
  2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1,
  1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
  1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
  1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
  1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0,
];
// src/utils/bit_writer_utils.c:98, 128 values
export const kNewRange = [
  127, 127, 191, 127, 159, 191, 223, 127, 143, 159, 175, 191, 207, 223, 239, 127,
  135, 143, 151, 159, 167, 175, 183, 191, 199, 207, 215, 223, 231, 239, 247, 127,
  131, 135, 139, 143, 147, 151, 155, 159, 163, 167, 171, 175, 179, 183, 187, 191,
  195, 199, 203, 207, 211, 215, 219, 223, 227, 231, 235, 239, 243, 247, 251, 127,
  129, 131, 133, 135, 137, 139, 141, 143, 145, 147, 149, 151, 153, 155, 157, 159,
  161, 163, 165, 167, 169, 171, 173, 175, 177, 179, 181, 183, 185, 187, 189, 191,
  193, 195, 197, 199, 201, 203, 205, 207, 209, 211, 213, 215, 217, 219, 221, 223,
  225, 227, 229, 231, 233, 235, 237, 239, 241, 243, 245, 247, 249, 251, 253, 127,
];

// src/utils/bit_writer_utils.c:109-125 (VP8PutBit) and 163-164 (VP8BitWriterInit).
// The 0xff carry run of Flush() is kept, so the bytes match the C writer.
export class BoolWriter {
  constructor() {
    this.range = 255 - 1;
    this.value = 0;
    this.nbBits = -8;
    this.run = 0;
    this.bytes = [];
    this.shifts = 0;
  }
  flush() {
    const s = 8 + this.nbBits;
    const bits = this.value >> s;
    this.value -= bits << s;
    this.nbBits -= 8;
    if ((bits & 0xff) !== 0xff) {
      if (bits & 0x100) this.adjustCarry();
      for (; this.run > 0; --this.run) this.bytes.push(bits & 0x100 ? 0x00 : 0xff);
      this.bytes.push(bits & 0xff);
    } else {
      this.run++;
    }
  }
  adjustCarry() {
    if (this.bytes.length > 0) this.bytes[this.bytes.length - 1]++;
  }
  put(bit, prob) {
    const split = (this.range * prob) >> 8;
    const before = this.range;
    if (bit) {
      this.value += split + 1;
      this.range -= split + 1;
    } else {
      this.range = split;
    }
    const kept = this.range;
    let shift = 0;
    if (this.range < 127) {
      shift = kNorm[this.range];
      this.range = kNewRange[this.range];
      this.value <<= shift;
      this.nbBits += shift;
      this.shifts += shift;
      if (this.nbBits > 0) this.flush();
    }
    return { split, before, shift, cost: -Math.log2(kept / before) };
  }
}
