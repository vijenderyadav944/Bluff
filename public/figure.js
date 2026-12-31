// Skinned characters built by tools/build-assets.mjs. Poses are solved in the seated
// body's own space, so any humanoid export works without per-rig axis tables.
import * as T from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.module.js';
import manifest from './bar/manifest.js';

export const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
const { sin, cos, max, min, PI, sqrt } = Math;
const V = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
const clamp = v => max(0,min(1,v));
const smooth = v => { v=clamp(v); return v*v*(3-2*v); };
const FINGERS = ['Index','Middle','Ring','Pinky'];

// How each character holds the fan. x points away from the body's centre line, z toward the table.
// w: wrist from the middle of the fan, f: along the fingers, i: little finger to index finger.
const HOLD={
  cradle:{w:[.098,-.170,.054],f:[-.60,.80,-.02],i:[.80,.60,.10],curl:[.05,.17,.22],thumb:1},
  pick:{w:[.232,-.128,.064],f:[-.66,.75,-.10],i:[.75,.66,.10],curl:[.10,.30,.34],thumb:1},
  wrap:{w:[.195,-.175,.058],f:[-.66,.75,-.04],i:[.75,.66,.08],curl:[.08,.24,.30],thumb:1},
  table:{w:[.30,-.150,.16],f:[-.42,-.10,.90],i:[-.9,.12,-.4],curl:[.16,.34,.30],thumb:0},
  // Panther pinches the outside of the fan with his ring hand.
  pinch:{w:[.240,-.122,.052],f:[-.78,.625,-.08],i:[.625,.78,.12],curl:[.09,.17,.23],thumb:1},
  support:{w:[.166,-.176,.055],f:[-.56,.83,-.04],i:[.83,.56,.10],curl:[.07,.17,.22],thumb:1},
};
const STYLE={2:'wrap',5:'wrap',6:'wrap',3:'table',7:'pinch',9:'table',11:'table',12:'table'};
// Shorter arms hold the cards closer.
const NEAR={1:.075};
// Horizontal and vertical adjustments at the head joint keep ears, glasses
// and hair attached without changing the eye landmarks in bind space.
const HEAD = [
  [.86,.91], [.90,1.03], [.95,.96], [.92,.95], [.84,.92],
  [.90,.92], [.88,.94], [.89,.845], [.82,.88], [.88,.94],
  [.92,.96], [.86,.91], [.94,.97]
];
function holdOf(id,s) {
  if (STYLE[id]==='wrap') return HOLD.wrap;
  if (s>0) return id===7 ? HOLD.support : HOLD.cradle;
  return HOLD[STYLE[id] ?? 'pick'];
}

export const hasFigure = id => Boolean(manifest.cast[id]);

export function loadFigure(id) {
  if (!cache.has(id)) cache.set(id, loader.loadAsync(manifest.cast[id].url).catch(err => { cache.delete(id); throw err; }));
  return cache.get(id);
}

