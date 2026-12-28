import * as THREE from 'three';
import pineTreeUrl from '../assets/images/pine_tree.png';
import oakTreeUrl from '../assets/images/oak_tree.png';
import autumnTreeUrl from '../assets/images/autumn_tree.png';
import pineBoughUrl from '../assets/images/pine_bough.png';
import oakBranchUrl from '../assets/images/oak_branch.png';
import bushShrubUrl from '../assets/images/bush_shrub.png';

export interface FoliageTextureSet {
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  grassTuftMap: THREE.CanvasTexture;
  rockMap: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
  pineTreeMap: THREE.Texture;
  oakTreeMap: THREE.Texture;
  autumnTreeMap: THREE.Texture;
  pineBoughMap: THREE.Texture;
  oakBranchMap: THREE.Texture;
  bushShrubMap: THREE.Texture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createBarkTextures(maxAniso: number): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const [c, ctx] = makeCanvas(256, 256);
  const [b, bctx] = makeCanvas(256, 256);
  const rng = seeded(9012);

  ctx.fillStyle = '#4c3e32';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#7c7c7c';
  bctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 180; i++) {
    const x = rng() * 256;
    const w = 1.5 + rng() * 5.0;
    const shade = rng();
    ctx.fillStyle = shade > 0.5 ? 'rgba(94, 78, 64, 0.55)' : 'rgba(36, 28, 22, 0.65)';
    ctx.fillRect(x, 0, w, 256);
    bctx.fillStyle = shade > 0.5 ? 'rgba(200,200,200,0.45)' : 'rgba(36,36,36,0.55)';
    bctx.fillRect(x, 0, w, 256);
  }

  for (let i = 0; i < 90; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    ctx.fillStyle = 'rgba(26, 20, 16, 0.42)';
    ctx.fillRect(x, y, 4 + rng() * 14, 1.5);
    bctx.fillStyle = 'rgba(25,25,25,0.45)';
    bctx.fillRect(x, y, 4 + rng() * 14, 2);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(8, maxAniso);

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = Math.min(4, maxAniso);

  return [map, bump];
}

function createGrassTuftTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  const rng = seeded(7721);

  const blades = 38;
  for (let i = 0; i < blades; i++) {
    const u = (i / (blades - 1)) * 0.88 + 0.06;
    const baseX = u * 256 + (rng() - 0.5) * 14;
    const tipX = baseX + (u - 0.5) * 95 + (rng() - 0.5) * 42;
    const tipY = 22 + rng() * 98;
    const halfW = 3.2 + rng() * 3.8;
    const ctrlX = (baseX + tipX) * 0.5 + (rng() - 0.5) * 24;
    const ctrlY = (256 + tipY) * 0.48;

    const grad = ctx.createLinearGradient(baseX, 256, tipX, tipY);
    const shade = 0.72 + rng() * 0.28;
    grad.addColorStop(0, `rgb(${Math.floor(72 * shade)}, ${Math.floor(92 * shade)}, ${Math.floor(42 * shade)})`);
    grad.addColorStop(0.55, `rgb(${Math.floor(155 * shade)}, ${Math.floor(178 * shade)}, ${Math.floor(88 * shade)})`);
    grad.addColorStop(1, `rgb(${Math.floor(215 * shade)}, ${Math.floor(220 * shade)}, ${Math.floor(132 * shade)})`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(baseX - halfW, 256);
    ctx.quadraticCurveTo(ctrlX - halfW * 0.4, ctrlY, tipX, tipY);
    ctx.quadraticCurveTo(ctrlX + halfW * 0.4, ctrlY, baseX + halfW, 256);
    ctx.closePath();
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = Math.min(8, maxAniso);
  return map;
}

function createRockTextures(maxAniso: number): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const [c, ctx] = makeCanvas(256, 256);
  const [b, bctx] = makeCanvas(256, 256);
  const rng = seeded(3308);

  ctx.fillStyle = '#c4c2be';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 650; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const r = 1.5 + rng() * 7.5;
    const v = Math.floor(110 + rng() * 120);
    ctx.fillStyle = `rgba(${v},${v},${v - 4},0.34)`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.4, r * 0.7, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
    ctx.fill();

    const bv = Math.floor(30 + rng() * 195);
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();
  }

  ctx.strokeStyle = 'rgba(42,40,38,0.28)';
  bctx.strokeStyle = 'rgba(22,22,22,0.42)';
  for (let i = 0; i < 24; i++) {
    const x0 = rng() * 256;
    const y0 = rng() * 256;
    ctx.lineWidth = 0.8 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + (rng() - 0.5) * 70, y0 + (rng() - 0.5) * 28);
    ctx.stroke();
    bctx.lineWidth = ctx.lineWidth;
    bctx.beginPath();
    bctx.moveTo(x0, y0);
    bctx.lineTo(x0 + (rng() - 0.5) * 70, y0 + (rng() - 0.5) * 28);
    bctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(8, maxAniso);

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = Math.min(4, maxAniso);

  return [map, bump];
}

function loadCutoutTex(
  loader: THREE.TextureLoader,
  url: string,
  maxAniso: number,
  onReady?: () => void
): THREE.Texture {
  const tex = loader.load(url, () => {
    tex.needsUpdate = true;
    onReady?.();
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

export function createFoliageTextures(
  maxAniso: number,
  onTextureReady?: () => void,
  onAllReady?: () => void
): FoliageTextureSet {
  const [barkMap, barkBump] = createBarkTextures(maxAniso);
  const grassTuftMap = createGrassTuftTexture(maxAniso);
  const [rockMap, rockBump] = createRockTextures(maxAniso);

  const loader = new THREE.TextureLoader();
  let remaining = 6;
  const handleReady = () => {
    onTextureReady?.();
    remaining -= 1;
    if (remaining <= 0) {
      onAllReady?.();
    }
  };
  const pineTreeMap = loadCutoutTex(loader, pineTreeUrl, maxAniso, handleReady);
  const oakTreeMap = loadCutoutTex(loader, oakTreeUrl, maxAniso, handleReady);
  const autumnTreeMap = loadCutoutTex(loader, autumnTreeUrl, maxAniso, handleReady);
  const pineBoughMap = loadCutoutTex(loader, pineBoughUrl, maxAniso, handleReady);
  const oakBranchMap = loadCutoutTex(loader, oakBranchUrl, maxAniso, handleReady);
  const bushShrubMap = loadCutoutTex(loader, bushShrubUrl, maxAniso, handleReady);

  return {
    barkMap,
    barkBump,
    grassTuftMap,
    rockMap,
    rockBump,
    pineTreeMap,
    oakTreeMap,
    autumnTreeMap,
    pineBoughMap,
    oakBranchMap,
    bushShrubMap,
    dispose: () => {
      barkMap.dispose();
      barkBump.dispose();
      grassTuftMap.dispose();
      rockMap.dispose();
      rockBump.dispose();
      pineTreeMap.dispose();
      oakTreeMap.dispose();
      autumnTreeMap.dispose();
      pineBoughMap.dispose();
      oakBranchMap.dispose();
      bushShrubMap.dispose();
    },
  };
}
