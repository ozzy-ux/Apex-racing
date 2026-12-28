import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CircuitData } from './trackMath';
import { buildFoliageLayout, type FoliageLayout, type FoliagePrebuiltLayouts } from './foliageMath';
import type { FoliageTextureSet } from './foliageTextures';

export interface Step5BuildResult {
  group: THREE.Group;
  layout: FoliageLayout;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  dispose: () => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function normalizeForMerge(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = g.index ? g.toNonIndexed() : g.clone();
  if (!nonIndexed.attributes.normal) {
    nonIndexed.computeVertexNormals();
  }
  if (!nonIndexed.attributes.uv) {
    const count = nonIndexed.attributes.position.count;
    nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(nonIndexed.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      nonIndexed.deleteAttribute(key);
    }
  }
  g.dispose();
  return nonIndexed;
}

/**
 * Applies soft hemisphere-upward foliage normals so crossed alpha-cutout planes
 * catch warm sun & cool sky uniformly with zero harsh black X-seam shading!
 */
function applySoftCanopyNormals(
  geo: THREE.BufferGeometry,
  centerY: number,
  upBias = 1.4,
  radialScale = 0.28
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const normals = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(
      pos.getX(i) * radialScale,
      (pos.getY(i) - centerY) * 0.22 + upBias,
      pos.getZ(i) * radialScale
    );
    if (v.lengthSq() < 1e-6) {
      v.set(0, 1, 0);
    } else {
      v.normalize();
    }
    normals[i * 3] = v.x;
    normals[i * 3 + 1] = v.y;
    normals[i * 3 + 2] = v.z;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
}

/**
 * Duplicates non-indexed foliage triangles with reversed winding while keeping the
 * exact same upward-biased normals, then renders with THREE.FrontSide.
 * Eliminates Three.js DoubleSide back-face normal flipping so every plane catches
 * sun & sky smoothly like real sunlit alpine canopy instead of flashing pale/black!
 */
function makeDoubleSidedSameNormal(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const front = geo.clone();
  const back = geo.clone();
  const pos = back.attributes.position as THREE.BufferAttribute;
  const nrm = back.attributes.normal as THREE.BufferAttribute;
  const uv = back.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 3) {
    for (const attr of [pos, nrm]) {
      const x1 = attr.getX(i + 1);
      const y1 = attr.getY(i + 1);
      const z1 = attr.getZ(i + 1);
      attr.setXYZ(i + 1, attr.getX(i + 2), attr.getY(i + 2), attr.getZ(i + 2));
      attr.setXYZ(i + 2, x1, y1, z1);
    }
    const u1 = uv.getX(i + 1);
    const v1 = uv.getY(i + 1);
    uv.setXY(i + 1, uv.getX(i + 2), uv.getY(i + 2));
    uv.setXY(i + 2, u1, v1);
  }
  const merged = mergeGeometries([front, back], false);
  front.dispose();
  back.dispose();
  geo.dispose();
  if (!merged) throw new Error('Failed to build same-normal double-sided foliage geometry');
  return merged;
}

/**
 * Builds a 3-plane crossed alpha-cutout tree card (0°, 60°, 120°) grounded at y = 0.
 * Gives rich feathery botanical silhouettes + real 3D parallax from every orbit angle.
 */
function createCrossedTreeCardGeometry(
  width: number,
  height: number,
  tiltOut = 0.0
): THREE.BufferGeometry {
  const planes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(width, height, 1, 1);
    p.translate(0, height * 0.5, 0);
    if (tiltOut !== 0) {
      p.rotateX(tiltOut);
    }
    p.rotateY((i / 3) * Math.PI);
    planes.push(normalizeForMerge(p));
  }
  const merged = mergeGeometries(planes, false);
  planes.forEach((p) => p.dispose());
  if (!merged) throw new Error('Failed to merge crossed tree card geometry');
  applySoftCanopyNormals(merged, height * 0.42, 1.12, 0.48);
  return makeDoubleSidedSameNormal(merged);
}

/**
 * Builds a gently curved drooping spruce bough card whose woody stem sits at (0,0,0)
 * and fans outward along +Z. Used to dress hero 3D pine trunks with airy layered needles!
 */
