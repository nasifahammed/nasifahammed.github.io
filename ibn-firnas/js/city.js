// 9th-century Córdoba: courtyard houses, lanes, walls, the emiral Great Mosque (after the enlargement of 848), waterwheel.
import {THREE,V,Q,Geo,M4,rgb,std,patch,TX,rng,noise,clamp,lerp,smooth,AIR,GLOW,glowU,glowP} from './core.js';
import {height,cityMask,riverZ,MOSQUE,BRIDGE,walkY} from './land.js';
const WH=[1,1,1],WOOD=[.62,.52,.44],DARK=[-1,-1,-1];
export const warp=(x,z)=>[x+7*Math.sin(z/70+1)+4*Math.sin(x/53+z/90),z+7*Math.sin(x/80)+4*Math.sin(z/47+x/110)];
const PX=32.4,PZ=32.4;
// roof slope between an eave edge a-b and ridge edge d-c; near version has every curved tile modelled
function slope(g,a,b,c,d,near){const L=Math.hypot(b[0]-a[0],b[2]-a[2]),S=Math.hypot(d[0]-a[0],d[1]-a[1],d[2]-a[2]);const A=V(...a),B=V(...b),C=V(...c),D=V(...d),n=V().crossVectors(B.clone().sub(A),D.clone().sub(A)).normalize(),cols=Math.max(1,Math.round(L/.26)),nu=near?cols*3:1,p=V(),q=V();
  g.grid(nu,1,(u,v)=>{p.lerpVectors(A,B,u);q.lerpVectors(D,C,u);p.lerp(q,v).addScaledVector(n,near?.085*[0,.9,.9][Math.round(u*cols*3)%3]:.05);return[p.x,p.y,p.z]},WH,{su:cols/8,sv:S/2.4})}
const PITCH=.44,EV=.42;
function gable(R,W,x,z,w,d,h,alongX,near){const hw=(alongX?d:w)/2,hl=(alongX?w:d)/2+.18,rise=hw*PITCH,e=hw+EV,ey=h-EV*PITCH+.04;const T=(l,s,y)=>alongX?[x+l,y,z+s]:[x-s,y,z+l];
  slope(R,T(-hl,e,ey),T(hl,e,ey),T(hl,0,h+rise),T(-hl,0,h+rise),near);slope(R,T(hl,-e,ey),T(-hl,-e,ey),T(-hl,0,h+rise),T(hl,0,h+rise),near);
  R.tube([T(-hl,0,h+rise+.03),T(hl,0,h+rise+.03)],.15,near?8:5,[.92,.92,.92],{su:.5,sv:.4});
  const g=hl-.18;for(const s of[1,-1]){const a=T(s*g,hw,h),b=T(s*g,-hw,h),c=T(s*g,0,h+rise),k=W.count,nn=alongX?[s,0,0]:[0,0,s];[a,b,c].forEach((p,i)=>W.v(...p,...nn,[0,hw*2,hw][i],i==2?rise:0,WH));s>0==true?W.i.push(k,k+1,k+2):W.i.push(k,k+2,k+1)}
  // eave underside
  for(const s of[1,-1]){const a=T(-hl*s,s*hw,h-.02),b=T(hl*s,s*hw,h-.02),c=T(hl*s,s*e,ey-.03),dd=T(-hl*s,s*e,ey-.03);R.quad(dd,c,b,a,[.4,.4,.4]);R.quad(a,b,c,dd,[.4,.4,.4])}
  return rise}
const walls=(W,x,z,w,d,h,c=WH,top)=>{W.box(x,-3.5,z,w,3.5,d,c.map(v=>v*.7),{noTop:1});W.box(x,0,z,w,Math.min(1.1,h),d,c,{ao:.66,noTop:1});W.box(x,1.1,z,w,h-1.1,d,c,{noTop:!top})};
// put(geo, x,y,z, facing) — facing 0:+z 1:+x 2:-z 3:-x ; local frame has the wall in the xy plane looking at +z
const F=(x,y,z,f)=>M4(x,y,z,f*Math.PI/2);
const parts={};
function win(near,w=.62,h=.9){const g=new Geo();g.quad([-w/2,0,.02],[w/2,0,.02],[w/2,h,.02],[-w/2,h,.02],DARK);const f=.075;g.box(0,-.1,.03,w+.3,.1,.16,WOOD);g.box(0,h,.03,w+.3,.12,.12,WOOD);if(near){for(const s of[-1,1])g.box(s*(w/2+f/2),0,.03,f,h,.1,WOOD);for(let i=1;i<5;i++)g.box(-w/2+w*i/5,0,.035,.03,h,.03,WOOD);for(let i=1;i<6;i++)g.box(0,h*i/6,.045,w,.028,.03,WOOD)}return g}
export function horseshoe(r,over=.28,n=16){const P=[],a0=-over*Math.PI*.5;for(let i=0;i<=n;i++){const a=Math.PI-a0-(Math.PI-2*a0)*i/n;P.push([Math.cos(a)*r,Math.sin(a)*r])}return P}      // left springing → right springing
function door(near,w=1.25,h=2.35){const g=new Geo(),r=w/2/Math.cos(.28*Math.PI*.5)*1.02,P=horseshoe(r,.28,near?14:8),cy=h-r;const k=g.count;g.box(0,0,-.02,w,cy,.06,[.80,.62,.48]);for(let i=0;i<P.length-1;i++)g.quad([P[i][0],cy+P[i][1],.04],[P[i][0],cy-r*.45,.04],[P[i+1][0],cy-r*.45,.04],[P[i+1][0],cy+P[i+1][1],.04],[.80,.62,.48]);
  const R=1.26;for(let i=0;i<P.length-1;i++){const a=P[i],b=P[i+1],c=i%2?[.86,.8,.7]:[.72,.36,.24];g.quad([a[0],cy+a[1],.09],[b[0],cy+b[1],.09],[b[0]*R,cy+b[1]*R,.09],[a[0]*R,cy+a[1]*R,.09],c);if(near)g.quad([a[0],cy+a[1],.0],[b[0],cy+b[1],.0],[b[0],cy+b[1],.09],[a[0],cy+a[1],.09],c.map(v=>v*.6))}
  g.box(0,-.1,.1,w+.5,.14,.5,[.8,.74,.64]);if(near){for(let i=0;i<4;i++)g.box(-w/2+w*(i+.5)/4,.05,.05,w/4-.03,h-.55,.03,[.95,.72,.54]);for(let j=0;j<3;j++)for(let i=0;i<8;i++)g.box(-w/2+w*(i+.5)/8,.45+j*.62,.07,.035,.035,.03,[.22,.2,.18]);g.box(0,.0,.085,.035,h-.4,.02,[.3,.22,.17])}return g}
