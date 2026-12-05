import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import { api } from '../../services/api';
import { VisionStatus, RTDBEvent } from '../../types';
import { useWebSocket } from '../../context/WebSocketContext';
import { subscribe as subscribeFirebase, subscribeRecentEvents } from '../../services/firebase';

export const LiveMonitoringPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const { subscribe } = useWebSocket();
  const [visionStatus, setVisionStatus] = useState<VisionStatus | null>(null);
  const [rtdbEvents, setRtdbEvents] = useState<RTDBEvent[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const fetchMonitoringData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const vis = await api.getVisionStatus(plantId).catch(() => null);
      if (vis) setVisionStatus((prev) => prev || vis);
    } catch (err) {
      console.error('Failed to load telemetry data:', err);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setVisionStatus(null);
    fetchMonitoringData();

    const unsubVisWs = subscribe('VISION_STATUS_UPDATED', (payload: VisionStatus) => {
      if (!payload?.plant_id || Number(payload.plant_id) === Number(plantId)) {
        setVisionStatus(payload);
      }
    });
    const unsubVisFb = subscribeFirebase(`vision_status/plant_${plantId}`, (payload: any) => {
      setVisionStatus(payload && typeof payload === 'object' ? (payload as VisionStatus) : null);
    });
    const unsubEventsFb = subscribeRecentEvents(
      plantId,
      (list) => setRtdbEvents(list.slice(0, 12) as RTDBEvent[]),
      25
    );

    const interval = setInterval(() => fetchMonitoringData(false), 10000);
    return () => {
      unsubVisWs();
      unsubVisFb();
      unsubEventsFb();
      clearInterval(interval);
    };
  }, [plantId, subscribe]);

  const lastVisionTs = visionStatus?.last_updated || (visionStatus as any)?.last_update;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* ── Page Header ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white flex items-center gap-2">
              Live Safety Monitoring
              <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                LIVE RTDB
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Real-time camera telemetry, alarm state, and 4-model YOLO11 detection stream.
            </p>
          </div>
        </div>

        <button
          onClick={() => fetchMonitoringData(true)}
          disabled={refreshing}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 text-xs font-semibold transition-all shadow-sm disabled:opacity-50 self-start lg:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-emerald-400' : ''}`} />
          <span>Refresh Stream</span>
        </button>
      </div>

      {/* ── Live YOLO11 Camera Vision Stream ── */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white flex flex-wrap items-center gap-2">
                <span>Live YOLO11 Camera Stream</span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/25">
                  {visionStatus?.device_id || 'camera_1'}
                </span>
                <span
                  className={`font-mono text-[10px] px-2 py-0.5 rounded-full border font-bold ${
                    visionStatus?.monitor_connected && visionStatus?.camera_connected
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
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
                  ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800'
                  : 'bg-slate-950 text-slate-400 border-slate-800'
              }`}
            >
              CAM: {visionStatus?.camera_connected ? 'CONNECTED' : 'OFFLINE'}
            </span>
            <span
              className={`px-2.5 py-1 rounded-lg border font-bold flex items-center gap-1 ${
                visionStatus?.alarm_active
                  ? 'bg-rose-950/80 text-rose-400 border-rose-700 animate-pulse'
                  : 'bg-slate-950 text-emerald-400 border-slate-800'
              }`}
            >
              {visionStatus?.alarm_active ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              ALARM: {visionStatus?.alarm_active ? 'ON' : 'OFF'}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 font-bold">
              FPS: {(visionStatus?.fps ?? 0).toFixed(1)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-purple-300 font-bold">
              OBJECTS: {visionStatus?.detection_count ?? 0}
            </span>
          </div>
        </div>

        {/* 4 YOLO11 Model Telemetry Channels */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Channel 1: Fire */}
          {(() => {
            const active = visionStatus?.fire?.active ?? false;
            const pct = Math.min(Math.round((visionStatus?.fire?.confidence ?? 0) * 100), 100);
            return (
              <div className={`p-4 rounded-xl border space-y-3 ${active ? 'bg-rose-950/35 border-rose-600/80' : 'bg-slate-950/80 border-slate-800'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-orange-500/10 text-orange-400 border border-orange-500/20">
                      CAM-FIRE-01
                    </span>
                    <h3 className="font-bold text-white text-xs mt-1.5">Fire Detection</h3>
                  </div>
                  <Flame className={`w-4 h-4 ${active ? 'text-rose-400 animate-pulse' : 'text-orange-400'}`} />
                </div>
                <div className={`text-xs font-mono font-bold ${active ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {visionStatus?.fire?.status_text || 'FIRE: NORMAL'}
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-slate-400">Confidence</span>
                    <span className="text-white font-bold">{((visionStatus?.fire?.confidence ?? 0) * 100).toFixed(1)}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div className={`h-full rounded-full ${active ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex justify-between text-[10px] font-mono text-slate-500">
                    <span>Threshold: 30%</span>
                    <span>Saved: {visionStatus?.evidence_counts?.FIRE ?? 0}</span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Channel 2: PPE */}
          {(() => {
            const active = visionStatus?.ppe?.violation_active ?? false;
            const violations = visionStatus?.ppe?.violations || [];
            return (
              <div className={`p-4 rounded-xl border space-y-3 ${active ? 'bg-rose-950/35 border-rose-600/80' : 'bg-slate-950/80 border-slate-800'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                      CAM-PPE-01
                    </span>
                    <h3 className="font-bold text-white text-xs mt-1.5">PPE Detection</h3>
                  </div>
                  <HardHat className={`w-4 h-4 ${active ? 'text-rose-400 animate-pulse' : 'text-amber-400'}`} />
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
                  <span>Saved: {visionStatus?.evidence_counts?.PPE ?? 0}</span>
                </div>
              </div>
            );
          })()}

          {/* Channel 3: Fall */}
          {(() => {
            const active = visionStatus?.fall?.active ?? false;
            const pct = Math.min(Math.round((visionStatus?.fall?.confidence ?? 0) * 100), 100);
            return (
              <div className={`p-4 rounded-xl border space-y-3 ${active ? 'bg-rose-950/35 border-rose-600/80' : 'bg-slate-950/80 border-slate-800'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20">
                      CAM-FALL-01
                    </span>
                    <h3 className="font-bold text-white text-xs mt-1.5">Fallen-Person</h3>
                  </div>
                  <UserX className={`w-4 h-4 ${active ? 'text-rose-400 animate-pulse' : 'text-purple-400'}`} />
                </div>
                <div className={`text-xs font-mono font-bold ${active ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {visionStatus?.fall?.status_text || 'FALL: NORMAL'}
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-slate-400">Fall Confidence</span>
                    <span className="text-white font-bold">{((visionStatus?.fall?.confidence ?? 0) * 100).toFixed(1)}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div className={`h-full rounded-full ${active ? 'bg-rose-500' : 'bg-purple-500'}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex justify-between text-[10px] font-mono text-slate-500">
                    <span>Threshold: 35%</span>
                    <span>Saved: {visionStatus?.evidence_counts?.FALL ?? 0}</span>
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
              <div className={`p-4 rounded-xl border space-y-3 ${active ? 'bg-rose-950/35 border-rose-600/80' : 'bg-slate-950/80 border-slate-800'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                      CAM-PROX-01
                    </span>
                    <h3 className="font-bold text-white text-xs mt-1.5">Worker-Forklift</h3>
                  </div>
                  <Truck className={`w-4 h-4 ${active ? 'text-rose-400 animate-pulse' : 'text-cyan-400'}`} />
                </div>
                <div className={`text-xs font-mono font-bold ${active ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {visionStatus?.proximity?.status_text || 'PROXIMITY: NO VISUAL RISK'}
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-slate-400">Closest Gap Ratio</span>
                    <span className={`font-bold ${active ? 'text-rose-400' : 'text-white'}`}>
                      {gap != null ? gap.toFixed(4) : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[10px] font-mono text-slate-500 pt-2">
                    <span>Risk Limit: ≤ {limit}</span>
                    <span>Saved: {visionStatus?.evidence_counts?.PROXIMITY ?? 0}</span>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Live Vision Events & Evidence Bar */}
        <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono">
          <div className="flex flex-wrap items-center gap-2 text-slate-400">
            <span>Evidence Saved:</span>
            {['FIRE', 'PPE', 'FALL', 'PROXIMITY', 'MANUAL'].map((et) => (
              <span key={et} className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300">
                {et}: <strong className="text-blue-400">{visionStatus?.evidence_counts?.[et] ?? 0}</strong>
              </span>
            ))}
          </div>
          {lastVisionTs && (
            <span className="text-slate-500 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Last Vision Sync: {new Date(lastVisionTs).toLocaleTimeString()}
            </span>
          )}
        </div>

        {/* Live Camera Events */}
        {rtdbEvents.length > 0 && (
          <div className="pt-2 space-y-2">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
              Recent RTDB Camera Events ({rtdbEvents.length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {rtdbEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                    ev.status === 'ACTIVE'
                      ? 'bg-rose-950/40 border-rose-700/60 text-rose-200'
                      : 'bg-slate-950/80 border-slate-800 text-slate-300'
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
    </div>
  );
};
