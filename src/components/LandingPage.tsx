'use client';

import { AuthDialog } from '@/components/AuthDialog';
import { BrandLogo } from '@/components/BrandLogo';
import { Button } from '@/components/ui/button';
import { ArrowRight, BarChart3, Globe, Layers, Lock, Sparkles, Table2, Users, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

// ============ Scroll Animation Hook ============

function useScrollAnimation(threshold = 0.15) {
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
      { threshold },
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [threshold]);

  return { ref, isVisible };
}

// ============ Reusable Components ============

function FadeIn({
  children,
  className = '',
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const { ref, isVisible } = useScrollAnimation();
  return (
    <div
      ref={ref}
      className={`transition-all duration-700 ease-out ${className}`}
      style={{
        transitionDelay: `${delay}ms`,
        opacity: isVisible ? 1 : 0,
        transform: isVisible ? 'translateY(0)' : 'translateY(24px)',
      }}
    >
      {children}
    </div>
  );
}

// ============ Main Component ============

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
    <div className="min-h-screen bg-[#0a0a0f] text-white antialiased">
      {/* ===== Global Grid + Particles ===== */}
      <div className="fixed inset-0 pointer-events-none z-0">
        <div
          className="absolute inset-0 opacity-[0.2]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)',
            backgroundSize: '120px 120px',
          }}
        />
        <div className="absolute inset-0 overflow-hidden">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((slot) => (
            <div
              key={`particle-${slot}`}
              className="absolute w-1 h-1 bg-cyan-400/50 rounded-full animate-particle-flow"
              style={{
                left: `${5 + slot * 9}%`,
                animationDelay: `${slot * 0.4}s`,
                animationDuration: `${3.5 + (slot % 4) * 0.6}s`,
              }}
            />
          ))}
        </div>
      </div>
      {/* ===== Navigation ===== */}
      <nav className="fixed top-0 left-0 right-0 z-50 backdrop-blur-xl bg-[#0a0a0f]/80 border-b border-white/[0.06]">
        <div className="max-w-6xl mx-auto flex items-center justify-between px-6 h-16">
          <div className="flex items-center gap-2.5">
            <BrandLogo />
            <span className="text-lg font-semibold tracking-tight">Coala</span>
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              className="text-sm text-zinc-400 hover:text-white hover:bg-white/[0.06] rounded-lg"
              onClick={handleLogin}
            >
              Sign in
            </Button>
            <Button
              className="text-sm bg-white text-zinc-900 hover:bg-zinc-200 font-medium rounded-lg px-4"
              onClick={handleGetStarted}
            >
              Get started free
            </Button>
          </div>
        </div>
      </nav>

      {/* ===== Hero Section ===== */}
      <section className="relative pt-32 pb-24 overflow-hidden">
        {/* Ambient glow */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute top-[-20%] left-1/2 -translate-x-1/2 w-[800px] h-[600px] bg-gradient-to-b from-blue-600/[0.08] via-violet-600/[0.05] to-transparent rounded-full blur-3xl" />
        </div>
        {/* Grid overlay */}
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.16]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)',
            backgroundSize: '120px 120px',
          }}
        />

        <div className="relative z-10 max-w-4xl mx-auto px-6 text-center">
          <FadeIn>
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] text-[13px] text-zinc-400 mb-8 backdrop-blur-sm">
              <Zap className="w-3.5 h-3.5 text-blue-400" />
              Real-time collaboration · AI-powered
            </div>
          </FadeIn>

          <FadeIn delay={80}>
            <h1 className="text-5xl md:text-7xl font-bold leading-[1.08] tracking-tight mb-6">
              The platform for
              <br />
              <span className="bg-gradient-to-r from-blue-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
                agile data teams
              </span>
            </h1>
          </FadeIn>

          <FadeIn delay={160}>
            <p className="text-lg md:text-xl text-zinc-400 max-w-2xl mx-auto mb-10 leading-relaxed">
              Build, review, and visualize your data — all in one workspace.
              <br className="hidden md:block" />
              Coala combines spreadsheets, AI automation, and interactive dashboards.
            </p>
          </FadeIn>

          <FadeIn delay={240}>
            <div className="flex items-center justify-center gap-3">
              <Button
                size="lg"
                className="bg-white text-zinc-900 hover:bg-zinc-200 font-semibold px-7 py-5 text-[15px] rounded-xl shadow-lg shadow-white/[0.05] transition-all duration-200"
                onClick={handleGetStarted}
              >
                Get started free
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="border-zinc-700 text-zinc-300 hover:bg-white/[0.05] hover:text-white hover:border-zinc-500 px-7 py-5 text-[15px] rounded-xl transition-all duration-200"
                onClick={handleLogin}
              >
                Live demo
              </Button>
            </div>
          </FadeIn>

          {/* Hero visual – frosted glass product preview */}
          <FadeIn delay={400} className="mt-16">
            <div className="relative mx-auto max-w-3xl">
              {/* Outer glow ring */}
              <div className="absolute -inset-px rounded-2xl bg-gradient-to-b from-white/[0.12] to-white/[0.02]" />
              <div className="relative rounded-2xl bg-[#111118]/90 backdrop-blur-xl border border-white/[0.08] p-1">
                {/* Mock product UI */}
                <div className="rounded-xl bg-[#15151e] overflow-hidden">
                  {/* Title bar */}
                  <div className="flex items-center gap-2 px-4 py-3 border-b border-white/[0.06]">
                    <div className="flex gap-1.5">
                      <div className="w-2.5 h-2.5 rounded-full bg-red-500/70" />
                      <div className="w-2.5 h-2.5 rounded-full bg-yellow-500/70" />
                      <div className="w-2.5 h-2.5 rounded-full bg-green-500/70" />
                    </div>
                    <div className="flex-1 flex justify-center">
                      <div className="px-4 py-1 bg-white/[0.04] rounded-md text-[11px] text-zinc-500">
                        coala.app/project/data-pipeline
                      </div>
                    </div>
                  </div>
                  {/* Mock table content */}
                  <div className="p-4 space-y-0">
                    {/* Header row */}
                    <div className="grid grid-cols-5 gap-3 pb-2.5 mb-2 border-b border-white/[0.06]">
                      {['Name', 'Status', 'Priority', 'Assignee', 'Score'].map((h) => (
                        <div key={h} className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
                          {h}
                        </div>
                      ))}
                    </div>
                    {/* Data rows */}
                    {[
                      {
                        name: 'Data Pipeline',
                        status: 'Active',
                        statusColor: 'bg-emerald-500',
                        priority: 'High',
                        assignee: 'Alex',
                        score: '94',
                      },
                      {
                        name: 'ML Training',
                        status: 'Review',
                        statusColor: 'bg-blue-500',
                        priority: 'Medium',
                        assignee: 'Sarah',
                        score: '87',
                      },
                      {
                        name: 'API Gateway',
                        status: 'Active',
                        statusColor: 'bg-emerald-500',
                        priority: 'High',
                        assignee: 'James',
                        score: '91',
                      },
                      {
                        name: 'Dashboard v2',
                        status: 'Draft',
                        statusColor: 'bg-zinc-500',
                        priority: 'Low',
                        assignee: 'Emily',
                        score: '76',
                      },
                    ].map((row, i) => (
                      <div
                        key={row.name}
                        className="grid grid-cols-5 gap-3 py-2.5 border-b border-white/[0.03] last:border-0 group hover:bg-white/[0.02] rounded transition-colors"
                        style={{ animationDelay: `${i * 100}ms` }}
                      >
                        <div className="text-sm text-zinc-200 font-medium">{row.name}</div>
                        <div className="flex items-center gap-1.5">
                          <div className={`w-1.5 h-1.5 rounded-full ${row.statusColor}`} />
                          <span className="text-sm text-zinc-400">{row.status}</span>
                        </div>
                        <div className="text-sm text-zinc-400">{row.priority}</div>
                        <div className="text-sm text-zinc-400">{row.assignee}</div>
                        <div className="text-sm text-zinc-300 font-medium">{row.score}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              {/* Floating collaboration avatars */}
              <div className="absolute -right-4 top-8 flex flex-col gap-1.5">
                {['bg-blue-500', 'bg-emerald-500', 'bg-violet-500'].map((bg, i) => (
                  <div
                    key={bg}
                    className={`w-7 h-7 ${bg} rounded-full border-2 border-[#0a0a0f] flex items-center justify-center text-[10px] font-semibold shadow-lg`}
                  >
                    {String.fromCharCode(65 + i)}
                  </div>
                ))}
              </div>
            </div>
          </FadeIn>
        </div>
      </section>

      {/* ===== Three Views Section – White Background ===== */}
      <section className="relative bg-white text-zinc-900 py-28">
        <div className="max-w-6xl mx-auto px-6">
          <FadeIn className="text-center mb-16">
            <p className="text-sm font-medium text-blue-600 tracking-wide uppercase mb-3">Three Views, One Platform</p>
            <h2 className="text-3xl md:text-5xl font-bold tracking-tight mb-5">Everything your data needs</h2>
            <p className="text-zinc-500 text-lg max-w-2xl mx-auto">
              Seamlessly switch between building, reviewing, and analyzing — no context switching, no friction.
            </p>
          </FadeIn>

          <div className="grid md:grid-cols-3 gap-5">
            {/* Build */}
            <FadeIn delay={0}>
              <div className="group relative p-7 rounded-2xl border border-zinc-200 bg-zinc-50/50 hover:border-blue-300 hover:shadow-xl hover:shadow-blue-500/[0.04] transition-all duration-300 h-full">
                <div className="w-11 h-11 bg-blue-100 rounded-xl flex items-center justify-center mb-5 group-hover:bg-blue-500 group-hover:text-white transition-all duration-300">
                  <Table2 className="w-5 h-5 text-blue-600 group-hover:text-white transition-colors" />
                </div>
                <h3 className="text-lg font-semibold mb-2">Build</h3>
                <p className="text-zinc-500 text-[15px] leading-relaxed mb-5">
                  A powerful grid editor with real-time collaboration. Custom field types, smart imports, and advanced
                  filtering — all at your fingertips.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {['Custom Fields', 'AI Automation', 'Smart Filters'].map((tag) => (
                    <span key={tag} className="px-2.5 py-1 text-xs bg-blue-50 text-blue-600 rounded-full font-medium">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </FadeIn>

            {/* Review */}
            <FadeIn delay={120}>
              <div className="group relative p-7 rounded-2xl border border-zinc-200 bg-zinc-50/50 hover:border-violet-300 hover:shadow-xl hover:shadow-violet-500/[0.04] transition-all duration-300 h-full">
                <div className="w-11 h-11 bg-violet-100 rounded-xl flex items-center justify-center mb-5 group-hover:bg-violet-500 group-hover:text-white transition-all duration-300">
                  <Layers className="w-5 h-5 text-violet-600 group-hover:text-white transition-colors" />
                </div>
                <h3 className="text-lg font-semibold mb-2">Review</h3>
                <p className="text-zinc-500 text-[15px] leading-relaxed mb-5">
                  An immersive detail view for deep record review. Rich Markdown rendering, auto layouts, and fluid
                  navigation for every row.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {['Rich Rendering', 'Auto Layout', 'Markdown'].map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-1 text-xs bg-violet-50 text-violet-600 rounded-full font-medium"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </FadeIn>

            {/* Visualize */}
            <FadeIn delay={240}>
              <div className="group relative p-7 rounded-2xl border border-zinc-200 bg-zinc-50/50 hover:border-cyan-300 hover:shadow-xl hover:shadow-cyan-500/[0.04] transition-all duration-300 h-full">
                <div className="w-11 h-11 bg-cyan-100 rounded-xl flex items-center justify-center mb-5 group-hover:bg-cyan-500 group-hover:text-white transition-all duration-300">
                  <BarChart3 className="w-5 h-5 text-cyan-600 group-hover:text-white transition-colors" />
                </div>
                <h3 className="text-lg font-semibold mb-2">Visualize</h3>
                <p className="text-zinc-500 text-[15px] leading-relaxed mb-5">
                  Turn your data into actionable insights. Customizable dashboards, interactive charts, and real-time
                  metrics — all live.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {['Dashboards', 'Live Charts', 'AI Reports'].map((tag) => (
                    <span key={tag} className="px-2.5 py-1 text-xs bg-cyan-50 text-cyan-600 rounded-full font-medium">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </FadeIn>
          </div>
        </div>
      </section>

      {/* ===== Capabilities Section – Dark ===== */}
      <section className="relative py-28 bg-[#0a0a0f]">
        {/* Subtle grid texture */}
        <div
          className="absolute inset-0 opacity-[0.03] pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.1) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
          }}
        />

        <div className="relative z-10 max-w-6xl mx-auto px-6">
          <FadeIn className="text-center mb-16">
            <p className="text-sm font-medium text-emerald-400 tracking-wide uppercase mb-3">Built for scale</p>
            <h2 className="text-3xl md:text-5xl font-bold tracking-tight mb-5">Why teams choose Coala</h2>
            <p className="text-zinc-400 text-lg max-w-2xl mx-auto">
              From solo researchers to enterprise teams — the infrastructure you need without the complexity you
              don&apos;t.
            </p>
          </FadeIn>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                icon: Users,
                title: 'Real-Time Collaboration',
                desc: 'Multiple teammates editing simultaneously with live cursors, cell locking, and instant sync.',
                color: 'text-blue-400',
                bg: 'bg-blue-500/10',
              },
              {
                icon: Sparkles,
                title: 'AI Automation',
                desc: 'Python and LLM-powered field types that auto-process your data with a single click.',
                color: 'text-violet-400',
                bg: 'bg-violet-500/10',
              },
              {
                icon: Globe,
                title: 'Public Sharing',
                desc: 'Share live views publicly or via invite links. Granular permissions built in.',
                color: 'text-cyan-400',
                bg: 'bg-cyan-500/10',
              },
              {
                icon: Lock,
                title: 'Enterprise Ready',
                desc: 'Self-hostable, SOC-ready architecture with role-based access and audit history.',
                color: 'text-emerald-400',
                bg: 'bg-emerald-500/10',
              },
            ].map((item, i) => (
              <FadeIn key={item.title} delay={i * 80}>
                <div className="group p-6 rounded-2xl bg-white/[0.02] border border-white/[0.06] hover:bg-white/[0.04] hover:border-white/[0.1] transition-all duration-300 h-full backdrop-blur-sm">
                  <div className={`w-10 h-10 ${item.bg} rounded-xl flex items-center justify-center mb-4`}>
                    <item.icon className={`w-5 h-5 ${item.color}`} />
                  </div>
                  <h3 className="text-[15px] font-semibold mb-2 text-zinc-100">{item.title}</h3>
                  <p className="text-sm text-zinc-500 leading-relaxed">{item.desc}</p>
                </div>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      {/* ===== Social Proof Section – White ===== */}
      <section className="bg-white text-zinc-900 py-24">
        <div className="max-w-6xl mx-auto px-6">
          <FadeIn className="text-center mb-14">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-4">Trusted by teams everywhere</h2>
            <p className="text-zinc-500 text-lg">Researchers, engineers, and analysts use Coala to move faster.</p>
          </FadeIn>

          <FadeIn delay={100}>
            <div className="grid md:grid-cols-3 gap-5">
              {[
                {
                  quote:
                    'Coala replaced 3 different tools for us. The real-time collaboration alone saved our team hours every week.',
                  name: 'Alex Chen',
                  role: 'Data Engineering Lead',
                },
                {
                  quote:
                    'The Canvas view is a game changer for reviewing LLM outputs. Markdown rendering plus custom layouts — exactly what we needed.',
                  name: 'Sarah Kim',
                  role: 'ML Research Scientist',
                },
                {
                  quote:
                    'We went from raw spreadsheets to interactive dashboards in minutes. The visualization layer is incredibly intuitive.',
                  name: 'James Wu',
                  role: 'Product Manager',
                },
              ].map((testimonial) => (
                <div key={testimonial.name} className="p-6 rounded-2xl border border-zinc-200 bg-zinc-50/50">
                  <p className="text-[15px] text-zinc-600 leading-relaxed mb-5">&ldquo;{testimonial.quote}&rdquo;</p>
                  <div>
                    <p className="font-semibold text-sm text-zinc-900">{testimonial.name}</p>
                    <p className="text-sm text-zinc-400">{testimonial.role}</p>
                  </div>
                </div>
              ))}
            </div>
          </FadeIn>
        </div>
      </section>

      {/* ===== CTA Section ===== */}
      <section className="relative py-28 bg-[#0a0a0f] overflow-hidden">
        {/* Ambient glow */}
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-gradient-to-t from-blue-600/[0.06] to-transparent rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-3xl mx-auto px-6 text-center">
          <FadeIn>
            <h2 className="text-3xl md:text-5xl font-bold tracking-tight mb-5">Start building with Coala today</h2>
          </FadeIn>
          <FadeIn delay={80}>
            <p className="text-lg text-zinc-400 mb-10 max-w-xl mx-auto">
              Free for individuals and small teams. No credit card required.
            </p>
          </FadeIn>
          <FadeIn delay={160}>
            <Button
              size="lg"
              className="bg-white text-zinc-900 hover:bg-zinc-200 font-semibold px-8 py-5 text-[15px] rounded-xl shadow-lg shadow-white/[0.05] transition-all duration-200"
              onClick={handleGetStarted}
            >
              Get started free
              <ArrowRight className="w-4 h-4 ml-1.5" />
            </Button>
          </FadeIn>
        </div>
      </section>

      {/* ===== Footer ===== */}
      <footer className="border-t border-white/[0.06] bg-[#0a0a0f]">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BrandLogo />
            <span className="font-semibold text-sm">Coala</span>
          </div>
          <p className="text-zinc-500 text-sm">© {new Date().getFullYear()} Coala QIANJI. All rights reserved.</p>
        </div>
      </footer>

      {/* ===== Auth Dialog ===== */}
      <AuthDialog open={authDialogOpen} onOpenChange={setAuthDialogOpen} defaultMode={authMode} />
    </div>
  );
}
