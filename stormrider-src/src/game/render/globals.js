import * as THREE from 'three';

/**
 * Uniforms shared by every custom shader. Materials hold a reference to the
 * same `{ value }` objects, so a single write here reaches the whole scene.
 */
export const G = {
  uTime: { value: 0 },
  uSkyA: { value: null },
  uSkyB: { value: null },
  uSkyMix: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.0, 0.2, 1.0).normalize() },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  uFogDensity: { value: 1 / 2600 },
  uRain: { value: 0.5 },
  uStorm: { value: 0.5 },
  uFlash: { value: 0 },
  uFlashDir: { value: new THREE.Vector3(0, 0.2, 1) },
  uNoise3D: { value: null },
  uFoamTex: { value: null },
  uDetail: { value: null },
  uCamPos: { value: new THREE.Vector3() },
};

/** Sky lookups, aerial perspective and hashing — included by most shaders. */
export const COMMON_GLSL = /* glsl */ `
uniform float uTime;
uniform sampler2D uSkyA;
uniform sampler2D uSkyB;
uniform float uSkyMix;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uFogDensity;
uniform float uRain;
uniform float uStorm;
uniform float uFlash;
uniform vec3 uFlashDir;
uniform vec3 uCamPos;

float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }

vec2 skyUV(vec3 d){ return vec2(atan(d.z,d.x)*0.15915494+0.5, sqrt(clamp(d.y,0.0,1.0))); }

// Prefiltered sky radiance. The sky is a cross-faded pair of ray-marched maps.
vec3 skyRadiance(vec3 d,float lod){
  vec2 uv=skyUV(d);
  uv.y=clamp(uv.y,.004,.996);
  return mix(textureLod(uSkyA,uv,lod).rgb,textureLod(uSkyB,uv,lod).rgb,uSkyMix);
}
vec3 flashLight(vec3 d){
  float c=max(dot(d,uFlashDir),0.);
  return vec3(.62,.76,1.)*uFlash*(.12+.5*pow(c,3.)+2.2*pow(c,24.));
}
vec3 skyAmbient(){
  return textureLod(uSkyA,vec2(.5,.55),9.).rgb*1.15+vec3(.62,.76,1.)*uFlash*.45;
}
float fogAmount(vec3 cam,vec3 p){
  vec3 d=p-cam; float dist=length(d);
  float h=max(.5*(cam.y+p.y),0.);
  return 1.-exp(-pow(dist*uFogDensity,1.2)*exp(-h/420.));
}
vec3 fogColor(vec3 dir){
  vec3 d=normalize(vec3(dir.x,max(dir.y,0.)*.6+.02,dir.z));
  return skyRadiance(d,4.5)+flashLight(d)*.6;
}
vec3 applyFog(vec3 col,vec3 cam,vec3 p){
  return mix(col,fogColor(normalize(p-cam)),fogAmount(cam,p));
}
`;

export const COMMON_UNIFORMS = [
  'uTime', 'uSkyA', 'uSkyB', 'uSkyMix', 'uSunDir', 'uSunColor', 'uFogDensity',
  'uRain', 'uStorm', 'uFlash', 'uFlashDir', 'uCamPos',
];

export function commonUniforms(extra = {}) {
  const u = {};
  for (const k of COMMON_UNIFORMS) u[k] = G[k];
  return { ...u, ...extra };
}

/** Objects on this layer also appear in water reflections and refraction. */
export const LAYER_WATER = 1;

export function setWaterLayer(root) {
  root.traverse((o) => o.layers.enable(LAYER_WATER));
}
