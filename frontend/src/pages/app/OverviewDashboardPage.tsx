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
import { subscribe as subscribeFirebase, subscribeRecentEvents } from '../../services/firebase';
import { useWebSocket } from '../../context/WebSocketContext';

export const OverviewDashboardPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const { subscribe } = useWebSocket();
  const [visionStatus, setVisionStatus] = useState<any>(null);
  const [rtdbEvents, setRtdbEvents] = useState<any[]>([]);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [refreshing, setRefreshing] = useState(false);

  const fetchDashboardData = async () => {
    try {
      setRefreshing(true);
      const vis = await api.getVisionStatus(plantId);
      if (vis) {
        setVisionStatus((prev: any) => prev || vis);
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

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* ── Page Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800/70">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/40">
              <Cpu className="w-4 h-4 text-blue-400" />
            </span>
            Command Dashboard
          </h1>
          <p className="text-xs text-slate-400 mt-1 ml-10">
            Real-time 4-Model YOLO11 Safety Monitoring · Firebase RTDB (<code className="font-mono text-slate-300">vision_status/plant_{plantId}</code>)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800">
            <Clock className="w-3.5 h-3.5 text-blue-400" />
            {lastRefreshed.toLocaleTimeString()}
          </div>
          <button
            onClick={fetchDashboardData}
            disabled={refreshing}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-all disabled:opacity-50"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* ── Live KPI Row (Pure Real-Time Values Only) ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {/* 1 — Camera Stream */}
        <div
          className={`p-5 rounded-2xl border shadow-lg space-y-2 ${
            visionStatus?.camera_connected
              ? 'bg-gradient-to-br from-emerald-950/60 to-slate-900 border-emerald-700/50'
              : 'bg-slate-900 border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-widest text-blue-400/80">
              Camera Feed
            </span>
            <Camera
              className={`w-4 h-4 ${visionStatus?.camera_connected ? 'text-emerald-400' : 'text-slate-500'}`}
            />
          </div>
          <div className="flex items-baseline gap-2.5">
            <span
              className={`text-2xl font-black font-mono ${
                visionStatus?.camera_connected ? 'text-emerald-400' : 'text-slate-300'
              }`}
            >
              {visionStatus?.camera_connected ? 'ONLINE' : 'STANDBY'}
            </span>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-400">
              {visionStatus?.device_id || 'camera_1'}
            </span>
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            Monitor: {visionStatus?.monitor_connected ? 'CONNECTED' : 'IDLE'}
          </div>
        </div>

        {/* 2 — Alarm & Hazard Status */}
        <div
          className={`p-5 rounded-2xl border shadow-lg space-y-2 ${
            visionStatus?.alarm_active || activeEventsCount > 0
              ? 'bg-gradient-to-br from-rose-950/70 to-slate-900 border-rose-700/60'
              : 'bg-slate-900 border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-widest text-rose-400/80">
              Safety Alarm
            </span>
            {visionStatus?.alarm_active ? (
              <Volume2 className="w-4 h-4 text-rose-400 animate-pulse" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            )}
          </div>
          <div
            className={`text-2xl font-black font-mono ${
              visionStatus?.alarm_active || activeEventsCount > 0
                ? 'text-rose-400 animate-pulse'
                : 'text-emerald-400'
            }`}
          >
            {visionStatus?.alarm_active ? 'ALARM ON' : activeEventsCount > 0 ? `${activeEventsCount} ACTIVE` : 'ALL CLEAR'}
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            Active Alerts: {activeEventsCount}
          </div>
        </div>

        {/* 3 — Live Inference Throughput */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-lg space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-widest text-cyan-400/80">
              Inference Rate
            </span>
            <Gauge className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black font-mono text-white tabular-nums">
              {(visionStatus?.fps ?? 0).toFixed(1)}
            </span>
            <span className="text-xs font-mono text-slate-400">FPS</span>
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            Objects in Frame: {visionStatus?.detection_count ?? 0}
          </div>
        </div>

        {/* 4 — Recorded Evidence */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-lg space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-widest text-purple-400/80">
              Evidence Logged
            </span>
            <FileBarChart className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-3xl font-black font-mono text-white tabular-nums">
            {visionEvidenceTotal}
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            Events in Feed: {rtdbEvents.length}
          </div>
        </div>
      </div>

      {/* ── Integrated YOLO11 4-Model Vision Safety Suite ── */}
      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-400" />
              YOLO11 4-Model Safety Vision Suite
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Fire · PPE Violations · Fallen-Person · Worker-Forklift Proximity
              {lastVisionTs ? ` · Updated ${new Date(lastVisionTs).toLocaleTimeString()}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span
              className={`px-2.5 py-1 rounded-lg border font-bold ${
                visionStatus?.camera_connected
                  ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800'
                  : 'bg-slate-950 text-slate-400 border-slate-800'
              }`}
            >
              CAM: {visionStatus?.camera_connected ? 'ONLINE' : 'OFFLINE'}
            </span>
            <span
              className={`px-2.5 py-1 rounded-lg border font-bold flex items-center gap-1 ${
                visionStatus?.alarm_active
                  ? 'bg-rose-950/70 text-rose-400 border-rose-700 animate-pulse'
                  : 'bg-slate-950 text-emerald-400 border-slate-800'
              }`}
            >
              {visionStatus?.alarm_active ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
              ALARM: {visionStatus?.alarm_active ? 'ON' : 'OFF'}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
              FPS: {(visionStatus?.fps ?? 0).toFixed(1)} · OBJ: {visionStatus?.detection_count ?? 0}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Model 1: Fire */}
          <div
            className={`p-4 rounded-xl border space-y-1.5 ${
              visionStatus?.fire?.active ? 'bg-rose-950/40 border-rose-600/70' : 'bg-slate-950/70 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>MODEL 1 · FIRE</span>
              <Flame className={`w-4 h-4 ${visionStatus?.fire?.active ? 'text-rose-400 animate-pulse' : 'text-orange-400'}`} />
            </div>
            <div className={`text-sm font-black font-mono ${visionStatus?.fire?.active ? 'text-rose-400' : 'text-emerald-400'}`}>
              {visionStatus?.fire?.status_text || 'FIRE: NORMAL'}
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              Conf: {((visionStatus?.fire?.confidence ?? 0) * 100).toFixed(1)}% · Alerts: {visionStatus?.evidence_counts?.FIRE ?? 0}
            </div>
          </div>

          {/* Model 2: PPE */}
          <div
            className={`p-4 rounded-xl border space-y-1.5 ${
              visionStatus?.ppe?.violation_active ? 'bg-rose-950/40 border-rose-600/70' : 'bg-slate-950/70 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>MODEL 2 · PPE</span>
              <HardHat className={`w-4 h-4 ${visionStatus?.ppe?.violation_active ? 'text-rose-400 animate-pulse' : 'text-amber-400'}`} />
            </div>
            <div className={`text-sm font-black font-mono ${visionStatus?.ppe?.violation_active ? 'text-rose-400' : 'text-emerald-400'}`}>
              {visionStatus?.ppe?.status_text || 'PPE: NO VIOLATION CLASS DETECTED'}
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              {visionStatus?.ppe?.violations?.length
                ? `Violations: ${visionStatus.ppe.violations.join(', ')}`
                : `Violations: 0 · Alerts: ${visionStatus?.evidence_counts?.PPE ?? 0}`}
            </div>
          </div>

          {/* Model 3: Fall */}
          <div
            className={`p-4 rounded-xl border space-y-1.5 ${
              visionStatus?.fall?.active ? 'bg-rose-950/40 border-rose-600/70' : 'bg-slate-950/70 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>MODEL 3 · FALL</span>
              <UserX className={`w-4 h-4 ${visionStatus?.fall?.active ? 'text-rose-400 animate-pulse' : 'text-purple-400'}`} />
            </div>
            <div className={`text-sm font-black font-mono ${visionStatus?.fall?.active ? 'text-rose-400' : 'text-emerald-400'}`}>
              {visionStatus?.fall?.status_text || 'FALL: NORMAL'}
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              Conf: {((visionStatus?.fall?.confidence ?? 0) * 100).toFixed(1)}% · Alerts: {visionStatus?.evidence_counts?.FALL ?? 0}
            </div>
          </div>

          {/* Model 4: Worker-Forklift Proximity */}
          <div
            className={`p-4 rounded-xl border space-y-1.5 ${
              visionStatus?.proximity?.active ? 'bg-rose-950/40 border-rose-600/70' : 'bg-slate-950/70 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>MODEL 4 · PROXIMITY</span>
              <Truck className={`w-4 h-4 ${visionStatus?.proximity?.active ? 'text-rose-400 animate-pulse' : 'text-cyan-400'}`} />
            </div>
            <div className={`text-sm font-black font-mono ${visionStatus?.proximity?.active ? 'text-rose-400' : 'text-emerald-400'}`}>
              {visionStatus?.proximity?.status_text || 'PROXIMITY: NO VISUAL RISK'}
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              Gap: {visionStatus?.proximity?.closest_gap_ratio != null ? visionStatus.proximity.closest_gap_ratio.toFixed(3) : '—'} (≤{visionStatus?.proximity?.gap_threshold ?? 0.08}) · Alerts: {visionStatus?.evidence_counts?.PROXIMITY ?? 0}
            </div>
          </div>
        </div>

        {/* Live RTDB Events Feed */}
        {rtdbEvents.length > 0 && (
          <div className="pt-3 border-t border-slate-800/80 space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-bold">
              Live Firebase Event Stream ({rtdbEvents.length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {rtdbEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                    ev.status === 'ACTIVE'
                      ? 'bg-rose-950/40 border-rose-700/60 text-rose-200'
                      : 'bg-slate-950/70 border-slate-800 text-slate-300'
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
          className="flex items-center gap-3 p-4 rounded-xl border transition-all group bg-blue-950/30 border-blue-800/30 hover:bg-blue-900/40 hover:border-blue-700/50 hover:shadow-lg"
        >
          <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 group-hover:bg-blue-500/20 transition-all">
            <Activity className="w-4 h-4 text-blue-400" />
          </span>
          <span className="text-xs font-semibold text-blue-300 group-hover:text-blue-200 transition-colors">
            Live Camera &amp; Alert Stream
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-blue-500 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
        </Link>
        <Link
          to="/app/reports"
          className="flex items-center gap-3 p-4 rounded-xl border transition-all group bg-amber-950/30 border-amber-800/30 hover:bg-amber-900/40 hover:border-amber-700/50 hover:shadow-lg"
        >
          <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 group-hover:bg-amber-500/20 transition-all">
            <FileBarChart className="w-4 h-4 text-amber-400" />
          </span>
          <span className="text-xs font-semibold text-amber-300 group-hover:text-amber-200 transition-colors">
            Evidence Reports &amp; Event Ledger
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-amber-500 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
        </Link>
      </div>
    </div>
  );
};