// Keep the sockets, lids and corneal reflection aligned with the painted
// eyes as the skeleton moves. Each rig supplies its own bind-space landmarks.
function skinShader(source, config, bind, meera) {
  const material = source.clone();
  const eyes = config.eyes ?? [[9,9],[9,9]], size = config.eyeSize ?? [1,1];
  const uniforms = {
    uBind: {value: bind}, uClose: {value: 0},
    uEyes: {value: new T.Vector4(...eyes[0], ...eyes[1])}, uEyeSize: {value: new T.Vector2(...size)},
    uLid: {value: new T.Color(config.lid ?? '#6b4a38')}, uFur: {value: new T.Color(config.fur ?? '#ffffff')},
    uTint: {value: config.fur ? 1 : 0},
    uMood: {value: new T.Vector4()},
  };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform mat4 uBind;
        uniform vec4 uEyes,uMood;
        uniform vec2 uEyeSize;
        uniform float uClose;
        varying vec3 vBind;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBind=(uBind*vec4(position,1.)).xyz;
        vec2 eyeOffset=(vBind.xy-(vBind.x<0.?uEyes.xy:uEyes.zw))/uEyeSize;
        float r2=dot(eyeOffset,eyeOffset);
        if (vBind.z>.035 && r2<6.) {
          float relief = .006*exp(-1.9*r2) - .003*exp(-.5*r2);
          float squeeze = -.003*eyeOffset.y*exp(-r2)*uClose;
          transformed += inverse(mat3(uBind))*vec3(0.,squeeze,relief);
        }`);
    // Work in the standing rig's coordinates before the head turns. The face
    // landmarks are relative to the eye line on Meera's own sculpt.
    if (meera) shader.vertexShader = shader.vertexShader
      .replace('#include <skinning_vertex>', `
        vec2 middle = (uEyes.xy + uEyes.zw) * .5;
        vec2 p = (vBind.xy - middle) / (uEyes.z - middle.x);
        if (vBind.z > .065 && abs(p.x)<2. && abs(p.y)<2.9) {
          float mouth = exp(-p.x*p.x - 7.*pow(abs(p.y+1.8),2.));
          float nose = exp(-3.*p.x*p.x - 6.*pow(abs(p.y+.92),2.));
          float brow = exp(-3.*pow(abs(abs(p.x)-.86),2.) - 11.*pow(abs(p.y-.72),2.));
          float eye = exp(-4.*pow(abs(abs(p.x)-1.),2.) - 5.*p.y*p.y);
          vec3 delta = vec3(-.014*p.x, .005-.024*abs(p.x), .014)*mouth*uMood.x;
          delta += vec3(-.006*p.x,.009,.003)*nose*uMood.y;
          delta.y -= .025*p.y*eye*uMood.y;
          delta.y += brow*(.011*uMood.z*sign(p.x)+.02*(abs(p.x)-1.)*uMood.w);
          transformed += inverse(mat3(uBind))*delta;
        }
        #include <skinning_vertex>`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBind; uniform float uClose,uTint; uniform vec4 uEyes; uniform vec2 uEyeSize; uniform vec3 uLid,uFur;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float bare=step(vBind.y,.965)*step(.3,abs(vBind.x))*smoothstep(.14,.3,diffuseColor.r-diffuseColor.b)*uTint;
        diffuseColor.rgb=mix(diffuseColor.rgb,uFur*(.35+.8*diffuseColor.g),bare);
        float cornea=0.;
        if (vBind.z>.035 && abs(vBind.y-uEyes.y)<uEyeSize.y*1.5) {
          vec2 d=(vBind.xy-(vBind.x<0.?uEyes.xy:uEyes.zw))/uEyeSize;
          float inside=1.-smoothstep(.76,1.25,dot(d,d));
          float edge=mix(1.18,-.76,uClose)+(.44*uClose-.15)*d.x*d.x;
          float lid=smoothstep(edge-.11,edge+.11,d.y)*inside;
          float lash=(1.-smoothstep(.025,.16,abs(d.y-edge)))*inside;
          diffuseColor.rgb=mix(diffuseColor.rgb,uLid*(.85+.24*d.y),lid);
          diffuseColor.rgb*=1.-.84*lash;
          cornea=(1.-smoothstep(.18,.65,dot(d,d)))*(1.-lid);
          vec2 glint=(d-vec2(-.135,.115))*vec2(uEyeSize.x/uEyeSize.y,1.);
          totalEmissiveRadiance+=vec3(.68,.55,.4)*cornea*exp(-48.*dot(glint,glint));
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.32,cornea);`)
      .replace('#include <opaque_fragment>', `
        float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        float headMask=smoothstep(uEyes.y-.24,uEyes.y-.12,vBind.y);
        outgoingLight+=vec3(.056,.038,.028)*headMask*grazing*grazing;
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => meera ? 'bluff-meera' : 'bluff-skin';
  material.userData.uniforms = uniforms;
  return material;
}

const basis = (f,i) => {
  const a=f.clone().normalize(), b=i.clone().addScaledVector(a,-i.dot(a)).normalize();
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(a,b,a.clone().cross(b)));
};

// Two-bone reach. Returns the middle joint and clamps targets that are too far away.
function reach(from,to,a,b,pole,mid) {
  const axis=to.clone().sub(from);
  let d=axis.length();
  axis.divideScalar(d || 1);
  if (d>(a+b)*.998) { d=(a+b)*.998; to.copy(from).addScaledVector(axis,d); }
  const along=(a*a-b*b+d*d)/(2*d);
  const side=pole.clone().addScaledVector(axis,-pole.dot(axis)).normalize();
  return mid.copy(from).addScaledVector(axis,along).addScaledVector(side,sqrt(max(0,a*a-along*along)));
}

