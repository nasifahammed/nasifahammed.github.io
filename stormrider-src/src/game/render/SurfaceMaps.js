import * as THREE from 'three';
import { drawPass, makePass } from './Fullscreen.js';
import { NOISE3 } from './ProceduralTextures.js';

/** Layers of the shared detail array, picked per vertex by the boat kit. */
export const DETAIL = { GRAIN: 0, BRUSHED: 1, CARBON: 2, PAINT: 3 };

// Tileable micro-surface maps. RG tangent normal, B roughness offset, A cavity.
const DETAIL_FS = /* glsl */ `
precision highp float; varying vec2 vUv; uniform float uLayer;
${NOISE3}
float stretch(vec2 p,vec2 per,float z){ // anisotropic tileable noise
  vec2 i=floor(p), f=fract(p), u=f*f*(3.-2.*f); float r=0.;
  for(int c=0;c<4;c++){ vec2 o=vec2(c&1,c>>1); r+=h33(vec3(mod(i+o,per),z)).x*mix(1.-u.x,u.x,o.x)*mix(1.-u.y,u.y,o.y); } return r; }
vec2 cells(vec2 x,float per,float z){ vec2 i=floor(x), f=fract(x); float a=9.,b=9.;
  for(int m=-1;m<=1;m++) for(int n=-1;n<=1;n++){ vec2 o=vec2(m,n); float d=length(o+h33(vec3(mod(i+o,per),z)).xy-f); if(d<a){b=a;a=d;} else b=min(b,d);} return vec2(a,b); }
vec2 height(vec2 u){ // x height, y roughness
  if(uLayer<.5){ vec2 c=cells(u*28.,28.,1.), d=cells(u*61.,61.,2.); float h=smoothstep(0.,.22,c.y-c.x)*.7+smoothstep(0.,.3,d.y-d.x)*.3; return vec2(h*.012,.5+.25*(1.-h)); }
  if(uLayer<1.5){ float a=stretch(u*vec2(5.,190.),vec2(5.,190.),1.), b=stretch(u*vec2(11.,410.),vec2(11.,410.),2.); float h=a*.6+b*.4; return vec2(h*.0016,.35+.45*h); }
  if(uLayer<2.5){ vec2 q=u*32.; vec2 i=floor(q), f=fract(q); float over=step(.5,fract((i.x+i.y)*.25)); vec2 g=over>.5?f:f.yx; // 2x2 twill
    float dome=sqrt(max(1.-pow(g.y*2.-1.,2.),0.)); float th=stretch(vec2(over>.5?u.x*32.:u.y*32.,(over>.5?u.y:u.x)*512.),vec2(32.,512.),3.); return vec2(dome*.0055+th*.0007,.42+.22*(1.-dome)); }
  float peel=gnoise(vec3(u*26.,1.),26.)*.5+gnoise(vec3(u*54.,2.),54.)*.28; float sc=0.;
  for(int k=0;k<3;k++){ float fk=float(k); vec2 r=u.yx*(k==1?1.:0.)+u*(k==1?0.:1.); sc+=smoothstep(.93,1.,stretch(r*vec2(3.+fk,230.),vec2(3.+fk,230.),5.+fk)); }
  float sm=gnoise(vec3(u*5.,8.),5.)*.6+gnoise(vec3(u*13.,9.),13.)*.4; return vec2(peel*.0011-sc*.0005,.5+sm*.55+sc*.25);
}
void main(){
  float e=1./512.; vec2 c=height(vUv); vec2 g=vec2(height(vUv+vec2(e,0.)).x-height(vUv-vec2(e,0.)).x,height(vUv+vec2(0.,e)).x-height(vUv-vec2(0.,e)).x)/(2.*e);
  float cav=clamp(1.-abs(g.x*.5)-abs(g.y*.5),0.,1.);
  gl_FragColor=vec4(clamp(-g*.5+.5,0.,1.),clamp(c.y,0.,1.),cav);
}`;

