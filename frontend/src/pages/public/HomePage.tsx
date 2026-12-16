import React from 'react';
import { Link } from 'react-router-dom';
import {
  Cpu,
  ArrowRight,
  Flame,
  HardHat,
  UserX,
  Truck,
  Activity,
  LayoutDashboard,
} from 'lucide-react';

export const HomePage: React.FC = () => {
  const visionModels = [
    {
      icon: Flame,
      title: 'Fire Detection',
      desc: 'Instant flame recognition with audible alarm activation.',
      accent: 'from-orange-500/20 to-rose-500/5 border-orange-500/25 hover:border-orange-400/60',
      iconColor: 'text-orange-400 bg-orange-500/15 border-orange-500/30',
      barColor: 'from-orange-500 to-rose-500',
    },
    {
      icon: HardHat,
      title: 'PPE Compliance',
      desc: 'Detects missing helmets, vests, and masks across work zones.',
      accent: 'from-amber-500/20 to-yellow-500/5 border-amber-500/25 hover:border-amber-400/60',
      iconColor: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
      barColor: 'from-amber-400 to-yellow-400',
    },
    {
      icon: UserX,
      title: 'Fall Detection',
      desc: 'Flags worker fall posture rapidly with snapshot evidence.',
      accent: 'from-purple-500/20 to-fuchsia-500/5 border-purple-500/25 hover:border-purple-400/60',
      iconColor: 'text-purple-400 bg-purple-500/15 border-purple-500/30',
      barColor: 'from-purple-500 to-pink-500',
    },
    {
      icon: Truck,
      title: 'Forklift Proximity',
      desc: 'Monitors worker-to-forklift separation to prevent collisions.',
      accent: 'from-cyan-500/20 to-blue-500/5 border-cyan-500/25 hover:border-cyan-400/60',
      iconColor: 'text-cyan-400 bg-cyan-500/15 border-cyan-500/30',
      barColor: 'from-cyan-400 to-blue-500',
    },
  ];

  const workspaces = [
    {
      icon: LayoutDashboard,
      title: 'Command Dashboard',
      desc: 'Live camera status, safety alarms, and 4-channel AI overview.',
      path: '/app/overview',
      color: 'text-blue-400 bg-blue-500/10 border-blue-500/25 hover:border-blue-400/60',
    },
    {
      icon: Activity,
      title: 'Live Safety Monitoring',
      desc: 'Real-time detection stream, event snapshots, and CSV export.',
      path: '/app/monitoring',
      color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25 hover:border-emerald-400/60',
    },
  ];

  return (
    <div className="flex flex-col min-h-screen bg-slate-950 text-slate-100 overflow-x-hidden">
      {/* ── Hero Section ── */}
      <section className="relative overflow-hidden pt-20 pb-20 border-b border-slate-900">
        <div className="pointer-events-none absolute -top-32 -left-24 w-[460px] h-[460px] rounded-full bg-blue-600/15 blur-[120px] animate-float-slow" />
        <div className="pointer-events-none absolute top-10 -right-24 w-[420px] h-[420px] rounded-full bg-cyan-500/12 blur-[120px] animate-float-reverse" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:26px_26px] opacity-30" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-blue-500/0 via-blue-500/10 to-blue-500/0 animate-scanline" />

        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
          <div className="animate-fade-up inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full text-xs font-mono font-semibold bg-slate-900/90 text-blue-300 border border-blue-500/30 mb-7 shadow-lg shadow-blue-950/50 backdrop-blur-md">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
            </span>
            <span>SMART INDUSTRY 360</span>
          </div>

          <h1 className="animate-fade-up-1 text-4xl sm:text-6xl font-black tracking-tight text-white leading-[1.08]">
            AI{' '}
            <span className="bg-gradient-to-r from-blue-400 via-cyan-300 to-indigo-400 bg-clip-text text-transparent animate-gradient-text">
              Industrial Safety
            </span>{' '}
            &amp; Live Monitoring
          </h1>

          <p className="animate-fade-up-2 mt-5 text-base sm:text-lg text-slate-400 max-w-2xl mx-auto leading-relaxed">
            Real-time computer vision for fire detection, PPE compliance, fall alerts, and forklift proximity.
          </p>

          <div className="animate-fade-up-3 mt-9 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/app/overview"
              className="group px-7 py-3.5 rounded-2xl text-sm font-bold bg-gradient-to-r from-blue-600 via-blue-500 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-2xl shadow-blue-600/30 flex items-center gap-2.5 transition-all duration-300 hover:-translate-y-0.5"
            >
              <Cpu className="w-4 h-4 transition-transform duration-300 group-hover:rotate-12" />
              <span>Open Command Dashboard</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>

            <Link
              to="/app/monitoring"
              className="group px-7 py-3.5 rounded-2xl text-sm font-bold bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-700 hover:border-emerald-500/50 flex items-center gap-2.5 transition-all duration-300 hover:-translate-y-0.5 shadow-xl"
            >
              <Activity className="w-4 h-4 text-emerald-400" />
              <span>Live Monitoring</span>
            </Link>
          </div>
        </div>
      </section>

      {/* ── 4 Core AI Vision Modules ── */}
      <section className="py-16 relative border-b border-slate-900 bg-slate-950/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="text-center space-y-1.5">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              AI Safety Vision Suite
            </h2>
            <p className="text-sm text-slate-400">
              Four real-time hazard detection channels operating over live video feeds.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {visionModels.map((model) => {
              const Icon = model.icon;
              return (
                <div
                  key={model.title}
                  className={`dashboard-card group relative p-5 rounded-2xl bg-gradient-to-b ${model.accent} border shadow-lg`}
                >
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center mb-4 ${model.iconColor}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-white mb-1.5">{model.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{model.desc}</p>
                  <div className="mt-4 h-1 w-full rounded-full bg-slate-900 overflow-hidden">
                    <div className={`h-full w-2/3 group-hover:w-full rounded-full bg-gradient-to-r ${model.barColor} transition-all duration-500`} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Direct Workspace Links ── */}
      <section className="py-16 bg-slate-950">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {workspaces.map((ws) => {
              const Icon = ws.icon;
              return (
                <Link
                  key={ws.path}
                  to={ws.path}
                  className={`dashboard-card group p-6 rounded-2xl bg-slate-900/80 border ${ws.color} flex flex-col justify-between space-y-4`}
                >
                  <div className="space-y-3">
                    <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${ws.color}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-bold text-white">{ws.title}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{ws.desc}</p>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-blue-400 group-hover:text-blue-300">
                    <span>Open</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
