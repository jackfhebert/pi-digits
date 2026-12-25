// Where each digit sits.
//
// Taper: the first digits stay at the top of the screen for good, huge at first
// and smaller on each row, so they can be read and learned. The last rows are
// too small to read, and ease into the dots below.
//
// Layout: every digit after that carries on in rows of the same full width.
// When the rows reach the bottom of the screen the digits get a little smaller
// and re-wrap, so the block always spans the whole width.
'use strict';

const CELL_W = 0.6; // a digit's width, where its height is 1

class Taper {
  // `advance` is how wide a character is, where the font size is 1.
  constructor(width, height, advance = 0.6) {
    const SHRINK = 0.74, LINE = 1.1, SHARE = 0.66, SMALLEST = 3, READABLE = 12;
    let size = Math.min(height * SHARE * (1 - SHRINK) / LINE, width / (7 * advance));
    this.rows = [];
    this.count = 0;    // digits in the taper
    this.readable = 0; // how many of those are big enough to read
    this.height = 0;
    while (size >= SMALLEST || !this.rows.length) {
      const chars = Math.floor(width / (size * advance) + 1e-6);
      const font = width / (chars * advance); // fill the row exactly
      const line = Math.round(font * LINE);   // whole pixels, since iPhones round them
      // The first row gives up one place to the decimal point.
      const count = chars - (this.rows.length ? 0 : 1);
      this.rows.push({ start: this.count, count, font, chars, top: this.height, line });
      this.count += count;
      if (font >= READABLE) this.readable = this.count;
      this.height += line;
      size *= SHRINK;
    }
  }
}

class Layout {
  // width and height: the space to fill, in pixels. size: the height of a digit
  // to begin with. start: the first digit after the taper.
  constructor({ width, height, size, start }) {
    Object.assign(this, { width, height, start });
    this.cols = Math.floor(width / (size * CELL_W));
  }

  // Pixels per digit height when the rows span the full width.
  get scale() { return this.width / (this.cols * CELL_W); }

  // Shrink until n digits fit.
  fit(n) {
    while (Math.ceil((n - this.start) / this.cols) * this.scale > this.height) {
      this.cols = Math.ceil(this.cols * 1.1);
    }
  }

  // Column and row of digit i.
  place(i) {
    const n = i - this.start;
    return { col: n % this.cols, row: Math.floor(n / this.cols) };
  }

  // Digit at a column and row, or -1.
  digitAt(col, row) {
    if (col < 0 || col >= this.cols || row < 0) return -1;
    return this.start + row * this.cols + col;
  }
}

if (typeof module !== 'undefined') module.exports = { Layout, Taper };
