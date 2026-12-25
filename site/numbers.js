// The numbers on offer, in the order the engine knows them.
'use strict';

const NUMBERS = [
  { label: 'π', title: 'Digits of pi', name: 'pi' },
  { label: 'e', title: 'Digits of e', name: 'e' },
  { label: '√2', title: 'Digits of √2', name: 'the square root of 2' },
  { label: 'φ', title: 'Golden ratio', name: 'the golden ratio' },
  { label: '22/7', title: 'Digits of 22/7', name: '22/7', repeats: true },
  { label: '123…', title: 'Counting number', name: 'the counting number', counts: true },
];

const comma = n => n.toLocaleString('en-US');

function chance(x) {
  if (x >= 10) return 'about ' + comma(Math.round(x));
  if (x >= 1) return 'about ' + x.toFixed(1).replace('.0', '');
  return 'less than 1';
}

// Can this ever appear in 3.142857142857...?
const in22over7 = q => ('3' + '142857'.repeat(5)).includes(q);

// The line of text next to the search box.
function describe({ number, query: q, count, selected, places, finished }) {
  if (!q) {
    if (finished) return `This device made it to ${comma(places)} digits.`;
    if (number.repeats) return '22/7 is close to pi, but its digits repeat 142857 forever.';
    if (number.counts) return 'Every whole number written in a row: 1, 2, 3, 4 and so on.';
    return `Type a birthday or any number to find it in ${number.name}.`;
  }
  if (count) {
    const which = selected >= 0 ? `Match ${comma(selected + 1)} of ${comma(count)}. `
      : `${comma(count)} ${count === 1 ? 'match' : 'matches'}. `;
    return which + `Pure chance would give ${chance(places / 10 ** q.length)}.`;
  }
  if (number.repeats && !in22over7(q)) {
    return `No ${q}, and there never will be. 22/7 only repeats 142857.`;
  }
  if (number.counts) {
    return `No ${q} ${finished ? `in ${comma(places)} digits` : 'yet'}, but it has to turn up. This number counts through them all.`;
  }
  const odds = `On average it takes ${comma(10 ** q.length)} digits to find one.`;
  return finished ? `No ${q} in ${comma(places)} digits. ${odds}` : `No ${q} yet, still looking. ${odds}`;
}

if (typeof module !== 'undefined') module.exports = { NUMBERS, describe };
