'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { AuthDialog } from '@/components/AuthDialog';
import { QianjiLogo } from '@/components/QianjiLogo';
import { 
  Zap, 
  BarChart3, 
  Users, 
  Table2, 
  Layers, 
  ArrowRight,
  Database,
  LineChart,
  Shield
} from 'lucide-react';

// ============ 动画 Hooks ============

// 滚动触发动画 Hook
function useScrollAnimation(threshold = 0.1) {
  const ref = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { threshold }
    );

    if (ref.current) {
      observer.observe(ref.current);
    }

    return () => observer.disconnect();
  }, [threshold]);

  return { ref, isVisible };
}

// 数字递增动画 Hook
function useCountUp(end: number, duration = 2000, start = 0, isActive = true) {
  const [count, setCount] = useState(start);

  useEffect(() => {
    if (!isActive) return;

    let startTime: number | null = null;
    let animationFrame: number;

    const animate = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const progress = Math.min((timestamp - startTime) / duration, 1);
      
      // easeOutExpo 缓动函数
      const easeProgress = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      setCount(Math.floor(easeProgress * (end - start) + start));

      if (progress < 1) {
        animationFrame = requestAnimationFrame(animate);
      }
    };

    animationFrame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrame);
  }, [end, duration, start, isActive]);

  return count;
}

// ============ 动画组件 ============

// 滚动渐入组件
function FadeInSection({ 
  children, 
  className = '', 
  delay = 0,
  direction = 'up' 
}: { 
  children: React.ReactNode; 
  className?: string;
  delay?: number;
  direction?: 'up' | 'down' | 'left' | 'right';
}) {
  const { ref, isVisible } = useScrollAnimation();
  
  const directionStyles = {
    up: 'translate-y-8',
    down: '-translate-y-8',
    left: 'translate-x-8',
    right: '-translate-x-8',
  };

  return (
    <div
      ref={ref}
      className={`transition-all duration-700 ease-out ${className}`}
      style={{ 
        transitionDelay: `${delay}ms`,
        opacity: isVisible ? 1 : 0,
        transform: isVisible ? 'translate(0, 0)' : undefined,
      }}
    >
      <div className={`${!isVisible ? directionStyles[direction] : ''} transition-transform duration-700 ease-out`} style={{ transitionDelay: `${delay}ms` }}>
        {children}
      </div>
    </div>
  );
}

// 统计数字组件
function AnimatedStat({ 
  icon: Icon, 
  value, 
  label, 
  color,
  delay = 0 
}: { 
  icon: React.ComponentType<{ className?: string }>;
  value: string;
  label: string;
  color: string;
  delay?: number;
}) {
  const { ref, isVisible } = useScrollAnimation();
  
  // 解析数字和后缀
  const numMatch = value.match(/^([\d.]+)(.*)$/);
  const numValue = numMatch ? parseFloat(numMatch[1]) : 0;
  const suffix = numMatch ? numMatch[2] : value;
  const isPercentage = value.includes('%') || value.includes('.');
  
  const animatedValue = useCountUp(
    isPercentage ? numValue * 10 : numValue, 
    2000, 
    0, 
    isVisible
  );
  
  const displayValue = isPercentage 
    ? (animatedValue / 10).toFixed(1) 
    : animatedValue.toLocaleString();

  return (
    <div 
      ref={ref}
      className="p-6 group"
      style={{ transitionDelay: `${delay}ms` }}
    >
      <Icon className={`w-8 h-8 ${color} mx-auto mb-4 opacity-80 group-hover:scale-110 transition-transform duration-300`} />
      <div className="text-3xl font-bold mb-1">
        {numMatch ? displayValue + suffix : value}
      </div>
      <div className="text-slate-500 text-sm">{label}</div>
    </div>
  );
}

// 浮动卡片组件
function FloatingCard({ 
  children, 
  className = '',
  delay = 0,
  amplitude = 10,
}: { 
  children: React.ReactNode; 
  className?: string;
  delay?: number;
  amplitude?: number;
}) {
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    let animationFrame: number;
    const startTime = Date.now() + delay;
    
    const animate = () => {
      const elapsed = Date.now() - startTime;
      const newOffset = Math.sin(elapsed / 2000) * amplitude;
      setOffset(newOffset);
      animationFrame = requestAnimationFrame(animate);
    };

    animationFrame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrame);
  }, [delay, amplitude]);

  return (
    <div 
      className={className}
      style={{ transform: `translateY(${offset}px)` }}
    >
      {children}
    </div>
  );
}

