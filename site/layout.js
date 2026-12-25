// Where each digit sits.
//
// Taper: the first digits stay at the top of the screen for good, huge at first
// and smaller on each row, so they can be read and learned.
//
// Layout: every digit after that gets a permanent spot on a plane, so matches
// stay put as the view pulls back. New digits go into strips added to the right
// side or the bottom, whichever keeps the picture closest to the space it has.
'use strict';

const CELL_W = 0.6; // a digit's width, where its height is 1

class Taper {
  // `advance` is how wide a character is, where the font size is 1.
  constructor(width, height, advance = 0.6) {
    const SHRINK = 0.68, LINE = 1.1, SHARE = 0.6, SMALLEST = 13;
    let size = Math.min(height * SHARE * (1 - SHRINK) / LINE, width / (7 * advance));
    this.rows = [];
    this.count = 0;  // digits in the taper
    this.height = 0;
    while (size >= SMALLEST || !this.rows.length) {
      const chars = Math.floor(width / (size * advance) + 1e-6);
      const font = width / (chars * advance); // fill the row exactly
      // The first row gives up one place to the decimal point.
      const count = chars - (this.rows.length ? 0 : 1);
      this.rows.push({ start: this.count, count, font, chars, top: this.height, line: font * LINE });
      this.count += count;
      this.height += font * LINE;
      size *= SHRINK;
    }
  }
}

class Layout {
  // cols and rows: the first block. aspect: width over height of the space.
  // start: the first digit on the plane.
  constructor({ cols, rows, aspect, start }) {
    this.aspect = aspect / CELL_W; // columns per row that would match the space
    this.strips = [{ x: 0, y: 0, w: cols, h: rows, start }];
    this.total = start + cols * rows; // every digit up to here has a spot
    this.w = cols;
    this.h = rows;
  }

  // Make room for n digits.
  grow(n) {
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

if (typeof module !== 'undefined') module.exports = { Layout, Taper };
