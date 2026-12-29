import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type CircuitData, fbm2D } from './trackMath';
import { buildFoliageLayout, type FoliageLayout, type FoliagePrebuiltLayouts } from './foliageMath';
import {
  buildCoveragePreservingMipmaps,
  type FoliageTextureSet,
} from './foliageTextures';

export interface Step5BuildResult {
  group: THREE.Group;
  layout: FoliageLayout;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  dispose: () => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _cBottom = new THREE.Color();
const _cTop = new THREE.Color();
const _cMix = new THREE.Color();
const _pos = new THREE.Vector3();
const _nrm = new THREE.Vector3();

// *The Witness* color-blocked biome palettes (from lush emerald/lime to blazing autumn gold/crimson).
const GREEN_GROVE_PALETTE = [
  0x3b8429, // classic Witness emerald
  0x5ba82d, // bright sunlit leaf green
  0x2c6626, // deep forest shadow green
  0x7dc232, // glowing sunlit lime
  0x48932b, // mid meadow green
  0x235227, // rich dark pine green
];

const AUTUMN_GROVE_PALETTE = [
  0xf5921d, // blazing saffron-orange
  0xf4be26, // sunlit golden yellow
  0xea711a, // warm amber-tangerine
  0xdeb428, // honey gold
  0xdc3e24, // fiery vermilion-orange
  0xf7a822, // radiant marigold
];

const RUBY_ACCENT_PALETTE = [0xa81f24, 0x941920, 0xbd2a2c];
const BLOSSOM_ACCENT_PALETTE = [0xedf2d6, 0xf3efcf, 0xdce8cc, 0xf0e4d6];

const BUSH_GREEN_PALETTE = [
  0x599f2c, // sunlit Witness shrub green
  0x468829, // lush mid emerald shrub
  0x76b830, // bright lime-olive tuft
  0x3b762a, // deep soft moss shrub
  0x84b534, // golden-green meadow shrub
];

const BUSH_AUTUMN_PALETTE = [
  0xea9a22, // warm marigold shrub
  0xdc7720, // amber-orange shrub
  0xd7ab2c, // golden-wheat shrub
  0xc95f24, // russet autumn shrub
];

const TUFT_GREEN_PALETTE = [
  0x73b334,
  0x88c03c,
  0x9ebd38,
  0x5c9b30,
];

const TUFT_AUTUMN_PALETTE = [
  0xcfb034,
  0xc4952c,
  0xd9a83c,
];

const LIMESTONE_BOULDER_PALETTE = [
  0xd2cbb8, // warm pale limestone
  0xc5bca6, // sun-bleached travertine
  0xbab2a0, // soft warm pebble grey
  0xdad3c2, // bright cream sandstone
  0xb0aa9b, // cool dove stone
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates *The Witness*-style feathery cottony leaf-cluster puff texture (256x256)
 * with coverage-preserving mipmaps and RGB edge bleeding so alpha-tested cards stay
 * lush, pillowy, and halo-free at every distance.
 */
function createWitnessLeafPuffTexture(alphaTest = 0.44): THREE.DataTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const rng = mulberry32(51923);
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Build an irregular airy cloud silhouette from overlapping scalloped leaf blobs
  const drawLeafBlob = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    rot: number,
    r: number,
    g: number,
    b: number,
    alpha = 1
  ) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Pass 1: Dense inner cloud shadow core (deep plush interior pockets)
  for (let i = 0; i < 68; i++) {
    const a = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.7) * size * 0.27;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad + size * 0.03;
    const rx = 18 + rng() * 16;
    const ry = 14 + rng() * 13;
    const lum = 188 + Math.round(rng() * 34);
    drawLeafBlob(x, y, rx, ry, rng() * Math.PI, lum - 6, lum, lum - 2, 1);
  }

  // Pass 2: Mid leafy puff lobes defining soft organic bumpy cloud perimeter
  const lobeCenters = 9;
  for (let l = 0; l < lobeCenters; l++) {
    const la = (l / lobeCenters) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const lDist = size * (0.16 + rng() * 0.14);
    const lx = cx + Math.cos(la) * lDist;
    const ly = cy + Math.sin(la) * lDist * 0.92;
    const up = Math.max(0, Math.min(1, 1 - ly / size));

    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2;
      const rad = Math.pow(rng(), 0.65) * size * 0.125;
      const x = lx + Math.cos(a) * rad;
      const y = ly + Math.sin(a) * rad;
      const rx = 9 + rng() * 11;
      const ry = 7 + rng() * 9;
      const lum = Math.min(255, Math.round(196 + up * 48 + (rng() - 0.4) * 24));
      drawLeafBlob(
        x,
        y,
        rx,
        ry,
        rng() * Math.PI,
        Math.min(255, lum + Math.round(up * 6)),
        lum,
        Math.max(0, lum - Math.round(up * 6)),
        1
      );
    }
  }

  // Pass 3: Round cottony outer leaf tufts around the silhouette edge (no spiky radial rays!)
  for (let i = 0; i < 125; i++) {
    const a = rng() * Math.PI * 2;
    const lobeWave = 0.88 + 0.14 * Math.sin(a * 5 + 0.7) + 0.09 * Math.cos(a * 3 - 0.4);
    const rad = (0.25 + rng() * 0.14) * size * lobeWave;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad * 0.94;
    if (x < 12 || x > size - 12 || y < 12 || y > size - 12) continue;
    const up = Math.max(0, Math.min(1, 1 - y / size));
    const rx = 7.5 + rng() * 7.0;
    const ry = 6.5 + rng() * 6.5;
    const lum = Math.min(255, Math.round(202 + up * 48 + (rng() - 0.4) * 22));
    drawLeafBlob(
      x,
      y,
      rx,
      ry,
      rng() * Math.PI,
      Math.min(255, lum + Math.round(up * 8)),
      lum,
      Math.max(0, lum - Math.round(up * 8)),
      1
    );
  }

  const rgba = ctx.getImageData(0, 0, size, size).data;
  const mipmaps = buildCoveragePreservingMipmaps(rgba, size, alphaTest);

  const tex = new THREE.DataTexture(mipmaps[0].data, size, size, THREE.RGBAFormat);
  tex.mipmaps = mipmaps as unknown as ImageData[];
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function normalizeForMergeWithColor(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = g.index ? g.toNonIndexed() : g.clone();
  if (!nonIndexed.attributes.normal) {
    nonIndexed.computeVertexNormals();
  }
  if (!nonIndexed.attributes.uv) {
    const count = nonIndexed.attributes.position.count;
    nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (!nonIndexed.attributes.color) {
    const count = nonIndexed.attributes.position.count;
    const colors = new Float32Array(count * 3);
    colors.fill(1);
    nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  for (const key of Object.keys(nonIndexed.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color') {
      nonIndexed.deleteAttribute(key);
    }
  }
  g.dispose();
  return nonIndexed;
}

function makeDoubleSidedSameNormalWithColor(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const front = geo.clone();
  const back = geo.clone();
  const pos = back.attributes.position as THREE.BufferAttribute;
  const nrm = back.attributes.normal as THREE.BufferAttribute;
  const uv = back.attributes.uv as THREE.BufferAttribute;
  const col = back.attributes.color as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 3) {
    for (const attr of [pos, nrm, col]) {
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
  if (!merged) throw new Error('Failed to build same-normal double-sided Witness cloud card geometry');
  return merged;
}

interface PuffPlacement {
  x: number;
  y: number;
  z: number;
  size: number;
  yaw: number;
  pitch: number;
  roll: number;
  flipX?: boolean;
}

/**
 * Builds a cohesive *The Witness* feathery leaf-cloud canopy from angled alpha-cutout
 * leaf-puff cards with spherical outward-and-upward bent normals + baked inner-core AO
 * and warm-top luminous shading so the cards shade like one plush sunlit pillow.
 */
function buildWitnessCloudCanopy(
  puffs: PuffPlacement[],
  options: {
    centerY: number;
    halfHeight: number;
    maxRadius: number;
    bottomHex: number;
    topHex: number;
    upBias?: number;
    innerAo?: number;
  }
): THREE.BufferGeometry {
  const { centerY, halfHeight, maxRadius, bottomHex, topHex, upBias = 0.72, innerAo = 0.34 } = options;
  const cards: THREE.BufferGeometry[] = [];
  const safeH = Math.max(0.001, halfHeight * 2);
  const safeR = Math.max(0.001, maxRadius);
  _cBottom.setHex(bottomHex);
  _cTop.setHex(topHex);

  for (const p of puffs) {
    const plane = new THREE.PlaneGeometry(p.size, p.size, 1, 1);
    if (p.flipX) {
      const uv = plane.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        uv.setX(i, 1 - uv.getX(i));
      }
    }
    plane.rotateZ(p.roll);
    plane.rotateX(p.pitch);
    plane.rotateY(p.yaw);
    plane.translate(p.x, p.y, p.z);

    const g = normalizeForMergeWithColor(plane);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const nrm = g.attributes.normal as THREE.BufferAttribute;
    const col = g.attributes.color as THREE.BufferAttribute;

    // Distance of this card's center from crown center drives plush deep interior shadow vs bright rim
    const cardDx = p.x;
    const cardDy = p.y - centerY;
    const cardDz = p.z;
    const cardNormDist = Math.min(
      1,
      Math.hypot(cardDx / safeR, cardDy / (halfHeight * 1.15), cardDz / safeR)
    );

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);

      _pos.set(vx, vy - centerY, vz);
      // Spherical outward + upward pillow normal so flat cards merge into one plush cloud volume
      _nrm.set(vx * 0.88, (vy - centerY) * 0.72 + upBias * safeR, vz * 0.88);
      if (_nrm.lengthSq() < 1e-6) {
        _nrm.set(0, 1, 0);
      } else {
        _nrm.normalize();
      }
      nrm.setXYZ(i, _nrm.x, _nrm.y, _nrm.z);

      const h = Math.max(0, Math.min(1, (vy - (centerY - halfHeight)) / safeH));
      const hSmooth = h * h * (3 - 2 * h);
      const vDist = Math.min(1, Math.hypot(vx / safeR, (vy - centerY) / (halfHeight * 1.15), vz / safeR));
      const shell = cardNormDist * 0.55 + vDist * 0.45;
      const ao = 1 - innerAo * Math.max(0, 1 - shell) * (1 - h * 0.65);

      // Luminous top/outer rim lift mimics subtle Witness leaf translucency
      const rimGlow = 1 + 0.16 * Math.pow(h, 1.35) * (0.45 + 0.55 * shell);
      _cMix.copy(_cBottom).lerp(_cTop, hSmooth).multiplyScalar(ao * rimGlow);
      col.setXYZ(i, _cMix.r, _cMix.g, _cMix.b);
    }

    cards.push(g);
  }

  const merged = mergeGeometries(cards, false);
  cards.forEach((c) => c.dispose());
  if (!merged) throw new Error('Failed to merge Witness cloud canopy');
  return makeDoubleSidedSameNormalWithColor(merged);
}