export function createDetailMaps(renderer, size = 512) {
  const rt = new THREE.WebGLArrayRenderTarget(size, size, 4, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  const mat = makePass(DETAIL_FS, { uLayer: { value: 0 } });
  for (let l = 0; l < 4; l++) {
    mat.uniforms.uLayer.value = l;
    rt.texture.mipmapsAutoUpdate = l === 3;
    drawPass(renderer, mat, rt, l);
  }
  renderer.setRenderTarget(null);
  mat.dispose();
  return rt;
}

/**
 * Hull sheet maps that share the livery atlas UVs: a painted height map becomes
 * the normal map, and occlusion/roughness/metalness are packed into one ORM map.
 * regions: { port, star, deck } as [u0, v0, u1, v1].
 */
export function createHullMaps(regions, S = 1024) {
  const layer = (fill) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.fillStyle = fill;
    c.fillRect(0, 0, S, S);
    return c;
  };
  const height = layer('rgb(128,128,128)');
  const orm = layer('rgb(255,92,96)'); // open, satin base under clearcoat, metallic flake
  const px = (r) => [r[0] * S, (1 - r[3]) * S, (r[2] - r[0]) * S, (r[3] - r[1]) * S];
  const seam = (x0, y0, x1, y1) => {
    for (const [c, col, w] of [[height, 'rgba(70,70,70,.95)', 2.2], [orm, 'rgba(60,190,20,.30)', 7], [orm, 'rgba(40,215,10,.9)', 2]]) {
      c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    }
  };
  const rivet = (x, y) => {
    height.fillStyle = 'rgb(188,188,188)'; height.beginPath(); height.arc(x, y, 1.9, 0, 7); height.fill();
    orm.fillStyle = 'rgb(225,60,235)'; orm.beginPath(); orm.arc(x, y, 2.1, 0, 7); orm.fill();
  };
  const rough = (x, y, w, h, n, col, sx, sy) => {
    orm.fillStyle = col;
    for (let i = 0; i < n; i++) orm.fillRect(x + Math.random() * w, y + Math.random() * h, 1 + Math.random() * sx, 1 + Math.random() * sy);
  };
  for (const r of [regions.port, regions.star]) {
    const [x, y, w, h] = px(r);
    for (const f of [0.17, 0.34, 0.56, 0.74]) { seam(x + f * w, y + h * 0.04, x + (f + 0.02) * w, y + h * 0.96); for (let k = 1; k < 9; k++) rivet(x + (f + 0.008 + 0.02 * k / 9) * w, y + (h * k) / 9); }
    seam(x, y + h * 0.1, x + w, y + h * 0.1);
    rough(x, y + h * 0.55, w, h * 0.45, 700, 'rgba(230,150,60,.13)', 26, 2); // dried salt low on the topsides
    rough(x, y, w, h, 300, 'rgba(255,130,90,.12)', 2, 18); // run-off streaks
  }
  {
    const [x, y, w, h] = px(regions.deck);
    const cy = y + h / 2;
    for (const f of [0.1, 0.24, 0.62, 0.78, 0.9]) { seam(x + f * w, y + 4, x + f * w, y + h - 4); for (let k = 1; k < 16; k++) rivet(x + f * w + 5, y + (h * k) / 16); }
    for (const s of [-1, 1]) {
      seam(x, cy + s * h * 0.37, x + w * 0.66, cy + s * h * 0.37);
      // Raised non-skid along the side decks
      for (let i = 0; i < 2600; i++) {
        const a = x + Math.random() * w * 0.6;
        const b = cy + s * h * (0.39 + Math.random() * 0.07);
        height.fillStyle = 'rgba(175,175,175,.8)'; height.fillRect(a, b, 2, 2);
      }
      orm.fillStyle = 'rgba(215,205,20,.85)'; orm.fillRect(x, cy + s * h * 0.425 - h * 0.037, w * 0.6, h * 0.074);
    }
    // Engine cover hatch with quick-release fasteners
    const hx = x + w * 0.06, hw = w * 0.17, hy = cy - h * 0.27, hh = h * 0.54;
    seam(hx, hy, hx + hw, hy); seam(hx + hw, hy, hx + hw, hy + hh); seam(hx + hw, hy + hh, hx, hy + hh); seam(hx, hy + hh, hx, hy);
    for (const [a, b] of [[0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95], [0.5, 0.05], [0.5, 0.95]]) rivet(hx + hw * a, hy + hh * b);
    rough(x, y, w, h, 900, 'rgba(255,140,80,.10)', 22, 2);
  }
  const hd = height.getImageData(0, 0, S, S).data;
  const out = new Uint8Array(S * S * 4);
  const at = (i, j) => hd[(((j + S) % S) * S + ((i + S) % S)) * 4];
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const nx = (at(i - 1, j) - at(i + 1, j)) / 150;
      const ny = (at(i, j + 1) - at(i, j - 1)) / 150; // canvas y runs down, v runs up
      const l = 1 / Math.hypot(nx, ny, 1);
      const o = ((S - 1 - j) * S + i) * 4;
      out[o] = (nx * l * 0.5 + 0.5) * 255; out[o + 1] = (ny * l * 0.5 + 0.5) * 255; out[o + 2] = (l * 0.5 + 0.5) * 255; out[o + 3] = 255;
    }
  }
  const normal = new THREE.DataTexture(out, S, S);
  normal.generateMipmaps = true;
  normal.minFilter = THREE.LinearMipmapLinearFilter;
  normal.magFilter = THREE.LinearFilter;
  normal.anisotropy = 8;
  normal.needsUpdate = true;
  const ormTex = new THREE.CanvasTexture(orm.canvas);
  ormTex.anisotropy = 8;
  return { normal, orm: ormTex };
}

