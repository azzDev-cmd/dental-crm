import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RotateCcw } from 'lucide-react';

// FDI quadrants ordered from midline (1) to back wisdom tooth (8)
const JAW_ARCHES = [
  { jaw: 'upper', side: 'right', signX: -1, dirY: 1, numbers: [11, 12, 13, 14, 15, 16, 17, 18] },
  { jaw: 'upper', side: 'left', signX: 1, dirY: 1, numbers: [21, 22, 23, 24, 25, 26, 27, 28] },
  { jaw: 'lower', side: 'right', signX: -1, dirY: -1, numbers: [41, 42, 43, 44, 45, 46, 47, 48] },
  { jaw: 'lower', side: 'left', signX: 1, dirY: -1, numbers: [31, 32, 33, 34, 35, 36, 37, 38] },
];

// Anatomical crown proportions (width, height, depth, rootCount, rootLen) by tooth index 1..8
const TOOTH_SPECS = {
  1: { w: 0.36, h: 0.50, d: 0.25, roots: 1, rootLen: 0.68, type: 'incisor' },
  2: { w: 0.30, h: 0.45, d: 0.23, roots: 1, rootLen: 0.64, type: 'incisor' },
  3: { w: 0.34, h: 0.54, d: 0.29, roots: 1, rootLen: 0.80, type: 'canine' },
  4: { w: 0.34, h: 0.44, d: 0.34, roots: 2, rootLen: 0.66, type: 'premolar' },
  5: { w: 0.34, h: 0.43, d: 0.35, roots: 1, rootLen: 0.66, type: 'premolar' },
  6: { w: 0.46, h: 0.43, d: 0.44, roots: 3, rootLen: 0.72, type: 'molar' },
  7: { w: 0.43, h: 0.41, d: 0.42, roots: 3, rootLen: 0.68, type: 'molar' },
  8: { w: 0.39, h: 0.38, d: 0.39, roots: 2, rootLen: 0.60, type: 'molar' },
};

const STATUS_COLORS = {
  healthy: { crown: 0xf9f7f1, emissive: 0x000000, roughness: 0.16, metalness: 0.02 },
  caries: { crown: 0xf8b4b4, emissive: 0x7f1d1d, roughness: 0.38, metalness: 0.02 },
  filling: { crown: 0x93c5fd, emissive: 0x1e3a8a, roughness: 0.18, metalness: 0.08 },
  crown: { crown: 0xddd6fe, emissive: 0x4c1d95, roughness: 0.14, metalness: 0.22 },
  implant: { crown: 0x99f6e4, emissive: 0x115e59, roughness: 0.14, metalness: 0.16 },
  missing: { crown: 0xcbd5e1, emissive: 0x000000, roughness: 0.5, metalness: 0.0 },
};

const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 0.35, 5.45);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, 0.02, 0.25);

/**
 * Sculpts an anatomical tooth crown geometry in local space:
 * Crown extends from y = 0 (gum neck) to y = -dirY * h (occlusal/incisal tip).
 */