function createTaperedBranchTube(
  points: THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  tubularSegments = 5,
  radialSegments = 6,
  rootFlare = 1.0
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, 1.0, radialSegments, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ringStride = radialSegments + 1;

  for (let s = 0; s <= tubularSegments; s++) {
    const t = s / tubularSegments;
    const center = curve.getPointAt(t);
    const flare = rootFlare > 1.0 ? 1 + (rootFlare - 1) * Math.pow(1 - t, 4.0) : 1.0;
    const r = (radiusStart + (radiusEnd - radiusStart) * Math.pow(t, 0.85)) * flare;
    for (let j = 0; j < ringStride; j++) {
      const idx = s * ringStride + j;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;
      pos.setXYZ(idx, center.x + vx * r, center.y + vy * r, center.z + vz * r);
    }
  }

  geo.computeVertexNormals();
  return normalizeForMergeWithColor(geo);
}

function applyTrunkGradient(
  geo: THREE.BufferGeometry,
  minY: number,
  maxY: number,
  bottomHex: number,
  topHex: number
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  _cBottom.setHex(bottomHex);
  _cTop.setHex(topHex);
  const span = Math.max(0.001, maxY - minY);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span));
    _cMix.copy(_cBottom).lerp(_cTop, t);
    colors[i * 3] = _cMix.r;
    colors[i * 3 + 1] = _cMix.g;
    colors[i * 3 + 2] = _cMix.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/**
 * Generates an organic multi-angle ring of puff cards covering both side & overhead views.
 */
