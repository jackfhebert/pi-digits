// Computes digits of several numbers with GMP, compiled to WebAssembly.
//
// Digits come out in growing batches. For pi and e the series terms are kept,
// so each batch only sums the new ones and then redoes the final steps.
// An engine only ever computes one number: the page starts a new one to switch.
#include <emscripten.h>
#include <gmp.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define DIGITS_PER_TERM 14.181647462725477
#define GUARD 20 // extra digits computed and thrown away, to absorb rounding

enum { PI, E, SQRT2, PHI, TWENTY_TWO_SEVENTHS, GAPS, COUNTING };

static mpz_t P, Q, T; // running sums for pi (all three) and e (P and Q)
static unsigned long terms = 0;
static char *text = NULL;

// ---- Pi: the Chudnovsky series ----

// Sum terms [a, b) by binary splitting into p, q, t.
static void split(unsigned long a, unsigned long b, mpz_t p, mpz_t q, mpz_t t) {
  if (b - a == 1) {
    if (a == 0) {
      mpz_set_ui(p, 1);
      mpz_set_ui(q, 1);
    } else {
      mpz_set_ui(p, 6 * a - 5);
      mpz_mul_ui(p, p, 2 * a - 1);
      mpz_mul_ui(p, p, 6 * a - 1);
      mpz_set_ui(q, a);
      mpz_mul_ui(q, q, a);
      mpz_mul_ui(q, q, a);
      // 640320^3 / 24, in two factors that each fit in 32 bits
      mpz_mul_ui(q, q, 640320);
      mpz_mul_ui(q, q, 640320 / 24);
      mpz_mul_ui(q, q, 640320);
    }
    mpz_set_ui(t, 545140134);
    mpz_mul_ui(t, t, a);
    mpz_add_ui(t, t, 13591409);
    mpz_mul(t, t, p);
    if (a & 1) mpz_neg(t, t);
    return;
  }
  unsigned long m = a + (b - a) / 2;
  mpz_t p2, q2, t2;
  mpz_inits(p2, q2, t2, NULL);
  split(a, m, p, q, t);
  split(m, b, p2, q2, t2);
  // t = q2*t + p*t2,  p = p*p2,  q = q*q2
  mpz_mul(t, t, q2);
  mpz_mul(t2, t2, p);
  mpz_add(t, t, t2);
  mpz_clear(t2);
  mpz_mul(p, p, p2);
  mpz_clear(p2);
  mpz_mul(q, q, q2);
  mpz_clear(q2);
}

// Sets root to pi * 10^(places + GUARD).
static void pi(unsigned long places, mpz_t root) {
  unsigned long need = (unsigned long)ceil((places + GUARD) / DIGITS_PER_TERM) + 1;
  if (terms == 0) {
    mpz_inits(P, Q, T, NULL);
    split(0, need, P, Q, T);
    terms = need;
  } else if (need > terms) {
    mpz_t p2, q2, t2;
    mpz_inits(p2, q2, t2, NULL);
    split(terms, need, p2, q2, t2);
    mpz_mul(T, T, q2);
    mpz_mul(t2, t2, P);
    mpz_add(T, T, t2);
    mpz_clear(t2);
    mpz_mul(P, P, p2);
    mpz_clear(p2);
    mpz_mul(Q, Q, q2);
    mpz_clear(q2);
    terms = need;
  }

  // pi = 426880 * sqrt(10005) * Q / T, scaled by 10^(places + GUARD).
  // Q and T carry far more bits than needed, so use only their leading ones.
  size_t want = (size_t)((places + GUARD) * 3.3219280948873626) + 64;
  size_t have = mpz_sizeinbase(T, 2);
  unsigned long drop = have > want ? have - want : 0;

  mpz_t x;
  mpz_init(x);
  mpz_ui_pow_ui(root, 10, 2 * (places + GUARD));
  mpz_mul_ui(root, root, 10005);
  mpz_sqrt(root, root);
  mpz_tdiv_q_2exp(x, Q, drop);
  mpz_mul_ui(x, x, 426880);
  mpz_mul(root, root, x);
  mpz_tdiv_q_2exp(x, T, drop);
  mpz_tdiv_q(root, root, x);
  mpz_clear(x);
}

// ---- e: the sum of 1/k! ----

