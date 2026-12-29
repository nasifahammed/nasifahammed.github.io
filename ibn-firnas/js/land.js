// Terrain, river, bridge, planting, smoke and mist. Units are metres: +x east, +z south, city centre at 0,0.
import {THREE,V,Q,Geo,M4,rgb,std,patch,TX,rng,noise,fbm,clamp,lerp,smooth,AIR,GLOW,glowU,glowP,fogUniforms,FOGF,SKYF,skyUniforms} from './core.js';
export const WATER=1.2, MOSQUE={x:0,z0:62,z1:176,w:78,y:10.6}, HILL={x:-430,z:-600}, FIELD={x:520,z:60};
export const riverZ=x=>318+30*Math.sin(x/300)+26*Math.sin(x/690+1);
const R0=62;
export const cityMask=(x,z)=>{const e=Math.pow(Math.abs(x)/352,4)+Math.pow(Math.abs(z+62)/292,4);return 1-smooth(.86,1.12,e)};
export function height(x,z){
  const d=Math.abs(z-riverZ(x)),bank=smooth(R0-12,R0+36,d+noise(x/23,z/23,0,3)*9-4),c=cityMask(x,z),north=z<riverZ(x);
  let b=north?8+.018*clamp(215-z,0,560):8.5;const roll=fbm(x/330+7,z/330+3,4,0,2),far=north?smooth(-380,-1750,z):smooth(700,2600,z)*.35;
  b+=(1-c)*(roll-.35)*(north?15:11)*smooth(100,260,d+60);b+=far*(110+330*Math.pow(fbm(x/900+20,z/900,5,0,5),1.35))*(north?1:.6)*1.25;b+=smooth(-330,-800,z)*30*fbm(x/210,z/210,4,0,8);
  const rx=x-HILL.x,rz=z-HILL.z,s=rx*.62+rz*.78+(fbm(x/40,z/40,3,0,4)-.5)*22,l=rx*.78-rz*.62;
  b+=86*Math.exp(-((l/230)**2))*(s<0?Math.exp(-((s/360)**2)):1-smooth(0,95,s));
  const f=Math.exp(-Math.pow(((x-FIELD.x)/130)**2+((z-FIELD.z)/110)**2,2));b=lerp(b,9.6+noise(x/30,z/30)*.5,f);
  const mx=smooth(MOSQUE.w/2+16,MOSQUE.w/2+3,Math.abs(x)),mz=smooth(68,58,Math.abs(z-119));b=lerp(b,MOSQUE.y-.35,mx*mz);
  return lerp(-5,b,bank)}
export const hillTop=height(HILL.x,HILL.z);

