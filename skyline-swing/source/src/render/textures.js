/**
 * PBR surface library, painted on the GPU at load.
 *
 * Every material in the city shares two texture arrays, so changing surface
 * never means changing a texture binding:
 *   A: rgb albedo multiplier (square-root encoded), a ambient occlusion
 *   B: rg tangent normal, b roughness, a height
 */
import * as THREE from 'three';

export const LAYER = {
  CONCRETE: 0, BRICK: 1, LIMESTONE: 2, METAL: 3, ASPHALT: 4, PAVING: 5, ROOF: 6, GRASS: 7,
  PLASTER: 8, GRANITE: 9, JERSEY: 10, TWILL: 11, NYLON: 12, RIB: 13, BARK: 14,
};
const COUNT = 15;

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform int uLayer, uPass;
uniform float uTexel;

float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// Every noise here repeats with period n, so the tiles are seamless.
float vn(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 a = mod(i, n), b = mod(i + 1.0, n);
  return mix(mix(h1(a), h1(vec2(b.x, a.y)), f.x), mix(h1(vec2(a.x, b.y)), h1(b), f.x), f.y);
}
float fbm(vec2 uv, float n, int oct) {
  float s = 0.0, a = 0.5, t = 0.0;
  for (int i = 0; i < oct; i++) { s += a * vn(uv * n + float(i) * 0.0, n); t += a; a *= 0.5; n *= 2.0; }
  return s / t;
}
/** x: distance to the nearest cell edge, yz: cell id */
vec3 voronoi(vec2 uv, float n) {
  vec2 p = uv * n, i = floor(p), f = fract(p); vec2 mr, mg; float md = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = h2(mod(i + g, n)), r = g + o - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } }
  float e = 8.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 g = mg + vec2(x, y), o = h2(mod(i + g, n)), r = g + o - f; if (dot(mr - r, mr - r) > 1e-5) e = min(e, dot(0.5 * (mr + r), normalize(r - mr))); }
  return vec3(e, mod(i + mg, n));
}
/** Courses of blocks. Returns distance to the joint in units of course height, and a block id. */
vec3 bond(vec2 uv, vec2 n, float offset) {
  vec2 p = uv * n; float row = floor(p.y); p.x += mod(row, 2.0) * offset;
  vec2 c = vec2(mod(floor(p.x), n.x), row), f = fract(p);
  vec2 e = min(f, 1.0 - f) * vec2(n.y / n.x, 1.0);
  return vec3(min(e.x, e.y), c);
}
struct T { vec3 alb; float h, rough, ao; };

