// Shared foundations: random/noise, geometry builder, procedural textures, sky, height fog and the film "lens".
import * as THREE from 'three';
export {THREE};
export const V=(x,y,z)=>new THREE.Vector3(x,y,z);
export const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x, lerp=(a,b,t)=>a+(b-a)*t;
export const smooth=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)};
export const ease=x=>x*x*(3-2*x);
export function rng(s){s>>>=0;return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const hash=(x,y,s=0)=>{let h=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(s,2147483647)|0;h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296};
export function noise(x,y,p=0,s=0){const X=Math.floor(x),Y=Math.floor(y),f=x-X,g=y-Y,u=f*f*(3-2*f),v=g*g*(3-2*g),w=p?i=>((i%p)+p)%p:i=>i;
  const a=hash(w(X),w(Y),s),b=hash(w(X+1),w(Y),s),c=hash(w(X),w(Y+1),s),d=hash(w(X+1),w(Y+1),s);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v}
export function fbm(x,y,o=4,p=0,s=0){let a=.5,r=0,n=0;for(let i=0;i<o;i++){r+=a*noise(x,y,p,s+i);n+=a;a*=.5;x*=2;y*=2;p*=2}return r/n}
export const wob=(t,s)=>Math.sin(t*1.07+s*7.1)*.5+Math.sin(t*2.31+s*3.7)*.3+Math.sin(t*.43+s*12.9)*.6;   // smooth deterministic drift

export const Q={low:false,shadow:2048};      // set before anything is built
{const c=/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&Math.min(screen.width,screen.height)<900);Q.low=c;Q.touch=c||matchMedia('(pointer:coarse)').matches}

// ---------------------------------------------------------------- geometry builder
const _a=V(),_b=V(),_c=V();
export class Geo{
  constructor(){this.p=[];this.n=[];this.u=[];this.c=[];this.i=[];this.x={}}
  get count(){return this.p.length/3}
  v(x,y,z,nx,ny,nz,u,v,c){this.p.push(x,y,z);this.n.push(nx,ny,nz);this.u.push(u,v);this.c.push(c[0],c[1],c[2]);return this.count-1}
  // corners counter-clockwise; uv in metres so every surface keeps the same texture scale. ao darkens the lower edge.
  quad(a,b,c,d,col=[1,1,1],o={}){const s=o.s||1;_a.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);_b.set(d[0]-a[0],d[1]-a[1],d[2]-a[2]);_c.crossVectors(_a,_b).normalize();
    const w=_a.length(),h=_b.length(),ou=o.u||0,ov=o.v||0,k=this.count,lo=o.ao?col.map(x=>x*o.ao):col,w2=Math.hypot(c[0]-d[0],c[1]-d[1],c[2]-d[2]);
    this.v(...a,_c.x,_c.y,_c.z,ou*s,ov*s,lo);this.v(...b,_c.x,_c.y,_c.z,(ou+w)*s,ov*s,lo);this.v(...c,_c.x,_c.y,_c.z,(ou+(w+w2)/2)*s,(ov+h)*s,col);this.v(...d,_c.x,_c.y,_c.z,(ou+(w-w2)/2)*s,(ov+h)*s,col);
    this.i.push(k,k+1,k+2,k,k+2,k+3);return this}
  box(x,y,z,sx,sy,sz,col=[1,1,1],o={}){const r=o.ry||0,C=Math.cos(r),S=Math.sin(r),hx=sx/2,hz=sz/2,P=(a,b,c)=>[x+a*C+c*S,y+b,z-a*S+c*C],q=(a,b,c,d,oo)=>this.quad(a,b,c,d,col,{...o,...oo});
    const A=P(-hx,0,hz),B=P(hx,0,hz),D=P(hx,0,-hz),E=P(-hx,0,-hz),A1=P(-hx,sy,hz),B1=P(hx,sy,hz),D1=P(hx,sy,-hz),E1=P(-hx,sy,-hz);
    q(A,B,B1,A1);q(B,D,D1,B1,{u:sx});q(D,E,E1,D1,{u:sx+sz});q(E,A,A1,E1,{u:2*sx+sz});if(!o.noTop)q(A1,B1,D1,E1,{ao:0});if(o.bottom)q(E,D,B,A,{ao:0});return this}
  // parametric surface with smooth normals
  grid(nu,nv,f,col=[1,1,1],o={}){const k=this.count,W=nu+1,H=nv+1,P=[];for(let j=0;j<H;j++)for(let i=0;i<W;i++)P.push(f(i/nu,j/nv));
    const su=o.su||1,sv=o.sv||1,fl=o.flip?-1:1;
    for(let j=0;j<H;j++)for(let i=0;i<W;i++){const p=P[j*W+i];let l=i?i-1:(o.cu?nu-1:0),r=i<nu?i+1:(o.cu?1:nu),d=j?j-1:0,u=j<nv?j+1:nv;const L=P[j*W+l],R=P[j*W+r],D=P[d*W+i],U=P[u*W+i];
      _a.set(R[0]-L[0],R[1]-L[1],R[2]-L[2]);_b.set(U[0]-D[0],U[1]-D[1],U[2]-D[2]);if(_a.lengthSq()<1e-12){const m=P[(j?j-1:j+1)*W+l],n=P[(j?j-1:j+1)*W+r];_a.set(n[0]-m[0],n[1]-m[1],n[2]-m[2])}_c.crossVectors(_a,_b).normalize().multiplyScalar(fl);
      this.v(p[0],p[1],p[2],_c.x,_c.y,_c.z,i/nu*su,j/nv*sv,typeof col=='function'?col(i/nu,j/nv,p):col)}
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=k+j*W+i;fl>0?this.i.push(a,a+1,a+W+1,a,a+W+1,a+W):this.i.push(a,a+W+1,a+1,a,a+W,a+W+1)}return this}
  // surface of revolution, profile [[r,y],...]
  lathe(x,y,z,pr,seg=14,col=[1,1,1],o={}){const n=pr.length-1;return this.grid(seg,n,(u,v)=>{const q=pr[Math.round(v*n)],a=-u*Math.PI*2;return[x+Math.cos(a)*q[0],y+q[1],z+Math.sin(a)*q[0]]},col,{cu:1,su:o.su||2,sv:o.sv||1})}
  // round rod through points; r may be a function of 0..1
  tube(pts,r,seg=6,col=[1,1,1],o={}){const n=pts.length-1,R=typeof r=='function'?r:()=>r;let L=0;for(let i=0;i<n;i++)L+=Math.hypot(pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1],pts[i+1][2]-pts[i][2]);
    const F=pts.map((p,i)=>{const a=pts[Math.max(0,i-1)],b=pts[Math.min(n,i+1)],t=V(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize(),s=Math.abs(t.y)>.9?V(1,0,0):V(0,1,0),u=s.cross(t).normalize();return[u,V().crossVectors(t,u)]});
    return this.grid(seg,n,(u,v)=>{const i=Math.round(v*n),p=pts[i],a=u*Math.PI*2,[e,f]=F[i],c=Math.cos(a)*R(v),s=Math.sin(a)*R(v);return[p[0]+e.x*c+f.x*s,p[1]+e.y*c+f.y*s,p[2]+e.z*c+f.z*s]},col,{cu:1,su:o.su||1,sv:L*(o.s||1),...o})}
  add(g,m){const k=this.count,N=new THREE.Matrix3().getNormalMatrix(m),v=V();for(let i=0;i<g.count;i++){v.fromArray(g.p,i*3).applyMatrix4(m);this.p.push(v.x,v.y,v.z);v.fromArray(g.n,i*3).applyMatrix3(N).normalize();this.n.push(v.x,v.y,v.z)}
    for(const a of['u','c'])for(const q of g[a])this[a].push(q);const fl=m.determinant()<0;for(let i=0;i<g.i.length;i+=3){const[a,b,c]=[g.i[i]+k,g.i[i+1]+k,g.i[i+2]+k];fl?this.i.push(a,c,b):this.i.push(a,b,c)}return this}
  attr(n,size,vals){(this.x[n]??={size,d:[]}).d.push(...vals);return this}
  build(){const g=new THREE.BufferGeometry(),f=(n,a,s)=>g.setAttribute(n,new THREE.Float32BufferAttribute(a,s));f('position',this.p,3);f('normal',this.n,3);f('uv',this.u,2);f('color',this.c,3);for(const k in this.x)f(k,this.x[k].d,this.x[k].size);g.setIndex(this.i);g.computeBoundingSphere();return g}
}
export const M4=(x,y,z,ry=0,s=1,rx=0,rz=0)=>new THREE.Matrix4().compose(V(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz,'YXZ')),Array.isArray(s)?V(...s):V(s,s,s));
export const rgb=h=>{const c=new THREE.Color(h);return[c.r,c.g,c.b]};      // hex → linear

