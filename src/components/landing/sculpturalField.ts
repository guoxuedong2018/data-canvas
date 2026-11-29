import { BufferAttribute, BufferGeometry, Color, LineBasicMaterial, LineLoop } from 'three';

export const SCULPTURE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOrder;
  uniform float uWaveProgress;
  uniform vec3 uWaveOrigin;
  uniform vec3 uMouseWorld;
  uniform float uMouseActive;
  uniform float uPixelRatio;
  uniform vec3 uStageWeights;

  attribute vec3 aBuild;
  attribute vec3 aReview;
  attribute vec3 aAnalyze;
  attribute vec4 aMeta; // x: phase, y: sizeBias, z: radialSeed, w: emphasis (0=filament, 1=anchor node)

  varying float vOrder;
  varying float vWaveCrest;
  varying float vDepth;
  varying float vHover;
  varying float vEmphasis;
  varying float vHeight;

  void main() {
    vec3 structuredPos =
      aBuild * uStageWeights.x +
      aReview * uStageWeights.y +
      aAnalyze * uStageWeights.z;

    float t = uTime * 0.42;
    float buildRipple = sin(structuredPos.x * 0.55 - t * 1.1) * cos(structuredPos.y * 0.48 + t * 0.6) * 0.14;
    float reviewPulse = sin(length(structuredPos.xy - vec2(1.75, 0.0)) * 1.4 - t * 1.3) * 0.06;
    float analyzeFlow = sin(structuredPos.x * 0.65 - t * 0.9) * 0.07;

    structuredPos.z += (
      buildRipple * uStageWeights.x +
      reviewPulse * uStageWeights.y +
      analyzeFlow * uStageWeights.z
    ) * uOrder;

    float ct = uTime * 0.24 + aMeta.x * 6.2831;
    vec3 chaosPos = position + vec3(
      sin(ct + position.y * 0.4) * 0.32,
      cos(ct * 0.8 + position.x * 0.35) * 0.26,
      sin(ct * 0.6 + position.z * 0.45) * 0.22
    );

    float distFromOrigin = length(structuredPos.xy - uWaveOrigin.xy);
    float radialDelay = clamp(distFromOrigin / 13.5, 0.0, 1.0) * 0.44;
    float localGlobalOrder = smoothstep(
      radialDelay,
      min(1.0, radialDelay + 0.56),
      clamp(uOrder * 1.18 - aMeta.z * 0.12, 0.0, 1.0)
    );

    float mouseDistChaos = length(chaosPos.xy - uMouseWorld.xy);
    float mouseDistStruct = length(structuredPos.xy - uMouseWorld.xy);
    float mouseProximity = 1.0 - smoothstep(0.5, 3.6, min(mouseDistChaos, mouseDistStruct));
    float hoverSnap = mouseProximity * uMouseActive * (1.0 - localGlobalOrder);

    float finalOrder = clamp(localGlobalOrder + hoverSnap * 0.96, 0.0, 1.0);

    float waveFront = uWaveProgress * 15.5;
    float waveBand = exp(-pow((distFromOrigin - waveFront) * 1.25, 2.0)) * (1.0 - smoothstep(0.72, 1.0, uWaveProgress));

    vec3 finalPos = mix(chaosPos, structuredPos, finalOrder);
    finalPos.z += waveBand * 0.45;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float emphasis = aMeta.w;
    float filamentSize = mix(1.45, 1.55, finalOrder) + aMeta.y * 0.45;
    float anchorSize = mix(1.8, 3.15, finalOrder) + aMeta.y * 0.55;
    float baseSize = mix(filamentSize, anchorSize, emphasis) + waveBand * 1.35 + hoverSnap * 0.75;

    gl_PointSize = clamp(baseSize * uPixelRatio * (11.5 / max(-mvPosition.z, 2.0)), 1.0, 7.5);

    vOrder = finalOrder;
    vWaveCrest = waveBand;
    vHover = hoverSnap;
    vEmphasis = emphasis;
    vDepth = clamp((-mvPosition.z - 5.5) / 14.5, 0.0, 1.0);
    vHeight = clamp((structuredPos.z + 1.8) / 3.6, 0.0, 1.0);
  }