function house(seed,near){const r=rng(seed*977+5),W=new Geo(),R=new Geo(),D=new Geo(),S=6.75,t=4.3,two=()=>r()<.38,hh=()=>(two()?6.3:3.7)+r()*.7;const parts=[];
  const N={x:0,z:-S+t/2,w:S*2,d:t,h:hh(),ax:true},Z={x:0,z:S-t/2,w:S*2,d:t,h:hh(),ax:true},E={x:S-t/2,z:0,w:t-.02,d:S*2-t*2,h:3.5+r()*.5,ax:false},w={x:-S+t/2,z:0,w:t-.02,d:S*2-t*2,h:3.5+r()*.5,ax:false};
  const k=seed%6;if(k==0)E.wall=true;if(k==3)w.wall=true;if(k==1)Z.flat=true;if(k==4){N.flat=true;N.h=6.4}if(k==5)N.tower=true;
  for(const b of[N,Z,E,w]){if(b.wall){W.box(b.x+Math.sign(b.x)*(t/2-.2),-3.5,b.z,.4,6.4,b.d,WH,{});W.box(b.x+Math.sign(b.x)*(t/2-.2),2.9,b.z,.62,.12,b.d,[.8,.5,.36]);continue}
    if(b.flat){walls(W,b.x,b.z,b.w,b.d,b.h+.9,WH,false);const q=[[b.x-b.w/2+.3,b.h,b.z+b.d/2-.3],[b.x+b.w/2-.3,b.h,b.z+b.d/2-.3],[b.x+b.w/2-.3,b.h,b.z-b.d/2+.3],[b.x-b.w/2+.3,b.h,b.z-b.d/2+.3]];W.quad(...q,[.86,.76,.64]);for(let i=0;i<4;i++){const a=q[i],c=q[(i+1)%4];W.quad(c,a,[a[0],b.h+.9,a[2]],[c[0],b.h+.9,c[2]],[.9,.9,.9]);const o=(p)=>[p[0]+Math.sign(p[0]-b.x)*.3,b.h+.9,p[2]+Math.sign(p[2]-b.z)*.3];W.quad([a[0],b.h+.9,a[2]],o(a),o(c),[c[0],b.h+.9,c[2]],WH);W.quad(o(a),[a[0],b.h+.9,a[2]],[c[0],b.h+.9,c[2]],o(c),WH)}
      if(near)for(let i=0;i<4;i++)D.lathe(b.x-b.w/2+1+r()*(b.w-2),b.h,b.z+(r()-.5)*(b.d-1.6),[[.14,0],[.25,.22],[.22,.42],[.12,.52],[.15,.58]],9,[.78,.5,.36])}
    else{walls(W,b.x,b.z,b.w,b.d,b.h);gable(R,W,b.x,b.z,b.w,b.d,b.h,b.ax,near)}
    if(b.tower){const tx=-S+2.4,tz=-S+2.4,th=b.h+3.6;walls(W,tx,tz,4.4,4.4,th);gable(R,W,tx,tz,4.4,4.4,th,true,near);const a=win(near,.8,1.3);for(let f=0;f<4;f++){const s=2.2;D.add(a,F(tx+[0,s,0,-s][f],th-1.9,tz+[s,0,-s,0][f],f))}}}
  // openings on the street sides: few and high, as privacy asked
  const wn=win(near),ws=win(near,.4,.55);const side=(f,h)=>{for(let i=0;i<2+(r()*2|0);i++){const s=(r()-.5)*S*1.7,y=h>5.5&&r()<.65?4.4:2.15,p=[[s,S],[S,s],[-s,-S],[-S,-s]][f];if(f%2&&Math.abs(s)<S-t&&((f==1?E:w).wall||y>3))continue;D.add(y>4?wn:ws,F(p[0],y,p[1],f))}};
  side(0,Z.h);side(1,Math.max(N.h,4));side(2,N.h);side(3,4);const dr=door(near);D.add(dr,F(-1+r()*2,0,S,0));D.add(dr,F(-1+r()*2,0,-S,2));
  // patio: earth floor, well, pots, gallery posts
  const pq=S-t;W.quad([-pq-t,.05,pq],[pq+t,.05,pq],[pq+t,.05,-pq],[-pq-t,.05,-pq],[.72,.62,.5]);D.lathe(.5,0,-.6,[[.55,0],[.55,.7],[.42,.7],[.42,.1]],12,[.8,.74,.66]);if(near){for(let i=0;i<5;i++)D.lathe((r()-.5)*pq*1.7,0,(r()-.5)*pq*1.7,[[.13,0],[.23,.25],[.19,.45],[.1,.52],[.13,.6]],9,[.76,.46,.32]);for(const s of[-1,1])D.box(s*pq*.8,0,pq-.5,.14,2.7,.14,WOOD);D.box(0,2.7,pq-.5,pq*2,.16,.16,WOOD)}
  return[W.build(),R.build(),D.build()]}

