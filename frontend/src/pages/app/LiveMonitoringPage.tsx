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
} from 'lucide-react';
import { api } from '../../services/api';
import { VisionStatus, RTDBEvent } from '../../types';
import { useWebSocket } from '../../context/WebSocketContext';
import { subscribe as subscribeFirebase, subscribeRecentEvents, subscribeFirebaseConnection } from '../../services/firebase';

export const LiveMonitoringPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const { subscribe } = useWebSocket();
  const [visionStatus, setVisionStatus] = useState<VisionStatus | null>(null);
  const [rtdbEvents, setRtdbEvents] = useState<RTDBEvent[]>([]);
  const [rtdbOnline, setRtdbOnline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [snapshotPreview, setSnapshotPreview] = useState<{ title: string; imageUrl: string; capturedAt?: string } | null>(null);
  const [loadingSnapshotId, setLoadingSnapshotId] = useState<string | null>(null);
  const hasRtdbSnapshotRef = useRef(false);

  const openRtdbSnapshot = async (ev: RTDBEvent) => {
    try {
      setLoadingSnapshotId(ev.id);
      const res = await api.getRtdbEventImage(ev.id);
      const imageUrl = res?.image_data_url || res?.image_url;
      if (imageUrl) {
        setSnapshotPreview({
          title: `[${ev.type}] ${ev.title || ev.type}`,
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
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                  rtdbOnline
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                }`}>
                  <span className="relative flex h-2 w-2">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${rtdbOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                    <span className={`relative inline-flex rounded-full h-2 w-2 ${rtdbOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                  </span>
                  {rtdbOnline ? 'LIVE RTDB' : 'CONNECTING'}
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                Real-time camera telemetry, alarm state, and 4-model YOLO11 detection stream.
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
              <span>Refresh Stream</span>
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

      {/* ── Live YOLO11 Camera Vision Stream ── */}
      <div className="relative overflow-hidden p-5 sm:p-6 rounded-2xl bg-slate-900/95 border border-slate-800 shadow-2xl dashboard-grid-bg animate-fade-up-1 space-y-5">
        {visionStatus?.camera_connected && (
          <div className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-emerald-500/5 to-transparent animate-sweep-x" />
        )}

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-800/90">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/25 text-blue-400">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white flex flex-wrap items-center gap-2">
                <span>Live YOLO11 Camera Stream</span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/25">
                  {visionStatus?.device_id || 'camera_1'}
                </span>
                <span
                  className={`font-mono text-[10px] px-2.5 py-0.5 rounded-full border font-bold ${
                    visionStatus?.monitor_connected && visionStatus?.camera_connected
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {visionStatus?.monitor_connected && visionStatus?.camera_connected ? '● STREAMING' : '○ STANDBY'}
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Firebase RTDB (<code className="font-mono text-slate-300">vision_status/plant_{plantId}</code>)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span
              className={`px-2.5 py-1 rounded-lg border font-bold ${
                visionStatus?.camera_connected
                  ? 'bg-emerald-950/60 text-emerald-400 border-emerald-700/60'
                  : 'bg-slate-950 text-slate-400 border-slate-800'
              }`}
            >
              CAM: {visionStatus?.camera_connected ? 'CONNECTED' : 'OFFLINE'}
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
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-white font-bold">
              FPS: {(visionStatus?.fps ?? 0).toFixed(1)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-purple-300 font-bold">
              OBJECTS: {visionStatus?.detection_count ?? 0}
            </span>
          </div>
        </div>

        {/* 4 YOLO11 Model Telemetry Channels */}
        <div className="relative grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Channel 1: Fire */}
          {(() => {
            const active = visionStatus?.fire?.active ?? false;
            const pct = Math.min(Math.round((visionStatus?.fire?.confidence ?? 0) * 100), 100);
            return (
              <div className={`dashboard-card p-4 rounded-xl border space-y-3 ${active ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red' : 'bg-slate-950/85 border-slate-800/90'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-orange-500/10 text-orange-400 border border-orange-500/20">
                      CAM-FIRE-01
                    </span>
                    <h3 className="font-bold text-white text-xs mt-1.5">Fire Detection</h3>
                  </div>
                  <div className={`p-1.5 rounded-lg border ${active ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-orange-500/10 border-orange-500/20 text-orange-400'}`}>
                    <Flame className={`w-4 h-4 ${active ? 'animate-pulse' : ''}`} />
                  </div>
                </div>
                <div className={`text-xs font-mono font-bold ${active ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {visionStatus?.fire?.status_text || 'FIRE: NORMAL'}
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-slate-400">Confidence</span>
                    <span className="text-white font-bold">{((visionStatus?.fire?.confidence ?? 0) * 100).toFixed(1)}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div className={`h-full rounded-full transition-all duration-700 ${active ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex justify-between text-[10px] font-mono text-slate-500">
                    <span>Threshold: 30%</span>
                    <span className="text-slate-300">Saved: {visionStatus?.evidence_counts?.FIRE ?? 0}</span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Channel 2: PPE */}
          {(() => {
            const active = Boolean(visionStatus?.ppe?.violation_active ?? (visionStatus?.ppe as any)?.active);
            const violations = visionStatus?.ppe?.violations || [];
            return (
              <div className={`dashboard-card p-4 rounded-xl border space-y-3 ${active ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red' : 'bg-slate-950/85 border-slate-800/90'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                      CAM-PPE-01
                    </span>
                    <h3 className="font-bold text-white text-xs mt-1.5">PPE Detection</h3>
                  </div>
                  <div className={`p-1.5 rounded-lg border ${active ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-amber-500/10 border-amber-500/20 text-amber-400'}`}>
                    <HardHat className={`w-4 h-4 ${active ? 'animate-pulse' : ''}`} />
                  </div>
                </div>
                <div className={`text-xs font-mono font-bold ${active ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {visionStatus?.ppe?.status_text || 'PPE: NO VIOLATION CLASS DETECTED'}
                </div>
                <div className="min-h-[38px] flex flex-wrap gap-1 items-start">
                  {violations.length > 0 ? (
                    violations.map((v) => (
                      <span key={v} className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-950 text-rose-300 border border-rose-700">
                        {v}
                      </span>
                    ))
                  ) : (
                    <span className="text-[11px] font-mono text-slate-500">No active violation classes</span>
                  )}
                </div>
                <div className="flex justify-between text-[10px] font-mono text-slate-500">
                  <span>Threshold: 35%</span>
                  <span className="text-slate-300">Saved: {visionStatus?.evidence_counts?.PPE ?? 0}</span>
                </div>
              </div>
            );
          })()}

          {/* Channel 3: Fall */}
          {(() => {
            const active = visionStatus?.fall?.active ?? false;
            const pct = Math.min(Math.round((visionStatus?.fall?.confidence ?? 0) * 100), 100);
            return (
              <div className={`dashboard-card p-4 rounded-xl border space-y-3 ${active ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red' : 'bg-slate-950/85 border-slate-800/90'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20">
                      CAM-FALL-01
                    </span>
                    <h3 className="font-bold text-white text-xs mt-1.5">Fallen-Person</h3>
                  </div>
                  <div className={`p-1.5 rounded-lg border ${active ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-purple-500/10 border-purple-500/20 text-purple-400'}`}>
                    <UserX className={`w-4 h-4 ${active ? 'animate-pulse' : ''}`} />
                  </div>
                </div>
                <div className={`text-xs font-mono font-bold ${active ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {visionStatus?.fall?.status_text || 'FALL: NORMAL'}
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-slate-400">Fall Confidence</span>
                    <span className="text-white font-bold">{((visionStatus?.fall?.confidence ?? 0) * 100).toFixed(1)}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div className={`h-full rounded-full transition-all duration-700 ${active ? 'bg-rose-500' : 'bg-purple-500'}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex justify-between text-[10px] font-mono text-slate-500">
                    <span>Threshold: 35%</span>
                    <span className="text-slate-300">Saved: {visionStatus?.evidence_counts?.FALL ?? 0}</span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Channel 4: Proximity */}
          {(() => {
            const active = visionStatus?.proximity?.active ?? false;
            const gap = visionStatus?.proximity?.closest_gap_ratio;
            const limit = visionStatus?.proximity?.gap_threshold ?? 0.08;
            return (
              <div className={`dashboard-card p-4 rounded-xl border space-y-3 ${active ? 'bg-rose-950/45 border-rose-500/80 hazard-glow-red' : 'bg-slate-950/85 border-slate-800/90'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                      CAM-PROX-01
                    </span>
                    <h3 className="font-bold text-white text-xs mt-1.5">Worker-Forklift</h3>
                  </div>
                  <div className={`p-1.5 rounded-lg border ${active ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-cyan-500/10 border-cyan-500/20 text-cyan-400'}`}>
                    <Truck className={`w-4 h-4 ${active ? 'animate-pulse' : ''}`} />
                  </div>
                </div>
                <div className={`text-xs font-mono font-bold ${active ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {visionStatus?.proximity?.status_text || 'PROXIMITY: NO VISUAL RISK'}
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-slate-400">Closest Gap Ratio</span>
                    <span className={`font-bold ${active ? 'text-rose-400' : 'text-white'}`}>
                      {gap != null ? gap.toFixed(4) : '—'}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-700 ${active ? 'bg-rose-500' : 'bg-cyan-400'}`}
                      style={{
                        width:
                          gap != null
                            ? `${Math.max(8, Math.min(100, Math.round((limit / Math.max(gap, 0.01)) * 50)))}%`
                            : '0%',
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] font-mono text-slate-500">
                    <span>Risk Limit: ≤ {limit}</span>
                    <span className="text-slate-300">Saved: {visionStatus?.evidence_counts?.PROXIMITY ?? 0}</span>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Live Vision Events & Evidence Bar */}
        <div className="relative pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono">
          <div className="flex flex-wrap items-center gap-2 text-slate-400">
            <span>Evidence Saved ({visionStatus?.total_evidence_images ?? 0}):</span>
            {['FIRE', 'PPE', 'FALL', 'PROXIMITY', 'MANUAL'].map((et) => (
              <span
                key={et}
                className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-blue-500/40 text-slate-300 transition-colors"
              >
                {et}: <strong className="text-blue-400">{visionStatus?.evidence_counts?.[et] ?? 0}</strong>
              </span>
            ))}
          </div>
          {lastVisionTs && (
            <span className="text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-blue-400" />
              Last Vision Sync: {new Date(lastVisionTs).toLocaleTimeString()}
            </span>
          )}
        </div>

        {/* Live Camera Events */}
        {rtdbEvents.length > 0 && (
          <div className="relative pt-2 space-y-2.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
              Recent RTDB Camera Events ({rtdbEvents.length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {rtdbEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 transition-all ${
                    ev.status === 'ACTIVE'
                      ? 'bg-rose-950/45 border-rose-600/70 text-rose-200 hazard-glow-red'
                      : 'bg-slate-950/85 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-mono font-bold truncate">
                      {ev.type}: {ev.title || ev.type}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 truncate">
                      {ev.started_at ? new Date(ev.started_at).toLocaleTimeString() : '—'}
                      {ev.confidence ? ` · ${(ev.confidence * 100).toFixed(1)}%` : ''}
                      {ev.gap_ratio != null ? ` · Gap ${ev.gap_ratio}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openRtdbSnapshot(ev)}
                      disabled={loadingSnapshotId === ev.id}
                      title="View Snapshot"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-blue-600/20 border border-slate-700 hover:border-blue-500/40 text-blue-300 text-[10px] font-mono transition-colors disabled:opacity-50"
                    >
                      <ImageIcon className="w-3 h-3" />
                      <span>{loadingSnapshotId === ev.id ? '...' : 'Snap'}</span>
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
                <div className="text-sm font-bold text-white font-mono">{snapshotPreview.title}</div>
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