`;

export const SCULPTURE_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  varying float vOrder;
  varying float vWaveCrest;
  varying float vDepth;
  varying float vHover;
  varying float vEmphasis;
  varying float vHeight;

  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float dist = length(centered);
    if (dist > 0.5) discard;

    float filamentMask = 1.0 - smoothstep(0.18, 0.48, dist);
    float anchorCore = exp(-dist * 5.8);
    float anchorRing = 1.0 - smoothstep(0.08, 0.48, dist);
    float shapeAlpha = mix(filamentMask, clamp(anchorCore + anchorRing * 0.45, 0.0, 1.0), vEmphasis);

    vec3 chaosColor = vec3(0.30, 0.32, 0.37);
    vec3 filamentColor = mix(vec3(0.56, 0.59, 0.65), vec3(0.84, 0.86, 0.90), vHeight);
    vec3 anchorColor = vec3(0.98, 0.99, 1.0);
    vec3 waveGlint = vec3(0.68, 0.83, 1.0);

    vec3 orderedColor = mix(filamentColor, anchorColor, vEmphasis * 0.9 + vHeight * 0.25);
    vec3 color = mix(chaosColor, orderedColor, vOrder);
    color = mix(color, waveGlint, clamp(vWaveCrest * 0.78 + vHover * 0.22, 0.0, 0.85));

    float baseAlpha = mix(0.28, mix(0.46, 0.94, vEmphasis), vOrder);
    float alpha = baseAlpha * shapeAlpha * (1.0 - vDepth * 0.46);
    alpha = clamp(alpha + vWaveCrest * 0.32, 0.0, 0.98);

    gl_FragColor = vec4(color, alpha);
  }
`;

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvasSurfaceZ(u: number, v: number): number {
  const wave1 = Math.sin(u * Math.PI * 1.65) * Math.cos(v * Math.PI * 1.1) * 1.05;
  const wave2 = Math.cos((u * 1.2 + v * 0.9) * Math.PI) * 0.38;
  const saddle = (u * u - v * v) * 0.35;
  return wave1 + wave2 + saddle;
}

function contourElevation(u: number, v: number): number {
  const p1 = Math.exp(-((u + 0.32) ** 2 / 0.14 + (v - 0.12) ** 2 / 0.18)) * 2.45;
  const p2 = Math.exp(-((u - 0.26) ** 2 / 0.12 + (v + 0.16) ** 2 / 0.15)) * 2.95;
  const p3 = Math.exp(-((u - 0.04) ** 2 / 0.22 + (v - 0.32) ** 2 / 0.14)) * 1.55;
  const p4 = Math.exp(-((u + 0.42) ** 2 / 0.18 + (v + 0.35) ** 2 / 0.16)) * 1.15;
  return p1 + p2 + p3 + p4 - 0.95;
}

