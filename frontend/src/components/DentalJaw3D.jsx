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
  1: { w: 0.37, h: 0.46, d: 0.24, roots: 1, rootLen: 0.46, type: 'incisor' },
  2: { w: 0.30, h: 0.42, d: 0.22, roots: 1, rootLen: 0.44, type: 'incisor' },
  3: { w: 0.33, h: 0.47, d: 0.27, roots: 1, rootLen: 0.50, type: 'canine' },
  4: { w: 0.31, h: 0.39, d: 0.33, roots: 2, rootLen: 0.45, type: 'premolar' },
  5: { w: 0.31, h: 0.38, d: 0.34, roots: 1, rootLen: 0.45, type: 'premolar' },
  6: { w: 0.43, h: 0.37, d: 0.42, roots: 3, rootLen: 0.47, type: 'molar' },
  7: { w: 0.40, h: 0.35, d: 0.40, roots: 3, rootLen: 0.45, type: 'molar' },
  8: { w: 0.36, h: 0.33, d: 0.37, roots: 2, rootLen: 0.41, type: 'molar' },
};

const STATUS_COLORS = {
  healthy: { crown: 0xfbfaf7, emissive: 0x000000, roughness: 0.2, metalness: 0.01 },
  caries: { crown: 0xfca5a5, emissive: 0x7f1d1d, roughness: 0.38, metalness: 0.02 },
  filling: { crown: 0x93c5fd, emissive: 0x1e3a8a, roughness: 0.18, metalness: 0.08 },
  crown: { crown: 0xddd6fe, emissive: 0x4c1d95, roughness: 0.14, metalness: 0.2 },
  implant: { crown: 0x99f6e4, emissive: 0x115e59, roughness: 0.14, metalness: 0.14 },
  missing: { crown: 0xcbd5e1, emissive: 0x000000, roughness: 0.5, metalness: 0.0 },
};

const DEFAULT_CAMERA_POS = new THREE.Vector3(0.55, 0.25, 5.75);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, -0.02, 0.18);

/**
 * Sculpts a smooth, soft-edged anatomical tooth crown (reference Pixar/3D dental style):
 * - Rounded cervical arches that nestle seamlessly into the coral gums
 * - Flat-rounded incisors, gentle natural canines, multi-cusp molars
 */
