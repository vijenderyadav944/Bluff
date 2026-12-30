// Raw exports in assets/ -> small, hashed files in public/bar/.
// Run: npm --prefix tools install && npm --prefix tools run build
// Drop NN-name.glb + NN-name-rigged.fbx (or tex-*.png) into the incoming folders and re-run.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as T from 'three';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, meshopt, mergeDocuments, prune, simplify, simplifyPrimitive, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { addHands, donor, sculpt } from './sculpt.mjs';
import { buildHands } from './hand.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const incoming = path.join(root, 'assets/3d/incoming');
const textures = path.join(root, 'assets/textures/incoming');
// "--only raccoon --out folder --url prefix" builds one sculpted character for a quick look.
const flag = name => { const i = process.argv.indexOf('--' + name); return i < 0 ? null : process.argv[i + 1]; };
const only = flag('only');
if (only && !flag('out')) throw new Error('--only needs --out');
const out = flag('out') ?? path.join(root, 'public/bar'), url = flag('url') ?? 'bar/';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(out, { recursive: true });
const manifest = { cast: {}, textures: {} };

async function emit(name, ext, data) {
  const hash = crypto.createHash('sha256').update(data).digest('hex').slice(0, 8);
  const file = name + '.' + hash + '.' + ext;
  await fs.writeFile(path.join(out, file), data);
  console.log(file.padEnd(34), Math.round(data.length / 1024) + ' KB');
  return url + file;
}
const exists = file => fs.access(file).then(() => true, () => false);

async function shrinkTextures(doc, sizes) {
  for (const texture of doc.getRoot().listTextures()) {
    const slot = doc.getRoot().listMaterials().some(m => m.getBaseColorTexture() === texture) ? 'base'
      : doc.getRoot().listMaterials().some(m => m.getNormalTexture() === texture) ? 'normal' : 'orm';
    texture.setImage(await sharp(texture.getImage()).resize(sizes[slot], sizes[slot], { fit: 'inside' })
      .webp({ quality: slot === 'base' ? 84 : 80, smartSubsample: true }).toBuffer()).setMimeType('image/webp').setURI('');
  }
}
async function pack(doc) {
  await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  return Buffer.from(await io.writeBinary(doc));
}
const triangles = doc => doc.getRoot().listMeshes().flatMap(m => m.listPrimitives())
  .reduce((n, p) => n + (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3, 0);

/* ------------------------------ furniture ------------------------------ */
// Every prop was exported with the same texture set. Merging lets the browser fetch it once.
if (!only) {
const props = new Document();
const names = (await fs.readdir(incoming)).filter(f => /^(prop|bottle|glass|clutter)-.*\.glb$/.test(f)).sort();
for (const file of names) {
  const doc = await io.read(path.join(incoming, file));
  // Bottles stand on shelves five metres away.
  if (file.startsWith('bottle')) await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: .3, error: .02 }));
  const scene = doc.getRoot().listScenes()[0];
  const holder = doc.createNode(path.basename(file, '.glb'));
  for (const child of scene.listChildren()) holder.addChild(child);
  scene.addChild(holder);
  mergeDocuments(props, doc);
}
// The piano and its platform come from the first venue. Its performer is a playable character, so drop him.
{
  const doc = await io.read(path.join(root, 'assets/3d/venue/music-stage-and-patron.glb'));
  const scene = doc.getRoot().listScenes()[0];
  const keep = [];
  scene.traverse(node => {
    if (!node.getMesh()) return;
    const [x, y] = node.getWorldTranslation();
    // The low pieces left of the piano are the platform edge; the rest belong to the performer.
    if ((x > 1.93 && !(x < 2.12 && y > .2 && y < 2)) || (x > .95 && x < 1.1 && y < .2)) keep.push([node, node.getWorldMatrix()]);
  });
  const holder = doc.createNode('stage-piano');
  for (const [node, matrix] of keep) {
    // Mirrored helper transforms are baked so the pieces can be joined by material.
    holder.addChild(doc.createNode().setMesh(node.getMesh()).setMatrix(matrix));
  }
  for (const child of scene.listChildren()) child.dispose();
  scene.addChild(holder);
  await doc.transform(prune());
  mergeDocuments(props, doc);
}
{
  const r = props.getRoot();
  const [first, ...rest] = r.listScenes();
  for (const scene of rest) { for (const child of scene.listChildren()) first.addChild(child); scene.dispose(); }
  r.setDefaultScene(first);
  // Real refraction renders the whole room twice. Plain transparency looks close and costs almost nothing.
  for (const material of r.listMaterials()) {
    if (!material.getExtension('KHR_materials_transmission')) continue;
    material.setExtension('KHR_materials_transmission', null);
    const c = material.getBaseColorFactor();
    material.setAlphaMode('BLEND').setBaseColorFactor([c[0], c[1], c[2], .42]).setRoughnessFactor(.12).setMetallicFactor(0);
  }
  for (const extension of r.listExtensionsUsed()) if (extension.extensionName === 'KHR_materials_transmission') extension.dispose();
  await props.transform(unpartition(), dedup());
  await shrinkTextures(props, { base: 1024, normal: 512, orm: 512 });
  console.log('props: ' + r.listTextures().length + ' textures, ' + r.listMaterials().length + ' materials, ' + Math.round(triangles(props)) + ' triangles');
  manifest.props = await emit('props', 'glb', await pack(props));
}

}