// 流动连接线组件 - 类似工作流编辑器效果
function FlowingConnections() {
  return (
    <svg 
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ overflow: 'visible' }}
    >
      <defs>
        {/* 流动渐变 */}
        <linearGradient id="flowGradient1" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="rgba(59, 130, 246, 0)" />
          <stop offset="50%" stopColor="rgba(59, 130, 246, 0.6)" />
          <stop offset="100%" stopColor="rgba(59, 130, 246, 0)" />
        </linearGradient>
        <linearGradient id="flowGradient2" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="rgba(139, 92, 246, 0)" />
          <stop offset="50%" stopColor="rgba(139, 92, 246, 0.6)" />
          <stop offset="100%" stopColor="rgba(139, 92, 246, 0)" />
        </linearGradient>
        <linearGradient id="flowGradient3" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="rgba(6, 182, 212, 0)" />
          <stop offset="50%" stopColor="rgba(6, 182, 212, 0.6)" />
          <stop offset="100%" stopColor="rgba(6, 182, 212, 0)" />
        </linearGradient>
      </defs>
      
      {/* 连接线1: 数据分析卡片 -> 数据表格卡片 */}
      <path
        d="M 80 80 Q 120 120, 160 100"
        fill="none"
        stroke="url(#flowGradient1)"
        strokeWidth="2"
        strokeDasharray="8 4"
        className="animate-flow-dash"
        style={{ animationDelay: '0s' }}
      />
      
      {/* 连接线2: 数据表格卡片 -> 团队协作卡片 */}
      <path
        d="M 180 130 Q 140 180, 100 200"
        fill="none"
        stroke="url(#flowGradient2)"
        strokeWidth="2"
        strokeDasharray="8 4"
        className="animate-flow-dash"
        style={{ animationDelay: '0.5s' }}
      />
      
      {/* 连接线3: 循环回到顶部 */}
      <path
        d="M 60 200 Q 20 150, 40 80"
        fill="none"
        stroke="url(#flowGradient3)"
        strokeWidth="2"
        strokeDasharray="8 4"
        className="animate-flow-dash"
        style={{ animationDelay: '1s' }}
      />

      {/* 流动的光点 */}
      <circle r="3" fill="#3b82f6" className="animate-flow-dot-1">
        <animateMotion
          dur="3s"
          repeatCount="indefinite"
          path="M 80 80 Q 120 120, 160 100"
        />
      </circle>
      <circle r="3" fill="#8b5cf6" className="animate-flow-dot-2">
        <animateMotion
          dur="3s"
          repeatCount="indefinite"
          path="M 180 130 Q 140 180, 100 200"
        />
      </circle>
      <circle r="3" fill="#06b6d4" className="animate-flow-dot-3">
        <animateMotion
          dur="3s"
          repeatCount="indefinite"
          path="M 60 200 Q 20 150, 40 80"
        />
      </circle>
    </svg>
  );
}

// 数据流动粒子效果
function DataFlowParticles() {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {/* 流动的数据粒子 */}
      {[...Array(6)].map((_, i) => (
        <div
          key={i}
          className="absolute w-1 h-1 bg-cyan-400/60 rounded-full animate-particle-flow"
          style={{
            left: `${10 + i * 15}%`,
            animationDelay: `${i * 0.5}s`,
            animationDuration: `${3 + i * 0.5}s`,
          }}
        />
      ))}
      {/* 脉冲节点 */}
      {[
        { top: '20%', left: '15%', color: 'bg-blue-400' },
        { top: '60%', left: '25%', color: 'bg-violet-400' },
        { top: '40%', left: '75%', color: 'bg-cyan-400' },
        { top: '80%', left: '60%', color: 'bg-emerald-400' },
      ].map((node, i) => (
        <div
          key={i}
          className={`absolute w-2 h-2 ${node.color} rounded-full`}
          style={{ top: node.top, left: node.left }}
        >
          <div 
            className={`absolute inset-0 ${node.color} rounded-full animate-ping`}
            style={{ animationDelay: `${i * 0.3}s`, animationDuration: '2s' }}
          />
        </div>
      ))}
    </div>
  );
}

