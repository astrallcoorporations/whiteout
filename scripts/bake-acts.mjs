import fs from 'fs';import * as THREE from 'three';
globalThis.window=globalThis;globalThis.self=globalThis;globalThis.document={createElementNS:()=>({})};
const {FBXLoader}=await import('three/examples/jsm/loaders/FBXLoader.js');
const dir='../art/mixamo/';const FPS=12;
const J=['hip','chest','head','shL','shR','elL','elR','haL','haR','hpL','hpR','knL','knR','anL','anR'];
const B={hips:'Hips',neck:'Neck',head:'Head',shL:'LeftArm',shR:'RightArm',elL:'LeftForeArm',elR:'RightForeArm',haL:'LeftHand',haR:'RightHand',upL:'LeftUpLeg',upR:'RightUpLeg',knL:'LeftLeg',knR:'RightLeg',anL:'LeftFoot',anR:'RightFoot'};
const L={UP:.255,FORE:.265,TH:.42,SHIN:.41,SPINE:.46};
const out={};
for(const [name,file,from,to] of [['victory','Victory.fbx'],['cheer','Cheering.fbx'],['clap','Clapping.fbx'],['pump','FistPump.fbx'],['defeat','Defeated.fbx']]){
 if(!fs.existsSync(dir+file)){console.log('missing',file);continue}
 const buf=fs.readFileSync(dir+file);const g=new FBXLoader().parse(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),'');
 const clip=g.animations[0];const mixer=new THREE.AnimationMixer(g);mixer.clipAction(clip).play();
 const bone={};g.traverse(o=>{for(const k in B)if(o.name.replace(/^mixamorig:?/,'')===B[k]&&!bone[k])bone[k]=o});
 const miss=Object.keys(B).filter(k=>!bone[k]);if(miss.length){console.log(name,'missing',miss);continue}
 const n=Math.max(2,Math.round(Math.min(clip.duration,5)*FPS));const frames=[];let root=null;
 for(let i=0;i<n;i++){mixer.setTime(i/FPS);g.updateMatrixWorld(true);
  const w=k=>bone[k].getWorldPosition(new THREE.Vector3()).multiply(new THREE.Vector3(-1,1,-1)); // faces -Z
  const p={};for(const k in B)p[k]=w(k);root??=p.hips.clone();
  const leg=(p.upL.distanceTo(p.knL)+p.knL.distanceTo(p.anL));const k=(L.TH+L.SHIN)/leg;
  const dir=(a,b)=>p[b].clone().sub(p[a]).normalize();
  const j={};j.hip=new THREE.Vector3((p.hips.x-root.x)*k,p.hips.y*k,(p.hips.z-root.z)*k);
  j.chest=j.hip.clone().addScaledVector(dir('hips','neck'),L.SPINE);j.head=j.chest.clone().addScaledVector(dir('neck','head'),.2);
  const sh=dir('shL','shR'),hp=dir('upL','upR');
  for(const [s,k1] of [['L',-1],['R',1]]){j['sh'+s]=j.chest.clone().addScaledVector(sh,.2*k1);j['el'+s]=j['sh'+s].clone().addScaledVector(dir('sh'+s,'el'+s),L.UP);j['ha'+s]=j['el'+s].clone().addScaledVector(dir('el'+s,'ha'+s),L.FORE);
   j['hp'+s]=j.hip.clone().addScaledVector(hp,.108*k1).add(new THREE.Vector3(0,-.1,0));j['kn'+s]=j['hp'+s].clone().addScaledVector(dir('up'+s,'kn'+s),L.TH);j['an'+s]=j['kn'+s].clone().addScaledVector(dir('kn'+s,'an'+s),L.SHIN)}
  frames.push(j)}
 const floor=Math.min(...frames.slice(0,3).flatMap(f=>[f.anL.y,f.anR.y]))-.11;
 out[name]=frames.map(f=>J.flatMap(k=>[f[k].x,f[k].y-floor,f[k].z].map(v=>Math.round(v*1000))));
 console.log(name,clip.duration.toFixed(1)+'s',n,'frames; hip',out[name][0].slice(0,3),'head',out[name][0].slice(6,9),'L shoulder x',out[name][0][9],'left hand y',out[name].map(f=>f[22]).filter((_,i)=>i%10===0).join(' '));
}
fs.writeFileSync('src/acts.json',JSON.stringify(out));console.log(fs.statSync('src/acts.json').size);