/* ------------------------------ characters ----------------------------- */
// Tune per character once its model exists. Eye centres are in metres on the standing model.
const cast = JSON.parse(await fs.readFile(path.join(root, 'tools/cast.json'), 'utf8'));

// FBXLoader only touches the DOM to start image downloads. The images come from the GLB instead.
globalThis.window = { URL: { createObjectURL: () => '' } };
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };
const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');

async function finish(doc, scene, id, name, config = {}) {
  const tail = path.join(incoming, 'tail-' + name + '.glb');
  if (await exists(tail)) {
    const extra = await io.read(tail);
    for (const m of extra.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
      // The pattern was exported upside down: the tip colour sits at the root.
      const uv = p.getAttribute('TEXCOORD_0');
      if (config.flipTail) for (let i = 0, e = []; i < uv.getCount(); i++) { uv.getElement(i, e); uv.setElement(i, [e[0], 1 - e[1]]); }
    }
    extra.getRoot().listMeshes()[0].setName('Tail');
    extra.getRoot().listScenes()[0].listChildren()[0].setName('Tail');
    await shrinkTextures(extra, { base: 256, normal: 128, orm: 64 });
    await extra.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: .2, error: .01 }));
    mergeDocuments(doc, extra);
    const other = doc.getRoot().listScenes().find(s => s !== scene);
    for (const child of other.listChildren()) scene.addChild(child);
    other.dispose();
  }
  doc.getRoot().setDefaultScene(scene);
  await doc.transform(prune());
  const before = triangles(doc);
  await doc.transform(unpartition(), weld());
  // The body can lose most of its triangles. Hands are looked at closely, so they keep more, and claws keep all.
  const budget = { Body: [name === 'meera' ? 32000 : 24000, .0006], Hands: [8000, .002] };
  for (const mesh of doc.getRoot().listMeshes()) if (budget[mesh.getName()]) for (const primitive of mesh.listPrimitives()) {
    const [limit, error] = budget[mesh.getName()];
    let simplifier = MeshoptSimplifier;
    if (name === 'meera' && mesh.getName() === 'Body') {
      // Position alone doesn't preserve the edges of the swimsuit and its piping.
      const colors = primitive.getAttribute('COLOR_0').getArray();
      MeshoptSimplifier.useExperimentalFeatures = true;
      simplifier = {
        ...MeshoptSimplifier,
        simplify: (indices, positions, stride, target, tolerance, flags) =>
          MeshoptSimplifier.simplifyWithAttributes(indices, positions, stride, colors, 3,
            [.18, .18, .18], null, target, tolerance, flags),
      };
    }
    simplifyPrimitive(primitive, { simplifier, ratio: Math.min(1, limit * 3 / primitive.getIndices().getCount()), error, lockBorder: false });
  }
  await doc.transform(prune());
  // Textures over 256 px belong to the body. The tail was already reduced above.
  for (const texture of doc.getRoot().listTextures()) {
    const { width } = await sharp(texture.getImage()).metadata();
    if (width <= 256) continue;
    const base = doc.getRoot().listMaterials().some(m => m.getBaseColorTexture() === texture);
    const size = base ? 1536 : doc.getRoot().listMaterials().some(m => m.getNormalTexture() === texture) ? 768 : 512;
    texture.setImage(await sharp(texture.getImage()).resize(size, size, { fit: 'inside' }).webp({ quality: base ? 84 : 78, smartSubsample: true }).toBuffer()).setMimeType('image/webp').setURI('');
  }
  console.log(name + ': ' + Math.round(before) + ' -> ' + Math.round(triangles(doc)) + ' triangles');
  manifest.cast[+id] = { ...config, url: await emit('cast-' + name, 'glb', await pack(doc)) };
}

