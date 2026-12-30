import * as THREE from 'three';
import { drawPass, makePass } from './Fullscreen.js';

// Tileable value/gradient/worley noise used to bake textures once on the GPU.
export const NOISE3 = /* glsl */ `
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float gnoise(vec3 x,float per){
  vec3 i=floor(x), f=fract(x), u=f*f*f*(f*(f*6.-15.)+10.); float r=0.;
  for(int c=0;c<8;c++){
    vec3 o=vec3(c&1,(c>>1)&1,(c>>2)&1);
    vec3 g=h33(mod(i+o,per)+17.3)*2.-1.;
    vec3 w=mix(1.-u,u,o); r+=w.x*w.y*w.z*dot(g,f-o);
  } return r;
}
float worley(vec3 x,float per){
  vec3 i=floor(x), f=fract(x); float d=9.;
  for(int a=-1;a<=1;a++) for(int b=-1;b<=1;b++) for(int c=-1;c<=1;c++){
    vec3 o=vec3(a,b,c); vec3 q=o+h33(mod(i+o,per)+5.1)-f; d=min(d,dot(q,q)); }
  return 1.-clamp(sqrt(d),0.,1.);
}
`;

const VOLUME_FS = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uZ;
${NOISE3}
void main(){
  vec3 p=vec3(vUv,uZ);
  float pf=0., a=.5; float f=4.;
  for(int i=0;i<4;i++){ pf+=a*gnoise(p*f,f); f*=2.; a*=.5; }
  pf=clamp(pf*1.35+.5,0.,1.);
  float w1=worley(p*4.,4.)*.625+worley(p*8.,8.)*.25+worley(p*16.,16.)*.125;
  float w2=worley(p*8.,8.)*.625+worley(p*16.,16.)*.25+worley(p*24.,24.)*.125;
  float pw=clamp((pf-(w1-1.))/(1.-(w1-1.)),0.,1.);
  gl_FragColor=vec4(pw,w1,w2,pf);
}`;

// R: broad lace  G: fine bubbles  B: soft perlin  A: micro lace
const FOAM_FS = /* glsl */ `
precision highp float;
varying vec2 vUv;
${NOISE3}
vec2 cell(vec2 x,float per,float seed){
  vec2 i=floor(x), f=fract(x); float d1=9., d2=9.;
  for(int a=-1;a<=1;a++) for(int b=-1;b<=1;b++){
    vec2 o=vec2(a,b); vec2 q=o+h33(vec3(mod(i+o,per),seed)).xy-f; float d=length(q);
    if(d<d1){ d2=d1; d1=d; } else if(d<d2) d2=d; }
  return vec2(d1,d2);
}
void main(){
  vec2 uv=vUv;
  vec2 w=vec2(gnoise(vec3(uv*6.,1.5),6.),gnoise(vec3(uv*6.,7.5),6.))*.10
        +vec2(gnoise(vec3(uv*18.,2.5),18.),gnoise(vec3(uv*18.,9.5),18.))*.03;
  vec2 q=uv+w;
  vec2 c1=cell(q*9.,9.,1.), c2=cell(q*21.,21.,2.), c3=cell(q*52.,52.,3.);
  float e1=1.-smoothstep(.0,.42,c1.y-c1.x), e2=1.-smoothstep(.0,.5,c2.y-c2.x), e3=1.-smoothstep(.0,.6,c3.y-c3.x);
  float n=0.,a=.5,f=5.; for(int i=0;i<5;i++){ n+=a*gnoise(vec3(uv*f,3.3),f); f*=2.; a*=.5; }
  n=clamp(n*1.3+.5,0.,1.);
  float lace=clamp(e1*.55+e2*.38+e3*.22,0.,1.)*mix(.45,1.15,n);
  float bub=clamp(1.-c3.x*1.4,0.,1.)*.6+e3*.4;
  float micro=clamp(e2*.5+e3*.6,0.,1.)*mix(.6,1.1,n);
  gl_FragColor=vec4(clamp(lace,0.,1.),bub,n,clamp(micro,0.,1.));
}`;

export function createNoiseVolume(renderer, size = 64) {
  const rt = new THREE.WebGL3DRenderTarget(size, size, size, { depthBuffer: false });
  const t = rt.texture;
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  const mat = makePass(VOLUME_FS, { uZ: { value: 0 } });
  for (let z = 0; z < size; z++) {
    mat.uniforms.uZ.value = (z + 0.5) / size;
    drawPass(renderer, mat, rt, z);
  }
  renderer.setRenderTarget(null);
  mat.dispose();
  return rt;
}

export function createFoamTexture(renderer, size = 1024) {
  const rt = new THREE.WebGLRenderTarget(size, size, {
    depthBuffer: false, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  const mat = makePass(FOAM_FS, {});
  drawPass(renderer, mat, rt);
  renderer.setRenderTarget(null);
  mat.dispose();
  return rt;
}
