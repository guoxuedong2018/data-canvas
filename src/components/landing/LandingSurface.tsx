'use client';

import { BrandLogo } from '@/components/BrandLogo';
import type { LandingStage } from '@/components/landing/AgenticCanvasScene';
import { BRAND_DOCS_URL, BRAND_LICENSE_URL, BRAND_NAME, BRAND_REPO_URL } from '@/lib/brand';
import { fetchGitHubStars, formatStarCount, normalizeAppUrl } from '@/lib/githubStars';
import { ArrowRight, BarChart3, Layers, RotateCcw, Table } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';

const AgenticCanvasScene = lazy(() =>
  import('@/components/landing/AgenticCanvasScene').then((m) => ({ default: m.AgenticCanvasScene })),
);

export interface LandingSurfaceProps {
  /**
   * - `app`（默认）：全栈工作台模式，点击登录/注册按钮触发站内 `onOpenAuth` 弹窗
   * - `static`：Cloudflare Pages 纯静态展示站模式，自适应跳转 `appUrl` 或 GitHub 开源仓库
   */
  mode?: 'app' | 'static';
  /** 静态站可选配置的在线工作台地址（如 `https://app.datacanvas.example`） */
  appUrl?: string;
  /** 站内认证弹窗打开状态（打开时禁用 Space 全局粒子坍缩快捷键） */
  isAuthDialogOpen?: boolean;
  onOpenAuth?: (tab: 'login' | 'register') => void;
}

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

function GitHubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M8 0C3.58 0 0 3.58 0 8a8.01 8.01 0 0 0 5.47 7.59c.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.5 7.5 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