export function makeTerrain(){const N=Q.low?190:330,g=new THREE.BufferGeometry(),W=N+1,p=new Float32Array(W*W*3),c=new Float32Array(W*W*3),m=new Float32Array(W*W),uv=new Float32Array(W*W*2),ix=[];
  const w=u=>{const a=Math.abs(u);return Math.sign(u)*(a*760+Math.pow(a,3.2)*5200)},H=new Float32Array(W*W);
  const pal=['#8d7a4a','#a48c55','#6d7440','#7d8348','#b09a63','#94703f','#5f6b39','#a8864e'].map(rgb),dirt=rgb('#a78a66'),rock=rgb('#93816a'),scrub=rgb('#5d6438'),dry=rgb('#a18f5c'),sand=rgb('#a89370'),reed=rgb('#5b6a35');
  for(let j=0,k=0;j<W;j++)for(let i=0;i<W;i++,k++){const x=w(i/N*2-1)-20,z=w(j/N*2-1)-60;H[k]=height(x,z);p.set([x,H[k],z],k*3);uv.set([x/7,z/7],k*2)}
  for(let j=0,k=0;j<W;j++)for(let i=0;i<W;i++,k++){const x=p[k*3],z=p[k*3+2],y=H[k],i1=Math.min(N,i+1),j1=Math.min(N,j+1),sl=Math.hypot((H[j*W+i1]-y)/Math.max(1,p[(j*W+i1)*3]-x),(H[j1*W+i]-y)/Math.max(1,p[(j1*W+i)*3+2]-z)),cm=cityMask(x,z);
    const a=.35,fx=(x*Math.cos(a)+z*Math.sin(a))/95+noise(x/160,z/160)*1.6,fz=(z*Math.cos(a)-x*Math.sin(a))/70+noise(x/140+9,z/140)*1.6,q=pal[Math.floor(noise(Math.floor(fx)*7.13+.5,Math.floor(fz)*3.7+.5,0,9)*7.99)],hl=smooth(26,60,y);
    let C=q;const mix=(D,t)=>{C=[lerp(C[0],D[0],t),lerp(C[1],D[1],t),lerp(C[2],D[2],t)]};mix(fbm(x/60,z/60,3)>.5?scrub:dry,Math.max(hl,.2));mix(rock,smooth(.55,1.0,sl));const d=Math.abs(z-riverZ(x));mix(reed,(1-smooth(R0+20,R0+70,d))*(1-cm)*.8);mix(sand,1-smooth(1.4,4.2,y));mix(dirt,cm);
    const v=.78+fbm(x/14,z/14,3,0,6)*.44;c.set([C[0]*v,C[1]*v,C[2]*v],k*3);m[k]=cm}
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=j*W+i;ix.push(a,a+W,a+1,a+1,a+W,a+W+1)}
  g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('color',new THREE.BufferAttribute(c,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.setAttribute('aCity',new THREE.BufferAttribute(m,1));g.setIndex(ix);g.computeVertexNormals();
  const mat=patch(std({map:TX.ground.map,normalMap:TX.ground.normalMap,normalScale:new THREE.Vector2(.9,.9),roughness:.97}),{key:'terrain',u:{tC:{value:TX.cobble.map},tN2:{value:TX.noise}},vp:'attribute float aCity;varying float vCity;varying vec2 vW;',v:'vCity=aCity;vW=position.xz;',fp:'uniform sampler2D tC,tN2;varying float vCity;varying vec2 vW;',
    c:`{float a=texture2D(map,vW*.021).r,b=texture2D(tN2,vW*.0021).r,n=texture2D(tN2,vW*.09).g;diffuseColor.rgb*=(.62+a*.95)*(.80+b*.62);vec3 cb=texture2D(tC,vW*.24).rgb;diffuseColor.rgb=mix(diffuseColor.rgb,cb*vec3(.80,.71,.58),vCity*smoothstep(.35,.62,n)*.85);}`});
  const o=new THREE.Mesh(g,mat);o.receiveShadow=true;return o}

// ---- river: planar reflection when the shot can afford it, analytic sky otherwise
export function makeRiver(){const rt=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType}),vm=new THREE.Matrix4(),cam=new THREE.PerspectiveCamera();
  const u={...skyUniforms,tR:{value:rt.texture},uM:{value:vm},uK:{value:0},uShade:{value:1}};
  const m=new THREE.ShaderMaterial({uniforms:u,vertexShader:`uniform mat4 uM;varying vec3 vP;varying vec4 vR;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vR=uM*w;gl_Position=projectionMatrix*viewMatrix*w;}`,
   fragmentShader:FOGF+SKYF+/*glsl*/`varying vec3 vP;varying vec4 vR;uniform sampler2D tR;uniform float uK;
   void main(){vec3 ray=vP-cameraPosition;float d=length(ray);vec3 r=ray/d;vec2 p=vP.xz;float t=uTime;vec2 a=texture2D(tN,p*.021+vec2(t*.011,t*.004)).rg-.5,b=texture2D(tN,p*.083+vec2(-t*.02,t*.017)).rg-.5,c=texture2D(tN,p*.31+vec2(t*.05,-t*.04)).rg-.5;
    float fl=1./(1.+d*.006);vec2 s=(a*.5+b*.42*fl+c*.34*fl*fl);vec3 n=normalize(vec3(s.x*.34,1.,s.y*.34));vec3 q=reflect(r,n);q.y=abs(q.y);float f=.03+.97*pow(1.-max(dot(-r,n),0.),5.);
    vec3 sk=skyBase(q);if(uK>0.){vec2 uv=vR.xy/vR.w+n.xz*vec2(.11,.20);uv=abs(uv);uv=1.-abs(1.-uv);sk=mix(sk,texture2D(tR,uv).rgb,uK);}
    vec3 deep=mix(vec3(.030,.050,.036),vec3(.085,.078,.045),texture2D(tN,p*.006).r)*(uZen*.9+uSunCol*.28);vec3 col=mix(deep,sk,clamp(f*1.05+.04,0.,1.));float sp=pow(max(dot(reflect(r,normalize(vec3(s.x*.9,1.,s.y*.9))),uSun),0.),420.);col+=uSunCol*sp*7.*uSky.z;
    gl_FragColor=vec4(airFog(col,ray),1.);}`});
  const o=new THREE.Mesh(new THREE.PlaneGeometry(9000,700).rotateX(-Math.PI/2),m);o.position.set(0,WATER,330);
  // mirror pass
  const pl=new THREE.Plane(),cp=new THREE.Vector4(),q4=new THREE.Vector4(),bias=new THREE.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);
  o.reflect=(r,scene,c,w,h)=>{const W=Math.min(Q.low?384:900,w/2)|0,H=W*h/w|0;if(rt.width!=W||rt.height!=H)rt.setSize(W,H);const y=WATER;c.updateMatrixWorld();cam.projectionMatrix.copy(c.projectionMatrix);
    cam.matrixAutoUpdate=false;const S=new THREE.Matrix4().set(1,0,0,0,0,-1,0,2*y,0,0,1,0,0,0,0,1),F=new THREE.Matrix4().makeScale(1,-1,1);cam.matrixWorld.copy(S).multiply(c.matrixWorld).multiply(F);cam.matrixWorldInverse.copy(cam.matrixWorld).invert();cam.matrixWorldAutoUpdate=false;cam.position.setFromMatrixPosition(cam.matrixWorld);
    vm.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);pl.setFromNormalAndCoplanarPoint(V(0,1,0),V(0,y+.02,0)).applyMatrix4(cam.matrixWorldInverse);cp.set(pl.normal.x,pl.normal.y,pl.normal.z,pl.constant);const P=cam.projectionMatrix.elements;q4.set((Math.sign(cp.x)+P[8])/P[0],(Math.sign(cp.y)+P[9])/P[5],-1,(1+P[10])/P[14]);cp.multiplyScalar(2/cp.dot(q4));P[2]=cp.x;P[6]=cp.y;P[10]=cp.z+1;P[14]=cp.w;
    o.visible=false;const au=r.shadowMap.autoUpdate;r.shadowMap.autoUpdate=false;r.setRenderTarget(rt);r.render(scene,cam);r.setRenderTarget(null);r.shadowMap.autoUpdate=au;o.visible=true};
  o.setK=k=>u.uK.value=k;return o}

