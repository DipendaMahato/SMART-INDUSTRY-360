import React from 'react';
import { Link } from 'react-router-dom';
import {
  Cpu,
  Radio,
  ArrowRight,
  Flame,
  HardHat,
  UserX,
  Truck,
  Activity,
  FileBarChart,
  LayoutDashboard,
  ShieldCheck,
  Volume2,
  Camera,
} from 'lucide-react';

export const HomePage: React.FC = () => {
  const visionModels = [
    {
      icon: Flame,
      tag: 'MODEL 01',
      title: 'Fire & Flame Detection',
      desc: 'Continuous thermal flame recognition with instant audible alert activation and automated evidence capture.',
      accent: 'from-orange-500/20 to-rose-500/5 border-orange-500/25 hover:border-orange-400/60',
      iconColor: 'text-orange-400 bg-orange-500/15 border-orange-500/30',
      barColor: 'from-orange-500 to-rose-500',
    },
    {
      icon: HardHat,
      tag: 'MODEL 02',
      title: 'PPE Compliance Vision',
      desc: 'Detects hardhats, safety vests, masks, and missing protective equipment violations across work zones.',
      accent: 'from-amber-500/20 to-yellow-500/5 border-amber-500/25 hover:border-amber-400/60',
      iconColor: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
      barColor: 'from-amber-400 to-yellow-400',
    },
    {
      icon: UserX,
      tag: 'MODEL 03',
      title: 'Fallen-Person Detection',
      desc: 'Monitors worker posture to flag possible fall events rapidly with timestamped visual evidence snapshots.',
      accent: 'from-purple-500/20 to-fuchsia-500/5 border-purple-500/25 hover:border-purple-400/60',
      iconColor: 'text-purple-400 bg-purple-500/15 border-purple-500/30',
      barColor: 'from-purple-500 to-pink-500',
    },
    {
      icon: Truck,
      tag: 'MODEL 04',
      title: 'Worker-Forklift Proximity',
      desc: 'Tracks worker-to-forklift separation in real time and triggers proximity warnings before collision risk.',
      accent: 'from-cyan-500/20 to-blue-500/5 border-cyan-500/25 hover:border-cyan-400/60',
      iconColor: 'text-cyan-400 bg-cyan-500/15 border-cyan-500/30',
      barColor: 'from-cyan-400 to-blue-500',
    },
  ];

  const dashboards = [
    {
      icon: LayoutDashboard,
      title: 'Overview Command Dashboard',
      desc: 'Unified executive status combining live sensor telemetry trends and all 4 active YOLO11 safety vision channels.',
      path: '/app/overview',
      color: 'text-blue-400 bg-blue-500/10 border-blue-500/25 hover:border-blue-400/60',
    },
    {
      icon: Activity,
      title: 'Live Sensor Monitoring',
      desc: 'Real-time multi-sensor industrial telemetry streams, safe threshold gauges, and hardware node diagnostics.',
      path: '/app/monitoring',
      color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25 hover:border-emerald-400/60',
    },
    {
      icon: FileBarChart,
      title: 'Reports & Evidence Ledger',
      desc: 'Incident audit trails, compliance metrics, CSV exports, and captured YOLO11 safety alert image logs.',
      path: '/app/reports',
      color: 'text-amber-400 bg-amber-500/10 border-amber-500/25 hover:border-amber-400/60',
    },
  ];

  return (
    <div className="flex flex-col min-h-screen bg-slate-950 text-slate-100 overflow-x-hidden">
      {/* ── Animated Hero Section ── */}
      <section className="relative overflow-hidden pt-20 pb-24 border-b border-slate-900">
        {/* Ambient Animated Blobs */}
        <div className="pointer-events-none absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-blue-600/15 blur-[120px] animate-float-slow" />
        <div className="pointer-events-none absolute top-12 -right-24 w-[440px] h-[440px] rounded-full bg-cyan-500/12 blur-[120px] animate-float-reverse" />
        <div className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-[620px] h-[220px] rounded-full bg-indigo-600/10 blur-[100px]" />

        {/* Subtle Blueprint Grid + Scanning Beam */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:26px_26px] opacity-35" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-blue-500/0 via-blue-500/10 to-blue-500/0 animate-scanline" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
          {/* Live Pill */}
          <div className="animate-fade-up inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full text-xs font-mono font-semibold bg-slate-900/90 text-blue-300 border border-blue-500/30 mb-7 shadow-lg shadow-blue-950/50 backdrop-blur-md">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400" />
            </span>
            <span>SMART INDUSTRY 360 · REAL-TIME PLANT INTELLIGENCE</span>
          </div>

          {/* Hero Title */}
          <h1 className="animate-fade-up-1 text-4xl sm:text-6xl lg:text-7xl font-black tracking-tight text-white max-w-5xl mx-auto leading-[1.08]">
            Intelligent IoT &amp; AI{' '}
            <span className="bg-gradient-to-r from-blue-400 via-cyan-300 to-indigo-400 bg-clip-text text-transparent animate-gradient-text">
              Industrial Safety
            </span>{' '}
            &amp; Real-Time Monitoring
          </h1>

          {/* Subtitle */}
          <p className="animate-fade-up-2 mt-6 text-base sm:text-xl text-slate-400 max-w-3xl mx-auto leading-relaxed">
            Unifying live industrial IoT sensor telemetry with simultaneous YOLO11 computer vision for fire, PPE compliance, fall detection, and worker-forklift proximity safety.
          </p>

          {/* Hero CTA Buttons */}
          <div className="animate-fade-up-3 mt-10 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/app/overview"
              className="group relative px-7 py-4 rounded-2xl text-sm font-bold bg-gradient-to-r from-blue-600 via-blue-500 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-2xl shadow-blue-600/30 hover:shadow-blue-500/45 flex items-center gap-2.5 transition-all duration-300 hover:-translate-y-0.5"
            >
              <Cpu className="w-4 h-4 transition-transform duration-300 group-hover:rotate-12" />
              <span>Enter Industrial Command Center</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>

            <Link
              to="/worker"
              className="group px-7 py-4 rounded-2xl text-sm font-bold bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-700/60 hover:border-rose-500/80 flex items-center gap-2.5 transition-all duration-300 hover:-translate-y-0.5 shadow-xl shadow-rose-950/30"
            >
              <Radio className="w-4 h-4 text-rose-400 animate-pulse" />
              <span>Mobile Worker Portal &amp; SOS</span>
            </Link>
          </div>

          {/* Animated Live Capability Strip */}
          <div className="animate-fade-up-3 mt-14 flex flex-wrap items-center justify-center gap-3 text-xs font-mono text-slate-300">
            <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm">
              <Camera className="w-3.5 h-3.5 text-blue-400" />
              Live Camera Inference
            </span>
            <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm">
              <Activity className="w-3.5 h-3.5 text-emerald-400" />
              WebSocket Sensor Streaming
            </span>
            <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm">
              <Volume2 className="w-3.5 h-3.5 text-rose-400" />
              Instant Audible Hazard Alarms
            </span>
            <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm">
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
              Automated Evidence Capture
            </span>
          </div>
        </div>
      </section>

      {/* ── Animated 4-Model YOLO11 Safety Vision Grid ── */}
      <section className="py-20 relative border-b border-slate-900 bg-slate-950/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center space-y-2">
            <div className="text-xs font-mono font-bold uppercase tracking-widest text-blue-400">
              Integrated AI Safety Suite
            </div>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Simultaneous Multi-Hazard Vision Intelligence
            </h2>
            <p className="text-sm text-slate-400 max-w-2xl mx-auto">
              Four specialized real-time detection pipelines operating concurrently over live video feeds with automated alert escalation.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {visionModels.map((model, idx) => {
              const Icon = model.icon;
              return (
                <div
                  key={model.tag}
                  className={`group relative p-6 rounded-2xl bg-gradient-to-b ${model.accent} border backdrop-blur-sm transition-all duration-300 hover:-translate-y-1.5 hover:shadow-2xl overflow-hidden`}
                  style={{ animationDelay: `${idx * 90}ms` }}
                >
                  {/* Animated Top Accent Line */}
                  <div className={`absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r ${model.barColor} opacity-60 group-hover:opacity-100 transition-opacity`} />

                  <div className="flex items-center justify-between mb-4">
                    <div className={`w-11 h-11 rounded-xl border flex items-center justify-center transition-transform duration-300 group-hover:scale-110 ${model.iconColor}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-mono font-bold tracking-widest text-slate-400 px-2.5 py-1 rounded-full bg-slate-900/90 border border-slate-800">
                      {model.tag}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-white mb-2 group-hover:text-blue-200 transition-colors">
                    {model.title}
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {model.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Interactive 3 Command Modules Section ── */}
      <section className="py-20 bg-gradient-to-b from-slate-950 to-slate-900/60 border-b border-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center space-y-2">
            <div className="text-xs font-mono font-bold uppercase tracking-widest text-emerald-400">
              Unified Control Workspace
            </div>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Direct Access to Command Dashboards
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {dashboards.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className="group p-6 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-blue-500/40 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-blue-950/30 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className={`w-11 h-11 rounded-xl border flex items-center justify-center transition-transform duration-300 group-hover:scale-110 ${item.color}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-lg font-bold text-white group-hover:text-blue-300 transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-blue-400 group-hover:text-blue-300">
                    <span>Open Module</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-1.5" />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Final CTA Banner ── */}
      <section className="py-16 relative overflow-hidden bg-gradient-to-r from-blue-950/50 via-slate-900 to-indigo-950/50 border-b border-slate-800">
        <div className="pointer-events-none absolute -right-20 -top-20 w-72 h-72 rounded-full bg-blue-500/10 blur-3xl animate-pulse" />
        <div className="max-w-5xl mx-auto px-4 text-center space-y-5 relative z-10">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            Ready to Monitor Live Industrial Safety?
          </h2>
          <p className="text-slate-400 text-sm max-w-2xl mx-auto">
            Launch directly into real-time IoT sensor telemetry, YOLO11 visual hazard detection, and instant incident audit logging.
          </p>
          <div className="pt-1">
            <Link
              to="/app/overview"
              className="group inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl text-sm font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-xl shadow-blue-600/25 transition-all duration-300 hover:-translate-y-0.5"
            >
              <Cpu className="w-4 h-4" />
              <span>Open Command Dashboard</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
