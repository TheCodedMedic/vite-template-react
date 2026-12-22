export const fullscreenVert = /* glsl */ `
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// Turns the rendered tank (uScene) into water: finds the surface from the
// simulated heights, refracts what lies below it, lights it, and draws the
// droplets, ice, cracks and window frost. Outputs premultiplied alpha, so the
// page heading behind the canvas shows wherever there is no water.
export const compositeFrag = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene, uDrops, uHeights, uCracks, uRime;
uniform vec2 uSize, uDropTexel;
uniform float uCount, uTime, uFreeze, uFrost, uEnergy, uPixel, uCrackGlow, uBand, uLevel;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * .5 + noise(p * 2.03 + 7.1) * .3 + noise(p * 4.1 + 3.7) * .2; }

float cell(float i) { return texelFetch(uHeights, ivec2(int(clamp(i, 0.0, uCount - 1.0)), 0), 0).r; }
float surface(float x) {
  float f = x / uSize.x * uCount - 0.5, i = floor(f), t = f - i;
  float a = cell(i - 1.0), b = cell(i), c = cell(i + 1.0), d = cell(i + 2.0);
  return b + 0.5 * t * (c - a + t * (2.0 * a - 5.0 * b + 4.0 * c - d + t * (3.0 * (b - c) + d - a)));
}
float ripple(float x, float s) {
  float a = (0.012 + min(uEnergy, 2.0) * 0.022) * (1.0 - uFreeze);
  return a * (sin(x * 3.1 + uTime * 1.7 + s) + 0.6 * sin(x * 6.7 - uTime * 2.6 + s * 2.0) + 0.3 * sin(x * 13.0 + uTime * 4.1));
}
float caustic(vec2 p) {
  vec2 q = mod(p * 1.7, 6.2831853) - 250.0, i = q; float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float t = uTime * 0.55 * (1.0 - uFreeze * 0.85) * (1.0 - 3.5 / float(n + 1));
    i = q + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(q.x / (sin(i.x + t) / 0.005), q.y / (cos(i.y + t) / 0.005)));
  }
  c = 1.17 - pow(c / 4.0, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 1.4);
}
vec2 cellEdge(vec2 p) {
  vec2 n = floor(p), f = fract(p); float a = 8.0, b = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), o = vec2(hash(n + g), hash(n + g + 19.7)); float d = length(g + o - f);
    if (d < a) { b = a; a = d; id = hash(n + g + 3.3); } else if (d < b) b = d;
  }
  return vec2(b - a, id);
}
vec3 encode(vec3 c) {
  c = max(c, 0.0); c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = clamp(c, 0.0, 1.0);
  return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308)));
}
void over(inout vec4 dst, vec3 c, float a) { a = clamp(a, 0.0, 1.0); dst = vec4(c * a + dst.rgb * (1.0 - a), a + dst.a * (1.0 - a)); }

void main() {
  vec2 p = vUv * uSize;
  float px = uPixel;
  float hm = surface(p.x), e = 0.12;
  float slope = (surface(p.x + e) - surface(p.x - e)) / (2.0 * e);

  // Frozen surfaces are lumpy rather than rippled.
  float lump = (fbm(vec2(p.x * 1.3, 4.0)) - 0.5) * 0.34 * uFreeze;
  float front = hm + ripple(p.x, 0.0) + lump;
  float back = hm + uBand + slope * -0.10 + ripple(p.x * 0.9 + 3.0, 2.0) * 0.8 + lump * 0.6;
  back = max(back, front + 0.03);
  float d = front - p.y;
  float inWater = smoothstep(-px, px, d);

  vec4 crack = texture(uCracks, vUv);
  float crackLine = crack.r * uCrackGlow;

  vec4 col = texture(uScene, vUv);

  // Far edge of the surface: the top face of the water, seen from above.
  float top = smoothstep(px, -px, p.y - back) * (1.0 - inWater);
  if (top > 0.0) {
    float t = clamp((p.y - front) / max(back - front, 0.01), 0.0, 1.0);
    float glint = noise(vec2(p.x * 5.0 + uTime * 0.6, t * 5.0 - uTime * 0.5));
    vec3 face = mix(vec3(0.02, 0.17, 0.22), vec3(0.05, 0.30, 0.35), t) + glint * glint * 0.20;
    face = mix(face, vec3(0.72, 0.86, 0.95) * (0.82 + 0.3 * fbm(p * 5.0)), uFreeze * 0.94);
    face += vec3(0.5, 0.85, 0.9) * exp(-pow((p.y - back + px) / 0.022, 2.0)) * 0.7;
    float covered = col.a * smoothstep(0.35, 0.6, t);
    over(col, face, top * mix(0.86, 0.97, uFreeze) * (1.0 - covered));
  }

  if (inWater > 0.0) {
    float wob = (1.0 - uFreeze) * (0.6 + min(uEnergy, 2.0) * 0.5);
    vec2 bend = vec2(slope * 0.09 * exp(-d * 0.6), 0.0);
    bend.x += (sin(p.y * 4.2 + uTime * 1.6) + sin(p.y * 9.0 - uTime * 2.1 + p.x) * 0.5) * 0.012 * wob;
    bend.y += cos(p.x * 3.4 + uTime * 1.3) * 0.012 * wob;
    bend.x += 0.055 + 0.03 * exp(-d * 5.0);
    vec2 facet = cellEdge(p * vec2(0.8, 0.9));
    bend += (vec2(facet.y, fract(facet.y * 7.0)) - 0.5) * 0.09 * uFreeze;
    vec2 ce = vec2(2.0) / vec2(textureSize(uCracks, 0));
    bend += vec2(texture(uCracks, vUv + vec2(ce.x, 0)).r - texture(uCracks, vUv - vec2(ce.x, 0)).r,
                 texture(uCracks, vUv + vec2(0, ce.y)).r - texture(uCracks, vUv - vec2(0, ce.y)).r) * 0.12 * uCrackGlow;
    vec2 suv = clamp((p + bend) / uSize, 0.002, 0.998);
    vec4 s = texture(uScene, suv);

    float depth = clamp(d / max(uLevel, 1.0), 0.0, 1.0);
    vec3 deep = mix(vec3(0.001, 0.013, 0.028), vec3(0.03, 0.095, 0.16), uFreeze);
    vec3 shallow = mix(vec3(0.003, 0.066, 0.088), vec3(0.16, 0.34, 0.45), uFreeze);
    vec3 body = mix(shallow, deep, smoothstep(0.0, 0.85, depth));
    body *= 0.85 + 0.3 * fbm(p * 0.55 + vec2(uTime * 0.05, 0.0));

    // Light: moving caustics on solid things, shafts slanting from the surface.
    float c = caustic(p * 0.62 + bend * 2.0) * (1.0 - depth * 0.55);
    float sx = p.x + d * 0.42;
    float shaft = pow(noise(vec2(sx * 0.75 + uTime * 0.07, uTime * 0.12)), 3.0) * 1.3
                + pow(noise(vec2(sx * 2.3 - uTime * 0.1, 5.0)), 4.0) * 0.5;
    shaft *= exp(-depth * 1.9) * smoothstep(0.0, 0.5, d) * (1.0 - uFreeze * 0.6);

    vec3 lit = s.rgb * mix(vec3(0.50, 0.84, 0.86), vec3(0.15, 0.36, 0.48), depth);
    lit += s.rgb * vec3(0.80, 1.15, 1.02) * c * 3.4;
    vec3 w = lit + body * (1.0 - s.a);
    w = mix(w, body, 0.10 + depth * 0.14);
    w += vec3(0.12, 0.48, 0.50) * shaft * 0.62;
    w += vec3(0.05, 0.22, 0.22) * c * 0.16;

    // Thin crests let light through; the near edge catches a bright line.
    float crest = clamp(abs(slope) * 0.7 + (front - uLevel) * 0.3, 0.0, 1.3);
    w += vec3(0.015, 0.33, 0.34) * exp(-d * 1.7) * (0.16 + crest * 0.8) * (1.0 - uFreeze);
    w += vec3(0.55, 1.0, 0.95) * exp(-pow((d - 0.03) / 0.030, 2.0)) * (0.75 + crest * 0.5);
    w += vec3(0.20, 0.60, 0.62) * exp(-pow((d - 0.13) / 0.07, 2.0)) * 0.22;
    float edge = min(p.x, uSize.x - p.x);
    w += vec3(0.015, 0.08, 0.09) * exp(-edge * 6.0);

    if (uFreeze > 0.001) {
      float grain = fbm(p * vec2(1.6, 2.3));
      float reach = uFreeze * 1.55 - depth * 0.75 - grain * 0.45 + exp(-edge * 1.3) * 0.25;
      float ice = smoothstep(0.0, 0.28, reach) * uFreeze;
      float cloud = pow(fbm(p * vec2(1.1, 2.6) + 11.0), 2.2);
      float veins = smoothstep(0.045, 0.0, facet.x) * 0.10;
      vec3 iced = w * vec3(0.80, 0.93, 1.05) + vec3(0.42, 0.60, 0.74) * (cloud * 0.50 + veins + 0.05);
      // Trapped air: columns of pale specks.
      vec2 bp = p * vec2(5.0, 3.2); vec2 bi = floor(bp);
      float bub = step(0.90, hash(bi + 2.0)) * smoothstep(0.16, 0.06,
        length((fract(bp) - 0.2 - 0.6 * vec2(hash(bi + 5.0), hash(bi + 9.0))) * vec2(1.0, 0.7) / (0.5 + hash(bi + 13.0))));
      iced += vec3(0.5, 0.68, 0.78) * bub * 0.28;
      // Solid white crust along the top.
      float crust = smoothstep(0.42 + grain * 0.42, 0.05, d);
      iced = mix(iced, vec3(0.70, 0.83, 0.93) * (0.72 + 0.42 * fbm(p * 7.0)), crust * (0.92 - s.a * 0.55));
      w = mix(w, iced, ice);
      w += vec3(0.80, 0.95, 1.05) * crackLine * (0.35 + 0.65 * ice);
      w += vec3(0.25, 0.40, 0.50) * crack.g * uCrackGlow * 0.30 * ice;
    }
    col = mix(col, vec4(w, 1.0), inWater);
  }

  // Droplets: a soft field cut at a threshold, so close drops run together.
  float f = texture(uDrops, vUv).r;
  if (f > 0.2) {
    vec2 g = vec2(texture(uDrops, vUv + vec2(uDropTexel.x, 0)).r - texture(uDrops, vUv - vec2(uDropTexel.x, 0)).r,
                  texture(uDrops, vUv + vec2(0, uDropTexel.y)).r - texture(uDrops, vUv - vec2(0, uDropTexel.y)).r);
    float m = smoothstep(0.38, 0.50, f) * (1.0 - inWater * smoothstep(0.0, 0.12, d));
    float rim = 1.0 - smoothstep(0.42, 0.95, f);
    vec3 nrm = normalize(vec3(-g * 3.2, 0.55));
    float spec = pow(max(dot(nrm, normalize(vec3(-0.35, 0.75, 0.6))), 0.0), 14.0);
    vec3 drop = mix(vec3(0.02, 0.17, 0.21), vec3(0.42, 0.86, 0.88), rim * 0.8) + spec * 1.3;
    over(col, drop, m * (0.62 + 0.38 * max(rim, spec)));
  }

  vec4 res = vec4(col.a > 0.001 ? encode(col.rgb / col.a) * col.a : vec3(0.0), col.a);

  // Window frost, creeping in from the edges of the page.
  if (uFrost > 0.001) {
    vec2 q = min(p, uSize - p);
    float reach = min(1.5, uSize.x * 0.17) * uFrost;
    float grow = fbm(p * 1.4) * 0.9 + 0.35;
    float near = min(q.x, q.y);
    float haze = smoothstep(reach * grow * 0.8, 0.0, near);
    float fern = texture(uRime, vUv).r * smoothstep(reach * grow * 1.5, reach * grow * 0.35, near);
    float a = clamp(pow(haze, 1.6) * 0.82 + fern * 0.62, 0.0, 0.95) * uFrost;
    over(res, vec3(0.86, 0.94, 1.0), a);
  }
  outColor = res;
}
`;