export function LandingSurface({ mode = 'app', appUrl, isAuthDialogOpen = false, onOpenAuth }: LandingSurfaceProps) {
  const [sceneReady, setSceneReady] = useState(false);
  const [ordered, setOrdered] = useState(false);
  const [stage, setStage] = useState<LandingStage>('build');
  const [activeSeed, setActiveSeed] = useState<SeedPreset>(SCENARIO_SEEDS[0]);
  const [waveTrigger, setWaveTrigger] = useState(0);
  const [stars, setStars] = useState<number | null>(null);

  const resolvedAppUrl = normalizeAppUrl(appUrl);
  const starLabel = formatStarCount(stars);
  const isStaticOssOnly = mode === 'static' && !resolvedAppUrl;

  useEffect(() => {
    setSceneReady(true);
    const controller = new AbortController();
    fetchGitHubStars(controller.signal).then((count) => {
      if (!controller.signal.aborted && count !== null) {
        setStars(count);
      }
    });
    return () => controller.abort();
  }, []);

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isAuthDialogOpen || e.code !== 'Space' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      e.preventDefault();
      toggleCollapse();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthDialogOpen, toggleCollapse]);

  return (
    <div className="relative min-h-screen bg-[#060608] text-[#F5F5F7] selection:bg-white selection:text-[#060608]">
      {/* Persistent Full-Bleed GPU Three.js Order-from-Chaos Field */}
      {sceneReady && (
        <Suspense fallback={null}>
          <AgenticCanvasScene
            stage={stage}
            ordered={ordered}
            waveTrigger={waveTrigger}
            onCanvasToggle={toggleCollapse}
          />
        </Suspense>
      )}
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

          <div className="flex items-center gap-4">
            <a
              href={BRAND_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={starLabel ? `GitHub 开源仓库（${starLabel} Stars）` : 'GitHub 开源仓库'}
              className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-white/[0.1] bg-white/[0.02] text-xs font-medium text-zinc-300 hover:border-white/25 hover:text-[#F5F5F7] transition-colors"
            >
              <GitHubMark className="w-3.5 h-3.5 shrink-0" />
              <span>GitHub</span>
              {starLabel && (
                <>
                  <span aria-hidden="true" className="h-3 w-px bg-white/[0.14]" />
                  <span className="font-mono text-[11px] tabular-nums text-[#F5F5F7]">{starLabel}</span>
                </>
              )}
            </a>

            {mode === 'app' ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenAuth?.('login')}
                  className="text-xs font-medium text-zinc-400 hover:text-[#F5F5F7] transition-colors cursor-pointer"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth?.('register')}
                  className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-[#F5F5F7] text-[#060608] hover:bg-white transition-colors cursor-pointer"
                >
                  开始构建
                </button>
              </>
            ) : resolvedAppUrl ? (
              <>
                <a
                  href={`${resolvedAppUrl}/login`}
                  className="text-xs font-medium text-zinc-400 hover:text-[#F5F5F7] transition-colors"
                >
                  Sign in
                </a>
                <a
                  href={`${resolvedAppUrl}/login?mode=register`}
                  className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-[#F5F5F7] text-[#060608] hover:bg-white transition-colors"
                >
                  开始构建
                </a>
              </>
            ) : (
              <>
                <a
                  href={BRAND_DOCS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden sm:inline text-xs font-medium text-zinc-400 hover:text-[#F5F5F7] transition-colors"
                >
                  快速部署
                </a>
                <a
                  href={BRAND_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-[#F5F5F7] text-[#060608] hover:bg-white transition-colors"
                >
                  开源仓库
                </a>
              </>
            )}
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
          <span className="flex items-center gap-2 tabular-nums">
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
            {mode === 'app' ? (
              <button
                type="button"
                onClick={() => onOpenAuth?.('register')}
                className="group inline-flex items-center gap-2 px-5 py-2.5 rounded-md text-xs font-medium bg-[#F5F5F7] text-[#060608] hover:bg-white transition-colors cursor-pointer"
              >
                进入工作台
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
              </button>
            ) : isStaticOssOnly ? (
              <a
                href={BRAND_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex items-center gap-2 px-5 py-2.5 rounded-md text-xs font-medium bg-[#F5F5F7] text-[#060608] hover:bg-white transition-colors"
              >
                查看开源仓库
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
              </a>
            ) : (
              <a
                href={`${resolvedAppUrl}/login?mode=register`}
                className="group inline-flex items-center gap-2 px-5 py-2.5 rounded-md text-xs font-medium bg-[#F5F5F7] text-[#060608] hover:bg-white transition-colors"
              >
                进入工作台
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
              </a>
            )}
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
            <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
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
                      className={`inline-flex items-center gap-2 font-mono text-xs tabular-nums transition-colors ${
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
          {mode === 'app' ? (
            <button
              type="button"
              onClick={() => onOpenAuth?.('register')}
              className="group self-start md:self-auto inline-flex items-center gap-2 px-6 py-3 rounded-md text-xs font-medium bg-[#F5F5F7] text-[#060608] hover:bg-white transition-colors cursor-pointer"
            >
              免费开始使用
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
            </button>
          ) : isStaticOssOnly ? (
            <a
              href={BRAND_DOCS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="group self-start md:self-auto inline-flex items-center gap-2 px-6 py-3 rounded-md text-xs font-medium bg-[#F5F5F7] text-[#060608] hover:bg-white transition-colors"
            >
              5 分钟本地启动
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
            </a>
          ) : (
            <a
              href={`${resolvedAppUrl}/login?mode=register`}
              className="group self-start md:self-auto inline-flex items-center gap-2 px-6 py-3 rounded-md text-xs font-medium bg-[#F5F5F7] text-[#060608] hover:bg-white transition-colors"
            >
              免费开始使用
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
            </a>
          )}
        </div>

        <footer className="border-t border-white/[0.07]">
          <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between text-xs text-zinc-500">
            <div className="flex items-center gap-2">
              <BrandLogo width={16} height={16} className="text-zinc-400" />
              <span className="text-zinc-300 font-medium">{BRAND_NAME}</span>
            </div>
            <div className="flex items-center gap-4 font-mono text-[11px] tabular-nums">
              <a
                href={BRAND_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-zinc-300 transition-colors"
              >
                GitHub
              </a>
              <a
                href={BRAND_LICENSE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-zinc-300 transition-colors"
              >
                License
              </a>
              <span>
                © {new Date().getFullYear()} {BRAND_NAME}
              </span>
            </div>
          </div>
        </footer>
      </section>
    </div>
  );
}
