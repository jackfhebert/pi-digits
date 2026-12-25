// The numbers on offer, in the order the engine knows them. `idea` is the line
// above the search box. Pi's says "might" because nobody has proved it.
'use strict';

const NUMBERS = [
  { label: 'π', long: 'Pi', title: 'Digits of pi',
    idea: 'Pi never ends and its digits look random, so it might contain any number.' },
  { label: 'e', long: 'e', title: 'Digits of e',
    idea: 'e is behind things that grow, like money in a bank. It never repeats either.' },
  { label: '√2', long: '√2', title: 'Digits of √2',
    idea: '√2 is corner to corner across a square with sides of 1. It never repeats either.' },
  { label: 'φ', long: 'Golden ratio', title: 'Golden ratio',
    idea: 'Divide a Fibonacci number by the one before to get close to this. It never repeats.' },
  { label: '22/7', long: '22/7', title: 'Digits of 22/7', repeats: true,
    idea: '22/7 goes on forever too, but it repeats. Most numbers never show up.' },
  { label: '101…', long: 'Growing gaps', title: 'Growing gaps', gaps: true,
    idea: 'This never repeats, but it only uses 0 and 1. Try finding a 7.' },
  { label: '123…', long: 'Counting', title: 'Counting number', counts: true,
    idea: 'This lists every whole number in order, so yours is in here somewhere.' },
];

const comma = n => n.toLocaleString('en-US');

function chance(x) {
  if (x >= 10) return 'about ' + comma(Math.round(x));
  if (x >= 1) return 'about ' + x.toFixed(1).replace('.0', '');
  return 'less than 1';
}

// Can this ever appear in 3.142857142857...?
const in22over7 = q => ('3' + '142857'.repeat(5)).includes(q);

// Can this ever appear in 0.101001000100001...? Searches are at most 20 digits
// long, so gaps of up to 22 zeros cover every case.
const GAPS = '0' + Array.from({ length: 22 }, (_, k) => '1' + '0'.repeat(k + 1)).join('');
const inGaps = q => GAPS.includes(q);

// The answer under the search box: a bold part and a quieter explanation.
function describe({ number, query: q, count, selected, places, expected, finished }) {
  const digits = `${comma(places)} digits`;
  if (!q) {
    return [digits, finished ? 'That is as far as this device goes.'
      : number.gaps ? 'and counting.' : 'and counting. Try finding your birthday.'];
  }
  if (count) {
    const matches = `${comma(count)} ${count === 1 ? 'match' : 'matches'}`;
    return [selected >= 0 ? `${comma(selected + 1)} of ${matches}` : matches,
      `in ${digits}. Chance predicts ${chance(expected)}.`];
  }
  if (number.repeats && !in22over7(q)) return ['Never', '22/7 only repeats 142857.'];
  if (number.gaps && !inGaps(q)) return ['Never', 'It is only 1s, with longer and longer gaps of 0s.'];
  const none = finished ? 'No matches' : 'Not yet';
  if (number.counts) return [none, `in ${digits}, but it has to turn up.`];
  return [none, `in ${digits}. It takes about ${comma(10 ** q.length)} to find one.`];
}

if (typeof module !== 'undefined') module.exports = { NUMBERS, describe };
