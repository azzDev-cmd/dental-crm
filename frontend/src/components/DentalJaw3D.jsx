import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RotateCcw } from 'lucide-react';

// FDI quadrants ordered from midline (1) to back wisdom tooth (8)
const JAW_ARCHES = [
  { jaw: 'upper', side: 'right', signX: -1, dirY: 1, numbers: [11, 12, 13, 14, 15, 16, 17, 18] },
  { jaw: 'upper', side: 'left', signX: 1, dirY: 1, numbers: [21, 22, 23, 24, 25, 26, 27, 28] },
  { jaw: 'lower', side: 'right', signX: -1, dirY: -1, numbers: [41, 42, 43, 44, 45, 46, 47, 48] },
  { jaw: 'lower', side: 'left', signX: 1, dirY: -1, numbers: [31, 32, 33, 34, 35, 36, 37, 38] },
];

// Realistic anatomical crown & root dimensions by tooth position (1..8)
const TOOTH_SPECS = {
  1: { w: 0.36, h: 0.45, d: 0.24, roots: 1, rootLen: 0.46, type: 'incisor' },
  2: { w: 0.29, h: 0.41, d: 0.22, roots: 1, rootLen: 0.44, type: 'incisor' },
  3: { w: 0.32, h: 0.46, d: 0.27, roots: 1, rootLen: 0.50, type: 'canine' },
  4: { w: 0.31, h: 0.39, d: 0.33, roots: 2, rootLen: 0.45, type: 'premolar' },
  5: { w: 0.31, h: 0.38, d: 0.34, roots: 1, rootLen: 0.45, type: 'premolar' },
  6: { w: 0.43, h: 0.37, d: 0.42, roots: 3, rootLen: 0.47, type: 'molar' },
  7: { w: 0.40, h: 0.35, d: 0.40, roots: 3, rootLen: 0.45, type: 'molar' },
  8: { w: 0.36, h: 0.33, d: 0.37, roots: 2, rootLen: 0.41, type: 'molar' },
};

const STATUS_COLORS = {
  healthy: { crown: 0xfbf9f4, emissive: 0x000000, roughness: 0.13, metalness: 0.02 },
  caries: { crown: 0xfca5a5, emissive: 0x7f1d1d, roughness: 0.36, metalness: 0.02 },
  filling: { crown: 0x93c5fd, emissive: 0x1e3a8a, roughness: 0.16, metalness: 0.08 },
  crown: { crown: 0xddd6fe, emissive: 0x4c1d95, roughness: 0.12, metalness: 0.2 },
  implant: { crown: 0x99f6e4, emissive: 0x115e59, roughness: 0.12, metalness: 0.14 },
  missing: { crown: 0xcbd5e1, emissive: 0x000000, roughness: 0.5, metalness: 0.0 },
};

const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 0.25, 5.85);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, 0, 0.2);

/**
 * Generates a subtle procedural gingival stippling bump/color canvas texture
 * so the gums look like realistic living tissue instead of smooth plastic.
 */
function createGumTextures() {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext('2d');

  // Rich natural coral-rose gingiva gradient (calibrated for RoomEnvironment lighting)
  const grad = cctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, '#d65d63');
  grad.addColorStop(0.35, '#c44850');
  grad.addColorStop(0.7, '#b03841');
  grad.addColorStop(1.0, '#9c2d36');
  cctx.fillStyle = grad;
  cctx.fillRect(0, 0, size, size);

  // Organic micro-stippling ("orange peel" healthy gingiva texture)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 1600; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 1.9;
    const shade = rand() > 0.5 ? 'rgba(255,215,218,0.08)' : 'rgba(170,50,60,0.07)';
    cctx.fillStyle = shade;
    cctx.beginPath();
    cctx.arc(x, y, r, 0, Math.PI * 2);
    cctx.fill();

    const bShade = rand() > 0.5 ? 'rgba(220,220,220,0.22)' : 'rgba(60,60,60,0.22)';
    bctx.fillStyle = bShade;
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.repeat.set(3, 1);

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.repeat.set(4, 2);

  return { colorTex, bumpTex };
}

