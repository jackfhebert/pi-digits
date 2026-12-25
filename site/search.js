// Stores the digits and finds a query in them, a slice at a time so that the
// page never freezes. Digit i is decimal place i, and digit 0 is the whole part.
'use strict';

const PAGE = 1 << 24;  // digits per page of storage
const CHUNK = 1 << 20; // matches per chunk

class Digits {
  constructor() { this.pages = []; this.length = 0; }
  add(bytes) {
    for (let at = 0; at < bytes.length;) {
      const offset = this.length % PAGE;
      if (offset === 0) this.pages.push(new Uint8Array(PAGE));
      const part = bytes.subarray(at, at + PAGE - offset);
      this.pages[this.pages.length - 1].set(part, offset);
      at += part.length;
      this.length += part.length;
    }
  }
  get(i) { return this.pages[Math.floor(i / PAGE)][i % PAGE]; }
  text(a, b) {
    let s = '';
    for (let i = a; i < b; i++) s += this.get(i);
    return s;
  }
}

class Search {
  constructor(digits) {
    this.digits = digits;
    this.chunks = [];
    this.set('');
  }

  set(query) {
    const narrower = this.query && query !== this.query && query.startsWith(this.query);
    const old = { count: this.count, chunks: this.chunks, scanned: this.scanned };
    this.query = query;
    this.wanted = Uint8Array.from(query, Number);
    this.count = 0;
    this.version = (this.version || 0) + 1;
    if (!narrower) { this.scanned = 0; return; }
    // Adding a digit can only remove matches, so just re-check the old ones.
    // Chunks are rewritten in place: matches only ever move earlier.
    this.scanned = Math.max(0, old.scanned - query.length);
    for (let k = 0; k < old.count; k++) {
      const i = old.chunks[k >> 20][k & (CHUNK - 1)];
      if (i >= this.scanned) break;
      if (this.matches(i)) this.push(i);
    }
  }

  push(i) {
    const c = this.count >> 20;
    if (!this.chunks[c]) this.chunks[c] = new Uint32Array(CHUNK);
    this.chunks[c][this.count++ & (CHUNK - 1)] = i;
  }

  hit(k) { return this.chunks[k >> 20][k & (CHUNK - 1)]; }

  // Does the query start at digit i?
  matches(i) {
    const { wanted, digits } = this;
    if (i + wanted.length > digits.length) return false;
    for (let j = 0; j < wanted.length; j++) {
      if (digits.get(i + j) !== wanted[j]) return false;
    }
    return true;
  }

  // Scan up to `budget` more digits. Returns true once caught up with `shown`.
  scan(shown, budget) {
    const { wanted, digits } = this;
    if (!wanted.length) return true;
    const last = shown - wanted.length + 1; // one past the last possible start
    const end = Math.min(last, this.scanned + budget);
    const first = wanted[0];
    let i = this.scanned;
    while (i < end) {
      const page = digits.pages[Math.floor(i / PAGE)];
      const base = i - i % PAGE;
      const stop = Math.min(end, base + PAGE) - base;
      for (let j = i - base; j < stop; j++) {
        if (page[j] === first && this.matches(base + j)) this.push(base + j);
      }
      i = base + stop;
    }
    this.scanned = Math.max(this.scanned, i);
    return this.scanned >= last;
  }

  // Which match starts at digit i? Returns the nearest one at or before it.
  indexOf(i) {
    let lo = 0, hi = this.count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.hit(mid) <= i) lo = mid; else hi = mid - 1;
    }
    return lo;
  }
}

if (typeof module !== 'undefined') module.exports = { Digits, Search };