function createCrownGeometry(spec, dirY, isLowerIncisor) {
  const w = isLowerIncisor ? spec.w * 0.8 : spec.w;
  const h = isLowerIncisor ? spec.h * 0.92 : spec.h;
  const d = isLowerIncisor ? spec.d * 0.88 : spec.d;

  const geo = new THREE.SphereGeometry(0.5, 22, 18);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    // Normalize y in [-0.5, 0.5] where +0.5 is neck, -0.5 is biting tip (for upper jaw dirY=1)
    const t = v.y + 0.5; // 0 at biting edge, 1 at cervical neck

    let sx = w;
    let sz = d;
    let sy = h;

    if (spec.type === 'incisor') {
      // Taper depth toward a crisp chisel-like biting edge
      const edgeTaper = 0.38 + 0.62 * Math.pow(t, 0.65);
      sz *= edgeTaper;
      // Slightly narrower near the gum neck
      const neckTaper = 0.82 + 0.18 * Math.sin(t * Math.PI);
      sx *= neckTaper;
      // Flatten labial (front +z) and slightly scoop lingual (-z)
      if (v.z > 0) v.z *= 0.82;
    } else if (spec.type === 'canine') {
      const tipPoint = 0.52 + 0.48 * Math.pow(t, 0.55);
      sx *= tipPoint;
      sz *= 0.56 + 0.44 * Math.pow(t, 0.55);
      // Prominent canine cusp tip
      if (t < 0.25) {
        sy *= 1.08;
      }
    } else if (spec.type === 'premolar') {
      const neckPinch = 0.8 + 0.2 * Math.sin(t * Math.PI);
      sx *= neckPinch;
      sz *= neckPinch;
      // Subtle twin cusps on occlusal surface (t near 0)
      if (t < 0.28) {
        const cuspRidge = Math.cos(v.z * Math.PI * 2.2) * 0.08 * (1 - t / 0.28);
        v.y -= cuspRidge;
      }
    } else {
      // Molar: broad square-rounded occlusal table with 4 subtle cusps & central groove
      const squareFactor = 1.08;
      sx *= squareFactor * (0.84 + 0.16 * Math.sin(t * Math.PI));
      sz *= squareFactor * (0.84 + 0.16 * Math.sin(t * Math.PI));
      if (t < 0.3) {
        const r = Math.hypot(v.x, v.z);
        const groove = (1 - Math.min(1, r * 2.4)) * 0.11 * (1 - t / 0.3);
        v.y += groove;
      }
    }

    // Map local y so cervical neck sits at 0 and biting edge sits at -dirY * h
    const localY = (t - 1) * sy * dirY;
    pos.setXYZ(i, v.x * sx, localY, v.z * sz);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a smooth tapered anatomical root mesh extending from y=0 into +dirY * rootLen.
 */
function createSingleRootGeometry(radiusTop, rootLen, dirY, curveX = 0, curveZ = 0) {
  const segmentsY = 14;
  const geo = new THREE.CylinderGeometry(
    radiusTop * 0.22,
    radiusTop,
    rootLen,
    14,
    segmentsY,
    false
  );
  // Shift so base (neck) is at y = 0 and apex extends toward +dirY * rootLen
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
    // Gentle organic taper & slight anatomical apex curvature
    const bulge = Math.sin(frac * Math.PI) * 0.08 + 1;
    const bend = frac * frac;
    pos.setXYZ(i, x * bulge + curveX * bend, y, z * bulge + curveZ * bend);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a realistic horseshoe pink gum arch matching the teeth parabola.
 */
function createGumArchGeometry(archPoints, radiusX, radiusY, dirY) {
  const curve = new THREE.CatmullRomCurve3(archPoints, false, 'catmullrom', 0.45);
  const tubularSegments = 56;
  const radialSegments = 16;
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radiusX, radialSegments, false);

  const pos = geo.attributes.position;
  const center = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    const ringIdx = Math.floor(i / (radialSegments + 1));
    const u = Math.min(1, ringIdx / tubularSegments);
    curve.getPointAt(u, center);
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Stretch vertically into alveolar ridge height so roots are enveloped
    const dy = (y - center.y) * (radiusY / radiusX);
    pos.setXYZ(i, x, center.y + dy + dirY * 0.14, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Interactive 3D Dental Jaw Viewer (32 anatomical FDI teeth + pink gums).
 * - Smooth OrbitControls damping for 360° touch/mouse rotation
 * - Tapping a tooth isolates it, reveals its full anatomical root(s) through translucent gums,
 *   dims all other teeth, and smoothly focuses the camera on the selected tooth.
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
  const resetTriggerRef = useRef(0);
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
    resetTriggerRef.current += 1;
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
    const height = container.clientHeight || 290;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 50);
    camera.position.copy(DEFAULT_CAMERA_POS);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Studio 3-point + hemisphere dental lighting for glossy pearly enamel
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xc7d8e0, 1.15);
    hemiLight.position.set(0, 6, 2);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.45);
    keyLight.position.set(3.5, 5.2, 5.5);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdff6ff, 0.72);
    fillLight.position.set(-4.5, 2.0, 3.8);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x99f6e4, 0.55);
    rimLight.position.set(0, -3.2, -5.0);
    scene.add(rimLight);

    // Smooth inertial OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(DEFAULT_CAMERA_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.068;
    controls.rotateSpeed = 0.78;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 8.2;
    controls.minPolarAngle = Math.PI * 0.2;
    controls.maxPolarAngle = Math.PI * 0.82;
    controls.update();

    // Stop camera auto-glide the moment user manually orbits
    const handleControlStart = () => {
      cameraGoalRef.current.active = false;
    };
    controls.addEventListener('start', handleControlStart);

    // Master jaw group
    const jawRoot = new THREE.Group();
    scene.add(jawRoot);

    const upperJawGroup = new THREE.Group();
    upperJawGroup.position.set(0, 0.56, 0);
    upperJawGroup.rotation.x = -0.07; // Gently open upper jaw like anatomical model
    jawRoot.add(upperJawGroup);

    const lowerJawGroup = new THREE.Group();
    lowerJawGroup.position.set(0, -0.56, 0);
    lowerJawGroup.rotation.x = 0.11; // Gently open lower jaw
    jawRoot.add(lowerJawGroup);

    const gumMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xe97176,
      roughness: 0.34,
      metalness: 0.0,
      clearcoat: 0.5,
      clearcoatRoughness: 0.24,
      transparent: true,
      opacity: 0.96,
      depthWrite: true,
    });

    const geometriesToDispose = [];
    const materialsToDispose = [gumMaterial];
    const toothEntries = new Map();
    const pickableMeshes = [];

    // Build upper & lower horseshoe arch points for gums
    const buildArchCoords = (isUpper) => {
      const rx = isUpper ? 1.56 : 1.44;
      const rz = isUpper ? 1.88 : 1.76;
      const pts = [];
      for (let i = -8; i <= 8; i += 1) {
        const angle = (i / 8) * (Math.PI * 0.56);
        const x = Math.sin(angle) * rx;
        const z = Math.cos(angle) * rz - 0.18;
        pts.push(new THREE.Vector3(x, 0, z));
      }
      return pts;
    };

    const upperGumGeo = createGumArchGeometry(buildArchCoords(true), 0.34, 0.44, 1);
    const lowerGumGeo = createGumArchGeometry(buildArchCoords(false), 0.32, 0.42, -1);
    geometriesToDispose.push(upperGumGeo, lowerGumGeo);

    const upperGumMesh = new THREE.Mesh(upperGumGeo, gumMaterial);
    upperGumMesh.position.y = 0.2;
    upperJawGroup.add(upperGumMesh);

    const lowerGumMesh = new THREE.Mesh(lowerGumGeo, gumMaterial);
    lowerGumMesh.position.y = -0.2;
    lowerJawGroup.add(lowerGumMesh);

    // Place all 32 anatomical FDI teeth along the upper and lower horseshoe arches
    for (const arch of JAW_ARCHES) {
      const isUpper = arch.jaw === 'upper';
      const parentJaw = isUpper ? upperJawGroup : lowerJawGroup;
      const rx = isUpper ? 1.54 : 1.42;
      const rz = isUpper ? 1.88 : 1.76;

      // Cumulative angular spacing weighted by tooth width so teeth sit naturally side-by-side
      const angularWeights = arch.numbers.map((num) => TOOTH_SPECS[num % 10].w);
      const totalWeight = angularWeights.reduce((acc, w) => acc + w, 0);
      let running = 0;

      arch.numbers.forEach((toothNumber, idx) => {
        const posInQuad = toothNumber % 10;
        const spec = TOOTH_SPECS[posInQuad];
        const halfW = angularWeights[idx] / 2;
        const frac = (running + halfW) / totalWeight;
        running += angularWeights[idx];

        const theta = frac * (Math.PI * 0.56) * arch.signX;
        const x = Math.sin(theta) * rx;
        const z = Math.cos(theta) * rz - 0.18;

        // Outward normal angle along the arch
        const outwardNormal = new THREE.Vector3(Math.sin(theta), 0, Math.cos(theta)).normalize();

        const toothGroup = new THREE.Group();
        toothGroup.position.set(x, 0, z);
        toothGroup.rotation.y = Math.atan2(outwardNormal.x, outwardNormal.z);
        parentJaw.add(toothGroup);

        const isLowerIncisor = !isUpper && (posInQuad === 1 || posInQuad === 2);

        const crownMat = new THREE.MeshPhysicalMaterial({
          color: STATUS_COLORS.healthy.crown,
          roughness: 0.16,
          metalness: 0.02,
          clearcoat: 0.9,
          clearcoatRoughness: 0.12,
          transparent: true,
          opacity: 1,
          depthWrite: true,
        });
        const rootMat = new THREE.MeshPhysicalMaterial({
          color: 0xede0c4,
          roughness: 0.42,
          metalness: 0.04,
          clearcoat: 0.18,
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

        // Anatomical root(s)
        const rootGroup = new THREE.Group();
        const rootCount = isUpper ? spec.roots : Math.min(2, spec.roots);
        if (rootCount === 1) {
          const rGeo = createSingleRootGeometry(
            spec.w * 0.34,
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
          const spread = spec.w * 0.24;
          [-1, 1].forEach((s) => {
            const rGeo = createSingleRootGeometry(
              spec.w * 0.24,
              spec.rootLen,
              arch.dirY,
              s * 0.08,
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
          // Upper molar: 3 diverging roots (2 buccal + 1 palatal)
          const offsets = [
            { x: -spec.w * 0.24, z: 0.09, cx: -0.08, cz: 0.06 },
            { x: spec.w * 0.24, z: 0.09, cx: 0.08, cz: 0.06 },
            { x: 0, z: -0.12, cx: 0, cz: -0.1 },
          ];
          offsets.forEach((o) => {
            const rGeo = createSingleRootGeometry(spec.w * 0.21, spec.rootLen, arch.dirY, o.cx, o.cz);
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

    // Raycasting for tap selection vs drag rotation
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
        // Tapping empty space clears focus
        onSelectToothRef.current?.(selectedToothRef.current);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    // Track selection changes to trigger smooth camera focus glide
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
      // Shift target slightly toward the root midpoint so both crown & full root are centered
      const focusTarget = worldPosTmp.clone().add(new THREE.Vector3(0, entry.dirY * 0.16, 0));
      worldDirTmp
        .copy(entry.outwardNormal)
        .applyQuaternion(entry.group.parent.quaternion)
        .normalize();

      const focusPos = focusTarget
        .clone()
        .addScaledVector(worldDirTmp, 3.05)
        .add(new THREE.Vector3(0, entry.dirY * 0.45, 0));

      cameraGoalRef.current = {
        active: true,
        pos: focusPos,
        target: focusTarget,
      };
    };

    // Resize observer
    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 10 || rect.height < 10) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      renderer.setSize(rect.width, rect.height);
    });
    resizeObserver.observe(container);

    // 60fps animation loop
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

      // Smoothly transition gum transparency to reveal roots when a tooth is focused
      const targetGumOpacity = activeTooth ? 0.16 : 0.96;
      gumMaterial.opacity += (targetGumOpacity - gumMaterial.opacity) * 0.12;
      gumMaterial.depthWrite = gumMaterial.opacity > 0.72;

      const map = teethMapRef.current || {};

      toothEntries.forEach((entry) => {
        const record = map[entry.toothNumber];
        const status = record?.status || 'healthy';
        const palette = STATUS_COLORS[status] || STATUS_COLORS.healthy;
        const isSelected = activeTooth === entry.toothNumber;
        const hasSelection = Boolean(activeTooth);

        // Crown color & status tint
        crownTargetColor.setHex(palette.crown);
        entry.crownMat.color.lerp(crownTargetColor, 0.14);
        entry.crownMat.roughness += (palette.roughness - entry.crownMat.roughness) * 0.14;
        entry.crownMat.metalness += (palette.metalness - entry.crownMat.metalness) * 0.14;

        // Root color: metallic titanium for implants, warm ivory-dentin for natural teeth
        rootTargetColor.setHex(status === 'implant' ? 0x94a3b8 : 0xede0c4);
        entry.rootMat.color.lerp(rootTargetColor, 0.14);
        entry.rootMat.metalness += ((status === 'implant' ? 0.78 : 0.04) - entry.rootMat.metalness) * 0.14;
        entry.rootMat.roughness += ((status === 'implant' ? 0.24 : 0.42) - entry.rootMat.roughness) * 0.14;

        // Focus isolation: dim other teeth, spotlight selected tooth + root
        const baseOpacity = status === 'missing' ? 0.24 : 1.0;
        const targetOpacity = !hasSelection
          ? baseOpacity
          : isSelected
            ? status === 'missing'
              ? 0.58
              : 1.0
            : 0.14;

        entry.crownMat.opacity += (targetOpacity - entry.crownMat.opacity) * 0.14;
        entry.crownMat.depthWrite = entry.crownMat.opacity > 0.55;
        entry.rootMat.opacity += (targetOpacity - entry.rootMat.opacity) * 0.14;
        entry.rootMat.depthWrite = entry.rootMat.opacity > 0.55;

        // Subtle Ocean Teal glow on the selected tooth
        if (isSelected) {
          emissiveTargetColor.copy(tealHighlight);
          entry.crownMat.emissive.lerp(emissiveTargetColor, 0.15);
          entry.crownMat.emissiveIntensity += (0.24 - entry.crownMat.emissiveIntensity) * 0.15;
          entry.rootMat.emissive.lerp(emissiveTargetColor, 0.15);
          entry.rootMat.emissiveIntensity += (0.14 - entry.rootMat.emissiveIntensity) * 0.15;
        } else {
          emissiveTargetColor.setHex(palette.emissive);
          entry.crownMat.emissive.lerp(emissiveTargetColor, 0.15);
          const restEmissive = status === 'healthy' || status === 'missing' ? 0 : 0.12;
          entry.crownMat.emissiveIntensity += (restEmissive - entry.crownMat.emissiveIntensity) * 0.15;
          entry.rootMat.emissiveIntensity += (0 - entry.rootMat.emissiveIntensity) * 0.15;
        }

        // Gently lift/pop the selected tooth outward to emphasize root & crown
        const targetLift = isSelected ? 0.18 : 0;
        entry.currentLift += (targetLift - entry.currentLift) * 0.14;
        entry.group.position
          .copy(entry.basePos)
          .addScaledVector(entry.outwardNormal, entry.currentLift);
      });

      // Smooth camera glide toward focused tooth or reset home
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
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, []);

  return (
    <div
      data-no-ptr="true"
      className="relative h-[285px] w-full overflow-hidden rounded-2xl border border-teal-200/70 bg-gradient-to-b from-teal-50/70 via-white/85 to-cyan-50/75 shadow-inner dark:border-teal-300/15 dark:from-[#071821] dark:via-[#0b222e] dark:to-[#07141c] sm:h-[315px]"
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
