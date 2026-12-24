import React, { useState, useEffect, useRef } from 'react';
import {
  Activity,
  Clock,
  RefreshCw,
  Camera,
  Flame,
  HardHat,
  UserX,
  Truck,
  Volume2,
  VolumeX,
  Download,
  Printer,
  Image as ImageIcon,
  X,
  ShieldCheck,
  Gauge,
  FileBarChart,
  Trash2,
} from 'lucide-react';
import { api } from '../../services/api';
import { VisionStatus, RTDBEvent } from '../../types';
import { useWebSocket } from '../../context/WebSocketContext';
import { subscribe as subscribeFirebase, subscribeRecentEvents, subscribeFirebaseConnection } from '../../services/firebase';

const formatViolationTag = (raw: string) =>
  raw
    .replace(/^(NO[-_\s]+)/i, 'Missing ')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

const EVENT_DISPLAY_MAP: Record<string, string> = {
  FIRE: 'Fire Detection',
  PPE: 'PPE Violation',
  FALL: 'Fall Detection',
  PROXIMITY: 'Forklift Proximity',
  MANUAL: 'Manual Capture',
};

const formatEventTitle = (ev: RTDBEvent) => {
  const base = EVENT_DISPLAY_MAP[ev.type] || ev.type;
  if (ev.violations?.length) {
    return `${base} · ${ev.violations.map(formatViolationTag).join(', ')}`;
  }
  return base;
};