function createCurvedBoughCard(width: number, length: number, droop: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(width, length, 1, 2);
  // Rotate flat into XZ plane so stem (bottom of texture, v=0) sits at origin and tips fan toward +Z
  g.translate(0, length * 0.5, 0);
  g.rotateX(Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const u = Math.min(1, Math.max(0, z / length));
    const cup = -Math.abs(x / (width * 0.5)) * 0.04 * length;
    const y = -u * u * droop + cup;
    pos.setY(i, y);
  }
  g.computeVertexNormals();
  return normalizeForMerge(g);
}

/**
 * Hero Alpine Pine 3D bough skirts: 4 staggered drooping rings of tightly-cropped
 * pine-bough alpha cards layered around a full crossed-plane spruce core & 3D trunk.
 */
function createHeroPineBoughSkirtGeometry(): THREE.BufferGeometry {
  const cards: THREE.BufferGeometry[] = [];
  const tiers: Array<{ y: number; count: number; w: number; len: number; droop: number; pitch: number; yawOff: number }> = [
    { y: 0.16, count: 6, w: 0.72, len: 0.62, droop: 0.18, pitch: 0.24, yawOff: 0.0 },
    { y: 0.30, count: 6, w: 0.62, len: 0.54, droop: 0.15, pitch: 0.20, yawOff: 0.52 },
    { y: 0.44, count: 5, w: 0.50, len: 0.44, droop: 0.12, pitch: 0.16, yawOff: 0.24 },
    { y: 0.58, count: 4, w: 0.38, len: 0.34, droop: 0.08, pitch: 0.08, yawOff: 0.88 },
  ];

  for (const tier of tiers) {
    for (let i = 0; i < tier.count; i++) {
      const card = createCurvedBoughCard(tier.w, tier.len, tier.droop);
      const yaw = (i / tier.count) * Math.PI * 2 + tier.yawOff;
      card.rotateX(tier.pitch);
      card.rotateY(yaw);
      card.translate(0, tier.y, 0);
      cards.push(card);
    }
  }

  const merged = mergeGeometries(cards, false);
  cards.forEach((c) => c.dispose());
  if (!merged) throw new Error('Failed to merge hero pine bough skirt geometry');
  applySoftCanopyNormals(merged, 0.38, 1.12, 0.48);
  return makeDoubleSidedSameNormal(merged);
}

function createHeroPineTrunkGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.015, 0.068, 0.72, 7);
  g.translate(0, 0.36, 0);
  return normalizeForMerge(g);
}

/**
 * Hero Broadleaf Oak foliage: 16 angled, slightly cupped photoreal oak leaf spray cards
 * (matched to tightly-cropped 512x382 oak_branch.png) arranged around spreading limbs.
 */
function createHeroOakCanopyGeometry(): THREE.BufferGeometry {
  const cards: THREE.BufferGeometry[] = [];
  const placements: Array<[number, number, number, number, number, number, number]> = [
    // [tx, ty, tz, pitchX, yawY, rollZ, scale]
    [0.0, 0.38, 0.0, -0.14, 0.0, 0.0, 1.12],
    [0.0, 0.40, 0.0, 0.16, 1.05, 0.08, 1.08],
    [0.0, 0.34, 0.0, -0.10, 2.15, -0.06, 1.08],
    [0.02, 0.06, 0.02, 0.08, 0.55, 0.04, 1.15],
    [0.0, 0.08, -0.02, -0.12, 2.65, -0.05, 1.12],
    [-0.02, 0.10, 0.0, 0.14, -1.0, 0.06, 1.10],
    [0.44, 0.04, 0.16, 0.46, 1.25, 0.12, 0.96],
    [-0.46, 0.06, 0.12, 0.40, -1.35, -0.1, 0.98],
    [0.14, 0.08, 0.46, 0.48, 0.18, 0.08, 0.95],
    [-0.16, 0.04, -0.46, 0.44, 2.95, -0.1, 0.96],
    [0.36, 0.22, -0.32, 0.30, 2.35, 0.12, 0.92],
    [-0.38, 0.24, -0.26, 0.26, -2.2, -0.1, 0.92],
    [0.38, -0.12, 0.34, 0.68, 0.78, 0.08, 0.88],
    [-0.34, -0.10, 0.38, 0.72, -0.68, -0.12, 0.88],
    [0.32, -0.14, -0.32, 0.66, 2.45, 0.06, 0.88],
    [-0.30, -0.12, -0.34, 0.68, -2.4, -0.06, 0.86],
  ];

  for (const [tx, ty, tz, rx, ry, rz, s] of placements) {
    const p = new THREE.PlaneGeometry(1.24 * s, 0.92 * s, 2, 2);
    // Gentle organic cup curve across leaf spray
    const pos = p.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      pos.setZ(i, -(px * px + py * py) * 0.22);
    }
    p.rotateX(rx);
    p.rotateZ(rz);
    p.rotateY(ry);
    p.translate(tx, ty, tz);
    cards.push(normalizeForMerge(p));
  }

  const merged = mergeGeometries(cards, false);
  cards.forEach((c) => c.dispose());
  if (!merged) throw new Error('Failed to merge hero oak canopy geometry');
  applySoftCanopyNormals(merged, 0.06, 1.08, 0.50);
  return makeDoubleSidedSameNormal(merged);
}