class Pose {
  constructor(root) {
    root.updateMatrixWorld(true);
    this.bones=new Map(); this.rest=new Map(); this.P=new Map(); this.D=new Map(); this.order=[];
    root.traverse(o => {
      if (!o.isBone) return;
      const q=new T.Quaternion(), p=V();
      o.matrixWorld.decompose(p,q,V());
      this.bones.set(o.name,o); this.rest.set(o.name,{p,q,parent:o.parent.isBone?o.parent.name:null});
      this.order.push(o.name);
    });
  }
  at(name) { return this.rest.get(name).p; }
  dir(a,b) { return this.at(b).clone().sub(this.at(a)).normalize(); }
  length(a,b) { return this.at(a).distanceTo(this.at(b)); }
  // Swing a bone from its rest direction to a new one, in body space.
  aim(name,child,to) { this.D.set(name,new T.Quaternion().setFromUnitVectors(this.dir(name,child),to.clone().normalize())); }
  // Resolve the given joints in order; anything without its own turn follows its parent.
  place(name) {
    const {p,parent}=this.rest.get(name);
    if (parent) {
      if (!this.D.has(name)) this.D.set(name,this.D.get(parent));
      this.P.set(name,p.clone().sub(this.at(parent)).applyQuaternion(this.D.get(parent)).add(this.P.get(parent)));
    }
    return this.P.get(name);
  }
  apply(local=new T.Quaternion()) {
    for (const name of this.order) {
      const {q,parent}=this.rest.get(name), bone=this.bones.get(name);
      this.place(name);
      bone.quaternion.copy(this.D.get(name)).multiply(q);
      if (parent) bone.quaternion.premultiply(local.copy(this.D.get(parent)).multiply(this.rest.get(parent).q).invert());
      else bone.position.copy(this.P.get(name));
    }
  }
}