// ---------------------------------------------------------------- procedural textures
export const aniso={v:8};
export function canvas(w,h=w){const c=document.createElement('canvas');c.width=w;c.height=h;return[c,c.getContext('2d',{willReadFrequently:true})]}
export function tex(c,{srgb=true,rep=1,wrap=true}={}){const t=new THREE.CanvasTexture(c);t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;if(wrap)t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=aniso.v;if(rep!=1)t.repeat.set(rep,rep);return t}
// paint(x,y) -> [r,g,b, height] (sRGB 0..1); returns {map, normalMap}
export function bake(n,paint,bump=2,rep=1){const[c,g]=canvas(n),im=g.createImageData(n,n),H=new Float32Array(n*n);
  for(let y=0,k=0;y<n;y++)for(let x=0;x<n;x++,k++){const q=paint(x/n,y/n);im.data[k*4]=q[0]*255;im.data[k*4+1]=q[1]*255;im.data[k*4+2]=q[2]*255;im.data[k*4+3]=255;H[k]=q[3]}g.putImageData(im,0,0);
  return{map:tex(c,{rep}),normalMap:normalFrom(H,n,n,bump,rep)}}
export function normalFrom(H,w,h,bump,rep=1){const[c,g]=canvas(w,h),im=g.createImageData(w,h);for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k++){const dx=(H[y*w+(x+1)%w]-H[y*w+(x+w-1)%w])*bump*w/256,dy=(H[((y+1)%h)*w+x]-H[((y+h-1)%h)*w+x])*bump*w/256,l=1/Math.hypot(dx,dy,1);im.data[k*4]=(-dx*l*.5+.5)*255;im.data[k*4+1]=(dy*l*.5+.5)*255;im.data[k*4+2]=(l*.5+.5)*255;im.data[k*4+3]=255}g.putImageData(im,0,0);return tex(c,{srgb:false,rep})}
export function heightOf(c){const w=c.width,h=c.height,d=c.getContext('2d').getImageData(0,0,w,h).data,H=new Float32Array(w*h);for(let i=0;i<H.length;i++)H[i]=(d[i*4]+d[i*4+1]+d[i*4+2])/765;return H}
const mixc=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
export const TX={};
export function makeTextures(){const n=Q.low?256:512;
  TX.noise=(()=>{const N=256,d=new Uint8Array(N*N*4);for(let y=0,k=0;y<N;y++)for(let x=0;x<N;x++,k+=4){d[k]=fbm(x/32,y/32,5,8,1)*255;d[k+1]=fbm(x/16,y/16,4,16,9)*255;d[k+2]=noise(x/4,y/4,64,5)*255;d[k+3]=hash(x,y,3)*255}
    const t=new THREE.DataTexture(d,N,N);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t})();
  // lime-washed plaster, uneven, stained, chipped down to earth in places (4 m repeat)
  TX.plaster=bake(n,(x,y)=>{const a=fbm(x*6,y*6,5,6,2),b=fbm(x*40,y*40,3,40,4),st=fbm(x*24,y*3,3,24,7),chip=smooth(.70,.76,fbm(x*5,y*5,5,5,21));let c=mixc([.95,.92,.86],[.80,.73,.62],clamp(a*1.5-.45)*.8+st*.18);c=mixc(c,[.72,.60,.46],chip*.5);const s=.93+b*.12;return[c[0]*s,c[1]*s,c[2]*s,a*.5+b*.16-chip*.12]},2.2,.25);
  // curved clay roof tiles: 8 columns × 6 rows (2.08 m × 2.4 m)
  TX.tile=bake(n,(x,y)=>{const X=x*8,Y=y*6,i=Math.floor(X),j=Math.floor(Y),fx=X-i,fy=Y-j,r=hash(i,j,5),r2=hash(i,j,8),h=Math.sin(fx*Math.PI),e=smooth(0,.1,fy)*(1-.35*fy),g=fbm(x*30,y*30,4,30,3),li=smooth(.6,.75,fbm(x*10,y*10,4,10,31));
    let c=mixc([.72,.43,.28],[.86,.62,.42],r);c=mixc(c,[.55,.36,.27],r2>.8?.7:0);c=mixc(c,[.74,.70,.52],li*.45);const s=(.42+.58*Math.pow(h,.55))*(.62+.38*e)*(.85+g*.3);return[c[0]*s,c[1]*s,c[2]*s,h*.8+e*.5+g*.12]},3.2);
  // ashlar: long and short blocks alternating, as in the emiral walls (4 m × 4 m)
  TX.stone=bake(n,(x,y)=>{const R=7,Y=y*R,j=Math.floor(Y),fy=Y-j,o=j%2*.13;let X=((x+o)%1)*8,i=0,w=0,p=0;for(;;){w=(i%2)?.55:1.45;if(p+w>X||i>12)break;p+=w;i++}const fx=X-p,ed=Math.min(fx,w-fx)*.5,ey=Math.min(fy,1-fy)*.57,m=smooth(.0,.05,Math.min(ed,ey)+fbm(x*32,y*32,3,32,3)*.03-.015),r=hash(i%8,j,4),g=fbm(x*20,y*20,5,20,6),pit=smooth(.62,.75,fbm(x*48,y*48,3,48,11));
    let c=mixc([.78,.66,.48],[.90,.80,.62],r);c=mixc([.66,.55,.41],c,m);const s=.82+g*.32-pit*.12;return[c[0]*s,c[1]*s,c[2]*s,m*.45+g*.35-pit*.3]},2.2,.25);
  TX.wood=bake(n,(x,y)=>{const j=Math.floor(x*4),fx=x*4-j,g=fbm(x*60+fbm(x*8,y*2,3,8)*3,y*2.0,4,0,j),k=fbm(x*120,y*6,2,120,2),m=smooth(0,.03,Math.min(fx,1-fx)),s=(.35+.65*m)*(.7+hash(j,0,3)*.35);const c=mixc([.36,.23,.13],[.62,.44,.27],g*.7+k*.3);return[c[0]*s,c[1]*s,c[2]*s,m*.5+g*.4]},2);
  TX.ground=bake(n,(x,y)=>{const a=fbm(x*8,y*8,5,8,3),b=fbm(x*50,y*50,3,50,8),p=smooth(.63,.72,noise(x*46,y*46,46,2));const s=.74+a*.35+b*.2+p*.05;return[s*.86,s*.84,s*.80,a*.4+b*.4+p*.05]},1.6);
  // river cobbles set in earth
  TX.cobble=bake(n,(x,y)=>{const K=14,X=x*K,Y=y*K,i=Math.floor(X),j=Math.floor(Y);let d1=9,d2=9,id=0;for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){const u=(i+a+K)%K,v=(j+b+K)%K,dx=i+a+.5+(hash(u,v,1)-.5)*.75-X,dy=j+b+.5+(hash(u,v,2)-.5)*.75-Y,d=Math.hypot(dx,dy);if(d<d1){d2=d1;d1=d;id=hash(u,v,3)}else if(d<d2)d2=d}
    const m=smooth(.02,.28,d2-d1),g=fbm(x*30,y*30,3,30,5),s=(.5+.5*m)*(.72+id*.25+g*.14);return[s*.80,s*.73,s*.62,Math.sqrt(m)*.9+g*.15]},2.6);
  TX.marble=bake(256,(x,y)=>{const v=Math.abs(Math.sin((x*3+fbm(x*5,y*5,5,5,2)*4)*Math.PI)),s=.78+.2*Math.pow(v,.35)+fbm(x*20,y*20,3,20)*.06;return[s,s*.965,s*.92,s]},.5);
  TX.silk=bake(256,(x,y)=>{const a=Math.sin(x*256*Math.PI/2)*.5+.5,b=Math.sin(y*256*Math.PI/2)*.5+.5,sl=noise(x*6,y*90,90,3),s=.86+sl*.10+a*b*.05;return[s,s*.965,s*.89,a*.3+b*.3+sl*.4]},.7);
  TX.puff=(()=>{const[c,g]=canvas(128),im=g.createImageData(128,128);for(let y=0,k=0;y<128;y++)for(let x=0;x<128;x++,k+=4){const d=Math.hypot(x-64,y-64)/64,a=clamp((1-d*d)*1.5*(fbm(x/22,y/22,4,0,4)*1.7-.35*d-.2));im.data[k]=im.data[k+1]=im.data[k+2]=255;im.data[k+3]=a*(1-smooth(.75,1,d))*255}g.putImageData(im,0,0);return tex(c,{wrap:false})})();
  // one feather: colour comes from the mesh, this gives barbs, shaft and the torn edge
  TX.feather=(()=>{const W=128,H=512,[c,g]=canvas(W,H),im=g.createImageData(W,H);for(let y=0,k=0;y<H;y++)for(let x=0;x<W;x++,k+=4){const v=1-y/H,u=(x/W-.5)*2,au=Math.abs(u),s=y/H;let wd=Math.pow(Math.sin(Math.PI*Math.pow(clamp(v*.93+.035),.62)),.55)*.95;if(v>.86)wd*=Math.sqrt(clamp((1-v)/.14));if(v<.12)wd*=smooth(.03,.12,v);
      const barb=Math.sin((v*150-au*26))*.5+.5,nick=smooth(.78,.86,noise(v*26+(u>0?50:0),1,0,7))*au*.7,ed=wd-nick*.45-barb*.012;const shaft=au<.045*(1.25-v)+.012,a=shaft&&v<.985||au<ed?1:0;const t=.74+.2*barb+.12*noise(v*60,au*3,0,2)-au*.12;const q=shaft?1:clamp(t)*.93;im.data[k]=q*255;im.data[k+1]=q*(shaft?245:253);im.data[k+2]=q*(shaft?225:248);im.data[k+3]=a*255}g.putImageData(im,0,0);const t=tex(c,{wrap:false});return t})();
  const leaf=(draw,w=256,h=256)=>{const[c,g]=canvas(w,h);draw(g,w,h,rng(5));return tex(c,{wrap:false})};
  const blade=(g,x,y,a,l,w,col)=>{g.save();g.translate(x,y);g.rotate(a);g.fillStyle=col;g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(w,-l*.5,0,-l);g.quadraticCurveTo(-w,-l*.5,0,0);g.fill();g.restore()};
  TX.olive=leaf((g,w,h,r)=>{for(let i=0;i<34;i++){const a=r()*6.28,d=Math.sqrt(r())*w*.34,x=w/2+Math.cos(a)*d,y=h/2+Math.sin(a)*d,b=r()*6.28;for(let k=0;k<9;k++){const s=(k/9)*46,q=110+r()*95|0;blade(g,x+Math.sin(b)*s,y-Math.cos(b)*s,b+(k%2?.9:-.9),26,5,`rgb(${q*.92|0},${q},${q*.72|0})`)}}});
  TX.cypress=leaf((g,w,h,r)=>{for(let i=0;i<420;i++){const a=r()*6.28,d=Math.sqrt(r())*w*.42,q=70+r()*110|0;blade(g,w/2+Math.cos(a)*d,h/2+Math.sin(a)*d,(r()-.5)*1.3,30,4.5,`rgb(${q*.8|0},${q},${q*.62|0})`)}});
  TX.palm=leaf((g,w,h,r)=>{for(let i=0;i<64;i++){const v=i/64,y=h*(1-v),L=w*.48*Math.pow(Math.sin(Math.PI*clamp(v*.86+.12)),.6);for(const s of[-1,1]){const q=130+r()*90|0;blade(g,w/2,y,s*(1.12-v*.45+r()*.12),L*(.86+r()*.2),4.2,`rgb(${q*.86|0},${q},${q*.5|0})`)}}g.fillStyle='rgb(190,170,110)';g.fillRect(w/2-2.5,0,5,h)});
  TX.regolith=bake(n,(x,y)=>{const a=fbm(x*10,y*10,5,10,3),b=fbm(x*64,y*64,2,64,9);let h=a*.4+b*.16+fbm(x*170,y*170,2,170,4)*.10;const r=rng(6);if(!TX.rc)TX.rc=[...Array(60)].map(()=>[r(),r(),.006+.035*r()**4]);for(const[u,v,q]of TX.rc){let dx=Math.abs(x-u),dy=Math.abs(y-v);dx=Math.min(dx,1-dx);dy=Math.min(dy,1-dy);const d=Math.hypot(dx,dy)/q;if(d<2)h+=(d<1?-1+d*d*1.25:.25*Math.exp(-(d-1)*4))*q*7}const s=.78+a*.25+b*.1;return[s,s*.985,s*.96,h]},2.2);
  TX.lattice=(()=>{const[c,g]=canvas(256);g.fillStyle='#000';g.fillRect(0,0,256,256);g.strokeStyle='#fff';g.lineWidth=9;for(let y=0;y<4;y++)for(let x=0;x<4;x++){const X=x*64+32,Y=y*64+32;g.beginPath();for(let k=0;k<17;k++){const a=k*Math.PI/8,q=k%2?15:30;g.lineTo(X+Math.cos(a)*q,Y+Math.sin(a)*q)}g.stroke();g.strokeRect(X-32,Y-32,64,64)}return c})();
}