export function LandingPage() {
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  const handleGetStarted = () => {
    setAuthMode('register');
    setAuthDialogOpen(true);
  };

  const handleLogin = () => {
    setAuthMode('login');
    setAuthDialogOpen(true);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-white overflow-hidden">
      {/* Ambient background effects */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 -left-32 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 -right-32 w-96 h-96 bg-violet-500/10 rounded-full blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-cyan-500/5 rounded-full blur-3xl" />
      </div>

      {/* Navigation */}
      <nav className="relative z-10 flex items-center justify-between px-8 py-6 max-w-7xl mx-auto">
        <div className="flex items-center gap-2">
<QianjiLogo />
          <span className="text-2xl font-bold tracking-tight">千机</span>
        </div>
        <div className="flex items-center gap-4">
          <Button 
            variant="ghost" 
            className="text-slate-300 hover:text-white hover:bg-white/10"
            onClick={handleLogin}
          >
            登录
          </Button>
          <Button 
            className="bg-white text-slate-900 hover:bg-slate-100 font-medium"
            onClick={handleGetStarted}
          >
            开始使用
          </Button>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative z-10 px-8 pt-20 pb-32 max-w-7xl mx-auto">
        <div className="max-w-4xl">
          <FadeInSection delay={0}>
            <div className="inline-flex items-center gap-2 px-4 py-2 bg-white/5 border border-white/10 rounded-full text-sm text-slate-300 mb-8 hover:bg-white/10 transition-colors cursor-default">
              <Zap className="w-4 h-4 text-cyan-400 animate-pulse" />
              <span>实时协作 · 极速响应</span>
            </div>
          </FadeInSection>
          
          <FadeInSection delay={100}>
            <h1 className="text-5xl md:text-7xl font-bold leading-tight tracking-tight mb-6">
              <span className="bg-gradient-to-r from-white via-white to-slate-400 bg-clip-text text-transparent">
                敏捷数据
              </span>
              <span>  </span>
              <span className="bg-gradient-to-r from-blue-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent animate-gradient bg-[length:200%_auto]">
                可视洞察
              </span>
            </h1>
          </FadeInSection>
          
<FadeInSection delay={200}>
            <p className="text-xl text-slate-400 max-w-2xl mb-10 leading-relaxed">
              千机，为LLM数据服务而生。融合表格特性、AI自动化处理与强大可视化分析能力的敏捷生产平台。
              在统一工作空间中完成数据构建、审阅与分析。
            </p>
          </FadeInSection>

          <FadeInSection delay={300}>
            <div className="flex items-center gap-4">
              <Button 
                size="lg"
                className="bg-gradient-to-r from-blue-500 to-cyan-500 hover:from-blue-600 hover:to-cyan-600 text-white font-semibold px-8 py-6 text-lg shadow-lg shadow-blue-500/25 hover:shadow-blue-500/40 hover:scale-105 transition-all duration-300"
                onClick={handleGetStarted}
              >
                立即开始
                <ArrowRight className="w-5 h-5 ml-2 group-hover:translate-x-1 transition-transform" />
              </Button>
              <Button 
                size="lg"
                variant="outline"
                className="border-slate-700 text-slate-300 hover:bg-white/5 hover:text-white hover:border-slate-500 px-8 py-6 text-lg transition-all duration-300"
                onClick={handleLogin}
              >
                查看演示
              </Button>
            </div>
          </FadeInSection>
        </div>

        {/* Hero Visual - Floating Cards */}
        <div className="absolute top-20 right-0 w-[500px] h-[400px] opacity-80 hidden lg:block">
          <div className="relative w-full h-full">
            {/* 流动连接线 SVG */}
            <svg 
              className="absolute inset-0 w-full h-full pointer-events-none"
              viewBox="0 0 500 400"
              style={{ overflow: 'visible' }}
            >
              <defs>
                <linearGradient id="flowGrad1" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="rgba(6, 182, 212, 0.1)" />
                  <stop offset="50%" stopColor="rgba(6, 182, 212, 0.5)" />
                  <stop offset="100%" stopColor="rgba(6, 182, 212, 0.1)" />
                </linearGradient>
                <linearGradient id="flowGrad2" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="rgba(59, 130, 246, 0.1)" />
                  <stop offset="50%" stopColor="rgba(59, 130, 246, 0.5)" />
                  <stop offset="100%" stopColor="rgba(59, 130, 246, 0.1)" />
                </linearGradient>
                <linearGradient id="flowGrad3" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="rgba(16, 185, 129, 0.1)" />
                  <stop offset="50%" stopColor="rgba(16, 185, 129, 0.5)" />
                  <stop offset="100%" stopColor="rgba(16, 185, 129, 0.1)" />
                </linearGradient>
              </defs>
              
              {/* 连接线: 数据分析 -> 数据表格 */}
              <path
                d="M 280 100 C 320 100, 380 130, 400 160"
                fill="none"
                stroke="rgba(6, 182, 212, 0.3)"
                strokeWidth="2"
                strokeDasharray="8 6"
                className="animate-flow-dash"
              />
              
              {/* 连接线: 数据表格 -> 团队协作 */}
              <path
                d="M 360 200 C 340 260, 280 300, 240 320"
                fill="none"
                stroke="rgba(59, 130, 246, 0.3)"
                strokeWidth="2"
                strokeDasharray="8 6"
                className="animate-flow-dash"
                style={{ animationDelay: '-1s' }}
              />
              
              {/* 连接线: 团队协作 -> 数据分析 (形成循环) */}
              <path
                d="M 180 290 C 120 250, 140 150, 200 80"
                fill="none"
                stroke="rgba(16, 185, 129, 0.3)"
                strokeWidth="2"
                strokeDasharray="8 6"
                className="animate-flow-dash"
                style={{ animationDelay: '-2s' }}
              />

              {/* 流动光点 1 */}
              <circle r="4" fill="#06b6d4" filter="url(#glow)" opacity="0.8">
                <animateMotion
                  dur="3s"
                  repeatCount="indefinite"
                  path="M 280 100 C 320 100, 380 130, 400 160"
                />
              </circle>
              
              {/* 流动光点 2 */}
              <circle r="4" fill="#3b82f6" filter="url(#glow)" opacity="0.8">
                <animateMotion
                  dur="3s"
                  repeatCount="indefinite"
                  path="M 360 200 C 340 260, 280 300, 240 320"
                  begin="1s"
                />
              </circle>
              
              {/* 流动光点 3 */}
              <circle r="4" fill="#10b981" filter="url(#glow)" opacity="0.8">
                <animateMotion
                  dur="3s"
                  repeatCount="indefinite"
                  path="M 180 290 C 120 250, 140 150, 200 80"
                  begin="2s"
                />
              </circle>

              {/* 光晕滤镜 */}
              <defs>
                <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
                  <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
                  <feMerge>
                    <feMergeNode in="coloredBlur"/>
                    <feMergeNode in="SourceGraphic"/>
                  </feMerge>
                </filter>
              </defs>
            </svg>

            {/* Floating cards with animation */}
            <FloatingCard delay={0} amplitude={8} className="absolute top-0 right-20">
              <div className="w-64 h-40 bg-gradient-to-br from-slate-800/80 to-slate-900/80 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4 shadow-2xl transform rotate-3 hover:rotate-0 hover:scale-105 transition-all duration-500 cursor-default">
                <div className="flex items-center gap-2 mb-3">
                  <BarChart3 className="w-5 h-5 text-cyan-400" />
                  <span className="text-sm font-medium text-slate-300">数据分析</span>
                </div>
                <div className="flex gap-2 h-20">
                  {[40, 65, 45, 80, 55, 70, 90].map((h, i) => (
                    <div 
                      key={i} 
                      className="flex-1 bg-gradient-to-t from-cyan-500/40 to-cyan-400/20 rounded animate-bar-grow" 
                      style={{ 
                        height: `${h}%`, 
                        marginTop: 'auto',
                        animationDelay: `${i * 100}ms`
                      }} 
                    />
                  ))}
                </div>
              </div>
            </FloatingCard>
            
            <FloatingCard delay={500} amplitude={6} className="absolute top-32 right-0">
              <div className="w-56 h-32 bg-gradient-to-br from-slate-800/80 to-slate-900/80 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4 shadow-2xl transform -rotate-2 hover:rotate-0 hover:scale-105 transition-all duration-500 cursor-default">
                <div className="flex items-center gap-2 mb-2">
                  <Table2 className="w-5 h-5 text-blue-400" />
                  <span className="text-sm font-medium text-slate-300">数据表格</span>
                </div>
                <div className="space-y-1.5">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="flex gap-2 animate-row-slide" style={{ animationDelay: `${i * 150}ms` }}>
                      <div className="h-2 w-16 bg-slate-700 rounded" />
                      <div className="h-2 w-12 bg-slate-700/60 rounded" />
                      <div className="h-2 w-20 bg-blue-500/30 rounded" />
                    </div>
                  ))}
                </div>
              </div>
            </FloatingCard>

            <FloatingCard delay={1000} amplitude={10} className="absolute bottom-10 right-32">
              <div className="w-48 h-28 bg-gradient-to-br from-slate-800/80 to-slate-900/80 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4 shadow-2xl transform rotate-1 hover:rotate-0 hover:scale-105 transition-all duration-500 cursor-default">
                <div className="flex items-center gap-2 mb-2">
                  <Users className="w-5 h-5 text-emerald-400" />
                  <span className="text-sm font-medium text-slate-300">团队协作</span>
                </div>
                <div className="flex -space-x-2">
                  {['bg-blue-500', 'bg-emerald-500', 'bg-violet-500', 'bg-amber-500'].map((bg, i) => (
                    <div 
                      key={i} 
                      className={`w-8 h-8 ${bg} rounded-full border-2 border-slate-900 flex items-center justify-center text-xs font-medium animate-avatar-pop`}
                      style={{ animationDelay: `${i * 100}ms` }}
                    >
                      {String.fromCharCode(65 + i)}
                    </div>
                  ))}
                  <div className="w-8 h-8 bg-slate-700 rounded-full border-2 border-slate-900 flex items-center justify-center text-xs text-slate-400 animate-avatar-pop" style={{ animationDelay: '400ms' }}>
                    +3
                  </div>
                </div>
              </div>
            </FloatingCard>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="relative z-10 px-8 py-24 bg-slate-900/50 border-y border-slate-800">
        <div className="max-w-7xl mx-auto">
          <FadeInSection className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">三大视图，一个平台</h2>
            <p className="text-slate-400 text-lg max-w-2xl mx-auto">
              在构建、审阅与可视化分析之间自由切换，数据管理从未如此流畅。
            </p>
          </FadeInSection>

          <div className="grid md:grid-cols-3 gap-6">
            {/* Build */}
            <FadeInSection delay={0} direction="up">
              <div className="group p-8 bg-gradient-to-br from-slate-800/50 to-slate-900/50 rounded-2xl border border-slate-700/50 hover:border-blue-500/50 hover:shadow-lg hover:shadow-blue-500/10 transition-all duration-500 h-full">
                <div className="w-14 h-14 bg-blue-500/10 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 group-hover:bg-blue-500/20 transition-all duration-300">
                  <Table2 className="w-7 h-7 text-blue-400" />
                </div>
                <h3 className="text-xl font-semibold mb-3 group-hover:text-blue-300 transition-colors">构建</h3>
                <p className="text-slate-400 leading-relaxed">
                  强大的表格界面，支持实时协作。
                  自定义字段类型，灵活导入数据，高效组织信息结构。
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  {['自定义字段', 'AI自动化', '高级筛选'].map((tag, i) => (
                    <span 
                      key={tag} 
                      className="px-3 py-1 text-xs bg-blue-500/10 text-blue-300 rounded-full group-hover:bg-blue-500/20 transition-colors"
                      style={{ transitionDelay: `${i * 50}ms` }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </FadeInSection>

            {/* Review */}
            <FadeInSection delay={150} direction="up">
              <div className="group p-8 bg-gradient-to-br from-slate-800/50 to-slate-900/50 rounded-2xl border border-slate-700/50 hover:border-violet-500/50 hover:shadow-lg hover:shadow-violet-500/10 transition-all duration-500 h-full">
                <div className="w-14 h-14 bg-violet-500/10 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 group-hover:bg-violet-500/20 transition-all duration-300">
                  <Layers className="w-7 h-7 text-violet-400" />
                </div>
                <h3 className="text-xl font-semibold mb-3 group-hover:text-violet-300 transition-colors">审阅</h3>
                <p className="text-slate-400 leading-relaxed">
                  沉浸式记录详情视图，深度审阅每条数据。
                  流畅导航，贴合LLM-Markdown文本内容完美呈现。
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  {['多媒体渲染', '自动布局', 'Markdown支持'].map((tag, i) => (
                    <span 
                      key={tag} 
                      className="px-3 py-1 text-xs bg-violet-500/10 text-violet-300 rounded-full group-hover:bg-violet-500/20 transition-colors"
                      style={{ transitionDelay: `${i * 50}ms` }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </FadeInSection>

            {/* Visualize */}
            <FadeInSection delay={300} direction="up">
              <div className="group p-8 bg-gradient-to-br from-slate-800/50 to-slate-900/50 rounded-2xl border border-slate-700/50 hover:border-cyan-500/50 hover:shadow-lg hover:shadow-cyan-500/10 transition-all duration-500 h-full">
                <div className="w-14 h-14 bg-cyan-500/10 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 group-hover:bg-cyan-500/20 transition-all duration-300">
                  <BarChart3 className="w-7 h-7 text-cyan-400" />
                </div>
                <h3 className="text-xl font-semibold mb-3 group-hover:text-cyan-300 transition-colors">分析</h3>
                <p className="text-slate-400 leading-relaxed">
                  将数据转化为可执行的洞察。
                  可定制仪表盘与交互式图表，实时呈现业务全貌。
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  {['数据看板', '实时更新', 'AI报告'].map((tag, i) => (
                    <span 
                      key={tag} 
                      className="px-3 py-1 text-xs bg-cyan-500/10 text-cyan-300 rounded-full group-hover:bg-cyan-500/20 transition-colors"
                      style={{ transitionDelay: `${i * 50}ms` }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </FadeInSection>
          </div>
        </div>
      </section>

      {/* Stats/Trust Section */}
      <section className="relative z-10 px-8 py-20">
        <div className="max-w-7xl mx-auto">
          <div className="grid md:grid-cols-4 gap-8 text-center">
            {[
              { icon: Database, value: '1000万+', label: '数据处理量', color: 'text-blue-400' },
              { icon: Users, value: '1000+', label: '活跃团队', color: 'text-emerald-400' },
              { icon: LineChart, value: '99.9%', label: '服务可用性', color: 'text-cyan-400' },
              { icon: Shield, value: '企业级', label: '安全合规', color: 'text-violet-400' },
            ].map((stat, i) => (
              <AnimatedStat key={i} {...stat} delay={i * 100} />
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="relative z-10 px-8 py-24">
        <FadeInSection className="max-w-4xl mx-auto text-center">
          <h2 className="text-3xl md:text-5xl font-bold mb-6">
            准备好革新您的数据工作流了吗？
          </h2>
          <p className="text-xl text-slate-400 mb-10 max-w-2xl mx-auto">
加入数千个已选择千机的团队，开启高效协作新体验。
          </p>
          <Button 
            size="lg"
            className="bg-gradient-to-r from-blue-500 to-cyan-500 hover:from-blue-600 hover:to-cyan-600 text-white font-semibold px-10 py-6 text-lg shadow-lg shadow-blue-500/25 hover:shadow-blue-500/40 hover:scale-105 transition-all duration-300"
            onClick={handleGetStarted}
          >
            免费开始使用
            <ArrowRight className="w-5 h-5 ml-2" />
          </Button>
        </FadeInSection>
      </section>

      {/* Footer */}
      <footer className="relative z-10 px-8 py-8 border-t border-slate-800">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
<QianjiLogo />
            <span className="font-semibold">千机</span>
          </div>
          <div className="text-slate-500 text-sm">
            © {new Date().getFullYear()} 千机 QIANJI. 保留所有权利。
          </div>
        </div>
      </footer>

      {/* Auth Dialog */}
      <AuthDialog 
        open={authDialogOpen} 
        onOpenChange={setAuthDialogOpen}
        defaultMode={authMode}
      />
    </div>
  );
}