export function buildSculpturalAttributes(total: number) {
  const rand = createRng(20261128);
  const centerX = 1.75;

  const chaos = new Float32Array(total * 3);
  const build = new Float32Array(total * 3);
  const review = new Float32Array(total * 3);
  const analyze = new Float32Array(total * 3);
  const meta = new Float32Array(total * 4);

  const buildLongCount = Math.floor(total * 0.58);
  const buildCrossCount = Math.floor(total * 0.27);
  const longLines = 22;
  const crossLines = 14;
  const canvasSpanX = 11.4;
  const canvasSpanY = 6.6;

  const reviewRingCount = Math.floor(total * 0.58);
  const reviewSpokeCount = Math.floor(total * 0.16);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const contourLines = 26;

  for (let i = 0; i < total; i++) {
    const i3 = i * 3;
    const i4 = i * 4;

    // 0. Chaos: atmospheric spatial nebula
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const radius = 2.0 + rand() ** 0.72 * 8.2;
    chaos[i3] = Math.sin(phi) * Math.cos(theta) * radius * 1.45 + 1.0;
    chaos[i3 + 1] = Math.sin(phi) * Math.sin(theta) * radius * 0.74;
    chaos[i3 + 2] = Math.cos(phi) * radius * 0.52 - 0.8;

    // 1. Build: Parametric Woven Data Canvas + crystalline intersection anchors
    let emphasis = 0.0;
    if (i < buildLongCount) {
      const lineIdx = i % longLines;
      const t = Math.floor(i / longLines) / Math.max(Math.floor(buildLongCount / longLines) - 1, 1);
      const u = t * 2 - 1;
      const v = (lineIdx / (longLines - 1)) * 2 - 1;
      build[i3] = centerX + u * (canvasSpanX * 0.5);
      build[i3 + 1] = v * (canvasSpanY * 0.5);
      build[i3 + 2] = canvasSurfaceZ(u, v);
      emphasis = 0.08;
    } else if (i < buildLongCount + buildCrossCount) {
      const j = i - buildLongCount;
      const lineIdx = j % crossLines;
      const t = Math.floor(j / crossLines) / Math.max(Math.floor(buildCrossCount / crossLines) - 1, 1);
      const u = (lineIdx / (crossLines - 1)) * 2 - 1;
      const v = t * 2 - 1;
      build[i3] = centerX + u * (canvasSpanX * 0.5);
      build[i3 + 1] = v * (canvasSpanY * 0.5);
      build[i3 + 2] = canvasSurfaceZ(u, v);
      emphasis = 0.12;
    } else {
      const k = i - (buildLongCount + buildCrossCount);
      const nodeIdx = k % (longLines * crossLines);
      const cx = nodeIdx % crossLines;
      const ly = Math.floor(nodeIdx / crossLines);
      const u = (cx / (crossLines - 1)) * 2 - 1;
      const v = (ly / (longLines - 1)) * 2 - 1;
      const jitter = (rand() - 0.5) * 0.025;
      build[i3] = centerX + u * (canvasSpanX * 0.5) + jitter;
      build[i3 + 1] = v * (canvasSpanY * 0.5) + jitter;
      build[i3 + 2] = canvasSurfaceZ(u, v) + 0.03;
      emphasis = 0.95;
    }

    // 2. Review: Optical Calibration Astrolabe (concentric rings + Fibonacci focus core)
    if (i < reviewRingCount) {
      const ringCount = 10;
      const ringIdx = i % ringCount;
      const perRing = Math.max(Math.floor(reviewRingCount / ringCount), 1);
      const seg = Math.floor(i / ringCount);
      const angle = (seg / perRing) * Math.PI * 2 + ringIdx * 0.25;
      const r = 1.65 + (ringIdx / (ringCount - 1)) * 3.15;
      const tiltZ = Math.sin(angle * 2 + ringIdx * 0.6) * (0.18 + ringIdx * 0.055);
      review[i3] = centerX + Math.cos(angle) * r;
      review[i3 + 1] = Math.sin(angle) * r * 0.88;
      review[i3 + 2] = tiltZ + (ringIdx - 4.5) * 0.12;
    } else if (i < reviewRingCount + reviewSpokeCount) {
      const j = i - reviewRingCount;
      const spokes = 8;
      const spokeIdx = j % spokes;
      const t = Math.floor(j / spokes) / Math.max(Math.floor(reviewSpokeCount / spokes) - 1, 1);
      const angle = (spokeIdx / spokes) * Math.PI * 2;
      const r = 1.45 + t * 3.45;
      review[i3] = centerX + Math.cos(angle) * r;
      review[i3 + 1] = Math.sin(angle) * r * 0.88;
      review[i3 + 2] = (t - 0.5) * 0.45;
    } else {
      const k = i - (reviewRingCount + reviewSpokeCount);
      const coreTotal = Math.max(total - reviewRingCount - reviewSpokeCount, 1);
      const frac = k / coreTotal;
      const r = Math.sqrt(frac) * 1.38;
      const angle = k * goldenAngle;
      review[i3] = centerX + Math.cos(angle) * r;
      review[i3 + 1] = Math.sin(angle) * r * 0.88;
      review[i3 + 2] = 0.85 + Math.cos(frac * Math.PI * 0.5) * 0.55;
      if (frac < 0.35) emphasis = Math.max(emphasis, 0.72);
    }

    // 3. Analyze: Harmonic Contour Topography (layered 3D elevation ridges)
    const ridgeIdx = i % contourLines;
    const perRidge = Math.max(Math.floor(total / contourLines), 1);
    const step = Math.floor(i / contourLines);
    const u = (step / Math.max(perRidge - 1, 1)) * 2 - 1;
    const v = (ridgeIdx / (contourLines - 1)) * 2 - 1;
    const elev = contourElevation(u, v);

    analyze[i3] = centerX + u * 5.6;
    analyze[i3 + 1] = v * 3.15 + elev * 0.55;
    analyze[i3 + 2] = elev * 0.85;
    if (elev > 1.25) emphasis = Math.max(emphasis, 0.65);

    meta[i4] = rand();
    meta[i4 + 1] = rand();
    meta[i4 + 2] = rand();
    meta[i4 + 3] = emphasis;
  }

  return { chaos, build, review, analyze, meta };
}

export function createHorizonRing(radius: number, tiltX: number, tiltY: number) {
  const segments = 96;
  const verts = new Float32Array(segments * 3);
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    verts[i * 3] = Math.cos(a) * radius;
    verts[i * 3 + 1] = Math.sin(a) * radius;
    verts[i * 3 + 2] = 0;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(verts, 3));
  const mat = new LineBasicMaterial({
    color: new Color('#ffffff'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const loop = new LineLoop(geo, mat);
  loop.position.set(1.75, 0, -0.2);
  loop.rotation.set(tiltX, tiltY, 0);
  return { loop, geo, mat };
}

export function createCalibrationReticle() {
  const segments = 64;
  const verts = new Float32Array(segments * 3);
  const r = 1.9;
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    verts[i * 3] = Math.cos(a) * r;
    verts[i * 3 + 1] = Math.sin(a) * r;
    verts[i * 3 + 2] = 0.1;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(verts, 3));
  const mat = new LineBasicMaterial({
    color: new Color('#e4e4e7'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  return { ring: new LineLoop(geo, mat), geo, mat };
}