function generateShellPuffs(
  count: number,
  seed: number,
  centerY: number,
  radii: { x: number; y: number; z: number },
  sizeRange: [number, number],
  taperTop = 0.0
): PuffPlacement[] {
  const rng = mulberry32(seed);
  const puffs: PuffPlacement[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < count; i++) {
    const frac = (i + 0.5) / count;
    const ny = -0.82 + frac * 1.72; // -0.82 (bottom) to +0.90 (top)
    const rFactor = Math.sqrt(Math.max(0.06, 1 - ny * ny * 0.88));
    const taper = taperTop > 0 ? Math.max(0.32, 1 - Math.max(0, ny) * taperTop) : 1.0;
    const theta = i * goldenAngle + (rng() - 0.5) * 0.35;
    const distJitter = 0.72 + rng() * 0.34;

    const px = Math.cos(theta) * radii.x * rFactor * taper * distJitter;
    const py = centerY + ny * radii.y;
    const pz = Math.sin(theta) * radii.z * rFactor * taper * distJitter;

    const size = sizeRange[0] + rng() * (sizeRange[1] - sizeRange[0]);
    // Tilt cards softly around tangent + slight upward cant so both ground & aerial overview stay fluffy
    puffs.push({
      x: px,
      y: py,
      z: pz,
      size: size * (1 - 0.16 * Math.max(0, ny) * taperTop),
      yaw: theta + Math.PI * 0.5 + (rng() - 0.5) * 1.15,
      pitch: (rng() - 0.5) * 0.75 + (ny > 0.35 ? -0.45 : ny < -0.35 ? 0.35 : 0),
      roll: rng() * Math.PI * 2,
      flipX: rng() > 0.5,
    });
  }
  return puffs;
}

/**
 * Tall billowing oval/flame plume tree (replaces sharp stacked cones — matches the left
 * saffron-gold grove & tall valley trees in *The Witness* screenshot!).
 */
function createWitnessPlumeTree(): {
  trunk: THREE.BufferGeometry;
  canopyNear: THREE.BufferGeometry;
  canopyFar: THREE.BufferGeometry;
} {
  const trunk = createTaperedBranchTube(
    [
      new THREE.Vector3(0, -0.05, 0),
      new THREE.Vector3(0.008, 0.24, -0.006),
      new THREE.Vector3(-0.006, 0.48, 0.006),
      new THREE.Vector3(0, 0.66, 0),
    ],
    0.036,
    0.012,
    5,
    6,
    1.55
  );
  applyTrunkGradient(trunk, -0.05, 0.66, 0x5c534a, 0xcac0ae);

  const nearPuffs = generateShellPuffs(22, 701, 0.60, { x: 0.24, y: 0.36, z: 0.24 }, [0.35, 0.47], 0.50);
  const farPuffs = generateShellPuffs(10, 709, 0.60, { x: 0.20, y: 0.32, z: 0.20 }, [0.46, 0.56], 0.44);

  const opts = {
    centerY: 0.60,
    halfHeight: 0.44,
    maxRadius: 0.34,
    bottomHex: 0x4f6d6a,
    topHex: 0xfffce4,
    upBias: 0.66,
    innerAo: 0.38,
  };

  return {
    trunk,
    canopyNear: buildWitnessCloudCanopy(nearPuffs, opts),
    canopyFar: buildWitnessCloudCanopy(farPuffs, opts),
  };
}