function createHeroOakTrunkGeometry(): THREE.BufferGeometry {
  const main = new THREE.CylinderGeometry(0.15, 0.35, 4.9, 7);
  main.translate(0, 2.45, 0);
  const b1 = new THREE.CylinderGeometry(0.075, 0.14, 2.7, 6);
  b1.rotateZ(0.55);
  b1.translate(-0.72, 4.35, 0.2);
  const b2 = new THREE.CylinderGeometry(0.075, 0.14, 2.5, 6);
  b2.rotateZ(-0.5);
  b2.rotateY(1.0);
  b2.translate(0.62, 4.25, -0.34);
  const b3 = new THREE.CylinderGeometry(0.065, 0.12, 2.2, 6);
  b3.rotateX(0.52);
  b3.translate(0.08, 4.35, 0.65);

  const parts = [
    normalizeForMerge(main),
    normalizeForMerge(b1),
    normalizeForMerge(b2),
    normalizeForMerge(b3),
  ];
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('Failed to merge hero oak trunk geometry');
  return merged;
}

function createGrassTuftGeometry(): THREE.BufferGeometry {
  const cards: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(1.15, 0.78);
    p.translate(0, 0.36, 0);
    p.rotateY((i / 3) * Math.PI);
    cards.push(normalizeForMerge(p));
  }
  const merged = mergeGeometries(cards, false);
  cards.forEach((c) => c.dispose());
  if (!merged) throw new Error('Failed to merge grass tuft geometry');
  applySoftCanopyNormals(merged, 0.1, 1.6, 0.16);
  return makeDoubleSidedSameNormal(merged);
}

function createRockGeometry(): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1.0, 1);
  const pos = ico.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const disp =
      1 +
      Math.sin(x * 2.3 + y * 1.9) * 0.16 +
      Math.cos(z * 2.7 - x * 1.4) * 0.14 +
      Math.sin((x + z) * 4.1) * 0.06;
    const yy = y > 0.55 ? y * 0.84 : y * 0.92;
    pos.setXYZ(i, x * disp, yy * disp, z * disp);
  }
  ico.computeVertexNormals();
  return normalizeForMerge(ico);
}

/**
 * Assembles the upgraded Step 5 Natural Environment layer using the AAA racing-sim
 * HYBRID alpha-cutout card technique:
 * - Trackside hero pines & oaks: real 3D bark trunks + layered curved photoreal branch/leaf cards
 * - Mid/distant hillside woods: crossed 3-plane photoreal transparent tree cutouts
 * - Bushes: crossed 3-plane photoreal shrub cutouts
 * - Grass tufts & embedded granite boulders
 */