// ---------------------------------------------------------------- atmosphere shared by every material
const f3=()=>new Float32Array(3);
export const AIR={sun:{value:f3()},fogCol:{value:f3()},fogSun:{value:f3()},fogP:{value:new Float32Array([.0004,0,.02,.0001])},time:{value:0},zen:{value:f3()},hor:{value:f3()},sunCol:{value:f3()},sky:{value:new Float32Array([.5,0,1,1])}/*cloud,stars,sunDisc,glow*/,night:{value:0},wind:{value:1}};
const FOGF=/*glsl*/`
uniform vec3 uSun,uFogCol,uFogSun;uniform vec4 uFogP;
vec3 airFog(vec3 c,vec3 ray){float d=length(ray);vec3 r=ray/max(d,1e-4);float k=uFogP.z,h=cameraPosition.y-uFogP.y,a=r.y*k;
 float od=uFogP.x*exp(clamp(-k*h,-20.,3.))*(abs(a)>1e-4?(1.-exp(clamp(-d*a,-20.,20.)))/a:d)+uFogP.w*d;float f=1.-exp(-max(od,0.));
 float s=max(dot(r,uSun),0.);return mix(c,mix(uFogCol,uFogSun,pow(s,8.)*.85+pow(s,2.)*.15),f);}`;
