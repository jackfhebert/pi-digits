// Runs the pi engine in the background and sends digits over in batches.
// Each batch doubles the total, until `limit` or until memory runs out.
'use strict';
importScripts('pi.js');

self.onmessage = async ({ data: { limit } }) => {
  let done = 0; // decimal places sent so far
  try {
    const engine = await PiEngine();
    while (done < limit) {
      const start = performance.now();
      const places = Math.min(done ? done * 2 : 1000, limit);
      const at = engine._pi_digits(places) >>> 0;
      const from = done ? done + 1 : 0; // the first batch includes the 3
      const digits = engine.HEAPU8.slice(at + from, at + places + 1);
      for (let i = 0; i < digits.length; i++) digits[i] -= 48;
      done = places;
      postMessage({ digits, ms: performance.now() - start }, [digits.buffer]);
    }
    postMessage({ end: 'limit' });
  } catch (error) {
    postMessage({ end: done ? 'memory' : 'failed', detail: String(error) });
  }
};