// Droplets are drawn as velocity-stretched soft blobs into a small buffer.
export const dropVert = /* glsl */ `
in float aSize; in vec2 aVel;
uniform float uScale;
out vec2 vDir; out float vStretch;
void main() {
  float s = length(aVel);
  vDir = s > 0.01 ? aVel / s : vec2(0.0, 1.0);
  vStretch = 1.0 + min(s * 0.16, 1.8);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = max(aSize * vStretch * uScale * 2.0, 0.0);
}
`;
export const dropFrag = /* glsl */ `
precision highp float;
in vec2 vDir; in float vStretch; out vec4 outColor;
void main() {
  vec2 q = (gl_PointCoord - 0.5) * 2.0; q.y = -q.y;
  vec2 r = vec2(dot(q, vDir), dot(q, vec2(-vDir.y, vDir.x)) * vStretch);
  float d = dot(r, r);
  if (d > 1.0) discard;
  outColor = vec4(vec3((1.0 - d) * (1.0 - d)), 1.0);
}
`;

export const bubbleVert = /* glsl */ `
in float aSize; uniform float uScale;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale * 2.0 / -mv.z;
}
`;
export const bubbleFrag = /* glsl */ `
precision highp float; out vec4 outColor;
void main() {
  vec2 q = (gl_PointCoord - 0.5) * 2.0; float d = length(q);
  if (d > 1.0) discard;
  float ring = smoothstep(0.55, 0.92, d) * smoothstep(1.0, 0.92, d);
  float spec = smoothstep(0.26, 0.05, length(q - vec2(-0.36, -0.4)));
  float a = ring * 0.6 + spec * 0.9 + 0.05;
  outColor = vec4(vec3(0.72, 0.98, 1.0), a);
}
`;