// Sum 1/((a+1)...k) for k in (a, b] as p/q, where q = (a+1)...b.
static void split_e(unsigned long a, unsigned long b, mpz_t p, mpz_t q) {
  if (b - a == 1) {
    mpz_set_ui(p, 1);
    mpz_set_ui(q, b);
    return;
  }
  unsigned long m = a + (b - a) / 2;
  mpz_t p2, q2;
  mpz_inits(p2, q2, NULL);
  split_e(a, m, p, q);
  split_e(m, b, p2, q2);
  mpz_mul(p, p, q2);
  mpz_add(p, p, p2);
  mpz_mul(q, q, q2);
  mpz_clears(p2, q2, NULL);
}

static void e(unsigned long places, mpz_t out) {
  // Enough terms that the next one, 1/need!, is too small to matter.
  unsigned long lo = 1, hi = places + GUARD + 10;
  while (lo < hi) {
    unsigned long mid = lo + (hi - lo) / 2;
    if (lgamma(mid + 1.0) / log(10) > places + GUARD + 2) hi = mid; else lo = mid + 1;
  }
  if (terms == 0) {
    mpz_inits(P, Q, NULL);
    split_e(0, lo, P, Q);
    terms = lo;
  } else if (lo > terms) {
    mpz_t p2, q2;
    mpz_inits(p2, q2, NULL);
    split_e(terms, lo, p2, q2);
    mpz_mul(P, P, q2);
    mpz_add(P, P, p2);
    mpz_mul(Q, Q, q2);
    mpz_clears(p2, q2, NULL);
    terms = lo;
  }
  mpz_ui_pow_ui(out, 10, places + GUARD);
  mpz_mul(out, out, P);
  mpz_tdiv_q(out, out, Q);
  mpz_t one;
  mpz_init(one);
  mpz_ui_pow_ui(one, 10, places + GUARD);
  mpz_add(out, out, one);
  mpz_clear(one);
}

// ---- Square roots ----

static void root_of(unsigned long n, unsigned long places, mpz_t out) {
  mpz_ui_pow_ui(out, 10, 2 * (places + GUARD));
  mpz_mul_ui(out, out, n);
  mpz_sqrt(out, out);
}

// The golden ratio, (1 + sqrt 5) / 2.
static void phi(unsigned long places, mpz_t out) {
  mpz_t one;
  mpz_init(one);
  mpz_ui_pow_ui(one, 10, places + GUARD);
  root_of(5, places, out);
  mpz_add(out, out, one);
  mpz_tdiv_q_2exp(out, out, 1);
  mpz_clear(one);
}

// ---- Numbers that can simply be written down ----

static void write_22_7(unsigned long places) {
  text[0] = '3';
  for (unsigned long i = 0; i < places; i++) text[i + 1] = "142857"[i % 6];
}

// 0.101001000100001..., where each gap has one more zero than the last.
static void write_gaps(unsigned long places) {
  memset(text, '0', places + 1);
  for (unsigned long at = 1, gap = 1; at <= places; at += ++gap) text[at] = '1';
}

// 0.123456789101112...
static void write_counting(unsigned long places) {
  text[0] = '0';
  char word[12];
  for (unsigned long at = 1, n = 1; at <= places; n++) {
    unsigned long len = sprintf(word, "%lu", n);
    if (len > places + 1 - at) len = places + 1 - at;
    memcpy(text + at, word, len);
    at += len;
  }
}

// Returns a number as text without its point, "31415...", correct to `places`
// decimal places. If the device runs out of memory GMP aborts, which the
// worker catches.
EMSCRIPTEN_KEEPALIVE
char *number_digits(int which, unsigned long places) {
  free(text);
  text = NULL;
  mpz_t x;
  mpz_init(x);
  switch (which) {
    case PI: pi(places, x); break;
    case E: e(places, x); break;
    case SQRT2: root_of(2, places, x); break;
    case PHI: phi(places, x); break;
  }
  text = malloc(places + GUARD + 3);
  if (!text) abort();
  if (which == TWENTY_TWO_SEVENTHS) write_22_7(places);
  else if (which == GAPS) write_gaps(places);
  else if (which == COUNTING) write_counting(places);
  else mpz_get_str(text, 10, x);
  mpz_clear(x);
  return text;
}