export const mats={};
function makeMats(){mats.wall=patch(std({map:TX.plaster.map,normalMap:TX.plaster.normalMap,normalScale:new THREE.Vector2(.8,.8)}),{key:'wall',u:{uNight:AIR.night},vp:'varying vec4 vL;',v:'vL=vec4(position,0.);\n#ifdef USE_INSTANCING\nvL.w=fract(sin(dot(floor(instanceMatrix[3].xz),vec2(12.9,78.2)))*4375.5);\n#endif\n',fp:'uniform float uNight;varying vec4 vL;',f:'if(uNight>0.)totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.42,.12)*uNight*step(.30,vL.w)*5.*exp(-dot(vL.xz,vL.xz)*.13-max(vL.y,0.)*.28)*(.85+.15*sin(uTime*(6.+vL.w*7.)+vL.w*50.));'});mats.roof=std({map:TX.tile.map,normalMap:TX.tile.normalMap,roughness:.86});
  mats.det=patch(std({map:TX.wood.map,normalMap:TX.wood.normalMap}),{key:'det',u:{uNight:AIR.night},vp:'varying vec3 vI;',v:'vI=vec3(0.);\n#ifdef USE_INSTANCING\nvI=instanceMatrix[3].xyz;\n#endif\n',fp:'uniform float uNight;varying vec3 vI;',c:'float pane=step(vColor.r,-.01);if(pane>.5)diffuseColor.rgb=vec3(.022,.017,.012);',f:'if(pane>.5){float h=fract(sin(dot(floor(vI.xz),vec2(12.9,78.2)))*4375.5);totalEmissiveRadiance+=uNight*step(.42,h)*vec3(1.,.40,.10)*(3.2+.5*sin(uTime*(5.+h*6.)+h*40.))*(.6+h);}'});
  mats.stone=std({map:TX.stone.map,normalMap:TX.stone.normalMap});mats.cloth=patch(std({map:TX.silk.map,side:THREE.DoubleSide,roughness:.85}),{key:'cloth',u:glowU,vp:'attribute float aP;',fp:glowP,f:GLOW(.55),v:'transformed.y+=sin(uTime*1.9+position.x*1.3+position.z*.9)*.09*aP*uWind;transformed.x+=sin(uTime*2.3+position.y*1.7+position.z)*.10*aP*uWind;'})}

export const houses=[];const cells=new Map(),ck=(x,z)=>Math.floor(x/16)+','+Math.floor(z/16);
export function blocked(x,z,rad=.45){          // is this point inside a house or wall? returns the push-out vector
  const cx=Math.floor(x/16),cz=Math.floor(z/16);for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(const h of cells.get((cx+i)+','+(cz+j))||[]){const dx=x-h.x,dz=z-h.z,c=Math.cos(h.a),s=Math.sin(h.a),lx=dx*c-dz*s,lz=dx*s+dz*c,H=6.75*h.s+rad;if(Math.abs(lx)<H&&Math.abs(lz)<H){const px=H-Math.abs(lx),pz=H-Math.abs(lz);let ux=0,uz=0;if(px<pz)ux=Math.sign(lx)*px;else uz=Math.sign(lz)*pz;return[ux*c+uz*s,-ux*s+uz*c]}}return null}
export function makeCity(plants){makeMats();const G=new THREE.Group(),r=rng(711),K=Q.low?6:12;const near=[],far=[];for(let i=0;i<K;i++){near.push(house(i,!Q.low));far.push(house(i,false))}
  const tint=[ '#ffffff','#fbf3e4','#f3e3c8','#ecd2ac','#e4bf95','#dcae86','#f6ead6','#fff8ee','#e9d9c0'].map(h=>new THREE.Color(h));
  const inMosque=(x,z)=>Math.abs(x)<MOSQUE.w/2+15&&z>MOSQUE.z0-15&&z<MOSQUE.z1+15,inPal=(x,z)=>x>-186&&x<-82&&z>78&&z<196,inBath=(x,z)=>Math.hypot(x-96,z-22)<19,road=(x,z)=>Math.abs(x+62)<9&&z>120;
  for(let i=-11;i<11;i++)for(let j=-11;j<7;j++)for(let a=0;a<2;a++)for(let b=0;b<2;b++){const gx=i*PX+(a?1:-1)*7,gz=j*PZ+(b?1:-1)*7,[x,z]=warp(gx,gz);if(cityMask(x,z)<.93||z>riverZ(x)-118||inMosque(x,z)||inPal(x,z)||inBath(x,z)||road(x,z))continue;if(r()<.045){plants.userData.city(x,z,'p',.8+r()*.4);plants.userData.city(x+4,z+3,'o',.9);plants.userData.city(x-3,z-4,'c',.8);continue}
      const[x2,z2]=warp(gx+2,gz),an=Math.atan2(-(z2-z),x2-x),s=1+(r()-.5)*.03,q=(r()*4|0)*Math.PI/2,sy=.92+r()*.2;let y=1e9;for(const[u,v]of[[-6,-6],[6,-6],[6,6],[-6,6]])y=Math.min(y,height(x+u,z+v));houses.push({x,z,y:y+.12,a:an,s,m:M4(x,y+.12,z,an+q,[s,sy,s]),p:r()*K|0,c:tint[r()*tint.length|0].clone().multiplyScalar(.88+r()*.14),rc:new THREE.Color().setHSL(.05+r()*.03,.1,.80+r()*.2),near:-1});if(r()<.2)plants.userData.city(x+.4,z+.3,r()<.45?'p':'o',.62+r()*.3)}
  for(let k=0;k<46;k++){const x=(r()-.5)*1500,z=k%3?-420-r()*160:450+r()*230;if(Math.hypot(x+430,z+600)<190||cityMask(x,z)>.01)continue;const y=height(x,z);houses.push({x,z,y,a:0,s:1,m:M4(x,y-.4,z,r()*6),p:r()*K|0,c:tint[r()*9|0],rc:new THREE.Color(.9,.9,.9),near:-1})}
  houses.forEach(h=>{const k=ck(h.x,h.z);cells.has(k)||cells.set(k,[]);cells.get(k).push(h)});
  const mk=(P)=>P.map((g,i)=>[mats.wall,mats.roof,mats.det].map((m,j)=>{const c=houses.filter(h=>h.p==i).length,o=new THREE.InstancedMesh(g[j],m,c||1);o.castShadow=j<2;o.receiveShadow=true;o.frustumCulled=false;o.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array((c||1)*3).fill(1),3);G.add(o);return o}));const NM=mk(near),FM=mk(far);
  let lx=1e9,lz=0;const RN=Q.low?52:105;
  G.userData.lod=(x,z)=>{if(Math.hypot(x-lx,z-lz)<9)return;lx=x;lz=z;const cn=new Array(K*2).fill(0);for(const h of houses){const n=Math.hypot(h.x-x,h.z-z)<RN,M=(n?NM:FM)[h.p],i=cn[h.p*2+(n?0:1)]++;M.forEach((m,j)=>{h.m.toArray(m.instanceMatrix.array,i*16);if(j<2)(j?h.rc:h.c).toArray(m.instanceColor.array,i*3)})}for(let p=0;p<K;p++)for(const[A,o]of[[NM,0],[FM,1]])for(const m of A[p]){m.count=cn[p*2+o];m.visible=m.count>0;m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true}};
  G.add(cityWalls(),landmarks(),street(r),makeNoria());return G}

