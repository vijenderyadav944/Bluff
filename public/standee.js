// Characters without a 3D model yet sit at the table as their painted portrait.
// Add the model to assets/3d/incoming and rebuild: figure.js takes over automatically.
import * as T from './vendor/three.module.min.js';

const { sin, PI, max } = Math;
const textures=new Map();
const kinds=['point','up','down','peace','finger'];
const smooth=v=>{ v=max(0,Math.min(1,v)); return v*v*(3-2*v); };

function art(name) {
  if (!textures.has(name)) textures.set(name,new Promise((resolve,reject)=>new T.TextureLoader().load('art/'+name+'.webp',map=>{
    map.colorSpace=T.SRGBColorSpace; map.anisotropy=8; resolve(map);
  },undefined,err=>{ textures.delete(name); reject(err); })));
  return textures.get(name);
}
export const loadStandee=id=>Promise.all([art('player'+id),art('angry'+id)]);

const plane=new T.PlaneGeometry(1,1).translate(0,.5,0);
const hand=new T.PlaneGeometry(.34,.34);

export function createStandee(id, first=false, mine=false) {
  const body=new T.Group(), cardAnchor=new T.Group(), neckAnchor=new T.Group(), pivot=new T.Group();
  cardAnchor.position.set(0,1,first?.62:.34);
  body.add(cardAnchor,neckAnchor,pivot);
  const size=mine?.86:.96;
  pivot.position.set(0,mine?.55:.7,.13);
  let calm, angry, face, sign, ready=Promise.resolve();
  if (!first) {
    ready=loadStandee(id).then(([a,b])=>{
      calm=a; angry=b;
      const ratio=a.image.width/a.image.height;
      const paint=new T.MeshBasicMaterial({map:a,transparent:true,alphaTest:.02,depthWrite:false,toneMapped:false,color:0xe9d8c8});
      // Fall into shadow below the table edge instead of ending in a cut line.
      paint.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb*=smoothstep(-.04,.3,vMapUv.y); diffuseColor.a*=smoothstep(.02,.17,vMapUv.y);');
      };
      paint.customProgramCacheKey=()=>'bluff-portrait';
      face=new T.Mesh(plane,paint);
      face.renderOrder=1;
      face.scale.set(size*ratio,size,1);
      face.userData.shared=face.userData.own=true;
      pivot.add(face);
      sign=new T.Mesh(hand,new T.MeshBasicMaterial({transparent:true,alphaTest:.2,toneMapped:false,color:0xf2e4d4}));
      sign.position.set(-.5,.62,.08);
      sign.visible=false;
      sign.renderOrder=2;
      sign.userData.shared=sign.userData.own=true;
      pivot.add(sign);
    });
  }
  function update(t,state={}) {
    if (!face) return;
    const {anger=0,lean=0,gesture,progress=0,throwProgress,camera,turn}=state;
    const mad=state.face==='angry' || anger>=2;
    const map=mad?angry:calm;
    if (face.material.map!==map) face.material.map=map;
    const breath=sin(t*(1.5+anger*.25)+id);
    face.scale.y=size*(1+.005*breath);
    // Turn toward the camera, tipping back a little when seen from above.
    if (camera) {
      const local=body.worldToLocal(camera.position.clone());
      pivot.rotation.order='YXZ';
      pivot.rotation.y=Math.atan2(local.x-pivot.position.x,local.z-pivot.position.z);
      const rise=Math.atan2(local.y-1.2,Math.hypot(local.x,local.z));
      pivot.rotation.x=-max(0,rise-.12)*.6;
    }
    const p=throwProgress ?? 0;
    const lunge=throwProgress!=null ? sin(PI*smooth(p)) : 0;
    const shake=state.face==='angry' ? sin(t*38)*.007 : 0;
    pivot.position.z=.13+lean*.6+.09*lunge+(turn?.025:0);
    pivot.position.x=shake;
    pivot.rotation.z=.008*sin(t*.63+id)+lunge*-.05;
    face.scale.x=size*map.image.width/map.image.height*(1+lunge*.02);
    const show=gesture ? smooth(progress*6)*smooth((1-progress)*6) : 0;
    sign.visible=show>.01;
    if (sign.visible) {
      const index=kinds.indexOf(gesture);
      if (sign.userData.kind!==index) { sign.userData.kind=index; art('gesture'+index).then(m=>{ sign.material.map=m; sign.material.needsUpdate=true; }); }
      sign.scale.setScalar(.6+.4*show);
      sign.position.y=.62+.12*(show-1);
      sign.rotation.z=.12*sin(progress*4*PI);
    }
  }
  Object.assign(body.userData,{cardAnchor,neckAnchor,update,ready});
  return body;
}
