import React, { useState, useEffect } from 'react';
import {
  Activity,
  Flame,
  Cpu,
  FileBarChart,
  ShieldCheck,
  RefreshCw,
  Clock,
  ArrowRight,
  Camera,
  HardHat,
  UserX,
  Truck,
  Volume2,
  VolumeX,
  Gauge,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import { subscribe as subscribeFirebase, subscribeRecentEvents, subscribeFirebaseConnection } from '../../services/firebase';
import { useWebSocket } from '../../context/WebSocketContext';

const pickFresherVision = (prev: any, next: any) => {
  if (!next) return prev;
  if (!prev) return next;
  const prevTs = Date.parse(prev.last_updated || prev.last_update || '') || 0;
  const nextTs = Date.parse(next.last_updated || next.last_update || '') || 0;
  return nextTs >= prevTs ? next : prev;
};

export const OverviewDashboardPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const { subscribe } = useWebSocket();
  const [visionStatus, setVisionStatus] = useState<any>(null);
  const [rtdbEvents, setRtdbEvents] = useState<any[]>([]);
  const [rtdbOnline, setRtdbOnline] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [refreshing, setRefreshing] = useState(false);

  const fetchDashboardData = async () => {
    try {
      setRefreshing(true);
      const vis = await api.getVisionStatus(plantId);
      if (vis) {
        setVisionStatus((prev: any) => pickFresherVision(prev, vis));
      }
      setLastRefreshed(new Date());
    } catch (err) {
      console.error('Failed to refresh dashboard:', err);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setVisionStatus(null);
    fetchDashboardData();

    const unsubConn = subscribeFirebaseConnection((connected) => setRtdbOnline(connected));

    const unsubVisWs = subscribe('VISION_STATUS_UPDATED', (payload: any) => {
      if (!payload?.plant_id || Number(payload.plant_id) === Number(plantId)) {
        setVisionStatus(payload);
        setLastRefreshed(new Date());
      }
    });

    const unsubFbVis = subscribeFirebase(`vision_status/plant_${plantId}`, (payload: any) => {
      setVisionStatus(payload && typeof payload === 'object' ? payload : null);
      setLastRefreshed(new Date());
    });

    const unsubFbEvents = subscribeRecentEvents(
      plantId,
      (list) => setRtdbEvents(list.slice(0, 6)),
      20
    );

    const interval = setInterval(fetchDashboardData, 15000);
    return () => {
      unsubConn();
      unsubVisWs();
      unsubFbVis();
      unsubFbEvents();
      clearInterval(interval);
    };
  }, [plantId, subscribe]);

  const activeEventsCount = rtdbEvents.filter((e) => e.status === 'ACTIVE').length;
  const visionEvidenceTotal =
    visionStatus?.total_evidence_images ??
    (visionStatus?.evidence_counts?.FIRE ?? 0) +
      (visionStatus?.evidence_counts?.PPE ?? 0) +
      (visionStatus?.evidence_counts?.FALL ?? 0) +
      (visionStatus?.evidence_counts?.PROXIMITY ?? 0) +
      (visionStatus?.evidence_counts?.MANUAL ?? 0);
  const lastVisionTs = visionStatus?.last_updated || visionStatus?.last_update;

  const firePct = Math.min(Math.round((visionStatus?.fire?.confidence ?? 0) * 100), 100);
  const fallPct = Math.min(Math.round((visionStatus?.fall?.confidence ?? 0) * 100), 100);
  const ppeViolationActive = Boolean(visionStatus?.ppe?.violation_active ?? visionStatus?.ppe?.active);
  const ppeViolations: string[] = visionStatus?.ppe?.violations || [];
  const gapRatio = visionStatus?.proximity?.closest_gap_ratio ?? visionStatus?.proximity?.gap_ratio;
  const gapThreshold = visionStatus?.proximity?.gap_threshold ?? 0.08;
  const detectionCount = visionStatus?.detection_count ?? visionStatus?.objects_detected ?? 0;

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* ── Page Header Banner ── */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900/95 to-blue-950/40 border border-slate-800/80 p-5 sm:p-6 shadow-xl animate-fade-up">
        <div className="absolute -right-16 -top-16 w-56 h-56 rounded-full bg-blue-500/10 blur-3xl pointer-events-none animate-float-slow" />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="relative flex items-center justify-center w-11 h-11 rounded-xl bg-gradient-to-br from-blue-500/20 to-indigo-500/20 border border-blue-500/40 shadow-lg shadow-blue-950/50">
              <Cpu className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                  Command Dashboard
                </h1>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                  rtdbOnline
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                }`}>
                  <span className="relative flex h-2 w-2">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${rtdbOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                    <span className={`relative inline-flex rounded-full h-2 w-2 ${rtdbOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                  </span>
                  {rtdbOnline ? 'RTDB LIVE' : 'RTDB SYNCING'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                4-Model YOLO11 Safety Telemetry · <code className="font-mono text-slate-300">vision_status/plant_{plantId}</code>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            <div className="text-[11px] font-mono text-slate-300 flex items-center gap-1.5 bg-slate-950/80 px-3 py-2 rounded-xl border border-slate-800">
              <Clock className="w-3.5 h-3.5 text-blue-400" />
              {lastRefreshed.toLocaleTimeString()}
            </div>
            <button
              onClick={fetchDashboardData}
              disabled={refreshing}
              className="p-2 rounded-xl bg-slate-800/90 hover:bg-blue-600/20 text-slate-300 hover:text-blue-300 border border-slate-700 hover:border-blue-500/40 transition-all disabled:opacity-50"
              title="Refresh Dashboard"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-blue-400' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* ── Live KPI Cards Row ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {/* 1 — Camera Feed */}
        <div
          className={`dashboard-card animate-fade-up p-5 rounded-2xl border shadow-lg ${
            visionStatus?.camera_connected
              ? 'bg-gradient-to-br from-emerald-950/60 via-slate-900 to-slate-900 border-emerald-500/40 hazard-glow-green'
              : 'bg-gradient-to-br from-slate-900 to-slate-950/90 border-slate-800'
          }`}
        >
          <div className={`absolute top-0 inset-x-0 h-0.5 ${visionStatus?.camera_connected ? 'bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400' : 'bg-gradient-to-r from-blue-500/60 via-cyan-500/40 to-transparent'}`} />
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                Camera Feed
              </span>
              <div className={`p-2 rounded-xl border ${visionStatus?.camera_connected ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400' : 'bg-blue-500/10 border-blue-500/20 text-blue-400'}`}>
                <Camera className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <span className={`text-2xl font-black font-mono tracking-tight ${visionStatus?.camera_connected ? 'text-emerald-400' : 'text-white'}`}>
                {visionStatus?.camera_connected ? 'ONLINE' : 'STANDBY'}
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-blue-300 font-semibold">
                {visionStatus?.device_id || 'camera_1'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1 border-t border-slate-800/70">
              <span>Monitor Stream</span>
              <span className={visionStatus?.monitor_connected ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                {visionStatus?.monitor_connected ? 'ACTIVE' : 'IDLE'}
              </span>
            </div>
          </div>
        </div>

        {/* 2 — Safety Alarm */}
        <div
          className={`dashboard-card animate-fade-up-1 p-5 rounded-2xl border shadow-lg ${
            visionStatus?.alarm_active || activeEventsCount > 0
              ? 'bg-gradient-to-br from-rose-950/75 via-slate-900 to-slate-900 border-rose-500/60 hazard-glow-red'
              : 'bg-gradient-to-br from-slate-900 to-slate-950/90 border-slate-800'
          }`}
        >
          <div className={`absolute top-0 inset-x-0 h-0.5 ${visionStatus?.alarm_active ? 'bg-gradient-to-r from-rose-500 via-orange-500 to-rose-500' : 'bg-gradient-to-r from-emerald-500/70 via-emerald-400/40 to-transparent'}`} />
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                Safety Alarm
              </span>
              <div className={`p-2 rounded-xl border ${visionStatus?.alarm_active ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'}`}>
                {visionStatus?.alarm_active ? (
                  <Volume2 className="w-4 h-4 animate-pulse" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
              </div>
            </div>
            <div className={`text-2xl font-black font-mono tracking-tight ${visionStatus?.alarm_active || activeEventsCount > 0 ? 'text-rose-400 animate-pulse' : 'text-emerald-400'}`}>
              {visionStatus?.alarm_active ? 'ALARM ON' : activeEventsCount > 0 ? `${activeEventsCount} ACTIVE` : 'ALL CLEAR'}
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1 border-t border-slate-800/70">
              <span>Active Hazards</span>
              <span className={activeEventsCount > 0 ? 'text-rose-400 font-bold' : 'text-slate-300'}>
                {activeEventsCount}
              </span>
            </div>
          </div>
        </div>

        {/* 3 — Live Inference Rate */}
        <div className="dashboard-card animate-fade-up-2 p-5 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950/90 border border-slate-800 shadow-lg">
          <div className="absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-cyan-400 via-blue-500 to-transparent" />
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                Inference Rate
              </span>
              <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/25 text-cyan-400">
                <Gauge className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black font-mono text-white tabular-nums">
                {(visionStatus?.fps ?? 0).toFixed(1)}
              </span>
              <span className="text-xs font-mono font-bold text-cyan-400">FPS</span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1 border-t border-slate-800/70">
              <span>Objects in Frame</span>
              <span className="text-white font-bold">{detectionCount}</span>
            </div>
          </div>
        </div>

        {/* 4 — Evidence Logged */}
        <div className="dashboard-card animate-fade-up-3 p-5 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950/90 border border-slate-800 shadow-lg">
          <div className="absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-purple-400 via-indigo-500 to-transparent" />
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                Evidence Logged
              </span>
              <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-500/25 text-purple-400">
                <FileBarChart className="w-4 h-4" />
              </div>
            </div>
            <div className="text-3xl font-black font-mono text-white tabular-nums">
              {visionEvidenceTotal}
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1 border-t border-slate-800/70">
              <span>RTDB Event Feed</span>
              <span className="text-purple-300 font-bold">{rtdbEvents.length} logged</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Integrated YOLO11 4-Model Vision Safety Suite ── */}
      <div className="relative overflow-hidden p-6 rounded-2xl bg-slate-900/95 border border-slate-800 shadow-2xl dashboard-grid-bg animate-fade-up-4 space-y-5">
        {visionStatus?.camera_connected && (
          <div className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-blue-500/5 to-transparent animate-sweep-x" />
        )}

        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/90">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/25 text-blue-400">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                YOLO11 4-Model Safety Vision Suite
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Fire · PPE Violations · Fallen-Person · Worker-Forklift Proximity
                {lastVisionTs ? ` · Synced ${new Date(lastVisionTs).toLocaleTimeString()}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span
              className={`px-2.5 py-1 rounded-lg border font-bold ${
                visionStatus?.camera_connected
                  ? 'bg-emerald-950/70 text-emerald-400 border-emerald-700/60'
                  : 'bg-slate-950 text-slate-400 border-slate-800'
              }`}
            >
              CAM: {visionStatus?.camera_connected ? 'ONLINE' : 'OFFLINE'}
            </span>
            <span
              className={`px-2.5 py-1 rounded-lg border font-bold flex items-center gap-1.5 ${
                visionStatus?.alarm_active
                  ? 'bg-rose-950/80 text-rose-400 border-rose-600/80 animate-pulse'
                  : 'bg-slate-950 text-emerald-400 border-slate-800'
              }`}
            >
              {visionStatus?.alarm_active ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              ALARM: {visionStatus?.alarm_active ? 'ON' : 'OFF'}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
              FPS: {(visionStatus?.fps ?? 0).toFixed(1)} · OBJ: {detectionCount}
            </span>
          </div>
        </div>

        <div className="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Model 1: Fire */}
          <div
            className={`dashboard-card p-4 rounded-xl border space-y-3 ${
              visionStatus?.fire?.active
                ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red'
                : 'bg-slate-950/85 border-slate-800/90'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-orange-500/10 text-orange-400 border border-orange-500/20">
                MODEL 1 · FIRE
              </span>
              <Flame className={`w-4 h-4 ${visionStatus?.fire?.active ? 'text-rose-400 animate-pulse' : 'text-orange-400'}`} />
            </div>
            <div className={`text-sm font-black font-mono ${visionStatus?.fire?.active ? 'text-rose-400' : 'text-emerald-400'}`}>
              {visionStatus?.fire?.status_text || 'FIRE: NORMAL'}
            </div>
            <div className="space-y-1.5">
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${visionStatus?.fire?.active ? 'bg-rose-500' : 'bg-orange-400'}`}
                  style={{ width: `${firePct}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono text-slate-400">
                <span>Conf: {((visionStatus?.fire?.confidence ?? 0) * 100).toFixed(1)}%</span>
                <span className="text-slate-300 font-semibold">Alerts: {visionStatus?.evidence_counts?.FIRE ?? 0}</span>
              </div>
            </div>
          </div>

          {/* Model 2: PPE */}
          <div
            className={`dashboard-card p-4 rounded-xl border space-y-3 ${
              ppeViolationActive
                ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red'
                : 'bg-slate-950/85 border-slate-800/90'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                MODEL 2 · PPE
              </span>
              <HardHat className={`w-4 h-4 ${ppeViolationActive ? 'text-rose-400 animate-pulse' : 'text-amber-400'}`} />
            </div>
            <div className={`text-sm font-black font-mono ${ppeViolationActive ? 'text-rose-400' : 'text-emerald-400'}`}>
              {visionStatus?.ppe?.status_text || 'PPE: NO VIOLATION CLASS DETECTED'}
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1 min-h-[18px]">
                {ppeViolations.length > 0 ? (
                  ppeViolations.map((v) => (
                    <span key={v} className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-950 text-rose-300 border border-rose-700">
                      {v}
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] font-mono text-slate-500">All gear compliant</span>
                )}
              </div>
              <div className="flex justify-between text-[11px] font-mono text-slate-400">
                <span>Violations: {ppeViolations.length}</span>
                <span className="text-slate-300 font-semibold">Alerts: {visionStatus?.evidence_counts?.PPE ?? 0}</span>
              </div>
            </div>
          </div>

          {/* Model 3: Fall */}
          <div
            className={`dashboard-card p-4 rounded-xl border space-y-3 ${
              visionStatus?.fall?.active
                ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red'
                : 'bg-slate-950/85 border-slate-800/90'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20">
                MODEL 3 · FALL
              </span>
              <UserX className={`w-4 h-4 ${visionStatus?.fall?.active ? 'text-rose-400 animate-pulse' : 'text-purple-400'}`} />
            </div>
            <div className={`text-sm font-black font-mono ${visionStatus?.fall?.active ? 'text-rose-400' : 'text-emerald-400'}`}>
              {visionStatus?.fall?.status_text || 'FALL: NORMAL'}
            </div>
            <div className="space-y-1.5">
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${visionStatus?.fall?.active ? 'bg-rose-500' : 'bg-purple-400'}`}
                  style={{ width: `${fallPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono text-slate-400">
                <span>Conf: {((visionStatus?.fall?.confidence ?? 0) * 100).toFixed(1)}%</span>
                <span className="text-slate-300 font-semibold">Alerts: {visionStatus?.evidence_counts?.FALL ?? 0}</span>
              </div>
            </div>
          </div>

          {/* Model 4: Worker-Forklift Proximity */}
          <div
            className={`dashboard-card p-4 rounded-xl border space-y-3 ${
              visionStatus?.proximity?.active
                ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red'
                : 'bg-slate-950/85 border-slate-800/90'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                MODEL 4 · PROXIMITY
              </span>
              <Truck className={`w-4 h-4 ${visionStatus?.proximity?.active ? 'text-rose-400 animate-pulse' : 'text-cyan-400'}`} />
            </div>
            <div className={`text-sm font-black font-mono ${visionStatus?.proximity?.active ? 'text-rose-400' : 'text-emerald-400'}`}>
              {visionStatus?.proximity?.status_text || 'PROXIMITY: NO VISUAL RISK'}
            </div>
            <div className="space-y-1.5">
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${visionStatus?.proximity?.active ? 'bg-rose-500' : 'bg-cyan-400'}`}
                  style={{
                    width:
                      gapRatio != null
                        ? `${Math.max(8, Math.min(100, Math.round((gapThreshold / Math.max(gapRatio, 0.01)) * 50)))}%`
                        : '0%',
                  }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono text-slate-400">
                <span>Gap: {gapRatio != null ? gapRatio.toFixed(3) : '—'} (≤{gapThreshold})</span>
                <span className="text-slate-300 font-semibold">Alerts: {visionStatus?.evidence_counts?.PROXIMITY ?? 0}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Live RTDB Events Feed */}
        {rtdbEvents.length > 0 && (
          <div className="relative pt-4 border-t border-slate-800/80 space-y-2.5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-bold">
              Live Firebase Event Stream ({rtdbEvents.length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {rtdbEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 transition-all ${
                    ev.status === 'ACTIVE'
                      ? 'bg-rose-950/45 border-rose-600/70 text-rose-200 hazard-glow-red'
                      : 'bg-slate-950/75 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-mono font-bold truncate">
                      [{ev.type}] {ev.title || ev.type}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono truncate">
                      {ev.started_at ? new Date(ev.started_at).toLocaleString() : '—'}
                      {ev.confidence ? ` · ${(ev.confidence * 100).toFixed(1)}%` : ''}
                      {ev.gap_ratio != null ? ` · Gap ${ev.gap_ratio}` : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${
                      ev.status === 'ACTIVE'
                        ? 'bg-rose-600 text-white animate-pulse'
                        : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                    }`}
                  >
                    {ev.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ── Quick Actions Row ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link
          to="/app/monitoring"
          className="dashboard-card flex items-center gap-3 p-4 rounded-2xl border bg-gradient-to-r from-blue-950/40 to-slate-900 border-blue-800/40 hover:border-blue-500/50 group"
        >
          <span className="flex items-center justify-center w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 group-hover:scale-105 transition-transform">
            <Activity className="w-4 h-4 text-blue-400" />
          </span>
          <div>
            <div className="text-xs font-bold text-white group-hover:text-blue-300 transition-colors">
              Live Camera &amp; Alert Stream
            </div>
            <div className="text-[11px] text-slate-400">Full 4-channel telemetry &amp; RTDB events</div>
          </div>
          <ArrowRight className="w-4 h-4 text-blue-400 ml-auto group-hover:translate-x-1 transition-transform" />
        </Link>

        <Link
          to="/app/reports"
          className="dashboard-card flex items-center gap-3 p-4 rounded-2xl border bg-gradient-to-r from-amber-950/35 to-slate-900 border-amber-800/40 hover:border-amber-500/50 group"
        >
          <span className="flex items-center justify-center w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 group-hover:scale-105 transition-transform">
            <FileBarChart className="w-4 h-4 text-amber-400" />
          </span>
          <div>
            <div className="text-xs font-bold text-white group-hover:text-amber-300 transition-colors">
              Evidence Reports &amp; Event Ledger
            </div>
            <div className="text-[11px] text-slate-400">Detection logs, CSV export &amp; print view</div>
          </div>
          <ArrowRight className="w-4 h-4 text-amber-400 ml-auto group-hover:translate-x-1 transition-transform" />
        </Link>
      </div>
    </div>
  );
};