/**
 * Full billowing grove/oak tree with expressive curved limbs & soft cotton-cloud canopy
 * (matches the lush layered foreground trees in *The Witness* screenshot!).
 */
function createWitnessGroveTree(seed: number, wider: boolean): {
  trunk: THREE.BufferGeometry;
  canopyNear: THREE.BufferGeometry;
  canopyFar: THREE.BufferGeometry;
} {
  const rng = mulberry32(seed);
  const spread = wider ? 1.2 : 1.0;
  const mainH = wider ? 0.46 : 0.50;
  const leanX = (rng() - 0.5) * 0.05;
  const leanZ = (rng() - 0.5) * 0.05;

  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranchTube(
      [
        new THREE.Vector3(0, -0.05, 0),
        new THREE.Vector3(leanX * 0.4, mainH * 0.36, leanZ * 0.4),
        new THREE.Vector3(leanX, mainH * 0.72, leanZ),
        new THREE.Vector3(leanX * 0.6, mainH, leanZ * 0.5),
      ],
      0.044,
      0.022,
      5,
      6,
      1.6
    ),
  ];

  const limbAngles = wider ? [0.25, 1.9, 3.4, 5.0] : [0.4, 2.5, 4.6];
  limbAngles.forEach((ba, idx) => {
    const a = ba + (rng() - 0.5) * 0.32;
    const reach = (wider ? 0.24 : 0.19) * (0.9 + rng() * 0.22);
    const y0 = mainH * (0.58 + (idx % 2) * 0.14);
    const y1 = mainH + (wider ? 0.10 : 0.16) + rng() * 0.05;
    const tx = leanX * 0.7 + Math.cos(a) * reach;
    const tz = leanZ * 0.7 + Math.sin(a) * reach;
    trunkParts.push(
      createTaperedBranchTube(
        [
          new THREE.Vector3(leanX * 0.7, y0, leanZ * 0.7),
          new THREE.Vector3(leanX * 0.7 + Math.cos(a) * reach * 0.55, (y0 + y1) * 0.54, leanZ * 0.7 + Math.sin(a) * reach * 0.55),
          new THREE.Vector3(tx, y1, tz),
        ],
        0.022,
        0.01,
        4,
        5,
        1.0
      )
    );
  });

  const trunk = mergeGeometries(trunkParts, false);
  trunkParts.forEach((p) => p.dispose());
  if (!trunk) throw new Error('Failed to merge Witness grove trunk');
  applyTrunkGradient(trunk, -0.05, mainH + 0.16, 0x453a31, 0x867464);

  const centerY = mainH + (wider ? 0.21 : 0.25);
  const nearPuffs = generateShellPuffs(
    22,
    seed + 31,
    centerY,
    { x: 0.34 * spread, y: wider ? 0.22 : 0.26, z: 0.34 * spread },
    [0.36 * spread, 0.48 * spread],
    0.16
  );
  // Add a couple of cross-angled lower & top cap puffs so aerial overview reads lush and continuous
  nearPuffs.push(
    { x: 0, y: centerY + (wider ? 0.17 : 0.21), z: 0, size: 0.42 * spread, yaw: 0.3, pitch: -1.25, roll: 0.9 },
    { x: 0.08 * spread, y: centerY + (wider ? 0.14 : 0.18), z: -0.06 * spread, size: 0.36 * spread, yaw: 1.8, pitch: -1.15, roll: 2.1 }
  );
  const farPuffs = generateShellPuffs(
    11,
    seed + 97,
    centerY,
    { x: 0.28 * spread, y: wider ? 0.20 : 0.23, z: 0.28 * spread },
    [0.50 * spread, 0.62 * spread],
    0.14
  );

  const opts = {
    centerY,
    halfHeight: wider ? 0.30 : 0.35,
    maxRadius: 0.46 * spread,
    bottomHex: 0x52726f,
    topHex: 0xfffce4,
    upBias: 0.78,
    innerAo: 0.40,
  };

  return {
    trunk,
    canopyNear: buildWitnessCloudCanopy(nearPuffs, opts),
    canopyFar: buildWitnessCloudCanopy(farPuffs, opts),
  };
}

/**
 * Slender pale-bark autumn birch / glowing blossom tree (matches the striking light trunks
 * in the saffron-orange grove & pale center-back blossoms in *The Witness* screenshot!).
 */
