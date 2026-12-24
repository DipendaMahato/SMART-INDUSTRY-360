import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Flame,
  HardHat,
  UserX,
  Truck,
  Activity,
  Cpu,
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
      ctaColor: 'text-blue-400 group-hover:text-blue-300',
    },
    {
      icon: Activity,
      title: 'Live Safety Monitoring',
      desc: 'Real-time detection stream, event snapshots, and CSV export.',
      path: '/app/monitoring',
      color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25 hover:border-emerald-400/60',
      ctaColor: 'text-emerald-400 group-hover:text-emerald-300',
    },
    {
      icon: Cpu,
      title: 'Sensor Dashboard',
      desc: 'Live smoke, temperature, humidity, distance, PIR motion, and buzzer telemetry.',
      path: '/app/sensors',
      color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/25 hover:border-cyan-400/60',
      ctaColor: 'text-cyan-400 group-hover:text-cyan-300',
    },
  ];

  return (
    <div className="flex flex-col bg-slate-950 text-slate-100 overflow-x-hidden">
      {/* ── Hero Section ── */}
      <section className="relative overflow-hidden pt-12 pb-10 border-b border-slate-900">
        <div className="pointer-events-none absolute -top-32 -left-24 w-[420px] h-[420px] rounded-full bg-blue-600/15 blur-[120px] animate-float-slow" />
        <div className="pointer-events-none absolute top-6 -right-24 w-[380px] h-[380px] rounded-full bg-cyan-500/12 blur-[120px] animate-float-reverse" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:26px_26px] opacity-30" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-blue-500/0 via-blue-500/10 to-blue-500/0 animate-scanline" />

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
          <div className="animate-fade-up inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-[11px] font-mono font-semibold bg-slate-900/90 text-blue-300 border border-blue-500/30 mb-5 shadow-lg shadow-blue-950/50 backdrop-blur-md">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
            </span>
            <span>SMART INDUSTRY 360</span>
          </div>

          <h1 className="animate-fade-up-1 text-3xl sm:text-5xl font-black tracking-tight text-white leading-[1.1]">
            AI{' '}
            <span className="bg-gradient-to-r from-blue-400 via-cyan-300 to-indigo-400 bg-clip-text text-transparent animate-gradient-text">
              Industrial Safety
            </span>{' '}
            &amp; Live Monitoring
          </h1>

          <p className="animate-fade-up-2 mt-3.5 text-sm sm:text-base text-slate-400 max-w-2xl mx-auto leading-relaxed">
            Real-time computer vision for fire detection, PPE compliance, fall alerts, and forklift proximity.
          </p>
        </div>
      </section>

      {/* ── 4 Core AI Vision Modules ── */}
      <section className="py-10 relative border-b border-slate-900 bg-slate-950/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="text-center space-y-1">
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              AI Safety Vision Suite
            </h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Four real-time hazard detection channels operating over live video feeds.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {visionModels.map((model) => {
              const Icon = model.icon;
              return (
                <div
                  key={model.title}
                  className={`dashboard-card group relative h-full flex flex-col justify-between p-5 rounded-2xl bg-gradient-to-b ${model.accent} border shadow-lg`}
                >
                  <div>
                    <div className={`w-10 h-10 rounded-xl border flex items-center justify-center mb-3.5 ${model.iconColor}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-sm font-bold text-white mb-1.5">{model.title}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{model.desc}</p>
                  </div>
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
      <section className="py-10 bg-slate-950">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {workspaces.map((ws) => {
              const Icon = ws.icon;
              return (
                <Link
                  key={ws.path}
                  to={ws.path}
                  className={`dashboard-card group h-full p-5 sm:p-6 rounded-2xl bg-slate-900/80 border ${ws.color} flex items-center justify-between gap-4`}
                >
                  <div className="flex items-start gap-4">
                    <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${ws.color}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">{ws.title}</h3>
                      <p className="text-xs text-slate-400 leading-relaxed mt-1">{ws.desc}</p>
                    </div>
                  </div>
                  <div className={`flex items-center gap-1 text-xs font-bold shrink-0 ${ws.ctaColor}`}>
                    <span>Open</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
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
