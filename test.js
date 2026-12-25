// Checks the compiled engine, the layout and the search. Run: node test.js
'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const site = path.join(__dirname, 'site');
const { Digits, Search } = require('./site/search.js');
globalThis.CELL_W = 0.6;
const { Layout, Taper } = require('./site/layout.js');
const NumberEngine = require('./site/engine.js');

// Machin's formula: slow, but shares no code with the engine.
function machin(places) {
  const one = 10n ** BigInt(places + 10);
  const arctanInverse = x => {
    let term = one / x, sum = term;
    for (let k = 3n, sign = -1n; term; k += 2n, sign = -sign) {
      term /= x * x;
      sum += sign * (term / k);
    }
    return sum;
  };
  return (4n * (4n * arctanInverse(5n) - arctanInverse(239n))).toString().slice(0, places + 1);
}

const load = () => NumberEngine({ wasmBinary: fs.readFileSync(path.join(site, 'engine.wasm')) });
const compute = (engine, places, which = 0) => {
  const at = engine._number_digits(which, places) >>> 0;
  return Buffer.from(engine.HEAPU8.subarray(at, at + places + 1)).toString();
};

async function main() {
  const staged = await load();
  let pi = '';
  for (let places = 1000; places < 1e6; places *= 2) {
    const next = compute(staged, places);
    assert(next.startsWith(pi), `batch of ${places} changed earlier digits`);
    pi = next;
  }
  pi = compute(staged, 1e6);
  assert.equal(pi.length, 1e6 + 1);
  assert.equal(pi, compute(await load(), 1e6), 'batches disagree with one pass');
  assert.equal(pi.slice(0, 10001), machin(10000), 'disagrees with Machin');
  assert.equal(pi.indexOf('999999'), 762, 'six 9s start at digit 762');
  assert.equal(pi.slice(-10), '5779458151', 'published last digits of the first million');
  console.log('Pi: ok');

  // The other numbers, each checked by a simpler route, in two batches.
  const n = 50000, one = 10n ** BigInt(n);
  const got = [];
  for (let which = 1; which <= 6; which++) {
    const engine = await load();
    const early = compute(engine, n / 2, which);
    got[which] = compute(engine, n, which);
    assert.equal(got[which].length, n + 1);
    assert(got[which].startsWith(early), `number ${which}: batches disagree`);
  }
  let term = one * 10n ** 10n, e = 0n;
  for (let k = 1n; term; k++) { e += term; term /= k; }
  assert.equal(got[1], (e / 10n ** 10n).toString(), 'e');
  const isRoot = (r, square) => r * r <= square && (r + 1n) ** 2n > square;
  assert(isRoot(BigInt(got[2]), 2n * one * one), 'square root of 2');
  const twice = 2n * BigInt(got[3]) - one; // sqrt 5, give or take one rounding
  assert(isRoot(twice, 5n * one * one) || isRoot(twice + 1n, 5n * one * one), 'golden ratio');
  assert.equal(got[4], (22n * one / 7n).toString(), '22/7');
  let gaps = '0';
  for (let k = 1; gaps.length <= n; k++) gaps += '1' + '0'.repeat(k);
  assert.equal(got[5], gaps.slice(0, n + 1), 'growing gaps');
  let count = '0';
  for (let k = 1; count.length <= n; k++) count += k;
  assert.equal(got[6], count.slice(0, n + 1), 'counting number');
  console.log('Other numbers: ok');

  const digits = new Digits(), search = new Search(digits);
  digits.add(Uint8Array.from(pi, Number));
  const naive = q => {
    const out = [];
    for (let i = pi.indexOf(q); i >= 0; i = pi.indexOf(q, i + 1)) out.push(i);
    return out;
  };
  const found = () => Array.from({ length: search.count }, (_, k) => search.hit(k));
  // Typed one digit at a time, with digits still streaming in.
  let shown = 0;
  for (const q of ['3', '31', '314', '3141', '7', '72', '726', '7264', '99', '999', '26535']) {
    search.set(q);
    for (let n = 0; n < 3; n++) search.scan(shown = Math.min(pi.length, shown + 30011), 20000);
    while (!search.scan(shown, 20000));
    assert.deepEqual(found(), naive(q).filter(i => i + q.length <= shown), `search for ${q}`);
  }
  console.log('Search: ok');

  for (const [w, h] of [[358, 540], [1408, 744], [2528, 1300], [1000, 300]]) {
    const taper = new Taper(w, h);
    assert(taper.height < h * 0.75, 'taper leaves too little room');
    let next = 0;
    for (const row of taper.rows) { assert.equal(row.start, next); next += row.count; }
    assert.equal(next, taper.count);
    const layout = new Layout({ width: w, height: h - taper.height, size: 12, start: next });
    layout.fit(2e8);
    assert(layout.place(2e8 - 1).row * layout.scale < h, 'digits run off the screen');
    for (let i = next; i < 2e8; i = Math.ceil(i * 1.01 + 1)) {
      const { col, row } = layout.place(i);
      assert.equal(layout.digitAt(col, row), i);
    }
  }
  console.log('Layout: ok');

  // Running out of memory must raise an error the worker can catch.
  const engine = await load();
  const grow = WebAssembly.Memory.prototype.grow;
  WebAssembly.Memory.prototype.grow = () => { throw new RangeError('full'); };
  assert.throws(() => compute(engine, 4e6));
  WebAssembly.Memory.prototype.grow = grow;
  console.log('Out of memory: ok');
}
main().catch(error => { console.error(error.message); process.exit(1); });
