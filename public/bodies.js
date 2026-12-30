// Local space in metres. +Z faces the table, +Y is up. The seat is 48 cm high.
import * as THREE from './vendor/three.module.min.js';

const { sin, cos, max, min, PI, sqrt } = Math;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const up = V(0, 1, 0);
const fur = [0x897a75, 0xd85d22, 0x97532c, 0x242441, 0xe5d8c5, 0xcc9463, 0xba7740,
  0x282538, 0xf1dcc9, 0xc87932, 0xeee5d8, 0xb76b3a, 0xbb6d49];
const fabrics = [0x562732, 0x66182e, 0x89847d, 0x262633, 0xa91730, 0x253449, 0x745134,
  0x17161c, 0x1b386a, 0xab2035, 0xb1b3bb, 0x6c2151, 0xb42029];
const sleeveless=id=>id===1 || id===2 || id===7;
const gloves=id=>id===1 || id===7;
const leather=0x231c22;
const gold = 0xe2a356, ivory = 0xf3e1bf, dark = 0x21191d;
const round = new THREE.SphereGeometry(1, 14, 10);
const bead = new THREE.SphereGeometry(1, 8, 6);
const cylinder = new THREE.CylinderGeometry(1, 1, 1, 18);

// Tileable wool, brushed fur and evening fabrics. Keep the maps shared by all seats.
function textile(pattern) {
  const n=256, texels=new Uint8Array(n*n*4);
  let seed=41;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  const grain=Float32Array.from({length:n*n},random);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const k=y*n+x;
    let value=192+31*grain[k]+13*sin((x+y)*PI/2)+6*cos((x-y)*PI/4);
    if(pattern==='fur') {
      let stroke=0;
      for(let i=0;i<12;i++) stroke+=grain[((y+i)%n)*n+((x+(i>>2))%n)]-.5;
      value=206+stroke*21;
    } else if(pattern==='stripe') {
      value=(x%32<2?254:148)+grain[k]*31;
    } else if(pattern==='satin') {
      value=184+45*grain[k]+18*cos((x-y)*PI/8);
    } else if(pattern==='washed') {
      value=182+48*grain[k]+15*sin(PI*x/2)+10*sin(PI*y/16)*cos(PI*x/32)
        +17*cos(PI*(x+y)/64);
    }
    texels.fill(max(0,min(255,value)),4*k,4*k+3);
    texels[4*k+3]=255;
  }
  const map=new THREE.DataTexture(texels,n,n);
  map.generateMipmaps=true;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return new THREE.MeshStandardMaterial({vertexColors:true,map,
    roughness:pattern==='satin'?.39:pattern==='fur'?.92:.73});
}
const material=textile('wool'), coat=textile('fur'), striped=textile('stripe'), silk=textile('satin');
const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .26, metalness: .53 });
const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .54 });
const washed=textile('washed');
const finishFor=dye=>dye===gold ? metal : dye===fur[12] ? plain : fur.includes(dye) ? coat :
  dye===fabrics[2]?washed:dye===leather?silk:
  [3,5].some(i=>dye===fabrics[i]) ? striped : fabrics.indexOf(dye)>=8||dye===fabrics[4] ? silk : material;

function joint(parent, x = 0, y = 0, z = 0) {
  const part = new THREE.Group();
  parent.add(part);
  part.position.set(x, y, z);
  return part;
}

