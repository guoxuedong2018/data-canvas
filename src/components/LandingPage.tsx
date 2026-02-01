'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { AuthDialog } from '@/components/AuthDialog';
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
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            {/* 中心六边形 */}
            <path d="M12 3L17.5 6.5V13.5L12 17L6.5 13.5V6.5L12 3Z" stroke="#818cf8" strokeWidth="1.8" strokeLinejoin="round"/>
            {/* 左下六边形 */}
            <path d="M6.5 13.5L12 17V24L6.5 20.5L1 17V10L6.5 13.5Z" stroke="#818cf8" strokeWidth="1.5" strokeLinejoin="round" strokeOpacity="0.6"/>
            {/* 右下六边形 */}
            <path d="M17.5 13.5L12 17V24L17.5 20.5L23 17V10L17.5 13.5Z" stroke="#818cf8" strokeWidth="1.5" strokeLinejoin="round" strokeOpacity="0.6"/>
            {/* 节点 */}
            <circle cx="12" cy="10" r="2" fill="#818cf8"/>
          </svg>
          <span className="text-2xl font-bold tracking-tight">DataCanvas</span>
        </div>
        <div className="flex items-center gap-4">
          <Button 
            variant="ghost" 
            className="text-slate-300 hover:text-white hover:bg-white/10"
            onClick={handleLogin}
          >
            Log in
          </Button>
          <Button 
            className="bg-white text-slate-900 hover:bg-slate-100 font-medium"
            onClick={handleGetStarted}
          >
            Get Started
          </Button>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative z-10 px-8 pt-20 pb-32 max-w-7xl mx-auto">
        <div className="max-w-4xl">
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-white/5 border border-white/10 rounded-full text-sm text-slate-300 mb-8">
            <Zap className="w-4 h-4 text-cyan-400" />
            <span>Real-time collaboration • Built for speed</span>
          </div>
          
          <h1 className="text-5xl md:text-7xl font-bold leading-tight tracking-tight mb-6">
            <span className="bg-gradient-to-r from-white via-white to-slate-400 bg-clip-text text-transparent">
              Agile Data.
            </span>
            <br />
            <span className="bg-gradient-to-r from-blue-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
              Visual Insights.
            </span>
          </h1>
          
          <p className="text-xl text-slate-400 max-w-2xl mb-10 leading-relaxed">
            Transform your data workflow with DataCanvas — the collaborative platform that combines 
            spreadsheet flexibility with powerful visualization. Build, review, and visualize 
            in one unified workspace.
          </p>

          <div className="flex items-center gap-4">
            <Button 
              size="lg"
              className="bg-gradient-to-r from-blue-500 to-cyan-500 hover:from-blue-600 hover:to-cyan-600 text-white font-semibold px-8 py-6 text-lg shadow-lg shadow-blue-500/25"
              onClick={handleGetStarted}
            >
              Start Building
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
            <Button 
              size="lg"
              variant="outline"
              className="border-slate-700 text-slate-300 hover:bg-white/5 hover:text-white px-8 py-6 text-lg"
              onClick={handleLogin}
            >
              View Demo
            </Button>
          </div>
        </div>

        {/* Hero Visual */}
        <div className="absolute top-20 right-0 w-[500px] h-[400px] opacity-80 hidden lg:block">
          <div className="relative w-full h-full">
            {/* Floating cards */}
            <div className="absolute top-0 right-20 w-64 h-40 bg-gradient-to-br from-slate-800/80 to-slate-900/80 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4 shadow-2xl transform rotate-3 hover:rotate-0 transition-transform">
              <div className="flex items-center gap-2 mb-3">
                <BarChart3 className="w-5 h-5 text-cyan-400" />
                <span className="text-sm font-medium text-slate-300">Analytics</span>
              </div>
              <div className="flex gap-2 h-20">
                {[40, 65, 45, 80, 55, 70, 90].map((h, i) => (
                  <div key={i} className="flex-1 bg-gradient-to-t from-cyan-500/40 to-cyan-400/20 rounded" style={{ height: `${h}%`, marginTop: 'auto' }} />
                ))}
              </div>
            </div>
            
            <div className="absolute top-32 right-0 w-56 h-32 bg-gradient-to-br from-slate-800/80 to-slate-900/80 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4 shadow-2xl transform -rotate-2 hover:rotate-0 transition-transform">
              <div className="flex items-center gap-2 mb-2">
                <Table2 className="w-5 h-5 text-blue-400" />
                <span className="text-sm font-medium text-slate-300">Data Table</span>
              </div>
              <div className="space-y-1.5">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex gap-2">
                    <div className="h-2 w-16 bg-slate-700 rounded" />
                    <div className="h-2 w-12 bg-slate-700/60 rounded" />
                    <div className="h-2 w-20 bg-blue-500/30 rounded" />
                  </div>
                ))}
              </div>
            </div>

            <div className="absolute bottom-10 right-32 w-48 h-28 bg-gradient-to-br from-slate-800/80 to-slate-900/80 backdrop-blur-sm rounded-2xl border border-slate-700/50 p-4 shadow-2xl transform rotate-1 hover:rotate-0 transition-transform">
              <div className="flex items-center gap-2 mb-2">
                <Users className="w-5 h-5 text-emerald-400" />
                <span className="text-sm font-medium text-slate-300">Team</span>
              </div>
              <div className="flex -space-x-2">
                {['bg-blue-500', 'bg-emerald-500', 'bg-violet-500', 'bg-amber-500'].map((bg, i) => (
                  <div key={i} className={`w-8 h-8 ${bg} rounded-full border-2 border-slate-900 flex items-center justify-center text-xs font-medium`}>
                    {String.fromCharCode(65 + i)}
                  </div>
                ))}
                <div className="w-8 h-8 bg-slate-700 rounded-full border-2 border-slate-900 flex items-center justify-center text-xs text-slate-400">
                  +3
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="relative z-10 px-8 py-24 bg-slate-900/50 border-y border-slate-800">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">Three Views. One Platform.</h2>
            <p className="text-slate-400 text-lg max-w-2xl mx-auto">
              Seamlessly switch between building, reviewing, and visualizing your data.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {/* Build */}
            <div className="group p-8 bg-gradient-to-br from-slate-800/50 to-slate-900/50 rounded-2xl border border-slate-700/50 hover:border-blue-500/50 transition-all duration-300">
              <div className="w-14 h-14 bg-blue-500/10 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <Table2 className="w-7 h-7 text-blue-400" />
              </div>
              <h3 className="text-xl font-semibold mb-3">Build</h3>
              <p className="text-slate-400 leading-relaxed">
                Powerful spreadsheet interface with real-time collaboration. 
                Define custom fields, import data, and structure your information.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {['Custom Fields', 'Import/Export', 'Filtering'].map((tag) => (
                  <span key={tag} className="px-3 py-1 text-xs bg-blue-500/10 text-blue-300 rounded-full">
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            {/* Review */}
            <div className="group p-8 bg-gradient-to-br from-slate-800/50 to-slate-900/50 rounded-2xl border border-slate-700/50 hover:border-violet-500/50 transition-all duration-300">
              <div className="w-14 h-14 bg-violet-500/10 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <Layers className="w-7 h-7 text-violet-400" />
              </div>
              <h3 className="text-xl font-semibold mb-3">Review</h3>
              <p className="text-slate-400 leading-relaxed">
                Detailed record view for in-depth data review. 
                Navigate through entries with rich content display.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {['Detail View', 'Navigation', 'Rich Content'].map((tag) => (
                  <span key={tag} className="px-3 py-1 text-xs bg-violet-500/10 text-violet-300 rounded-full">
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            {/* Visualize */}
            <div className="group p-8 bg-gradient-to-br from-slate-800/50 to-slate-900/50 rounded-2xl border border-slate-700/50 hover:border-cyan-500/50 transition-all duration-300">
              <div className="w-14 h-14 bg-cyan-500/10 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <BarChart3 className="w-7 h-7 text-cyan-400" />
              </div>
              <h3 className="text-xl font-semibold mb-3">Visualize</h3>
              <p className="text-slate-400 leading-relaxed">
                Transform data into actionable insights with customizable dashboards 
                and interactive charts.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {['Dashboards', 'Charts', 'Real-time'].map((tag) => (
                  <span key={tag} className="px-3 py-1 text-xs bg-cyan-500/10 text-cyan-300 rounded-full">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Stats/Trust Section */}
      <section className="relative z-10 px-8 py-20">
        <div className="max-w-7xl mx-auto">
          <div className="grid md:grid-cols-4 gap-8 text-center">
            {[
              { icon: Database, value: '10M+', label: 'Rows Processed', color: 'text-blue-400' },
              { icon: Users, value: '1000+', label: 'Active Teams', color: 'text-emerald-400' },
              { icon: LineChart, value: '99.9%', label: 'Uptime', color: 'text-cyan-400' },
              { icon: Shield, value: 'SOC2', label: 'Compliant', color: 'text-violet-400' },
            ].map((stat, i) => (
              <div key={i} className="p-6">
                <stat.icon className={`w-8 h-8 ${stat.color} mx-auto mb-4 opacity-80`} />
                <div className="text-3xl font-bold mb-1">{stat.value}</div>
                <div className="text-slate-500 text-sm">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="relative z-10 px-8 py-24">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-3xl md:text-5xl font-bold mb-6">
            Ready to transform your data workflow?
          </h2>
          <p className="text-xl text-slate-400 mb-10 max-w-2xl mx-auto">
            Join thousands of teams who have already made the switch to DataCanvas.
          </p>
          <Button 
            size="lg"
            className="bg-gradient-to-r from-blue-500 to-cyan-500 hover:from-blue-600 hover:to-cyan-600 text-white font-semibold px-10 py-6 text-lg shadow-lg shadow-blue-500/25"
            onClick={handleGetStarted}
          >
            Get Started Free
            <ArrowRight className="w-5 h-5 ml-2" />
          </Button>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 px-8 py-8 border-t border-slate-800">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 3L17.5 6.5V13.5L12 17L6.5 13.5V6.5L12 3Z" stroke="#818cf8" strokeWidth="1.8" strokeLinejoin="round"/>
              <path d="M6.5 13.5L12 17V24L6.5 20.5L1 17V10L6.5 13.5Z" stroke="#818cf8" strokeWidth="1.5" strokeLinejoin="round" strokeOpacity="0.6"/>
              <path d="M17.5 13.5L12 17V24L17.5 20.5L23 17V10L17.5 13.5Z" stroke="#818cf8" strokeWidth="1.5" strokeLinejoin="round" strokeOpacity="0.6"/>
              <circle cx="12" cy="10" r="2" fill="#818cf8"/>
            </svg>
            <span className="font-semibold">DataCanvas</span>
          </div>
          <div className="text-slate-500 text-sm">
            © {new Date().getFullYear()} DataCanvas. All rights reserved.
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
