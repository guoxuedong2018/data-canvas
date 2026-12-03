'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  PerspectiveCamera,
  Points,
  Raycaster,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  SCULPTURE_FRAGMENT_SHADER,
  SCULPTURE_VERTEX_SHADER,
  buildSculpturalAttributes,
  createCalibrationReticle,
  createHorizonRing,
} from './sculpturalField';

export type LandingStage = 'build' | 'review' | 'analyze';

interface AgenticCanvasSceneProps {
  stage: LandingStage;
  ordered: boolean;
  waveTrigger: number;
  onCanvasToggle?: () => void;
}

export function AgenticCanvasScene({ stage, ordered, waveTrigger, onCanvasToggle }: AgenticCanvasSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<LandingStage>(stage);
  const orderedRef = useRef<boolean>(ordered);
  const onToggleRef = useRef(onCanvasToggle);
  const waveProgressRef = useRef<number>(1.0);
  const waveOriginRef = useRef<Vector3>(new Vector3(1.75, 0, 0));
  const lastTriggerRef = useRef<number>(waveTrigger);
  const [webglReady, setWebglReady] = useState(true);

  stageRef.current = stage;
  orderedRef.current = ordered;
  onToggleRef.current = onCanvasToggle;

  useEffect(() => {
    if (waveTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = waveTrigger;
      waveProgressRef.current = 0.0;
    }
  }, [waveTrigger]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglReady(false);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setClearColor(0x060608, 0);
    container.appendChild(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(42, container.clientWidth / Math.max(container.clientHeight, 1), 0.1, 100);
    camera.position.set(0, 0.25, 13.8);

    const particleCount = window.innerWidth < 768 ? 4608 : 9216;
    const attrs = buildSculpturalAttributes(particleCount);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(attrs.chaos, 3));
    geometry.setAttribute('aBuild', new BufferAttribute(attrs.build, 3));
    geometry.setAttribute('aReview', new BufferAttribute(attrs.review, 3));
    geometry.setAttribute('aAnalyze', new BufferAttribute(attrs.analyze, 3));
    geometry.setAttribute('aMeta', new BufferAttribute(attrs.meta, 4));

    const uniforms = {
      uTime: { value: 0 },
      uOrder: { value: prefersReducedMotion ? 1.0 : orderedRef.current ? 1.0 : 0.0 },
      uWaveProgress: { value: 1.0 },
      uWaveOrigin: { value: waveOriginRef.current },
      uMouseWorld: { value: new Vector3(999, 999, 0) },
      uMouseActive: { value: 0.0 },
      uPixelRatio: { value: dpr },
      uStageWeights: { value: new Vector3(1, 0, 0) },
    };

    const material = new ShaderMaterial({
      vertexShader: SCULPTURE_VERTEX_SHADER,
      fragmentShader: SCULPTURE_FRAGMENT_SHADER,
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });

    const points = new Points(geometry, material);
    scene.add(points);

    const outerHalo = createHorizonRing(5.6, 1.08, -0.22);
    const innerHalo = createHorizonRing(3.2, 0.92, 0.18);
    scene.add(outerHalo.loop);
    scene.add(innerHalo.loop);

    const reticle = createCalibrationReticle();
    scene.add(reticle.ring);

    const raycaster = new Raycaster();
    const pointerNdc = new Vector2(0, 0);
    const targetMouseWorld = new Vector3(1.75, 0, 0);
    const smoothMouseWorld = new Vector3(1.75, 0, 0);
    const planeNormal = new Vector3(0, 0, 1);
    let pointerInside = false;
    let scrollProgress = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      pointerInside = true;

      raycaster.setFromCamera(pointerNdc, camera);
      const denom = planeNormal.dot(raycaster.ray.direction);
      if (Math.abs(denom) > 1e-4) {
        const t = -planeNormal.dot(raycaster.ray.origin) / denom;
        if (t > 0) {
          targetMouseWorld.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, t);
        }
      }
    };

    const handlePointerLeave = () => {
      pointerInside = false;
    };

    const handleScroll = () => {
      const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
      scrollProgress = Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
    };

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    };

    const handleCanvasClick = () => {
      waveOriginRef.current.copy(smoothMouseWorld);
      onToggleRef.current?.();
    };

    renderer.domElement.addEventListener('click', handleCanvasClick);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize);
    handleScroll();

    let rafId = 0;
    const startTs = performance.now();
    let prevTs = startTs;

    const animate = (now: number) => {
      if (document.hidden) {
        prevTs = now;
        rafId = requestAnimationFrame(animate);
        return;
      }
      const dt = Math.min((now - prevTs) / 1000, 0.05);
      prevTs = now;
      const elapsed = (now - startTs) / 1000;

      uniforms.uTime.value = prefersReducedMotion ? 0 : elapsed;

      const targetOrder = prefersReducedMotion ? 1.0 : orderedRef.current ? 1.0 : 0.0;
      uniforms.uOrder.value += (targetOrder - uniforms.uOrder.value) * Math.min(dt * 3.8, 0.14);

      if (waveProgressRef.current < 1.0) {
        waveProgressRef.current = Math.min(1.0, waveProgressRef.current + dt * 0.88);
        uniforms.uWaveProgress.value = waveProgressRef.current;
      }

      smoothMouseWorld.lerp(targetMouseWorld, Math.min(dt * 8.5, 0.24));
      uniforms.uMouseWorld.value.copy(smoothMouseWorld);
      const targetActive = pointerInside && !prefersReducedMotion ? 1.0 : 0.0;
      uniforms.uMouseActive.value += (targetActive - uniforms.uMouseActive.value) * Math.min(dt * 5.0, 0.18);

      const st = stageRef.current;
      const sw = uniforms.uStageWeights.value;
      const stageLerp = Math.min(dt * 3.4, 0.12);
      sw.x += ((st === 'build' ? 1 : 0) - sw.x) * stageLerp;
      sw.y += ((st === 'review' ? 1 : 0) - sw.y) * stageLerp;
      sw.z += ((st === 'analyze' ? 1 : 0) - sw.z) * stageLerp;

      outerHalo.loop.rotation.z = elapsed * 0.04;
      innerHalo.loop.rotation.z = -elapsed * 0.06;
      outerHalo.mat.opacity = uniforms.uOrder.value * (0.045 + sw.y * 0.055);
      innerHalo.mat.opacity = uniforms.uOrder.value * (0.03 + sw.y * 0.06);

      reticle.ring.position.set(smoothMouseWorld.x, smoothMouseWorld.y, 0.12);
      reticle.ring.rotation.z = elapsed * 0.18;
      reticle.mat.opacity = uniforms.uMouseActive.value * (1.0 - uniforms.uOrder.value) * 0.2;

      const targetCamX = pointerNdc.x * 0.55 + (st === 'review' ? -0.45 : st === 'analyze' ? 0.55 : 0.1);
      const targetCamY = pointerNdc.y * 0.35 + (uniforms.uOrder.value > 0.5 ? -0.35 : 0.2) - scrollProgress * 0.6;
      const targetCamZ = 13.8 - uniforms.uOrder.value * 1.1 + (st === 'review' ? -0.35 : 0);
      camera.position.x += (targetCamX - camera.position.x) * 0.04;
      camera.position.y += (targetCamY - camera.position.y) * 0.04;
      camera.position.z += (targetCamZ - camera.position.z) * 0.04;
      camera.lookAt(0.7, -0.1, 0);

      const targetRotX = uniforms.uOrder.value * (st === 'build' ? -0.42 : st === 'analyze' ? -0.28 : -0.18);
      const targetRotY =
        uniforms.uOrder.value * (st === 'build' ? -0.16 : st === 'review' ? 0.12 : 0.18) +
        Math.sin(elapsed * 0.18) * 0.035 * uniforms.uOrder.value;
      points.rotation.x += (targetRotX - points.rotation.x) * 0.042;
      points.rotation.y += (targetRotY - points.rotation.y) * 0.042;

      renderer.render(scene, camera);

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(animate);
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('click', handleCanvasClick);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      geometry.dispose();
      material.dispose();
      outerHalo.geo.dispose();
      outerHalo.mat.dispose();
      innerHalo.geo.dispose();
      innerHalo.mat.dispose();
      reticle.geo.dispose();
      reticle.mat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (!webglReady) {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none bg-[#060608]"
        style={{
          backgroundImage: 'radial-gradient(circle at 55% 45%, rgba(255,255,255,0.06) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />
    );
  }

  return <div ref={containerRef} aria-hidden="true" className="fixed inset-0 z-0 cursor-crosshair" />;
}
