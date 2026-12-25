globalThis.Doorprize = globalThis.Doorprize || {};

(function () {
  const MAX_NUMBER = 999999;
  const MIN_REELS = 3;
  const UINT32_SPAN = 2 ** 32;
  const DIGITS = /^\d+$/;
  // Spaces around a dash belong to the range, but a line break always separates,
  // so a half-typed "5-" at the end of a line cannot swallow the next number.
  const TOKEN = /(?:[^\s,;\-\u2013\u2014]|[^\S\r\n]*[-\u2013\u2014][^\S\r\n]*)+/g;
  const ENTRY = /^(\d+)(?:\s*[-\u2013\u2014]\s*(\d+))?$/;
  // Zero-width characters and direction marks, which travel along with text copied from
  // a chat. Nobody can see them in a field, so nobody could correct them. The soft hyphen
  // is left out: it may stand for the dash of a range, so it has to stay unreadable.
  const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

  const visibleText = (text) => String(text).replace(INVISIBLE, '');

  function validateRange(startText, endText) {
    const startDigits = visibleText(startText).trim();
    const endDigits = visibleText(endText).trim();
    const start = Number(startDigits);
    const end = Number(endDigits);
    let error = null;
    if (!DIGITS.test(startDigits)) error = 'start-invalid';
    else if (!DIGITS.test(endDigits)) error = 'end-invalid';
    else if (start > MAX_NUMBER) error = 'start-too-large';
    else if (end > MAX_NUMBER) error = 'end-too-large';
    else if (start >= end) error = 'not-ascending';
    return error
      ? { ok: false, start: null, end: null, error }
      : { ok: true, start, end, error };
  }

  function mergeRanges(ranges) {
    const merged = [];
    for (const [from, to] of [...ranges].sort((a, b) => a[0] - b[0])) {
      const last = merged[merged.length - 1];
      if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to);
      else merged.push([from, to]);
    }
    return merged;
  }

  // Huge values are legal and have no effect, but beyond the safe integer range
  // they would print in exponent notation and fail to parse again.
  function toBound(digits) {
    return Math.min(Number(digits), Number.MAX_SAFE_INTEGER);
  }

  function parseExclusions(text) {
    const ranges = [];
    const invalid = [];
    for (const match of visibleText(text).match(TOKEN) || []) {
      const token = match.trim();
      const entry = ENTRY.exec(token);
      if (!entry) {
        invalid.push(token);
        continue;
      }
      const first = toBound(entry[1]);
      const second = entry[2] === undefined ? first : toBound(entry[2]);
      ranges.push([Math.min(first, second), Math.max(first, second)]);
    }
    return { ranges: mergeRanges(ranges), invalid };
  }

  function formatExclusions(ranges) {
    return ranges.map(([from, to]) => (from === to ? String(from) : `${from}-${to}`)).join(', ');
  }

  function addExclusion(ranges, number) {
    return mergeRanges([...ranges, [number, number]]);
  }

  function countEligible(start, end, ranges) {
    let count = end - start + 1;
    for (const [from, to] of ranges) {
      count -= Math.max(0, Math.min(to, end) - Math.max(from, start) + 1);
    }
    return count;
  }

  // Values in the incomplete last block of the 32-bit span are redrawn, because
  // reducing them would favour the lowest indexes.
  function uniformIndex(size, fillRandom) {
    const limit = UINT32_SPAN - (UINT32_SPAN % size);
    const buffer = new Uint32Array(1);
    do {
      fillRandom(buffer);
    } while (buffer[0] >= limit);
    return buffer[0] % size;
  }

  function fillFromCrypto(buffer) {
    globalThis.crypto.getRandomValues(buffer);
  }

  // Walks the canonical ranges so large pools never have to be materialised.
  function eligibleAt(index, start, ranges) {
    let number = start + index;
    for (const [from, to] of ranges) {
      if (to < start) continue;
      const firstExcluded = Math.max(from, start);
      if (number < firstExcluded) break;
      number += to - firstExcluded + 1;
    }
    return number;
  }

  /** `ranges` must be canonical, as returned by parseExclusions or addExclusion. */
  function drawNumber(start, end, ranges, fillRandom = fillFromCrypto) {
    const size = countEligible(start, end, ranges);
    if (size <= 0) return null;
    return eligibleAt(uniformIndex(size, fillRandom), start, ranges);
  }

  function reelCount(end) {
    return Math.max(MIN_REELS, String(end).length);
  }

  function padNumber(number, reels) {
    return String(number).padStart(reels, '0');
  }

  globalThis.Doorprize.numbers = {
    MAX_NUMBER,
    validateRange,
    parseExclusions,
    formatExclusions,
    addExclusion,
    countEligible,
    drawNumber,
    reelCount,
    padNumber,
  };
})();