const merlon=(g,x,y,z,ry,c=WH)=>{g.box(x,y,z,.9,.45,.5,c,{ry});g.box(x,y+.45,z,.58,.4,.5,c,{ry});g.box(x,y+.85,z,.28,.35,.5,c,{ry})};       // stepped, as on the mosque
function mesh(g,m,s=true){const o=new THREE.Mesh(g.build(),m);o.castShadow=s;o.receiveShadow=true;return o}
export const wallSegs=[];
function cityWalls(){const g=new Geo(),P=[];for(let i=0;i<96;i++){const a=i/96*Math.PI*2,c=Math.cos(a),s=Math.sin(a),e=.5;let x=Math.sign(c)*Math.pow(Math.abs(c),e)*347,z=-62+Math.sign(s)*Math.pow(Math.abs(s),e)*287;z=Math.min(z,riverZ(x)-101);P.push([x,z])}
  for(let i=0;i<96;i++){const a=P[i],b=P[(i+1)%96],dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz);if(L<.5)continue;const mx=(a[0]+b[0])/2,mz=(a[1]+b[1])/2,ry=-Math.atan2(dz,dx),y=Math.min(height(...a),height(...b)),gate=Math.min(a[0],b[0])<=BRIDGE.x&&Math.max(a[0],b[0])>BRIDGE.x&&mz>100;wallSegs.push([a[0],a[1],b[0],b[1],gate]);
    if(gate){for(const s of[-1,1])g.box(BRIDGE.x+s*7,y-3,mz,6,17,8,WH);g.box(BRIDGE.x,y+7.5,mz,8.4,6.5,5,WH);for(let k=-4;k<5;k++)merlon(g,BRIDGE.x+k*2.2,y+14,mz+3.5,0);const dl=L/2;for(const s of[-1,1])g.box((BRIDGE.x+s*10+(s<0?Math.min(a[0],b[0]):Math.max(a[0],b[0])))/2,y-3,mz,Math.max(.5,Math.abs(BRIDGE.x+s*10-(s<0?Math.min(a[0],b[0]):Math.max(a[0],b[0])))),12,2.4,WH,{ry})}
    else{g.box(mx,y-4,mz,L+.6,13,2.4,WH,{ry});if(!Q.low||i%2)for(let k=0,n=L/1.7|0;k<n;k++){const u=(k+.5)/n;merlon(g,a[0]+dx*u,y+9,a[1]+dz*u,ry)}}
    if(i%3==0){g.box(a[0],y-4,a[1],6.4,16,6.4,WH,{ry});for(let k=0;k<4;k++)for(let q=0;q<3;q++)merlon(g,a[0]+(k<2?(q-1)*2.4:(k*2-5)*2.9),y+12,a[1]+(k<2?(k*2-1)*2.9:(q-1)*2.4),k<2?0:Math.PI/2)}}
  return mesh(g,mats.stone)}