export const snowVert = /* glsl */ `
in vec3 aSeed;
uniform float uTime, uScale, uAmount, uWind; uniform vec2 uSize;
out float vAlpha; out vec2 vPos;
void main() {
  float speed = 0.45 + aSeed.z * 0.75;
  float y = 1.0 - fract(aSeed.y + uTime * speed / 11.0);
  float x = fract(aSeed.x + sin(uTime * 0.5 + aSeed.y * 40.0) * 0.018 + uWind * (0.4 + aSeed.z) + (1.0 - y) * 0.06);
  vPos = vec2(x, y);
  vAlpha = step(aSeed.x * 0.5 + aSeed.z * 0.5, uAmount) * (0.35 + aSeed.z * 0.6) * smoothstep(1.0, 0.94, y) * uAmount;
  gl_Position = vec4(vPos * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = (0.025 + aSeed.z * 0.055) * uScale * 2.0;
}
`;
export const snowFrag = /* glsl */ `
precision highp float; precision highp sampler2D;
in float vAlpha; in vec2 vPos; out vec4 outColor;
uniform sampler2D uHeights; uniform float uCount; uniform vec2 uSize;
void main() {
  float h = texelFetch(uHeights, ivec2(int(clamp(vPos.x * uCount, 0.0, uCount - 1.0)), 0), 0).r;
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.25, d) * vAlpha * smoothstep(h + 0.1, h + 0.35, vPos.y * uSize.y);
  outColor = vec4(vec3(0.93, 0.97, 1.0) * a, a);
}
`;
