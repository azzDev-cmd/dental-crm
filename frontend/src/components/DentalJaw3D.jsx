import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ChevronsDownUp, ChevronsUpDown, RotateCcw } from 'lucide-react';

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
  healthy: { crown: 0xf6f3ea, emissive: 0x000000, roughness: 0.26, metalness: 0.01 },
  caries: { crown: 0xf43f5e, emissive: 0x9f1239, roughness: 0.34, metalness: 0.02 },
  filling: { crown: 0x14b8a6, emissive: 0x0f766e, roughness: 0.18, metalness: 0.08 },
  extracted: { crown: 0x94a3b8, emissive: 0x1e293b, roughness: 0.55, metalness: 0.0 },
  missing: { crown: 0x94a3b8, emissive: 0x1e293b, roughness: 0.55, metalness: 0.0 },
  implant: { crown: 0x6366f1, emissive: 0x3730a3, roughness: 0.16, metalness: 0.18 },
  crown: { crown: 0xf59e0b, emissive: 0x92400e, roughness: 0.16, metalness: 0.28 },
};

const DEFAULT_CAMERA_POS = new THREE.Vector3(0.0, 0.04, 5.1);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, -0.02, 0.05);

/**
 * Evaluates a realistic anatomical parabolic/catenary human dental arch:
 * Rounded across the front incisors & canines, then extending cleanly straight back
 * along the premolars & molars (never curving back inward like a horseshoe).
 * u in [-1.1, 1.1] where 0 is midline and +/-1 is the rear wisdom tooth.
 */
function evalDentalArch(u, halfW, depthLen) {
  const s = Math.abs(u);
  const sign = u < 0 ? -1 : 1;
  const clampedSin = Math.min(1, s);
  const x =
    sign *
    halfW *
    (Math.pow(Math.sin(clampedSin * Math.PI * 0.5), 0.72) + Math.max(0, s - 1) * 0.18);
  const z = depthLen * (0.52 - Math.pow(s, 1.55)) + 0.08;
  return { x, z };
}

function evalDentalArchWithNormal(u, halfW, depthLen) {
  const eps = 0.004;
  const p = evalDentalArch(u, halfW, depthLen);
  const pPrev = evalDentalArch(u - eps, halfW, depthLen);
  const pNext = evalDentalArch(u + eps, halfW, depthLen);
  const tx = pNext.x - pPrev.x;
  const tz = pNext.z - pPrev.z;
  const len = Math.hypot(tx, tz) || 1;
  return {
    x: p.x,
    z: p.z,
    nx: -tz / len,
    nz: tx / len,
  };
}

/**
 * Builds an arc-length lookup table for one quadrant (u in [0, 1]) so teeth sit
 * evenly shoulder-to-shoulder along the true parabolic curve.
 */
function buildArchArcTable(halfW, depthLen, samples = 120) {
  const table = [{ u: 0, dist: 0 }];
  let prev = evalDentalArch(0, halfW, depthLen);
  let total = 0;
  for (let i = 1; i <= samples; i += 1) {
    const u = i / samples;
    const curr = evalDentalArch(u, halfW, depthLen);
    total += Math.hypot(curr.x - prev.x, curr.z - prev.z);
    table.push({ u, dist: total });
    prev = curr;
  }
  return { table, total };
}

function sampleUAtArcFraction(arcTable, frac) {
  const target = Math.max(0, Math.min(1, frac)) * arcTable.total;
  const { table } = arcTable;
  for (let i = 1; i < table.length; i += 1) {
    if (table[i].dist >= target) {
      const a = table[i - 1];
      const b = table[i];
      const span = b.dist - a.dist || 1;
      const t = (target - a.dist) / span;
      return a.u + (b.u - a.u) * t;
    }
  }
  return 1;
}

/**
 * Sculpts smooth, organic, natural anatomical tooth crowns matching the reference 3D model:
 * - Softly rounded shield/teardrop incisors & canines (narrower rounded gumline, fuller rounded crown)
 * - Rounded 2-cusp premolars and 4-cusp pillow-top molars (zero boxy corners)
 */