/**
 * Ambient occlusion baked per vertex: the boat is rasterised into small depth
 * maps from many directions and each vertex counts how much sky it can see.
 * Cockpit, engine bay and brackets get grounded shading at zero runtime cost.
 */
export function bakeVertexAO(geometries, { dirs = 30, res = 176, bias = 0.075 } = {}) {
  const box = new THREE.Box3();
  geometries.forEach((g) => { g.computeBoundingBox(); box.union(g.boundingBox); });
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const k = res / (2 * radius);
  const sums = geometries.map((g) => new Float32Array(g.attributes.position.count));
  const norms = sums.map((s) => new Float32Array(s.length));
  const proj = geometries.map((g) => new Float32Array(g.attributes.position.count * 3));
  const depth = new Float32Array(res * res);
  const d = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  for (let q = 0; q < dirs; q++) {
    // Fibonacci sphere; light from the sea below counts for less than the sky
    const y = 1 - (2 * (q + 0.5)) / dirs;
    const r = Math.sqrt(1 - y * y);
    d.set(Math.cos(q * 2.39996) * r, y, Math.sin(q * 2.39996) * r);
    const w = y > 0 ? 1 : 0.4;
    u.set(-d.z, 0, d.x).normalize();
    v.crossVectors(d, u);
    depth.fill(-1e9);
    geometries.forEach((g, gi) => {
      const p = g.attributes.position.array;
      const s = proj[gi];
      for (let i = 0; i < s.length; i += 3) {
        const x = p[i] - centre.x, yy = p[i + 1] - centre.y, z = p[i + 2] - centre.z;
        s[i] = (x * u.x + yy * u.y + z * u.z + radius) * k;
        s[i + 1] = (x * v.x + yy * v.y + z * v.z + radius) * k;
        s[i + 2] = x * d.x + yy * d.y + z * d.z;
      }
      const ix = g.index.array;
      for (let t = 0; t < ix.length; t += 3) {
        const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
        const ax = s[a], ay = s[a + 1], bx = s[b], by = s[b + 1], cx = s[c], cy = s[c + 1];
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < 1e-6) continue;
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(res - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
        const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(res - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
        for (let j = y0; j <= y1; j++) {
          for (let i = x0; i <= x1; i++) {
            const X = i + 0.5, Y = j + 0.5;
            const w1 = ((X - ax) * (cy - ay) - (Y - ay) * (cx - ax)) / area;
            const w2 = ((bx - ax) * (Y - ay) - (by - ay) * (X - ax)) / area;
            if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
            const z = s[a + 2] * (1 - w1 - w2) + s[b + 2] * w1 + s[c + 2] * w2;
            const o = j * res + i;
            if (z > depth[o]) depth[o] = z;
          }
        }
      }
    });
    geometries.forEach((g, gi) => {
      const n = g.attributes.normal.array;
      const s = proj[gi];
      for (let i = 0; i < sums[gi].length; i++) {
        const c = n[i * 3] * d.x + n[i * 3 + 1] * d.y + n[i * 3 + 2] * d.z;
        if (c <= 0.02) continue;
        const X = Math.min(res - 1, s[i * 3] | 0), Y = Math.min(res - 1, s[i * 3 + 1] | 0);
        norms[gi][i] += c * w;
        if (depth[Y * res + X] < s[i * 3 + 2] + bias + 0.07 * (1 - c)) sums[gi][i] += c * w;
      }
    });
  }
  geometries.forEach((g, gi) => {
    const a = new Float32Array(sums[gi].length);
    for (let i = 0; i < a.length; i++) a[i] = norms[gi][i] ? 0.12 + 0.88 * (sums[gi][i] / norms[gi][i]) : 1;
    g.setAttribute('aAO', new THREE.BufferAttribute(a, 1));
  });
}