/**
 * Sculpts an anatomically accurate tooth crown using a superellipsoid / squircle cross-section:
 * - Incisors: flat chisel-like incisal edge with gently rounded corners (not pointy!)
 * - Canines: natural gentle pentagonal cusp (not a sharp fang!)
 * - Premolars & Molars: broad squircle occlusal table with subtle cusps & central groove
 * Also applies subtle cervical-to-incisal vertex color gradient for lifelike enamel translucency.
 */
function createCrownGeometry(spec, dirY, isLowerIncisor) {
  const w = isLowerIncisor ? spec.w * 0.74 : spec.w;
  const h = isLowerIncisor ? spec.h * 0.88 : spec.h;
  const d = isLowerIncisor ? spec.d * 0.86 : spec.d;

  // Build from a subdivided unit box normalized into a squircle-cylinder for crisp anatomical edges
  const geo = new THREE.BoxGeometry(1, 1, 1, 14, 16, 10);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    // v.x, v.y, v.z in [-0.5, 0.5]
    // t = 0 at biting edge (incisal/occlusal), t = 1 at cervical gum neck
    const t = v.y + 0.5;

    // Convert square (x, z) into a smooth rounded squircle
    const nx = v.x * 2; // [-1, 1]
    const nz = v.z * 2; // [-1, 1]
    const p = spec.type === 'incisor' ? 3.0 : spec.type === 'molar' ? 3.4 : 2.5;
    const norm = Math.pow(Math.pow(Math.abs(nx), p) + Math.pow(Math.abs(nz), p), 1 / p);
    const radialScale = norm > 0.0001 ? Math.min(1, norm) / Math.max(norm, Math.hypot(nx, nz) * 0.82) : 1;

    let rx = v.x * radialScale;
    let rz = v.z * radialScale;
    let ry = t; // 0..1

    // Soft bevel at the biting edge (t -> 0) and cervical collar (t -> 1)
    const edgeRound = t < 0.12 ? 0.92 + 0.08 * Math.sin((t / 0.12) * (Math.PI / 2)) : 1;
    const neckRound = t > 0.84 ? 0.86 + 0.14 * Math.cos(((t - 0.84) / 0.16) * (Math.PI / 2)) : 1;

    let sx = w * edgeRound * neckRound;
    let sz = d * neckRound;
    let sy = h;

    if (spec.type === 'incisor') {
      // Slightly wider near biting edge, gently tapering toward gumline (classic trapezoidal incisor)
      sx *= 0.86 + 0.14 * (1 - t * 0.85);
      // Thin crisp chisel edge at t=0, fuller cingulum near gum neck (t=0.75)
      sz *= 0.34 + 0.66 * Math.pow(t, 0.55);
      // Subtle convex labial face (+z) and slight lingual concavity (-z)
      if (rz > 0) {
        rz += (1 - rx * rx * 3.2) * 0.045 * Math.sin(t * Math.PI);
      } else if (t < 0.72) {
        rz += (1 - rx * rx * 2.5) * 0.04 * Math.sin((t / 0.72) * Math.PI);
      }
      // Very gentle incisal edge corner rounding (flat center, softly rounded sides)
      if (t < 0.1) {
        ry += Math.pow(Math.abs(rx) * 2, 3.2) * 0.055 * (1 - t / 0.1);
      }
    } else if (spec.type === 'canine') {
      // Natural gentle pentagonal canine (softly angled tip, never vampire-sharp)
      sx *= 0.84 + 0.16 * Math.sin(t * Math.PI * 0.85 + 0.25);
      sz *= 0.46 + 0.54 * Math.pow(t, 0.55);
      if (t < 0.22) {
        const slope = Math.abs(rx) * 2; // 0 at center, 1 at sides
        ry += slope * 0.11 * (1 - t / 0.22);
      }
      if (rz > 0) {
        // Subtle labial vertical ridge
        rz += (1 - Math.abs(rx) * 1.6) * 0.05 * Math.sin(t * Math.PI);
      }
    } else if (spec.type === 'premolar') {
      sx *= 0.86 + 0.14 * Math.sin(t * Math.PI);
      sz *= 0.86 + 0.14 * Math.sin(t * Math.PI);
      if (t < 0.24) {
        // Buccal (+z) and lingual (-z) twin cusps with central groove
        const groove = Math.exp(-rz * rz * 16) * 0.11 * (1 - t / 0.24);
        ry += groove;
      }
    } else {
      // Molar: broad occlusal table with 4 anatomical cusps and central developmental pit
      sx *= 0.9 + 0.1 * Math.sin(t * Math.PI);
      sz *= 0.9 + 0.1 * Math.sin(t * Math.PI);
      if (t < 0.26) {
        const crossGroove =
          (Math.exp(-rx * rx * 18) * 0.08 + Math.exp(-rz * rz * 18) * 0.08) * (1 - t / 0.26);
        ry += crossGroove;
      }
    }

    // Place cervical neck at y = 0, biting edge at y = -dirY * h (slightly tucked into gum at +0.04)
    const localY = (ry - 0.94) * sy * dirY;
    pos.setXYZ(i, rx * sx, localY, rz * sz);

    // Subtle natural enamel gradient: warm ivory near gum neck (t=1) -> bright pearly white at tip (t=0)
    const warmth = Math.pow(t, 1.35);
    const cr = 1.0 - warmth * 0.025;
    const cg = 0.995 - warmth * 0.05;
    const cb = 0.985 - warmth * 0.105;
    colors[i * 3] = cr;
    colors[i * 3 + 1] = cg;
    colors[i * 3 + 2] = cb;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a smooth tapered anatomical root mesh extending from y=0 into +dirY * rootLen.
 */
function createSingleRootGeometry(radiusTop, rootLen, dirY, curveX = 0, curveZ = 0) {
  const geo = new THREE.CylinderGeometry(radiusTop * 0.2, radiusTop, rootLen, 14, 14, false);
  geo.translate(0, rootLen / 2, 0);
  if (dirY < 0) {
    geo.scale(1, -1, 1);
  }

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const frac = Math.min(1, Math.abs(y) / Math.max(0.01, rootLen));
    const bulge = Math.sin(frac * Math.PI) * 0.07 + 1;
    const bend = frac * frac;
    pos.setXYZ(i, x * bulge + curveX * bend, y, z * bulge + curveZ * bend);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a 100% solid, watertight U-shaped anatomical gum arch using ExtrudeGeometry
 * with smooth rounded bevels and rounded retromolar ends (zero hollow ends or open shells).
 */
function createSolidGumArch(rx, rz, dirY) {
  const outerPad = 0.25;
  const innerPad = 0.23;
  const maxAngle = Math.PI * 0.61; // Extends smoothly behind wisdom teeth (18/28/38/48)
  const steps = 40;

  const shape = new THREE.Shape();

  // Outer labial/buccal contour from right retromolar (-maxAngle) to left retromolar (+maxAngle)
  for (let i = 0; i <= steps; i += 1) {
    const theta = -maxAngle + (i / steps) * (maxAngle * 2);
    const x = Math.sin(theta) * (rx + outerPad);
    // In 2D shape space, Y maps to -Z after rotateX(-PI/2), so negate Z here
    const y = -(Math.cos(theta) * (rz + outerPad) - 0.18);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }

  // Smooth rounded left retromolar end cap
  const leftEndOuterX = Math.sin(maxAngle) * (rx + outerPad);
  const leftEndOuterY = -(Math.cos(maxAngle) * (rz + outerPad) - 0.18);
  const leftEndInnerX = Math.sin(maxAngle) * (rx - innerPad);
  const leftEndInnerY = -(Math.cos(maxAngle) * (rz - innerPad) - 0.18);
  const leftMidX = (leftEndOuterX + leftEndInnerX) / 2;
  const leftMidY = (leftEndOuterY + leftEndInnerY) / 2;
  const leftBackOffset = 0.14;
  shape.quadraticCurveTo(
    leftMidX + Math.cos(maxAngle) * leftBackOffset,
    leftMidY + Math.sin(maxAngle) * leftBackOffset,
    leftEndInnerX,
    leftEndInnerY
  );

  // Inner palatal/lingual contour back from left (+maxAngle) to right (-maxAngle)
  for (let i = steps - 1; i >= 0; i -= 1) {
    const theta = -maxAngle + (i / steps) * (maxAngle * 2);
    const x = Math.sin(theta) * (rx - innerPad);
    const y = -(Math.cos(theta) * (rz - innerPad) - 0.18);
    shape.lineTo(x, y);
  }

  // Smooth rounded right retromolar end cap
  const rightEndOuterX = Math.sin(-maxAngle) * (rx + outerPad);
  const rightEndOuterY = -(Math.cos(-maxAngle) * (rz + outerPad) - 0.18);
  const rightEndInnerX = Math.sin(-maxAngle) * (rx - innerPad);
  const rightEndInnerY = -(Math.cos(-maxAngle) * (rz - innerPad) - 0.18);
  const rightMidX = (rightEndOuterX + rightEndInnerX) / 2;
  const rightMidY = (rightEndOuterY + rightEndInnerY) / 2;
  shape.quadraticCurveTo(
    rightMidX - Math.cos(maxAngle) * leftBackOffset,
    rightMidY + Math.sin(maxAngle) * leftBackOffset,
    rightEndOuterX,
    rightEndOuterY
  );
  shape.closePath();

  const extrudeDepth = 0.34;
  const bevelThickness = 0.11;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize: 0.06,
    bevelSegments: 5,
    curveSegments: 24,
  });

  // Rotate from XY plane into horizontal XZ jaw plane (+Z extrude becomes +Y height)
  geo.rotateX(-Math.PI / 2);

  // Shift so tooth-facing gum margin sits neatly around y = -0.02*dirY and extends into +dirY * 0.54
  if (dirY > 0) {
    geo.translate(0, bevelThickness - 0.02, 0);
  } else {
    geo.scale(1, -1, 1);
    geo.translate(0, -(bevelThickness - 0.02), 0);
    // Flip winding after negative Y scale so normals point outward
    const idx = geo.index;
    if (idx) {
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i + 1);
        const b = idx.getX(i + 2);
        idx.setX(i + 1, b);
        idx.setX(i + 2, a);
      }
    } else {
      const posAttr = geo.attributes.position;
      for (let i = 0; i < posAttr.count; i += 3) {
        const x1 = posAttr.getX(i + 1);
        const y1 = posAttr.getY(i + 1);
        const z1 = posAttr.getZ(i + 1);
        posAttr.setXYZ(i + 1, posAttr.getX(i + 2), posAttr.getY(i + 2), posAttr.getZ(i + 2));
        posAttr.setXYZ(i + 2, x1, y1, z1);
      }
    }
  }

  // Normalize UVs cleanly for organic gum texture tiling
  const posAttr = geo.attributes.position;
  const uvAttr = geo.attributes.uv;
  if (uvAttr) {
    for (let i = 0; i < posAttr.count; i += 1) {
      const px = posAttr.getX(i);
      const py = posAttr.getY(i);
      const pz = posAttr.getZ(i);
      const angle = Math.atan2(px, pz + 0.18);
      const u = (angle / (Math.PI * 1.25)) + 0.5;
      const v = Math.min(1, Math.max(0, Math.abs(py) / 0.56));
      uvAttr.setXY(i, u, v);
    }
    uvAttr.needsUpdate = true;
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Interactive 3D Anatomical Dental Jaw Viewer (32 FDI teeth + sculpted pink gums).
 * - Realistic pearly enamel reflections via RoomEnvironment + vertex-color translucency
 * - Smooth 360° damped OrbitControls rotation
 * - Tapping any tooth dims all other teeth & makes gums translucent to showcase its full root(s)
 */
export default function DentalJaw3D({
  teethMap = {},
  selectedTooth = null,
  onSelectTooth,
  t,
}) {
  const containerRef = useRef(null);
  const onSelectToothRef = useRef(onSelectTooth);
  const selectedToothRef = useRef(selectedTooth);
  const teethMapRef = useRef(teethMap);
  const cameraGoalRef = useRef({
    active: false,
    pos: DEFAULT_CAMERA_POS.clone(),
    target: DEFAULT_CAMERA_TARGET.clone(),
  });

  useEffect(() => {
    onSelectToothRef.current = onSelectTooth;
  }, [onSelectTooth]);

  useEffect(() => {
    selectedToothRef.current = selectedTooth;
  }, [selectedTooth]);

  useEffect(() => {
    teethMapRef.current = teethMap;
  }, [teethMap]);

  const handleResetView = () => {
    cameraGoalRef.current = {
      active: true,
      pos: DEFAULT_CAMERA_POS.clone(),
      target: DEFAULT_CAMERA_TARGET.clone(),
    };
    if (selectedToothRef.current) {
      onSelectToothRef.current?.(selectedToothRef.current);
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const width = container.clientWidth || 320;
    const height = container.clientHeight || 295;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 50);
    camera.position.copy(DEFAULT_CAMERA_POS);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Photorealistic studio reflections for glossy wet enamel & gums
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.72;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Soft balanced dental studio lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xc7dce2, 0.75);
    hemiLight.position.set(0, 6, 2);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffdf8, 1.05);
    keyLight.position.set(3.2, 4.8, 5.6);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe0f7ff, 0.5);
    fillLight.position.set(-4.2, 1.8, 4.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x99f6e4, 0.35);
    rimLight.position.set(0, -2.5, -5.0);
    scene.add(rimLight);

    // Smooth inertial OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(DEFAULT_CAMERA_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.rotateSpeed = 0.76;
    controls.enablePan = false;
    controls.minDistance = 2.8;
    controls.maxDistance = 8.4;
    controls.minPolarAngle = Math.PI * 0.2;
    controls.maxPolarAngle = Math.PI * 0.82;
    controls.update();

    const handleControlStart = () => {
      cameraGoalRef.current.active = false;
    };
    controls.addEventListener('start', handleControlStart);

    // Master jaw assembly (gently open anatomical posture like reference model)
    const jawRoot = new THREE.Group();
    scene.add(jawRoot);

    const upperJawGroup = new THREE.Group();
    upperJawGroup.position.set(0, 0.44, 0);
    upperJawGroup.rotation.x = -0.08;
    jawRoot.add(upperJawGroup);

    const lowerJawGroup = new THREE.Group();
    lowerJawGroup.position.set(0, -0.44, 0);
    lowerJawGroup.rotation.x = 0.11;
    jawRoot.add(lowerJawGroup);

    const { colorTex: gumColorTex, bumpTex: gumBumpTex } = createGumTextures();
    const gumMaterial = new THREE.MeshPhysicalMaterial({
      map: gumColorTex,
      bumpMap: gumBumpTex,
      bumpScale: 0.005,
      roughness: 0.36,
      metalness: 0.0,
      clearcoat: 0.38,
      clearcoatRoughness: 0.26,
      transparent: false,
      opacity: 1,
      depthWrite: true,
    });

    const geometriesToDispose = [];
    const materialsToDispose = [gumMaterial];
    const texturesToDispose = [gumColorTex, gumBumpTex];
    const toothEntries = new Map();
    const pickableMeshes = [];

    const upperGumGeo = createSolidGumArch(1.50, 1.84, 1);
    const lowerGumGeo = createSolidGumArch(1.38, 1.72, -1);
    geometriesToDispose.push(upperGumGeo, lowerGumGeo);

    const upperGumMesh = new THREE.Mesh(upperGumGeo, gumMaterial);
    upperJawGroup.add(upperGumMesh);

    const lowerGumMesh = new THREE.Mesh(lowerGumGeo, gumMaterial);
    lowerJawGroup.add(lowerGumMesh);

    // Place all 32 anatomical FDI teeth tightly aligned along upper & lower arches
    for (const arch of JAW_ARCHES) {
      const isUpper = arch.jaw === 'upper';
      const parentJaw = isUpper ? upperJawGroup : lowerJawGroup;
      const rx = isUpper ? 1.50 : 1.38;
      const rz = isUpper ? 1.84 : 1.72;

      const angularWeights = arch.numbers.map((num) => {
        const posInQuad = num % 10;
        const isLowerInc = !isUpper && (posInQuad === 1 || posInQuad === 2);
        return TOOTH_SPECS[posInQuad].w * (isLowerInc ? 0.78 : 1);
      });
      const totalWeight = angularWeights.reduce((acc, w) => acc + w, 0);
      let running = 0;

      arch.numbers.forEach((toothNumber, idx) => {
        const posInQuad = toothNumber % 10;
        const spec = TOOTH_SPECS[posInQuad];
        const halfW = angularWeights[idx] / 2;
        const frac = (running + halfW) / totalWeight;
        running += angularWeights[idx];

        const theta = frac * (Math.PI * 0.55) * arch.signX;
        const x = Math.sin(theta) * rx;
        const z = Math.cos(theta) * rz - 0.18;

        const outwardNormal = new THREE.Vector3(Math.sin(theta), 0, Math.cos(theta)).normalize();

        const toothGroup = new THREE.Group();
        toothGroup.position.set(x, 0, z);
        toothGroup.rotation.y = Math.atan2(outwardNormal.x, outwardNormal.z);
        // Subtle natural labial inclination on front incisors
        if (posInQuad <= 2) {
          toothGroup.rotation.x = isUpper ? -0.09 : 0.07;
        }
        parentJaw.add(toothGroup);

        const isLowerIncisor = !isUpper && (posInQuad === 1 || posInQuad === 2);

        const crownMat = new THREE.MeshPhysicalMaterial({
          color: STATUS_COLORS.healthy.crown,
          vertexColors: true,
          roughness: 0.13,
          metalness: 0.02,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
          reflectivity: 0.9,
          transparent: true,
          opacity: 1,
          depthWrite: true,
        });
        const rootMat = new THREE.MeshPhysicalMaterial({
          color: 0xeadbc0,
          roughness: 0.4,
          metalness: 0.04,
          clearcoat: 0.22,
          transparent: true,
          opacity: 1,
          depthWrite: true,
        });
        materialsToDispose.push(crownMat, rootMat);

        const crownGeo = createCrownGeometry(spec, arch.dirY, isLowerIncisor);
        geometriesToDispose.push(crownGeo);
        const crownMesh = new THREE.Mesh(crownGeo, crownMat);
        crownMesh.userData.toothNumber = toothNumber;
        toothGroup.add(crownMesh);
        pickableMeshes.push(crownMesh);

        // Anatomical root(s) tucked inside the gum arch
        const rootGroup = new THREE.Group();
        const rootCount = isUpper ? spec.roots : Math.min(2, spec.roots);
        if (rootCount === 1) {
          const rGeo = createSingleRootGeometry(
            spec.w * (isLowerIncisor ? 0.27 : 0.33),
            spec.rootLen,
            arch.dirY,
            arch.signX * 0.04,
            -0.05
          );
          geometriesToDispose.push(rGeo);
          const rMesh = new THREE.Mesh(rGeo, rootMat);
          rMesh.userData.toothNumber = toothNumber;
          rootGroup.add(rMesh);
          pickableMeshes.push(rMesh);
        } else if (rootCount === 2) {
          const spread = spec.w * 0.22;
          [-1, 1].forEach((s) => {
            const rGeo = createSingleRootGeometry(
              spec.w * 0.22,
              spec.rootLen,
              arch.dirY,
              s * 0.07,
              -0.04
            );
            geometriesToDispose.push(rGeo);
            const rMesh = new THREE.Mesh(rGeo, rootMat);
            rMesh.position.x = s * spread;
            rMesh.userData.toothNumber = toothNumber;
            rootGroup.add(rMesh);
            pickableMeshes.push(rMesh);
          });
        } else {
          const offsets = [
            { x: -spec.w * 0.22, z: 0.08, cx: -0.07, cz: 0.05 },
            { x: spec.w * 0.22, z: 0.08, cx: 0.07, cz: 0.05 },
            { x: 0, z: -0.11, cx: 0, cz: -0.09 },
          ];
          offsets.forEach((o) => {
            const rGeo = createSingleRootGeometry(spec.w * 0.2, spec.rootLen, arch.dirY, o.cx, o.cz);
            geometriesToDispose.push(rGeo);
            const rMesh = new THREE.Mesh(rGeo, rootMat);
            rMesh.position.set(o.x, 0, o.z);
            rMesh.userData.toothNumber = toothNumber;
            rootGroup.add(rMesh);
            pickableMeshes.push(rMesh);
          });
        }
        toothGroup.add(rootGroup);

        toothEntries.set(toothNumber, {
          toothNumber,
          group: toothGroup,
          crownMat,
          rootMat,
          basePos: toothGroup.position.clone(),
          outwardNormal,
          dirY: arch.dirY,
          currentLift: 0,
        });
      });
    }

    // Raycasting for clean tap selection vs drag rotation
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let downTime = 0;

    const handlePointerDown = (event) => {
      downX = event.clientX;
      downY = event.clientY;
      downTime = performance.now();
    };

    const handlePointerUp = (event) => {
      const dist = Math.hypot(event.clientX - downX, event.clientY - downY);
      const elapsed = performance.now() - downTime;
      if (dist > 8 || elapsed > 450) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(pickableMeshes, false);

      if (hits.length > 0) {
        const hitTooth = hits[0].object?.userData?.toothNumber;
        if (hitTooth) {
          try {
            window.Telegram?.WebApp?.HapticFeedback?.selectionChanged?.();
          } catch {
            // ignore haptic errors
          }
          onSelectToothRef.current?.(hitTooth);
        }
      } else if (selectedToothRef.current) {
        onSelectToothRef.current?.(selectedToothRef.current);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    let lastFocusedTooth = null;
    const worldPosTmp = new THREE.Vector3();
    const worldDirTmp = new THREE.Vector3();

    const triggerFocusCamera = (toothNumber) => {
      if (!toothNumber) {
        cameraGoalRef.current = {
          active: true,
          pos: DEFAULT_CAMERA_POS.clone(),
          target: DEFAULT_CAMERA_TARGET.clone(),
        };
        return;
      }
      const entry = toothEntries.get(toothNumber);
      if (!entry) return;

      entry.group.updateWorldMatrix(true, false);
      entry.group.getWorldPosition(worldPosTmp);
      const focusTarget = worldPosTmp.clone().add(new THREE.Vector3(0, entry.dirY * 0.15, 0));
      worldDirTmp
        .copy(entry.outwardNormal)
        .applyQuaternion(entry.group.parent.quaternion)
        .normalize();

      const focusPos = focusTarget
        .clone()
        .addScaledVector(worldDirTmp, 3.15)
        .add(new THREE.Vector3(0, entry.dirY * 0.42, 0));

      cameraGoalRef.current = {
        active: true,
        pos: focusPos,
        target: focusTarget,
      };
    };

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 10 || rect.height < 10) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      renderer.setSize(rect.width, rect.height);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    const crownTargetColor = new THREE.Color();
    const emissiveTargetColor = new THREE.Color();
    const rootTargetColor = new THREE.Color();
    const tealHighlight = new THREE.Color(0x0d9488);

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);

      const activeTooth = selectedToothRef.current;
      if (activeTooth !== lastFocusedTooth) {
        lastFocusedTooth = activeTooth;
        triggerFocusCamera(activeTooth);
      }

      // Smoothly transition gum transparency to reveal roots ONLY when a tooth is focused
      const targetGumOpacity = activeTooth ? 0.16 : 1.0;
      gumMaterial.opacity += (targetGumOpacity - gumMaterial.opacity) * 0.14;
      const gumNeedsAlpha = gumMaterial.opacity < 0.985;
      if (gumMaterial.transparent !== gumNeedsAlpha) {
        gumMaterial.transparent = gumNeedsAlpha;
        gumMaterial.needsUpdate = true;
      }
      gumMaterial.depthWrite = !gumNeedsAlpha;

      const map = teethMapRef.current || {};

      toothEntries.forEach((entry) => {
        const record = map[entry.toothNumber];
        const status = record?.status || 'healthy';
        const palette = STATUS_COLORS[status] || STATUS_COLORS.healthy;
        const isSelected = activeTooth === entry.toothNumber;
        const hasSelection = Boolean(activeTooth);

        crownTargetColor.setHex(palette.crown);
        entry.crownMat.color.lerp(crownTargetColor, 0.14);
        entry.crownMat.roughness += (palette.roughness - entry.crownMat.roughness) * 0.14;
        entry.crownMat.metalness += (palette.metalness - entry.crownMat.metalness) * 0.14;

        rootTargetColor.setHex(status === 'implant' ? 0x94a3b8 : 0xeadbc0);
        entry.rootMat.color.lerp(rootTargetColor, 0.14);
        entry.rootMat.metalness += ((status === 'implant' ? 0.8 : 0.04) - entry.rootMat.metalness) * 0.14;
        entry.rootMat.roughness += ((status === 'implant' ? 0.22 : 0.4) - entry.rootMat.roughness) * 0.14;

        const baseOpacity = status === 'missing' ? 0.24 : 1.0;
        const targetOpacity = !hasSelection
          ? baseOpacity
          : isSelected
            ? status === 'missing'
              ? 0.58
              : 1.0
            : 0.14;

        entry.crownMat.opacity += (targetOpacity - entry.crownMat.opacity) * 0.14;
        const crownNeedsAlpha = entry.crownMat.opacity < 0.985;
        if (entry.crownMat.transparent !== crownNeedsAlpha) {
          entry.crownMat.transparent = crownNeedsAlpha;
          entry.crownMat.needsUpdate = true;
        }
        entry.crownMat.depthWrite = !crownNeedsAlpha;

        entry.rootMat.opacity += (targetOpacity - entry.rootMat.opacity) * 0.14;
        const rootNeedsAlpha = entry.rootMat.opacity < 0.985;
        if (entry.rootMat.transparent !== rootNeedsAlpha) {
          entry.rootMat.transparent = rootNeedsAlpha;
          entry.rootMat.needsUpdate = true;
        }
        entry.rootMat.depthWrite = !rootNeedsAlpha;

        if (isSelected) {
          emissiveTargetColor.copy(tealHighlight);
          entry.crownMat.emissive.lerp(emissiveTargetColor, 0.15);
          entry.crownMat.emissiveIntensity += (0.22 - entry.crownMat.emissiveIntensity) * 0.15;
          entry.rootMat.emissive.lerp(emissiveTargetColor, 0.15);
          entry.rootMat.emissiveIntensity += (0.14 - entry.rootMat.emissiveIntensity) * 0.15;
        } else {
          emissiveTargetColor.setHex(palette.emissive);
          entry.crownMat.emissive.lerp(emissiveTargetColor, 0.15);
          const restEmissive = status === 'healthy' || status === 'missing' ? 0 : 0.12;
          entry.crownMat.emissiveIntensity += (restEmissive - entry.crownMat.emissiveIntensity) * 0.15;
          entry.rootMat.emissiveIntensity += (0 - entry.rootMat.emissiveIntensity) * 0.15;
        }

        const targetLift = isSelected ? 0.16 : 0;
        entry.currentLift += (targetLift - entry.currentLift) * 0.14;
        entry.group.position
          .copy(entry.basePos)
          .addScaledVector(entry.outwardNormal, entry.currentLift);
      });

      if (cameraGoalRef.current.active) {
        camera.position.lerp(cameraGoalRef.current.pos, 0.1);
        controls.target.lerp(cameraGoalRef.current.target, 0.12);
        if (
          camera.position.distanceTo(cameraGoalRef.current.pos) < 0.025 &&
          controls.target.distanceTo(cameraGoalRef.current.target) < 0.02
        ) {
          cameraGoalRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      controls.dispose();
      envRT.dispose();
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
      texturesToDispose.forEach((tex) => tex.dispose());
      renderer.dispose();
    };
  }, []);

  return (
    <div
      data-no-ptr="true"
      className="relative h-[290px] w-full overflow-hidden rounded-2xl border border-teal-200/70 bg-gradient-to-b from-teal-50/70 via-white/85 to-cyan-50/75 shadow-inner dark:border-teal-300/15 dark:from-[#071821] dark:via-[#0b222e] dark:to-[#07141c] sm:h-[320px]"
    >
      <div
        ref={containerRef}
        className="h-full w-full touch-none cursor-grab active:cursor-grabbing"
      />

      {/* Top-left subtle interaction hint or focused tooth pill */}
      <div className="pointer-events-none absolute left-2.5 top-2.5 z-10 flex items-center gap-1.5">
        <span className="rounded-full border border-white/80 bg-white/75 px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-xs backdrop-blur-md dark:border-white/15 dark:bg-slate-950/65 dark:text-slate-200">
          {selectedTooth
            ? t('selectedToothLabel', { number: selectedTooth })
            : t('tooth3dHint')}
        </span>
      </div>

      {/* Top-right reset camera button */}
      <button
        type="button"
        onClick={handleResetView}
        aria-label={t('tooth3dReset')}
        title={t('tooth3dReset')}
        className="absolute right-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/80 bg-white/80 text-slate-700 shadow-xs backdrop-blur-md transition hover:bg-white active:scale-95 dark:border-white/15 dark:bg-slate-950/70 dark:text-slate-200 dark:hover:bg-slate-900"
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