export function buildStep5Foliage(
  circuit: CircuitData,
  tex: FoliageTextureSet,
  prebuilt?: FoliagePrebuiltLayouts
): Step5BuildResult {
  const group = new THREE.Group();
  group.name = 'ApexValley_Step5_Foliage';

  const layout = buildFoliageLayout(circuit, prebuilt);
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const barkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.barkMap,
    bumpMap: tex.barkBump,
    bumpScale: 0.08,
    roughness: 0.96,
    metalness: 0.0,
  });

  const makeCutoutMat = (map: THREE.Texture, alphaTest = 0.44, color = 0xffffff) =>
    new THREE.MeshStandardMaterial({
      color,
      map,
      alphaTest,
      side: THREE.FrontSide,
      roughness: 0.98,
      metalness: 0.0,
      envMapIntensity: 0.06, // ultra-matte outdoor leaves with zero studio sheen
    });

  // Mild olive-green tints counteract cool blue hemiSky wash while preserving natural foliage brightness
  const pineTreeMat = makeCutoutMat(tex.pineTreeMap, 0.48, 0x98b882);
  const oakTreeMat = makeCutoutMat(tex.oakTreeMap, 0.44, 0xa8c290);
  const autumnTreeMat = makeCutoutMat(tex.autumnTreeMap, 0.44, 0xd8bc86);
  const pineBoughMat = makeCutoutMat(tex.pineBoughMap, 0.46, 0x9fbe88);
  const oakBranchMat = makeCutoutMat(tex.oakBranchMap, 0.44, 0xaec696);
  const bushMat = makeCutoutMat(tex.bushShrubMap, 0.44, 0xa2bd88);

  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0xd2dcba,
    map: tex.grassTuftMap,
    alphaTest: 0.42,
    side: THREE.FrontSide,
    roughness: 0.98,
    metalness: 0.0,
    envMapIntensity: 0.06,
  });

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.rockMap,
    bumpMap: tex.rockBump,
    bumpScale: 0.09,
    roughness: 0.91,
    metalness: 0.04,
  });

  materials.push(
    barkMat,
    pineTreeMat,
    oakTreeMat,
    autumnTreeMat,
    pineBoughMat,
    oakBranchMat,
    bushMat,
    tuftMat,
    rockMat
  );

  // Split pines into HERO (closest to track/viewers -> slim 3D trunk + crossed spruce core + drooping bough skirts)
  // vs HILLSIDE (crossed 3-plane photoreal spruce cutouts)
  const heroPines = layout.pines.filter((p) => Math.hypot(p.x * 0.85, p.z * 1.15) < 285);
  const pineCardGeo = createCrossedTreeCardGeometry(0.95, 1.06);
  geometries.push(pineCardGeo);

  if (heroPines.length > 0) {
    const heroTrunkGeo = createHeroPineTrunkGeometry();
    const heroSkirtGeo = createHeroPineBoughSkirtGeometry();
    geometries.push(heroTrunkGeo, heroSkirtGeo);

    const trunks = new THREE.InstancedMesh(heroTrunkGeo, barkMat, heroPines.length);
    const cores = new THREE.InstancedMesh(pineCardGeo, pineTreeMat, heroPines.length);
    const skirts = new THREE.InstancedMesh(heroSkirtGeo, pineBoughMat, heroPines.length);
    trunks.name = 'HeroPine_Trunks';
    cores.name = 'HeroPine_CrossedCore';
    skirts.name = 'HeroPine_BoughSkirts';
    trunks.castShadow = true;
    cores.castShadow = true;
    cores.receiveShadow = true;
    // Trunk + crossed core already cast the full pine silhouette shadow
    skirts.castShadow = false;
    skirts.receiveShadow = true;

    heroPines.forEach((p, i) => {
      _dummy.position.set(p.x, p.y - 0.15, p.z);
      _dummy.rotation.set(p.tiltX * 0.5, p.rotationY, p.tiltZ * 0.5);
      _dummy.scale.set(p.radius * 1.25, p.height, p.radius * 1.25);
      _dummy.updateMatrix();
      trunks.setMatrixAt(i, _dummy.matrix);

      _dummy.scale.set(p.height * 0.96, p.height, p.height * 0.96);
      _dummy.updateMatrix();
      cores.setMatrixAt(i, _dummy.matrix);
      cores.setColorAt(i, _color.setHex(p.colorHex));

      _dummy.scale.set(p.height * 0.52, p.height, p.height * 0.52);
      _dummy.updateMatrix();
      skirts.setMatrixAt(i, _dummy.matrix);
      skirts.setColorAt(i, _color.setHex(p.colorHex));
    });
    trunks.instanceMatrix.needsUpdate = true;
    cores.instanceMatrix.needsUpdate = true;
    skirts.instanceMatrix.needsUpdate = true;
    if (cores.instanceColor) cores.instanceColor.needsUpdate = true;
    if (skirts.instanceColor) skirts.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    cores.computeBoundingSphere();
    skirts.computeBoundingSphere();
    group.add(trunks, cores, skirts);
  }

  const farPines = layout.pines.filter((p) => Math.hypot(p.x * 0.85, p.z * 1.15) >= 285);
  if (farPines.length > 0) {
    const pineCards = new THREE.InstancedMesh(pineCardGeo, pineTreeMat, farPines.length);
    pineCards.name = 'HillsidePine_CrossedCards';
    // Far hillside pines lie mostly outside the main track shadow frustum
    pineCards.castShadow = false;
    pineCards.receiveShadow = true;

    farPines.forEach((p, i) => {
      _dummy.position.set(p.x, p.y - 0.15, p.z);
      _dummy.rotation.set(p.tiltX * 0.5, p.rotationY, p.tiltZ * 0.5);
      _dummy.scale.set(p.height * 0.96, p.height, p.height * 0.96);
      _dummy.updateMatrix();
      pineCards.setMatrixAt(i, _dummy.matrix);
      pineCards.setColorAt(i, _color.setHex(p.colorHex));
    });
    pineCards.instanceMatrix.needsUpdate = true;
    if (pineCards.instanceColor) pineCards.instanceColor.needsUpdate = true;
    pineCards.computeBoundingSphere();
    group.add(pineCards);
  }

  // Split broadleaf trees into:
  // - Hero green oaks (3D trunk + branching limbs + 13 cupped photoreal oak leaf spray cards)
  // - Mid/distant green oaks (crossed 3-plane oak_tree.png cutouts)
  // - Subtle early-autumn trees (crossed 3-plane autumn_tree.png cutouts)
  const heroOaks: typeof layout.broadleafs = [];
  const cardOaks: typeof layout.broadleafs = [];
  const autumnTrees: typeof layout.broadleafs = [];

  layout.broadleafs.forEach((o, idx) => {
    const isWarmAccent = o.colorHex === 0xefe6cc || o.colorHex === 0xe6dec2 || idx % 5 === 4;
    if (isWarmAccent) {
      autumnTrees.push(o);
    } else if (Math.hypot(o.x * 0.85, o.z * 1.15) < 220) {
      heroOaks.push(o);
    } else {
      cardOaks.push(o);
    }
  });

  if (heroOaks.length > 0) {
    const oakTrunkGeo = createHeroOakTrunkGeometry();
    const oakCanopyGeo = createHeroOakCanopyGeometry();
    geometries.push(oakTrunkGeo, oakCanopyGeo);

    const trunks = new THREE.InstancedMesh(oakTrunkGeo, barkMat, heroOaks.length);
    const canopies = new THREE.InstancedMesh(oakCanopyGeo, oakBranchMat, heroOaks.length);
    trunks.name = 'HeroOak_Trunks';
    canopies.name = 'HeroOak_BranchCards';
    trunks.castShadow = true;
    canopies.castShadow = true;
    canopies.receiveShadow = true;

    heroOaks.forEach((o, i) => {
      const ts = o.height / 9.2;
      _dummy.position.set(o.x, o.y, o.z);
      _dummy.rotation.set(o.tiltX, o.rotationY, o.tiltZ);
      _dummy.scale.set(ts, ts, ts);
      _dummy.updateMatrix();
      trunks.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(o.x, o.y + o.height * 0.62, o.z);
      _dummy.scale.set(o.crownRadius * 1.38, o.crownRadius * 1.24, o.crownRadius * 1.38);
      _dummy.updateMatrix();
      canopies.setMatrixAt(i, _dummy.matrix);
      canopies.setColorAt(i, _color.setHex(o.colorHex));
    });
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    canopies.computeBoundingSphere();
    group.add(trunks, canopies);
  }

  if (cardOaks.length > 0) {
    const oakCardGeo = createCrossedTreeCardGeometry(1.12, 1.06);
    geometries.push(oakCardGeo);
    const inst = new THREE.InstancedMesh(oakCardGeo, oakTreeMat, cardOaks.length);
    inst.name = 'MidOak_CrossedCards';
    inst.castShadow = true;
    inst.receiveShadow = true;

    cardOaks.forEach((o, i) => {
      _dummy.position.set(o.x, o.y - 0.15, o.z);
      _dummy.rotation.set(o.tiltX * 0.5, o.rotationY, o.tiltZ * 0.5);
      _dummy.scale.set(o.height, o.height, o.height);
      _dummy.updateMatrix();
      inst.setMatrixAt(i, _dummy.matrix);
      inst.setColorAt(i, _color.setHex(o.colorHex));
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }

  if (autumnTrees.length > 0) {
    const autumnCardGeo = createCrossedTreeCardGeometry(1.06, 1.08);
    geometries.push(autumnCardGeo);
    const inst = new THREE.InstancedMesh(autumnCardGeo, autumnTreeMat, autumnTrees.length);
    inst.name = 'AutumnBirch_CrossedCards';
    inst.castShadow = true;
    inst.receiveShadow = true;

    autumnTrees.forEach((o, i) => {
      _dummy.position.set(o.x, o.y - 0.15, o.z);
      _dummy.rotation.set(o.tiltX * 0.5, o.rotationY, o.tiltZ * 0.5);
      _dummy.scale.set(o.height, o.height, o.height);
      _dummy.updateMatrix();
      inst.setMatrixAt(i, _dummy.matrix);
      inst.setColorAt(i, _color.setHex(0xffffff));
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }

  // Trackside Shrubs: crossed outward-tilted photoreal wild bush cutouts (matched to cropped 512x374)
  const bushCardGeo = createCrossedTreeCardGeometry(1.48, 1.08, 0.14);
  geometries.push(bushCardGeo);
  const bushes = new THREE.InstancedMesh(bushCardGeo, bushMat, layout.bushes.length);
  bushes.name = 'Trackside_Bushes';
  bushes.castShadow = false;
  bushes.receiveShadow = true;
  layout.bushes.forEach((b, i) => {
    _dummy.position.set(b.x, b.y - 0.08, b.z);
    _dummy.rotation.set(0, b.rotationY, 0);
    _dummy.scale.set(b.scaleX * 1.15, b.scaleY * 1.25, b.scaleZ * 1.15);
    _dummy.updateMatrix();
    bushes.setMatrixAt(i, _dummy.matrix);
    bushes.setColorAt(i, _color.setHex(b.colorHex));
  });
  bushes.instanceMatrix.needsUpdate = true;
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  bushes.computeBoundingSphere();
  group.add(bushes);

  // Barrier-seam Grass Tufts
  const tuftGeo = createGrassTuftGeometry();
  geometries.push(tuftGeo);
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, layout.grassTufts.length);
  tufts.name = 'BarrierSeam_GrassTufts';
  tufts.receiveShadow = true;
  layout.grassTufts.forEach((t, i) => {
    _dummy.position.set(t.x, t.y, t.z);
    _dummy.rotation.set(0, t.rotationY, 0);
    _dummy.scale.set(t.scale, t.scale, t.scale);
    _dummy.updateMatrix();
    tufts.setMatrixAt(i, _dummy.matrix);
    tufts.setColorAt(i, _color.setHex(t.colorHex));
  });
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  tufts.computeBoundingSphere();
  group.add(tufts);

  // Embedded Alpine Granite Rocks & Boulders
  const rockGeo = createRockGeometry();
  geometries.push(rockGeo);
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, layout.rocks.length);
  rocks.name = 'Hillside_Boulders';
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  layout.rocks.forEach((r, i) => {
    _dummy.position.set(r.x, r.y, r.z);
    _dummy.rotation.set(r.rotationX, r.rotationY, r.rotationZ);
    _dummy.scale.set(r.scaleX, r.scaleY, r.scaleZ);
    _dummy.updateMatrix();
    rocks.setMatrixAt(i, _dummy.matrix);
    rocks.setColorAt(i, _color.setHex(r.colorHex));
  });
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  group.add(rocks);

  return {
    group,
    layout,
    materials,
    geometries,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