export const BRIDGE={x:-62,z0:246,z1:420,y:10.8};
export function makeBridge(){const g=new Geo(),{x,z0,z1,y}=BRIDGE,n=11,L=(z1-z0)/n,pw=4,w=7.4,r=(L-pw)/2,sy=y-1.6-r,c=[.92,.9,.86],lo=c.map(v=>v*.62);
  for(let i=0;i<n;i++){const zc=z0+(i+.5)*L,K=14;for(const s of[-1,1]){const X=x+s*w/2,q=(a,b,d,e,o)=>s>0?g.quad(b,a,e,d,c,o):g.quad(a,b,d,e,c,o);
      const pr=(za,zb)=>q([X,-6,za],[X,-6,zb],[X,y,zb],[X,y,za],{ao:.6});pr(zc-L/2,zc-r);pr(zc+r,zc+L/2);
      for(let k=0;k<K;k++){const a=Math.PI*k/K,b=Math.PI*(k+1)/K,A=[X,sy+Math.sin(a)*r,zc-Math.cos(a)*r],B=[X,sy+Math.sin(b)*r,zc-Math.cos(b)*r];q(A,B,[X,y,B[2]],[X,y,A[2]]);
        // voussoir ring standing slightly proud
        const X2=X+s*.12,R=r+.75,t=(k%2?.86:1),cc=c.map(v=>v*t),o1=[X2,sy+Math.sin(a)*R,zc-Math.cos(a)*R],o2=[X2,sy+Math.sin(b)*R,zc-Math.cos(b)*R],A2=[X2,A[1],A[2]],B2=[X2,B[1],B[2]];s>0?g.quad(B2,A2,o1,o2,cc):g.quad(A2,B2,o2,o1,cc)}}
    g.grid(K,1,(u,v)=>{const a=Math.PI*u;return[x+(v-.5)*w,sy+Math.sin(a)*r,zc-Math.cos(a)*r]},lo,{su:r*3.1,sv:w});
    for(const s of[-1,1])g.quad([x-w/2,-6,zc+s*r],[x+w/2,-6,zc+s*r],[x+w/2,sy,zc+s*r],[x-w/2,sy,zc+s*r],lo),g.quad([x+w/2,-6,zc+s*r],[x-w/2,-6,zc+s*r],[x-w/2,sy,zc+s*r],[x+w/2,sy,zc+s*r],lo);
    if(i)for(const s of[-1,1])g.lathe(x+s*w/2,-6,zc-L/2,[[2.1,0],[2.1,sy+7.2],[1.7,sy+8],[.0,sy+9.8]],s<0?4:10,c,{su:8,sv:12})}
  g.quad([x-w/2,y,z1+14],[x+w/2,y,z1+14],[x+w/2,y,z0-14],[x-w/2,y,z0-14],[.75,.7,.62]);for(const s of[-1,1]){g.box(x+s*(w/2-.2),y,(z0+z1)/2,.45,1.05,z1-z0+28,c);g.box(x+s*(w/2-.2),y+1.05,(z0+z1)/2,.6,.16,z1-z0+28,[1,1,1]);for(const zz of[z0-7,z1+7])g.quad(...(s>0?[[x+s*w/2,0,zz+7],[x+s*w/2,0,zz-7],[x+s*w/2,y,zz-7],[x+s*w/2,y,zz+7]]:[[x+s*w/2,0,zz-7],[x+s*w/2,0,zz+7],[x+s*w/2,y,zz+7],[x+s*w/2,y,zz-7]]),c)}
  for(const[a,b]of[[z0-14,z0-46],[z1+14,z1+46]]){const e=height(x,b)-.1,n=a<b,X0=x-w/2,X1=x+w/2;n?g.quad([X1,y,a],[X0,y,a],[X0,e,b],[X1,e,b],[.75,.7,.62]):g.quad([X0,y,a],[X1,y,a],[X1,e,b],[X0,e,b],[.75,.7,.62]);for(const s of[-1,1]){const X=x+s*w/2,q=[[X,0,a],[X,0,b],[X,e+.9,b],[X,y+.9,a]];g.quad(...q,c);g.quad(q[1],q[0],q[3],q[2],c)}}
  const m=new THREE.Mesh(g.build(),std({map:TX.stone.map,normalMap:TX.stone.normalMap}));m.castShadow=m.receiveShadow=true;return m}
