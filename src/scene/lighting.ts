import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

export type LightingMood = 'golden' | 'overcast' | 'dusk';

interface MoodConfig {
  elevationDeg: number;
  azimuthDeg: number;
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fogColor: number;
  fogDensity: number;
  exposure: number;
  environmentIntensity: number;
  rimColor: number;
  rimIntensity: number;
}

const MOOD_CONFIGS: Record<LightingMood, MoodConfig> = {
  golden: {
    elevationDeg: 11.2,
    azimuthDeg: -120,
    turbidity: 6.2,
    rayleigh: 2.55,
    mieCoefficient: 0.0055,
    mieDirectionalG: 0.84,
    sunColor: 0xffd29a,
    sunIntensity: 3.35,
    hemiSky: 0x8fb6e6,
    hemiGround: 0x5c4a32,
    hemiIntensity: 0.96,
    fogColor: 0xd8cab6,
    fogDensity: 0.00072,
    exposure: 0.86,
    environmentIntensity: 0.82,
    rimColor: 0x9ec0e8,
    rimIntensity: 0.58,
  },
  overcast: {
    elevationDeg: 48,
    azimuthDeg: -40,
    turbidity: 13.5,
    rayleigh: 0.95,
    mieCoefficient: 0.016,
    mieDirectionalG: 0.72,
    sunColor: 0xf6f8fc,
    sunIntensity: 1.8,
    hemiSky: 0xcfd9e5,
    hemiGround: 0x585e50,
    hemiIntensity: 1.48,
    fogColor: 0xcbd2da,
    fogDensity: 0.00078,
    exposure: 0.95,
    environmentIntensity: 0.88,
    rimColor: 0xdbe3ed,
    rimIntensity: 0.48,
  },
  dusk: {
    elevationDeg: 1.8,
    azimuthDeg: -135,
    turbidity: 11.5,
    rayleigh: 3.85,
    mieCoefficient: 0.009,
    mieDirectionalG: 0.88,
    sunColor: 0xff7d42,
    sunIntensity: 1.75,
    hemiSky: 0x334d7a,
    hemiGround: 0x1b1718,
    hemiIntensity: 0.54,
    fogColor: 0x29324b,
    fogDensity: 0.00095,
    exposure: 0.94,
    environmentIntensity: 0.28,
    rimColor: 0x5877b4,
    rimIntensity: 0.46,
  },
};

export interface LightingRig {
  sky: Sky;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  applyMood: (mood: LightingMood) => void;
  dispose: () => void;
}

/**
 * Sets up a procedural atmospheric sky dome paired with warm/cool 3-point outdoor lighting
 * and horizon-matched exponential fog so distant mountain silhouettes fade naturally.
 */
export function createLightingRig(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): LightingRig {
  const sky = new Sky();
  sky.scale.setScalar(6500);
  scene.add(sky);

  const sunLight = new THREE.DirectionalLight(0xffd098, 3.1);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  const shadowSize = 310;
  sunLight.shadow.camera.left = -shadowSize;
  sunLight.shadow.camera.right = shadowSize;
  sunLight.shadow.camera.top = shadowSize;
  sunLight.shadow.camera.bottom = -shadowSize;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 900;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.05;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0x8cb4e4, 0x5c4a32, 1.05);
  scene.add(hemiLight);

  // Subtle cool backlight opposite sun to separate hills and road camber
  const rimLight = new THREE.DirectionalLight(0x9ec0e8, 0.55);
  scene.add(rimLight);

  const sunVec = new THREE.Vector3();

  const applyMood = (mood: LightingMood) => {
    const cfg = MOOD_CONFIGS[mood];
    const uniforms = sky.material.uniforms;
    uniforms['rayleigh'].value = cfg.rayleigh;
    uniforms['mieCoefficient'].value = cfg.mieCoefficient * (cfg.turbidity / 2);
    uniforms['mieDirectionalG'].value = cfg.mieDirectionalG;

    const phi = THREE.MathUtils.degToRad(90 - cfg.elevationDeg);
    const theta = THREE.MathUtils.degToRad(cfg.azimuthDeg);
    sunVec.setFromSphericalCoords(1, phi, theta);
    uniforms['sunPosition'].value.copy(sunVec);

    sunLight.position.copy(sunVec).multiplyScalar(380);
    sunLight.color.setHex(cfg.sunColor);
    sunLight.intensity = cfg.sunIntensity;

    rimLight.position.set(-sunVec.x * 260, 120, -sunVec.z * 260);
    rimLight.color.setHex(cfg.rimColor);
    rimLight.intensity = cfg.rimIntensity;

    hemiLight.color.setHex(cfg.hemiSky);
    hemiLight.groundColor.setHex(cfg.hemiGround);
    hemiLight.intensity = cfg.hemiIntensity;

    scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);
    scene.background = new THREE.Color(cfg.fogColor);
    scene.environmentIntensity = cfg.environmentIntensity;
    renderer.toneMappingExposure = cfg.exposure;
  };

  applyMood('golden');

  return {
    sky,
    sunLight,
    hemiLight,
    rimLight,
    applyMood,
    dispose: () => {
      sky.geometry.dispose();
      sky.material.dispose();
    },
  };
}