let rig;
for (const file of (await fs.readdir(incoming)).filter(f => /^\d\d-\w+-rigged\.fbx$/.test(f))) {
  const [, id, name] = file.match(/^(\d\d)-(\w+)-/);
  const raw = await fs.readFile(path.join(incoming, file));
  const fbx = new FBXLoader().parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), '');
  fbx.updateMatrixWorld(true);
  let mesh;
  fbx.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene(name);

  // Mixamo works in centimetres.
  const box = new T.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);
  const unit = box.max.y - box.min.y > 10 ? .01 : 1;
  const toMetres = new T.Matrix4().makeScale(unit, unit, unit);
  const nodes = new Map();
  const bones = mesh.skeleton.bones;
  // Rebuild the skeleton without scale, so joints can be posed directly in metres.
  const world = new Map(bones.map(b => {
    const p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3();
    b.matrixWorld.decompose(p, q, s);
    return [b, new T.Matrix4().compose(p.multiplyScalar(unit), q, new T.Vector3(1, 1, 1))];
  }));
  for (const bone of bones) nodes.set(bone, doc.createNode(bone.name.replace(/^mixamorig:?/, '')));
  const skin = doc.createSkin(name), inverses = [];
  for (const bone of bones) {
    const parent = world.get(bone.parent), node = nodes.get(bone);
    const local = parent ? parent.clone().invert().multiply(world.get(bone)) : world.get(bone);
    const p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3();
    local.decompose(p, q, s);
    node.setTranslation(p.toArray()).setRotation(q.toArray());
    (parent ? nodes.get(bone.parent) : scene).addChild(node);
    skin.addJoint(node);
    inverses.push(...world.get(bone).clone().invert().elements);
  }
  skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(new Float32Array(inverses)).setBuffer(buffer));

  const source = mesh.geometry.clone().applyMatrix4(toMetres.clone().multiply(mesh.matrixWorld));
  const get = (key, type, Array_, map) => {
    const a = source.attributes[key], data = new Array_(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) data[i * a.itemSize + k] = map ? map(a.getComponent(i, k), k) : a.getComponent(i, k);
    return doc.createAccessor().setType(type).setArray(data).setBuffer(buffer);
  };
  const skinned = await io.read(path.join(incoming, id + '-' + name + '.glb'));
  const own = await donor(bones, world, source, skinned.getRoot().listMaterials()[0].getBaseColorTexture().getImage());
  rig ??= own;
  mergeDocuments(doc, skinned);
  const material = doc.getRoot().listMaterials()[0].setMetallicFactor(0);
  for (const extra of doc.getRoot().listScenes().filter(s => s !== scene)) { extra.listChildren().forEach(c => c.dispose()); extra.dispose(); }
  const primitive = doc.createPrimitive().setMaterial(material)
    .setAttribute('POSITION', get('position', 'VEC3', Float32Array))
    .setAttribute('NORMAL', get('normal', 'VEC3', Float32Array))
    .setAttribute('TEXCOORD_0', get('uv', 'VEC2', Float32Array, (v, k) => k ? 1 - v : v))
    .setAttribute('JOINTS_0', get('skinIndex', 'VEC4', Uint16Array))
    .setAttribute('WEIGHTS_0', get('skinWeight', 'VEC4', Float32Array));
  scene.addChild(doc.createNode('Body').setMesh(doc.createMesh('Body').addPrimitive(primitive)).setSkin(skin));

  // Generated exports end in flat mittens. Swap them for modelled hands.
  const kept = [], tri = source.index ? Array.from(source.index.array) : Array.from({ length: source.attributes.position.count }, (_, i) => i);
  for (let i = 0; i < tri.length; i += 3) if (![0, 1, 2].every(k => own.isHand[tri[i + k]])) kept.push(tri[i], tri[i + 1], tri[i + 2]);
  primitive.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(kept)).setBuffer(buffer));
  addHands(doc, scene, skin, buildHands(own.bones, name));
  if (!only || only === name) await finish(doc, scene, id, name, cast[name]);
}