export const fogUniforms={uSun:AIR.sun,uFogCol:AIR.fogCol,uFogSun:AIR.fogSun,uFogP:AIR.fogP};
export {FOGF};
{const C=THREE.ShaderChunk;C.fog_pars_vertex='#ifdef USE_FOG\nvarying vec3 vRay;\n#endif';C.fog_vertex='#ifdef USE_FOG\nvRay=transpose(mat3(viewMatrix))*mvPosition.xyz;\n#endif';C.fog_pars_fragment='#ifdef USE_FOG\nvarying vec3 vRay;'+FOGF+'\n#endif';C.fog_fragment='#ifdef USE_FOG\ngl_FragColor.rgb=airFog(gl_FragColor.rgb,vRay);\n#endif';
 for(const k of['standard','physical','basic','lambert','points','sprite'])for(const u in fogUniforms)THREE.ShaderLib[k].uniforms[u]={value:fogUniforms[u].value}}

// add GLSL to a built-in material. o: {u:uniforms, vp:vertex declarations, v:after begin_vertex, fp, f:after emissive, c:after color}
export function patch(m,o){m.onBeforeCompile=s=>{Object.assign(s.uniforms,o.u||{},{uTime:AIR.time,uWind:AIR.wind});
  s.vertexShader='uniform float uTime,uWind;\n'+(o.vp||'')+'\n'+s.vertexShader;if(o.v)s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+o.v);if(o.vn)s.vertexShader=s.vertexShader.replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n'+o.vn);
  s.fragmentShader='uniform float uTime;\n'+(o.fp||'')+'\n'+s.fragmentShader;if(o.c)s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+o.c);if(o.f)s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+o.f);if(o.r)s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+o.r)};
  m.customProgramCacheKey=()=>o.key;return m}