function createCrownGeometry(spec, dirY, isLowerIncisor) {
  const w = isLowerIncisor ? spec.w * 0.74 : spec.w;
  const h = isLowerIncisor ? spec.h * 0.88 : spec.h;
  const d = isLowerIncisor ? spec.d * 0.86 : spec.d;

  const geo = new THREE.BoxGeometry(1, 1, 1, 8, 9, 6);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    const t = v.y + 0.5; // 0 = biting edge, 1 = gum neck

    const nx = v.x * 2;
    const nz = v.z * 2;
    const p = spec.type === 'incisor' ? 2.8 : spec.type === 'molar' ? 3.2 : 2.4;
    const norm = Math.pow(Math.pow(Math.abs(nx), p) + Math.pow(Math.abs(nz), p), 1 / p);
    const radialScale =
      norm > 0.0001 ? Math.min(1, norm) / Math.max(norm, Math.hypot(nx, nz) * 0.84) : 1;

    let rx = v.x * radialScale;
    let rz = v.z * radialScale;
    let ry = t;

    const edgeRound = t < 0.14 ? 0.9 + 0.1 * Math.sin((t / 0.14) * (Math.PI / 2)) : 1;
    // Softly arch the top gumline collar like the reference illustration
    const neckRound = t > 0.76 ? 0.8 + 0.2 * Math.cos(((t - 0.76) / 0.24) * (Math.PI / 2)) : 1;

    let sx = w * edgeRound * neckRound;
    let sz = d * neckRound;
    let sy = h;

    if (spec.type === 'incisor') {
      sx *= 0.86 + 0.14 * (1 - t * 0.8);
      sz *= 0.36 + 0.64 * Math.pow(t, 0.52);
      if (rz > 0) {
        rz += (1 - rx * rx * 3.0) * 0.055 * Math.sin(t * Math.PI);
      } else if (t < 0.72) {
        rz += (1 - rx * rx * 2.5) * 0.035 * Math.sin((t / 0.72) * Math.PI);
      }
      if (t < 0.12) {
        ry += Math.pow(Math.abs(rx) * 2, 2.8) * 0.06 * (1 - t / 0.12);
      }
    } else if (spec.type === 'canine') {
      sx *= 0.84 + 0.16 * Math.sin(t * Math.PI * 0.85 + 0.25);
      sz *= 0.46 + 0.54 * Math.pow(t, 0.52);
      if (t < 0.24) {
        const slope = Math.abs(rx) * 2;
        ry += slope * 0.12 * (1 - t / 0.24);
      }
      if (rz > 0) {
        rz += (1 - Math.abs(rx) * 1.5) * 0.055 * Math.sin(t * Math.PI);
      }
    } else if (spec.type === 'premolar') {
      sx *= 0.86 + 0.14 * Math.sin(t * Math.PI);
      sz *= 0.86 + 0.14 * Math.sin(t * Math.PI);
      if (t < 0.24) {
        const groove = Math.exp(-rz * rz * 16) * 0.11 * (1 - t / 0.24);
        ry += groove;
      }
    } else {
      sx *= 0.9 + 0.1 * Math.sin(t * Math.PI);
      sz *= 0.9 + 0.1 * Math.sin(t * Math.PI);
      if (t < 0.26) {
        const crossGroove =
          (Math.exp(-rx * rx * 18) * 0.08 + Math.exp(-rz * rz * 18) * 0.08) * (1 - t / 0.26);
        ry += crossGroove;
      }
    }

    const localY = (ry - 0.94) * sy * dirY;
    pos.setXYZ(i, rx * sx, localY, rz * sz);

    // Subtle warm ivory-to-pearl gradient
    const warmth = Math.pow(t, 1.4);
    colors[i * 3] = 1.0 - warmth * 0.018;
    colors[i * 3 + 1] = 0.996 - warmth * 0.036;
    colors[i * 3 + 2] = 0.99 - warmth * 0.075;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (dirY < 0) {
    flipGeometryWinding(geo);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth tapered anatomical root mesh extending from y=0 into +dirY * rootLen.
 */
function createSingleRootGeometry(radiusTop, rootLen, dirY, curveX = 0, curveZ = 0) {
  const geo = new THREE.CylinderGeometry(radiusTop * 0.2, radiusTop, rootLen, 8, 6, false);
  geo.translate(0, rootLen / 2, 0);
  if (dirY < 0) {
    geo.scale(1, -1, 1);
    flipGeometryWinding(geo);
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
 * Helper to flip triangle winding after a negative scale.
 */
function flipGeometryWinding(geo) {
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

/**
 * Generates a clean, smooth warm natural coral-pink gum gradient matching anatomical gums.
 */
function createOnboardingGumTexture() {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#d2736b');
  grad.addColorStop(0.45, '#c26058');
  grad.addColorStop(0.8, '#b04e47');
  grad.addColorStop(1.0, '#9b3f39');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Sleek, watertight, solid U-shaped gum arch tightly hugging every tooth neck.
 */
function createSolidJawBase(rx, rz, dirY) {
  const outerPad = 0.18;
  const innerPad = 0.18;
  const maxAngle = Math.PI * 0.61;
  const steps = 44;

  const shape = new THREE.Shape();

  // Outer horseshoe arch
  for (let i = 0; i <= steps; i += 1) {
    const theta = -maxAngle + (i / steps) * (maxAngle * 2);
    const x = Math.sin(theta) * (rx + outerPad);
    const y = -(Math.cos(theta) * (rz + outerPad) - 0.18);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }

  // Smooth rounded left end cap behind tooth 28/38
  const lOutX = Math.sin(maxAngle) * (rx + outerPad);
  const lOutY = -(Math.cos(maxAngle) * (rz + outerPad) - 0.18);
  const lInX = Math.sin(maxAngle) * (rx - innerPad);
  const lInY = -(Math.cos(maxAngle) * (rz - innerPad) - 0.18);
  shape.quadraticCurveTo(
    (lOutX + lInX) / 2 + Math.cos(maxAngle) * 0.15,
    (lOutY + lInY) / 2 + Math.sin(maxAngle) * 0.15,
    lInX,
    lInY
  );

  // Inner horseshoe arch
  for (let i = steps - 1; i >= 0; i -= 1) {
    const theta = -maxAngle + (i / steps) * (maxAngle * 2);
    const x = Math.sin(theta) * (rx - innerPad);
    const y = -(Math.cos(theta) * (rz - innerPad) - 0.18);
    shape.lineTo(x, y);
  }

  // Smooth rounded right end cap behind tooth 18/48
  const rOutX = Math.sin(-maxAngle) * (rx + outerPad);
  const rOutY = -(Math.cos(-maxAngle) * (rz + outerPad) - 0.18);
  const rInX = Math.sin(-maxAngle) * (rx - innerPad);
  const rInY = -(Math.cos(-maxAngle) * (rz - innerPad) - 0.18);
  shape.quadraticCurveTo(
    (rOutX + rInX) / 2 - Math.cos(maxAngle) * 0.15,
    (rOutY + rInY) / 2 + Math.sin(maxAngle) * 0.15,
    rOutX,
    rOutY
  );
  shape.closePath();

  const extrudeDepth = 0.24;
  const bevelThickness = 0.12;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize: 0.055,
    bevelSegments: 4,
    curveSegments: 16,
  });

  geo.rotateX(-Math.PI / 2);

  if (dirY > 0) {
    geo.translate(0, bevelThickness - 0.05, 0);
  } else {
    geo.scale(1, -1, 1);
    geo.translate(0, -(bevelThickness - 0.05), 0);
    flipGeometryWinding(geo);
  }

  // Map clean cylindrical UVs
  const pos = geo.attributes.position;
  const uvAttr = geo.attributes.uv;
  if (uvAttr) {
    for (let i = 0; i < pos.count; i += 1) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const angle = Math.atan2(px, pz + 0.18);
      const u = Math.max(0, Math.min(1, angle / (maxAngle * 2) + 0.5));
      const v = Math.max(0, Math.min(1, Math.abs(py) / 0.52));
      uvAttr.setXY(i, u, v);
    }
    uvAttr.needsUpdate = true;
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a smooth sculpted 3D tongue with the soft anatomical center groove (median sulcus)
 * resting cleanly inside the lower jaw without intersecting any lower teeth.
 */
function createTongueGeometry() {
  const geo = new THREE.SphereGeometry(1, 20, 14);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    const frontFactor = Math.max(0, v.z);
    const widthScale = 0.86 * (1 - frontFactor * 0.28);
    const lengthScale = 1.12;
    const heightScale = 0.32 * (1 - frontFactor * 0.34);

    let x = v.x * widthScale;
    let y = v.y * heightScale;
    let z = v.z * lengthScale;

    y += Math.cos(v.z * Math.PI * 0.5) * 0.08 - frontFactor * 0.1;

    if (v.y > 0) {
      const groove = Math.exp(-x * x * 12) * 0.095 * Math.max(0, 1 - Math.abs(v.z) * 0.85);
      y -= groove;
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Interactive 3D Anatomical Dental Mouth Viewer (32 FDI teeth, velvety coral gums, tongue & palate).
 * - Smooth 360° damped OrbitControls rotation
 * - Tapping any tooth dims all other teeth & makes gums/tongue translucent to reveal its full root(s)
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
  const wakeRenderRef = useRef(null);

  useEffect(() => {
    onSelectToothRef.current = onSelectTooth;
  }, [onSelectTooth]);

  useEffect(() => {
    selectedToothRef.current = selectedTooth;
    wakeRenderRef.current?.(85);
  }, [selectedTooth]);

  useEffect(() => {
    teethMapRef.current = teethMap;
    wakeRenderRef.current?.(65);
  }, [teethMap]);

  const handleResetView = () => {
    cameraGoalRef.current = {
      active: true,
      pos: DEFAULT_CAMERA_POS.clone(),
      target: DEFAULT_CAMERA_TARGET.clone(),
    };
    wakeRenderRef.current?.(85);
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
    const isCoarsePointer =
      typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.25 : 1.5));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Soft studio environment for silky porcelain & satin gum shading
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.62;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Warm soft 3D-illustration lighting
    const hemiLight = new THREE.HemisphereLight(0xfffaf6, 0x9c4a4a, 0.85);
    hemiLight.position.set(0, 6, 3);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffdf9, 1.15);
    keyLight.position.set(3.2, 4.6, 5.8);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffe8e4, 0.52);
    fillLight.position.set(-4.2, 1.8, 4.0);
    scene.add(fillLight);

    // Smooth inertial OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(DEFAULT_CAMERA_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.rotateSpeed = 0.76;
    controls.enablePan = false;
    controls.minDistance = 2.8;
    controls.maxDistance = 8.4;
    controls.minPolarAngle = Math.PI * 0.22;
    controls.maxPolarAngle = Math.PI * 0.8;
    controls.update();

    let isInteracting = false;
    const handleControlStart = () => {
      isInteracting = true;
      cameraGoalRef.current.active = false;
      wakeRender(60);
    };
    const handleControlEnd = () => {
      isInteracting = false;
      wakeRender(50);
    };
    const handleControlChange = () => {
      wakeRender(35);
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('end', handleControlEnd);
    controls.addEventListener('change', handleControlChange);

    // Master open-mouth assembly
    const jawRoot = new THREE.Group();
    scene.add(jawRoot);

    const upperJawGroup = new THREE.Group();
    upperJawGroup.position.set(0, 0.42, 0);
    upperJawGroup.rotation.x = -0.14;
    jawRoot.add(upperJawGroup);

    const lowerJawGroup = new THREE.Group();
    lowerJawGroup.position.set(0, -0.42, 0);
    lowerJawGroup.rotation.x = 0.16;
    jawRoot.add(lowerJawGroup);

    // Warm natural coral-pink gum material (MeshStandardMaterial for 60fps mobile WebGL)
    const gumTex = createOnboardingGumTexture();
    const gumMaterial = new THREE.MeshStandardMaterial({
      map: gumTex,
      roughness: 0.38,
      metalness: 0.02,
      transparent: false,
      opacity: 1,
      depthWrite: true,
    });

    // Warm matching coral-rose tongue material
    const tongueMaterial = new THREE.MeshStandardMaterial({
      color: 0xc8635c,
      roughness: 0.44,
      metalness: 0.01,
      transparent: false,
      opacity: 1,
      depthWrite: true,
    });

    const oralTissueMaterials = [gumMaterial, tongueMaterial];
    const geometriesToDispose = [];
    const materialsToDispose = [...oralTissueMaterials];
    const texturesToDispose = [gumTex];
    const toothEntries = new Map();
    const pickableMeshes = [];

    // Shared sculpted interdental papilla geometry rendered via InstancedMesh (2 draw calls total!)
    const papillaGeo = new THREE.ConeGeometry(0.11, 0.24, 8);
    geometriesToDispose.push(papillaGeo);
    const upperPapillaMatrices = [];
    const lowerPapillaMatrices = [];
    const dummyObj = new THREE.Object3D();

    // Sleek solid U-shaped gums & sculpted 3D tongue
    const upperJawBaseGeo = createSolidJawBase(1.48, 1.82, 1);
    const lowerJawBaseGeo = createSolidJawBase(1.38, 1.72, -1);
    const tongueGeo = createTongueGeometry();
    geometriesToDispose.push(upperJawBaseGeo, lowerJawBaseGeo, tongueGeo);

    const upperJawMesh = new THREE.Mesh(upperJawBaseGeo, gumMaterial);
    upperJawGroup.add(upperJawMesh);

    const lowerJawMesh = new THREE.Mesh(lowerJawBaseGeo, gumMaterial);
    lowerJawGroup.add(lowerJawMesh);

    // Midline interdental papillae between 11/21 and 41/31
    [
      { list: upperPapillaMatrices, rz: 1.82, dirY: 1 },
      { list: lowerPapillaMatrices, rz: 1.72, dirY: -1 },
    ].forEach(({ list, rz, dirY }) => {
      dummyObj.position.set(0, -dirY * 0.08, rz - 0.18);
      dummyObj.rotation.set(0, 0, dirY > 0 ? Math.PI : 0);
      dummyObj.scale.set(0.75, 1, 1.15);
      dummyObj.updateMatrix();
      list.push(dummyObj.matrix.clone());
    });

    // Sculpted 3D Tongue nestled cleanly inside the lower jaw without touching the teeth
    const tongueMesh = new THREE.Mesh(tongueGeo, tongueMaterial);
    tongueMesh.position.set(0, -0.06, -0.18);
    tongueMesh.rotation.x = 0.05;
    lowerJawGroup.add(tongueMesh);

    // Place all 32 anatomical FDI teeth along the upper & lower arches
    for (const arch of JAW_ARCHES) {
      const isUpper = arch.jaw === 'upper';
      const parentJaw = isUpper ? upperJawGroup : lowerJawGroup;
      const rx = isUpper ? 1.48 : 1.38;
      const rz = isUpper ? 1.82 : 1.72;

      const angularWeights = arch.numbers.map((num) => {
        const posInQuad = num % 10;
        const isLowerInc = !isUpper && (posInQuad === 1 || posInQuad === 2);
        return TOOTH_SPECS[posInQuad].w * (isLowerInc ? 0.78 : 1);
      });
      const totalWeight = angularWeights.reduce((acc, w) => acc + w, 0);
      let running = 0;
      const archThetas = [];

      arch.numbers.forEach((toothNumber, idx) => {
        const posInQuad = toothNumber % 10;
        const spec = TOOTH_SPECS[posInQuad];
        const halfW = angularWeights[idx] / 2;
        const frac = (running + halfW) / totalWeight;
        running += angularWeights[idx];

        const theta = frac * (Math.PI * 0.55) * arch.signX;
        archThetas.push(theta);
        const x = Math.sin(theta) * rx;
        const z = Math.cos(theta) * rz - 0.18;

        const outwardNormal = new THREE.Vector3(Math.sin(theta), 0, Math.cos(theta)).normalize();

        const toothGroup = new THREE.Group();
        toothGroup.position.set(x, 0, z);
        toothGroup.rotation.y = Math.atan2(outwardNormal.x, outwardNormal.z);
        if (posInQuad <= 2) {
          toothGroup.rotation.x = isUpper ? -0.08 : 0.06;
        }
        parentJaw.add(toothGroup);

        const isLowerIncisor = !isUpper && (posInQuad === 1 || posInQuad === 2);

        const crownMat = new THREE.MeshStandardMaterial({
          color: STATUS_COLORS.healthy.crown,
          vertexColors: true,
          roughness: 0.16,
          metalness: 0.03,
          transparent: false,
          opacity: 1,
          depthWrite: true,
        });
        const rootMat = new THREE.MeshStandardMaterial({
          color: 0xeadbc0,
          roughness: 0.4,
          metalness: 0.04,
          transparent: false,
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

        // Anatomical root(s) cleanly hidden inside the solid gums until focused
        const rootGroup = new THREE.Group();
        const rootCount = isUpper ? spec.roots : Math.min(2, spec.roots);
        if (rootCount === 1) {
          const rGeo = createSingleRootGeometry(
            spec.w * (isLowerIncisor ? 0.26 : 0.32),
            spec.rootLen,
            arch.dirY,
            arch.signX * 0.04,
            -0.04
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
              spec.w * 0.21,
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
            { x: -spec.w * 0.21, z: 0.08, cx: -0.07, cz: 0.05 },
            { x: spec.w * 0.21, z: 0.08, cx: 0.07, cz: 0.05 },
            { x: 0, z: -0.1, cx: 0, cz: -0.08 },
          ];
          offsets.forEach((o) => {
            const rGeo = createSingleRootGeometry(spec.w * 0.19, spec.rootLen, arch.dirY, o.cx, o.cz);
            geometriesToDispose.push(rGeo);
            const rMesh = new THREE.Mesh(rGeo, rootMat);
            rMesh.position.set(o.x, 0, o.z);
            rMesh.userData.toothNumber = toothNumber;
            rootGroup.add(rMesh);
            pickableMeshes.push(rMesh);
          });
        }
        rootGroup.visible = false;
        toothGroup.add(rootGroup);

        toothEntries.set(toothNumber, {
          toothNumber,
          group: toothGroup,
          rootGroup,
          crownMat,
          rootMat,
          outwardNormal,
          dirY: arch.dirY,
        });
      });

      // Collect interdental papilla transforms between every adjacent tooth in this quadrant
      const targetPapillaList = isUpper ? upperPapillaMatrices : lowerPapillaMatrices;
      for (let i = 0; i < archThetas.length - 1; i += 1) {
        const midTheta = (archThetas[i] + archThetas[i + 1]) / 2;
        const px = Math.sin(midTheta) * rx;
        const pz = Math.cos(midTheta) * rz - 0.18;
        dummyObj.position.set(px, -arch.dirY * 0.08, pz);
        dummyObj.rotation.set(arch.dirY > 0 ? Math.PI : 0, Math.atan2(Math.sin(midTheta), Math.cos(midTheta)), 0);
        dummyObj.scale.set(0.85, 0.95, 1.35);
        dummyObj.updateMatrix();
        targetPapillaList.push(dummyObj.matrix.clone());
      }
    }

    // Add all interdental papillae as 2 batched InstancedMeshes instead of 30 draw calls
    [
      { parent: upperJawGroup, matrices: upperPapillaMatrices },
      { parent: lowerJawGroup, matrices: lowerPapillaMatrices },
    ].forEach(({ parent, matrices }) => {
      if (matrices.length === 0) return;
      const instanced = new THREE.InstancedMesh(papillaGeo, gumMaterial, matrices.length);
      matrices.forEach((m, idx) => instanced.setMatrixAt(idx, m));
      instanced.instanceMatrix.needsUpdate = true;
      parent.add(instanced);
    });

    // Raycasting for clean tap selection vs smooth drag rotation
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
      const focusTarget = worldPosTmp.clone().add(new THREE.Vector3(0, entry.dirY * 0.14, 0));
      worldDirTmp
        .copy(entry.outwardNormal)
        .applyQuaternion(entry.group.parent.quaternion)
        .normalize();

      const focusPos = focusTarget
        .clone()
        .addScaledVector(worldDirTmp, 3.15)
        .add(new THREE.Vector3(0, entry.dirY * 0.4, 0));

      cameraGoalRef.current = {
        active: true,
        pos: focusPos,
        target: focusTarget,
      };
    };

    let rafId = 0;
    let isVisible = true;
    let remainingFrames = 75;
    let isDisposed = false;
    const crownTargetColor = new THREE.Color();
    const emissiveTargetColor = new THREE.Color();
    const rootTargetColor = new THREE.Color();
    const tealHighlight = new THREE.Color(0x0d9488);

    function wakeRender(frames = 65) {
      if (isDisposed) return;
      remainingFrames = Math.max(remainingFrames, frames);
      if (!rafId && isVisible && !document.hidden) {
        rafId = window.requestAnimationFrame(animate);
      }
    }
    wakeRenderRef.current = wakeRender;

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 10 || rect.height < 10) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      renderer.setSize(rect.width, rect.height);
      wakeRender(12);
    });
    resizeObserver.observe(container);

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const visible = Boolean(entries[0]?.isIntersecting);
              isVisible = visible;
              if (visible) {
                wakeRender(20);
              } else if (rafId) {
                window.cancelAnimationFrame(rafId);
                rafId = 0;
              }
            },
            { threshold: 0.01 }
          )
        : null;
    intersectionObserver?.observe(container);

    function animate() {
      rafId = 0;
      if (isDisposed || !isVisible || document.hidden) return;

      const activeTooth = selectedToothRef.current;
      if (activeTooth !== lastFocusedTooth) {
        lastFocusedTooth = activeTooth;
        triggerFocusCamera(activeTooth);
        remainingFrames = Math.max(remainingFrames, 85);
      }

      // Smoothly fade gums & tongue when a tooth is focused to reveal its root(s)
      const targetTissueOpacity = activeTooth ? 0.12 : 1.0;
      for (const mat of oralTissueMaterials) {
        if (Math.abs(targetTissueOpacity - mat.opacity) > 0.002) {
          mat.opacity += (targetTissueOpacity - mat.opacity) * 0.14;
        } else {
          mat.opacity = targetTissueOpacity;
        }
        const needsAlpha = mat.opacity < 0.985;
        if (mat.transparent !== needsAlpha) {
          mat.transparent = needsAlpha;
          mat.needsUpdate = true;
        }
        mat.depthWrite = !needsAlpha;
      }

      const map = teethMapRef.current || {};
      const showRoots = Boolean(activeTooth) || gumMaterial.opacity < 0.96;

      toothEntries.forEach((entry) => {
        const record = map[entry.toothNumber];
        const status = record?.status || 'healthy';
        const palette = STATUS_COLORS[status] || STATUS_COLORS.healthy;
        const isSelected = activeTooth === entry.toothNumber;
        const hasSelection = Boolean(activeTooth);

        // Only render the focused tooth's root(s) to avoid 50+ hidden/overlapping root draw calls
        const shouldShowRoot = showRoots && isSelected;
        if (entry.rootGroup.visible !== shouldShowRoot) {
          entry.rootGroup.visible = shouldShowRoot;
        }

        crownTargetColor.setHex(palette.crown);
        entry.crownMat.color.lerp(crownTargetColor, 0.14);
        entry.crownMat.roughness += (palette.roughness - entry.crownMat.roughness) * 0.14;
        entry.crownMat.metalness += (palette.metalness - entry.crownMat.metalness) * 0.14;

        const baseOpacity = status === 'missing' ? 0.24 : 1.0;
        const targetOpacity = !hasSelection
          ? baseOpacity
          : isSelected
            ? status === 'missing'
              ? 0.58
              : 1.0
            : 0.13;

        if (Math.abs(targetOpacity - entry.crownMat.opacity) > 0.002) {
          entry.crownMat.opacity += (targetOpacity - entry.crownMat.opacity) * 0.14;
        } else {
          entry.crownMat.opacity = targetOpacity;
        }
        const crownNeedsAlpha = entry.crownMat.opacity < 0.985;
        if (entry.crownMat.transparent !== crownNeedsAlpha) {
          entry.crownMat.transparent = crownNeedsAlpha;
          entry.crownMat.needsUpdate = true;
        }
        entry.crownMat.depthWrite = !crownNeedsAlpha;

        if (shouldShowRoot) {
          rootTargetColor.setHex(status === 'implant' ? 0x94a3b8 : 0xeadbc0);
          entry.rootMat.color.lerp(rootTargetColor, 0.14);
          entry.rootMat.metalness += ((status === 'implant' ? 0.8 : 0.04) - entry.rootMat.metalness) * 0.14;
          entry.rootMat.roughness += ((status === 'implant' ? 0.22 : 0.42) - entry.rootMat.roughness) * 0.14;

          if (Math.abs(targetOpacity - entry.rootMat.opacity) > 0.002) {
            entry.rootMat.opacity += (targetOpacity - entry.rootMat.opacity) * 0.14;
          } else {
            entry.rootMat.opacity = targetOpacity;
          }
          const rootNeedsAlpha = entry.rootMat.opacity < 0.985;
          if (entry.rootMat.transparent !== rootNeedsAlpha) {
            entry.rootMat.transparent = rootNeedsAlpha;
            entry.rootMat.needsUpdate = true;
          }
          entry.rootMat.depthWrite = !rootNeedsAlpha;
        }

        if (isSelected) {
          emissiveTargetColor.copy(tealHighlight);
          entry.crownMat.emissive.lerp(emissiveTargetColor, 0.15);
          entry.crownMat.emissiveIntensity += (0.22 - entry.crownMat.emissiveIntensity) * 0.15;
          if (shouldShowRoot) {
            entry.rootMat.emissive.lerp(emissiveTargetColor, 0.15);
            entry.rootMat.emissiveIntensity += (0.14 - entry.rootMat.emissiveIntensity) * 0.15;
          }
        } else {
          emissiveTargetColor.setHex(palette.emissive);
          entry.crownMat.emissive.lerp(emissiveTargetColor, 0.15);
          const restEmissive = status === 'healthy' || status === 'missing' ? 0 : 0.12;
          entry.crownMat.emissiveIntensity += (restEmissive - entry.crownMat.emissiveIntensity) * 0.15;
        }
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

      if (remainingFrames > 0) {
        remainingFrames -= 1;
      }
      if (isInteracting || cameraGoalRef.current.active || remainingFrames > 0) {
        rafId = window.requestAnimationFrame(animate);
      }
    }

    wakeRender(75);

    return () => {
      isDisposed = true;
      wakeRenderRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver?.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('end', handleControlEnd);
      controls.removeEventListener('change', handleControlChange);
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
