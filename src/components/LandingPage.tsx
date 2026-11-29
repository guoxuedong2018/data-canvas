'use client';

import { AuthDialog } from '@/components/AuthDialog';
import { BrandLogo } from '@/components/BrandLogo';
import type { LandingStage } from '@/components/landing/AgenticCanvasScene';
import { BRAND_NAME } from '@/lib/brand';
import { ArrowRight, BarChart3, Layers, RotateCcw, Table } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState } from 'react';

const AgenticCanvasScene = dynamic(
  () => import('@/components/landing/AgenticCanvasScene').then((m) => m.AgenticCanvasScene),
  { ssr: false },
);

interface SeedPreset {
  id: string;
  label: string;
  stage: LandingStage;
  readout: string;
}

const SCENARIO_SEEDS: SeedPreset[] = [
  {
    id: 'finance',
    label: '财报附注',
    stage: 'build',
    readout: '128 ROWS · 16 TYPED FIELDS · CHANGESET #42',
  },
  {
    id: 'eval',
    label: '多模态评测',
    stage: 'review',
    readout: '3-PLANE DIFF · HUMAN-IN-THE-LOOP · 100% REVERTIBLE',
  },
  {
    id: 'catalog',
    label: '商品治理',
    stage: 'analyze',
    readout: 'LIVE AGGREGATION · 0 SCHEMA DRIFT · WS + SSE',
  },
];

const ARCHITECTURE_ACTS: Array<{
  num: string;
  code: string;
  stage: LandingStage;
  icon: typeof Table;
  title: string;
  summary: string;
  spec: string;
}> = [
  {
    num: '01',
    code: 'BUILD',
    stage: 'build',
    icon: Table,
    title: '结构化构建',
    summary: 'Agent 批量抽取、清洗与归一化，直接写入 16 种规范字段表；服务端行/列/格持久锁与乐观版本护航多人并发。',
    spec: 'operations 唯一写入 · 持久锁并发',
  },
  {
    num: '02',
    code: 'REVIEW',
    stage: 'review',
    icon: Layers,
    title: '单记录画布审阅',
    summary: '把单条记录的原文、多模态附件与 Agent 产出平铺在同一聚焦画布，支持中途纠偏与整次 ChangeSet 一键回滚。',
    spec: '多模态画布 · 整批可审计撤销',
  },
  {
    num: '03',
    code: 'INSIGHT',
    stage: 'analyze',
    icon: BarChart3,
    title: '实时多维洞察',
    summary: '表格、画布与聚合看板共享同一底层数据真源，任何字段修正与状态变更毫秒级同步，消除割裂的静态报表。',
    spec: '唯一数据真源 · WS + SSE 同步',
  },
];