// ---------------------------------------------------------------- the Great Mosque
export const HALL={x0:-37.95,z0:112,nx:11,px:6.9,nz:19,pz:3.3,floor:MOSQUE.y+.15,h:9.3};
export const hallMats=[];
function landmarks(){const G=new THREE.Group(),S=new Geo(),R=new Geo(),D=new Geo(),{w,z0,z1,y}=MOSQUE,X=w/2,HZ=HALL.z0,H=10.4;
  const wall=(x,z,sx,sz,h=H)=>S.box(x,y-3,z,sx,h+3,sz,WH);
  // courtyard walls and hall walls, with buttresses and stepped merlons
  const door2=gateway(),bigD=Geo.prototype.add;for(const s of[-1,1]){let z=z0;const doors=[84,126,152];for(const dz of[...doors,1e3]){const e=Math.min(dz-1.6,z1);wall(s*X,(z+e)/2,1.5,e-z,dz==84||z<HZ-5?8.4:H);z=dz+1.6;if(dz<1e3){const hh=(dz<HZ?8.4:H);S.box(s*X,y+4.6,dz,1.5,hh-4.6,3.2,WH);D.add(door2,M4(s*(X+.76),y,dz,s*Math.PI/2));D.add(door2,M4(s*(X-.76),y,dz,-s*Math.PI/2,[1,1,.4]))}}
    for(let z=z0+4;z<z1;z+=11.2){if(doors.some(d=>Math.abs(d-z)<4))z+=2.6;S.box(s*(X+1.2),y-3,z,1.5,(z<HZ?8.4:H)+2.2,2.1,WH)}for(let z=z0+1;z<z1;z+=1.75)merlon(S,s*X,y+(z<HZ?8.4:H),z,Math.PI/2)}
  wall(0,z1,w+1.5,1.6);wall(-21.5,z0,w/2-4,1.5,8.4);wall(21.5,z0,w/2-4,1.5,8.4);S.box(0,y+5,z0,9,3.4,1.5,WH);D.add(gateway(3.6,5),M4(0,y,z0-.76,Math.PI));
  for(let x=-X;x<=X;x+=1.75){merlon(S,x,y+H,z1,0);if(Math.abs(x+8)>3.6)merlon(S,x,y+8.4,z0,0)}for(let x=-X+4;x<X;x+=8)S.box(x,y-3,z1+1.2,2.1,H+2.2,1.5,WH);
  // eleven parallel gabled roofs, one per nave
  for(let i=0;i<HALL.nx;i++){const cx=HALL.x0+(i+.5)*HALL.px,W2=new Geo();gable(R,S,cx,(HZ+z1)/2-.2,HALL.px-.7,z1-HZ-1,y+HALL.h+.35,false,!Q.low)}
  S.box(0,y+HALL.h,(HZ+z1)/2,w-1.6,.35,z1-HZ,[.6,.55,.5],{bottom:1});
  // minaret of Hisham I: plain, square, modest
  const mx=-8,mz=z0+1,mh=23;S.box(mx,y-3,mz,6.2,mh+3,6.2,WH);for(let k=-3;k<4;k++)for(const s of[-1,1]){merlon(S,mx+k*.98,y+mh,mz+s*2.85,0);merlon(S,mx+s*2.85,y+mh,mz+k*.98,Math.PI/2)}S.box(mx,y+mh,mz,2.9,3.2,2.9,WH);R.lathe(mx,y+mh+3.2,mz,[[2.15,0],[1.2,.9],[0,1.5]],4,WH);const aj=ajimez();for(let f=0;f<4;f++)for(const h of[9,16.5])D.add(aj,F(mx+[0,3.12,0,-3.12][f],y+h,mz+[3.12,0,-3.12,0][f],f));
  // storks' nest
  for(let i=0;i<90;i++){const a=i*2.4,q=.55+(i%5)*.12;D.box(mx+Math.cos(a)*q,y+mh+4.45+(i%7)*.07,mz+Math.sin(a)*q,1.0,.045,.045,[.55,.45,.34],{ry:a*1.7})}
  // courtyard paving, basin and façade arches
  S.box(0,y-.25,(z0+z1)/2,w,.4,z1-z0,[.92,.84,.72]);S.box(10,y+.15,86,7,.5,7,WH,{noTop:1});S.box(10,y+.15,86,6.2,.42,6.2,[.4,.5,.5]);
  // palace (qasr) to the west, bath house with pierced domes, small neighbourhood mosques
  const py=height(-134,136);for(const[x,z,a,b,h]of[[-134,84,96,9,9],[-134,190,96,9,9],[-182,137,9,106,9],[-88,137,9,106,10],[-134,137,34,16,12],[-160,112,20,14,7.5]]){S.box(x,py-5,z,a,h+5,b,WH);a>12&&b>12?gable(R,S,x,z,a-.4,b-.4,py+h,a>b,!Q.low):0;if(a<12||b<12){const L=Math.max(a,b),n=L/1.9|0;for(let k=0;k<n;k++)for(const s of[-1,1])a>b?merlon(S,x-L/2+(k+.5)*L/n,py+h,z+s*(b/2-.3),0):merlon(S,x+s*(a/2-.3),py+h,z-L/2+(k+.5)*L/n,Math.PI/2)}}
  for(const[x,z]of[[-182,84],[-88,84],[-182,190],[-88,190]]){S.box(x,py-5,z,11,20,11,WH);for(let k=-2;k<3;k++)for(const s of[-1,1]){merlon(S,x+k*2.2,py+15,z+s*5,0);merlon(S,x+s*5,py+15,z+k*2.2,Math.PI/2)}}
  const by=height(96,22);for(const[a,b,q]of[[90,18,4.2],[100,18,4.2],[90,28,3.4],[100,28,5]]){S.box(a,by-3,b,q*2+1,7.4,q*2+1,WH);R.lathe(a,by+4.4,b,[...Array(9)].map((_,i)=>[Math.cos(i/8*1.57)*q,Math.sin(i/8*1.57)*q*.8]),20,[1.05,1,.95],{su:8,sv:3})}
  for(const[i,j]of[[-7,-4],[6,-5],[2,-8],[-4,1],[7,2]]){const[x,z]=warp(i*PX+16.2,j*PZ+16.2),yy=height(x,z);S.box(x,yy-3,z,3.2,15.5,3.2,[1.05,1.02,.98]);for(let k=-1;k<2;k++)for(const s of[-1,1]){merlon(S,x+k*1.05,yy+12.5,z+s*1.4,0);merlon(S,x+s*1.4,yy+12.5,z+k*1.05,Math.PI/2)}S.box(x,yy+12.5,z,1.5,2,1.5,WH);R.lathe(x,yy+14.5,z,[[1.2,0],[0,1]],4)}
  G.add(mesh(S,mats.stone),mesh(R,mats.roof),mesh(D,std({map:TX.marble.map})),hall());return G}
function gateway(w=2.4,h=4.2){const g=new Geo(),r=w/2*1.06,P=horseshoe(r,.3,22),cy=h-r-.2;g.quad([-w/2,0,.05],[w/2,0,.05],[w/2,cy,.05],[-w/2,cy,.05],[.17,.11,.07]);for(let i=0;i<22;i++){const a=P[i],b=P[i+1],c=i%2?[.93,.86,.74]:[.62,.24,.15];g.quad([a[0],cy+a[1],.06],[a[0],cy-.4,.06],[b[0],cy-.4,.06],[b[0],cy+b[1],.06],[.17,.11,.07]);const R=1.42;g.quad([a[0],cy+a[1],.16],[b[0],cy+b[1],.16],[b[0]*R,cy+b[1]*R,.16],[a[0]*R,cy+a[1]*R,.16],c)}
  const t=r*1.42+.12;for(const s of[-1,1])g.box(s*(t+.12),0,.1,.22,cy+t+.4,.18,[.85,.76,.62]);g.box(0,cy+t+.2,.1,t*2+.5,.22,.2,[.85,.76,.62]);for(let i=0;i<9;i++)g.box(-t+(i+.5)*t*2/9,cy+t+.55,.1,t*2/9-.05,.5,.12,i%2?[.62,.24,.15]:[.93,.86,.74]);return g}