function createWitnessLightTrunkTree(): {
  trunk: THREE.BufferGeometry;
  canopyNear: THREE.BufferGeometry;
  canopyFar: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranchTube(
      [
        new THREE.Vector3(0, -0.05, 0),
        new THREE.Vector3(0.014, 0.24, -0.01),
        new THREE.Vector3(-0.01, 0.48, 0.01),
        new THREE.Vector3(0, 0.68, 0),
      ],
      0.030,
      0.013,
      5,
      6,
      1.45
    ),
    createTaperedBranchTube(
      [new THREE.Vector3(0, 0.44, 0), new THREE.Vector3(0.09, 0.56, 0.05), new THREE.Vector3(0.15, 0.66, 0.08)],
      0.014,
      0.007,
      4,
      5,
      1.0
    ),
    createTaperedBranchTube(
      [new THREE.Vector3(0, 0.48, 0), new THREE.Vector3(-0.09, 0.60, -0.05), new THREE.Vector3(-0.14, 0.70, -0.08)],
      0.014,
      0.007,
      4,
      5,
      1.0
    ),
  ];
  const trunk = mergeGeometries(trunkParts, false);
  trunkParts.forEach((p) => p.dispose());
  if (!trunk) throw new Error('Failed to merge Witness birch trunk');
  applyTrunkGradient(trunk, -0.05, 0.70, 0x8d8578, 0xe8e2d4); // luminous pale silver-ivory bark!

  const nearPuffs = generateShellPuffs(22, 911, 0.66, { x: 0.25, y: 0.30, z: 0.25 }, [0.35, 0.46], 0.36);
  nearPuffs.push({ x: 0, y: 0.88, z: 0, size: 0.38, yaw: 0.4, pitch: -1.15, roll: 1.4 });
  const farPuffs = generateShellPuffs(10, 919, 0.66, { x: 0.21, y: 0.27, z: 0.21 }, [0.46, 0.56], 0.30);

  const opts = {
    centerY: 0.66,
    halfHeight: 0.38,
    maxRadius: 0.34,
    bottomHex: 0x7c6056,
    topHex: 0xfffce6,
    upBias: 0.72,
    innerAo: 0.34,
  };

  return {
    trunk,
    canopyNear: buildWitnessCloudCanopy(nearPuffs, opts),
    canopyFar: buildWitnessCloudCanopy(farPuffs, opts),
  };
}

/**
 * Builds a plush low dome shrub using *The Witness* feathery leaf-puff cards so bushes
 * harmonize seamlessly with the trees (zero extra texture memory, soft matte lighting).
 */
function createWitnessBushGeometry(): THREE.BufferGeometry {
  const puffs = generateShellPuffs(
    11,
    3307,
    0.42,
    { x: 0.72, y: 0.40, z: 0.72 },
    [0.82, 1.05],
    0.10
  );
  // Extra top cap & front-low cushions so shrubs read full & pillowy from both drive and overview cameras
  puffs.push(
    { x: 0, y: 0.68, z: 0, size: 0.92, yaw: 0.6, pitch: -1.25, roll: 1.1 },
    { x: 0.24, y: 0.34, z: -0.22, size: 0.78, yaw: 2.1, pitch: -0.25, roll: 0.4, flipX: true }
  );
  return buildWitnessCloudCanopy(puffs, {
    centerY: 0.40,
    halfHeight: 0.56,
    maxRadius: 0.96,
    bottomHex: 0x5c7c66,
    topHex: 0xfffce4,
    upBias: 0.92,
    innerAo: 0.30,
  });
}

/**
 * Builds a clean sculpted meadow grass tuft from fanned curved tapered blades
 * with soft shadow-base to sunlit-tip vertex colors (replaces gritty dark cutout cards).
 */
function createWitnessGrassTuftGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(8821);
  const blades: THREE.BufferGeometry[] = [];
  const bladeCount = 9;
  _cBottom.setHex(0x6b8c4e);
  _cTop.setHex(0xfffce0);

  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2 + (rng() - 0.5) * 0.42;
    const h = 0.42 + rng() * 0.32;
    const w = 0.08 + rng() * 0.04;
    const lean = 0.16 + rng() * 0.22;
    const r0 = 0.06 + rng() * 0.18;

    const geo = new THREE.PlaneGeometry(w, h, 1, 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);

    for (let v = 0; v < pos.count; v++) {
      const lx = pos.getX(v);
      const ly = pos.getY(v) + h * 0.5; // 0..h
      const t = Math.max(0, Math.min(1, ly / h));
      const widthScale = t < 0.5 ? 1.0 - t * 0.22 : (1.0 - t) * 1.78;
      const archZ = t * t * lean;
      const archY = ly * (1 - t * 0.14);
      pos.setXYZ(v, lx * Math.max(0.08, widthScale), archY, archZ);

      _cMix.copy(_cBottom).lerp(_cTop, Math.pow(t, 0.85));
      col[v * 3] = _cMix.r;
      col[v * 3 + 1] = _cMix.g;
      col[v * 3 + 2] = _cMix.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.rotateY(angle);
    geo.translate(Math.cos(angle) * r0, 0, Math.sin(angle) * r0);
    geo.computeVertexNormals();

    // Soft upward-biased normals so blades blend smoothly with sunlit meadow grass
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    for (let v = 0; v < nrm.count; v++) {
      _nrm.set(nrm.getX(v) * 0.35, 0.92, nrm.getZ(v) * 0.35).normalize();
      nrm.setXYZ(v, _nrm.x, _nrm.y, _nrm.z);
    }

    blades.push(normalizeForMergeWithColor(geo));
  }

  const merged = mergeGeometries(blades, false);
  blades.forEach((b) => b.dispose());
  if (!merged) throw new Error('Failed to merge Witness grass tuft geometry');
  return makeDoubleSidedSameNormalWithColor(merged);
}