export const std=(o={})=>new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0,...o});
// light glowing through thin things (leaves, silk, feathers): uses the shared sun
export const GLOW=(k,col='diffuseColor.rgb')=>`{vec3 gN=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));vec3 gL=normalize((viewMatrix*vec4(uSunG,0.)).xyz);vec3 gV=normalize(vViewPosition);float b=max(-dot(gN,gL)*sign(dot(gN,gV)),0.);totalEmissiveRadiance+=${col}*uSunColG*b*${k};}`;
export const glowU={uSunG:AIR.sun,uSunColG:AIR.sunCol};
export const glowP='uniform vec3 uSunG,uSunColG;';

// ---------------------------------------------------------------- sky
export const SKYF=/*glsl*/`
uniform vec3 uZen,uHor,uSunCol;uniform vec4 uSky;uniform float uTime;uniform sampler2D tN;
vec3 skyBase(vec3 d){float y=max(d.y,0.);vec3 h=mix(uFogCol,uHor,smoothstep(0.,.10,y));vec3 c=mix(h,uZen,1.-pow(1.-y,3.2));float s=max(dot(d,uSun),0.);
 c=mix(c,uFogSun,(pow(s,5.)*.45*(1.-y)+pow(s,2.)*.18*exp(-y*5.))*uSky.w);c+=uSunCol*(pow(s,90.)*.10+pow(s,900.)*.35)*uSky.z;return c;}`;
export const skyUniforms={...fogUniforms,uZen:AIR.zen,uHor:AIR.hor,uSunCol:AIR.sunCol,uSky:AIR.sky,uTime:AIR.time,tN:{value:null}};
export function makeSky(){skyUniforms.tN.value=TX.noise;
  const m=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{...skyUniforms,uGnd:{value:0}},vertexShader:`varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}`,
  fragmentShader:FOGF+SKYF+/*glsl*/`varying vec3 vD;uniform float uGnd;
  float cl(vec2 p){return texture2D(tN,p).r*.62+texture2D(tN,p*2.7+.3).r*.26+texture2D(tN,p*7.3).g*.12;}
  void main(){vec3 d=normalize(vD);vec3 c=skyBase(d);
   if(d.y>0.){ if(uSky.y>0.){vec3 q=d*260.;vec3 i=floor(q);vec3 f=fract(q)-.5;float h=fract(sin(dot(i,vec3(12.9,78.2,37.7)))*43758.5);float h2=fract(h*917.3);float s=step(.9935,h)*smoothstep(.42,.05,length(f))*(.35+h2*1.6)*(.75+.25*sin(uTime*(1.+h2*4.)+h*90.));float mw=pow(max(0.,1.-abs(dot(d,normalize(vec3(.55,.35,-.62))))*2.4),2.)*texture2D(tN,d.xz*.9).r;c+=(vec3(.85,.9,1.)*s*1.6+vec3(.10,.10,.14)*mw)*uSky.y*smoothstep(0.,.25,d.y);}
    vec2 p=d.xz/(d.y+.12)*.10+vec2(uTime*.0009,uTime*.0004);float n=cl(p),k=smoothstep(1.-uSky.x*.62,1.12-uSky.x*.45,n*1.45);float n2=cl(p+normalize(uSun.xz+1e-3)*.012);float lit=clamp(.55+(n-n2)*5.,0.,1.);float s=max(dot(d,uSun),0.);
    vec3 cc=mix(uZen*.55+uHor*.32,mix(uHor,uFogSun,.5)*1.12+uSunCol*.05,lit)+uSunCol*pow(s,14.)*.22*(1.-k*.6);c=mix(c,cc,k*smoothstep(.0,.16,d.y)*.9);
    float disc=smoothstep(.99985,.99993,dot(d,uSun))*uSky.z;c+=uSunCol*disc*14.*(1.-k*.8);}
   else c=mix(c,uGnd>0.?mix(uFogCol*.45,vec3(.20,.14,.09)*(uSunCol*.30+uZen),.7):uFogCol,smoothstep(0.,uGnd>0.?-.12:-.02,d.y));
   gl_FragColor=vec4(c,1.);}`});
  const o=new THREE.Mesh(new THREE.IcosahedronGeometry(1,3),m);o.frustumCulled=false;o.renderOrder=-10;return o}