export function LandingPage() {
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [authDialogTab, setAuthDialogTab] = useState<'login' | 'register'>('login');
  const [ordered, setOrdered] = useState(false);
  const [stage, setStage] = useState<LandingStage>('build');
  const [activeSeed, setActiveSeed] = useState<SeedPreset>(SCENARIO_SEEDS[0]);
  const [waveTrigger, setWaveTrigger] = useState(0);

  const openLogin = () => {
    setAuthDialogTab('login');
    setAuthDialogOpen(true);
  };

  const openRegister = () => {
    setAuthDialogTab('register');
    setAuthDialogOpen(true);
  };

  const toggleCollapse = useCallback(() => {
    setOrdered((prev) => !prev);
    setWaveTrigger((n) => n + 1);
  }, []);

  const triggerSeed = useCallback((seed: SeedPreset) => {
    setActiveSeed(seed);
    setStage(seed.stage);
    setOrdered(true);
    setWaveTrigger((n) => n + 1);
  }, []);

  const focusAct = useCallback((nextStage: LandingStage) => {
    setStage(nextStage);
    setOrdered(true);
  }, []);

  // Spacebar shortcut for the signature Collapse-to-Order moment (disabled when dialog is open or typing)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (authDialogOpen || e.code !== 'Space' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      e.preventDefault();
      toggleCollapse();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authDialogOpen, toggleCollapse]);

  return (
    <div className="relative min-h-screen bg-[#060608] text-[#F5F5F7] selection:bg-white selection:text-[#060608]">
      {/* Persistent Full-Bleed GPU Three.js Order-from-Chaos Field */}
      <AgenticCanvasScene stage={stage} ordered={ordered} waveTrigger={waveTrigger} onCanvasToggle={toggleCollapse} />
      {/* Subtle left-edge archival scrim so editorial typography stays razor-legible over bright particles */}
      <div
        aria-hidden="true"
        className="fixed inset-y-0 left-0 w-full md:w-[52%] z-[1] pointer-events-none bg-gradient-to-r from-[#060608]/85 via-[#060608]/40 to-transparent"
      />

      {/* Minimalist Architectural Navigation */}
      <header className="fixed top-0 inset-x-0 z-40 h-14 border-b border-white/[0.07] bg-[#060608]/75 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-6 flex items-center justify-between">
          <a href="#top" className="flex items-center gap-2.5 group">
            <BrandLogo width={22} height={22} className="text-[#F5F5F7]" />
            <span className="text-sm font-medium tracking-tight text-[#F5F5F7]">{BRAND_NAME}</span>
          </a>

          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={openLogin}
              className="text-xs font-medium text-zinc-400 hover:text-[#F5F5F7] transition-colors cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={openRegister}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-[#F5F5F7] text-[#060608] hover:bg-white transition-colors cursor-pointer"
            >
              开始构建
            </button>
          </div>
        </div>
      </header>

      {/* ===== ACT 0: 100svh Signature Interactive Stage ===== */}
      <section
        id="top"
        className="relative z-10 min-h-[100svh] flex flex-col justify-between pt-20 pb-8 px-6 max-w-7xl mx-auto pointer-events-none"
      >
        {/* Quiet Top Telemetry Strip */}
        <div className="flex items-center justify-between text-[11px] font-mono tracking-wider text-zinc-500 pt-2">
          <span>{'00 // AGENTIC DATA WORKBENCH'}</span>
          <span className="flex items-center gap-2">
            <span
              className={`w-1.5 h-1.5 rounded-full transition-colors duration-300 ${
                ordered ? 'bg-[#F5F5F7]' : 'bg-zinc-600'
              }`}
            />
            {ordered ? `ORDERED · ${stage.toUpperCase()}` : 'CHAOS · 9,216 FRAGMENTS'}
          </span>
        </div>

        {/* Left-Anchored Editorial Statement (leaves open stage for Three.js interaction) */}
        <div className="my-auto py-12 max-w-xl">
          <h1 className="text-4xl sm:text-5xl md:text-[58px] font-medium tracking-[-0.035em] leading-[1.08] text-[#F5F5F7]">
            混沌归序，
            <br />由 Agent 驱动。
          </h1>
          <p className="mt-5 text-sm md:text-[15px] text-zinc-400 leading-relaxed max-w-md font-normal">
            面向多行业团队的结构化数据工作台。让 Agent 接管非结构化抽取与清洗，让人专注于规则定义、审阅与决策。
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3 pointer-events-auto">
            <button
              type="button"
              onClick={openRegister}
              className="group inline-flex items-center gap-2 px-5 py-2.5 rounded-md text-xs font-medium bg-[#F5F5F7] text-[#060608] hover:bg-white transition-colors cursor-pointer"
            >
              进入工作台
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
            </button>
            <button
              type="button"
              onClick={toggleCollapse}
              className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-md text-xs font-medium text-zinc-300 border border-white/[0.12] bg-[#060608]/60 hover:border-white/30 hover:text-white transition-colors cursor-pointer"
            >
              {ordered && <RotateCcw className="w-3.5 h-3.5 text-zinc-400" />}
              <span>{ordered ? '释放回混沌' : '执行结构化坍缩'}</span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 border border-white/[0.14] rounded">
                SPACE
              </kbd>
            </button>
          </div>
        </div>

        {/* Bottom Hairline Command Rail: The Single Memorable Interaction Cue */}
        <div className="pt-4 border-t border-white/[0.08] flex flex-col md:flex-row md:items-center justify-between gap-4 pointer-events-auto">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="font-mono text-[11px] text-zinc-500">
              {ordered ? `→ ${activeSeed.readout}` : '移动光标校准局部数据 · 点击空白处或按 Space 触发全局坍缩'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-mono text-zinc-600 mr-1 hidden sm:inline">TRY:</span>
            {SCENARIO_SEEDS.map((seed) => {
              const isSelected = ordered && activeSeed.id === seed.id;
              return (
                <button
                  key={seed.id}
                  type="button"
                  onClick={() => triggerSeed(seed)}
                  className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer border ${
                    isSelected
                      ? 'border-white/30 bg-white/[0.08] text-[#F5F5F7]'
                      : 'border-white/[0.08] text-zinc-400 hover:text-zinc-200 hover:border-white/20'
                  }`}
                >
                  {seed.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===== ACT 1-3: Ultra-Restrained Three-Act Architectural Blueprint ===== */}
      <section className="relative z-10 border-t border-white/[0.08] bg-[#060608]/70 backdrop-blur-[2px]">
        <div className="max-w-7xl mx-auto px-6 py-28">
          <div className="grid lg:grid-cols-12 gap-8 pb-16 border-b border-white/[0.08]">
            <div className="lg:col-span-4 font-mono text-[11px] tracking-[0.2em] text-zinc-500 pt-1">
              {'ARCHITECTURE // 01 — 03'}
            </div>
            <div className="lg:col-span-8">
              <h2 className="text-2xl md:text-4xl font-medium tracking-[-0.025em] text-[#F5F5F7]">
                同一份数据真源，三种精密工作态。
              </h2>
            </div>
          </div>

          <div className="divide-y divide-white/[0.08]">
            {ARCHITECTURE_ACTS.map((act) => {
              const Icon = act.icon;
              const isActive = ordered && stage === act.stage;
              return (
                <button
                  key={act.num}
                  type="button"
                  onMouseEnter={() => focusAct(act.stage)}
                  onClick={() => focusAct(act.stage)}
                  className="w-full text-left py-10 grid lg:grid-cols-12 gap-6 items-baseline group transition-colors cursor-pointer"
                >
                  <div className="lg:col-span-4 flex items-center gap-4">
                    <span
                      className={`inline-flex items-center gap-2 font-mono text-xs transition-colors ${
                        isActive ? 'text-[#F5F5F7]' : 'text-zinc-600 group-hover:text-zinc-400'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 stroke-[1.6]" />
                      {act.num} / {act.code}
                    </span>
                    <span
                      className={`text-lg md:text-xl font-medium tracking-tight transition-colors ${
                        isActive ? 'text-[#F5F5F7]' : 'text-zinc-300 group-hover:text-[#F5F5F7]'
                      }`}
                    >
                      {act.title}
                    </span>
                  </div>

                  <p className="lg:col-span-5 text-sm text-zinc-400 leading-relaxed group-hover:text-zinc-300 transition-colors">
                    {act.summary}
                  </p>

                  <div className="lg:col-span-3 lg:text-right font-mono text-[11px] text-zinc-500">{act.spec}</div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===== Minimalist Closing Statement & Single-Row Footer ===== */}
      <section className="relative z-10 border-t border-white/[0.08] bg-[#060608]/85">
        <div className="max-w-7xl mx-auto px-6 py-24 flex flex-col md:flex-row md:items-end justify-between gap-10">
          <h2 className="text-2xl md:text-4xl font-medium tracking-[-0.025em] leading-snug text-[#F5F5F7] max-w-xl">
            把重复的数据整理交给 Agent，
            <br />
            <span className="text-zinc-500">把判断与定义留给人。</span>
          </h2>
          <button
            type="button"
            onClick={openRegister}
            className="group self-start md:self-auto inline-flex items-center gap-2 px-6 py-3 rounded-md text-xs font-medium bg-[#F5F5F7] text-[#060608] hover:bg-white transition-colors cursor-pointer"
          >
            免费开始使用
            <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>

        <footer className="border-t border-white/[0.07]">
          <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between text-xs text-zinc-500">
            <div className="flex items-center gap-2">
              <BrandLogo width={16} height={16} className="text-zinc-400" />
              <span className="text-zinc-300 font-medium">{BRAND_NAME}</span>
            </div>
            <span className="font-mono text-[11px]">
              © {new Date().getFullYear()} {BRAND_NAME}
            </span>
          </div>
        </footer>
      </section>

      <AuthDialog open={authDialogOpen} onOpenChange={setAuthDialogOpen} defaultMode={authDialogTab} />
    </div>
  );
}