/**
 * Builds smooth warm Mediterranean limestone/sandstone boulders with gently faceted
 * layered silhouettes and soft mossy-base to sunlit-cream vertex color shading.
 */
function createWitnessBoulderGeometry(variant: 'loaf' | 'slab'): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = ico.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const seed = variant === 'loaf' ? 0.0 : 2.1;
  _cBottom.setHex(0x888f75); // soft mossy ground-contact AO
  _cTop.setHex(0xf7f2e4);    // bright sun-kissed limestone top

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const broad =
      1 +
      Math.sin(x * 1.9 + y * 1.4 + seed) * 0.13 +
      Math.cos(z * 2.1 - x * 1.2 + seed) * 0.11;
    // Slight stepped shelf flattening reminiscent of *The Witness* limestone outcrops
    let yy = y;
    if (variant === 'slab') {
      yy = y > 0.36 ? 0.36 + (y - 0.36) * 0.38 : y * 0.85;
    } else {
      yy = y > 0.56 ? 0.56 + (y - 0.56) * 0.45 : y * 0.92;
    }
    if (y < -0.55) {
      yy = -0.55 + (y + 0.55) * 0.35;
    }

    const sx = variant === 'slab' ? 1.18 : 1.02;
    const sz = variant === 'slab' ? 0.94 : 0.96;
    pos.setXYZ(i, x * broad * sx, yy * broad, z * broad * sz);

    const h = Math.max(0, Math.min(1, (yy + 0.6) / 1.45));
    const hSmooth = h * h * (3 - 2 * h);
    _cMix.copy(_cBottom).lerp(_cTop, hSmooth);
    col[i * 3] = _cMix.r;
    col[i * 3 + 1] = _cMix.g;
    col[i * 3 + 2] = _cMix.b;
  }

  ico.setAttribute('color', new THREE.BufferAttribute(col, 3));
  ico.computeVertexNormals();
  return normalizeForMergeWithColor(ico);
}

interface TreeInstanceSpec {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotationY: number;
  tiltX: number;
  tiltZ: number;
  colorHex: number;
}

function addTreeInstances(
  parent: THREE.Group,
  name: string,
  specs: TreeInstanceSpec[],
  trunkGeo: THREE.BufferGeometry,
  canopyGeo: THREE.BufferGeometry,
  trunkMat: THREE.Material,
  canopyMat: THREE.Material,
  castShadow: boolean
): void {
  if (specs.length === 0) return;

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, specs.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, specs.length);
  trunks.name = `${name}_Trunks`;
  canopies.name = `${name}_Canopies`;
  trunks.castShadow = castShadow;
  trunks.receiveShadow = true;
  canopies.castShadow = castShadow;
  canopies.receiveShadow = true;

  specs.forEach((t, i) => {
    _dummy.position.set(t.x, t.y, t.z);
    _dummy.rotation.set(t.tiltX, t.rotationY, t.tiltZ);
    _dummy.scale.set(t.scaleX, t.scaleY, t.scaleZ);
    _dummy.updateMatrix();
    trunks.setMatrixAt(i, _dummy.matrix);
    canopies.setMatrixAt(i, _dummy.matrix);
    canopies.setColorAt(i, _color.setHex(t.colorHex));
  });

  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();
  parent.add(trunks, canopies);
}

/**
 * Picks a color-blocked *The Witness* biome color based on smooth spatial noise
 * so trees naturally group into dramatic waves of saffron-gold, lush emerald/lime,
 * deep ruby accents, and luminous pale blossom groves!
 */
function pickWitnessBiomeColor(
  x: number,
  z: number,
  idx: number
): { colorHex: number; biome: 'green' | 'autumn' | 'ruby' | 'blossom' } {
  // Iconic golden-autumn grove sweeping along the west/northwest ridge (like the left side of screenshot)
  const biomeNoise = fbm2D(x * 0.0042 + 2.7, z * 0.0042 - 1.9, 2);
  const westBias = x < -45 ? Math.min(0.45, (-45 - x) / 360) : -0.10;
  const autumnScore = biomeNoise + westBias;

  if (autumnScore > 0.72) {
    return {
      colorHex: AUTUMN_GROVE_PALETTE[idx % AUTUMN_GROVE_PALETTE.length],
      biome: 'autumn',
    };
  }
  // Rare dramatic ruby-crimson focal tree tucked on hillsides (like right side of screenshot)
  if (idx % 47 === 11) {
    return {
      colorHex: RUBY_ACCENT_PALETTE[idx % RUBY_ACCENT_PALETTE.length],
      biome: 'ruby',
    };
  }
  // Airy glowing cream/pale-mint blossom trees tucked behind greens (like center-back of screenshot)
  if (idx % 33 === 7) {
    return {
      colorHex: BLOSSOM_ACCENT_PALETTE[idx % BLOSSOM_ACCENT_PALETTE.length],
      biome: 'blossom',
    };
  }
  return {
    colorHex: GREEN_GROVE_PALETTE[idx % GREEN_GROVE_PALETTE.length],
    biome: 'green',
  };
}