// time-of-day presets (hex colours, then intensities). az: 0=east, 90=south, 180=west
const P=(o)=>({...o,zen:rgb(o.zen),hor:rgb(o.hor),fog:rgb(o.fog),fsun:rgb(o.fsun),sun:rgb(o.sun)});
export const TIMES={
  dawn:P({az:22,el:3.2,zen:'#2f4a80',hor:'#d99a86',fog:'#c79a90',fsun:'#ffb368',sun:'#ffa45c',si:3.4,ei:.75,fd:.0021,fk:.045,fw:.00016,cloud:.56,stars:.12,exp:1.12}),
  morn:P({az:34,el:19,zen:'#3a6fb4',hor:'#c4cfd6',fog:'#cfc6b6',fsun:'#ffe0ac',sun:'#ffd3a0',si:4.6,ei:.9,fd:.0005,fk:.03,fw:.00010,cloud:.45,stars:0,exp:.98}),
  gold:P({az:152,el:21,zen:'#2f6cb8',hor:'#bfd0da',fog:'#d3c5a8',fsun:'#ffdfa0',sun:'#ffcf92',si:5,ei:.95,fd:.00035,fk:.022,fw:.000085,cloud:.52,stars:0,exp:.98}),
  late:P({az:168,el:12,zen:'#3a60a0',hor:'#e6b98e',fog:'#d8ae88',fsun:'#ffb765',sun:'#ffbd80',si:5.2,ei:1.1,fd:.0006,fk:.03,fw:.00012,cloud:.55,stars:0,exp:1.05}),
  dusk:P({az:178,el:-5,zen:'#0c1534',hor:'#4a3f62',fog:'#2a2b48',fsun:'#9c5a50',sun:'#8ea4d8',si:1.5,ei:1.9,fd:.0009,fk:.035,fw:.00010,cloud:.4,stars:1,exp:1.5,moonlight:[-60,38]})};
export function mixTime(a,b,t){const o={};for(const k in a){const x=a[k],y=b[k];o[k]=Array.isArray(x)&&x.length==3?x.map((q,i)=>lerp(q,y[i],t)):typeof x=='number'?lerp(x,y??x,t):x}return o}
export function sunVec(az,el){const a=az*Math.PI/180,e=el*Math.PI/180;return V(Math.cos(a)*Math.cos(e),Math.sin(e),Math.sin(a)*Math.cos(e))}
export function setAir(p){const d=sunVec(p.az,p.el);AIR.sun.value.set([d.x,d.y,d.z]);AIR.zen.value.set(p.zen);AIR.hor.value.set(p.hor);AIR.fogCol.value.set(p.fog);AIR.fogSun.value.set(p.fsun);const k=p.el<0?.0:p.si*.55;AIR.sunCol.value.set(p.sun.map(x=>x*k));AIR.fogP.value.set([p.fd,p.fy??2,p.fk,p.fw]);AIR.sky.value.set([p.cloud,p.stars,p.el<-1?0:1,1])}