export function createFigure(id, first=false) {
  const config=manifest.cast[id];
  const body=new T.Group(), cardAnchor=new T.Group(), neckAnchor=new T.Group();
  body.add(cardAnchor,neckAnchor);
  const scale=(config.scale ?? 1.18)*(first?1.14:1);
  const breadth=id===7 && !first ? 1.14 : 1;
  let pose, uniforms, tail, closed=0;

  const ready=loadFigure(id).then(file => {
    const root=new T.Group();
    const copy=file.scene.clone(true);
    root.add(copy);
    pose=new Pose(root);
    const skins=[];
    copy.traverse(o => { if (o.isSkinnedMesh) skins.push(o); });
    const originals=[];
    file.scene.traverse(o => { if (o.isSkinnedMesh) originals.push(o); });
    for (const [i,mesh] of skins.entries()) {
      const original=originals[i], {skeleton}=original;
      mesh.bind(new T.Skeleton(skeleton.bones.map(b=>pose.bones.get(b.name)),skeleton.boneInverses),original.bindMatrix);
      const bind=new T.Matrix4().multiplyMatrices(mesh.skeleton.bones[0].matrixWorld,mesh.skeleton.boneInverses[0]);
      if (mesh.material.map) {
        mesh.material=skinShader(mesh.material,config,bind,id===12);
        uniforms=mesh.material.userData.uniforms;
      } else mesh.material=mesh.material.clone();
      mesh.frustumCulled=false;
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.userData.shared=true;
    }
    tail=copy.getObjectByName('Tail');
    if (tail) {
      const hinge=new T.Group();
      tail.removeFromParent();
      tail.traverse(m=>{ if(m.isMesh){ m.castShadow=true; m.userData.shared=true; } });
      const box=new T.Box3().setFromObject(tail), top=V((box.min.x+box.max.x)/2,box.max.y,(box.min.z+box.max.z)/2);
      tail.position.sub(top);
      hinge.add(tail);
      hinge.position.set(0,.6,-.2);
      hinge.visible=!first;
      body.add(hinge);
      tail=hinge;
    }
    root.scale.setScalar(scale);
    root.scale.x*=breadth;
    body.add(root);
    const [width,height]=HEAD[id] ?? [1,1];
    const head=pose.bones.get('Head');
    if (first) head.scale.setScalar(.001);
    else head.scale.set(width/breadth,height,(width+height)*.5);
    // Include the ring in the hand transform so that it follows the finger.
    if (id===7 && !first) {
      for (const side of ['Right','Left']) pose.bones.get(side+'Hand').scale.setScalar(.84);
    }
    update(0);
  });

  function arm(side,s,t,state) {
    const {gesture,progress=0,throwProgress,anger=0,closeGrip=0}=state;
    const active=s<0;
    const motion=active && gesture ? smooth(progress*5)*smooth((1-progress)*5) : 0;
    const p=active && throwProgress!=null ? throwProgress : 0;
    const windup=smooth(p*3.4)-smooth((p-.28)*5);
    const toss=smooth((p-.28)*4.6)*smooth((1-p)*2.4);
    const N=n=>side+n;
    const hold=state.finished ? HOLD.table : holdOf(id,s), facing=v=>V(v[0]*s,v[1],v[2]);
    const wrist=cardAnchor.position.clone();
    if (first && !state.finished) wrist.add(V(s*(.29-.05*closeGrip),-.08,0));
    else if (hold===HOLD.table) {
      // The supporting hand rests on the wood and doesn't drift with the fan.
      wrist.set(s*.26,.824,.51);
    } else wrist.add(facing(hold.w).applyEuler(cardAnchor.rotation));
    if (motion) wrist.lerp(V(s*(first?.217:.33),first?1.2:1.25,first?.64:.36),motion);
    wrist.z+=-.13*windup+(first?.12:.25)*toss;
    wrist.x+=s*(.07*windup-.08*toss);
    wrist.y+=(.10+.03*anger)*windup+(.06-.055*anger)*toss;
    wrist.divideScalar(scale);
    wrist.x/=breadth;

    pose.D.set(N('Shoulder'),pose.D.get('Spine2'));
    pose.place(N('Shoulder'));
    const from=pose.place(N('Arm')), elbow=V();
    const pole=V(s*(1.1+.09*anger),-1,-.55);
    reach(from,wrist,pose.length(N('Arm'),N('ForeArm')),pose.length(N('ForeArm'),N('Hand')),pole,elbow);
    pose.aim(N('Arm'),N('ForeArm'),elbow.clone().sub(from));
    pose.place(N('ForeArm'));
    pose.aim(N('ForeArm'),N('Hand'),wrist.clone().sub(elbow));
    pose.place(N('Hand'));

    // f runs along the fingers, i from the little finger to the index finger.
    const rest=basis(pose.dir(N('Hand'),N('HandMiddle1')),pose.dir(N('HandPinky1'),N('HandIndex1'))).invert();
    let f=first ? V(-s*.78,.43,.51) : V(), i=V(s*.48,.87,0);
    if (!first || state.finished) { f=facing(hold.f); i=facing(hold.i); if (hold.thumb) { f.applyEuler(cardAnchor.rotation); i.applyEuler(cardAnchor.rotation); } }
    let turn=basis(f,i);
    if (toss || windup) {
      turn.slerp(basis(V(-s*.2,.95,-.3),V(s*.95,.2,0)),windup*.7);
      turn.slerp(basis(V(-s*.1,-.18-.1*anger,1),V(-s,0,0)),toss);
    }
    if (motion) {
      const yaw=neckAnchor.rotation.y;
      const aims={
        point:[V(sin(yaw),.08,cos(yaw)),V(-s*cos(yaw),.2,s*sin(yaw))], up:[V(-s,.05,.25),V(0,1,0)], down:[V(-s,-.05,.25),V(0,-1,0)],
        peace:[V(0,1,.05),V(-s,0,0)], finger:[V(0,1,.05),V(s,0,0)],
      };
      [f,i]=aims[gesture] ?? aims.peace;
      turn.slerp(basis(f,i),motion);
    }
    const D=turn.clone().multiply(rest);
    pose.D.set(N('Hand'),D);
    const along=V(1,0,0).applyQuaternion(turn), across=V(0,1,0).applyQuaternion(turn);
    const palm=along.clone().cross(across).multiplyScalar(s);
    const axis=along.clone().cross(palm).normalize();
    FINGERS.forEach((finger,k) => {
      const open=(gesture==='point' && k===0)||(gesture==='peace' && k<2)||(gesture==='finger' && k===1);
      const idle=.018*sin(t*1.1+k*1.7+id);
      const fan=motion*(gesture==='peace' && k<2 ? (k?.2:-.2)*s : 0)+(1-motion)*(k-1.5)*(first?.05:.075)*s;
      let q=D;
      for (let j=1;j<=3;j++) {
        const name=N('Hand'+finger+j);
        const grip=first ? (.21+.06*k)*(j===1?.85:1.05) : hold.curl[j-1]*(1+.09*k);
        const curl=((grip+idle+.05*anger)*(1-toss)+.12*toss)*(1-motion)+motion*(open?.03:j===1?1.35:1.55);
        q=new T.Quaternion().setFromAxisAngle(axis,curl).multiply(q);
        if (j===1 && fan) q.premultiply(new T.Quaternion().setFromAxisAngle(palm,-fan));
        pose.D.set(name,q);
      }
    });
    const approve=gesture==='up'||gesture==='down';
    const spread=(1-motion)*(first?-.55:-.1)+motion*(approve?.75:-.35), fold=(1-motion)*(first?.1:.25)+motion*(approve?0:.7);
    let q=new T.Quaternion().setFromAxisAngle(along.clone().cross(across),spread).multiply(D);
    for (let j=1;j<=3;j++) {
      q=new T.Quaternion().setFromAxisAngle(axis,fold*.6).multiply(q);
      pose.D.set(N('HandThumb'+j),q);
    }
    // Holding: the thumb closes on the card faces, opposite the fingers.
    const close=(1-motion)*(1-toss)*(1-windup*.4);
    if (hold.thumb && close>0) {
      [[.36,.46,.80],[.46,-.66,.40],[.30,-.92,.02]].forEach(([a,b,c],j)=>{
        const name=N('HandThumb'+(j+1)), rest=pose.dir(N('HandThumb'+min(j+1,2)),N('HandThumb'+min(j+2,3)));
        const want=V().addScaledVector(along,a).addScaledVector(across,b).addScaledVector(palm,c).normalize();
        const held=new T.Quaternion().setFromUnitVectors(rest.applyQuaternion(D),want).multiply(D);
        pose.D.set(name,pose.D.get(name).clone().slerp(held,close));
      });
    }
  }

  function update(t,state={}) {
    const {anger=0,turn=false,lean=0}=state;
    const closeGrip=first?clamp(state.closeGrip??0):0;
    const phase=t*(1.32+.07*(id%5)+anger*.18)+id*2.36;
    const breath=.85*sin(phase)+.15*sin(2*phase-.75);
    // A one-handed fan sits to the holding side, leaving the free hand on the rail.
    const oneHand = !first && STYLE[id] === 'table';
    const lift=first ? 0 : .023+.013*cos(id*2.7)+(turn?.014:0);
    cardAnchor.position.set((oneHand ? .096 : 0)+.003*sin(t*.8+id),1+lift+breath*.004-.04*closeGrip,first ? .67-.15*closeGrip : .36-(NEAR[id] ?? 0));
    cardAnchor.rotation.set(first ? .52 : .24+.035*sin(id),.022*sin(t*.7+id)-(oneHand ? .21 : 0),.012*breath+(oneHand?.075:0));
    neckAnchor.position.set(0,1.42,0);
    if (!pose) return;
    pose.D.clear(); pose.P.clear();
    // Lower the chair height to the hip joint, then share the lean along the spine.
    pose.P.set('Hips',V(.004*sin(t*.31+id),(first?.56:.592)/scale,(first?-.02:-.07)/scale));
    pose.D.set('Hips',new T.Quaternion().setFromEuler(new T.Euler(-.05,0,.006*sin(t*.43+id))));
    const bend=lean+.11+.03*anger+breath*.012;
    const shift=first ? 0 : .027*sin(t*.34+id*4.2)+.014*cos(id*6.7);
    ['Spine','Spine1','Spine2'].forEach((name,i)=>{
      pose.D.set(name,new T.Quaternion().setFromEuler(new T.Euler(-.05+bend*(i+1)/3,neckAnchor.rotation.y*.16*(i+1)/3,shift*(i+1)/3)));
      pose.place(name);
    });
    const {x:nod,y:look,z:tilt}=neckAnchor.rotation;
    const settle=turn?.03:0;
    pose.D.set('Neck',new T.Quaternion().setFromEuler(new T.Euler(bend*.5+nod*.4,look*.42,tilt*.4,'YXZ')));
    pose.D.set('Head',new T.Quaternion().setFromEuler(new T.Euler(nod+settle+.05+.045*anger,look,tilt+.03*sin(t*.37+id),'YXZ')));
    for (const [side,s] of [['Right',-1],['Left',1]]) {
      const N=n=>side+n;
      const hip=pose.place(N('UpLeg')), knee=V();
      const drift=.012*sin(t*.23+id*2+s);
      const ankle=V(s*.105+drift,pose.at(N('Foot')).y*scale+.012,(first?.02:.27)+(s*(id%2?1:-1))*.045).divideScalar(scale);
      reach(hip,ankle,pose.length(N('UpLeg'),N('Leg')),pose.length(N('Leg'),N('Foot')),V(s*.12,.75,1),knee);
      pose.aim(N('UpLeg'),N('Leg'),knee.clone().sub(hip));
      pose.place(N('Leg'));
      pose.aim(N('Leg'),N('Foot'),ankle.clone().sub(knee));
      pose.place(N('Foot'));
      pose.D.set(N('Foot'),new T.Quaternion().setFromEuler(new T.Euler(0,s*.12,0)));
      arm(side,s,t,{...state,closeGrip});
    }
    pose.apply();
    const cycle=(t+id*.731)%(4.1+.28*(id%5));
    const blink=t ? smooth((cycle-2)/.075)*smooth((2.24-cycle)/.15) : 0;
    const rest=id===12 ? 0 : anger*.09;
    closed+=(rest-closed)*.12;
    uniforms.uClose.value=max(closed,blink);
    if (id===12) {
      const mood=uniforms.uMood.value;
      mood.x+=((state.face==='pout'?1:0)-mood.x)*.16;
      mood.y+=((state.face==='scrunch'?1:0)-mood.y)*.18;
      mood.z+=((state.face==='glance'?1:0)-mood.z)*.14;
      mood.w+=((state.face==='angry'?1:anger/4)-mood.w)*.14;
    }
    if (tail) tail.rotation.set(.25,.12*sin(t*.6+id),.1+.09*sin(t*.9+id)+anger*.05*sin(t*5));
  }
  Object.assign(body.userData,{cardAnchor,neckAnchor,update,ready});
  update(0);
  return body;
}