/**
 * Step 5 Natural Environment layer using *The Witness*'s ACTUAL tree technique:
 * - Fluffy painted alpha-cutout leaf-puff cards with spherical outward bent normals
 * - Baked deep interior AO + bright sunlit outer rim glow on a single coverage-preserved texture
 * - Full-billowing oval/flame plumes & spreading branching groves (zero sharp pine cones)
 * - Low overdraw LOD: 18–22 cards near, 7–9 larger cloud cards on far hillsides
 * - Spatial biome color-blocking: golden autumn grove, emerald/lime valley, ruby & pale blossom accents
 */
export function buildStep5Foliage(
  circuit: CircuitData,
  _tex: FoliageTextureSet,
  prebuilt?: FoliagePrebuiltLayouts
): Step5BuildResult {
  const group = new THREE.Group();
  group.name = 'ApexValley_Step5_Foliage';

  const layout = buildFoliageLayout(circuit, prebuilt);
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const leafAlphaTest = 0.44;
  const leafPuffTex = createWitnessLeafPuffTexture(leafAlphaTest);

  const witnessTrunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });

  const witnessLeafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: leafPuffTex,
    alphaTest: leafAlphaTest,
    side: THREE.FrontSide,
    vertexColors: true,
    roughness: 0.91,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });

  const witnessTuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    side: THREE.FrontSide,
    roughness: 0.93,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });

  const witnessRockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });

  materials.push(witnessTrunkMat, witnessLeafMat, witnessTuftMat, witnessRockMat);

  const plume = createWitnessPlumeTree();
  const groveFull = createWitnessGroveTree(1409, false);
  const groveWide = createWitnessGroveTree(2819, true);
  const birch = createWitnessLightTrunkTree();

  geometries.push(
    plume.trunk,
    plume.canopyNear,
    plume.canopyFar,
    groveFull.trunk,
    groveFull.canopyNear,
    groveFull.canopyFar,
    groveWide.trunk,
    groveWide.canopyNear,
    groveWide.canopyFar,
    birch.trunk,
    birch.canopyNear,
    birch.canopyFar
  );

  const plumeNear: TreeInstanceSpec[] = [];
  const plumeFar: TreeInstanceSpec[] = [];
  const groveFullNear: TreeInstanceSpec[] = [];
  const groveFullFar: TreeInstanceSpec[] = [];
  const groveWideNear: TreeInstanceSpec[] = [];
  const groveWideFar: TreeInstanceSpec[] = [];
  const birchNear: TreeInstanceSpec[] = [];
  const birchFar: TreeInstanceSpec[] = [];

  // Map existing pines into billowing Witness plumes & dense overlapping grove trees
  layout.pines.forEach((p, idx) => {
    const isNear = Math.hypot(p.x * 0.85, p.z * 1.15) < 225;
    const { colorHex, biome } = pickWitnessBiomeColor(p.x, p.z, idx);
    const h = p.height * 1.06;
    const wVar = 1.06 + ((idx * 37) % 100) / 310; // slightly fuller so trees nestle into rich groves
    const spec: TreeInstanceSpec = {
      x: p.x,
      y: p.y - 0.14,
      z: p.z,
      scaleX: h * wVar,
      scaleY: h,
      scaleZ: h * wVar,
      rotationY: p.rotationY,
      tiltX: p.tiltX * 0.55,
      tiltZ: p.tiltZ * 0.55,
      colorHex,
    };

    if (biome === 'autumn' || biome === 'blossom') {
      (isNear ? birchNear : birchFar).push(spec);
    } else if (biome === 'ruby') {
      (isNear ? groveWideNear : groveWideFar).push(spec);
    } else if (idx % 3 === 0) {
      (isNear ? groveFullNear : groveFullFar).push(spec);
    } else {
      (isNear ? plumeNear : plumeFar).push(spec);
    }
  });

  // Map broadleafs into lush spreading groves, light-bark autumn trees, & focal accents
  layout.broadleafs.forEach((o, idx) => {
    const isNear = Math.hypot(o.x * 0.85, o.z * 1.15) < 230;
    const { colorHex, biome } = pickWitnessBiomeColor(o.x, o.z, idx + 1000);
    const h = o.height * 1.16;
    const wVar = 1.04 + ((idx * 53) % 100) / 330;
    const spec: TreeInstanceSpec = {
      x: o.x,
      y: o.y - 0.12,
      z: o.z,
      scaleX: h * wVar,
      scaleY: h,
      scaleZ: h * wVar,
      rotationY: o.rotationY,
      tiltX: o.tiltX * 0.5,
      tiltZ: o.tiltZ * 0.5,
      colorHex,
    };

    if (biome === 'autumn' || biome === 'blossom') {
      (isNear ? birchNear : birchFar).push(spec);
    } else if (idx % 2 === 0) {
      (isNear ? groveWideNear : groveWideFar).push(spec);
    } else {
      (isNear ? groveFullNear : groveFullFar).push(spec);
    }
  });

  addTreeInstances(group, 'WitnessPlume_Near', plumeNear, plume.trunk, plume.canopyNear, witnessTrunkMat, witnessLeafMat, true);
  addTreeInstances(group, 'WitnessPlume_Far', plumeFar, plume.trunk, plume.canopyFar, witnessTrunkMat, witnessLeafMat, false);
  addTreeInstances(group, 'WitnessGroveFull_Near', groveFullNear, groveFull.trunk, groveFull.canopyNear, witnessTrunkMat, witnessLeafMat, true);
  addTreeInstances(group, 'WitnessGroveFull_Far', groveFullFar, groveFull.trunk, groveFull.canopyFar, witnessTrunkMat, witnessLeafMat, false);
  addTreeInstances(group, 'WitnessGroveWide_Near', groveWideNear, groveWide.trunk, groveWide.canopyNear, witnessTrunkMat, witnessLeafMat, true);
  addTreeInstances(group, 'WitnessGroveWide_Far', groveWideFar, groveWide.trunk, groveWide.canopyFar, witnessTrunkMat, witnessLeafMat, false);
  addTreeInstances(group, 'WitnessBirch_Near', birchNear, birch.trunk, birch.canopyNear, witnessTrunkMat, witnessLeafMat, true);
  addTreeInstances(group, 'WitnessBirch_Far', birchFar, birch.trunk, birch.canopyFar, witnessTrunkMat, witnessLeafMat, false);

  // Trackside Shrubs — fluffy Witness leaf-puff mounds matching the tree canopy style & biome colors
  const bushGeo = createWitnessBushGeometry();
  geometries.push(bushGeo);
  const bushes = new THREE.InstancedMesh(bushGeo, witnessLeafMat, layout.bushes.length);
  bushes.name = 'Trackside_Bushes';
  bushes.castShadow = false;
  bushes.receiveShadow = true;
  layout.bushes.forEach((b, i) => {
    const biome = pickWitnessBiomeColor(b.x, b.z, i + 2500).biome;
    const palette = biome === 'autumn' ? BUSH_AUTUMN_PALETTE : BUSH_GREEN_PALETTE;
    _dummy.position.set(b.x, b.y - 0.05, b.z);
    _dummy.rotation.set(0, b.rotationY, 0);
    _dummy.scale.set(b.scaleX * 1.42, b.scaleY * 1.18, b.scaleZ * 1.42);
    _dummy.updateMatrix();
    bushes.setMatrixAt(i, _dummy.matrix);
    bushes.setColorAt(i, _color.setHex(palette[i % palette.length]));
  });
  bushes.instanceMatrix.needsUpdate = true;
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  bushes.computeBoundingSphere();
  group.add(bushes);

  // Barrier-seam Grass Tufts — clean curved sunlit blade clusters (no muddy dark cutouts)
  const tuftGeo = createWitnessGrassTuftGeometry();
  geometries.push(tuftGeo);
  const tufts = new THREE.InstancedMesh(tuftGeo, witnessTuftMat, layout.grassTufts.length);
  tufts.name = 'BarrierSeam_GrassTufts';
  tufts.receiveShadow = true;
  layout.grassTufts.forEach((t, i) => {
    const biome = pickWitnessBiomeColor(t.x, t.z, i + 4000).biome;
    const palette = biome === 'autumn' ? TUFT_AUTUMN_PALETTE : TUFT_GREEN_PALETTE;
    _dummy.position.set(t.x, t.y - 0.02, t.z);
    _dummy.rotation.set(0, t.rotationY, 0);
    _dummy.scale.set(t.scale * 1.05, t.scale * 0.95, t.scale * 1.05);
    _dummy.updateMatrix();
    tufts.setMatrixAt(i, _dummy.matrix);
    tufts.setColorAt(i, _color.setHex(palette[i % palette.length]));
  });
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  tufts.computeBoundingSphere();
  group.add(tufts);

  // Embedded Mediterranean Limestone & Sandstone Boulders (2 sculpted silhouettes)
  const rockLoafGeo = createWitnessBoulderGeometry('loaf');
  const rockSlabGeo = createWitnessBoulderGeometry('slab');
  geometries.push(rockLoafGeo, rockSlabGeo);
  const loafRocks = layout.rocks.filter((_, i) => i % 2 === 0);
  const slabRocks = layout.rocks.filter((_, i) => i % 2 === 1);

  const addBoulderMesh = (
    name: string,
    geo: THREE.BufferGeometry,
    items: typeof layout.rocks,
    seedOffset: number
  ) => {
    if (items.length === 0) return;
    const mesh = new THREE.InstancedMesh(geo, witnessRockMat, items.length);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    items.forEach((r, i) => {
      _dummy.position.set(r.x, r.y, r.z);
      _dummy.rotation.set(r.rotationX, r.rotationY, r.rotationZ);
      _dummy.scale.set(r.scaleX * 1.12, r.scaleY * 1.08, r.scaleZ * 1.12);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
      mesh.setColorAt(
        i,
        _color.setHex(LIMESTONE_BOULDER_PALETTE[(i + seedOffset) % LIMESTONE_BOULDER_PALETTE.length])
      );
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  };

  addBoulderMesh('Hillside_Boulders', rockLoafGeo, loafRocks, 0);
  addBoulderMesh('Hillside_BoulderSlabs', rockSlabGeo, slabRocks, 2);

  return {
    group,
    layout,
    materials,
    geometries,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      leafPuffTex.dispose();
    },
  };
}