function ajimez(){const g=new Geo();for(const s of[-1,1]){const P=horseshoe(.3,.3,10),x=s*.42;g.quad([x-.27,0,.01],[x+.27,0,.01],[x+.27,1.1,.01],[x-.27,1.1,.01],[.03,.025,.02]);for(let i=0;i<10;i++){const a=P[i],b=P[i+1];g.quad([x+a[0],1.15+a[1],.015],[x+a[0],1,.015],[x+b[0],1,.015],[x+b[0],1.15+b[1],.015],[.03,.025,.02]);g.quad([x+a[0],1.15+a[1],.05],[x+b[0],1.15+b[1],.05],[x+b[0]*1.5,1.15+b[1]*1.5,.05],[x+a[0]*1.5,1.15+a[1]*1.5,.05],i%2?[.93,.86,.74]:[.62,.24,.15])}}g.lathe(0,0,.08,[[.07,0],[.06,1.05],[.12,1.2]],8,WH);g.box(0,-.14,.05,1.6,.14,.24,WH);return g}

// The prayer hall: two tiers of arches in red brick and pale stone on reused columns.
function hall(){const G=new THREE.Group();G.name='hall';const {x0,z0,nx,px,nz,pz,floor,h}=HALL,b=new Geo(),seg=Q.low?13:26,red=[.60,.20,.12],wh=[.90,.80,.64],vou=n=>u=>Math.floor(clamp(u,0,.9999)*n)%2?wh:red;
  const arch=(r,th,cy,dep,over,n)=>{const a0=-over,A=u=>Math.PI-a0-(Math.PI-2*a0)*u,col=vou(n);for(let i=0;i<seg;i++){const u=i/seg,w=(i+1)/seg,c=col((u+w)/2),p=(t,R,x)=>[x,cy+Math.sin(A(t))*R,-Math.cos(A(t))*R];const q=dep/2;b.quad(p(u,r+th,q),p(u,r,q),p(w,r,q),p(w,r+th,q),c);b.quad(p(u,r,-q),p(u,r+th,-q),p(w,r+th,-q),p(w,r,-q),c);b.quad(p(u,r,q),p(u,r,-q),p(w,r,-q),p(w,r,q),c.map(v=>v*.82));b.quad(p(u,r+th,-q),p(u,r+th,q),p(w,r+th,q),p(w,r+th,-q),c)}};
  arch(1.18,.46,4.35,.42,.42,17);arch(1.24,.55,6.55,.62,0,17);
  // spandrel wall over the upper arch
  {const K=seg,R=1.79,cy=6.55;for(let i=0;i<K;i++){const a=Math.PI*i/K,c=Math.PI*(i+1)/K,A=[-Math.cos(a)*R,cy+Math.sin(a)*R],B=[-Math.cos(c)*R,cy+Math.sin(c)*R],l=v=>clamp(v,-1.65,1.65);for(const s of[1,-1]){const X=s*.31,q=[[X,A[1],l(A[0])],[X,B[1],l(B[0])],[X,h,l(B[0])],[X,h,l(A[0])]];s<0?b.quad(...q,[.86,.77,.63]):b.quad(q[1],q[0],q[3],q[2],[.86,.77,.63])}}}
  const gb=b.build(),c=new Geo(),sg=Q.low?9:16;c.lathe(0,0,0,[[.30,0],[.30,.10],[.245,.18],[.215,.25],[.205,1.6],[.19,2.95]],sg,[1,1,1],{su:1.2,sv:3});const gs=c.build(),k=new Geo();
  k.lathe(0,2.95,0,[[.21,0],[.23,.05],[.205,.08],[.25,.2],[.33,.36],[.27,.38],[.31,.5],[.43,.68]],sg,[.93,.85,.70],{su:2,sv:.5});for(let i=0;i<16;i++){const a=i/16*6.283,q=i%2;k.box(Math.cos(a)*(q?.31:.27),3.12+(q?.2:0),Math.sin(a)*(q?.31:.27),.075,.17,.05,[1,.92,.76],{ry:-a+1.57})}k.box(0,3.62,0,.84,.13,.7,[.96,.88,.74]);k.box(0,3.75,0,.62,.62,.52,[.93,.83,.66]);k.box(0,4.37,0,.62,2.25,.54,[.90,.80,.64]);k.box(0,6.42,0,.7,.14,.78,[.96,.88,.74]);const gk=k.build();
  const mk=(o)=>{const m=std(o);hallMats.push(m);return m},ma=mk({map:TX.plaster.map,normalMap:TX.plaster.normalMap,roughness:.88}),ms=mk({map:TX.marble.map,roughness:.28}),mc=mk({map:TX.marble.map,roughness:.7});
  const n=(nx-1)*nz,A=new THREE.InstancedMesh(gb,ma,n),S=new THREE.InstancedMesh(gs,ms,n),C=new THREE.InstancedMesh(gk,mc,n),sc=['#d8d2c8','#9a8f94','#b4a08c','#7d8790','#c9b7a5','#8c6f6a','#e6e0d4','#6f7a78'].map(q=>new THREE.Color(q)),r=rng(9),T=new THREE.Color();let i=0;
  for(let a=1;a<nx;a++)for(let j=0;j<nz;j++,i++){const x=x0+a*px,z=z0+.4+j*pz,d=lerp(1,.42,smooth(0,40,j*pz));A.setMatrixAt(i,M4(x,floor,z+pz/2));S.setMatrixAt(i,M4(x,floor,z,r()*6));C.setMatrixAt(i,M4(x,floor,z));A.setColorAt(i,T.setScalar(d));C.setColorAt(i,T.setScalar(d));S.setColorAt(i,sc[r()*8|0].clone().multiplyScalar(d*.95))}
  for(const o of[A,S,C]){o.castShadow=o.receiveShadow=true;o.frustumCulled=false;G.add(o)}
  {const W=new Geo(),R=2.35,cy=3.7,P=horseshoe(R,.26,22),H=h+1.1,c=[.95,.86,.70];for(let q=0;q<nx;q++){const cx=x0+(q+.5)*px,Z=z0-.3,jx=Math.abs(P[0][0]),jy=cy+P[0][1];for(const s of[1,-1]){const z=Z-s*.35,f=(x0,y0,x1,y1,x2,y2,x3,y3,cc=c,dz=0)=>{const a=[[cx+x0,floor+y0,z-s*dz],[cx+x1,floor+y1,z-s*dz],[cx+x2,floor+y2,z-s*dz],[cx+x3,floor+y3,z-s*dz]];s<0?W.quad(...a,cc):W.quad(a[1],a[0],a[3],a[2],cc)};
      for(const e of[-1,1]){const a=e<0?-px/2:R*1.0,b=e<0?-R:px/2;f(a,0,b,0,b,H,a,H);const i=e<0?-R:jx,k=e<0?-jx:R;f(i,0,k,0,k,jy,i,jy)}for(let i=0;i<22;i++){const a=P[i],b=P[i+1],cl=i%2?[.93,.84,.68]:[.60,.21,.13],K=1.26;f(a[0],cy+a[1],b[0],cy+b[1],b[0],H,a[0],H);f(a[0],cy+a[1],b[0],cy+b[1],b[0]*K,cy+b[1]*K,a[0]*K,cy+a[1]*K,cl,.06);if(b[1]<0||a[1]<0){}}}
    for(let i=0;i<22;i++){const a=P[i],b=P[i+1];W.quad([cx+b[0],floor+cy+b[1],Z+.35],[cx+a[0],floor+cy+a[1],Z+.35],[cx+a[0],floor+cy+a[1],Z-.35],[cx+b[0],floor+cy+b[1],Z-.35],c.map(v=>v*.85))}for(const s of[-1,1]){const X=cx+s*jx,q=[[X,floor,Z-.35],[X,floor,Z+.35],[X,floor+jy,Z+.35],[X,floor+jy,Z-.35]];s<0?W.quad(q[1],q[0],q[3],q[2],c):W.quad(...q,c)}}
    G.add(mesh(W,mk({map:TX.plaster.map,normalMap:TX.plaster.normalMap})))}
  // floor mats, beamed ceiling, façade piers, lamps
  const w=new Geo();for(let q=0;q<nx;q++){const cx=x0+(q+.5)*px;for(let z=z0;z<z0+nz*pz;z+=.95)w.box(cx,floor+h-.36,z,px-.6,.28,.26,[.7,.58,.46],{bottom:1});w.quad([cx-px/2,floor+h-.1,z0],[cx+px/2,floor+h-.1,z0],[cx+px/2,floor+h-.1,z0+nz*pz],[cx-px/2,floor+h-.1,z0+nz*pz],[.55,.44,.34])}
  const mw=mk({map:TX.wood.map,normalMap:TX.wood.normalMap});G.add(mesh(w,mw,false));
  const f=new Geo(),rg=rng(3);for(let q=0;q<nx;q++)for(let z=z0+2;z<z0+nz*pz-2;z+=4.1){const cx=x0+(q+.5)*px,co=[[.62,.42,.24],[.72,.58,.36],[.50,.22,.15],[.66,.52,.34]][rg()*4|0];f.box(cx+(rg()-.5)*.3,floor,z+2,4.9,.03,3.9,co);f.box(cx,floor+.004,z+2,4.4,.03,3.3,co.map(v=>v*1.18))}const mf=mk({map:TX.silk.map,roughness:1});G.add(mesh(f,mf,false));
  const L=new Geo();for(let a=0;a<nx;a++)for(let j=2;j<nz;j+=4){const x=x0+(a+.5)*px,z=z0+j*pz;L.tube([[x,floor+h-.3,z],[x,floor+4.35,z]],.012,4,[.3,.24,.16]);L.lathe(x,floor+3.9,z,[[.02,0],[.24,.12],[.34,.3],[.36,.32],[.30,.3]],12,[.55,.42,.2]);L.lathe(x,floor+4.18,z,[[.05,0],[.065,.09],[.0,.24]],6,[-1,-1,-1])}
  const ml=patch(std({roughness:.4,metalness:.6}),{key:'lamp',c:'float fl=step(vColor.r,-.01);',f:'if(fl>.5)totalEmissiveRadiance+=vec3(1.,.52,.16)*9.*(1.+.12*sin(uTime*9.+vViewPosition.x*3.));'});G.add(mesh(L,ml,false));return G}

