// Where each digit sits on the plane.
//
// The first digits are plain text that re-wraps to fill the screen. After that
// every digit has a permanent spot, so matches stay put as the view pulls back.
// New digits go into strips added to the right side or the bottom, whichever
// keeps the whole picture closest to the shape of the screen.
'use strict';

const CELL_W = 0.6; // a digit's width, where its height is 1

class Layout {
  constructor(aspect) {
    this.aspect = aspect / CELL_W; // columns per row that would match the screen
    const cols = Math.ceil(Math.sqrt(1200 * this.aspect));
    const rows = Math.ceil(1200 / cols);
    this.base = { x: 0, y: 0, w: cols, h: rows, start: 0 };
    this.strips = [this.base];
    this.total = cols * rows; // digits the strips have room for
    this.w = cols;
    this.h = rows;
  }

  // Make room for n digits.
  grow(n) {
    if (n <= this.base.w * this.base.h) {
      const fit = Math.max(6, Math.ceil(Math.sqrt(n * this.aspect)));
      this.strips = [{ ...this.base, w: Math.min(this.base.w, fit), h: 1e6 }];
      return;
    }
    if (this.strips[0] !== this.base) this.strips[0] = this.base;
    while (this.total < n) {
      const right = this.w / this.h < this.aspect;
      const strip = right
        ? { x: this.w, y: 0, w: Math.ceil(this.w * 0.4), h: this.h, start: this.total }
        : { x: 0, y: this.h, w: this.w, h: Math.ceil(this.h * 0.4), start: this.total };
      if (right) this.w += strip.w; else this.h += strip.h;
      this.total += strip.w * strip.h;
      this.strips.push(strip);
    }
  }

  // Size of the area that n digits cover, in columns and rows.
  bounds(n) {
    let w = 0, h = 0;
    for (const s of this.strips) {
      if (s.start >= n) break;
      w = Math.max(w, s.x + s.w);
      h = Math.max(h, s.y + Math.min(s.h, Math.ceil((n - s.start) / s.w)));
    }
    return { w, h };
  }

  // Column and row of digit i.
  place(i) {
    let s = this.strips[0];
    for (const t of this.strips) if (t.start <= i) s = t;
    const n = i - s.start;
    return { col: s.x + n % s.w, row: s.y + Math.floor(n / s.w) };
  }

  // Digit at a column and row, or -1.
  digitAt(col, row) {
    for (const s of this.strips) {
      if (col >= s.x && col < s.x + s.w && row >= s.y && row < s.y + s.h) {
        return s.start + (row - s.y) * s.w + (col - s.x);
      }
    }
    return -1;
  }
}

if (typeof module !== 'undefined') module.exports = { Layout };