// ---------------------------------------------------------------- the lens: HDR target, AO, depth of field, bloom, sun shafts, grade
const FS='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class Lens{
  constructor(r){this.r=r;this.cam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);this.q=new THREE.Mesh(new THREE.PlaneGeometry(2,2));this.q.frustumCulled=false;this.s=new THREE.Scene();this.s.add(this.q);const H=THREE.HalfFloatType;
    this.main=new THREE.WebGLRenderTarget(4,4,{type:H,samples:Q.low?2:4});this.main.depthTexture=new THREE.DepthTexture(4,4,THREE.UnsignedIntType);
    const rt=()=>new THREE.WebGLRenderTarget(4,4,{type:H,depthBuffer:false});this.b=[0,1,2,3,4,5].map(rt);this.u=[0,1,2,3,4].map(rt);this.rays=rt();this.rays2=rt();this.dof=rt();this.ao=rt();this.ao2=rt();this.prev=new THREE.WebGLRenderTarget(4,4,{depthBuffer:false});
    const m=(f,u)=>new THREE.ShaderMaterial({vertexShader:FS,fragmentShader:'varying vec2 vUv;\n'+f,uniforms:u,depthTest:false,depthWrite:false});const t=()=>({value:null}),v2=()=>({value:new THREE.Vector2()});
    this.mDown=m(`uniform sampler2D t;uniform vec2 px;uniform float th;void main(){vec3 c=vec3(0.);float w=0.;for(int i=0;i<4;i++){vec2 o=vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.);vec3 s=min(texture2D(t,vUv+o*px).rgb,vec3(24.));float l=max(s.r,max(s.g,s.b));float k=th>0.?1./(1.+l*.5):1.;if(th>0.)s*=max(l-th,0.)/max(l,1e-3);c+=s*k;w+=k;}gl_FragColor=vec4(c/w,1.);}`,{t:t(),px:v2(),th:{value:0}});
    this.mUp=m(`uniform sampler2D t,t2;uniform vec2 px;uniform float k;void main(){vec3 c=texture2D(t,vUv).rgb*4.;c+=(texture2D(t,vUv+px*vec2(1,0)).rgb+texture2D(t,vUv-px*vec2(1,0)).rgb+texture2D(t,vUv+px*vec2(0,1)).rgb+texture2D(t,vUv-px*vec2(0,1)).rgb)*2.;c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb;gl_FragColor=vec4(c/16.*k+texture2D(t2,vUv).rgb,1.);}`,{t:t(),t2:t(),px:v2(),k:{value:1}});
    this.mRays=m(`uniform sampler2D t;uniform vec2 sp;uniform float len,dc;void main(){vec2 d=(sp-vUv)*len/14.;vec2 p=vUv;vec3 c=vec3(0.);float w=1.,s=0.;for(int i=0;i<14;i++){c+=texture2D(t,p).rgb*w;s+=w;w*=dc;p+=d;}gl_FragColor=vec4(c/s,1.);}`,{t:t(),sp:v2(),len:{value:1},dc:{value:.92}});
    const DZ='uniform sampler2D tD;uniform vec2 nf;float dz(vec2 p){float z=texture2D(tD,p).r;return nf.x*nf.y/(nf.y-z*(nf.y-nf.x));}\n';
    this.mAO=m(DZ+`uniform vec2 px;uniform vec2 pr;uniform float rad;float r(vec2 c){return fract(52.9829189*fract(dot(c,vec2(.06711056,.00583715))));}vec3 P(vec2 u){float z=dz(u);return vec3((u*2.-1.)*pr*z,-z);}
      void main(){vec3 p=P(vUv);if(-p.z>220.){gl_FragColor=vec4(1.);return;}vec3 a=P(vUv+vec2(px.x,0.))-p,b=p-P(vUv-vec2(px.x,0.)),c=P(vUv+vec2(0.,px.y))-p,d=p-P(vUv-vec2(0.,px.y));vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));float R=rad*clamp(-p.z*.06,.12,1.6);float ph=r(gl_FragCoord.xy)*6.283,o=0.;for(int i=0;i<12;i++){float f=(float(i)+.5)/12.;float g=ph+float(i)*2.39996;vec2 u=vUv+vec2(cos(g),sin(g))*sqrt(f)*R/(-p.z)/pr*.5;vec3 v=P(u)-p;float l=length(v);o+=max(dot(v,n)/max(l,1e-4)-.08,0.)*smoothstep(R*1.6,R*.2,l);}gl_FragColor=vec4(vec3(mix(clamp(1.-o/12.*2.6,0.,1.),1.,smoothstep(90.,220.,-p.z))),1.);}`,{tD:t(),nf:v2(),px:v2(),pr:v2(),rad:{value:1}});
    this.mBlur=m(DZ+`uniform sampler2D t;uniform vec2 px;void main(){float z=dz(vUv),c=0.,w=0.;for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){vec2 u=vUv+(vec2(x,y)+.5)*px;float k=1./(1.+abs(dz(u)-z)*24./max(z*.1,.2));c+=texture2D(t,u).r*k;w+=k;}gl_FragColor=vec4(c/w);}`,{t:t(),tD:t(),nf:v2(),px:v2()});
    const COC='uniform vec3 fo;float coc(float z){return clamp((abs(z-fo.x)-fo.z)/z*fo.y,0.,1.);}\n';
    this.mDof=m(DZ+COC+`uniform sampler2D t;uniform float asp;void main(){float z=dz(vUv),c0=coc(z);vec3 c=texture2D(t,vUv).rgb;float w=1.;float j=6.283*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));for(int i=1;i<36;i++){float f=sqrt(float(i)/36.),a=float(i)*2.39996+j;vec2 o=vec2(cos(a),sin(a)*asp)*f*.017;vec2 u=vUv+o;float zs=dz(u),cs=coc(zs);float k=smoothstep(f-.12,f+.05,zs<z?cs:min(cs,max(c0,.0)));vec3 s=min(texture2D(t,u).rgb,vec3(9.));c+=s*k;w+=k;}gl_FragColor=vec4(c/w,1.);}`,{t:t(),tD:t(),nf:v2(),fo:{value:V()},asp:{value:1.7}});
    this.mOut=m(DZ+COC+`uniform sampler2D t,tB,tR,tF,tA,tP;uniform float exp_,bl,ry,ti,fade,prevK,vig,sat,warm,useD,useA,dirt;uniform vec3 fadeCol;uniform vec2 res;
      vec3 aces(vec3 v){v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v;vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.432951)+.238081;return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.);}
      float r(vec2 c){return fract(sin(dot(c,vec2(12.9898,78.233)))*43758.5453);}
      void main(){vec2 q=vUv-.5;vec3 c=texture2D(t,vUv).rgb;if(useA>0.)c*=mix(1.,texture2D(tA,vUv).r,useA);if(useD>0.){float k=coc(dz(vUv));c=mix(c,texture2D(tF,vUv).rgb,smoothstep(.02,.22,k));}
       c+=texture2D(tB,vUv).rgb*bl+texture2D(tR,vUv).rgb*ry;c*=exp_;c*=mix(1.,smoothstep(1.05,.25,length(q*vec2(1.,.9))),vig);c=aces(c*1.12);
       float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,sat);c=mix(c,c*mix(vec3(.93,.98,1.07),vec3(1.045,1.0,.93),smoothstep(.05,.7,l)),warm);c=pow(max(c,0.),vec3(1./2.2));c+=(r(vUv*res+fract(ti)*91.)-.5)*.030*(1.-l*.6);
       c=mix(c,fadeCol,fade);if(prevK>0.)c=mix(c,texture2D(tP,vUv).rgb,prevK);gl_FragColor=vec4(c,1.);}`,
      {t:t(),tB:t(),tR:t(),tF:t(),tA:t(),tP:t(),tD:t(),nf:v2(),fo:{value:V()},exp_:{value:1},bl:{value:.05},ry:{value:0},ti:{value:0},fade:{value:0},prevK:{value:0},vig:{value:.55},sat:{value:1.08},warm:{value:1},useD:{value:0},useA:{value:1},dirt:{value:0},fadeCol:{value:V(0,0,0)},res:v2()});
    this.o={exp:1,focus:0,blur:0,range:0,rays:0,bloom:1,fade:0,fadeCol:[0,0,0],prev:0,ao:1,sun:null,vig:.55,sat:1.08}}
  size(w,h){w=Math.max(2,w|0);h=Math.max(2,h|0);this.w=w;this.h=h;this.main.setSize(w,h);this.prev.setSize(w,h);let a=w,b=h;const d=n=>[Math.max(1,w/n|0),Math.max(1,h/n|0)];this.b.forEach((x,i)=>x.setSize(...d(2<<i)));this.u.forEach((x,i)=>x.setSize(...d(2<<i)));this.rays.setSize(...d(4));this.rays2.setSize(...d(4));this.dof.setSize(...d(2));this.ao.setSize(...d(2));this.ao2.setSize(...d(2))}
  pass(m,rt){this.q.material=m;this.r.setRenderTarget(rt);this.r.render(this.s,this.cam)}
  hold(){this.mOut.uniforms.prevK.value=0;this.mOut.uniforms.tP.value=null;this.pass(this.mOut,this.prev)}     // freeze the last frame for a dissolve
  render(scene,cam){const r=this.r,o=this.o,{w,h}=this;r.setRenderTarget(this.main);r.render(scene,cam);const T=this.main.texture,D=this.main.depthTexture,nf=[cam.near,cam.far];
    const U=this.mOut.uniforms,ao=o.ao>0&&!Q.low;
    if(ao){const u=this.mAO.uniforms,ty=Math.tan(cam.fov*Math.PI/360);u.tD.value=D;u.nf.value.set(...nf);u.px.value.set(1/w,1/h);u.pr.value.set(ty*cam.aspect,ty);u.rad.value=o.aoR||1;this.pass(this.mAO,this.ao);const b=this.mBlur.uniforms;b.t.value=this.ao.texture;b.tD.value=D;b.nf.value.set(...nf);b.px.value.set(2/w,2/h);this.pass(this.mBlur,this.ao2)}
    const df=o.blur>0;if(df){const u=this.mDof.uniforms;u.t.value=T;u.tD.value=D;u.nf.value.set(...nf);u.fo.value.set(o.focus,o.blur,o.range);u.asp.value=w/h;this.pass(this.mDof,this.dof)}
    let src=T,sw=w,sh=h;this.b.forEach((b,i)=>{const u=this.mDown.uniforms;u.t.value=src;u.px.value.set(.5/sw,.5/sh);u.th.value=i?0:.9;this.pass(this.mDown,b);src=b.texture;sw=b.width;sh=b.height});
    let up=this.b[5];for(let i=4;i>=0;i--){const u=this.mUp.uniforms;u.t.value=up.texture;u.t2.value=this.b[i].texture;u.px.value.set(1/up.width,1/up.height);u.k.value=.95;this.pass(this.mUp,this.u[i]);up=this.u[i]}
    let ray=0;if(o.rays>0&&o.sun){const p=o.sun.clone().multiplyScalar(500).add(cam.position).project(cam);if(p.z<1){const e=Math.max(Math.abs(p.x),Math.abs(p.y));ray=o.rays*(1-smooth(1,1.9,e));if(ray>0){this.mRays.uniforms.t.value=this.b[1].texture;this.mRays.uniforms.sp.value.set(p.x*.5+.5,p.y*.5+.5);const q=this.mRays.uniforms;q.len.value=1;q.dc.value=.92;this.pass(this.mRays,this.rays2);q.t.value=this.rays2.texture;q.len.value=1/14;q.dc.value=1;this.pass(this.mRays,this.rays)}}}
    U.t.value=T;U.tB.value=up.texture;U.tR.value=this.rays.texture;U.tF.value=this.dof.texture;U.tA.value=this.ao2.texture;U.tP.value=this.prev.texture;U.tD.value=D;U.nf.value.set(...nf);U.fo.value.set(o.focus,o.blur,o.range);U.exp_.value=o.exp;U.bl.value=.045*o.bloom;U.ry.value=ray*.30;U.ti.value=(U.ti.value+.0137)%1;U.fade.value=o.fade;U.fadeCol.value.set(...o.fadeCol);U.prevK.value=o.prev;U.useD.value=df?1:0;U.useA.value=ao?o.ao*.85:0;U.vig.value=o.vig;U.sat.value=o.sat;U.res.value.set(w,h);
    this.pass(this.mOut,null)}
}
export function envFrom(r,scene){const p=new THREE.PMREMGenerator(r),t=p.fromScene(scene,.02).texture;p.dispose();return t}
