// The graphics-chip programs. One paints the digits, one paints match dots.
'use strict';

const MAX_PAGES = 12;  // pages of 16.7 million digits
const MAX_STRIPS = 64;

const COMMON = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uCam;      // plane position at the middle of the screen
uniform vec2 uRes;      // screen size in pixels
uniform float uScale;   // pixels per digit height
uniform int uStrips;
uniform ivec4 uStrip[${MAX_STRIPS}]; // x, y, width, height
uniform uint uStart[${MAX_STRIPS}];  // first digit in each strip
uniform int uLen;       // digits in the search
const float CW = 0.6;
`;

const COVER_VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0, 1);
}`;

const pages = [...Array(MAX_PAGES).keys()];
const DIGIT_FRAGMENT = COMMON + `
precision highp usampler2D;
uniform uint uShown;
uniform uint uQuery[20];
uniform int uSel;       // selected match, or -1
uniform sampler2D uGlyphs;
${pages.map(p => `uniform usampler2D uPage${p};`).join('\n')}
out vec4 color;

const vec3 BG = vec3(.078, .063, .075);
const vec3 HIT = vec3(.25, 1., .82);

uint digit(uint i) {
  ivec2 at = ivec2(int(i & 4095u), int((i >> 12) & 4095u));
  uint p = i >> 24;
  ${pages.map(p => `if (p == ${p}u) return texelFetch(uPage${p}, at, 0).r;`).join('\n  ')}
  return 0u;
}

// Which digit is at this spot? False if there is none yet.
bool find(vec2 at, out uint i) {
  ivec2 c = ivec2(floor(at / vec2(CW, 1.)));
  for (int s = 0; s < uStrips; s++) {
    ivec4 r = uStrip[s];
    ivec2 d = c - r.xy;
    if (d.x >= 0 && d.y >= 0 && d.x < r.z && d.y < r.w) {
      i = uStart[s] + uint(d.y) * uint(r.z) + uint(d.x);
      return i < uShown;
    }
  }
  return false;
}

bool inMatch(uint i) {
  for (int k = 0; k < uLen; k++) {
    if (int(i) < k) break;
    uint s = i - uint(k);
    if (s + uint(uLen) > uShown) continue;
    bool same = true;
    for (int j = 0; j < uLen; j++) {
      if (digit(s + uint(j)) != uQuery[j]) { same = false; break; }
    }
    if (same) return true;
  }
  return false;
}

vec3 shade(uint d) { return mix(BG, vec3(.62, .57, .60), .12 + .88 * float(d) / 9.); }

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 at = uCam + (px - uRes * .5) / uScale;
  uint i;

  if (uScale < 1.5) {
    // Several digits per pixel: average a few of them into a fine texture.
    vec3 sum = vec3(0);
    for (int s = 0; s < 4; s++) {
      vec2 off = (vec2(s & 1, s >> 1) - .5) * .5 / uScale;
      sum += find(at + off, i) ? shade(digit(i)) : BG;
    }
    color = vec4(sum / 4., 1);
    return;
  }

  if (!find(at, i)) { color = vec4(BG, 1); return; }
  uint d = digit(i);
  bool chosen = uSel >= 0 && i >= uint(uSel) && i < uint(uSel + uLen);
  bool lit = chosen || inMatch(i);
  vec3 paper = chosen ? vec3(1) : lit ? HIT : BG;
  vec3 ink = lit ? vec3(.06, .04, .06) : mix(vec3(.66, .61, .64), vec3(.96, .93, .94), float(d) / 9.);

  vec2 cell = at / vec2(CW, 1.);
  vec2 uv = cell - floor(cell);
  float lod = max(0., log2(320. / uScale));
  float cover = textureLod(uGlyphs, vec2((float(d) + uv.x) / 10., uv.y), lod).r;
  if (i == 0u) { // the decimal point sits in the corner after the first digit
    float r = distance(uv * vec2(CW, 1.), vec2(.55, .76));
    cover = max(cover, 1. - smoothstep(.042 - .7 / uScale, .042 + .7 / uScale, r));
  }
  vec3 dot = lit ? paper : shade(d);
  color = vec4(mix(dot, mix(paper, ink, cover), smoothstep(5., 10., uScale)), 1);
}`;

const DOT_VERTEX = COMMON + `
layout(location = 0) in uint aDigit;
uniform float uSize;
void main() {
  int s = 0;
  for (int k = 1; k < uStrips; k++) if (aDigit >= uStart[k]) s = k;
  uint n = aDigit - uStart[s], w = uint(uStrip[s].z);
  vec2 c = vec2(uStrip[s].xy) + vec2(float(n % w) + float(uLen) * .5, float(n / w) + .5);
  vec2 p = (c * vec2(CW, 1.) - uCam) * uScale / uRes * 2.;
  gl_Position = vec4(p.x, -p.y, 0, 1);
  gl_PointSize = uSize;
}`;

const DOT_FRAGMENT = `#version 300 es
precision highp float;
uniform vec4 uColor;
uniform float uRing;   // 0 for a solid dot, otherwise the ring's thickness
uniform float uDot;    // same value as the dot's size
out vec4 color;
void main() {
  float r = length(gl_PointCoord - .5) * uDot, edge = uDot * .5;
  float a = uDot < 3. ? 1. : clamp(edge - r, 0., 1.);
  if (uRing > 0.) a *= clamp(r - edge + uRing + 1., 0., 1.);
  color = vec4(uColor.rgb, 1) * uColor.a * a;
}`;
