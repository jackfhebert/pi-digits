// Computes pi with the Chudnovsky series and GMP, compiled to WebAssembly.
//
// Digits come out in growing batches. The series terms are kept, so each batch
// only sums the new ones and then redoes the final square root and division.
#include <emscripten.h>
#include <gmp.h>
#include <math.h>
#include <stdlib.h>

#define DIGITS_PER_TERM 14.181647462725477
#define GUARD 20 // extra digits computed and thrown away, to absorb rounding

static mpz_t P, Q, T;
static unsigned long terms = 0;
static char *text = NULL;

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

// Returns pi as text, "31415...", correct to `places` decimal places.
// If the device runs out of memory GMP aborts, which the worker catches.
EMSCRIPTEN_KEEPALIVE
char *pi_digits(unsigned long places) {
  free(text);
  text = NULL;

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

  mpz_t root, x;
  mpz_inits(root, x, NULL);
  mpz_ui_pow_ui(root, 10, 2 * (places + GUARD));
  mpz_mul_ui(root, root, 10005);
  mpz_sqrt(root, root);
  mpz_tdiv_q_2exp(x, Q, drop);
  mpz_mul_ui(x, x, 426880);
  mpz_mul(root, root, x);
  mpz_tdiv_q_2exp(x, T, drop);
  mpz_tdiv_q(root, root, x);
  mpz_clear(x);

  text = malloc(places + GUARD + 3);
  if (!text) abort();
  mpz_get_str(text, 10, root);
  mpz_clear(root);
  return text;
}