// Form a fitted surface from a series of elliptical cross sections along the bone.
// A section contains height, lateral radius, depth radius and optional forward offset.
function profile(rows, facets = 20, deform) {
  const xyz = [], idx = [];
  for (const [y, w, d, z = 0, x=0] of rows) {
    for (let i = 0; i < facets; ++i) {
      const a = i * 2 * PI / facets;
      const p=[x+w*sin(a), y, z+d*cos(a)];
      if(deform) deform(p,a);
      xyz.push(...p);
    }
  }
  for (let j = 0; j < rows.length - 1; ++j) {
    for (let i = 0; i < facets; ++i) {
      const a = j * facets + i, b = j * facets + (i + 1) % facets;
      idx.push(a, b, a + facets, a + facets, b, b + facets);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Bake all fixed ornamentation into one draw per surface finish on each bone.
function tailor(bone, make) {
  const batches = new Map();
  const point = V(), color = new THREE.Color(), pose = new THREE.Object3D();
  const normal = new THREE.Matrix3();
  function add(shape, dye, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, tilt = 0) {
    const finish = finishFor(dye);
    if (!batches.has(finish)) batches.set(finish, { p: [], n: [], c: [], uv: [], i: [] });
    const { p, n, c, uv, i } = batches.get(finish);
    const offset = p.length / 3;
    pose.position.set(x, y, z);
    pose.scale.set(sx, sy, sz);
    pose.rotation.set(0, 0, 0);
    if (tilt.isQuaternion) pose.quaternion.copy(tilt);
    else pose.rotation.z = tilt;
    pose.updateMatrix();
    normal.getNormalMatrix(pose.matrix);
    color.setHex(dye).multiplyScalar(finish===striped?1.45:finish.map?1.18:1);
    const normalized=shape.boundingBox===null && shape.type==='BufferGeometry';
    if(normalized) shape.computeBoundingBox();
    const boneLength=shape.boundingBox?.max.y>=.95 ? .34 : 1;
    for (let k = 0; k < shape.attributes.position.count; ++k) {
      point.fromBufferAttribute(shape.attributes.position, k).applyMatrix4(pose.matrix);
      p.push(point.x, point.y, point.z);
      uv.push((point.x+.32*point.z)*5,(point.y*boneLength+.49*point.z)*5);
      const shade=shape.attributes.shade?.getX(k)??1;
      point.fromBufferAttribute(shape.attributes.normal, k).applyNormalMatrix(normal);
      n.push(point.x, point.y, point.z);
      c.push(color.r*shade, color.g*shade, color.b*shade);
    }
    for (const k of shape.index.array) i.push(k + offset);
  }
  const oval = (...args) => add(round, ...args);
  make(add, oval);
  for (const [mat, { p, n, c, uv, i }] of batches) {
    const g = new THREE.BufferGeometry();
    for (const [key, arr] of [['position', p], ['normal', n], ['color', c]]) {
      g.setAttribute(key, new THREE.Float32BufferAttribute(arr, 3));
    }
    g.setIndex(i);
    if(mat.map) g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    bone.add(mesh);
  }
}

// Sample both the tailored panels and their trims from the same body form.
function surface(cols, rows, sample) {
  const positions=[], indices=[], shading=[];
  for (let j=0;j<=rows;j++) for (let i=0;i<=cols;i++) {
    const [x,y,z,shade=1]=sample(i/cols,j/rows);
    positions.push(x,y,z);
    shading.push(shade);
    if(i<cols && j<rows) {
      const a=j*(cols+1)+i,b=a+cols+1;
      indices.push(a,a+1,b,b,a+1,b+1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('shade',new THREE.Float32BufferAttribute(shading,1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function makeOutfit(root, chest, id, skin, fabric, dress, broad) {
  const shirt = ivory;
  const waist = dress || id===1 ? .152 : id===2 ? .238 : .193;
  const half = (dress || id===1 ? .209 : .237)*broad;
  const neckline = [
    [-.09,.175,.138,0],[.06,.194,.151,0],[.16,waist,.124,0],
    [.26,half*.88,.142,.004],[.34,half*.94,.156,.009],
    [.413,half*.96,.17,dress?.018:.012],[.482,half,.157,.008],
    [.53,half,.139,0],[.565,half*.98,.125,-.002],
    [.588,half*.9,.11,-.002],[.61,.14,.09,0],
    ...(id===12?[[.632,.06,.06,0],[.747,.06,.06,0]] :
      [[.632,.084,.076,0],[.66,.077,.075,0],[.78,.099,.094,0]])
  ];
  function section(y) {
    let j=1;
    while(j<neckline.length-1 && neckline[j][0]<y) j++;
    const r=neckline[j-1], t=neckline[j], u=(y-r[0])/(t[0]-r[0]);
    return [r[1]+u*(t[1]-r[1]),r[2]+u*(t[2]-r[2]),r[3]+u*(t[3]-r[3])];
  }
  const form=(a,y,offset=0)=>{
    const [w,d,z]=section(y);
    const f=cos(a), x=w*sin(a);
    const stomach=Math.exp(-((y-.22)**2)/.009);
    const folds=stomach*(.004*sin(88*y+3*sin(2*a))+.002*cos(131*y+2*a));
    const contour=(dress||id===1)?.028*Math.exp(-((y-.405)**2)/.005)*max(f,0)*
      (.36+.64*sin(a*3)**2):0;
    const shade=.94+.12*f-.28*smooth((y-.575)/.09)+folds*24;
    return [x+(folds+offset)*sin(a),y,z+f*(d+folds+offset)+contour,shade];
  };
  const front=(x,y,offset=0)=>{
    const [w]=section(y);
    const p=form(Math.asin(max(-.998,min(.998,x/w))),y);
    return [x,y,p[2]+offset,p[3]];
  };
  tailor(chest, (add, oval) => {
    const shell=(dye,low,high,rows,offset=0)=>add(surface(52,rows,(u,v)=>{
      const a=(u-.5)*PI*2;
      return form(a,low(a)*(1-v)+high(a)*v,offset);
    }),dye);
    // Cut a strip to follow the front of the jacket. Rows give [height,left,right].
    function panel(dye,cut,depth,side=1,ridge=.003) {
      for(let i=1;i<cut.length;i++) {
        const a=cut[i-1],b=cut[i];
        add(surface(10,max(2,Math.ceil((b[0]-a[0])*90)),(u,v)=>{
          if(side<0)u=1-u;
          const x=side*((a[1]*(1-u)+a[2]*u)*(1-v)+(b[1]*(1-u)+b[2]*u)*v);
          return front(x,a[0]*(1-v)+b[0]*v,depth+ridge*sin(PI*u));
        }),dye);
      }
    }
    function edge(dye,r,pts,offset) {
      const curve=new THREE.CatmullRomCurve3(pts.map(([x,y])=>V(...front(x,y,offset).slice(0,3))));
      add(new THREE.TubeGeometry(curve,pts.length*4,r,6,false),dye);
    }
    if (sleeveless(id)) {
      // Crop the jersey at both armholes and bind the raw edges with ribbing.
      const trim=id===2?0x565250:0x100f16;
      const opening=a=>{
        const side=Math.abs(sin(a));
        const scoop=id===2?.12:id===7?.164:.133;
        return .594-scoop*max(0,cos(a))**3-.227*side**11;
      };
      shell(fabric,()=>-.085,opening,42);
      shell(skin,opening,()=>.78,26);
      shell(trim,a=>opening(a)-.012,opening,2,.003);
      const inner=id===2?.113:.105;
      const outer=id===2?.195:id===7?.164:.143;
      for(const s of [-1,1]){
        panel(fabric,[[.416,inner,outer],[.51,inner,outer],[.56,inner,outer],
          [.59,inner,outer*.96],[.607,inner-.009,.144],[.621,.085,.109]],.005,s);
        edge(trim,.006,[[s*inner,.49],[s*inner,.549],[s*(inner-.009),.605],[s*.085,.62]],.008);
        edge(trim,.005,[[s*outer,.434],[s*outer,.552],[s*outer*.96,.59],[s*.141,.605]],.008);
      }
      if(id===1) {
        shell(leather,()=>.646,()=>.672,4,.006);
        oval(gold,0,.658,.086,.009,.01,.005);
        edge(leather,.003,[[-.106,.604],[-.075,.553],[0,.495],[.075,.553],[.106,.604]],.012);
        oval(gold,0,.488,front(0,.488,.016)[2],.009,.013,.004);
      }
      if(id===7) {
        const links=[];
        for(let i=-20;i<=20;i++){
          const u=i/20,x=u*.128,y=.389+.213*Math.abs(u)**1.65;
          links.push([x,y]);
          add(bead,gold,x,y,front(x,y,.019)[2],.006,.009,.005,-u*.72);
        }
        edge(gold,.004,links,.018);
      }
    } else if (dress) {
      // Each neckline actually cuts the bodice, including the single shoulder and plunge.
      const cut=a=>{
        const f=max(0,cos(a)), side=sin(a);
        if(id===8) return .492+.087*side+.005*f;
        if(id===9) return .446+.045*f-.033*f**16;
        if(id===11) return .48+.09*side**2-.084*f**12;
        if(id===12) return .442+.063*f-.084*f**16;
        return .464+.032*side**2-.027*f**6;
      };
      shell(fabric,()=>-.085,cut,46);
      shell(skin,cut,()=>id===12?.747:.78,30);
      shell(id===10?dark:gold,a=>cut(a)-.004,cut,1,.002);
      if(id===12 || id===4) for(const s of [-1,1]){
        panel(fabric,[[.46,.117,.14],[.512,.122,.149],[.582,.124,.151],[.606,.116,.131],[.613,.113,.119]],.004,s);
        edge(gold,.002,[[s*.117,.469],[s*.122,.512],[s*.124,.582],[s*.116,.606]],.005);
      }
      const belt=id===10?dark:fabric;
      shell(belt,()=>.14,()=>.18,4,.005);
      shell(gold,()=>.175,()=>.178,1,.006);
      const stone=id===8?0x2766b5:id===11?0x7555be:0x951425;
      const pearls=id===4 || id===10;
      const length=id===12?.097:id===9?.06:.075;
      const chain=[];
      for(let i=-15;i<=15;i++) {
        const u=i/15, x=.118*u, y=.61-length*(1-u*u);
        chain.push([x,y]);
        if(pearls || i%3===0) {
          const r=pearls?.0058:.0035;
          add(bead,pearls?ivory:gold,x,y,front(x,y,.007)[2],r,r,r);
        }
      }
      edge(gold,.0017,chain,.006);
      const y=.596-length;
      oval(gold,0,y,front(0,y,.011)[2],.014,.019,.007);
      oval(stone,0,y,front(0,y,.017)[2],.009,.014,.006);
      if(id===8||id===11) {
        for(let i=0;i<3;i++) edge(fabric,.004,
          [[-.131,.326-i*.011],[-.059,.32-i*.015],[.059,.362-i*.021],[.151,.45-i*.022]],.004);
      }
    } else {
      shell(fabric,()=>-.085,()=>.621,54);
      shell(shirt,()=>.621,()=>.642,6,.003);
      shell(skin,()=>.642,()=>.78,9);
      const lapel=id===0?0x411c28:id===6?0x553729:0x171522;
      panel(shirt,[[.239,-.003,.003],[.53,-.111,.111],[.60,-.103,.103],[.621,-.096,.096]],.006);
      for (const s of [-1,1]) {
        panel(lapel,[[.222,0,.002],[.404,.047,.136],[.504,.081,.188],[.522,.085,.131],
          [.551,.091,.174],[.60,.105,.141],[.617,.096,.109]],.013,s,.009);
        edge(id===6?gold:0x645563,.002,
          [[s*.004,.235],[s*.043,.404],[s*.08,.504],[s*.105,.599]],.017);
        panel(shirt,[[.503,.077,.08],[.556,.016,.102],[.604,.003,.092],[.638,.054,.091]],.025,s,.006);
      }
      if (id===0 || id===3 || id===6) {
        for(const s of [-1,1]) {
          panel(dark,[[.507,.064,.073],[.526,.015,.076],[.548,.003,.081],
            [.569,.019,.081],[.594,.067,.074]],.039,s,.015);
          edge(0x49303b,.003,[[s*.017,.549],[s*.05,.557],[s*.07,.559]],.054);
        }
        oval(dark,0,.547,front(0,.547,.055)[2],.02,.026,.022);
      } else {
        const tie = 0x751c34;
        panel(tie,[[.264,-.001,.001],[.344,-.029,.029],[.527,-.016,.016]],.013);
        panel(tie,[[.522,-.017,.017],[.56,-.033,.033],[.573,-.027,.027]],.031,1,.01);
      }
      for (let i=0;i<3;i++) {
        const y=.09+i*.067;
        add(bead,gold,0,y,front(0,y,.011)[2],.01,.01,.005);
      }
      panel(ivory,[[.388,.134,.191],[.419,.157,.182],[.426,.168,.171]],.011);
      panel(lapel,[[.381,.127,.199],[.396,.127,.199]],.015);
      if(id===0) edge(gold,.003,[[0,.222],[.066,.18],[.123,.19],[.154,.215]],.014);
    }
  });

  // The hips pivot independently. Shoes can counter-rotate at the ankle.
  return [-1,1].map(s => {
    const cloth = dress ? fabric : dark;
    const hip = joint(root, s*.113, .57, 0);
    const knee = joint(hip, s*.021, 0, .411);
    const ankle = joint(knee,0,-.491,0);
    const alongThigh = new THREE.Quaternion().setFromAxisAngle(V(1,0,0),PI/2);
    tailor(hip,add=>{
      add(profile([[-.097,.009,.008],[-.06,.082,.092],[.03,.111,.114],[.145,.114,.105],
        [.249,.098,.094],[.326,.088,.083],[.42,.082,.076],[.462,.065,.06],[.483,.009,.01]]),
        dress?skin:cloth,0,0,0,dress?.89:1,1,dress?.89:1,alongThigh);
    });
    if (dress && s===1) tailor(root,add=>{
      // Turn the hem back inside the skirt so its lining stays visible from low angles.
      add(profile([[-.087,.12,.075],[.022,.224,.12],[.12,.231,.116],[.24,.224,.108],
        [.297,.222,.093],[.315,.22,.093],[.328,.221,.091],[.328,.218,.087],
        [.306,.215,.086],[.24,.217,.099],[.099,.225,.099]],40,
        (p,a)=>{
          p[0]/=max(.001,Math.abs(sin(a)))**.41;
          p[2]+=.051*cos(a)*sin(a)**2+.003*sin(11*a);
          p[1]+=.009*cos(4*a);
        }),
        fabric,0,.578,0,1,1,1,alongThigh);
    });
    tailor(knee,add=>{
      add(profile([[-.49,.043,.048],[-.426,.044,.046],[-.36,.048,.048],
        [-.257,.065,.073,-.009],[-.19,.073,.085,-.015],[-.1,.071,.077,-.006],
        [-.045,.077,.081],[.013,.079,.079],[.053,.056,.048],[.065,.009,.009]]),dress?skin:cloth);
    });
    tailor(ankle, (add, oval) => {
      add(profile([[-.073,.07,.136,.065],[-.057,.073,.14,.065],
        [-.035,.07,.134,.065],[-.001,.064,.113,.046],[.035,.061,.07],[.073,.055,.056]]),dark);
      oval(fabric,0,-.009,.119,.036,.012,.019);
    });
    return {hip,knee,ankle,s};
  });
}

function makeHand(arm, id, s, skin) {
  const hand = joint(arm);
  const palm=gloves(id)?leather:skin;
  const nail = id === 12 ? 0x8a293b : [4,8,9,11].includes(id)?0x59162c:0x39272b;
  const size = id === 2 ? 1.2 : id === 12 ? .92 : 1;
  hand.scale.setScalar(size);
  tailor(hand, (add, oval) => {
    // Widen from the carpal bones through the knuckles and cup the palm in Z.
    add(profile([[-.035,.009,.009],[-.026,.034,.032],[-.004,.044,.037],
      [.024,.05,.034,0,-s*.003],[.057,.058,.031,-.002,-s*.003],
      [.089,.059,.026],[.11,.056,.019],[.12,.038,.01],[.123,.003,.002]],24,
      p=>{p[2]-=p[0]**2*2.9;p[1]-=max(0,p[1]-.05)*p[0]*s*1.65;}),palm);
    oval(palm,-s*.034,.048,-.019,.029,.046,.024,-s*.22);
    if(gloves(id)){
      for(let i=-1;i<=1;i++)oval(0x6f5c50,i*.022,.072,.024,.005,.01,.005,i*.12);
      oval(0x110e14,0,.034,.031,.04,.013,.005);
      for(const sign of [-1,1])add(bead,gold,sign*.027,.034,.035,.005,.005,.003);
    } else if(id===0 || id===4) {
      for(let i=-1;i<=1;i++) oval(dark,i*.02,.063,.027,.004,.019,.002,i*.12);
    }
  });
  const digits = [.086,.094,.088,.071].map((length,i)=>{
    const finger = joint(hand,s*(i-1.5)*.028,.106-Math.abs(i-1.2)*.006,-.002*(i-1.5)**2);
    const tip = joint(finger,0,length*.49,0);
    const r = [.0145,.015,.014,.0125][i];
    tailor(finger,add=>{
      add(profile([[-.18,.61,.65],[-.06,1,1.04],[.08,1,.97],[.30,.89,.91],
        [.43,.91,.91],[.49,.95,.95],[.56,.74,.76],[.61,.14,.17]],12),
        palm,0,0,0,r,length,r);
      if(i===2 && (id===0 || id===12 || id===5)) {
        add(cylinder,gold,0,.019,0,r+.0025,.009,r+.0025);
        add(bead,gold,0,.019,r+.001,.009,.009,.006);
      }
    });
    tailor(tip,(add,oval)=>{
      add(profile([[-.12,.03,.03],[-.057,.77,.73],[0,.91,.91],[.09,.86,.86],
        [.22,.78,.79],[.264,.82,.86],[.35,.74,.79,-.05],[.426,.7,.7,-.11],
        [.488,.47,.44,-.14],[.51,.099,.09,-.16]],12),skin,0,0,0,r,length,r);
      oval(nail,0,length*.383,r*.627,.56*r,length*.093,.16*r);
    });
    return {finger,tip};
  });
  const thumb = joint(hand,-s*.044,.047,-.023);
  tailor(thumb,(add,oval)=>{
    add(profile([[-.021,.006,.006],[-.011,.023,.02],[.007,.024,.021],[.03,.021,.019],
      [.047,.018,.017],[.058,.019,.016],[.071,.017,.014],[.082,.014,.012],[.088,.002,.003]],14),skin);
    oval(nail,0,.069,.014,.01,.01,.003);
  });
  return { hand, thumb, digits };
}

const clamp = n => min(1,max(0,n));
const smooth = n => { const u=clamp(n);return u*u*(3-2*u); };
const orient = (bone,start,end)=>{
  bone.position.copy(start);
  const axis=end.clone().sub(start);
  bone.scale.y=axis.length();
  bone.quaternion.setFromUnitVectors(up,axis.normalize());
};

function makeArm(root, id, s, skin, fabric, dress, first) {
  const upper=joint(root), fore=joint(root);
  const {hand,thumb,digits}=makeHand(root,id,s,skin);
  const rolled = id===0;
  const bare = dress || sleeveless(id);
  const jacket = bare ? skin : rolled ? ivory : fabric;
  const cuff = bare || rolled ? skin : jacket;
  const r = id === 2 ? .122 : dress || id===1 ? .071 : .092;
  // Along each arm, vary cross section and add compression folds toward the elbow.
  const sleeve=(rows,folded)=>profile(rows,24,(p,a)=>{
    const y=p[1];
    if(!folded)return;
    const pleat=sin(y*48+2*sin(a)+.4*sin(a*3))+.41*cos(y*87+1.2*cos(a));
    const ripple=1+.045*pleat*smooth((y-.22)*2);
    p[0]*=ripple;
    p[2]*=ripple;
  });
  tailor(upper,add=>{
    const rows=[[-.218,.04,.04],[-.2,.39,.36],[-.144,.75,.7],[-.061,.96,.91],
      [.054,1.05,.99],[.172,1.01,1],[.29,.95,.94]];
    for(let j=0;j<34;j++){
      const y=.31+j*.021, width=.93-.18*smooth((y-.38)*2)+(bare?0:.085*smooth(y-.3));
      rows.push([y,width,width+.036*sin(PI*y)]);
    }
    rows.push([1.07,.68,.68],[1.14,.5,.5],[1.185,.06,.06]);
    add(sleeve(rows,!bare),jacket,0,0,0,r,1,r);
    if(id===1) {
      add(cylinder,leather,0,.475,0,.069,.129,.069);
      add(cylinder,leather,0,.603,0,.065,.05,.065);
    }
    if(id===2 && s>0) {
      // A double chevron inked onto the deltoid follows the arm through every pose.
      for(let k=0;k<2;k++)add(surface(20,3,(u,v)=>{
        const a=-2.78+(u-.5)*.83;
        const y=.065+.13*(1-Math.abs(u*2-1))+k*.126+.063*v;
        const radius=y<.172?1.05-.04*(y-.054)/.118:
          y<.29?1.01-.06*(y-.172)/.118:.934;
        return [(radius+.016)*sin(a),y,(radius+.014)*cos(a)];
      }),0x331f23,0,0,0,r,1,r);
    }
    if (rolled) {
      add(profile([[.78,.89,.89],[.785,.96,.96],[.8,.99,.99],[.82,.945,.945],
        [.913,.944,.944],[.922,.95,.95],[.94,.9,.9]],24,p=>{p[1]+=.036*p[0];}),
        0xdec7ad,0,0,0,r,1,r);
    }
  });
  tailor(fore,(add,oval)=>{
    const clothed=!bare && !rolled;
    const wristRadius=dress?.04:id===2?.052:.045;
    const end=clothed?.058:wristRadius;
    const rows=[[-.173,.01,.01],[-.152,r*.41,r*.41],[-.09,r*.7,r*.70],
      [.015,r*.81,r*.81],[.133,r*.87,r*.85],[.211,r*.87,r*.89],[.319,r*.84,r*.88],
      [.522,r*.74,r*.75],[.71,end+.007,end+.009],[.836,end+.002,end+.004],[.996,end,end*.89],
      [1.052,end*.64,end*.61],[1.07,.005,.005]];
    add(sleeve(rows,clothed),cuff);
    if(gloves(id)){
      add(profile([[.768,.061,.061],[.796,.062,.061],[.973,.051,.05],[1,.05,.049]]),leather);
      add(cylinder,0x433139,0,.824,0,.062,.05,.062);
      if(id===1)add(cylinder,leather,0,.53,0,.056,.092,.056);
    }
    if(clothed) {
      add(cylinder,ivory,0,.943,0,.063,.104,.063);
      add(cylinder,gold,0,.885,0,.065,.014,.065);
      oval(gold,0,.946,.063,.01,.022,.006);
    }
    if (dress || (s>0 && rolled)) {
      const radius=wristRadius+.012;
      for (const y of [.81,.853,.887]) add(cylinder,gold,0,y,0,radius,.02,radius);
      if (!dress) {
        oval(gold,0,.855,radius,.035,.088,.009);
        oval(dark,0,.855,radius+.007,.027,.068,.006);
      }
    }
    if(id===10 || id===0) {
      for (let i=0;i<3;i++) oval(dark,0,.32+i*.089,r*(.866-i*.044),r*.28,.015,.004);
    }
  });
  const shoulder = V(), wrist=V(), elbow=V();
  return (t,pose,origin,base,anger,closeGrip) => {
    const {gesture,progress=0,throwProgress}=pose;
    const motion=s<0 && gesture ? smooth(progress*5)*smooth((1-progress)*5) : 0;
    const p=s<0 && throwProgress!=null ? throwProgress : 0;
    const windup=smooth(p*3.4)-smooth((p-.28)*5);
    const toss=smooth((p-.28)*4.6)*smooth((1-p)*2.4);
    shoulder.set(s*(id === 2 ? .248 : dress || id===1 ? .192 : .211),.519,0).applyQuaternion(origin.quaternion).add(origin.position);
    wrist.copy(base);
    wrist.x += s*(first ? .316-.055*closeGrip : .156);
    wrist.y -= first ? .035 : .146;
    wrist.z += first ? .025 : .044;
    if (motion) {
      const wave=gesture==='wave'?sin(progress*5*PI):0;
      wrist.lerp(V(s*(first ? .217 : .352)+wave*.04, first ? 1.213 : 1.266, first ? .677 : .354),motion);
    }
    wrist.z += -.132*windup + (first ? .123 : .271)*toss;
    wrist.x += s*(.074*windup-.084*toss);
    wrist.y += (.10+.023*anger)*windup + (.105-.022*anger)*toss;
    // Solve the flex of a paired arm segment. Aim the elbow out and down.
    const axis=wrist.clone().sub(shoulder);
    const len=axis.length();
    axis.normalize();
    const pole=V(s*.67,-1,-.48);
    pole.addScaledVector(axis,-axis.dot(pole)).normalize();
    const reach=first ? .408 : .343;
    elbow.lerpVectors(shoulder,wrist,.5).addScaledVector(pole,sqrt(max(.001,reach*reach-.25*len*len)));
    // Ease the elbow up over the rail as the player extends a hand.
    elbow.y += max(0,.869-elbow.y)*smooth((elbow.z-.12)/.08);
    elbow.x+=s*.002*sin(t*1.2+id);
    orient(upper,shoulder,elbow);
    orient(fore,elbow,wrist);
    hand.position.copy(wrist);
    const approval=gesture==='up'||gesture==='down';
    const roll=approval ? (gesture==='up'?-s:s)*PI*.47 : gesture==='wave' ? sin(progress*5*PI)*.39 : s*.11;
    hand.rotation.set(-.12 + windup*.57 + .88*toss, motion*(gesture==='wave'?PI:-.29*s),
      s*(first ? .66 : .71)*(1-motion) + roll*motion -s*toss*.54, 'ZXY');
    thumb.rotation.set(-.57,0,s*(.42+motion*(approval?1.19:.40)));
    for (let i=0;i<4;i++) {
      const {finger,tip}=digits[i];
      const open = gesture==='wave'||(gesture==='point' && i===0)||(gesture==='peace' && i<2)||(gesture==='finger' && i===1);
      const curl = (.18+i*.034+.025*anger)*(1-motion)*(1-toss)+motion*(open ? .035 : 1.47);
      finger.rotation.x = -curl;
      tip.rotation.x = -min(1.68,curl*1.3);
      const spread = gesture==='peace' && i<2 ? (i === 0 ? .22 : -.18) : open ? (1.5-i)*.125 : 0;
      finger.rotation.z = s*((1.5-i)*.032+motion*spread);
    }
  };
}

export function createBody(id, firstPerson=false) {
  const body = new THREE.Group();
  const chest = joint(body,0,.60,0);
  const cardAnchor=joint(body);
  const neckAnchor=joint(chest,0,.88,0);
  const dress=[4,8,9,10,11,12].includes(id);
  const skin=fur[id], fabric=fabrics[id];
  const legs=makeOutfit(body,chest,id,skin,fabric,dress,id===2?1.18:1);
  const arms=[-1,1].map(s=>makeArm(body,id,s,skin,fabric,dress,firstPerson));
  let idle = 0, previous = 0;
  function update(t, pose={}) {
    const {anger=0,turn=false,lean=0}=pose;
    const breath=sin(t*(1.6+.11*(id%4)+anger*.16)+id);
    chest.position.y=.60+breath*.004;
    chest.rotation.x=lean + breath*.008;
    chest.rotation.z=.004*sin(t*.7+id);
    const delta = clamp((t-previous)*1.4);
    previous=t;
    idle=turn ? max(0,idle-delta) : min(1,idle+delta);
    // Clear the far shin before tucking an ankle under the table. On a turn
    // change, finish uncrossing the ankles before bringing the shoes together.
    const phase=(t+id*3.1)%(31+id*.39);
    const cross=min(idle,smooth((phase-3)/2),smooth((13-phase)/2));
    const lift=smooth(cross*1.7), tuck=smooth((cross-.38)*1.62);
    for (const {hip,knee,ankle,s} of legs) {
      const forward = (id%2 ? s : -s);
      hip.rotation.y=-s*.048*tuck;
      hip.rotation.x=.034*lift;
      knee.rotation.set(-forward*.47*lift,0,-s*(.43*tuck+.005*sin(t+id)),'ZXY');
      ankle.rotation.set((.18+forward*.47)*lift+.20*tuck,0,s*.39*tuck);
    }
    const closeGrip=firstPerson?clamp(pose.closeGrip??0):0;
    cardAnchor.position.set(.002*sin(t*.8+id),1+breath*.002-.04*closeGrip,firstPerson ? .71-.18*closeGrip : .40);
    cardAnchor.rotation.set(firstPerson ? .52 : .17, .014*sin(t*.7+id),.008*breath);
    for(const arm of arms) arm(t,pose,chest,cardAnchor.position,anger,closeGrip);
  }
  Object.assign(body.userData,{cardAnchor,neckAnchor,update});
  update(0);
  return body;
}