T layer(vec2 uv) {
  T t = T(vec3(0.9), 0.5, 0.8, 1.0);
  float big = fbm(uv, 3.0, 4), fine = fbm(uv, 64.0, 3);
  if (uLayer == 0) { // cast concrete with form lines and air holes
    float pore = smoothstep(0.32, 0.12, length(fract(uv * 34.0) - 0.2 - 0.6 * h2(mod(floor(uv * 34.0), 34.0)))) * step(0.72, h1(mod(floor(uv * 34.0), 34.0) + 7.0));
    vec2 g = abs(fract(uv * vec2(2.0, 1.0)) - 0.5); float seam = smoothstep(0.494, 0.4985, max(g.x + 0.002, g.y));
    t.alb = vec3(0.74 + 0.2 * big + 0.09 * fine) * mix(1.0, 0.62, seam) * (1.0 - 0.45 * pore); t.alb *= mix(vec3(1.0), vec3(1.0, 0.97, 0.92), big);
    t.h = 0.6 + 0.1 * fine - 0.28 * pore - 0.4 * seam; t.rough = 0.82 + 0.12 * fine; t.ao = 1.0 - 0.4 * seam;
  } else if (uLayer == 1) { // brick, 8 x 24 courses
    vec3 b = bond(uv, vec2(8.0, 24.0), 0.5); float r = h1(b.yz + 3.0), m = smoothstep(0.05, 0.13, b.x);
    vec3 c = vec3(0.92) * mix(vec3(1.06, 0.98, 0.95), vec3(0.72, 0.66, 0.66), r * r) * (0.82 + 0.3 * fine);
    t.alb = mix(vec3(0.86, 0.9, 0.92) * (0.75 + 0.2 * fine), c, m); t.h = m * (0.62 + 0.12 * r) + 0.13 * fine; t.rough = mix(0.95, 0.8, m); t.ao = mix(0.6, 1.0, m);
  } else if (uLayer == 2) { // limestone ashlar
    vec3 b = bond(uv, vec2(3.0, 6.0), 0.5); float r = h1(b.yz + 9.0), m = smoothstep(0.008, 0.03, b.x);
    t.alb = vec3(0.86 + 0.12 * r) * (0.84 + 0.2 * big) * (0.93 + 0.1 * fine) * mix(0.62, 1.0, m); t.h = m * 0.6 + 0.07 * fine + 0.05 * r; t.rough = 0.8 + 0.1 * fine; t.ao = mix(0.55, 1.0, m);
  } else if (uLayer == 3) { // brushed metal panels
    vec3 b = bond(uv, vec2(2.0, 3.0), 0.0); float m = smoothstep(0.004, 0.014, b.x), br = vn(uv * vec2(6.0, 256.0), 256.0);
    t.alb = vec3(0.86 + 0.08 * h1(b.yz + 5.0)) * (0.95 + 0.07 * br) * mix(0.35, 1.0, m); t.h = m * 0.6 + 0.012 * br + 0.05 * fbm(uv, 4.0, 2); t.rough = 0.34 + 0.14 * br + 0.18 * big; t.ao = mix(0.5, 1.0, m);
  } else if (uLayer == 4) { // asphalt with aggregate and cracks
    vec3 v = voronoi(uv, 150.0); vec3 k = voronoi(uv + 0.015 * vec2(fbm(uv, 12.0, 3), fbm(uv.yx, 12.0, 3)), 5.0);
    float st = smoothstep(0.02, 0.3, v.x), crack = smoothstep(0.012, 0.003, k.x) * smoothstep(0.66, 0.8, fbm(uv + 0.37, 4.0, 3));
    t.alb = vec3(0.62 + 0.34 * h1(v.yz) * st) * (0.78 + 0.36 * big) * mix(1.0, 0.35, crack); t.h = 0.5 + 0.10 * st * h1(v.yz + 2.0) - 0.3 * crack + 0.2 * big; t.rough = 0.86 - 0.12 * st; t.ao = 0.8 + 0.2 * st - 0.4 * crack;
  } else if (uLayer == 5) { // pavement flags: 1.5 m squares on a 3 m tile
    vec3 b = bond(uv, vec2(2.0, 2.0), 0.0); float m = smoothstep(0.004, 0.012, b.x), r = h1(b.yz + 4.0);
    float gum = smoothstep(0.24, 0.16, length(fract(uv * 17.0) - 0.25 - 0.5 * h2(mod(floor(uv * 17.0), 17.0)))) * step(0.82, h1(mod(floor(uv * 17.0), 17.0) + 3.0));
    t.alb = vec3(0.78 + 0.13 * r) * (0.8 + 0.26 * big) * (0.92 + 0.12 * fine) * mix(0.45, 1.0, m) * (1.0 - 0.35 * gum); t.h = 0.6 * m + 0.08 * fine; t.rough = 0.82 + 0.1 * fine; t.ao = mix(0.55, 1.0, m);
  } else if (uLayer == 6) { // roof membrane with ballast
    vec3 v = voronoi(uv, 128.0); float r = h1(v.yz), s = smoothstep(0.0, 0.35, v.x);
    t.alb = vec3(0.66 + 0.34 * r) * (0.78 + 0.22 * s) * (0.66 + 0.5 * big); t.h = s * (0.14 + 0.12 * r) + 0.2 * big; t.rough = 0.92; t.ao = 0.75 + 0.25 * s;
  } else if (uLayer == 7) { // grass
    float bl = vn(uv * vec2(180.0, 60.0), 60.0), cl = fbm(uv, 10.0, 4);
    t.alb = mix(vec3(0.55, 0.72, 0.36), vec3(0.95, 1.0, 0.62), cl * 0.7 + bl * 0.35) * (0.55 + 0.6 * bl); t.h = 0.7 * bl + 0.3 * cl; t.rough = 0.95; t.ao = 0.55 + 0.45 * bl;
  } else if (uLayer == 8) { // plaster
    t.alb = vec3(0.88 + 0.12 * big) * (0.95 + 0.07 * fine); t.h = 0.5 + 0.1 * fine + 0.1 * fbm(uv, 22.0, 3); t.rough = 0.88;
  } else if (uLayer == 9) { // polished granite
    vec3 v = voronoi(uv, 120.0); vec3 b = bond(uv, vec2(2.0, 3.0), 0.0); float m = smoothstep(0.004, 0.012, b.x);
    t.alb = mix(vec3(0.42), vec3(1.0), h1(v.yz)) * (0.85 + 0.2 * big) * mix(0.4, 1.0, m); t.h = 0.6 * m; t.rough = 0.24 + 0.2 * h1(v.yz + 1.0); t.ao = mix(0.6, 1.0, m);
  } else if (uLayer == 10) { // jersey knit
    vec2 p = uv * vec2(44.0, 56.0); float c = abs(fract(p.x) - 0.5), y = fract(p.y + c * 1.1); float s = smoothstep(0.5, 0.12, c) * (0.55 + 0.45 * sin(y * 6.2832));
    t.alb = vec3(0.8 + 0.2 * s) * (0.9 + 0.14 * fine) * (0.93 + 0.1 * big); t.h = s * 0.55 + 0.18 * fine; t.rough = 0.9; t.ao = 0.75 + 0.25 * s;
  } else if (uLayer == 11) { // twill
    vec2 p = uv * 60.0; float s = 0.5 + 0.5 * sin((p.x + p.y) * 6.2832); float w = 0.5 + 0.5 * sin(p.x * 12.566);
    t.alb = vec3(0.76 + 0.24 * s) * (0.86 + 0.2 * big + 0.06 * fine); t.h = 0.6 * s + 0.12 * w; t.rough = 0.88; t.ao = 0.8 + 0.2 * s;
  } else if (uLayer == 12) { // ripstop nylon
    vec2 p = uv * 48.0; float s = 0.5 + 0.25 * sin(p.x * 6.2832) * sign(sin(p.y * 6.2832)) + 0.25 * sin(p.y * 6.2832); vec2 g = abs(fract(uv * 8.0) - 0.5); float rip = smoothstep(0.455, 0.485, max(g.x, g.y));
    t.alb = vec3(0.84 + 0.12 * s + 0.12 * rip) * (0.92 + 0.12 * big); t.h = 0.35 * s + 0.35 * rip; t.rough = 0.58 + 0.16 * s; t.ao = 0.88 + 0.12 * s;
  } else if (uLayer == 13) { // rib knit
    float s = 0.5 + 0.5 * sin(uv.x * 26.0 * 6.2832); t.alb = vec3(0.68 + 0.32 * s) * (0.92 + 0.1 * fine); t.h = s; t.rough = 0.9; t.ao = 0.6 + 0.4 * s;
  } else { // bark
    float s = fbm(uv * vec2(1.0, 1.0), 8.0, 4), r = vn(vec2(uv.x * 24.0 + 3.0 * s, uv.y * 4.0), 24.0); t.alb = vec3(0.55 + 0.5 * r) * (0.8 + 0.3 * fine); t.h = r; t.rough = 0.95; t.ao = 0.5 + 0.5 * r;
  }
  return t;
}
void main() {
  T t = layer(vUv);
  if (uPass == 0) { gl_FragColor = vec4(sqrt(clamp(t.alb, 0.0, 1.0)), t.ao); return; }
  float e = uTexel, hx = layer(vUv + vec2(e, 0.0)).h - layer(vUv - vec2(e, 0.0)).h, hy = layer(vUv + vec2(0.0, e)).h - layer(vUv - vec2(0.0, e)).h;
  vec3 n = normalize(vec3(-hx, -hy, 0.55));
  gl_FragColor = vec4(n.xy * 0.5 + 0.5, t.rough, t.h);
}`;

export function bakeSurfaces(renderer, size) {
  const targets = [0, 1].map(() => {
    const rt = new THREE.WebGLArrayRenderTarget(size, size, COUNT, { depthBuffer: false });
    Object.assign(rt.texture, {
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, colorSpace: THREE.NoColorSpace,
      anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
    });
    return rt;
  });
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
    uniforms: { uLayer: { value: 0 }, uPass: { value: 0 }, uTexel: { value: 1 / size } },
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene().add(quad), camera = new THREE.Camera();
  for (const pass of [0, 1]) {
    const rt = targets[pass];
    material.uniforms.uPass.value = pass;
    for (let i = 0; i < COUNT; i++) {
      // Mipmaps are only worth building once, after the last layer.
      rt.texture.mipmapsAutoUpdate = i === COUNT - 1;
      material.uniforms.uLayer.value = i;
      renderer.setRenderTarget(rt, i);
      renderer.render(scene, camera);
    }
  }
  renderer.setRenderTarget(null);
  material.dispose(); quad.geometry.dispose();
  return { a: targets[0].texture, b: targets[1].texture };
}

/** 2 x 2 atlas of leaf sprays, drawn once on a canvas. */
export function leafAtlas(rng) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  for (let t = 0; t < 4; t++) {
    const ox = (t % 2) * S / 2, oy = Math.floor(t / 2) * S / 2, R = S / 4;
    g.save(); g.beginPath(); g.rect(ox + 2, oy + 2, S / 2 - 4, S / 2 - 4); g.clip(); g.translate(ox + R, oy + R);
    for (let i = 0; i < 95; i++) {
      const a = rng.range(0, Math.PI * 2), r = Math.sqrt(rng.next()) * R * 0.8, l = rng.range(11, 21), w = l * rng.range(0.42, 0.6);
      const v = Math.floor(rng.range(150, 255));
      g.save(); g.translate(Math.cos(a) * r, Math.sin(a) * r); g.rotate(rng.range(0, Math.PI * 2));
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.beginPath(); g.moveTo(0, -l); g.quadraticCurveTo(w, 0, 0, l); g.quadraticCurveTo(-w, 0, 0, -l); g.fill();
      g.strokeStyle = 'rgba(80,80,80,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -l); g.lineTo(0, l); g.stroke();
      g.restore();
    }
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 4;
  return tex;
}