function createCrownGeometry(spec, dirY, isLowerIncisor) {
  const w = isLowerIncisor ? spec.w * 0.78 : spec.w * 1.04;
  const h = isLowerIncisor ? spec.h * 0.86 : spec.h * 0.94;
  const d = isLowerIncisor ? spec.d * 0.88 : spec.d * 1.02;

  const geo = new THREE.BoxGeometry(1, 1, 1, 14, 16, 10);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    const t = v.y + 0.5; // 0 = biting edge, 1 = gum neck

    // Smooth superellipse cross-section (organic rounded oval/squircle, never boxy)
    const nx = v.x * 2;
    const nz = v.z * 2;
    const p = spec.type === 'incisor' ? 2.15 : spec.type === 'canine' ? 2.0 : spec.type === 'premolar' ? 2.2 : 2.55;
    const norm = Math.pow(Math.pow(Math.abs(nx), p) + Math.pow(Math.abs(nz), p), 1 / p);
    const radialScale =
      norm > 0.0001 ? Math.min(1, norm) / Math.max(norm, Math.hypot(nx, nz) * 0.88) : 1;

    let rx = v.x * radialScale;
    let rz = v.z * radialScale;
    let ry = t;

    // Softly round both biting edge and cervical gumline collar (classic anatomical teardrop taper)
    const edgeRound = t < 0.18 ? 0.84 + 0.16 * Math.sin((t / 0.18) * (Math.PI / 2)) : 1;
    const neckRound = t > 0.58 ? 0.72 + 0.28 * Math.cos(((t - 0.58) / 0.42) * (Math.PI / 2)) : 1;

    let sx = w * edgeRound * neckRound;
    let sz = d * (0.82 + 0.18 * Math.sin(t * Math.PI)) * (t > 0.65 ? 0.82 + 0.18 * Math.cos(((t - 0.65) / 0.35) * (Math.PI / 2)) : 1);
    let sy = h;

    if (spec.type === 'incisor') {
      // Gentle convex spade/shield shape: slightly fuller near biting third, rounded at gumline
      sx *= 0.92 + 0.12 * Math.sin(t * Math.PI * 0.88);
      sz *= 0.34 + 0.66 * Math.pow(t, 0.48);
      if (rz > 0) {
        rz += (1 - rx * rx * 3.2) * 0.085 * Math.sin(t * Math.PI);
      } else if (t < 0.75) {
        rz += (1 - rx * rx * 2.6) * 0.045 * Math.sin((t / 0.75) * Math.PI);
      }
      if (t < 0.16) {
        ry += Math.pow(Math.abs(rx) * 2, 2.2) * 0.095 * (1 - t / 0.16);
      }
    } else if (spec.type === 'canine') {
      // Graceful pointed teardrop cusp with plump labial ridge
      sx *= 0.88 + 0.16 * Math.sin(t * Math.PI * 0.82 + 0.2);
      sz *= 0.44 + 0.56 * Math.pow(t, 0.48);
      if (t < 0.34) {
        const slope = Math.abs(rx) * 2;
        ry += Math.pow(slope, 1.35) * 0.22 * (1 - t / 0.34);
      }
      if (rz > 0) {
        rz += (1 - Math.abs(rx) * 1.4) * 0.09 * Math.sin(t * Math.PI);
      }
    } else if (spec.type === 'premolar') {
      // Plump rounded 2-cusp crown (buccal + lingual cusps)
      sx *= 0.88 + 0.16 * Math.sin(t * Math.PI);
      sz *= 0.9 + 0.14 * Math.sin(t * Math.PI);
      if (t < 0.3) {
        const blend = 1 - t / 0.3;
        const centralGroove = Math.exp(-rz * rz * 14) * 0.14 * blend;
        const sideSlope = Math.pow(Math.abs(rx) * 2, 2.0) * 0.08 * blend;
        ry += centralGroove + sideSlope;
      }
    } else {
      // Lush 4-cusp anatomical molar with soft rounded corner pillows & central fossa
      sx *= 0.92 + 0.12 * Math.sin(t * Math.PI);
      sz *= 0.92 + 0.12 * Math.sin(t * Math.PI);
      if (t < 0.32) {
        const blend = 1 - t / 0.32;
        const cx = Math.abs(rx) * 2;
        const cz = Math.abs(rz) * 2;
        const fossa = Math.exp(-(cx * cx + cz * cz) * 3.8) * 0.15 * blend;
        const crossGroove =
          (Math.exp(-rx * rx * 20) * 0.075 + Math.exp(-rz * rz * 20) * 0.075) * blend;
        const outerRound = Math.pow(Math.max(cx, cz), 3.0) * 0.07 * blend;
        ry += fossa + crossGroove + outerRound;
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
  const geo = new THREE.CylinderGeometry(radiusTop * 0.2, radiusTop, rootLen, 14, 14, false);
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
 * Generates realistic anatomical coral-pink mucosal gum color + bump textures
 * with fine stippled orange-peel micro-texture and subtle vertical alveolar root contours.
 */
function createAnatomicalGumTextures() {
  const w = 512;
  const h = 256;

  // Color canvas
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#e38d84');
  grad.addColorStop(0.32, '#d5766e');
  grad.addColorStop(0.7, '#c25e57');
  grad.addColorStop(1.0, '#a84943');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical alveolar root-eminence shading along the arch (16 soft columns)
  for (let i = 0; i < 16; i += 1) {
    const cx = ((i + 0.5) / 16) * w;
    const ridgeGrad = ctx.createRadialGradient(cx, h * 0.42, 2, cx, h * 0.42, w / 26);
    ridgeGrad.addColorStop(0, 'rgba(255, 224, 218, 0.14)');
    ridgeGrad.addColorStop(0.65, 'rgba(255, 210, 204, 0.04)');
    ridgeGrad.addColorStop(1, 'rgba(130, 42, 38, 0.07)');
    ctx.fillStyle = ridgeGrad;
    ctx.fillRect(cx - w / 24, 0, w / 12, h);
  }

  // Bump map canvas (stippled gingiva micro-relief + vertical alveolar ridges)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  for (let i = 0; i < 16; i += 1) {
    const cx = ((i + 0.5) / 16) * w;
    const ridge = bCtx.createRadialGradient(cx, h * 0.42, 2, cx, h * 0.42, w / 26);
    ridge.addColorStop(0, 'rgba(235, 235, 235, 0.48)');
    ridge.addColorStop(0.7, 'rgba(155, 155, 155, 0.15)');
    ridge.addColorStop(1, 'rgba(55, 55, 55, 0.25)');
    bCtx.fillStyle = ridge;
    bCtx.fillRect(cx - w / 24, 0, w / 12, h);
  }

  // Fine organic gingival stippling (deterministic LCG noise for consistent natural pores)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 3800; i += 1) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 0.6 + rand() * 1.4;
    const isLight = rand() > 0.48;
    ctx.fillStyle = isLight ? 'rgba(255, 222, 216, 0.065)' : 'rgba(135, 45, 40, 0.065)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    bCtx.fillStyle = isLight ? 'rgba(215, 215, 215, 0.22)' : 'rgba(65, 65, 65, 0.24)';
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.ClampToEdgeWrapping;
  colorTex.wrapT = THREE.ClampToEdgeWrapping;

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.ClampToEdgeWrapping;
  bumpTex.wrapT = THREE.ClampToEdgeWrapping;

  return { colorTex, bumpTex };
}

/**
 * Creates a smooth sculpted 3D tongue with a soft anatomical median sulcus groove,
 * sized cleanly to rest inside the parabolic lower arch without clipping any teeth.
 */
function createTongueGeometry() {
  const geo = new THREE.SphereGeometry(1, 32, 22);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    const frontFactor = Math.max(0, v.z);
    const widthScale = 0.72 * (1 - frontFactor * 0.34);
    const lengthScale = 0.94;
    const heightScale = 0.26 * (1 - frontFactor * 0.38);

    const x = v.x * widthScale;
    let y = v.y * heightScale;
    const z = v.z * lengthScale;

    y += Math.cos(v.z * Math.PI * 0.5) * 0.06 - frontFactor * 0.08;

    if (v.y > 0) {
      const groove = Math.exp(-x * x * 16) * 0.075 * Math.max(0, 1 - Math.abs(v.z) * 0.85);
      y -= groove;
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted anatomical clinical typodont jaw (solid enclosed palate/floor,
 * real 3D alveolar root eminences, central labial frenulum, vestibular sulcus,
 * and clean flared typodont plinth base matching the reference 3D model).
 */
function createSolidJawBase(halfW, depthLen, dirY, toothUs = []) {
  const outerPad = 0.17;
  const uMax = 1.07;
  const steps = 96;

  // Solid enclosed horseshoe-D shape (outer arch + closed rear edge so palate/floor is solid)
  const shape = new THREE.Shape();
  for (let i = 0; i <= steps; i += 1) {
    const u = -uMax + (i / steps) * (uMax * 2);
    const pt = evalDentalArchWithNormal(u, halfW, depthLen);
    const sx = pt.x + pt.nx * outerPad;
    const sy = -(pt.z + pt.nz * outerPad);
    if (i === 0) shape.moveTo(sx, sy);
    else shape.lineTo(sx, sy);
  }
  shape.closePath();

  const extrudeDepth = 0.54;
  const bevelThickness = 0.075;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    steps: 14,
    bevelEnabled: true,
    bevelThickness,
    bevelSize: 0.045,
    bevelSegments: 5,
    curveSegments: 36,
  });

  geo.rotateX(-Math.PI / 2);

  if (dirY > 0) {
    geo.translate(0, bevelThickness - 0.05, 0);
  } else {
    geo.scale(1, -1, 1);
    geo.translate(0, -(bevelThickness - 0.05), 0);
    flipGeometryWinding(geo);
  }

  // Pre-sample arch points for fast nearest-arch projection per vertex
  const archSamples = [];
  const sampleCount = 72;
  for (let s = 0; s <= sampleCount; s += 1) {
    const u = -uMax + (s / sampleCount) * (uMax * 2);
    archSamples.push({ u, ...evalDentalArchWithNormal(u, halfW, depthLen) });
  }

  const pos = geo.attributes.position;
  const uvAttr = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const totalHeight = extrudeDepth + bevelThickness * 2;

  for (let i = 0; i < pos.count; i += 1) {
    let px = pos.getX(i);
    let py = pos.getY(i);
    let pz = pos.getZ(i);

    const absY = Math.abs(py);
    const hNorm = Math.max(0, Math.min(1, absY / totalHeight));

    // Find nearest point on dental arch centerline
    let bestSample = archSamples[0];
    let bestDistSq = Infinity;
    for (let s = 0; s < archSamples.length; s += 1) {
      const a = archSamples[s];
      const dx = px - a.x;
      const dz = pz - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestSample = a;
      }
    }

    const signedOut = (px - bestSample.x) * bestSample.nx + (pz - bestSample.z) * bestSample.nz;
    let aoShade = 1.0;

    if (signedOut > 0.04) {
      // Outer buccal/labial gingiva: sculpt 3D alveolar root eminences, sulcus & typodont rim
      let nearestToothDist = 1;
      for (let tIdx = 0; tIdx < toothUs.length; tIdx += 1) {
        const d = Math.abs(bestSample.u - toothUs[tIdx]);
        if (d < nearestToothDist) nearestToothDist = d;
      }

      // Gentle, smooth 3D root bulge over each tooth root
      const rootHeightEnv = Math.sin(Math.min(1, hNorm / 0.78) * Math.PI);
      const rootGauss = Math.exp(-(nearestToothDist * nearestToothDist) / 0.0055);
      const rootBulge = rootGauss * 0.042 * rootHeightEnv;
      const valleyIndent = (1 - rootGauss) * -0.012 * rootHeightEnv;

      // Soft central labial frenulum vertical fold at x=0
      const frenulum =
        Math.exp(-(px * px) / 0.016) *
        Math.exp(-Math.pow((hNorm - 0.54) / 0.3, 2)) *
        (pz > 0.4 ? 0.032 : 0);

      // Smooth vestibular concave sulcus around h=0.58, then gentle typodont base rim flare
      const sulcus = -Math.exp(-Math.pow((hNorm - 0.58) / 0.2, 2)) * 0.026;
      const baseRimFlare =
        hNorm > 0.62 ? Math.sin(((hNorm - 0.62) / 0.38) * (Math.PI * 0.72)) * 0.038 : 0;

      const totalOutOffset = rootBulge + valleyIndent + frenulum + sulcus + baseRimFlare;
      px += bestSample.nx * totalOutOffset;
      pz += bestSample.nz * totalOutOffset;

      // Subtle vertex-color lighting cues: softly brighter on root ridges & rim
      aoShade = 0.95 + rootBulge * 1.15 + valleyIndent * 1.1 + baseRimFlare * 0.45;
    } else if (absY < 0.18 && signedOut < -0.1) {
      // Inner palate / floor of mouth: smoothly dome inward and darken slightly for realistic cavity depth
      const innerDepth = Math.min(1, Math.abs(signedOut + 0.1) / 0.85);
      const domeShift = innerDepth * 0.14 * dirY;
      py += domeShift;
      aoShade = 0.72 + (1 - innerDepth) * 0.24;
    } else {
      aoShade = 0.96;
    }

    pos.setXYZ(i, px, py, pz);

    const c = Math.max(0.65, Math.min(1.08, aoShade));
    colors[i * 3] = c;
    colors[i * 3 + 1] = c * (0.97 + (c - 0.85) * 0.12);
    colors[i * 3 + 2] = c * (0.96 + (c - 0.85) * 0.12);

    if (uvAttr) {
      const u = Math.max(0, Math.min(1, bestSample.u / (uMax * 2) + 0.5));
      const v = Math.max(0, Math.min(1, hNorm));
      uvAttr.setXY(i, u, v);
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (uvAttr) uvAttr.needsUpdate = true;
  // Weld split ExtrudeGeometry vertices so computeVertexNormals produces silky-smooth shading
  const smoothGeo = mergeVertices(geo, 1e-4);
  geo.dispose();
  smoothGeo.computeVertexNormals();
  return smoothGeo;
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
  const [isJawOpen, setIsJawOpen] = useState(true);
  const containerRef = useRef(null);
  const onSelectToothRef = useRef(onSelectTooth);
  const selectedToothRef = useRef(selectedTooth);
  const teethMapRef = useRef(teethMap);
  const jawOpenRef = useRef(true);
  const cameraGoalRef = useRef({
    active: false,
    pos: DEFAULT_CAMERA_POS.clone(),
    target: DEFAULT_CAMERA_TARGET.clone(),
  });

  useEffect(() => {
    jawOpenRef.current = isJawOpen;
  }, [isJawOpen]);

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

    const fillLight = new THREE.DirectionalLight(0xffe8e4, 0.45);
    fillLight.position.set(-4.2, 1.6, 4.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.35);
    rimLight.position.set(0, 3.0, -4.5);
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
    controls.minPolarAngle = Math.PI * 0.22;
    controls.maxPolarAngle = Math.PI * 0.8;
    controls.update();

    const handleControlStart = () => {
      cameraGoalRef.current.active = false;
    };
    controls.addEventListener('start', handleControlStart);

    // Master open-mouth assembly with rear TMJ hinge pivots so jaws hinge naturally open & closed
    const jawRoot = new THREE.Group();
    scene.add(jawRoot);

    const HINGE_Z = -1.25;
    const upperHinge = new THREE.Group();
    upperHinge.position.set(0, 0.21, HINGE_Z);
    jawRoot.add(upperHinge);

    const upperJawGroup = new THREE.Group();
    upperJawGroup.position.set(0, 0, -HINGE_Z);
    upperHinge.add(upperJawGroup);

    const lowerHinge = new THREE.Group();
    lowerHinge.position.set(0, -0.19, HINGE_Z);
    jawRoot.add(lowerHinge);

    const lowerJawGroup = new THREE.Group();
    lowerJawGroup.position.set(0, 0, -HINGE_Z);
    lowerHinge.add(lowerJawGroup);

    // Textured anatomical coral-pink gum material with realistic stippled bumpMap + AO vertex colors
    const { colorTex: gumTex, bumpTex: gumBumpTex } = createAnatomicalGumTextures();
    const gumMaterial = new THREE.MeshPhysicalMaterial({
      map: gumTex,
      vertexColors: true,
      bumpMap: gumBumpTex,
      bumpScale: 0.008,
      roughness: 0.36,
      metalness: 0.0,
      clearcoat: 0.34,
      clearcoatRoughness: 0.24,
      transparent: false,
      opacity: 1,
      depthWrite: true,
    });

    // Natural warm rose-coral textured 3D tongue material
    const tongueMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xc25d56,
      bumpMap: gumBumpTex,
      bumpScale: 0.014,
      roughness: 0.44,
      metalness: 0.0,
      clearcoat: 0.24,
      clearcoatRoughness: 0.3,
      transparent: false,
      opacity: 1,
      depthWrite: true,
    });

    const oralTissueMaterials = [gumMaterial, tongueMaterial];
    const geometriesToDispose = [];
    const materialsToDispose = [...oralTissueMaterials];
    const texturesToDispose = [gumTex, gumBumpTex];
    const toothEntries = new Map();
    const pickableMeshes = [];

    // Shared sculpted interdental papilla geometry (with white vertex colors for gumMaterial)
    const papillaGeo = new THREE.ConeGeometry(0.11, 0.24, 12);
    const papColors = new Float32Array(papillaGeo.attributes.position.count * 3).fill(1);
    papillaGeo.setAttribute('color', new THREE.BufferAttribute(papColors, 3));
    geometriesToDispose.push(papillaGeo);

    // Precompute tooth arch positions so the 3D gum ridges align 1:1 with every tooth root
    const UPPER_HALF_W = 1.15;
    const UPPER_DEPTH = 2.04;
    const LOWER_HALF_W = 1.06;
    const LOWER_DEPTH = 1.90;
    const upperArcTable = buildArchArcTable(UPPER_HALF_W, UPPER_DEPTH);
    const lowerArcTable = buildArchArcTable(LOWER_HALF_W, LOWER_DEPTH);

    const computeJawToothUs = (isUpper, arcTable) => {
      const us = [];
      for (const arch of JAW_ARCHES) {
        if ((arch.jaw === 'upper') !== isUpper) continue;
        const weights = arch.numbers.map((num) => {
          const posInQuad = num % 10;
          const isLowerInc = !isUpper && (posInQuad === 1 || posInQuad === 2);
          return TOOTH_SPECS[posInQuad].w * (isLowerInc ? 0.78 : 1);
        });
        const totalW = weights.reduce((acc, w) => acc + w, 0);
        let run = 0;
        weights.forEach((w) => {
          const frac = (run + w / 2) / totalW;
          run += w;
          us.push(sampleUAtArcFraction(arcTable, frac) * arch.signX);
        });
      }
      return us;
    };

    const upperToothUs = computeJawToothUs(true, upperArcTable);
    const lowerToothUs = computeJawToothUs(false, lowerArcTable);

    const upperJawBaseGeo = createSolidJawBase(UPPER_HALF_W, UPPER_DEPTH, 1, upperToothUs);
    const lowerJawBaseGeo = createSolidJawBase(LOWER_HALF_W, LOWER_DEPTH, -1, lowerToothUs);
    const tongueGeo = createTongueGeometry();
    geometriesToDispose.push(upperJawBaseGeo, lowerJawBaseGeo, tongueGeo);

    const upperJawMesh = new THREE.Mesh(upperJawBaseGeo, gumMaterial);
    upperJawGroup.add(upperJawMesh);

    const lowerJawMesh = new THREE.Mesh(lowerJawBaseGeo, gumMaterial);
    lowerJawGroup.add(lowerJawMesh);

    // Sculpted 3D Tongue nestled cleanly inside the lower jaw without clipping any lower teeth
    const tongueMesh = new THREE.Mesh(tongueGeo, tongueMaterial);
    tongueMesh.position.set(0, -0.02, -0.24);
    tongueMesh.rotation.x = 0.04;
    lowerJawGroup.add(tongueMesh);

    // Midline interdental papillae between 11/21 and 41/31
    [
      { parent: upperJawGroup, halfW: UPPER_HALF_W, depthLen: UPPER_DEPTH, dirY: 1 },
      { parent: lowerJawGroup, halfW: LOWER_HALF_W, depthLen: LOWER_DEPTH, dirY: -1 },
    ].forEach(({ parent, halfW, depthLen, dirY }) => {
      const midPt = evalDentalArch(0, halfW, depthLen);
      const midPapilla = new THREE.Mesh(papillaGeo, gumMaterial);
      midPapilla.scale.set(0.75, 1, 1.15);
      midPapilla.position.set(midPt.x, -dirY * 0.08, midPt.z);
      if (dirY > 0) midPapilla.rotation.z = Math.PI;
      parent.add(midPapilla);
    });

    // Place all 32 anatomical FDI teeth along the upper & lower parabolic arches
    for (const arch of JAW_ARCHES) {
      const isUpper = arch.jaw === 'upper';
      const parentJaw = isUpper ? upperJawGroup : lowerJawGroup;
      const halfW = isUpper ? UPPER_HALF_W : LOWER_HALF_W;
      const depthLen = isUpper ? UPPER_DEPTH : LOWER_DEPTH;
      const arcTable = isUpper ? upperArcTable : lowerArcTable;

      const angularWeights = arch.numbers.map((num) => {
        const posInQuad = num % 10;
        const isLowerInc = !isUpper && (posInQuad === 1 || posInQuad === 2);
        return TOOTH_SPECS[posInQuad].w * (isLowerInc ? 0.78 : 1);
      });
      const totalWeight = angularWeights.reduce((acc, w) => acc + w, 0);
      let running = 0;
      const archUs = [];

      arch.numbers.forEach((toothNumber, idx) => {
        const posInQuad = toothNumber % 10;
        const spec = TOOTH_SPECS[posInQuad];
        const halfToothW = angularWeights[idx] / 2;
        const frac = (running + halfToothW) / totalWeight;
        running += angularWeights[idx];

        const u = sampleUAtArcFraction(arcTable, frac) * arch.signX;
        archUs.push(u);
        const pt = evalDentalArchWithNormal(u, halfW, depthLen);
        const outwardNormal = new THREE.Vector3(pt.nx, 0, pt.nz).normalize();

        const toothGroup = new THREE.Group();
        toothGroup.position.set(pt.x, 0, pt.z);
        toothGroup.rotation.y = Math.atan2(outwardNormal.x, outwardNormal.z);
        if (posInQuad <= 2) {
          toothGroup.rotation.x = isUpper ? -0.08 : 0.06;
        }
        parentJaw.add(toothGroup);

        const isLowerIncisor = !isUpper && (posInQuad === 1 || posInQuad === 2);

        const crownMat = new THREE.MeshPhysicalMaterial({
          color: STATUS_COLORS.healthy.crown,
          vertexColors: true,
          roughness: 0.2,
          metalness: 0.01,
          clearcoat: 0.72,
          clearcoatRoughness: 0.14,
          transparent: false,
          opacity: 1,
          depthWrite: true,
        });
        const rootMat = new THREE.MeshPhysicalMaterial({
          color: 0xeadbc0,
          roughness: 0.42,
          metalness: 0.04,
          clearcoat: 0.18,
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
        toothGroup.add(rootGroup);

        toothEntries.set(toothNumber, {
          toothNumber,
          group: toothGroup,
          crownMat,
          rootMat,
          outwardNormal,
          dirY: arch.dirY,
        });
      });

      // Add smooth interdental papilla gum peaks between every adjacent tooth in this quadrant
      for (let i = 0; i < archUs.length - 1; i += 1) {
        const midU = (archUs[i] + archUs[i + 1]) / 2;
        const pt = evalDentalArchWithNormal(midU, halfW, depthLen);
        const papilla = new THREE.Mesh(papillaGeo, gumMaterial);
        papilla.scale.set(0.85, 0.95, 1.35);
        papilla.position.set(pt.x, -arch.dirY * 0.08, pt.z);
        papilla.rotation.y = Math.atan2(pt.nx, pt.nz);
        if (arch.dirY > 0) {
          papilla.rotation.x = Math.PI;
        }
        parentJaw.add(papilla);
      }
    }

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

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 10 || rect.height < 10) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      renderer.setSize(rect.width, rect.height);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let jawOpenProgress = 1;
    const crownTargetColor = new THREE.Color();
    const emissiveTargetColor = new THREE.Color();
    const rootTargetColor = new THREE.Color();
    const tealHighlight = new THREE.Color(0x0d9488);

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);

      const activeTooth = selectedToothRef.current;
      // Smoothly hinge the upper & lower jaws around the rear TMJ pivot (auto-open on tooth selection)
      const targetJawOpen = activeTooth || jawOpenRef.current ? 1 : 0;
      jawOpenProgress += (targetJawOpen - jawOpenProgress) * 0.12;
      upperHinge.rotation.x = -0.17 * jawOpenProgress;
      lowerHinge.rotation.x = 0.18 * jawOpenProgress;

      if (activeTooth !== lastFocusedTooth) {
        lastFocusedTooth = activeTooth;
        triggerFocusCamera(activeTooth);
      }

      // Smoothly fade gums, palate, back wall & tongue when a tooth is focused to reveal its root(s)
      const targetTissueOpacity = activeTooth ? 0.12 : 1.0;
      for (const mat of oralTissueMaterials) {
        mat.opacity += (targetTissueOpacity - mat.opacity) * 0.14;
        const needsAlpha = mat.opacity < 0.985;
        if (mat.transparent !== needsAlpha) {
          mat.transparent = needsAlpha;
          mat.needsUpdate = true;
        }
        mat.depthWrite = !needsAlpha;
      }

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
        entry.rootMat.roughness += ((status === 'implant' ? 0.22 : 0.42) - entry.rootMat.roughness) * 0.14;

        const isExtracted = status === 'extracted' || status === 'missing';
        const baseOpacity = isExtracted ? 0.22 : 1.0;
        const targetOpacity = !hasSelection
          ? baseOpacity
          : isSelected
            ? isExtracted
              ? 0.56
              : 1.0
            : 0.13;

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
          if (status === 'healthy' || isExtracted) {
            emissiveTargetColor.copy(tealHighlight);
          } else {
            emissiveTargetColor.setHex(palette.emissive);
          }
          entry.crownMat.emissive.lerp(emissiveTargetColor, 0.15);
          entry.crownMat.emissiveIntensity +=
            ((status === 'healthy' ? 0.18 : 0.26) - entry.crownMat.emissiveIntensity) * 0.15;
          entry.rootMat.emissive.lerp(emissiveTargetColor, 0.15);
          entry.rootMat.emissiveIntensity += (0.14 - entry.rootMat.emissiveIntensity) * 0.15;
        } else {
          emissiveTargetColor.setHex(palette.emissive);
          entry.crownMat.emissive.lerp(emissiveTargetColor, 0.15);
          const restEmissive = status === 'healthy' || isExtracted ? 0 : 0.18;
          entry.crownMat.emissiveIntensity += (restEmissive - entry.crownMat.emissiveIntensity) * 0.15;
          entry.rootMat.emissiveIntensity += (0 - entry.rootMat.emissiveIntensity) * 0.15;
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

      {/* Top-right controls: Jaw Open/Close toggle & Reset camera */}
      <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setIsJawOpen((prev) => !prev)}
          aria-pressed={!isJawOpen}
          title={isJawOpen ? "Jag'ni yopish" : "Jag'ni ochish"}
          className="inline-flex h-8 items-center gap-1 rounded-full border border-white/80 bg-white/80 px-2.5 text-[11px] font-semibold text-slate-700 shadow-xs backdrop-blur-md transition hover:bg-white active:scale-95 dark:border-white/15 dark:bg-slate-950/70 dark:text-slate-200 dark:hover:bg-slate-900"
        >
          {isJawOpen ? (
            <ChevronsDownUp className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          ) : (
            <ChevronsUpDown className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          )}
          <span>{isJawOpen ? 'Yopish' : 'Ochish'}</span>
        </button>
        <button
          type="button"
          onClick={handleResetView}
          aria-label={t('tooth3dReset')}
          title={t('tooth3dReset')}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/80 bg-white/80 text-slate-700 shadow-xs backdrop-blur-md transition hover:bg-white active:scale-95 dark:border-white/15 dark:bg-slate-950/70 dark:text-slate-200 dark:hover:bg-slate-900"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