// props along the lanes: awnings, dyed cloth drying, jars, baskets
export const laneAt=(i,t)=>warp((i+.5)*PX,t);
function street(r){const G=new THREE.Group(),C=new Geo(),D=new Geo(),dye=['#b8452e','#d08a2c','#2f5d7c','#efe2c6','#7a2f3b','#c9a24a','#5b7a5a'].map(rgb);let last=0;const flag=v=>{const n=C.count-last;C.attr('aP',1,new Array(n).fill(v));last=C.count};
  const cloth=(x,y,z,ry,w,h,c,sag)=>{const ca=Math.cos(ry),sa=Math.sin(ry),k=C.count;C.grid(8,6,(u,v)=>{const a=(u-.5)*w,s=sag?-Math.sin(u*Math.PI)*.55*sag:-v*h+Math.sin(u*9+v*2)*.05,b=sag?(v-.5)*h:Math.sin(u*7+v*3)*.09;return[x+ca*a+sa*b,y+s,z-sa*a+ca*b]},c,{su:w,sv:h});const P=[];for(let j=0;j<=6;j++)for(let i=0;i<=8;i++)P.push(sag?Math.sin(i/8*Math.PI):j/6);C.attr('aP',1,P)};
  for(let i=-10;i<10;i++)for(let z=-310;z<190;z+=5.5){const[x,zz]=laneAt(i,z);if(cityMask(x,zz)<.95||Math.abs(x)<58&&zz>40||x>-196&&x<-74&&zz>70||zz>riverZ(x)-125)continue;const y=height(x,zz),q=r();if(q<.13)cloth(x,y+3.3+r()*.8,zz,0,3.7,2.6+r()*1.6,dye[r()*7|0],1);else if(q<.2){const c=dye[r()*7|0];for(let k=0;k<2;k++)cloth(x,y+4.6,zz+k*1.2-.6,.0,1.3+r(),2+r()*.6,k?c:dye[r()*7|0],0);D.tube([[x-1.9,y+4.62,zz-.6],[x+1.9,y+4.62,zz-.6]],.02,4,[.5,.42,.3]);D.tube([[x-1.9,y+4.62,zz+.6],[x+1.9,y+4.62,zz+.6]],.02,4,[.5,.42,.3])}
    if(q>.45){const s=r()<.5?-1:1,n=1+r()*3|0;for(let k=0;k<n;k++){const S=.8+r()*.7,X=x+s*(1.45-r()*.15),Z=zz+k*.5;r()<.7?D.lathe(X,y,Z,[[.1,0],[.2,.18],[.23,.38],[.14,.58],[.085,.64],[.11,.72]].map(p=>[p[0]*S,p[1]*S]),Q.low?6:9,[[.80,.48,.33],[.72,.40,.28],[.86,.62,.44]][r()*3|0]):D.lathe(X,y,Z,[[.18,0],[.27,.22],[.28,.3],[.23,.28],[.0,.24]].map(p=>[p[0]*S,p[1]*S]),Q.low?6:9,[.85,.66,.4])}}}
  G.add(mesh(C,mats.cloth),mesh(D,std({map:TX.plaster.map,roughness:.8})));return G}

