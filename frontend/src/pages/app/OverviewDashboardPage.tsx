import React, { useState, useEffect, useRef } from 'react';
import {
  Flame,
  Cpu,
  FileBarChart,
  ShieldCheck,
  RefreshCw,
  Clock,
  Camera,
  HardHat,
  UserX,
  Truck,
  Volume2,
  Gauge,
} from 'lucide-react';
import { api } from '../../services/api';
import { subscribe as subscribeFirebase, subscribeRecentEvents, subscribeFirebaseConnection } from '../../services/firebase';
import { useWebSocket } from '../../context/WebSocketContext';

const formatViolationTag = (raw: string) =>
  raw
    .replace(/^(NO[-_\s]+)/i, 'Missing ')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export const OverviewDashboardPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const { subscribe } = useWebSocket();
  const [visionStatus, setVisionStatus] = useState<any>(null);
  const [rtdbEvents, setRtdbEvents] = useState<any[]>([]);
  const [rtdbOnline, setRtdbOnline] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [refreshing, setRefreshing] = useState(false);
  const hasRtdbSnapshotRef = useRef(false);

  const fetchDashboardData = async (force = false) => {
    try {
      setRefreshing(true);
      if (force || !hasRtdbSnapshotRef.current) {
        const vis = await api.getVisionStatus(plantId);
        if (vis && (!hasRtdbSnapshotRef.current || force)) {
          setVisionStatus(vis);
        }
      }
      setLastRefreshed(new Date());
    } catch (err) {
      console.error('Failed to refresh dashboard:', err);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    hasRtdbSnapshotRef.current = false;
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
      if (payload && typeof payload === 'object') {
        hasRtdbSnapshotRef.current = true;
        setVisionStatus(payload);
      } else {
        setVisionStatus(null);
      }
      setLastRefreshed(new Date());
    });

    const unsubFbEvents = subscribeRecentEvents(
      plantId,
      (list) => setRtdbEvents(list.slice(0, 6)),
      20
    );

    return () => {
      unsubConn();
      unsubVisWs();
      unsubFbVis();
      unsubFbEvents();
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

  const fireActive = Boolean(visionStatus?.fire?.active);
  const fireConf = Number(visionStatus?.fire?.confidence ?? 0);
  const firePct = Math.min(Math.round(fireConf * 100), 100);

  const ppeActive = Boolean(visionStatus?.ppe?.violation_active ?? visionStatus?.ppe?.active);
  const ppeViolations: string[] = visionStatus?.ppe?.violations || [];

  const fallActive = Boolean(visionStatus?.fall?.active);
  const fallConf = Number(visionStatus?.fall?.confidence ?? 0);
  const fallPct = Math.min(Math.round(fallConf * 100), 100);

  const proxActive = Boolean(visionStatus?.proximity?.active);
  const gapRatio = visionStatus?.proximity?.closest_gap_ratio ?? visionStatus?.proximity?.gap_ratio;
  const gapThreshold = visionStatus?.proximity?.gap_threshold ?? 0.08;
  const detectionCount = visionStatus?.detection_count ?? visionStatus?.objects_detected ?? 0;

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* ── Header Banner ── */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900/95 to-blue-950/40 border border-slate-800/80 p-5 sm:p-6 shadow-xl animate-fade-up">
        <div className="absolute -right-16 -top-16 w-56 h-56 rounded-full bg-blue-500/10 blur-3xl pointer-events-none animate-float-slow" />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex items-center justify-center w-11 h-11 rounded-xl bg-gradient-to-br from-blue-500/20 to-indigo-500/20 border border-blue-500/40 shadow-lg shadow-blue-950/50">
              <Cpu className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                  Command Dashboard
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                    rtdbOnline
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                      : 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                  }`}
                >
                  <span className="relative flex h-2 w-2">
                    <span
                      className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                        rtdbOnline ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    <span
                      className={`relative inline-flex rounded-full h-2 w-2 ${
                        rtdbOnline ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                  </span>
                  {rtdbOnline ? 'LIVE' : 'SYNCING'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Real-Time AI Vision Safety &amp; Facility Monitoring
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            <div className="text-[11px] font-mono text-slate-300 flex items-center gap-1.5 bg-slate-950/80 px-3 py-2 rounded-xl border border-slate-800">
              <Clock className="w-3.5 h-3.5 text-blue-400" />
              {lastRefreshed.toLocaleTimeString()}
            </div>
            <button
              onClick={() => fetchDashboardData(true)}
              disabled={refreshing}
              className="p-2 rounded-xl bg-slate-800/90 hover:bg-blue-600/20 text-slate-300 hover:text-blue-300 border border-slate-700 hover:border-blue-500/40 transition-all disabled:opacity-50"
              title="Refresh Dashboard"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-blue-400' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* ── Key Metrics Row ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {/* 1 — Camera Feed */}
        <div
          className={`dashboard-card animate-fade-up p-5 rounded-2xl border shadow-lg ${
            visionStatus?.camera_connected
              ? 'bg-gradient-to-br from-emerald-950/60 via-slate-900 to-slate-900 border-emerald-500/40 hazard-glow-green'
              : 'bg-gradient-to-br from-slate-900 to-slate-950/90 border-slate-800'
          }`}
        >
          <div
            className={`absolute top-0 inset-x-0 h-0.5 ${
              visionStatus?.camera_connected
                ? 'bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400'
                : 'bg-gradient-to-r from-blue-500/60 via-cyan-500/40 to-transparent'
            }`}
          />
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Camera Feed
              </span>
              <div
                className={`p-2 rounded-xl border ${
                  visionStatus?.camera_connected
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                    : 'bg-blue-500/10 border-blue-500/20 text-blue-400'
                }`}
              >
                <Camera className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-2xl font-black font-mono tracking-tight ${
                  visionStatus?.camera_connected ? 'text-emerald-400' : 'text-white'
                }`}
              >
                {visionStatus?.camera_connected ? 'ONLINE' : 'STANDBY'}
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-blue-300 font-semibold uppercase">
                {visionStatus?.device_id === 'camera_1' ? 'CAM-01' : (visionStatus?.device_id || 'CAM-01')}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800/70">
              <span>Monitor</span>
              <span className={`font-mono font-semibold ${visionStatus?.monitor_connected ? 'text-emerald-400' : 'text-slate-300'}`}>
                {visionStatus?.monitor_connected ? 'Active' : 'Idle'}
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
          <div
            className={`absolute top-0 inset-x-0 h-0.5 ${
              visionStatus?.alarm_active
                ? 'bg-gradient-to-r from-rose-500 via-orange-500 to-rose-500'
                : 'bg-gradient-to-r from-emerald-500/70 via-emerald-400/40 to-transparent'
            }`}
          />
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Safety Alarm
              </span>
              <div
                className={`p-2 rounded-xl border ${
                  visionStatus?.alarm_active
                    ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                    : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                }`}
              >
                {visionStatus?.alarm_active ? (
                  <Volume2 className="w-4 h-4 animate-pulse" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
              </div>
            </div>
            <div
              className={`text-2xl font-black font-mono tracking-tight ${
                visionStatus?.alarm_active || activeEventsCount > 0
                  ? 'text-rose-400 animate-pulse'
                  : 'text-emerald-400'
              }`}
            >
              {visionStatus?.alarm_active
                ? 'TRIGGERED'
                : activeEventsCount > 0
                ? `${activeEventsCount} ACTIVE`
                : 'ALL CLEAR'}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800/70">
              <span>Active Hazards</span>
              <span className={`font-mono font-semibold ${activeEventsCount > 0 ? 'text-rose-400' : 'text-slate-300'}`}>
                {activeEventsCount}
              </span>
            </div>
          </div>
        </div>

        {/* 3 — Inference Rate */}
        <div className="dashboard-card animate-fade-up-2 p-5 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950/90 border border-slate-800 shadow-lg">
          <div className="absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-cyan-400 via-blue-500 to-transparent" />
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
            <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800/70">
              <span>Detected Objects</span>
              <span className="font-mono font-semibold text-white">{detectionCount}</span>
            </div>
          </div>
        </div>

        {/* 4 — Evidence Logged */}
        <div className="dashboard-card animate-fade-up-3 p-5 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950/90 border border-slate-800 shadow-lg">
          <div className="absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-purple-400 via-indigo-500 to-transparent" />
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Captured Alerts
              </span>
              <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-500/25 text-purple-400">
                <FileBarChart className="w-4 h-4" />
              </div>
            </div>
            <div className="text-3xl font-black font-mono text-white tabular-nums">
              {visionEvidenceTotal}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800/70">
              <span>Recorded Events</span>
              <span className="font-mono font-semibold text-purple-300">{rtdbEvents.length}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── AI Vision Safety Models ── */}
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
              <h2 className="text-sm sm:text-base font-bold text-white">
                AI Vision Safety Suite
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Fire · PPE Compliance · Fall Detection · Forklift Proximity
              </p>
            </div>
          </div>

          {lastVisionTs && (
            <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5 self-start sm:self-auto">
              <Clock className="w-3.5 h-3.5 text-blue-400" />
              Last Sync: {new Date(lastVisionTs).toLocaleTimeString()}
            </span>
          )}
        </div>

        <div className="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Model 1: Fire */}
          <div
            className={`dashboard-card p-4 rounded-xl border flex flex-col justify-between space-y-3 ${
              fireActive
                ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red'
                : 'bg-slate-950/85 border-slate-800/90'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">Fire Detection</span>
              <div className={`p-1.5 rounded-lg border ${fireActive ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-orange-500/10 border-orange-500/20 text-orange-400'}`}>
                <Flame className={`w-4 h-4 ${fireActive ? 'animate-pulse' : ''}`} />
              </div>
            </div>
            <div className={`text-lg font-black tracking-tight ${fireActive ? 'text-rose-400' : 'text-emerald-400'}`}>
              {fireActive ? 'Fire Detected' : 'Normal'}
            </div>
            <div className="space-y-1.5">
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${fireActive ? 'bg-rose-500' : 'bg-orange-400'}`}
                  style={{ width: `${firePct}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Confidence <strong className="font-mono text-slate-200">{(fireConf * 100).toFixed(1)}%</strong></span>
                <span>Alerts <strong className="font-mono text-slate-200">{visionStatus?.evidence_counts?.FIRE ?? 0}</strong></span>
              </div>
            </div>
          </div>

          {/* Model 2: PPE */}
          <div
            className={`dashboard-card p-4 rounded-xl border flex flex-col justify-between space-y-3 ${
              ppeActive
                ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red'
                : 'bg-slate-950/85 border-slate-800/90'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">PPE Compliance</span>
              <div className={`p-1.5 rounded-lg border ${ppeActive ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-amber-500/10 border-amber-500/20 text-amber-400'}`}>
                <HardHat className={`w-4 h-4 ${ppeActive ? 'animate-pulse' : ''}`} />
              </div>
            </div>
            <div className={`text-lg font-black tracking-tight ${ppeActive ? 'text-rose-400' : 'text-emerald-400'}`}>
              {ppeActive ? 'Violation' : 'Compliant'}
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1 min-h-[20px]">
                {ppeViolations.length > 0 ? (
                  ppeViolations.map((v) => (
                    <span
                      key={v}
                      className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-950/90 text-rose-200 border border-rose-700/80"
                    >
                      {formatViolationTag(v)}
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-slate-500">All gear verified</span>
                )}
              </div>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Issues <strong className="font-mono text-slate-200">{ppeViolations.length}</strong></span>
                <span>Alerts <strong className="font-mono text-slate-200">{visionStatus?.evidence_counts?.PPE ?? 0}</strong></span>
              </div>
            </div>
          </div>

          {/* Model 3: Fall */}
          <div
            className={`dashboard-card p-4 rounded-xl border flex flex-col justify-between space-y-3 ${
              fallActive
                ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red'
                : 'bg-slate-950/85 border-slate-800/90'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">Fall Detection</span>
              <div className={`p-1.5 rounded-lg border ${fallActive ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-purple-500/10 border-purple-500/20 text-purple-400'}`}>
                <UserX className={`w-4 h-4 ${fallActive ? 'animate-pulse' : ''}`} />
              </div>
            </div>
            <div className={`text-lg font-black tracking-tight ${fallActive ? 'text-rose-400' : 'text-emerald-400'}`}>
              {fallActive ? 'Fall Detected' : 'Normal'}
            </div>
            <div className="space-y-1.5">
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${fallActive ? 'bg-rose-500' : 'bg-purple-400'}`}
                  style={{ width: `${fallPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Confidence <strong className="font-mono text-slate-200">{(fallConf * 100).toFixed(1)}%</strong></span>
                <span>Alerts <strong className="font-mono text-slate-200">{visionStatus?.evidence_counts?.FALL ?? 0}</strong></span>
              </div>
            </div>
          </div>

          {/* Model 4: Worker-Forklift Proximity */}
          <div
            className={`dashboard-card p-4 rounded-xl border flex flex-col justify-between space-y-3 ${
              proxActive
                ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red'
                : 'bg-slate-950/85 border-slate-800/90'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">Forklift Proximity</span>
              <div className={`p-1.5 rounded-lg border ${proxActive ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-cyan-500/10 border-cyan-500/20 text-cyan-400'}`}>
                <Truck className={`w-4 h-4 ${proxActive ? 'animate-pulse' : ''}`} />
              </div>
            </div>
            <div className={`text-lg font-black tracking-tight ${proxActive ? 'text-rose-400' : 'text-emerald-400'}`}>
              {proxActive ? 'Risk Alert' : 'Safe Distance'}
            </div>
            <div className="space-y-1.5">
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${proxActive ? 'bg-rose-500' : 'bg-cyan-400'}`}
                  style={{
                    width:
                      gapRatio != null
                        ? `${Math.max(8, Math.min(100, Math.round((gapThreshold / Math.max(gapRatio, 0.01)) * 50)))}%`
                        : '0%',
                  }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Gap <strong className="font-mono text-slate-200">{gapRatio != null ? gapRatio.toFixed(3) : '—'}</strong></span>
                <span>Alerts <strong className="font-mono text-slate-200">{visionStatus?.evidence_counts?.PROXIMITY ?? 0}</strong></span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
