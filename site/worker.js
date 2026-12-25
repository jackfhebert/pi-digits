// Runs the engine in the background and sends digits over in batches.
// Each batch doubles the total. The page asks for the next one when it needs
// it, until `limit` is reached or memory runs out.
'use strict';
importScripts('engine.js');

const ready = NumberEngine();
let done = 0; // decimal places sent so far

self.onmessage = async ({ data: { which, limit } }) => {
  try {
    const engine = await ready;
    if (done >= limit) { postMessage({ end: 'limit' }); return; }
    const start = performance.now();
    const places = Math.min(done ? done * 2 : 1000, limit);
    const at = engine._number_digits(which, places) >>> 0;
    const from = done ? done + 1 : 0; // the first batch includes the whole part
    const digits = engine.HEAPU8.slice(at + from, at + places + 1);
    for (let i = 0; i < digits.length; i++) digits[i] -= 48;
    done = places;
    postMessage({ digits, ms: performance.now() - start }, [digits.buffer]);
  } catch (error) {
    postMessage({ end: done ? 'memory' : 'failed', detail: String(error) });
  }
};