// The gesture menu shows the player's own hand, drawn once from the 3D model.
export async function gestureIcons(renderer, id, kinds, size=144) {
  const scene=new T.Scene(), body=createFigure(id), camera=new T.OrthographicCamera(-.17,.17,.17,-.17,.1,6);
  scene.add(body,new T.HemisphereLight(0xfff0e0,0x6a5040,2.4));
  const light=new T.DirectionalLight(0xffe2c4,2.6);
  light.position.set(-1,2,2.4);
  scene.add(light);
  await body.userData.ready;
  body.traverse(o=>{ if (o.isMesh) o.visible=o.name.startsWith('Hands')||o.name.startsWith('Claws'); });
  const target=new T.WebGLRenderTarget(size,size,{type:T.HalfFloatType,samples:4}), raw=new Uint16Array(size*size*4);
  const sheet=document.createElement('canvas'), pen=sheet.getContext('2d'), images=[];
  sheet.width=sheet.height=size;
  for (const kind of kinds) {
    // One pose per frame: some drivers mix up bone data when a skin is drawn twice in the same frame.
    await new Promise(requestAnimationFrame);
    body.userData.neckAnchor.rotation.y=kind==='point' ? 1.25 : 0;
    body.userData.update(1,{gesture:kind,progress:.5});
    const hand=body.getObjectByName('RightHandMiddle1').getWorldPosition(V()), wrist=body.getObjectByName('RightHand').getWorldPosition(V());
    hand.lerp(wrist,kind==='peace'||kind==='finger' ? -.35 : .15);
    camera.position.set(hand.x,hand.y+(kind==='down'?-.02:.01),hand.z+2);
    const clear=renderer.getClearColor(new T.Color()), alpha=renderer.getClearAlpha(), old=renderer.getRenderTarget();
    renderer.setRenderTarget(target); renderer.setClearColor(0,0); renderer.clear(); renderer.render(scene,camera);
    renderer.readRenderTargetPixels(target,0,0,size,size,raw);
    renderer.setRenderTarget(old); renderer.setClearColor(clear,alpha);
    const image=pen.createImageData(size,size);
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
      const i=(y*size+x)*4, o=((size-1-y)*size+x)*4, a=T.DataUtils.fromHalfFloat(raw[i+3]);
      if (a<=0) continue;
      for (let c=0;c<3;c++) { const v=T.DataUtils.fromHalfFloat(raw[i+c])/a; image.data[o+c]=255*(v/(1+v*.35))**(1/2.2); }
      image.data[o+3]=255*min(1,a);
    }
    pen.putImageData(image,0,0);
    images.push(sheet.toDataURL());
  }
  target.dispose();
  body.traverse(o=>{ if (o.isSkinnedMesh) { o.skeleton.dispose(); o.material.dispose(); } });
  return images;
}
