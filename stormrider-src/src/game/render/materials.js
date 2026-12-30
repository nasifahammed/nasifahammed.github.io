import * as THREE from 'three';
import { COMMON_GLSL, G, commonUniforms } from './globals.js';

/**
 * Adds aerial perspective (always) and optional extras to a built-in PBR
 * material: rain-wet surfaces with beading droplets, and per-vertex
 * roughness/metalness/emission so a whole boat fits in one draw call.
 */
export function patchMaterial(mat, { wet = false, kit = false, rock = false, glass = false, paint = false, sss = false } = {}) {
  mat.fog = false;
  mat.toneMapped = false;
  const key = `sr-${+wet}${+kit}${+rock}${+glass}${+paint}${+sss}`;
  const detail = kit || paint;
  const axes = wet || glass || detail;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, commonUniforms({ uNoise3D: G.uNoise3D, uDetail: G.uDetail }));
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vOPos; varying vec3 vONrm;
        ${kit ? 'attribute vec4 aPbr; varying vec4 vPbr;' : ''}
        ${detail ? 'attribute float aAO; varying float vAO;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp=vec4(transformed,1.);
          #ifdef USE_INSTANCING
            wp=instanceMatrix*wp;
          #endif
          vWPos=(modelMatrix*wp).xyz; }
        vOPos=position; vONrm=normal;
        ${kit ? 'vPbr=aPbr;' : ''}
        ${detail ? 'vAO=aAO;' : ''}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        #define G_FOG
        ${COMMON_GLSL}
        uniform mediump sampler3D uNoise3D;
        varying vec3 vWPos; varying vec3 vOPos; varying vec3 vONrm;
        ${kit ? 'varying vec4 vPbr;' : ''}
        ${detail ? DETAIL_GLSL : ''}
        ${wet || glass ? DROPLETS : ''}
        ${rock ? ROCK : ''}`)
      .replace('#include <opaque_fragment>', `
        ${glass ? GLASS_OUT : ''}
        ${sss ? SSS_OUT : ''}
        #include <opaque_fragment>
        gl_FragColor.rgb=applyFog(gl_FragColor.rgb,cameraPosition,vWPos);`);
    if (kit) {
      s.fragmentShader = s.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vPbr.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vPbr.y; totalEmissiveRadiance+=diffuseColor.rgb*vPbr.z;');
    }
    if (rock) {
      s.fragmentShader = s.fragmentShader
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness; vec3 rockN=rockSurface(diffuseColor.rgb,roughnessFactor);`)
        .replace('#include <normal_fragment_maps>', `normal=normalize((viewMatrix*vec4(rockN,0.)).xyz);
          { vec3 dx_=dFdx(rockN), dy_=dFdy(rockN); float k_=min(1.6*(dot(dx_,dx_)+dot(dy_,dy_)),.5); // sub-pixel facets read as roughness, not sparkle
            roughnessFactor=sqrt(clamp(roughnessFactor*roughnessFactor+k_,0.,1.)); }`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          { // the slope itself must face the light, however much its bumps tilt towards it
            float hz=smoothstep(0.,.22,dot(normalize(vONrm),uSunDir)); reflectedLight.directDiffuse*=mix(hz,1.,min(uFlash,1.));
            reflectedLight.directSpecular=min(reflectedLight.directSpecular*mix(hz,1.,min(uFlash,1.)),vec3(.35)); }`);
    }
    if (detail) {
      s.fragmentShader = s.fragmentShader
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { float dk=1.-smoothstep(9.,34.,length(vViewPosition)); vec3 dn; vec2 ra=detailMap(vOPos,normalize(vONrm),${kit ? 'vPbr.w' : '3.'},dn);
            normal=normalize(normal+gObjToView*dn*dk*${kit ? '1.0' : '.55'});
            roughnessFactor=clamp(roughnessFactor*mix(1.,.55+.9*ra.x,dk),.03,1.); diffuseColor.rgb*=mix(1.,ra.y,dk*.6); }`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          reflectedLight.indirectDiffuse*=vAO; reflectedLight.indirectSpecular*=mix(vAO*vAO,vAO,.4);
          reflectedLight.directDiffuse*=mix(.7,1.,vAO);
          #ifdef USE_CLEARCOAT
            clearcoatSpecularIndirect*=mix(vAO*vAO,vAO,.4);
          #endif`);
    }
    if (axes) {
      s.fragmentShader = s.fragmentShader.replace('void main() {', OBJECT_AXES);
    }
    if (wet || glass) {
      s.fragmentShader = s.fragmentShader
        .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
          { float near_=1.-smoothstep(16.,46.,length(vViewPosition));
            float w=clamp(uRain*1.2+.25,0.,1.);
            vec3 dn=dropletNormal(vOPos,normalize(vONrm),uTime)*w*near_;
            vec3 dv=gObjToView*dn;
            normal=normalize(normal+dv*.55);
            #ifdef USE_CLEARCOAT
              clearcoatNormal=normalize(clearcoatNormal+dv);
            #endif
            roughnessFactor=mix(roughnessFactor,roughnessFactor*.55,w*.8);
            diffuseColor.rgb*=1.-.18*w*(1.-metalnessFactor); }`);
    }
  };
  return mat;
}

// Object axes in view space, recovered from screen derivatives.
const OBJECT_AXES = /* glsl */ `
mat3 gObjToView;
void main() {
  { vec3 dpx=dFdx(-vViewPosition), dpy=dFdy(-vViewPosition), ox=dFdx(vOPos), oy=dFdy(vOPos);
    vec3 vn=cross(dpx,dpy), on=cross(ox,oy);
    mat3 A=mat3(ox,oy,on); mat3 B=mat3(dpx,dpy,vn*length(on)/max(length(vn),1e-12));
    float dt=determinant(A); gObjToView=abs(dt)>1e-20?B*inverse(A):mat3(1.); }
`;

// Detail maps, projected along the dominant object axis.
const DETAIL_GLSL = /* glsl */ `
varying float vAO; uniform mediump sampler2DArray uDetail;
vec2 detailMap(vec3 p,vec3 n,float layer,out vec3 dn){
  vec3 a=abs(n); float sc=layer>2.5?.9:(layer>1.5?1.6:(layer>.5?1.8:2.4)); vec4 t;
  if(a.y>a.x&&a.y>a.z){ t=texture(uDetail,vec3(p.zx*sc,layer)); dn=vec3(t.g*2.-1.,0.,t.r*2.-1.); }
  else if(a.x>a.z){ t=texture(uDetail,vec3(p.zy*sc,layer)); dn=vec3(0.,t.g*2.-1.,t.r*2.-1.); }
  else { t=texture(uDetail,vec3(p.xy*sc,layer)); dn=vec3(t.rg*2.-1.,0.); }
  return t.ba;
}
`;

// Inflatable buoys: sunlight soaks through the skin and glows on the far side.
const SSS_OUT = /* glsl */ `
  { vec3 V_=normalize(cameraPosition-vWPos); vec3 N_=normalize((vec4(normal,0.)*viewMatrix).xyz);
    float back=pow(clamp(dot(V_,-normalize(uSunDir+N_*.45)),0.,1.),2.5)*.9+.10*clamp(dot(-N_,uSunDir)*.5+.5,0.,1.);
    outgoingLight+=diffuseColor.rgb*uSunColor*back*.32*(1.-metalnessFactor); }
`;

const DROPLETS = /* glsl */ `
// Beads of rain that sit, swell and run back over the paint.
vec3 dropLayer(vec2 p,float sc,float seed,float dens){
  vec2 q=p*sc; vec2 i=floor(q), f=fract(q)-.5; vec2 r=hash22(i+seed);
  vec2 o=(r-.5)*.55; float sz=.12+.24*hash12(i+seed*3.1); float on=step(hash12(i+seed*1.7+floor(uTime*.35+r.x*7.)),dens);
  vec2 d=f-o; float l=length(d); float m=smoothstep(sz,sz*.55,l)*on; return vec3(d/sz*m,m);
}
vec3 dropletNormal(vec3 p,vec3 n,float t){
  vec3 a=abs(n); vec2 g;
  float flow=t*(.10+.10*uRain);
  if(a.y>.55){
    vec3 l=dropLayer(p.xz,15.,1.,.30+.5*uRain)+dropLayer(p.xz+4.,34.,2.,.35+.5*uRain)*.7; g=l.xy;
    float s=texture(uNoise3D,vec3(p.x*2.6,p.z*.32+flow,.4)).b-.5; g.x+=s*.35;
    return vec3(g.x,0.,g.y);
  }
  vec2 q=a.x>a.z?p.zy:p.xy;
  vec2 rq=vec2(q.x,q.y+flow*.8*step(.5,hash12(floor(vec2(q.x*13.,3.)))));
  vec3 l=dropLayer(rq,16.,3.,.28+.4*uRain)+dropLayer(q,36.,4.,.3+.4*uRain)*.7;
  float s=texture(uNoise3D,vec3(q.x*2.4,q.y*.35+flow*1.5,.8)).b-.5; g=l.xy+vec2(s*.4,0.);
  return a.x>a.z?vec3(0.,g.y,g.x):vec3(g.x,g.y,0.);
}
`;

const GLASS_OUT = /* glsl */ `
  { // Screens turn opaque where they mirror the sky, clear where they don't.
    float nv_=clamp(dot(normalize(vViewPosition),normal),0.,1.);
    float fr=.04+.96*pow(1.-nv_,5.);
    vec3 dr=dropletNormal(vOPos,normalize(vONrm),uTime);
    float dm=clamp(length(dr),0.,1.)*clamp(uRain*1.2+.2,0.,1.);
    diffuseColor.a=clamp(.30+fr*.65+dm*.22,0.,.95);
    outgoingLight+=skyAmbient()*dm*.20; }
`;

const ROCK = /* glsl */ `
float rockH(vec3 p){
  float n=texture(uNoise3D,p*.013).g*.9+texture(uNoise3D,p*vec3(.05,.10,.05)).r*.42+texture(uNoise3D,p*vec3(.19,.30,.19)).b*.26;
  n+=(texture(uNoise3D,p*vec3(.61,.9,.61)).b-.4)*.10*(1.-smoothstep(120.,420.,length(cameraPosition-p)));
  n+=smoothstep(.35,.65,texture(uNoise3D,vec3(p.xz*.006,p.y*.085+texture(uNoise3D,p*.02).a*.35)).r)*.30; // bedding planes
  return n;
}
vec3 rockSurface(inout vec3 alb,inout float rough){
  vec3 p=vWPos; vec3 n=normalize(vONrm) /* islands are baked in world space */;
  float dc=length(cameraPosition-p); float e=max(.22,dc*.0025); float h0=rockH(p);
  vec3 g=vec3(rockH(p+vec3(e,0,0))-h0,rockH(p+vec3(0,e,0))-h0,rockH(p+vec3(0,0,e))-h0)/e;
  g-=n*dot(g,n); vec3 nn=normalize(n-g*2.3);
  float strata=texture(uNoise3D,vec3(p.xz*.004,p.y*.05)).r;
  vec3 rock=mix(vec3(.030,.031,.034),vec3(.165,.152,.138),smoothstep(.45,1.35,h0))*mix(.65,1.2,strata);
  float grass=smoothstep(.62,.86,nn.y+h0*.10)*smoothstep(7.,20.,p.y+h0*8.);
  vec3 moss=mix(vec3(.030,.043,.020),vec3(.075,.085,.036),texture(uNoise3D,p*.03).a);
  alb=mix(rock,moss,grass);
  float wetLine=1.-smoothstep(1.5,6.,p.y+h0*2.);
  alb*=mix(1.,.45,wetLine); alb=mix(alb,vec3(.028,.036,.018),(1.-smoothstep(.4,2.6,p.y))*.6);
  rough=mix(.92,.55,max(wetLine,uRain*.3)*(1.-smoothstep(30.,160.,dc)));
  if(p.y<0.) alb=mix(vec3(.12,.12,.085),vec3(.05,.07,.055),clamp(h0,0.,1.));
  return nn;
}
`;

/** Shared lit look for effects that are not PBR meshes (spray, rain, flags). */
export { G };
