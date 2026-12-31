// @ts-nocheck
/*
 * ساحة السيف — the game, ported as-is from the original single-page version.
 * It is one imperative three.js (r128) program: startGame(root) builds the scene,
 * binds input to the HUD/menu elements the / route renders (looked up by id),
 * and returns a function that stops it and frees everything.
 */
import * as THREE from "three";
import {ARCHETYPES,Director,InfluenceMap,MOMENTUM,advancePlan,bossPhase,clamp01,decide,newMemory,stepMomentum} from "./ai";

export function startGame(root) {
let disposed=false;const cleanups=[];
const requestAnimationFrame=f=>window.requestAnimationFrame(t=>{if(!disposed)f(t)});
const addEventListener=(t,f,o)=>{window.addEventListener(t,f,o);cleanups.push(()=>window.removeEventListener(t,f,o))};
const docOn=(t,f)=>{document.addEventListener(t,f);cleanups.push(()=>document.removeEventListener(t,f))};
const $=id=>document.getElementById(id),V=THREE.Vector3,rnd=(a,b)=>a+Math.random()*(b-a);
const R=new THREE.WebGLRenderer({antialias:true});R.setPixelRatio(Math.min(devicePixelRatio,1.75));R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFSoftShadowMap;root.prepend(R.domElement);
const S=new THREE.Scene();S.background=new THREE.Color(0x53336a);S.fog=new THREE.Fog(0x53336a,22,55);
const C=new THREE.PerspectiveCamera(60,1,.1,100);
function size(){R.setSize(innerWidth,innerHeight);C.aspect=innerWidth/innerHeight;C.fov=C.aspect<1?75:60;C.updateProjectionMatrix()}addEventListener('resize',size);size();
S.add(new THREE.HemisphereLight(0xb9a6ff,0x5a3320,.3));
// ===== HDRI: سماء غروب متولدة بالكود (إضاءة وانعكاسات + خلفية) =====
const SUN_DIR=new V(12,18,6).normalize();
function skyColor(d){const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t),hz=[.325,.2,.415];
let c=d.y>0?mix(hz,[.09,.07,.22],Math.pow(d.y,.55)):mix(hz,[.16,.09,.06],Math.min(1,-d.y*4));
const glow=Math.pow(Math.max(0,(d.x*-.45+d.z*.89)),6)*Math.exp(-Math.abs(d.y-.1)*7);
const s=Math.max(0,d.dot(SUN_DIR)),k=Math.pow(s,600)*14+Math.pow(s,24)*.9;
return[c[0]+glow*.9+k,c[1]+glow*.4+k*.68,c[2]+glow*.15+k*.42]}
function skyPixels(w,h,put){const d=new V();for(let j=0;j<h;j++){const el=(.5-(j+.5)/h)*Math.PI;for(let i=0;i<w;i++){const a=((i+.5)/w-.5)*Math.PI*2;d.set(Math.cos(el)*Math.cos(a),Math.sin(el),Math.cos(el)*Math.sin(a));put((j*w+i)*4,skyColor(d))}}}
{const W=512,H=256,data=new Uint8Array(W*H*4);
skyPixels(W,H,(o,c)=>{const e=Math.ceil(Math.log2(Math.max(c[0],c[1],c[2],1e-6))),f=255/Math.pow(2,e);data.set([c[0]*f,c[1]*f,c[2]*f,e+128],o)});
const hdr=new THREE.DataTexture(data,W,H,THREE.RGBEFormat,THREE.UnsignedByteType);
hdr.encoding=THREE.RGBEEncoding;hdr.minFilter=hdr.magFilter=THREE.NearestFilter;hdr.flipY=true;hdr.needsUpdate=true;
const pm=new THREE.PMREMGenerator(R);S.environment=pm.fromEquirectangular(hdr).texture;hdr.dispose();pm.dispose();
const cv=document.createElement('canvas');cv.width=W;cv.height=H;const x=cv.getContext('2d'),im=x.createImageData(W,H);
skyPixels(W,H,(o,c)=>im.data.set([c[0]*255,c[1]*255,c[2]*255,255],o));x.putImageData(im,0,0);
const g=new THREE.SphereGeometry(75,32,16);
g.scale(-1,1,1); // بعد القلب: عمود الصورة u يقابل نفس اتجاه خريطة الإضاءة
const dome=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(cv),fog:false,depthWrite:false}));dome.rotation.y=Math.PI;dome.renderOrder=-1;S.add(dome)}
const sun=new THREE.DirectionalLight(0xffb070,1);sun.position.set(12,18,6);sun.castShadow=true;const SM=matchMedia('(pointer:coarse)').matches?2048:Math.min(4096,R.capabilities.maxTextureSize);sun.shadow.mapSize.set(SM,SM);sun.shadow.bias=-.0002;sun.shadow.normalBias=.02;
Object.assign(sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18,near:1,far:48});S.add(sun);
function noiseTex(lo,rep){const n=256,cv=document.createElement('canvas');cv.width=cv.height=n;const x=cv.getContext('2d'),im=x.createImageData(n,n),G=[...Array(4096)].map(Math.random),sm=t=>t*t*(3-2*t);
const val=(u,v,f)=>{const X=u*f|0,Y=v*f|0,a=sm(u*f-X),b=sm(v*f-Y),h=(i,j)=>G[((j%f)*64+(i%f))%4096],l=h(X,Y)+(h(X+1,Y)-h(X,Y))*a,m=h(X,Y+1)+(h(X+1,Y+1)-h(X,Y+1))*a;return l+(m-l)*b};
for(let j=0;j<n;j++)for(let i=0;i<n;i++){const u=i/n,v=j/n,q=val(u,v,4)*.45+val(u,v,8)*.25+val(u,v,16)*.18+val(u,v,64)*.12,c=lo+(255-lo)*q,o=(j*n+i)*4;im.data[o]=im.data[o+1]=im.data[o+2]=c;im.data[o+3]=255}
x.putImageData(im,0,0);const t=new THREE.CanvasTexture(cv);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep,rep);t.anisotropy=8;return t}
const stone=noiseTex(70,2),grain=noiseTex(120,3),ground=noiseTex(40,5);
const mat=(c,m=0)=>new THREE.MeshStandardMaterial({color:c,roughness:m?.5:.95,metalness:m,map:m?null:stone,bumpMap:m?grain:stone,bumpScale:m?.008:.05,roughnessMap:m?grain:null});
function mesh(g,m,p,x=0,y=0,z=0){const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=!m.isMeshBasicMaterial;p.add(o);return o}
const box=(w,h,d)=>new THREE.BoxGeometry(w,h,d),cyl=(a,b,h,n=32)=>new THREE.CylinderGeometry(a,b,h,n);
// دمج هندسات كثيرة في مجسم واحد (draw call واحد)؛ لكل جزء لون وخامة، ومع skin يُربط كل جزء بعظمة بوزن 1
function mergeGeos(parts,skin){let n=0;const gs=parts.map(q=>{const g=q.geo.index?q.geo.toNonIndexed():q.geo.clone();g.applyMatrix4(q.m);n+=g.attributes.position.count;return g});
const pos=new Float32Array(n*3),nor=new Float32Array(n*3),uv=new Float32Array(n*2),col=new Float32Array(n*3),mr=new Float32Array(n*4),si=skin?new Uint16Array(n*4):null,sw=skin?new Float32Array(n*4):null;let o=0;
gs.forEach((g,k)=>{const q=parts[k],c=g.attributes.position.count;pos.set(g.attributes.position.array,o*3);nor.set(g.attributes.normal.array,o*3);if(g.attributes.uv)uv.set(g.attributes.uv.array,o*2);
for(let i=0;i<c;i++){col.set(q.c||[1,1,1],(o+i)*3);mr.set(q.mr||[0,1,0,0],(o+i)*4);if(skin){si[(o+i)*4]=q.bone;sw[(o+i)*4]=1}}o+=c;g.dispose()});
const out=new THREE.BufferGeometry(),A=(name,arr,k)=>out.setAttribute(name,new THREE.BufferAttribute(arr,k));A('position',pos,3);A('normal',nor,3);A('uv',uv,2);A('color',col,3);A('mr',mr,4);if(skin){A('skinIndex',si,4);A('skinWeight',sw,4)}return out}
const at=(x,y,z,rx=0)=>new THREE.Matrix4().makeRotationX(rx).setPosition(x,y,z);
// خامة الفارس الموحّدة: PBR بلون/معدنية/خشونة لكل رأس + Clearcoat للنصل + حافة لامعة للقماش (بديل Sheen).
// Anisotropy غير مدعوم في r128؛ البديل خريطة خشونة محببة. الأداء أولاً: خامة واحدة = draw call واحد للفارس.
function knightMat(){const m=new THREE.MeshPhysicalMaterial({vertexColors:true,side:2,skinning:true,bumpMap:grain,bumpScale:.012,roughnessMap:grain,clearcoat:1,clearcoatRoughness:.12,metalness:1,roughness:1});
m.onBeforeCompile=sh=>{sh.vertexShader='attribute vec4 mr;varying vec4 vMr;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvMr=mr;');
sh.fragmentShader='varying vec4 vMr;\n'+sh.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor*vMr.y*1.4,.04,1.);').replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor*=vMr.x;')
.replace('#include <lights_physical_fragment>',THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;','material.clearcoat = clearcoat*vMr.z;'))
.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );','outgoingLight+=vMr.w*pow(1.-saturate(dot(normalize(vViewPosition),normal)),3.)*diffuseColor.rgb*.9;\ngl_FragColor = vec4( outgoingLight, diffuseColor.a );')};return m}
// تحويل الفارس إلى SkinnedMesh واحد (كان ~90 mesh): العظام هي نفس مجموعات الحركة فلا يتغير كود التحريك
function skinKnight(g){g.updateMatrixWorld(true);const bones=[],parts=[],old=[];g.traverse(o=>{if(o.isBone)bones.push(o)});
g.traverse(o=>{if(!o.isMesh)return;let b=o.parent;while(!b.isBone)b=b.parent;const m=o.material,c=m.color;
parts.push({geo:o.geometry,m:o.matrixWorld,c:[c.r,c.g,c.b],mr:[m.metalness,m.roughness,o.userData.blade?1:0,m.userData.cloth?1:0],bone:bones.indexOf(b)});old.push(o)});
const geo=mergeGeos(parts,true);old.forEach(o=>{o.parent.remove(o);o.geometry.dispose()});new Set(old.map(o=>o.material)).forEach(m=>m.dispose());
const sk=new THREE.SkinnedMesh(geo,knightMat());sk.castShadow=sk.receiveShadow=true;sk.frustumCulled=false;g.add(sk);sk.bind(new THREE.Skeleton(bones));return sk.material}
// الساحة
// الساحة — الأجزاء الثابتة مدموجة حسب الخامة (3 draw calls لكل الأعمدة بدل ~200)
const groundMat=new THREE.MeshStandardMaterial({color:0xc29a7b,roughness:.95,map:ground,bumpMap:ground,bumpScale:.12});
// آثار المعركة تُضرب في لون الأرض من نسيج الـ Decals (انظر decalRT)
groundMat.onBeforeCompile=sh=>{sh.uniforms.decalMap={value:decalRT.texture};sh.vertexShader='varying vec2 vDec;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvec4 wd=modelMatrix*vec4(position,1.);vDec=vec2(wd.x/32.+.5,.5-wd.z/32.);');
sh.fragmentShader='uniform sampler2D decalMap;varying vec2 vDec;\n'+sh.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb*=texture2D(decalMap,vDec).rgb;')};
mesh(cyl(16,16,1,64),groundMat,S,0,-.5,0).castShadow=false;
{const parts=[];for(let r=4;r<16;r+=4)parts.push({geo:new THREE.RingGeometry(r,r+.12,96),m:at(0,.01,0,-Math.PI/2)});const o=new THREE.Mesh(mergeGeos(parts),mat(0x6e5244));o.receiveShadow=true;S.add(o)}
const flames=[],pil=[[],[],[]];
for(let i=0;i<12;i++){const a=i/12*Math.PI*2,x=Math.sin(a)*16.5,z=Math.cos(a)*16.5;
pil[0].push({geo:cyl(.55,.68,5.6,20),m:at(x,3,z)});for(let j=0;j<12;j++){const q=j/12*Math.PI*2;pil[1].push({geo:cyl(.07,.09,5.4,6),m:at(x+Math.sin(q)*.62,3,z+Math.cos(q)*.62)})}
for(const y of[.3,5.8])pil[2].push({geo:new THREE.TorusGeometry(.72,.17,8,24),m:at(x,y,z,Math.PI/2)});pil[2].push({geo:box(1.7,.5,1.7),m:at(x,6.2,z)});
flames.push({position:new V(x,7,z)});
if(i%3==0){const l=new THREE.PointLight(0xff8a30,.9,14);l.position.set(x*.9,4,z*.9);S.add(l)}}
[0x7d6a7a,0x8e7b8c,0x5c4a60].forEach((c,k)=>{const o=new THREE.Mesh(mergeGeos(pil[k]),mat(c));o.castShadow=o.receiveShadow=true;S.add(o)});
// الشعلات: InstancedMesh واحد
const flameMesh=new THREE.InstancedMesh(new THREE.ConeGeometry(.35,1,16),new THREE.MeshBasicMaterial({color:0xffa52e}),12),fmx=new THREE.Matrix4();S.add(flameMesh);
function flicker(now){flames.forEach((f,i)=>{fmx.makeScale(1,1+Math.sin(now/90+i*3)*.25,1).setPosition(f.position);flameMesh.setMatrixAt(i,fmx)});flameMesh.instanceMatrix.needsUpdate=true}flicker(0);
mesh(new THREE.SphereGeometry(5,16,12),new THREE.MeshBasicMaterial({color:0xffc27a,fog:false}),S,-30,9,60);
// ===== إضاءة حجمية (Volumetric) خفيفة للأداء =====
{const shaftMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
uniforms:{t:{value:0},col:{value:new THREE.Color(0xffb474)},power:{value:.13}},
vertexShader:`varying vec3 n,v,w;varying float h;void main(){h=uv.y;w=(modelMatrix*vec4(position,1.)).xyz;vec4 mv=viewMatrix*vec4(w,1.);v=-mv.xyz;n=normalMatrix*normal;gl_Position=projectionMatrix*mv;}`,
fragmentShader:`uniform float t,power;uniform vec3 col;varying vec3 n,v,w;varying float h;void main(){
float edge=pow(abs(dot(normalize(n),normalize(v))),2.5);
float fade=smoothstep(0.,.3,h)*(1.-smoothstep(.55,1.,h));
float dust=.8+.2*sin(w.x*1.7+t*.6)*sin(w.z*1.3-t*.4);
float near=smoothstep(1.,6.,length(v));
gl_FragColor=vec4(col,edge*fade*dust*near*power);}`});
const tilt=new THREE.Quaternion().setFromUnitVectors(new V(0,1,0),SUN_DIR);
{const one=new V(1,1,1),parts=[[-9,-6,1.3],[-4,7,.8],[2,-10,1.6],[6,4,1],[10,-3,.7],[-11,4,1.1],[0,1,.6]].map(([x,z,r])=>({geo:new THREE.CylinderGeometry(r*.55,r*1.3,20,24,1,true),m:new THREE.Matrix4().compose(SUN_DIR.clone().multiplyScalar(9).add(new V(x,0,z)),tilt,one)}));S.add(new THREE.Mesh(mergeGeos(parts),shaftMat))}
// هالة حول كل شعلة
const gc=document.createElement('canvas');gc.width=gc.height=128;const gx=gc.getContext('2d'),gr=gx.createRadialGradient(64,64,0,64,64,64);
gr.addColorStop(0,'rgba(255,190,100,.8)');gr.addColorStop(.3,'rgba(255,130,45,.3)');gr.addColorStop(1,'rgba(255,100,30,0)');gx.fillStyle=gr;gx.fillRect(0,0,128,128);
const halo=new THREE.PointsMaterial({map:new THREE.CanvasTexture(gc),size:3.6,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true});
{const hg=new THREE.BufferGeometry();hg.setAttribute('position',new THREE.BufferAttribute(new Float32Array(flames.flatMap(f=>f.position.toArray())),3));S.add(new THREE.Points(hg,halo))}
// غبار طاير
const dg=new THREE.BufferGeometry(),dp=new Float32Array(600*3);
for(let i=0;i<600;i++){const a=rnd(0,Math.PI*2),r=Math.sqrt(Math.random())*15;dp.set([Math.cos(a)*r,rnd(.2,7),Math.sin(a)*r],i*3)}
dg.setAttribute('position',new THREE.BufferAttribute(dp,3));
const motes=new THREE.Points(dg,new THREE.PointsMaterial({color:0xffd2a0,size:.035,transparent:true,opacity:.5,depthWrite:false,blending:THREE.AdditiveBlending}));S.add(motes);
(function vol(ms){const t=(ms||0)/1000;shaftMat.uniforms.t.value=t;
halo.size=3.6+Math.sin(t*9)*.25;
motes.rotation.y=t*.012;motes.position.y=Math.sin(t*.35)*.2;requestAnimationFrame(vol)})();}
// الفارس
function knight(color,sc){
const g=new THREE.Group(),body=new THREE.Bone(),torso=new THREE.Bone();g.add(body);body.position.y=1;body.add(torso);
const cloth=new THREE.MeshStandardMaterial({color,roughness:.75}),steel=mat(0xc9d2e0,.75),dark=mat(0x2b2433,.2),gold=mat(0xe9b96a,.7);
const ball=(r,m,p,x=0,y=0,z=0,part=Math.PI)=>mesh(new THREE.SphereGeometry(r,10,7,0,Math.PI*2,0,part),m,p,x,y,z);
const lathe=(pts,m,p,x=0,y=0,z=0)=>mesh(new THREE.LatheGeometry(pts.map(q=>new THREE.Vector2(q[0],q[1])),16),m,p,x,y,z);
const hoop=(r,t,m,p,y,z=0)=>{const o=mesh(new THREE.TorusGeometry(r,t,6,20),m,p,0,y,z);o.rotation.x=Math.PI/2;return o};
lathe([[0,0],[.29,.02],[.27,.18],[.34,.42],[.4,.66],[.34,.82],[.14,.9],[0,.92]],steel,torso).scale.z=.68;
lathe([[.42,-.32],[.34,-.08],[.3,.14]],cloth,torso).scale.z=.72;
hoop(.3,.045,gold,torso,.14).scale.y=.7;hoop(.17,.04,gold,torso,.9);ball(.07,gold,torso,0,.6,.27);
// عظمة رأس مستقلة لتتبّع النظر (Head Look-At)
const head=new THREE.Bone();head.position.y=.95;torso.add(head);
ball(.25,steel,head,0,.18,0);hoop(.253,.022,gold,head,.23);
mesh(box(.32,.045,.06),dark,head,0,.16,.225);mesh(box(.035,.2,.05),gold,head,0,.11,.245);
for(let i=0;i<9;i++){const t=i/8*2.2-1.1;ball(.075,cloth,head,0,.18+Math.cos(t)*.31,Math.sin(t)*.28)}
// الوشاح: 3 قطع على سلسلة عظام تحرّكها محاكاة Verlet (انظر capeSim)
cloth.userData.cloth=1;const capes=[];{let par=torso;for(let k=0;k<3;k++){const cb=new THREE.Bone();cb.position.set(0,k?-.4167:.8,k?0:-.3);par.add(cb);capes.push(cb);par=cb;
const cg=new THREE.PlaneGeometry(.7,.4167,8,4),cp=cg.attributes.position;
for(let i=0;i<cp.count;i++){const x=cp.getX(i),d=(k+.5-cp.getY(i)/.4167)/3;cp.setX(i,x*(1+d*.4));cp.setZ(i,x*x*.8+Math.sin(x*22)*.035*d)}
cg.computeVertexNormals();cg.translate(0,-.2083,0);mesh(cg,cloth,cb)}}const cape=capes[0];const knees=[],elbows=[];
const limb=(p,r1,r2,h,m,y)=>{mesh(cyl(r1,r2,h,12),m,p,0,y,0);ball(r1,m,p,0,y+h/2,0);ball(r2,m,p,0,y-h/2,0)};
const legs=[-.18,.18].map(x=>{const l=new THREE.Bone();l.position.set(x,.05,0);body.add(l);limb(l,.14,.11,.4,dark,-.22);const n=new THREE.Bone();n.position.y=-.45;l.add(n);knees.push(n);limb(n,.11,.09,.38,steel,-.21);ball(.12,gold,n,0,0,.05);
const f=ball(.14,steel,n,0,-.48,.07);f.scale.set(.95,.7,1.5);return l});
const arm=x=>{const a=new THREE.Bone();a.position.set(x,.75,0);a.rotation.order='YXZ';torso.add(a);
ball(.23,steel,a,0,.02,0,Math.PI*.6);hoop(.215,.022,gold,a,-.05);ball(.18,steel,a,0,-.08,0,Math.PI*.6);
limb(a,.1,.085,.24,cloth,-.22);const n=new THREE.Bone();n.position.y=-.38;a.add(n);elbows.push(n);ball(.1,gold,n);limb(n,.1,.075,.22,steel,-.14);ball(.095,dark,n,0,-.31,0);return a};
const R_=arm(-.48),L=arm(.48);L.rotation.x=-.4;
const sh=new THREE.Bone();sh.position.set(.1,-.17,.14);elbows[1].add(sh);sh.rotation.x=Math.PI/2;
lathe([[0,.12],[.14,.1],[.28,.06],[.4,0]],cloth,sh);hoop(.4,.035,gold,sh,0);hoop(.22,.018,steel,sh,.085);ball(.09,gold,sh,0,.11,0);
const sw=new THREE.Bone();sw.position.y=-.32;elbows[0].add(sw);
mesh(cyl(.04,.04,.3,8),dark,sw).rotation.x=Math.PI/2;ball(.06,gold,sw,0,0,-.18);
for(let i=0;i<4;i++)mesh(new THREE.TorusGeometry(.042,.009,5,10),gold,sw,0,0,-.11+i*.07);
mesh(cyl(.035,.035,.42,8),gold,sw,0,0,.18).rotation.z=Math.PI/2;[-.21,.21].forEach(x=>ball(.05,gold,sw,x,0,.18));
const bs=new THREE.Shape();bs.moveTo(-.06,0);bs.lineTo(-.045,1.08);bs.quadraticCurveTo(-.03,1.2,0,1.28);bs.quadraticCurveTo(.03,1.2,.045,1.08);bs.lineTo(.06,0);
const bl=mesh(new THREE.ExtrudeGeometry(bs,{depth:.008,bevelThickness:.014,bevelSize:.016,bevelSegments:1,curveSegments:5}),steel,sw,0,.004,.2);bl.rotation.x=Math.PI/2;bl.userData.blade=1;
mesh(box(.015,.05,.95),mat(0x8591a8,.8),sw,0,0,.68).userData.blade=1;
const tip=new THREE.Object3D();tip.position.z=1.47;sw.add(tip);const base=new THREE.Object3D();base.position.z=.3;sw.add(base);
const skin=skinKnight(g);g.scale.setScalar(sc);S.add(g);
return{g,body,torso,legs,knees,elbows,cape,capes,head,mid:[-.5,-.2,.3,0],bend:.5,lean:0,arm:R_,shield:L,sw,tip,base,cloth:skin,sc,pose:[-.5,-.2,.3,0],walk:0}}
// الصوت والمؤثرات
let ac;function snd(f,d,type='square',v=.08){if(!ac)return;const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime;o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(f/4,t+d);g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g);g.connect(ac.destination);o.start();o.stop(t+d)}
// شرر: InstancedMesh واحد بمخزون ثابت (draw call واحد بدل mesh لكل شرارة)
const SPK=256,sparks=[],sparkMesh=new THREE.InstancedMesh(box(.045,.045,.045),new THREE.MeshBasicMaterial({transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}),SPK),sDummy=new THREE.Object3D(),sCol=new THREE.Color();
sparkMesh.setColorAt(0,sCol);sparkMesh.frustumCulled=false;sparkMesh.count=0;S.add(sparkMesh);
function burst(p,c,n){for(let i=0;i<n&&sparks.length<SPK;i++){const t=rnd(.25,.7);sparks.push({p:p.clone(),c,v:new V(rnd(-5,5),rnd(0,6),rnd(-5,5)),t,max:t})}}
const trailGeo=new THREE.BufferGeometry(),N=12,tp=new Float32Array((N-1)*18);trailGeo.setAttribute('position',new THREE.BufferAttribute(tp,3));
// Volumetric Slash Arc: شريط بـ Shader (ضجيج ثلاثي الأبعاد + حواف ناعمة + Additive) يتلوّن حسب نوع الهجمة (أبيض/أزرق/ناري)
const tuv=new Float32Array((N-1)*12);for(let i=0;i<N-1;i++){const a=i/(N-1),b=(i+1)/(N-1);tuv.set([a,0,a,1,b,0,a,1,b,1,b,0],i*12)}trailGeo.setAttribute('uv',new THREE.BufferAttribute(tuv,2));
const trailMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:2,blending:THREE.AdditiveBlending,uniforms:{t:{value:0},col:{value:new THREE.Color(0xfff2d0)}},
vertexShader:`varying vec2 u;varying vec3 w;void main(){u=uv;w=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
fragmentShader:`uniform float t;uniform vec3 col;varying vec2 u;varying vec3 w;
float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){float n=n3(w*5.+vec3(0.,t*3.,0.))*.6+n3(w*11.-t)*.4;
float edge=smoothstep(0.,.35,u.y)*(1.-smoothstep(.85,1.,u.y))+pow(u.y,6.);
float a=pow(1.-u.x,1.6)*edge*(.3+n*.9);gl_FragColor=vec4(col*(1.+pow(u.y,4.)*1.2),a);}`});
const trail=new THREE.Mesh(trailGeo,trailMat);trail.frustumCulled=false;S.add(trail);
let hist=[];
// الهجمات: [ذراع أمام، دوران، معصم، جذع]
const ATK={a:{w:[-1.5,-1.8,1.3,-.7],e:[-1.3,1,1.4,.7],t:[.14,.12,.18],d:14,st:10},
b:{w:[-1.5,1.1,1.3,.8],e:[-1.4,-1.7,1.4,-.6],t:[.12,.12,.18],d:16,st:10},
c:{w:[-2.9,-.2,.3,-.2],e:[-.6,.1,1.2,.2],t:[.2,.12,.3],d:26,st:14},
h:{w:[-3.1,-.6,.2,-1],e:[-.5,.3,1.3,.6],t:[.42,.13,.35],d:40,st:28,br:1},
// شجرة الكومبو: L→L→H تنتهي بالضربة القاضية (f) التي ترفع العدو في الهواء، و L→H→مهارة تقوّي المهارة
f:{w:[-3.1,.5,.2,.9],e:[-.4,-.6,1.4,-.7],t:[.26,.12,.4],d:52,st:22,br:1,launch:1}};
// Hitstop متغير حسب الضربة (80–160ms)
ATK.a.hs=.08;ATK.b.hs=.09;ATK.c.hs=.12;ATK.h.hs=.14;ATK.f.hs=.16;
const SK=[{n:'إعصار',cd:7,t:.7,d:28},{n:'اندفاع',cd:5,t:.35,d:32},{n:'زلزال',cd:12,t:.9,d:48},{n:'شحن زائد',cd:16,t:.5,d:0},{n:'خاطفة',cd:8,t:.45,d:34}];
// ===== عدّاد الغضب + الضربة القصوى (Ultimate): تصوير بطيء للأعداء + تحمّل لا نهائي 3 ثوانٍ =====
let rageG=0,ultT=0,caT=0;const fields=[],stats={};
function ult(){if(state!='play'||rageG<100||P.hp<=0)return;rageG=0;ultT=3;say('غضب المحارب!',1.2);ring(P.g.position,8,0xffd070);snd(220,.8,'sawtooth',.2);snd(660,.8,'triangle',.15);shake=.5}
// Afterimage: ظل شبحي رخيص (مجسم واحد = draw call واحد) بدل نسخ الفارس كاملاً — اختيار أداء
const ghostGeo=new THREE.LatheGeometry([[0,0],[.3,.1],[.34,.9],[.5,1.5],[.3,1.75],[.26,2.1],[0,2.35]].map(q=>new THREE.Vector2(q[0],q[1])),12),ghosts=[];
function ghost(f){let o=ghosts.find(x=>x.t<=0);if(!o){if(ghosts.length>7)return;o={m:new THREE.Mesh(ghostGeo,new THREE.MeshBasicMaterial({color:0x7fc8ff,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false})),t:0};S.add(o.m);ghosts.push(o)}
o.t=.35;o.m.visible=true;o.m.position.copy(f.g.position);o.m.position.y=0;o.m.rotation.y=f.g.rotation.y}
const rings=[],skb=[...document.querySelectorAll('#skills button')];
const ringGeo=new THREE.RingGeometry(.8,1,48);
// حلقات الصدمة: مخزون يُعاد استعماله (بدون إنشاء خامات جديدة كل مرة)
function ring(p,r,c){let q=rings.find(x=>x.t>1);if(!q){if(rings.length>13)return;q={o:new THREE.Mesh(ringGeo,new THREE.MeshBasicMaterial({transparent:true,side:2,depthWrite:false})),r,t:0};q.o.rotation.x=-Math.PI/2;S.add(q.o);rings.push(q)}
q.r=r;q.t=0;q.o.visible=true;q.o.scale.setScalar(.3);q.o.material.opacity=1;q.o.material.color.setHex(c);q.o.position.set(p.x,.08,p.z)}
// ===== Decals: آثار المعركة على الأرض =====
function decalTex(draw){const cv=document.createElement('canvas');cv.width=cv.height=256;const x=cv.getContext('2d');x.translate(128,128);x.lineCap='round';draw(x);return new THREE.CanvasTexture(cv)}
function crack(x,a,len,w){let r=8;x.beginPath();x.moveTo(Math.cos(a)*r,Math.sin(a)*r);while(r<len){r+=rnd(12,24);a+=rnd(-.28,.28);x.lineTo(Math.cos(a)*r,Math.sin(a)*r)}x.lineWidth=w;x.stroke()}
const DT={
slash:decalTex(x=>{x.strokeStyle='#fff';for(let i=-1;i<2;i++){x.lineWidth=i?4:8;x.beginPath();x.moveTo(-100,i*22+rnd(-6,6));x.quadraticCurveTo(0,i*22-24,100,i*22+rnd(-6,6));x.stroke()}}),
scorch:decalTex(x=>{const g=x.createRadialGradient(0,0,10,0,0,120);g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(.55,'rgba(255,255,255,.5)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(-128,-128,256,256);x.fillStyle='#fff';for(let i=0;i<90;i++){const a=rnd(0,7),r=rnd(30,115);x.beginPath();x.arc(Math.cos(a)*r,Math.sin(a)*r,rnd(1,5),0,7);x.fill()}}),
cracks:decalTex(x=>{x.strokeStyle='#fff';for(let i=0;i<11;i++)crack(x,i/11*6.283+rnd(-.2,.2),rnd(70,100),rnd(3,7))})};
// ===== Decals على GPU: كل الآثار تُرسم داخل نسيج واحد (FBO) يُضرب في لون الأرض — صفر draw calls إضافية، مع تلاشٍ حقيقي =====
const decalRT=new THREE.WebGLRenderTarget(1024,1024,{depthBuffer:false}),dCam=new THREE.OrthographicCamera(-16,16,16,-16,0,20),dScene=new THREE.Scene();
dCam.position.set(0,10,0);dCam.up.set(0,0,-1);dCam.lookAt(0,0,0);
const dMat=new THREE.MeshBasicMaterial({map:DT.slash,transparent:true,depthTest:false,depthWrite:false}),dFade=new THREE.MeshBasicMaterial({color:0x030303,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,transparent:true});
const dStamp=new THREE.Mesh(new THREE.PlaneGeometry(1,1),dMat);dScene.add(dStamp);let dT=0;
function dDraw(){const ac=R.autoClear,rt=R.getRenderTarget();R.autoClear=false;R.setRenderTarget(decalRT);R.render(dScene,dCam);R.setRenderTarget(rt);R.autoClear=ac}
function decal(type,p,size,color,op=.8){dStamp.material=dMat;dMat.map=DT[type];dMat.color.setHex(color);dMat.opacity=op;dStamp.position.set(p.x,0,p.z);dStamp.rotation.set(-Math.PI/2,0,rnd(0,6.283));dStamp.scale.set(size,size,1);dDraw()}
function clearDecals(){const rt=R.getRenderTarget();R.setRenderTarget(decalRT);R.setClearColor(0xffffff,1);R.clear();R.setRenderTarget(rt);R.setClearColor(0,1)}
// التلاشي: طبقة بيضاء خفيفة تُضاف كل 0.12 ثانية (تقدّم مضمون حتى مع دقة 8-بت)
function fadeDecals(dt){if((dT+=dt)>.12){dT=0;dStamp.material=dFade;dStamp.position.set(0,0,0);dStamp.rotation.set(-Math.PI/2,0,0);dStamp.scale.set(40,40,1);dDraw()}}
clearDecals();
// ===== Particles: جمر المشاعل + غبار الضربات =====
function dotTex(a){const cv=document.createElement('canvas');cv.width=cv.height=64;const x=cv.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,'+a+')');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(cv)}
const puffTex=dotTex(.8);
// غبار الضربات: Points واحد بمخزون ثابت (حجم وشفافية لكل نقطة) بدل Sprite لكل نفخة
const PUF=96,puffs=[],pgeo=new THREE.BufferGeometry(),ppos=new Float32Array(PUF*3),pdat=new Float32Array(PUF*2);
pgeo.setAttribute('position',new THREE.BufferAttribute(ppos,3));pgeo.setAttribute('d',new THREE.BufferAttribute(pdat,2));pgeo.setDrawRange(0,0);
const puffPts=new THREE.Points(pgeo,new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{map:{value:puffTex},h:{value:300}},
vertexShader:`attribute vec2 d;varying float a;uniform float h;void main(){a=d.y;vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=d.x*h/-mv.z;}`,
fragmentShader:`uniform sampler2D map;varying float a;void main(){gl_FragColor=vec4(.72,.55,.44,texture2D(map,gl_PointCoord).a*a);}`}));puffPts.frustumCulled=false;S.add(puffPts);
function puff(p,n,spd){for(let i=0;i<n&&puffs.length<PUF;i++){const a=i/n*6.283+rnd(-.2,.2),t=rnd(.6,1.1);puffs.push({p:new V(p.x,.25,p.z),v:new V(Math.cos(a)*spd,rnd(.2,1),Math.sin(a)*spd),t,max:t})}}
{const PER=14,N=flames.length*PER,eg=new THREE.BufferGeometry(),ep=new Float32Array(N*3),age=[...Array(N)].map(Math.random);
eg.setAttribute('position',new THREE.BufferAttribute(ep,3));
const em=new THREE.Points(eg,new THREE.PointsMaterial({map:dotTex(1),color:0xff9a3c,size:.16,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));em.frustumCulled=false;S.add(em);
let last=0;(function fx(ms){const dt=Math.min(.05,((ms||0)-last)/1000);last=ms||0;
for(let i=0;i<N;i++){const f=flames[i/PER|0].position,k=age[i]=(age[i]+dt*.5)%1;
ep.set([f.x+Math.sin(k*9+i)*.35*k,f.y+.3+k*2.6,f.z+Math.cos(k*7+i*2)*.35*k],i*3)}
eg.attributes.position.needsUpdate=true;
for(let i=puffs.length-1;i>=0;i--){const q=puffs[i];q.t-=dt;q.p.addScaledVector(q.v,dt);q.v.multiplyScalar(Math.max(0,1-3*dt));if(q.t<=0)puffs.splice(i,1)}
puffs.forEach((q,i)=>{const k=1-q.t/q.max;q.p.toArray(ppos,i*3);pdat[i*2]=.5+k*1.8;pdat[i*2+1]=Math.max(0,.55*(1-k))});pgeo.setDrawRange(0,puffs.length);pgeo.attributes.position.needsUpdate=pgeo.attributes.d.needsUpdate=true;puffPts.material.uniforms.h.value=R.domElement.height*.5/Math.tan(C.fov*Math.PI/360);
requestAnimationFrame(fx)})();}
// ===== المهارات المتشابكة (Combo-aware + Synergy) =====
function skill(i){if(state!='play'||P.hp<=0)return;
if(i==0&&P.act=='skill'&&P.key==0){P.ext=1;return} // ضغطة ثانية أثناء الإعصار = دوران ممتد
if(i==3&&P.rage>0&&P.act!='skill'){P.rage=0;say('هدوء',.5);return} // إلغاء الشحن الزائد يدوياً
if(P.cds[i]>0)return;
const air=i==2&&(P.act=='roll'||P.act=='skill'&&P.key<2); // الزلزال يُفعّل من الجو (تدحرج/إعصار/اندفاع)
const special=P.act=='atk'&&P.lh; // L → H → مهارة
if(!air&&!['idle','block','atk'].includes(P.act))return;
P.cds[i]=SK[i].cd*(special?.6:1);director.record('skill');P.act='skill';P.key=i;P.t=air?.3:0;P.done=new Set();P.phase=0;P.ext=0;P.gt=0;P.emp=(special?1.5:1)*(air?1.25:1);P.body.rotation.x=0;P.body.rotation.y=0;
if(special)say('تشابك!',.6);
const e=near(),ed=e?e.g.position.distanceTo(P.g.position):99;
if(i==1){P.g.rotation.y=e&&ed<9?to(P,e):yaw;ghost(P)}
if(i==4){const p=P.g.position;ghost(P);burst(p.clone().setY(1),0xc08bff,30);
if(e&&ed<8){ // Blink Strike: اختفاء ثم ظهور خلف الهدف مع ضربة تلقائية؛ على هدف طائر أو مُبطَّأ: ضرر ×1.5 واسترجاع الاندفاع
if(e.air>0||e.slow>0){P.emp*=1.5;P.cds[1]=0;say('ضربة خاطفة!',.6)}
p.copy(e.g.position).addScaledVector(fw(e.g.rotation.y),-1.7*e.sc);p.y=0;clamp(P);P.g.rotation.y=to(P,e);yaw=P.g.rotation.y}
else{P.key=1;P.g.rotation.y=yaw} // بلا هدف في 8م: تتحول إلى اندفاع
burst(p.clone().setY(1),0xc08bff,30)}
if(i==3){P.rage=8;ring(P.g.position,3,0xff7a30);snd(440,.5,'triangle',.15);say('شحن زائد!',.9)}else snd(i==2?300:600,.4,'sawtooth',.12)}
function area(r){for(const v of E)if(!P.done.has(v)&&v.g.position.distanceTo(P.g.position)<r+v.sc*.5+(v.air>0?1.2:0)){P.done.add(v);damage(P,v,{d:SK[P.key].d*(P.emp||1),br:1,hs:.1})}}
function cast(f,dt){const i=f.key,t=f.t,p=f.g.position;let g=[-.5,-.2,.3,0],dur=SK[i].t;
if(i==0){ // إعصار: الإمساك أو الضغط مرتين يمدّ الدوران (يستنزف التحمّل)، ونهايته ترفع الأعداء لفتح الـ Air-Juggle
if(t>.4&&(keys.Digit1||keys.sk0))f.ext=1;
if(f.ext){dur=1.6;if(ultT<=0)P.st=Math.max(0,P.st-50*dt);if(P.st<=0)dur=Math.min(dur,Math.max(.7,t))}
g=[-1.5,-1.4,1.45,0];f.body.rotation.y=t/.7*Math.PI*4;
const n=Math.floor((t-.15)/.3)+1;if(t>.15&&f.phase<n){f.phase=n;f.done.clear();area(3.4);ring(p,3.6,0xffd070);decal('slash',p,5,0x2a1710);puff(p,14,6)}
if(t>dur){for(const v of E)if(v.hp>0&&!v.boss&&v.g.position.distanceTo(p)<3.8){v.air=.9;v.jug=0}ring(p,4.6,0xfff0b0)}}
if(i==1){g=[-1.55,-.1,1.55,.2];p.addScaledVector(fw(f.g.rotation.y),20*dt);area(1.7);if((f.gt+=dt)>.07){f.gt=0;ghost(f)}if(Math.random()<.8)burst(p.clone().setY(1),0x8fd8ff,2)}
if(i==2){g=t<.45?[-3.1,-.2,.3,0]:[-.4,0,1.3,0];f.body.position.y=1+(t<.45?Math.sin(t/.45*Math.PI)*1.6:0);
if(!f.phase&&t>.45){f.phase=1;area(6);ring(p,6.5,0xff7a30);decal('scorch',p,6,0x1c0c06,.85);decal('cracks',p,12,0xff6a20,.9,3.2);puff(p,28,9);burst(p.clone().setY(.3),0xffa040,60);shake=.7;snd(90,.6,'sawtooth',.25);
fields.push({x:p.x,z:p.z,t:3,k:0})}} // حقل التصدعات: يبطئ الأعداء 3 ثوانٍ
if(i==3)g=[-2.9,0,.2,0];
if(i==4){f.g.visible=t>.07;g=t<.12?[-1.5,-1.8,1.3,-.7]:[-1.3,1,1.4,.7];if(!f.phase&&t>.12){f.phase=1;area(3.2);for(const v of f.done)v.kb.multiplyScalar(2.5);ring(p,4,0xc08bff);decal('scorch',p,4,0x2c1248,.7);shake=.45}}
if(t>dur){f.act='idle';f.body.rotation.y=0;f.body.position.y=1;f.g.visible=true}return g}
let pitch=.3,mouseUsed=false,everLocked=false,lockFailed=false,P,E=[],wave=0,state='menu',yaw=0,stop=0,shake=0,score=0,combo=0,comboT=0,msgT=0,nextT=0;
const keys={},joy={x:0,y:0};
// ===== أنظمة الذكاء: زخم عالمي + خريطة تأثير 8×8 + مخرج متكيف (Q-table محفوظ محلياً) =====
let momentum=MOMENTUM.base,waveComp='duelists',waveDmg=0,slowT=0;
const imap=new InfluenceMap(16);
let director;try{director=new Director(JSON.parse(localStorage.getItem('sword-arena-q')||'null'))}catch(e){director=new Director()}
const saveQ=()=>{try{localStorage.setItem('sword-arena-q',JSON.stringify(director.q))}catch(e){}};
const COMP={duelists:['المبارزون',0xa8323e],rushers:['المندفعون',0xc8642a],flankers:['المتسللون',0x3f7d4a],bruisers:['المحطِّمون',0x8a4fb0]};
// ===== Telegraph: حلقة أرضية تنكمش نحو لحظة الضربة (برتقالي = يُصد، بنفسجي = كاسرة للصد، أبيض = صد الآن) =====
const teleGeo=new THREE.RingGeometry(.94,1,48);
function teleRing(){const m=new THREE.Mesh(teleGeo,new THREE.MeshBasicMaterial({color:0xff7a20,transparent:true,opacity:0,side:2,depthWrite:false}));m.rotation.x=-Math.PI/2;m.visible=false;m.renderOrder=2;S.add(m);return m}
// تحرير ذاكرة الفارس كاملة (هندسة + خامات) لمنع التسريب بين الجولات
function freeKnight(f){S.remove(f.g);f.g.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.dispose();if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose()});if(f.tele){S.remove(f.tele);f.tele.material.dispose()}}
function say(t,s=1.4){$('msg').textContent=t;msgT=s}
function fighter(k,hp){return Object.assign(k,{hp,max:hp,st:100,act:'idle',t:0,cd:rnd(.6,1.6),atk:null,kb:new V(),flash:0,hkT:9,hkA:0,slow:0,air:0,jug:0,lh:0,wm:1,mem:newMemory(),think:0,arch:ARCHETYPES.duelists,phase:1,dv:new V(),goal:'hold',chain:0})}
function reset(){E.forEach(freeKnight);E=[];if(P)freeKnight(P);momentum=MOMENTUM.base;waveDmg=0;slowT=0;rageG=0;ultT=0;fields.length=0;ghosts.forEach(o=>{o.t=0;o.m.visible=false});P=fighter(knight(0x2f6fd0,1),140);P.g.position.z=-5;P.cds=[0,0,0,0,0];P.rage=0;pitch=.3;clearDecals();rings.forEach(r=>{r.t=2;r.o.visible=false});sparks.length=0;puffs.length=0;wave=0;yaw=0;score=0;combo=0;hist=[];nextT=1;say('استعد!')}
function spawn(){
// المخرج المتكيف: يقيّم الموجة السابقة ثم يختار تكوين الموجة الجديدة حسب أسلوب اللاعب
if(wave>0){director.endWave(waveDmg/P.max);saveQ()}waveDmg=0;waveComp=director.beginWave().comp;
wave++;const boss=wave==6,n=boss?1:Math.min(1+(wave>>1),3),others=Object.keys(COMP);
for(let i=0;i<n;i++){const kind=i<2?waveComp:others[Math.random()*4|0];
const e=fighter(knight(boss?0x1d1420:COMP[kind][1],boss?1.45:1),boss?420:55+wave*10);e.boss=boss;e.arch=boss?{...ARCHETYPES.boss}:ARCHETYPES[kind];e.tele=teleRing();const a=yaw+(i-(n-1)/2)*.5;e.g.position.set(P.g.position.x+Math.sin(a)*9,0,P.g.position.z+Math.cos(a)*9);clamp(e);E.push(e)}
say(boss?'الزعيم: الفارس الأسود':'الموجة '+wave+' · '+COMP[waveComp][0])}
function clamp(f){const p=f.g.position,d=Math.hypot(p.x,p.z);if(d>15){p.x*=15/d;p.z*=15/d}}
const fw=a=>new V(Math.sin(a),0,Math.cos(a));
const diff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const to=(a,b)=>Math.atan2(b.g.position.x-a.g.position.x,b.g.position.z-a.g.position.z);
const near=()=>E.filter(e=>e.hp>0).sort((a,b)=>a.g.position.distanceTo(P.g.position)-b.g.position.distanceTo(P.g.position))[0];
function attack(f,k){f.act='atk';f.atk=ATK[k];f.key=k;f.t=0;f.hit=false;f.queue=false;f.cue=0;f.feint=0;f.lh=0;f.wm=f==P?1:2.8*(1-.3*momentum)*(f.fast?.5:1);f.fast=0}
function press(k){if(state!='play'||P.hp<=0)return;
if(k=='block'){if(P.act=='idle'||P.act=='skill'&&P.key==1){P.body.rotation.y=0;P.act='block';P.t=0;director.record('block')}return}
if(k=='roll'){if(P.act!='roll'&&P.act!='hurt'&&P.st>=22){P.st-=22;P.act='roll';P.t=0;director.record('roll');const m=move();if(m.lengthSq())P.g.rotation.y=Math.atan2(m.x,m.z);snd(200,.2,'sine')}return}
if(P.act=='atk'){P.queue=k;return}
// إلغاءات المهارة: الاندفاع → ضربة (ضرر +50%)، والتدحرج → ضربة بعد منتصفه (Roll-cancel)
const dc=P.act=='skill'&&P.key==1&&P.t>.08,rc=P.act=='roll'&&P.t>.25;
if(P.act!='idle'&&P.act!='block'&&!dc&&!rc)return;
if(dc||rc){P.dashHit=dc?1:0;P.body.rotation.set(0,0,0);P.body.position.y=1}
const key=k=='heavy'?'h':'a';if(ultT<=0){if(P.st<ATK[key].st)return;P.st-=ATK[key].st}director.record(k=='heavy'?'heavy':'light');aim();attack(P,key)}
function aim(){const e=near(),close=e&&e.g.position.distanceTo(P.g.position)<4.5&&(!mouseUsed||Math.abs(diff(to(P,e),yaw))<1.6);P.g.rotation.y=close?to(P,e):yaw}
function move(){const x=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0)+joy.x,y=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)-joy.y;
const m=fw(yaw).multiplyScalar(y).add(new V(-Math.cos(yaw),0,Math.sin(yaw)).multiplyScalar(x));if(m.length()>1)m.normalize();return m}
function damage(src,v,a){
if(v.hp<=0||v.act=='roll'||(v==P&&v.act=='skill')||v.act=='dodge'&&v.t<.25)return;
const front=Math.abs(diff(to(v,src),v.g.rotation.y))<1.4,p=v.g.position.clone();p.y=1.5*v.sc;
let d=a.d*(src==P?(P.rage>0?2:1):(src.boss?1.1:.55));
if(src==P&&P.dashHit&&a.w){d*=1.5;P.dashHit=0}
if(v.air>0){d*=1.3;if((v.jug=(v.jug||0)+1)<4)v.air=Math.max(v.air,.55)} // Air-Juggle: الهدف الطائر يأخذ ضرراً أكبر ويبقى معلقاً
if(v!=P&&v.act=='hurt'&&v.t<0)d*=1.5; // عدو مترنح بعد صد مثالي: ضرر مضاعف
if(v.act=='block'&&front){
if(v==P&&v.t<.25){
// مكافأة الصد المثالي: ترنح طويل + تصوير بطيء + حلقات + نغمتان + كسر زخم الأعداء
src.act='hurt';src.t=-1.4;src.chain=0;src.mem.plan=[];v.st=100;momentum=clamp01(momentum+MOMENTUM.onPerfectParry);director.record('parry');rageG=Math.min(100,rageG+34);
say('رد مثالي!',1);burst(p,0xffffff,50);ring(v.g.position,3.5,0xffffff);ring(v.g.position,5.5,0x8fd8ff);snd(1500,.35,'triangle',.16);snd(2250,.5,'sine',.12);stop=.16;slowT=.5;shake=.35;return}
if(!a.br){burst(p,0xfff0b0,12);snd(900,.15,'triangle',.12);shake=.15;if(v!=P)v.t=.3;if(v==P){v.st-=d;d*=.15;if(v.st<0){v.st=0;v.act='hurt';v.t=-.4}}else return}}
v.hp-=d;v.flash=.15;v.hkT=0;v.hkA=(a.br?1:.6)*(Math.random()<.5?1:-1);v.kb.copy(fw(to(src,v))).multiplyScalar(a.br?9:4.5);
if(!(v.boss&&!a.br)&&v.act!='block'){v.act='hurt';v.t=0}
burst(p,0xff4b55,a.br?28:14);decal('slash',v.g.position,a.br?2.6:1.6,0x3a2015,.75);snd(a.br?130:240,.2,'sawtooth',.14);stop=a.hs||(a.br?.12:.06);shake=a.br?.4:.2;if(a.launch&&v!=P&&!v.boss&&v.hp>0){v.air=.9;v.jug=0}
if(src==P){rageG=Math.min(100,rageG+2);combo++;comboT=2;score+=Math.round(d)*(1+(combo>>2))}else{combo=0;caT=.4;stats.hit=(stats.hit||0)+1;waveDmg+=d;momentum=clamp01(momentum+MOMENTUM.onEnemyHit)}
if(v.hp<=0){v.act='dead';v.t=0;if(v!=P){P.hp=Math.min(P.max,P.hp+14)}else{state='over';end('سقطت في المعركة')}}}
function end(t){director.endWave(waveDmg/P.max);saveQ();document.exitPointerLock&&document.exitPointerLock();setTimeout(()=>{$('menu').style.display='flex';$('menu').querySelector('h1').textContent=t;$('menu').querySelector('p').textContent='نقاطك: '+score;$('go').textContent='العب مرة أخرى'},1300)}
// ===== دماغ العدو: القرار في ai.ts (Utility + شجرة سلوك + GOAP) والتنفيذ هنا =====
function think(f,dt){
const p=f.g.position,pp=P.g.position,d=p.distanceTo(pp),a=to(f,P),reach=1.9*f.sc,A=f.arch;
f.cd-=dt;f.mem.planAge+=dt;
// مراحل الزعيم: تغيّر السلوك عند 66% و 33% مع إيموت
if(f.boss){const ph=bossPhase(f.hp/f.max);if(ph!=f.phase){f.phase=ph;Object.assign(A,ph==2?{aggr:.85,feint:.9,speed:1.25}:{aggr:1,heavy:.85,guard:.75,speed:1.4});
f.act='taunt';f.t=0;f.cd=.3;f.chain=0;say(ph==2?'«أهذا كل ما لديك؟»':'«الآن سأحطمك!»',1.6);ring(p,7,ph==2?0xd04cff:0xff3020);burst(p.clone().setY(1.5),0xff5030,40);
P.kb.copy(fw(a)).multiplyScalar(10);momentum=clamp01(momentum+.25);shake=.6;snd(80,.9,'sawtooth',.22)}}
if(f.act=='dodge'){p.addScaledVector(f.dv,dt);f.dv.multiplyScalar(Math.exp(-5*dt));f.g.rotation.y+=diff(a,f.g.rotation.y)*Math.min(1,10*dt);if(f.t>.38)f.act='idle';return true}
if(f.act=='taunt'){f.g.rotation.y+=diff(a,f.g.rotation.y)*Math.min(1,7*dt);if(f.t>.9)f.act='idle';return false}
if(f.act!='idle'&&f.act!='block')return false;
f.g.rotation.y+=diff(a,f.g.rotation.y)*Math.min(1,7*dt);
// بعد صد ناجح: رد سريع (Riposte)
if(f.act=='block'){if(f.t>.5){f.act='idle';if(f.riposte&&d<reach+.8){f.riposte=0;f.fast=1;attack(f,'b');snd(520,.12,'sine')}}return false}
const mine=Math.abs(diff(to(P,f),P.g.rotation.y));
const threat=d<1.5+f.sc+.8&&mine<1.25&&P.act=='atk'&&!P.hit||P.act=='skill'&&P.key!=3&&d<4.5;
f.think-=dt;
if(f.think<=0||threat&&!f.saw){f.think=rnd(.1,.2);
f.goal=decide({dist:d,reach,hpFrac:f.hp/f.max,playerAct:P.act,playerThreat:threat,behindPlayer:mine>1.4,playerBlockRate:director.blockRate(),
attackers:E.filter(e=>e!=f&&e.act=='atk').length,maxAttackers:wave>3&&!f.boss?2:1,cooldown:f.cd,momentum,crowd:clamp01((imap.sample(p.x,p.z)-1)/1.5),boss:!!f.boss,phase:f.phase,arch:A,rand:Math.random},f.mem)}
f.saw=threat;
const sp=(f.boss?3:2.4+wave*.15)*A.speed*(1+momentum*.3)*(f.slow>0?.45:1),g=f.goal;f.goal='hold';if(g!='hold'&&g!='approach'&&g!='flank')stats[g]=(stats[g]||0)+1;
const cool=()=>{f.cd=rnd(.8,2)*(1-.35*momentum)*(f.boss?.55:wave<3?1.5:1)/(.5+A.aggr)};
if(g=='approach'){p.addScaledVector(fw(a),sp*dt);f.goal=g;return true}
if(g=='flank'){ // الالتفاف: زاوية أقل ازدحاماً وخلف اللاعب من خريطة التأثير، والحركة على قوس
const r=f.cd<=0?reach*.9:reach+2.2,cur=Math.atan2(p.x-pp.x,p.z-pp.z),ang=imap.bestAngle(pp.x,pp.z,r,P.g.rotation.y,cur,A.flank*1.2),da=diff(ang,cur);
const nx=cur+Math.sign(da)*Math.min(Math.abs(da),sp*1.2*dt/Math.max(d,1.2)),rr=d+Math.sign(r-d)*Math.min(Math.abs(r-d),sp*dt);
p.set(pp.x+Math.sin(nx)*rr,0,pp.z+Math.cos(nx)*rr);if(Math.abs(da)<.25&&Math.abs(r-d)<.4)advancePlan(f.mem,'flank');else f.goal=g;return true}
if(g=='light'||g=='heavy'||g=='feint'){const hv=g=='heavy'||g=='feint'&&Math.random()<.5;attack(f,hv?'h':['a','b','c'][Math.random()*3|0]);
f.feint=g=='feint';if(g!='feint'){cool();f.chain=f.boss?f.phase-1:momentum>.7?1:0}advancePlan(f.mem,g);
if(hv)snd(170,.4,'sawtooth',.13);else snd(520,.12,'sine');return false}
if(g=='parry'){f.act='block';f.t=0;f.riposte=Math.random()<A.guard+.2;advancePlan(f.mem,g);return false}
if(g=='dodge'){f.act='dodge';f.t=0;f.dv.copy(fw(a+Math.PI+(Math.random()<.5?1:-1)*rnd(.5,1.2))).multiplyScalar(f.boss?9:7);puff(p,5,3);snd(260,.18,'sine',.07);advancePlan(f.mem,g);return true}
if(g=='taunt'){f.act='taunt';f.t=0;momentum=clamp01(momentum+MOMENTUM.onTaunt);ring(p,2.2,0xff5533);snd(110,.5,'sawtooth',.1);advancePlan(f.mem,g);return false}
p.addScaledVector(fw(a+1.57),(E.indexOf(f)%2?1:-1)*.8*dt);return true}
// Two-Bone IK تحليلي: يضع اليد على الهدف (بإحداثيات الجذع نسبةً للكتف) — يُستعمل لذراع الترس عند الصد
function ik2(sh,el,l1,l2,tx,ty,tz){const n=Math.hypot(tx,ty,tz)||1,d=Math.min(l1+l2-.01,Math.max(Math.abs(l1-l2)+.01,n));
const th=-Math.acos(Math.max(-1,Math.min(1,-ty/n))),al=Math.acos((l1*l1+d*d-l2*l2)/(2*l1*d)),ga=Math.acos((l1*l1+l2*l2-d*d)/(2*l1*l2));
sh.rotation.set(th+al,Math.atan2(tx,tz),0);el.rotation.x=-(Math.PI-ga)}
// الوشاح: سلسلة Verlet من 3 نقاط (جاذبية + قصور ذاتي + منع اختراق الظهر) تُحوَّل إلى زوايا العظام الثلاث
const cA=new V(),cT=new V();
function capeSim(f,dt){const L=.4167*f.sc,c=f.cv||(f.cv=[0,1,2].map(()=>({p:new V(),o:new V()})));f.capes[0].getWorldPosition(cA);
const yw=f.g.rotation.y,fx=Math.sin(yw),fz=Math.cos(yw);
if(!f.cvOk||c[0].p.distanceToSquared(cA)>9){f.cvOk=1;c.forEach((q,i)=>{q.p.set(cA.x-fx*.1*(i+1),cA.y-L*(i+1),cA.z-fz*.1*(i+1));q.o.copy(q.p)})}
let prev=cA;c.forEach((q,i)=>{cT.copy(q.p).sub(q.o).multiplyScalar(.88);q.o.copy(q.p);q.p.add(cT);q.p.y-=16*dt*dt*f.sc;
cT.copy(q.p).sub(prev);q.p.copy(prev).addScaledVector(cT,L/(cT.length()||1));
const z=(q.p.x-cA.x)*fx+(q.p.z-cA.z)*fz,lim=-.07*(i+1)*f.sc;if(z>lim){q.p.x+=fx*(lim-z);q.p.z+=fz*(lim-z)}
if(q.p.y<.06)q.p.y=.06;prev=q.p});
let pa=0,pv=cA;c.forEach((q,i)=>{const a=Math.atan2(-((q.p.x-pv.x)*fx+(q.p.z-pv.z)*fz),-(q.p.y-pv.y));f.capes[i].rotation.x=a-pa-(i?0:f.lean);pa=a;pv=q.p})}
function update(f,dt){
f.t+=dt;const p=f.g.position;let goal=[-.5,-.2,.3,0],rate=12,moving=false;
p.addScaledVector(f.kb,dt);f.kb.multiplyScalar(Math.exp(-8*dt));f.slow-=dt;
if(f.air>0&&f.act!='dead'){f.air-=dt;p.y=Math.max(0,Math.sin(Math.min(1,f.air/.9)*Math.PI)*1.6);f.act='hurt';f.t=Math.min(f.t,.1);if(f.air<=0){p.y=0;puff(p,6,3)}}
if(f.act!='dead'){
if(f==P){
P.st=Math.min(100,P.st+(P.act=='block'?6:24)*dt);const m=move();
if(P.rage>0){P.rage-=dt;P.hp=Math.max(1,P.hp-3*dt)} // الشحن الزائد: ضرر ×2 وتهدئة أسرع مقابل نزيف HP
P.cds=P.cds.map(c=>Math.max(0,c-dt*(P.rage>0?1.5:1)));
if(P.act=='block'&&!(keys.KeyL||keys.ShiftLeft||keys.touchBlock)&&P.t>.25)P.act='idle';
if((P.act=='idle'||P.act=='block')&&m.lengthSq()>.02){p.addScaledVector(m,(P.act=='block'?2:P.rage>0?7:5.5)*dt);moving=true;const e=near();
const face=P.act=='block'&&e?to(P,e):Math.atan2(m.x,m.z);P.g.rotation.y+=diff(face,P.g.rotation.y)*Math.min(1,14*dt)}
}else if(P.hp>0){
moving=think(f,dt)}}
// الخدعة (Feint): يلغي الضربة عند 70% من التحضير ثم يضرب فعلياً بتحضير أقصر لمعاقبة الصد المبكر
if(f.act=='atk'&&f.feint&&f.t>f.atk.t[0]*f.wm*.7){const n=f.key=='h'?'c':'h';f.fast=1;attack(f,n);f.cd=rnd(1,2)}
if(f.act=='atk'){
const k=f.atk,w=k.t[0]*f.wm,s=k.t[1],r=k.t[2];
if(f.t<w){goal=k.w;rate=f==P?20:9}
else if(f.t<w+s){goal=k.e;rate=30;p.addScaledVector(fw(f.g.rotation.y),(f==P?3.5:2.5)*dt);
if(!f.hit&&f.t>w+s*.4){f.hit=true;snd(700,.1,'sine',.1);for(const v of f==P?E:[P]){if(p.distanceTo(v.g.position)<1.5*f.sc+v.sc+.2&&Math.abs(diff(to(f,v),f.g.rotation.y))<1.25)damage(f,v,k)}}}
else{goal=k.e;
if(f.queue&&(f.key=='a'||f.key=='b')&&f.t>w+s+.06){const hv=f.queue=='heavy',n=f.key=='a'?(hv?'h':'b'):(hv?'f':'c'),lh=f.key=='a'&&hv;if(ultT>0||P.st>=ATK[n].st){if(ultT<=0)P.st-=ATK[n].st;const e=near();if(e&&p.distanceTo(e.g.position)<5)f.g.rotation.y=to(P,e);attack(f,n);f.lh=lh;if(n=='f'){say('ضربة قاضية!',.6);snd(330,.3,'triangle',.12)}}else f.queue=false}
else if(f.t>w+s+r){f.act='idle';if(f!=P&&f.chain>0&&P.hp>0){f.chain--;f.fast=1;f.g.rotation.y=to(f,P);attack(f,f.chain?'b':'h')}}}}
if(f.act=='skill')goal=cast(f,dt);
if(f.act=='block')goal=[-1.35,.6,-.1,.25];
if(f.act=='taunt')goal=[-2.9,0,.2,0];
if(f.act=='hurt'){goal=[.3,-.8,.6,-.4];if(f.t>.3)f.act='idle'}
if(f.act=='roll'){p.addScaledVector(fw(f.g.rotation.y),10*dt);f.body.rotation.x=Math.min(1,f.t/.45)*Math.PI*2;f.body.position.y=1-.45*Math.sin(Math.min(1,f.t/.45)*Math.PI);if(f.t>.45){f.act='idle';f.body.rotation.x=0;f.body.position.y=1;puff(p,5,2.5)}}
if(f.act=='dead'){f.g.rotation.x=-Math.min(1,f.t*2)*1.5;f.g.position.y=.3*Math.min(1,f.t*2)-Math.max(0,f.t-1.5)}
const ease=1-Math.exp(-rate*1.9*dt);f.mid=f.mid.map((v,i)=>v+(goal[i]-v)*ease);f.pose=f.pose.map((v,i)=>v+(f.mid[i]-v)*ease);
const q=f.pose;const atk=f.act=='atk',wind=atk&&f.t<f.atk.t[0]*f.wm,el=atk?(wind?1.3:.1):f.act=='block'?1:.5;
f.bend+=(el-f.bend)*Math.min(1,16*dt);
if(moving)f.walk+=dt*(f==P?11:8.5);f.time=(f.time||f.sc*7)+dt;
const w=f.walk,st=moving?Math.sin(w):0,c=moving?Math.cos(w):0,br=Math.sin(f.time*2.2),k=Math.min(1,14*dt);
f.arm.rotation.set(q[0]+st*.15+br*.035,q[1],0);f.sw.rotation.x=q[2]+f.bend;
f.elbows[0].rotation.x=-f.bend;f.elbows[1].rotation.x=f.act=='block'?-.3:-.45-Math.max(0,st)*.4;
f.lean+=((atk?(wind?-.12:.3):moving?.17:f.act=='hurt'?-.3:.03)-f.lean)*Math.min(1,10*dt);
// Head Look-At بحدود دوران ±1 راديان + ارتجاج إجرائي للجذع والرأس عند تلقي الضربة (نابض مخمَّد)
const tg=f==P?near():P,hk=f.hkT<1?Math.exp(-7*f.hkT)*Math.cos(20*f.hkT)*f.hkA:0;f.hkT+=dt;
let hy=0;if(tg&&tg.hp>0&&f.act!='dead'&&f.act!='roll')hy=Math.max(-1,Math.min(1,diff(to(f,tg),f.g.rotation.y)-f.torso.rotation.y));
f.head.rotation.y+=(hy-f.head.rotation.y)*Math.min(1,9*dt);f.head.rotation.x=-Math.abs(hk)*.45;f.head.rotation.z=hk*.35;
f.torso.rotation.set(f.lean+br*.012-Math.abs(hk)*.3,q[3]+st*.14+hk*.25,moving?c*.04:0);
f.shield.rotation.set((f.act=='block'?-1.2:-.2)-st*.4,f.act=='block'?-.5:0,0);
if(f.act=='block'&&tg&&tg.hp>0){const rel=Math.max(-.9,Math.min(.9,diff(to(f,tg),f.g.rotation.y)-f.torso.rotation.y));ik2(f.shield,f.elbows[1],.38,.31,-.36+Math.sin(rel)*.3,.11,.42)}
const lg=moving?[st*.7,-st*.7,Math.max(0,-c)*1.2+.08,Math.max(0,c)*1.2+.08]:atk?[-.55,.4,.6,.25]:[-.12,.14,.18,.12];
f.legs.forEach((l,i)=>{l.rotation.x+=(lg[i]-l.rotation.x)*k;f.knees[i].rotation.x+=(lg[i+2]-f.knees[i].rotation.x)*k});
if(f.act!='roll'&&f.act!='skill'&&f.act!='dead'){ // Foot planting: ارتفاع الجسم يُحسب من وضع الساقين حتى تلامس أخفض قدم الأرض
let h=0;f.legs.forEach((l,i)=>{h=Math.max(h,Math.cos(l.rotation.x)*.45+Math.cos(l.rotation.x+f.knees[i].rotation.x)*.56)});f.body.position.y+=(h-.03+br*.012-f.body.position.y)*k}
capeSim(f,dt);
f.flash-=dt;const warn=f!=P&&f.act=='atk'&&f.t<f.atk.t[0]*f.wm;
f.cloth.emissive.setHex(f.flash>0?0xffffff:f==P&&ultT>0?0x7a5a10:f==P&&f.rage>0?0xb0400c:warn&&Math.sin(f.t*30)>0?0xff5500:f.boss&&f.phase>2?0x4a0808:0);
if(f.tele){const T=f.tele,hitT=f.act=='atk'?f.atk.t[0]*f.wm+f.atk.t[1]*.4:0,on=f.act=='atk'&&f.t<hitT;T.visible=on;if(on){const k=f.t/hitT,now=hitT-f.t<.25&&!f.feint;T.position.set(p.x,.07,p.z);T.scale.setScalar((1.5*f.sc+1.2)*(2.2-1.2*k));T.material.color.setHex(now?0xffffff:f.atk.br?0xd04cff:0xff7a20);T.material.opacity=.25+.5*k;if(now&&!f.cue){f.cue=1;snd(f.atk.br?700:1100,.06,'square',.06)}}}
if(f.act!='dead')clamp(f)}
let last=performance.now();
function loop(now){requestAnimationFrame(loop);const dt=Math.min(.04,(now-last)/1000);last=now;tick(dt,now);renderBlur();root.dataset.sceneReady='1'}
// خطوة المحاكاة مفصولة عن الرسم (تُستعمل أيضاً في فحوص التطوير)
function tick(dt,now){
if(slowT>0){slowT-=dt;dt*=.35} // تصوير بطيء بعد الصد المثالي
flicker(now);
if(P&&state!='pause'){
if(stop>0)stop-=dt;else{
if(state=='play')fadeDecals(dt);imap.clear();E.forEach(e=>e.hp>0&&imap.stamp(e.g.position.x,e.g.position.z));momentum=stepMomentum(momentum,dt);
update(P,dt);const edt=dt*(ultT>0?.3:1);E.forEach(f=>update(f,edt));
if(ultT>0){ultT-=dt;P.st=100}caT=Math.max(0,caT-dt);
for(let i=fields.length-1;i>=0;i--){const q=fields[i];q.t-=dt;if((q.k-=dt)<0){q.k=.6;ring(q,5.5,0xff6a20)}for(const e of E)if(e.hp>0&&Math.hypot(e.g.position.x-q.x,e.g.position.z-q.z)<6)e.slow=.25;if(q.t<=0)fields.splice(i,1)}
for(const o of ghosts)if(o.t>0){o.t-=dt;o.m.material.opacity=o.t/.35*.5;if(o.t<=0)o.m.visible=false}
const all=[P,...E.filter(e=>e.hp>0)];all.forEach((a,i)=>all.slice(i+1).forEach(b=>{const d=b.g.position.clone().sub(a.g.position);d.y=0;const l=d.length(),m=(a.sc+b.sc)*.45;if(l<m&&l>0){d.multiplyScalar((m-l)/l/2);a.g.position.sub(d);b.g.position.add(d)}}));
E=E.filter(e=>{if(e.hp>0||e.t<2.5)return true;freeKnight(e);return false});
if(state=='play'&&!near()){if(wave==6){state='over';score+=1000;end('انتصرت!');say('النصر لك')}else if((nextT-=dt)<0){spawn();nextT=2}}
if(P.act=='skill'&&(P.key<2||P.key==4)||P.act=='atk'&&P.t>P.atk.t[0]){P.g.updateMatrixWorld(true);hist.unshift([P.base.getWorldPosition(new V()),P.tip.getWorldPosition(new V())])}else hist.pop();
hist.length=Math.min(hist.length,N);trailMat.uniforms.t.value=now/1000;trailMat.uniforms.col.value.setHex(P.act=='skill'?(P.key==0?0xff8a30:0x7fc8ff):P.rage>0||P.key=='h'||P.key=='f'?0xff7a2a:0xfff2d0);tp.fill(0);for(let i=0;i<hist.length-1;i++){const[a,b]=hist[i],[c,d]=hist[i+1];[a,b,c,b,d,c].forEach((v,j)=>v.toArray(tp,i*18+j*3))}trailGeo.attributes.position.needsUpdate=true}
for(let i=sparks.length-1;i>=0;i--){const q=sparks[i];q.t-=dt;q.v.y-=16*dt;q.p.addScaledVector(q.v,dt);if(q.p.y<.04){q.p.y=.04;q.v.y*=-.4;q.v.x*=.7;q.v.z*=.7}if(q.t<0)sparks.splice(i,1)}
sparks.forEach((q,i)=>{const k=Math.max(0,q.t/q.max);sDummy.position.copy(q.p);sDummy.lookAt(q.p.x+q.v.x,q.p.y+q.v.y,q.p.z+q.v.z);sDummy.scale.set(k,k,k*(1+q.v.length()*.6));sDummy.updateMatrix();sparkMesh.setMatrixAt(i,sDummy.matrix);sparkMesh.setColorAt(i,sCol.setHex(q.c))});
sparkMesh.count=sparks.length;sparkMesh.instanceMatrix.needsUpdate=true;sparkMesh.instanceColor.needsUpdate=true;
for(const r of rings)if(r.t<=1){r.t+=dt*2.5;r.o.scale.setScalar(.3+r.r*Math.min(1,r.t));r.o.material.opacity=1-r.t;if(r.t>1)r.o.visible=false}
skb.forEach((b,i)=>{const c=P.cds[i];b.innerHTML=(i+1)+'<br>'+(c>0?Math.ceil(c):SK[i].n);b.style.background=c>0?'#1a1230cc':'#8a2f55'});
const e=near();if(!mouseUsed&&e&&P.act!='roll'&&P.act!='skill')yaw+=diff(to(P,e),yaw)*Math.min(1,2.2*dt);
yaw+=((keys.KeyQ?1:0)-(keys.KeyE?1:0))*3*dt;
const head=P.g.position.clone().add(new V(-Math.cos(yaw)*.7,1.9,Math.sin(yaw)*.7)),want=head.clone().addScaledVector(fw(yaw),-6*Math.cos(pitch));want.y=Math.max(.5,head.y+6*Math.sin(pitch));
C.position.lerp(want,1-Math.exp(-18*dt));shake*=Math.exp(-9*dt);
const look=head.clone().addScaledVector(fw(yaw),1.5);look.y-=.2;
if(!matchMedia('(prefers-reduced-motion:reduce)').matches){look.x+=rnd(-shake,shake);look.y+=rnd(-shake,shake)}C.lookAt(look);
$('hp').style.width=Math.max(0,P.hp/P.max*100)+'%';$('rg').style.width=rageG+'%';$('ult').style.display=rageG>=100&&state=='play'?'block':'none';$('st').style.width=P.st+'%';
if((comboT-=dt)<0)combo=0;const boss=E.find(x=>x.boss);
$('info').innerHTML='الموجة '+wave+' من 6<br>النقاط '+score+(combo>1?'<br>سلسلة ×'+combo:'')+(boss?'<br>الزعيم '+Math.max(0,Math.ceil(boss.hp/boss.max*100))+'%':'')+'<br>زخم العدو '+Math.round(momentum*100)+'%';
if((msgT-=dt)<0)$('msg').textContent=''}}
C.position.set(0,6,-14);C.lookAt(0,1,0);requestAnimationFrame(loop);
$('go').onclick=()=>{try{ac=ac||new AudioContext();ac.resume()}catch(e){}$('menu').style.display='none';reset();state='play';lock()};
const cv=R.domElement,locked=()=>document.pointerLockElement==cv;
// ===== Motion Blur: مزج مع الإطار السابق حسب سرعة الحركة (مفتاح M للتشغيل والإيقاف) =====
let mbOn=!matchMedia('(prefers-reduced-motion: reduce)').matches,mbA=null,mbB=null,mbScene=null,mbK=0,mbLast=0,mbYaw=0,mbPitch=0;
const mbCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1),mbPos=new V(),mbSize=new THREE.Vector2();
const mbMat=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{cur:{value:null},prev:{value:null},k:{value:0}},
vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
fragmentShader:'uniform sampler2D cur,prev;uniform float k;varying vec2 u;void main(){gl_FragColor=vec4(mix(texture2D(cur,u).rgb,texture2D(prev,u).rgb,k),1.);}'});
const mbQuad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mbMat),mbCopy=new THREE.MeshBasicMaterial({depthTest:false,depthWrite:false,fog:false});
mbScene=new THREE.Scene();mbScene.add(mbQuad);
addEventListener('keydown',e=>{if(e.code=='KeyM'&&!e.repeat)mbOn=!mbOn});
// ===== سلسلة Post-Processing خفيفة (كل المرشحات بربع الدقة ما عدا الدمج النهائي) =====
// (1) Bloom انتقائي للمعان العالي (2) God Rays من قرص الشمس (3) Chromatic Aberration عند الضرر (4) Vignette + Film Grain (5) ACES (6) Motion Blur
// SSAO محذوف عمداً: يحتاج نسيج عمق لا يجتمع مع MSAA في r128 ويكلّف ~2ms على الموبايل — الأداء أولاً؛ البديل ظلال التلامس من خريطة الظل وإضاءة البيئة.
// Shadow Cascade للزعيم محذوف لنفس السبب (ممر ظل ثانٍ كامل)؛ البديل خريطة ظل واحدة عالية الدقة تغطي الساحة.
const FSV='varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const pass=(fs,un)=>new THREE.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:un,vertexShader:FSV,fragmentShader:'varying vec2 u;'+fs});
const pxExtract=pass(`uniform sampler2D src;uniform vec2 px;void main(){vec3 c=(texture2D(src,u+px*vec2(-1.,-1.)).rgb+texture2D(src,u+px*vec2(1.,-1.)).rgb+texture2D(src,u+px*vec2(-1.,1.)).rgb+texture2D(src,u+px*vec2(1.,1.)).rgb)*.25;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.7,1.05,l),1.);}`,{src:{value:null},px:{value:new THREE.Vector2()}});
const pxBlur=pass(`uniform sampler2D src;uniform vec2 d;void main(){vec3 c=texture2D(src,u).rgb*.227;c+=(texture2D(src,u+d*1.385).rgb+texture2D(src,u-d*1.385).rgb)*.316;c+=(texture2D(src,u+d*3.231).rgb+texture2D(src,u-d*3.231).rgb)*.07;gl_FragColor=vec4(c,1.);}`,{src:{value:null},d:{value:new THREE.Vector2()}});
const pxRays=pass(`uniform sampler2D src;uniform vec2 sun;uniform float amt;void main(){vec2 d=(u-sun)*.045,q=u;vec3 c=vec3(0.);float w=1.;for(int i=0;i<20;i++){c+=texture2D(src,q).rgb*w;w*=.94;q-=d;}gl_FragColor=vec4(c*amt*.035,1.);}`,{src:{value:null},sun:{value:new THREE.Vector2()},amt:{value:0}});
const pxFinal=pass(`uniform sampler2D cur,bloom,rays,prev;uniform float k,ca,time,grain,exposure,rayK;
vec3 aces(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec2 c=u-.5;vec3 s=texture2D(cur,u).rgb;if(ca>0.){s.r=texture2D(cur,u+c*ca).r;s.b=texture2D(cur,u-c*ca).b;}
s+=texture2D(bloom,u).rgb*.35+texture2D(rays,u).rgb*rayK;
s=pow(aces(pow(max(s,0.),vec3(2.2))*exposure),vec3(1./2.2));
s*=1.-dot(c,c)*.6;
s+=(fract(sin(dot(u*vec2(917.,613.)+time,vec2(12.9898,78.233)))*43758.5453)-.5)*grain;
gl_FragColor=vec4(mix(s,texture2D(prev,u).rgb,k),1.);}`,{cur:{value:null},bloom:{value:null},rays:{value:null},prev:{value:null},k:{value:0},ca:{value:0},time:{value:0},grain:{value:.03},exposure:{value:1.2},rayK:{value:0}});
let qA=null,qB=null,qC=null;const SUNPOS=new V(-30,9,60),sunV=new V(),calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
const run=(m,t)=>{mbQuad.material=m;R.setRenderTarget(t);R.render(mbScene,mbCam)};
function freeTargets(){[mbA,mbB,mbC,qA,qB,qC].forEach(t=>t&&t.dispose());mbA=mbB=mbC=qA=qB=qC=null}
function renderBlur(){const now=performance.now(),dt=Math.min(.1,(now-mbLast)/1000)||.016;mbLast=now;
const move=mbPos.distanceTo(C.position)/dt,turnV=(Math.abs(diff(yaw,mbYaw))+Math.abs(pitch-mbPitch))/dt;mbPos.copy(C.position);mbYaw=yaw;mbPitch=pitch;
R.getDrawingBufferSize(mbSize);const w=mbSize.x,h=mbSize.y,qw=Math.max(2,w>>2),qh=Math.max(2,h>>2);
if(!mbA||mbA.width!=w||mbA.height!=h){freeTargets();
const hdr=R.capabilities.isWebGL2&&!!R.extensions.get('EXT_color_buffer_float'),o={type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType};
mbC=R.capabilities.isWebGL2?new THREE.WebGLMultisampleRenderTarget(w,h,o):new THREE.WebGLRenderTarget(w,h,o);
mbA=new THREE.WebGLRenderTarget(w,h,{depthBuffer:false});mbB=mbA.clone();
qA=new THREE.WebGLRenderTarget(qw,qh,{depthBuffer:false,type:o.type});qB=qA.clone();qC=qA.clone();mbK=-1}
const blurOn=mbOn&&state=='play';
let want=Math.min(.6,Math.max(0,move-4)*.04+Math.max(0,turnV-1)*.18);if(P&&(P.act=='roll'||P.act=='skill'))want=Math.max(want,.45);
const first=mbK<0;mbK=first||!blurOn?0:mbK+(want-mbK)*Math.min(1,dt*12);
R.setRenderTarget(mbC);R.render(S,C);
pxExtract.uniforms.src.value=mbC.texture;pxExtract.uniforms.px.value.set(1/w,1/h);run(pxExtract,qA);
// God Rays: فقط حين يكون قرص الشمس أمام الكاميرا
sunV.copy(SUNPOS).project(C);const amt=sunV.z<1?Math.max(0,1-Math.hypot(sunV.x,sunV.y)*.55):0;
if(amt>0){pxRays.uniforms.src.value=qA.texture;pxRays.uniforms.sun.value.set(sunV.x*.5+.5,sunV.y*.5+.5);pxRays.uniforms.amt.value=amt;run(pxRays,qC)}
pxBlur.uniforms.src.value=qA.texture;pxBlur.uniforms.d.value.set(1/qw,0);run(pxBlur,qB);
pxBlur.uniforms.src.value=qB.texture;pxBlur.uniforms.d.value.set(0,1/qh);run(pxBlur,qA);
const U=pxFinal.uniforms;U.cur.value=mbC.texture;U.bloom.value=qA.texture;U.rays.value=qC.texture;U.rayK.value=amt>0?1:0;U.prev.value=mbB.texture;
U.ca.value=calm?0:caT*.045;U.time.value=calm?0:now%1000;U.k.value=first||mbK<.02?0:Math.pow(mbK,dt*60);
if(blurOn){run(pxFinal,mbA);mbCopy.map=mbA.texture;run(mbCopy,null);[mbA,mbB]=[mbB,mbA]}else{U.k.value=0;run(pxFinal,null)}}
let mbC=null;
// إخفاء مؤشر الماوس أثناء اللعب فقط (حتى لو المتصفح رفض قفل المؤشر)، ويظهر في القائمة والإيقاف
(function cur(){const c=state=='play'?'none':'default';if(cv.style.cursor!=c)cv.style.cursor=c;requestAnimationFrame(cur)})();
function lock(){if(matchMedia('(pointer:coarse)').matches)return;const fail=()=>{if(!everLocked)lockFailed=true};try{const r=cv.requestPointerLock();if(r)r.catch(fail)}catch(e){fail()}}
function turn(x,y){yaw-=x*.0028;pitch=Math.max(-.15,Math.min(.95,pitch+y*.002));mouseUsed=true}
function resume(){state='play';$('msg').textContent=''}
function pause(){state='pause';$('msg').textContent='متوقفة، انقر للمتابعة';for(const k in keys)keys[k]=false}
docOn('pointerlockchange',()=>{if(locked())everLocked=true;else if(state=='play')pause()});
docOn('pointerlockerror',()=>{if(!everLocked)lockFailed=true});
addEventListener('mousemove',e=>{if(state=='play'&&(locked()||lockFailed&&e.target==cv))turn(e.movementX,e.movementY)});
cv.addEventListener('mousedown',e=>{if(state=='pause'){resume();lock();return}if(state=='play'&&!locked()&&!lockFailed){lock();return}press(e.button==2?'heavy':'light')});
let drag=null;cv.addEventListener('pointerdown',e=>{if(e.pointerType=='touch')drag={id:e.pointerId,x:e.clientX,y:e.clientY}});
cv.addEventListener('pointermove',e=>{if(drag&&e.pointerId==drag.id){turn((e.clientX-drag.x)*2,(e.clientY-drag.y)*2);drag.x=e.clientX;drag.y=e.clientY}});
skb.forEach((b,i)=>{b.onpointerdown=e=>{e.preventDefault();keys['sk'+i]=true;skill(i)};b.onpointerup=b.onpointercancel=b.onpointerleave=()=>{keys['sk'+i]=false}});
$('ult').onpointerdown=e=>{e.preventDefault();ult()};
const map={KeyJ:'light',KeyK:'heavy',KeyL:'block',ShiftLeft:'block',Space:'roll'};
addEventListener('keydown',e=>{if(e.code=='Space'||e.code.startsWith('Arrow'))e.preventDefault();if(e.repeat)return;keys[e.code]=true;if(map[e.code])press(map[e.code]);const n=['Digit1','Digit2','Digit3','Digit4','Digit5'].indexOf(e.code);if(n>=0)skill(n);if(e.code=='KeyR')ult();
if(e.code=='KeyP'&&(state=='play'||state=='pause')){if(state=='play'){pause();if(locked())document.exitPointerLock()}else{resume();lock()}}});
addEventListener('keyup',e=>{keys[e.code]=false});addEventListener('blur',()=>{for(const k in keys)keys[k]=false});
addEventListener('contextmenu',e=>e.preventDefault());
document.querySelectorAll('#btns button').forEach(b=>{b.onpointerdown=e=>{e.preventDefault();const k=b.dataset.k;if(k=='block')keys.touchBlock=true;press(k)};b.onpointerup=b.onpointercancel=b.onpointerleave=()=>{if(b.dataset.k=='block')keys.touchBlock=false}});
const J=$('joy');let jid=null;
function jm(e){if(e.pointerId!=jid)return;const r=J.getBoundingClientRect(),x=(e.clientX-r.x-60)/45,y=(e.clientY-r.y-60)/45,l=Math.max(1,Math.hypot(x,y));joy.x=x/l;joy.y=y/l}
J.onpointerdown=e=>{jid=e.pointerId;J.setPointerCapture(jid);jm(e)};J.onpointermove=jm;J.onpointerup=J.onpointercancel=()=>{jid=null;joy.x=joy.y=0};
// أدوات فحص للتطوير فقط (انظر src/game/DEV-HOOKS.md)
if(import.meta.env.DEV)window.__game={sim(sec,auto){for(let i=0;i<sec*60;i++){if(auto)auto(i);tick(1/60,performance.now())}},get P(){return P},get E(){return E},get state(){return state},get momentum(){return momentum},get wave(){return wave},get rage(){return rageG},set rage(v){rageG=v},get score(){return score},press,skill,ult,keys,stats,info:()=>{R.info.autoReset=false;R.info.reset();renderBlur();const r={calls:R.info.render.calls,triangles:R.info.render.triangles,geometries:R.info.memory.geometries,textures:R.info.memory.textures,programs:R.info.programs.length};R.info.autoReset=true;return r}};
return function stopGame(){if(window.__game)delete window.__game;
disposed=true;cleanups.forEach(f=>f());
if(document.pointerLockElement==cv&&document.exitPointerLock)document.exitPointerLock();
$('go').onclick=null;$('ult').onpointerdown=null;J.onpointerdown=J.onpointermove=J.onpointerup=J.onpointercancel=null;
document.querySelectorAll('#btns button,#skills button').forEach(b=>{b.onpointerdown=b.onpointerup=b.onpointercancel=b.onpointerleave=null});
try{ac&&ac.close()}catch(e){}
decalRT.dispose();freeTargets();R.dispose();R.forceContextLoss();cv.remove();delete root.dataset.sceneReady};
}
