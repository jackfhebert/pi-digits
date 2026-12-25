// The graphics-chip programs. One paints the digits, one paints match dots.
'use strict';

const MAX_PAGES = 12;  // pages of 16.7 million digits

const COMMON = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uCam;      // plane position at the middle of the screen
uniform vec2 uRes;      // screen size in pixels
uniform float uScale;   // pixels per digit height
uniform int uCols;      // digits per row
uniform uint uStart;    // the first digit on the plane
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
uniform vec3 uHit;      // match color, from --hit in style.css

uint digit(uint i) {
  ivec2 at = ivec2(int(i & 4095u), int((i >> 12) & 4095u));
  uint p = i >> 24;
  ${pages.map(p => `if (p == ${p}u) return texelFetch(uPage${p}, at, 0).r;`).join('\n  ')}
  return 0u;
}

// Which digit is at this spot? False if there is none yet.
bool find(vec2 at, out uint i) {
  ivec2 c = ivec2(floor(at / vec2(CW, 1.)));
  if (c.x < 0 || c.x >= uCols || c.y < 0) return false;
  i = uStart + uint(c.y) * uint(uCols) + uint(c.x);
  return i < uShown;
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

vec3 shade(uint d) { return mix(BG, vec3(.52, .49, .51), .12 + .88 * float(d) / 9.); }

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
  vec3 paper = lit ? uHit : BG;
  vec3 ink = lit ? vec3(.06, .04, .06) : mix(vec3(.66, .61, .64), vec3(.96, .93, .94), float(d) / 9.);

  vec2 cell = at / vec2(CW, 1.);
  vec2 uv = cell - floor(cell);
  float lod = max(0., log2(320. / uScale));
  float cover = textureLod(uGlyphs, vec2((float(d) + uv.x) / 10., uv.y), lod).r;
  if (chosen) { // a white frame around the selected match
    bool ends = (i == uint(uSel) && uv.x < .09) || (i == uint(uSel + uLen - 1) && uv.x > .91);
    if (ends || uv.y < .055 || uv.y > .945) { paper = vec3(1); cover = 0.; }
  }
  vec3 dot = lit ? paper : shade(d);
  color = vec4(mix(dot, mix(paper, ink, cover), smoothstep(5., 10., uScale)), 1);
}`;

const DOT_VERTEX = COMMON + `
layout(location = 0) in uint aDigit;
uniform float uSize;
void main() {
  gl_PointSize = 1.;
  gl_Position = vec4(2, 2, 0, 1); // off screen: this digit is not on the plane
  if (aDigit < uStart) return;
  uint n = aDigit - uStart, w = uint(uCols);
  vec2 c = vec2(float(n % w) + float(uLen) * .5, float(n / w) + .5);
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
