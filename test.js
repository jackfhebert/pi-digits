// Checks the compiled engine, the layout and the search. Run: node test.js
'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const site = path.join(__dirname, 'site');
const { Digits, Search } = require('./site/search.js');
globalThis.CELL_W = 0.6;
const { Layout } = require('./site/layout.js');
const PiEngine = require('./site/pi.js');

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

const load = () => PiEngine({ wasmBinary: fs.readFileSync(path.join(site, 'pi.wasm')) });
const compute = (engine, places) => {
  const at = engine._pi_digits(places) >>> 0;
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
  console.log('Digits: ok');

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

  for (const aspect of [0.55, 1, 1.8, 3.5]) {
    const layout = new Layout(aspect);
    layout.grow(2e8);
    assert(layout.strips.length <= 64, 'too many strips for the graphics code');
    for (let i = 0; i < 2e8; i = Math.ceil(i * 1.01 + 1)) {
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