// walkable level: terrain, bridge deck and ramps
export function walkY(x,z){const h=height(x,z),{z0,z1,y}=BRIDGE;if(Math.abs(x-BRIDGE.x)<3.5){if(z>z0-14&&z<z1+14)return y;if(z<=z0-14&&z>z0-46)return Math.max(h,lerp(height(BRIDGE.x,z0-46),y,(z-z0+46)/32));if(z>=z1+14&&z<z1+46)return Math.max(h,lerp(y,height(BRIDGE.x,z1+46),(z-z1-14)/32))}return h}

// ---- planting
const sway=`{vec3 ip=vec3(0.);
#ifdef USE_INSTANCING
ip=instanceMatrix[3].xyz;
#endif
float w=uTime*1.3+ip.x*.07+ip.z*.05;float h=max(position.y,0.)*.012*uWind;transformed.x+=(sin(w)+.5*sin(w*2.3+position.z))*h*uv2k.x;transformed.z+=cos(w*.8+position.x)*h*.7*uv2k.x;transformed.y+=sin(uTime*5.+position.x*4.+position.z*3.)*.025*uv2k.x*uWind;}`;
function leafMat(map,k=.55,key='leaf'){return patch(std({map,alphaTest:.42,side:THREE.DoubleSide,roughness:.72,alphaToCoverage:true}),{key,u:glowU,vp:'attribute vec2 uv2k;',v:sway,fp:glowP,f:GLOW(k)})}
const cards=(g,n,r,f,size,cols)=>{for(let i=0;i<n;i++){const[p,nn]=f(i/n,r),s=size*(.8+r()*.5),a=r()*6.28,t=(r()-.5)*1.2,c=cols[r()*cols.length|0],ax=[Math.cos(a)*s/2,Math.sin(t)*s*.2,Math.sin(a)*s/2],up=[Math.sin(t)*Math.sin(a)*s*.35,s*.5*Math.cos(t*.7),-Math.sin(t)*Math.cos(a)*s*.35],k=g.count;
    [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(([e,h])=>{g.v(p[0]+ax[0]*e+up[0]*h,p[1]+ax[1]*e+up[1]*h,p[2]+ax[2]*e+up[2]*h,...nn,(e+1)/2,(h+1)/2,c);g.attr('uv2k',2,[1,0])});g.i.push(k,k+1,k+2,k,k+2,k+3)}};
export function makePlants(){const G=new THREE.Group(),r=rng(41),bark=patch(std({map:TX.wood.map,normalMap:TX.wood.normalMap}),{key:'bark'}),inst=(geo,mat,list,sh=true)=>{const m=new THREE.InstancedMesh(geo,mat,list.length);list.forEach((q,i)=>{m.setMatrixAt(i,M4(...q));m.setColorAt(i,new THREE.Color().setScalar(.8+r()*.35))});m.castShadow=sh;m.receiveShadow=true;m.frustumCulled=false;G.add(m);return m};
  const mk=n=>{const g=new Geo();n(g);return g.build()},pad=g=>{const k=g.count-(g.x.uv2k?.d.length||0)/2;g.attr('uv2k',2,new Array(k*2).fill(0))};
  const greens=(...h)=>h.map(rgb);
  // olive
  const oT=mk(g=>{g.tube([[0,-.5,0],[.1,.5,0],[-.08,1.1,.06],[.2,1.8,.1],[.5,2.5,.1]],v=>.3-.2*v,7,[.62,.56,.5]);g.tube([[-.05,1,.05],[-.4,1.7,-.1],[-.7,2.5,-.2]],v=>.17-.1*v,6,[.62,.56,.5])}),oL=mk(g=>cards(g,Q.low?24:46,rng(3),(u,r)=>{const a=r()*6.28,b=Math.acos(1-1.55*r()),q=.62+.38*Math.sqrt(r()),n=[Math.sin(b)*Math.cos(a),Math.cos(b),Math.sin(b)*Math.sin(a)];return[[n[0]*1.75*q,2.9+n[1]*1.25*q,n[2]*1.65*q],n]},1.75,greens('#b9c795','#cbd6a8','#a4b27e','#dce4c0')));
  // cypress
  const cT=mk(g=>g.tube([[0,-.5,0],[0,2,0]],.16,6,[.5,.42,.36])),cL=mk(g=>cards(g,Q.low?34:64,rng(4),(u,r)=>{const a=r()*6.28,y=u*8.4,w=.98*Math.pow(Math.sin(Math.PI*clamp(u*.86+.1)),.75)*(.55+.45*r());return[[Math.cos(a)*w,.9+y,Math.sin(a)*w],[Math.cos(a)*.9,.42,Math.sin(a)*.9]]},1.65,greens('#8aa35e','#769050','#9bb06e')));
  // date palm
  const pT=mk(g=>g.grid(9,16,(u,v)=>{const a=-u*6.283,R=.24-.07*v+(Math.round(v*16)%2)*.035,b=v*v*.7;return[Math.cos(a)*R+b,-.4+v*8.4,Math.sin(a)*R]},[.62,.52,.4],{cu:1,su:2,sv:9})),pL=mk(g=>{const r=rng(8),N=Q.low?18:26;for(let i=0;i<N;i++){const a=i*2.4,el=.95-1.35*(i/N)+r()*.15,L=3.1+r()*.7,c=rgb(['#b4c56c','#9cb25c','#cbd078'][i%3]),ca=Math.cos(a),sa=Math.sin(a),kk=g.count,S=Q.low?3:4;
      g.grid(2,S,(u,v)=>{const t=v*L,e=el-v*1.35,x=t*Math.cos(el*.6-v*.55),y=Math.sin(el)*t*.95-v*v*1.55,w=(u-.5)*1.15,dr=-Math.abs(u-.5)*.55;return[.7+ca*x-sa*w,8+y+dr*.6,sa*x+ca*w]},c);g.attr('uv2k',2,new Array((g.count-kk)*2).fill(1))}});
  // holm oak / shrub for the hills
  const hL=mk(g=>{cards(g,Q.low?12:20,rng(6),(u,r)=>{const a=r()*6.28,b=Math.acos(1-1.3*r()),n=[Math.sin(b)*Math.cos(a),Math.cos(b),Math.sin(b)*Math.sin(a)];return[[n[0]*2,1.2+n[1]*1.6,n[2]*2],n]},3.1,greens('#93a366','#7f9056','#a9b478'))});
  const ol=[],cy=[],pa=[],oak=[],ok=(x,z)=>{const h=height(x,z);return h>3.2&&Math.abs(z-riverZ(x))>R0+22?h:null},put=(L,x,z,s0,s1)=>{const h=ok(x,z);if(h!=null)L.push([x,h-.15,z,r()*6.28,s0+r()*(s1-s0)])};
  for(let k=0;k<(Q.low?260:620);k++){const f=k%7,cx=[575,430,470,-520,-600,-120,320][f],cz=[-15,-330,150,20,-250,-480,520][f],i=(k/7|0);const x=cx+(i%12-6)*8.5+(r()-.5)*2.2,z=cz+((i/12|0)-4)*9+(r()-.5)*2.2;if(cityMask(x,z)>.02||Math.hypot(x-FIELD.x,z-FIELD.z)<52)continue;put(ol,x,z,.95,1.5)}
  for(let k=0;k<(Q.low?700:1900);k++){const x=(r()-.5)*2900,z=-380-r()*1500;if(noise(x/120,z/120,0,4)<.42||Math.hypot(x-HILL.x-30,z-HILL.z-40)<75)continue;put(oak,x,z,1,2.3)}
  for(let k=0;k<260;k++){const x=(r()-.5)*2200,z=riverZ(x)+(r()<.55?-1:1)*(R0+26+r()*30);if(x>-120&&x<120&&z<300)continue;k%4?put(oak,x,z,.8,1.7):put(pa,x,z,.8,1.25)}
  G.userData.city=(x,z,k,s=1)=>{(k=='p'?pa:k=='c'?cy:ol).push([x,height(x,z)-.1,z,r()*6.28,s])};
  G.userData.finish=()=>{for(let k=0;k<70;k++){const x=(r()-.5)*1300,z=r()<.5?-420-r()*260:480+r()*200;put(cy,x,z,1,1.6)}const L=(m)=>m;inst(oT,bark,ol);inst(oL,leafMat(TX.olive),ol);inst(cT,bark,cy);inst(cL,leafMat(TX.cypress,.3),cy);inst(pT,bark,pa);inst(pL,leafMat(TX.palm,.6),pa);inst(hL,leafMat(TX.cypress,.3),oak,!Q.low)};
  return G}

// grass around a point: real blades, bending with the gusts
export function makeGrass(cx,cz,R,n,cols,skip){const g=new Geo(),r=rng(cx|0),C=cols.map(rgb);const bl=(x,a,h,w,b)=>{const k=g.count,ca=Math.cos(a),sa=Math.sin(a);for(let i=0;i<3;i++){const v=i/3,W=w*(1-v*.65);for(const s of[-1,1])g.v(x[0]+ca*W*s+sa*b*v*v,h*v,x[1]+sa*W*s-ca*b*v*v,0,1,0,0,v,[.5+v*.55,.5+v*.55,.5+v*.5])}g.v(x[0]+sa*b,h,x[1]-ca*b,0,1,0,0,1,[1.15,1.12,1]);for(let i=0;i<2;i++){const a=k+i*2;g.i.push(a,a+1,a+3,a,a+3,a+2)}g.i.push(k+4,k+5,k+6)};
  for(let i=0;i<9;i++)bl([(r()-.5)*.5,(r()-.5)*.5],r()*6.28,.35+r()*.5,.012+r()*.008,.1+r()*.25);
  const m=new THREE.InstancedMesh(g.build(),patch(std({side:THREE.DoubleSide,roughness:.8}),{key:'grass',u:glowU,fp:glowP,f:GLOW(.7),v:`{vec3 ip=instanceMatrix[3].xyz;float b=uv.y*uv.y;float g=sin(uTime*2.1+ip.x*.35+ip.z*.22)+.6*sin(uTime*4.7+ip.x*1.1);transformed.x+=g*b*.13*uWind;transformed.z+=cos(uTime*1.7+ip.z*.4)*b*.08*uWind;transformed.x+=b*.16*uWind;}`}),n);let k=0,t=0;
  while(k<n&&t++<n*3){const d=Math.sqrt(r())*R,a=r()*6.28,x=cx+Math.cos(a)*d,z=cz+Math.sin(a)*d;if(noise(x/3,z/3,0,8)<.3||skip&&skip(x,z))continue;m.setMatrixAt(k,M4(x,height(x,z)-.05,z,r()*6.28,(.6+r()*.8)*(1-.4*d/R)));m.setColorAt(k,new THREE.Color(...C[r()*C.length|0]).multiplyScalar(.8+r()*.4));k++}m.count=k;m.frustumCulled=false;m.receiveShadow=true;return m}

// soft drifting billboards: hearth smoke, river mist, dust. list: [x,y,z,size,type,seed]  type 0 smoke, 1 mist, 2 dust burst
export function makePuffs(list){const b=new THREE.PlaneGeometry(1,1),g=new THREE.InstancedBufferGeometry();g.index=b.index;g.attributes=b.attributes;g.setAttribute('aO',new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(q=>q.slice(0,4))),4));g.setAttribute('aS',new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(q=>q.slice(4,6))),2));g.instanceCount=list.length;
  const u={...skyUniforms,tP:{value:TX.puff},uAmt:{value:V(1,1,0)},uBurst:{value:0}};
  const m=new THREE.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,vertexShader:/*glsl*/`attribute vec4 aO;attribute vec2 aS;uniform float uTime,uBurst;uniform vec3 uAmt;varying vec2 vU;varying float vA;varying vec3 vRay;varying float vT;
    void main(){vec3 p=aO.xyz;float s=aO.w,a=1.,sd=aS.y;vT=aS.x;if(aS.x<.5){float l=fract(uTime*.045+sd);p.y+=l*17.;p.x+=l*l*13.+sin(uTime*.4+sd*40.+l*5.)*l*1.2;p.z+=l*4.*sin(sd*9.);s*=.5+l*4.2;a=smoothstep(0.,.08,l)*(1.-l)*(1.-l)*.42*uAmt.x;}
      else if(aS.x<1.5){p.x+=mod(uTime*(1.+sd)+sd*500.,260.)-130.;p.y+=sin(uTime*.13+sd*20.);a=.30*uAmt.y*smoothstep(130.,90.,abs(mod(uTime*(1.+sd)+sd*500.,260.)-130.));}
      else{float l=uBurst;vec2 d=vec2(cos(sd*6.283),sin(sd*6.283));p.xz+=d*(1.-exp(-l*1.6))*(2.+fract(sd*17.)*7.);p.y+=(1.-exp(-l*1.2))*(.6+fract(sd*31.)*3.2);s*=.4+(1.-exp(-l*1.3))*2.6;a=uAmt.z*exp(-l*.55)*smoothstep(0.,.12,l)*.8;}
      vec4 mv=viewMatrix*vec4(p,1.);float an=sd*6.28+uTime*.05*(sd-.5);vec2 q=position.xy;q=mat2(cos(an),sin(an),-sin(an),cos(an))*q;if(aS.x>.5&&aS.x<1.5)q=position.xy*vec2(2.6,.55);mv.xy+=q*s;vU=uv;vRay=transpose(mat3(viewMatrix))*mv.xyz;vA=a*smoothstep(.5,s*.8+1.,-mv.z);gl_Position=projectionMatrix*mv;}`,
    fragmentShader:FOGF+SKYF+`uniform sampler2D tP;varying vec2 vU;varying float vA,vT;varying vec3 vRay;void main(){float a=texture2D(tP,vU).a*vA;if(a<.004)discard;float s=pow(max(dot(normalize(vRay),uSun),0.),4.);vec3 c=mix(uHor*.5+uZen*.35,uFogSun,.35+.5*s)+uSunCol*(.05+.25*s);if(vT>1.5)c=c*vec3(.92,.72,.5)*.75;gl_FragColor=vec4(airFog(c,vRay),a);}`});
  const o=new THREE.Mesh(g,m);o.frustumCulled=false;o.renderOrder=5;return o}
