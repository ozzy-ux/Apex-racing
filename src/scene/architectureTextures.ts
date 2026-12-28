import * as THREE from 'three';
import { drawTileWithBleed, type AtlasUvRect } from './atlas';

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finishTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  aniso: number,
  wrapS: THREE.Wrapping = THREE.RepeatWrapping,
  wrapT: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = wrapS;
  t.wrapT = wrapT;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

export interface ArchSignageRects {
  gantryBanner: AtlasUvRect;
  bridgeFascia: AtlasUvRect;
  raceControlSign: AtlasUvRect;
  garageHeaders: AtlasUvRect[];
}

export interface ArchTextureSet {
  concretePanelMap: THREE.CanvasTexture;
  concretePanelBump: THREE.CanvasTexture;
  claddingMap: THREE.CanvasTexture;
  claddingBump: THREE.CanvasTexture;
  shutterMap: THREE.CanvasTexture;
  shutterBump: THREE.CanvasTexture;
  signageAtlasMap: THREE.CanvasTexture;
  signageRects: ArchSignageRects;
  corrugatedRoofMap: THREE.CanvasTexture;
  corrugatedRoofBump: THREE.CanvasTexture;
  glassGridMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createArchTextures(maxAnisotropy: number): ArchTextureSet {
  const aniso = Math.max(1, Math.min(maxAnisotropy, 16));

  // 1. ARCHITECTURAL PRECAST CONCRETE PANELS (512x512)
  const [cpC, cpCtx] = makeCanvas(512, 512);
  const [cpB, cpBCtx] = makeCanvas(512, 512);
  const rngC = createRng(1024);
  cpCtx.fillStyle = '#c8c6be';
  cpCtx.fillRect(0, 0, 512, 512);
  cpBCtx.fillStyle = '#909090';
  cpBCtx.fillRect(0, 0, 512, 512);

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 2; col++) {
      const shade = Math.round(190 + (rngC() - 0.5) * 18);
      cpCtx.fillStyle = `rgb(${shade},${shade - 2},${shade - 7})`;
      cpCtx.fillRect(col * 256 + 3, row * 128 + 3, 250, 122);
      // Formwork tie holes
      cpCtx.fillStyle = 'rgba(65,62,58,0.45)';
      for (const hx of [col * 256 + 42, col * 256 + 214]) {
        cpCtx.beginPath();
        cpCtx.arc(hx, row * 128 + 64, 3.2, 0, Math.PI * 2);
        cpCtx.fill();
      }
      cpBCtx.strokeStyle = '#383838';
      cpBCtx.lineWidth = 4;
      cpBCtx.strokeRect(col * 256 + 1, row * 128 + 1, 254, 126);
    }
  }
  for (let i = 0; i < 1600; i++) {
    const x = rngC() * 512;
    const y = rngC() * 512;
    cpCtx.fillStyle = `rgba(90,88,80,${(0.05 + rngC() * 0.1).toFixed(2)})`;
    cpCtx.fillRect(x, y, 2 + rngC() * 5, 2 + rngC() * 5);
  }

  // 2. DARK GRAPHITE RIBBED ARCHITECTURAL CLADDING (256x256)
  const [clC, clCtx] = makeCanvas(256, 256);
  const [clB, clBCtx] = makeCanvas(256, 256);
  for (let x = 0; x < 256; x++) {
    const wave = Math.sin((x / 256) * Math.PI * 2 * 8);
    const v = Math.round(46 + wave * 11);
    clCtx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    clCtx.fillRect(x, 0, 1, 256);
    const bv = Math.round(128 + wave * 90);
    clBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    clBCtx.fillRect(x, 0, 1, 256);
  }
  clCtx.fillStyle = 'rgba(0,0,0,0.35)';
  clCtx.fillRect(0, 126, 256, 3);

  // 3. GARAGE ROLLER SHUTTER DOOR (256x256)
  const [shC, shCtx] = makeCanvas(256, 256);
  const [shB, shBCtx] = makeCanvas(256, 256);
  shCtx.fillStyle = '#393e46';
  shCtx.fillRect(0, 0, 256, 256);
  shBCtx.fillStyle = '#909090';
  shBCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    shCtx.fillStyle = y % 32 === 0 ? '#424852' : '#353a42';
    shCtx.fillRect(0, y, 256, 13);
    shCtx.fillStyle = '#1f2228';
    shCtx.fillRect(0, y + 13, 256, 3);
    shBCtx.fillStyle = '#d4d4d4';
    shBCtx.fillRect(0, y + 2, 256, 10);
    shBCtx.fillStyle = '#383838';
    shBCtx.fillRect(0, y + 13, 256, 3);
  }
  // Bottom rubber weather seal
  shCtx.fillStyle = '#15171b';
  shCtx.fillRect(0, 240, 256, 16);

  // 4. START / FINISH GANTRY BANNER (1024x192)
  const [gbC, gbCtx] = makeCanvas(1024, 192);
  gbCtx.fillStyle = '#12151b';
  gbCtx.fillRect(0, 0, 1024, 192);
  // Subtle diagonal carbon accents on flanks
  gbCtx.fillStyle = '#c8342a';
  gbCtx.beginPath();
  gbCtx.moveTo(0, 0);
  gbCtx.lineTo(130, 0);
  gbCtx.lineTo(82, 192);
  gbCtx.lineTo(0, 192);
  gbCtx.closePath();
  gbCtx.fill();
  gbCtx.beginPath();
  gbCtx.moveTo(894, 192);
  gbCtx.lineTo(1024, 192);
  gbCtx.lineTo(1024, 0);
  gbCtx.lineTo(942, 0);
  gbCtx.closePath();
  gbCtx.fill();
  // Crisp checkered mini tab
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      gbCtx.fillStyle = (r + c) % 2 === 0 ? '#eae8e0' : '#12151b';
      gbCtx.fillRect(148 + c * 16, 64 + r * 16, 16, 16);
      gbCtx.fillRect(828 + c * 16, 64 + r * 16, 16, 16);
    }
  }
  gbCtx.fillStyle = '#f2f0e8';
  gbCtx.font = '700 66px "Space Grotesk", Arial, sans-serif';
  gbCtx.textAlign = 'center';
  gbCtx.textBaseline = 'middle';
  gbCtx.fillText('APEX VALLEY', 512, 82);
  gbCtx.fillStyle = '#c8cfd8';
  gbCtx.font = '600 26px "JetBrains Mono", monospace';
  gbCtx.fillText('INTERNATIONAL CIRCUIT  ·  1.36 KM', 512, 138);

  // 5. RACE CONTROL TOWER SIGN (512x128)
  const [rcC, rcCtx] = makeCanvas(512, 128);
  rcCtx.fillStyle = '#151921';
  rcCtx.fillRect(0, 0, 512, 128);
  rcCtx.fillStyle = '#d13d30';
  rcCtx.fillRect(0, 114, 512, 14);
  rcCtx.fillStyle = '#f4f2ec';
  rcCtx.font = '700 48px "Space Grotesk", Arial, sans-serif';
  rcCtx.textAlign = 'center';
  rcCtx.textBaseline = 'middle';
  rcCtx.fillText('RACE CONTROL', 256, 62);

  // 6. INDIVIDUAL GARAGE BAY HEADER SIGN PLATES (6 crisp original team liveries)
  const teamDefs = [
    { num: '01–02', name: 'VORTEX GP', accent: '#d9452f' },
    { num: '03–04', name: 'KRONOS AERO', accent: '#2f6dc9' },
    { num: '05–06', name: 'NORDIC RACING', accent: '#2f9e6b' },
    { num: '07–08', name: 'SOLARIS MOTOR', accent: '#d99e28' },
    { num: '09–10', name: 'VALKYRIE ENG', accent: '#6b7c93' },
    { num: '11–12', name: 'ALPINE WORKS', accent: '#a84432' },
  ];
  const garageHeaderCanvases = teamDefs.map((team) => {
    const [tc, tCtx] = makeCanvas(512, 96);
    tCtx.fillStyle = '#14171d';
    tCtx.fillRect(0, 0, 512, 96);
    tCtx.fillStyle = team.accent;
    tCtx.fillRect(0, 0, 22, 96);
    tCtx.fillRect(0, 84, 512, 12);
    tCtx.fillStyle = '#f2f0ea';
    tCtx.font = '700 34px "Space Grotesk", Arial, sans-serif';
    tCtx.textAlign = 'left';
    tCtx.textBaseline = 'middle';
    tCtx.fillText(team.name, 42, 46);
    tCtx.fillStyle = '#9aa3b2';
    tCtx.font = '600 22px "JetBrains Mono", monospace';
    tCtx.textAlign = 'right';
    tCtx.fillText(`BAY ${team.num}`, 488, 46);
    return tc;
  });

  // 7. CORRUGATED GRANDSTAND ROOF METAL (256x256)
  const [rfC, rfCtx] = makeCanvas(256, 256);
  const [rfB, rfBCtx] = makeCanvas(256, 256);
  for (let x = 0; x < 256; x++) {
    const w = Math.sin((x / 256) * Math.PI * 2 * 16);
    const l = Math.round(212 + w * 18);
    rfCtx.fillStyle = `rgb(${l},${l + 2},${l + 5})`;
    rfCtx.fillRect(x, 0, 1, 256);
    const bv = Math.round(128 + w * 100);
    rfBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    rfBCtx.fillRect(x, 0, 1, 256);
  }
  rfCtx.fillStyle = 'rgba(70,76,86,0.22)';
  rfCtx.fillRect(0, 125, 256, 4);

  // 8. CROSSOVER BRIDGE FASCIA (1024x160)
  const [bfC, bfCtx] = makeCanvas(1024, 160);
  bfCtx.fillStyle = '#ecebe4';
  bfCtx.fillRect(0, 0, 1024, 160);
  bfCtx.fillStyle = '#181c24';
  bfCtx.fillRect(0, 0, 1024, 22);
  bfCtx.fillRect(0, 138, 1024, 22);
  bfCtx.fillStyle = '#c8342a';
  bfCtx.fillRect(0, 22, 1024, 14);
  bfCtx.fillStyle = '#14171d';
  bfCtx.font = '700 58px "Space Grotesk", Arial, sans-serif';
  bfCtx.textAlign = 'center';
  bfCtx.textBaseline = 'middle';
  bfCtx.fillText('APEX MOTORSPORT BRIDGE', 512, 86);

  // 9. GLASS MULLION GRID (256x256 tinted reflective hospitality windows)
  const [glC, glCtx] = makeCanvas(256, 256);
  const grad = glCtx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3a556e');
  grad.addColorStop(0.55, '#1d2d3d');
  grad.addColorStop(1, '#101820');
  glCtx.fillStyle = grad;
  glCtx.fillRect(0, 0, 256, 256);
  glCtx.strokeStyle = '#0c1016';
  glCtx.lineWidth = 10;
  glCtx.strokeRect(5, 5, 246, 246);
  glCtx.beginPath();
  glCtx.moveTo(128, 0);
  glCtx.lineTo(128, 256);
  glCtx.stroke();

  // Pack all 9 architectural signage plates into one 1024x1024 POT atlas with 8px bleed gutters
  const pad = 8;
  const atlasSize = 1024;
  const [sgC, sgCtx] = makeCanvas(atlasSize, atlasSize);
  sgCtx.fillStyle = '#14171d';
  sgCtx.fillRect(0, 0, atlasSize, atlasSize);
  const fitTile = (src: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement => {
    const [out, octx] = makeCanvas(w, h);
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(src, 0, 0, w, h);
    return out;
  };
  const signageRects: ArchSignageRects = {
    gantryBanner: drawTileWithBleed(
      sgCtx,
      fitTile(gbC, 1024 - pad * 2, 192 - pad * 2),
      pad,
      pad,
      pad,
      atlasSize,
      atlasSize
    ),
    bridgeFascia: drawTileWithBleed(
      sgCtx,
      fitTile(bfC, 1024 - pad * 2, 160 - pad * 2),
      pad,
      192 + pad,
      pad,
      atlasSize,
      atlasSize
    ),
    raceControlSign: drawTileWithBleed(
      sgCtx,
      fitTile(rcC, 512 - pad * 2, 128 - pad * 2),
      pad,
      352 + pad,
      pad,
      atlasSize,
      atlasSize
    ),
    garageHeaders: garageHeaderCanvases.map((hc, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      return drawTileWithBleed(
        sgCtx,
        fitTile(hc, 512 - pad * 2, 96 - pad * 2),
        col * 512 + pad,
        480 + row * 96 + pad,
        pad,
        atlasSize,
        atlasSize
      );
    }),
  };
  const signageAtlasMap = finishTex(
    sgC,
    true,
    aniso,
    THREE.ClampToEdgeWrapping,
    THREE.ClampToEdgeWrapping
  );

  const concretePanelMap = finishTex(cpC, true, aniso);
  const concretePanelBump = finishTex(cpB, false, aniso);
  const claddingMap = finishTex(clC, true, aniso);
  const claddingBump = finishTex(clB, false, aniso);
  const shutterMap = finishTex(shC, true, aniso, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  const shutterBump = finishTex(shB, false, aniso, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  const corrugatedRoofMap = finishTex(rfC, true, aniso);
  const corrugatedRoofBump = finishTex(rfB, false, aniso);
  const glassGridMap = finishTex(glC, true, aniso);

  const list = [
    concretePanelMap,
    concretePanelBump,
    claddingMap,
    claddingBump,
    shutterMap,
    shutterBump,
    signageAtlasMap,
    corrugatedRoofMap,
    corrugatedRoofBump,
    glassGridMap,
  ];

  return {
    concretePanelMap,
    concretePanelBump,
    claddingMap,
    claddingBump,
    shutterMap,
    shutterBump,
    signageAtlasMap,
    signageRects,
    corrugatedRoofMap,
    corrugatedRoofBump,
    glassGridMap,
    dispose: () => list.forEach((t) => t.dispose()),
  };
}