export const LiveMonitoringPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const { subscribe } = useWebSocket();
  const [visionStatus, setVisionStatus] = useState<VisionStatus | null>(null);
  const [rtdbEvents, setRtdbEvents] = useState<RTDBEvent[]>([]);
  const [rtdbOnline, setRtdbOnline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [snapshotPreview, setSnapshotPreview] = useState<{ title: string; imageUrl: string; capturedAt?: string } | null>(null);
  const [loadingSnapshotId, setLoadingSnapshotId] = useState<string | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  const [clearingEvents, setClearingEvents] = useState<boolean>(false);
  const [confirmClearEvents, setConfirmClearEvents] = useState<boolean>(false);
  const hasRtdbSnapshotRef = useRef(false);

  const handleDeleteEvent = async (eventId: string) => {
    if (!eventId || deletingEventId) return;
    setDeletingEventId(eventId);
    try {
      await api.deleteRtdbEvent(eventId);
      setRtdbEvents((prev) => prev.filter((item) => item.id !== eventId));
    } catch (err) {
      console.error('Failed to delete safety event:', err);
    } finally {
      setDeletingEventId(null);
    }
  };

  const handleClearAllEvents = async () => {
    if (clearingEvents) return;
    if (!confirmClearEvents) {
      setConfirmClearEvents(true);
      return;
    }
    setClearingEvents(true);
    try {
      await api.clearRtdbEvents(plantId);
      setRtdbEvents([]);
      setConfirmClearEvents(false);
    } catch (err) {
      console.error('Failed to clear safety events:', err);
    } finally {
      setClearingEvents(false);
    }
  };

  const openSnapshot = async (ev: RTDBEvent) => {
    try {
      setLoadingSnapshotId(ev.id);
      const res = await api.getRtdbEventImage(ev.id);
      const imageUrl = res?.image_data_url || res?.image_url;
      if (imageUrl) {
        setSnapshotPreview({
          title: formatEventTitle(ev),
          imageUrl,
          capturedAt: res?.captured_at || ev.started_at || undefined,
        });
      }
    } catch {
      // No snapshot stored for this event
    } finally {
      setLoadingSnapshotId(null);
    }
  };

  const fetchMonitoringData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      if (isManual || !hasRtdbSnapshotRef.current) {
        const vis = await api.getVisionStatus(plantId).catch(() => null);
        if (vis && (!hasRtdbSnapshotRef.current || isManual)) {
          setVisionStatus(vis);
        }
      }
    } catch (err) {
      console.error('Failed to load telemetry data:', err);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    hasRtdbSnapshotRef.current = false;
    setVisionStatus(null);
    fetchMonitoringData();

    const unsubConn = subscribeFirebaseConnection((connected) => setRtdbOnline(connected));

    const unsubVisWs = subscribe('VISION_STATUS_UPDATED', (payload: VisionStatus) => {
      if (!payload?.plant_id || Number(payload.plant_id) === Number(plantId)) {
        setVisionStatus(payload);
      }
    });
    const unsubVisFb = subscribeFirebase(`vision_status/plant_${plantId}`, (payload: any) => {
      if (payload && typeof payload === 'object') {
        hasRtdbSnapshotRef.current = true;
        setVisionStatus(payload as VisionStatus);
      } else {
        setVisionStatus(null);
      }
    });
    const unsubEventsFb = subscribeRecentEvents(
      plantId,
      (list) => setRtdbEvents(list.slice(0, 12) as RTDBEvent[]),
      25
    );

    return () => {
      unsubConn();
      unsubVisWs();
      unsubVisFb();
      unsubEventsFb();
    };
  }, [plantId, subscribe]);

  const lastVisionTs = visionStatus?.last_updated || (visionStatus as any)?.last_update;

  const fireActive = Boolean(visionStatus?.fire?.active);
  const fireConf = Number(visionStatus?.fire?.confidence ?? 0);
  const firePct = Math.min(Math.round(fireConf * 100), 100);

  const ppeActive = Boolean(visionStatus?.ppe?.violation_active ?? (visionStatus?.ppe as any)?.active);
  const ppeViolations = visionStatus?.ppe?.violations || [];

  const fallActive = Boolean(visionStatus?.fall?.active);
  const fallConf = Number(visionStatus?.fall?.confidence ?? 0);
  const fallPct = Math.min(Math.round(fallConf * 100), 100);

  const proxActive = Boolean(visionStatus?.proximity?.active);
  const gapRatio = visionStatus?.proximity?.closest_gap_ratio;
  const gapLimit = visionStatus?.proximity?.gap_threshold ?? 0.08;
  const detectionCount = visionStatus?.detection_count ?? 0;
  const activeEventsCount = rtdbEvents.filter((e) => e.status === 'ACTIVE').length;
  const visionEvidenceTotal =
    visionStatus?.total_evidence_images ??
    (visionStatus?.evidence_counts?.FIRE ?? 0) +
      (visionStatus?.evidence_counts?.PPE ?? 0) +
      (visionStatus?.evidence_counts?.FALL ?? 0) +
      (visionStatus?.evidence_counts?.PROXIMITY ?? 0) +
      (visionStatus?.evidence_counts?.MANUAL ?? 0);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* ── Page Header ── */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900/95 to-emerald-950/35 border border-slate-800/80 p-5 sm:p-6 shadow-xl animate-fade-up">
        <div className="absolute -right-16 -top-16 w-52 h-52 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none animate-float-slow" />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shadow-lg">
              <Activity className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white flex flex-wrap items-center gap-2.5">
                Live Safety Monitoring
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
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                Real-time camera telemetry, safety alarms, and alert history.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            <button
              onClick={() => fetchMonitoringData(true)}
              disabled={refreshing}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-950/80 border border-slate-700 text-slate-200 hover:text-white hover:border-emerald-500/40 text-xs font-semibold transition-all shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-emerald-400' : ''}`} />
              <span>Refresh</span>
            </button>
            <a
              href={api.getExportUrl(plantId)}
              download
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold transition-all shadow-lg shadow-blue-900/35"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-all border border-slate-700"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Key Telemetry Strip ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1 — Camera Feed */}
        <div
          className={`dashboard-card animate-fade-up p-4 rounded-2xl border shadow-lg ${
            visionStatus?.camera_connected
              ? 'bg-gradient-to-br from-emerald-950/50 via-slate-900 to-slate-900 border-emerald-500/40 hazard-glow-green'
              : 'bg-gradient-to-br from-slate-900 to-slate-950/90 border-slate-800'
          }`}
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Camera Feed
            </span>
            <div
              className={`p-1.5 rounded-lg border ${
                visionStatus?.camera_connected
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                  : 'bg-blue-500/10 border-blue-500/20 text-blue-400'
              }`}
            >
              <Camera className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2">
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
          <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800/70">
            <span>Monitor</span>
            <span className={`font-mono font-semibold ${visionStatus?.monitor_connected ? 'text-emerald-400' : 'text-slate-300'}`}>
              {visionStatus?.monitor_connected ? 'Active' : 'Idle'}
            </span>
          </div>
        </div>

        {/* 2 — Safety Alarm */}
        <div
          className={`dashboard-card animate-fade-up-1 p-4 rounded-2xl border shadow-lg ${
            visionStatus?.alarm_active || activeEventsCount > 0
              ? 'bg-gradient-to-br from-rose-950/70 via-slate-900 to-slate-900 border-rose-500/60 hazard-glow-red'
              : 'bg-gradient-to-br from-slate-900 to-slate-950/90 border-slate-800'
          }`}
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-rose-400/60 to-transparent" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Safety Alarm
            </span>
            <div
              className={`p-1.5 rounded-lg border ${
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
            className={`mt-2.5 text-2xl font-black font-mono tracking-tight ${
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
          <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800/70">
            <span>Active Hazards</span>
            <span className={`font-mono font-semibold ${activeEventsCount > 0 ? 'text-rose-400' : 'text-slate-300'}`}>
              {activeEventsCount}
            </span>
          </div>
        </div>

        {/* 3 — Inference Rate */}
        <div className="dashboard-card animate-fade-up-2 p-4 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950/90 border border-slate-800 shadow-lg">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-400/70 to-transparent" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Inference Rate
            </span>
            <div className="p-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/25 text-cyan-400">
              <Gauge className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-black font-mono text-white tabular-nums">
              {(visionStatus?.fps ?? 0).toFixed(1)}
            </span>
            <span className="text-xs font-mono font-bold text-cyan-400">FPS</span>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800/70">
            <span>Vision Pipeline</span>
            <span className="font-mono font-semibold text-slate-200">4 Channels</span>
          </div>
        </div>

        {/* 4 — Objects & Evidence */}
        <div className="dashboard-card animate-fade-up-3 p-4 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950/90 border border-slate-800 shadow-lg">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-purple-400/70 to-transparent" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Objects in Frame
            </span>
            <div className="p-1.5 rounded-lg bg-purple-500/10 border border-purple-500/25 text-purple-400">
              <FileBarChart className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-black font-mono text-white tabular-nums">
              {detectionCount}
            </span>
            <span className="text-xs font-mono text-slate-400">Detected</span>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800/70">
            <span>Evidence Saved</span>
            <span className="font-mono font-semibold text-purple-300">{visionEvidenceTotal}</span>
          </div>
        </div>
      </div>

      {/* ── Live Camera Vision Stream ── */}
      <div className="relative overflow-hidden p-5 sm:p-6 rounded-2xl bg-slate-900/95 border border-slate-800 shadow-2xl dashboard-grid-bg animate-fade-up-1 space-y-5">
        {visionStatus?.camera_connected && (
          <div className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-emerald-500/5 to-transparent animate-sweep-x" />
        )}

        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/90">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/25 text-blue-400">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white flex flex-wrap items-center gap-2">
                <span>4-Channel AI Safety Vision</span>
                <span
                  className={`font-mono text-[10px] px-2.5 py-0.5 rounded-full border font-bold ${
                    visionStatus?.monitor_connected && visionStatus?.camera_connected
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {visionStatus?.monitor_connected && visionStatus?.camera_connected ? 'STREAMING' : 'STANDBY'}
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Simultaneous Fire, PPE, Fall, and Forklift Proximity detection channels.
              </p>
            </div>
          </div>

          {lastVisionTs && (
            <div className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5 bg-slate-950/80 px-3 py-1.5 rounded-lg border border-slate-800 self-start sm:self-auto">
              <Clock className="w-3.5 h-3.5 text-blue-400" />
              <span>Synced {new Date(lastVisionTs).toLocaleTimeString()}</span>
            </div>
          )}
        </div>

        {/* 4 Vision Safety Channel Cards */}
        <div className="relative grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Channel 1: Fire */}
          <div className={`dashboard-card p-4 rounded-xl border flex flex-col justify-between space-y-3 ${fireActive ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red' : 'bg-slate-950/85 border-slate-800/90'}`}>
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
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Confidence</span>
                <span className="font-mono text-white font-bold">{(fireConf * 100).toFixed(1)}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div className={`h-full rounded-full transition-all duration-700 ${fireActive ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${firePct}%` }} />
              </div>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Limit 30%</span>
                <span>Alerts <strong className="font-mono text-slate-200">{visionStatus?.evidence_counts?.FIRE ?? 0}</strong></span>
              </div>
            </div>
          </div>

          {/* Channel 2: PPE */}
          <div className={`dashboard-card p-4 rounded-xl border flex flex-col justify-between space-y-3 ${ppeActive ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red' : 'bg-slate-950/85 border-slate-800/90'}`}>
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
              <div className="min-h-[24px] flex flex-wrap gap-1 items-center">
                {ppeViolations.length > 0 ? (
                  ppeViolations.map((v) => (
                    <span key={v} className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-950/90 text-rose-200 border border-rose-700/80">
                      {formatViolationTag(v)}
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-slate-500">All gear verified</span>
                )}
              </div>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Limit 35%</span>
                <span>Alerts <strong className="font-mono text-slate-200">{visionStatus?.evidence_counts?.PPE ?? 0}</strong></span>
              </div>
            </div>
          </div>

          {/* Channel 3: Fall */}
          <div className={`dashboard-card p-4 rounded-xl border flex flex-col justify-between space-y-3 ${fallActive ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red' : 'bg-slate-950/85 border-slate-800/90'}`}>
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
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Confidence</span>
                <span className="font-mono text-white font-bold">{(fallConf * 100).toFixed(1)}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div className={`h-full rounded-full transition-all duration-700 ${fallActive ? 'bg-rose-500' : 'bg-purple-500'}`} style={{ width: `${fallPct}%` }} />
              </div>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Limit 35%</span>
                <span>Alerts <strong className="font-mono text-slate-200">{visionStatus?.evidence_counts?.FALL ?? 0}</strong></span>
              </div>
            </div>
          </div>

          {/* Channel 4: Proximity */}
          <div className={`dashboard-card p-4 rounded-xl border flex flex-col justify-between space-y-3 ${proxActive ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red' : 'bg-slate-950/85 border-slate-800/90'}`}>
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
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Proximity Gap</span>
                <span className={`font-mono font-bold ${proxActive ? 'text-rose-400' : 'text-white'}`}>
                  {gapRatio != null ? gapRatio.toFixed(3) : '—'}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${proxActive ? 'bg-rose-500' : 'bg-cyan-400'}`}
                  style={{
                    width:
                      gapRatio != null
                        ? `${Math.max(8, Math.min(100, Math.round((gapLimit / Math.max(gapRatio, 0.01)) * 50)))}%`
                        : '0%',
                  }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Limit ≤ {gapLimit}</span>
                <span>Alerts <strong className="font-mono text-slate-200">{visionStatus?.evidence_counts?.PROXIMITY ?? 0}</strong></span>
              </div>
            </div>
          </div>
        </div>

        {/* Captured Alerts Summary Bar */}
        <div className="relative pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 text-slate-400">
            <span className="font-semibold text-slate-300">
              Captured Alerts ({visionStatus?.total_evidence_images ?? 0}):
            </span>
            {[
              { key: 'FIRE', label: 'Fire' },
              { key: 'PPE', label: 'PPE' },
              { key: 'FALL', label: 'Fall' },
              { key: 'PROXIMITY', label: 'Proximity' },
              { key: 'MANUAL', label: 'Manual' },
            ].map(({ key, label }) => (
              <span
                key={key}
                className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-blue-500/40 text-slate-300 transition-colors"
              >
                {label}: <strong className="font-mono text-blue-400">{visionStatus?.evidence_counts?.[key] ?? 0}</strong>
              </span>
            ))}
          </div>
          {lastVisionTs && (
            <span className="text-slate-400 font-mono flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-blue-400" />
              Last Sync: {new Date(lastVisionTs).toLocaleTimeString()}
            </span>
          )}
        </div>

        {/* Recent Safety Events */}
        {rtdbEvents.length > 0 && (
          <div className="relative pt-2 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Recent Safety Events ({rtdbEvents.length})
              </div>
              <div className="flex items-center gap-2">
                {confirmClearEvents ? (
                  <>
                    <button
                      type="button"
                      onClick={handleClearAllEvents}
                      disabled={clearingEvents}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-500 px-2.5 py-1 text-[11px] font-semibold text-white transition disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{clearingEvents ? 'Clearing...' : 'Confirm Clear All'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearEvents(false)}
                      disabled={clearingEvents}
                      className="rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition cursor-pointer"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleClearAllEvents}
                    disabled={clearingEvents}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-300 transition disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear Events</span>
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {rtdbEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`px-3.5 py-3 rounded-xl border text-xs flex items-center justify-between gap-2 transition-all ${
                    ev.status === 'ACTIVE'
                      ? 'bg-rose-950/45 border-rose-600/70 text-rose-200 hazard-glow-red'
                      : 'bg-slate-950/85 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">
                      {formatEventTitle(ev)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                      {ev.started_at ? new Date(ev.started_at).toLocaleTimeString() : '—'}
                      {ev.confidence ? ` · ${(ev.confidence * 100).toFixed(1)}%` : ''}
                      {ev.gap_ratio != null ? ` · Gap ${ev.gap_ratio}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openSnapshot(ev)}
                      disabled={loadingSnapshotId === ev.id}
                      title="View Snapshot"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-blue-600/20 border border-slate-700 hover:border-blue-500/40 text-blue-300 text-[10px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <ImageIcon className="w-3 h-3" />
                      <span>{loadingSnapshotId === ev.id ? '...' : 'Snapshot'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEvent(ev.id)}
                      disabled={deletingEventId === ev.id}
                      title="Delete Event"
                      className="inline-flex items-center justify-center p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                        ev.status === 'ACTIVE'
                          ? 'bg-rose-600 text-white animate-pulse'
                          : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                      }`}
                    >
                      {ev.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Snapshot Preview Modal */}
      {snapshotPreview && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSnapshotPreview(null)}
        >
          <div
            className="max-w-2xl w-full rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-white">{snapshotPreview.title}</div>
                {snapshotPreview.capturedAt && (
                  <div className="text-[11px] text-slate-400 font-mono">
                    Captured: {new Date(snapshotPreview.capturedAt).toLocaleString()}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSnapshotPreview(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-950 flex justify-center">
              <img
                src={snapshotPreview.imageUrl}
                alt={snapshotPreview.title}
                className="max-h-[70vh] rounded-xl border border-slate-800 object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