// Characters without an exported model are sculpted from their front/back drawing.
// A character file may also draw that picture itself, through its `drawing` function.
for (const file of (await fs.readdir(path.join(root, 'tools/cast'))).filter(f => /^\d\d-\w+\.mjs$/.test(f)).sort()) {
  const [, id, name] = file.match(/^(\d\d)-(\w+)/);
  if (manifest.cast[+id] || !rig || (only && only !== name)) continue;
  const { sheet, drawing, ...config } = (await import('./cast/' + file)).default;
  const views = path.join(textures, id + '-' + name + '-views.png');
  const made = await sculpt(drawing ? await drawing({ sharp, root }) : views, name, sheet, rig);
  await finish(made.doc, made.doc.getRoot().getDefaultScene(), id, name, { ...config, ...made.config });
}

if (!only) {
/* ------------------------------- surfaces ------------------------------ */
// Final tex-*.png art wins. Until it arrives, regrade the first venue's painted surfaces.
const venue = await io.read(path.join(root, 'assets/3d/venue/after-hours.glb'));
const big = venue.getRoot().listTextures().filter(t => t.getMimeType() === 'image/png').map(t => t.getImage());
const fallback = JSON.parse(await fs.readFile(path.join(root, 'tools/surfaces.json'), 'utf8'));
for (const [key, grade] of Object.entries(fallback)) {
  const own = path.join(textures, 'tex-' + key + '.png');
  let image;
  if (await exists(own)) image = sharp(own);
  else if (grade.source !== undefined) image = sharp(big[grade.source]).modulate({ saturation: grade.saturation, brightness: grade.brightness, hue: grade.hue ?? 0 });
  else continue;
  manifest.textures[key] = await emit('tex-' + key, 'webp', await image.resize(1024, 1024, { fit: 'fill' }).removeAlpha().webp({ quality: 80 }).toBuffer());
}
if (await exists(path.join(textures, 'card-back.png')))
  manifest.textures.cardBack = await emit('card-back', 'webp', await sharp(path.join(textures, 'card-back.png')).resize(512, 720).webp({ quality: 88 }).toBuffer());

}

// A module, so the browser can fetch the list and the renderer together.
await fs.writeFile(path.join(out, 'manifest.js'), '// Generated by tools/build-assets.mjs\nexport default ' + JSON.stringify(manifest, null, 2) + ';\n');
const total = (await Promise.all((await fs.readdir(out)).map(f => fs.stat(path.join(out, f))))).reduce((n, s) => n + s.size, 0);
console.log('public/bar total: ' + Math.round(total / 1024) + ' KB');