export const NORIA={x:58,r:6.6};NORIA.z=riverZ(58)-49;
function makeNoria(){const G=new THREE.Group(),W=new Geo(),{x,z,r}=NORIA,c=[.66,.54,.44];for(const s of[-1,1]){const ring=q=>[...Array(37)].map((_,i)=>[Math.cos(i/36*6.2832)*q,Math.sin(i/36*6.2832)*q,s*.65]);W.tube(ring(r),.13,5,c);W.tube(ring(r*.62),.1,5,c);for(let i=0;i<16;i++){const a=i/16*6.283;W.tube([[0,0,s*.5],[Math.cos(a)*r,Math.sin(a)*r,s*.65]],.09,4,c)}}
  for(let i=0;i<32;i++){const a=i/32*6.283,C=Math.cos(a),S=Math.sin(a);W.tube([[C*r,S*r,-.75],[C*r,S*r,.75]],.06,4,c);const m=M4(C*(r+.05),S*(r+.05),0,0,1,0,a);const p=new Geo();i%2?p.box(0,-.05,0,1.1,.06,1.25,c):p.lathe(-.15,-.3,.86,[[.06,0],[.15,.15],[.16,.35],[.1,.5],[.12,.56]],8,[.8,.48,.33]);W.add(p,m)}W.tube([[0,0,-1.6],[0,0,1.6]],.22,8,c);
  const wh=mesh(W,std({map:TX.wood.map,normalMap:TX.wood.normalMap,roughness:.6}));wh.position.set(x,7,z);G.add(wh);G.userData.wheel=wh;const S=new Geo();for(const s of[-1,1]){S.box(x,-5,z+s*1.9,s>0?1.1:3.0,12.6,.9,WH);S.box(x,-5,z+s*1.9,s>0?3.2:5.6,8,1.2,WH)}for(let i=0;i<8;i++){const zz=z-4-i*6;S.box(x-7,-3,zz,1.6,14.8,1.3,WH)}S.box(x-7,11.8,z-22,1.8,.9,46,WH);S.box(x-4,11.9,z-.2,7,.7,1.2,WH);const st=mesh(S,std({map:TX.stone.map,normalMap:TX.stone.normalMap}));G.add(st);G.name='noria';return G}

export function resolve(p,rad=.42){           // push a walker out of houses, walls, columns, water
  for(let k=0;k<2;k++){const b=blocked(p.x,p.z,rad);if(b){p.x+=b[0];p.z+=b[1]}}
  const X=MOSQUE.w/2,{z0,z1}=MOSQUE,box=(x,z,a,c)=>{const dx=p.x-x,dz=p.z-z,px=a+rad-Math.abs(dx),pz=c+rad-Math.abs(dz);if(px>0&&pz>0){px<pz?p.x+=Math.sign(dx||1)*px:p.z+=Math.sign(dz||1)*pz}};
  if(Math.abs(p.x)<X+4&&p.z>z0-5&&p.z<z1+4){const door=[84,126,152].some(d=>Math.abs(p.z-d)<1.3);if(!door)for(const s of[-1,1])box(s*X,(z0+z1)/2,.9,(z1-z0)/2);if(Math.abs(p.x)>1.5)box(0,z0,X,.9);box(0,z1,X,.9);box(-8,z0+1,3.1,3.1);box(10,86,3.5,3.5);
    if(p.z>HALL.z0-.8){const i=Math.round((p.x-HALL.x0)/HALL.px),j=Math.round((p.z-HALL.z0-.4)/HALL.pz);if(i>0&&i<HALL.nx&&j>=0&&j<HALL.nz){const cx=HALL.x0+i*HALL.px,cz=HALL.z0+.4+j*HALL.pz,dx=p.x-cx,dz=p.z-cz,d=Math.hypot(dx,dz),R=.3+rad;if(d<R&&d>1e-4){p.x=cx+dx/d*R;p.z=cz+dz/d*R}}}}
  box(-134,137,53,58);box(95,23,11,12);for(const[a,b,c,d,g]of wallSegs){const ux=c-a,uz=d-b,L=ux*ux+uz*uz;if(L<.3)continue;const t=clamp(((p.x-a)*ux+(p.z-b)*uz)/L),qx=a+ux*t,qz=b+uz*t,dx=p.x-qx,dz=p.z-qz,e=Math.hypot(dx,dz),R=1.3+rad;if(e<R&&e>1e-4){if(g&&Math.abs(p.x-BRIDGE.x)<3.6)continue;p.x=qx+dx/e*R;p.z=qz+dz/e*R}}
  return p}
export const inHall=(x,z)=>Math.abs(x)<MOSQUE.w/2-.5&&z>HALL.z0&&z<MOSQUE.z1;
