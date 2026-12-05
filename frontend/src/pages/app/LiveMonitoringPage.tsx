import React, { useState, useEffect, useMemo } from 'react';
import {
  Activity,
  Radio,
  Wifi,
  WifiOff,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  Camera,
  Flame,
  HardHat,
  UserX,
  Truck,
  Volume2,
  VolumeX,
  Server,
  DoorOpen,
  Cpu,
} from 'lucide-react';
import { api } from '../../services/api';
import { Device, Telemetry, VisionStatus, RTDBEvent } from '../../types';
import { useWebSocket } from '../../context/WebSocketContext';
import { subscribe as subscribeFirebase, subscribeRecentEvents } from '../../services/firebase';
import { StatusBadge } from '../../components/common/StatusBadge';

interface RTDBZone {
  id: number;
  plant_id: number;
  name: string;
  code: string;
  floor_level?: string;
  zone_type?: string;
  current_occupancy: number;
  max_occupancy: number;
  hazard_status: string;
}

interface RTDBEvacPlan {
  id: number;
  plant_id: number;
  zone_id: number;
  exit_door_id: string;
  primary_route_name: string;
  secondary_route_name?: string;
  assembly_point_name: string;
  is_blocked: boolean;
}

interface RTDBGateway {
  gateway_id: string;
  plant_id: number;
  name: string;
  ip_address?: string;
  status: string;
  broker_connected: boolean;
  ping_latency_ms?: number;
  packet_loss_percent?: number;
  buffered_events_count?: number;
  last_heartbeat_at?: string;
}

interface RTDBAIModel {
  id: number;
  model_name: string;
  model_type: string;
  version: string;
  status: string;
  precision?: number;
  recall?: number;
  f1_score?: number;
  latency_ms?: number;
}

const normalizeList = <T,>(payload: any): T[] => {
  if (!payload) return [];
  const raw = Array.isArray(payload) ? payload : Object.values(payload);
  return raw.filter((item) => item != null) as T[];
};

export const LiveMonitoringPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const { subscribe } = useWebSocket();
  const [devices, setDevices] = useState<Device[]>([]);
  const [telemetryMap, setTelemetryMap] = useState<Record<string, Telemetry>>({});
  const [visionStatus, setVisionStatus] = useState<VisionStatus | null>(null);
  const [rtdbEvents, setRtdbEvents] = useState<RTDBEvent[]>([]);
  const [zones, setZones] = useState<RTDBZone[]>([]);
  const [evacPlans, setEvacPlans] = useState<RTDBEvacPlan[]>([]);
  const [gateways, setGateways] = useState<RTDBGateway[]>([]);
  const [aiModels, setAiModels] = useState<RTDBAIModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchMonitoringData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const [devs, recents, vis] = await Promise.all([
        api.getDevices(plantId),
        api.getRecentTelemetry(100),
        api.getVisionStatus(plantId).catch(() => null),
      ]);
      setDevices(devs);
      const map: Record<string, Telemetry> = {};
      recents.forEach((t) => {
        if (!map[t.device_id] || new Date(t.timestamp) > new Date(map[t.device_id].timestamp)) {
          map[t.device_id] = t;
        }
      });
      setTelemetryMap(map);
      if (vis) setVisionStatus((prev) => prev || vis);
    } catch (err) {
      console.error('Failed to load telemetry data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setVisionStatus(null);
    fetchMonitoringData();

    const unsubTel = subscribe('TELEMETRY_INGESTED', (t: Telemetry) => {
      setTelemetryMap((prev) => ({ ...prev, [t.device_id]: t }));
    });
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
    const unsubZones = subscribeFirebase('zones', (payload: any) => {
      setZones(
        normalizeList<RTDBZone>(payload)
          .filter((z) => Number(z.plant_id) === Number(plantId))
          .sort((a, b) => Number(a.id) - Number(b.id))
      );
    });
    const unsubEvac = subscribeFirebase('evacuation_plans', (payload: any) => {
      setEvacPlans(
        normalizeList<RTDBEvacPlan>(payload)
          .filter((p) => Number(p.plant_id) === Number(plantId))
      );
    });
    const unsubGateways = subscribeFirebase('gateway_health', (payload: any) => {
      setGateways(
        normalizeList<RTDBGateway>(payload)
          .filter((g) => Number(g.plant_id) === Number(plantId))
      );
    });
    const unsubModels = subscribeFirebase('ai_models', (payload: any) => {
      setAiModels(
        normalizeList<RTDBAIModel>(payload)
          .sort((a, b) => Number(a.id) - Number(b.id))
      );
    });

    const interval = setInterval(() => fetchMonitoringData(false), 10000);
    return () => {
      unsubTel();
      unsubVisWs();
      unsubVisFb();
      unsubEventsFb();
      unsubZones();
      unsubEvac();
      unsubGateways();
      unsubModels();
      clearInterval(interval);
    };
  }, [plantId, subscribe]);

  const evacByZoneId = useMemo(() => {
    const map: Record<number, RTDBEvacPlan> = {};
    evacPlans.forEach((p) => {
      map[Number(p.zone_id)] = p;
    });
    return map;
  }, [evacPlans]);

  const visionModelsByNum = useMemo(() => {
    const map: Record<number, any> = {};
    (visionStatus?.models || []).forEach((m: any) => {
      if (m.model_number != null) map[Number(m.model_number)] = m;
    });
    return map;
  }, [visionStatus]);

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
              Live Safety &amp; Vision Monitoring
              <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                FIREBASE RTDB
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Real-time 4-model YOLO11 camera inference, zone occupancy, evacuation routes, and edge gateway health.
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

      {/* ── Live YOLO11 Integrated Vision Telemetry Stream (camera_1) ── */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white flex flex-wrap items-center gap-2">
                <span>Live YOLO11 Camera Vision Stream</span>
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
                Firebase RTDB (<code className="font-mono text-slate-300">vision_status/plant_{plantId}</code>) · Fire, PPE Violations, Fallen-Person &amp; Worker-Forklift Proximity
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className={`px-2.5 py-1 rounded-lg border font-bold ${
              visionStatus?.camera_connected
                ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800'
                : 'bg-slate-950 text-slate-400 border-slate-800'
            }`}>
              CAM: {visionStatus?.camera_connected ? 'CONNECTED' : 'OFFLINE'}
            </span>
            <span className={`px-2.5 py-1 rounded-lg border font-bold flex items-center gap-1 ${
              visionStatus?.alarm_active
                ? 'bg-rose-950/80 text-rose-400 border-rose-700 animate-pulse'
                : 'bg-slate-950 text-emerald-400 border-slate-800'
            }`}>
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
                    <h3 className="font-bold text-white text-xs mt-1.5">YOLO11 Fire Detection</h3>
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
                    <span>Threshold: {Math.round((visionModelsByNum[1]?.confidence_threshold ?? 0.3) * 100)}%</span>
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
                    <h3 className="font-bold text-white text-xs mt-1.5">YOLO11 PPE Detection</h3>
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
                  <span>Threshold: {Math.round((visionModelsByNum[2]?.confidence_threshold ?? 0.35) * 100)}%</span>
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
                    <h3 className="font-bold text-white text-xs mt-1.5">YOLO11 Fallen-Person</h3>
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
                    <span>Threshold: {Math.round((visionModelsByNum[3]?.confidence_threshold ?? 0.35) * 100)}%</span>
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
                    <h3 className="font-bold text-white text-xs mt-1.5">Worker-Forklift Proximity</h3>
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

      {/* ── Live YOLO11 AI Model Pipeline Registry (ai_models & vision_status.models) ── */}
      {aiModels.length > 0 && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Cpu className="w-4 h-4 text-blue-400" />
                Active YOLO11 Model Weights &amp; Telemetry ({aiModels.length})
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Live model registry synchronized from Firebase RTDB <code className="font-mono text-slate-300">ai_models</code>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {aiModels.map((m) => {
              const cfg = visionModelsByNum[Number(m.id)];
              return (
                <div key={m.id} className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20 font-bold">
                      MODEL #{m.id}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                      m.status === 'ACTIVE'
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25'
                        : 'bg-slate-800 text-slate-400'
                    }`}>
                      {m.status}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-white leading-snug">{m.model_name}</div>
                  {cfg?.weights_file && (
                    <div className="text-[10px] font-mono text-slate-400 flex items-center justify-between">
                      <span className="truncate">{cfg.weights_file}</span>
                      <span className={cfg.weights_present ? 'text-emerald-400' : 'text-amber-400'}>
                        {cfg.weights_present ? 'LOADED' : 'MISSING'}
                      </span>
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-slate-800/80 text-center font-mono text-[10px]">
                    <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
                      <div className="text-slate-500">F1</div>
                      <div className="font-bold text-white">{m.f1_score != null ? `${(m.f1_score * 100).toFixed(1)}%` : '—'}</div>
                    </div>
                    <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
                      <div className="text-slate-500">PREC</div>
                      <div className="font-bold text-emerald-400">{m.precision != null ? `${(m.precision * 100).toFixed(1)}%` : '—'}</div>
                    </div>
                    <div className="p-1.5 rounded bg-slate-900 border border-slate-800">
                      <div className="text-slate-500">LAT</div>
                      <div className="font-bold text-blue-400">{m.latency_ms != null ? `${m.latency_ms}ms` : '—'}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Live Zones & Edge Gateway Telemetry (zones + evacuation_plans + gateway_health) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <DoorOpen className="w-4 h-4 text-purple-400" />
              Live Zone Telemetry &amp; Evacuation Routes ({zones.length})
            </h3>
            <span className="text-[11px] font-mono text-slate-400">
              Firebase <code className="text-slate-300">zones</code>
            </span>
          </div>

          {zones.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No zone records configured for Plant #{plantId}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px] uppercase">
                    <th className="pb-2.5">Zone</th>
                    <th className="pb-2.5">Floor / Type</th>
                    <th className="pb-2.5">Occupancy</th>
                    <th className="pb-2.5">Exit &amp; Muster Point</th>
                    <th className="pb-2.5">Hazard</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {zones.map((z) => {
                    const plan = evacByZoneId[z.id];
                    return (
                      <tr key={z.id} className="hover:bg-slate-850/40">
                        <td className="py-2.5">
                          <div className="font-mono font-bold text-blue-300">{z.code}</div>
                          <div className="text-white font-medium">{z.name}</div>
                        </td>
                        <td className="py-2.5 text-slate-400 font-mono text-[11px]">
                          <div>{z.floor_level}</div>
                          <div className="text-slate-500">{z.zone_type}</div>
                        </td>
                        <td className="py-2.5 font-mono text-slate-200">
                          {z.current_occupancy} / {z.max_occupancy}
                        </td>
                        <td className="py-2.5 font-mono text-[11px] text-slate-300">
                          {plan ? (
                            <>
                              <div>{plan.exit_door_id} ({plan.is_blocked ? 'BLOCKED' : 'CLEAR'})</div>
                              <div className="text-slate-500 truncate max-w-[200px]">{plan.primary_route_name}</div>
                            </>
                          ) : '—'}
                        </td>
                        <td className="py-2.5">
                          <StatusBadge status={z.hazard_status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
          <div className="pb-3 border-b border-slate-800">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-cyan-400" />
              Edge Gateway Status ({gateways.length})
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Firebase <code className="text-slate-300">gateway_health</code>
            </p>
          </div>
          {gateways.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No edge gateways configured for Plant #{plantId}.
            </div>
          ) : (
            <div className="space-y-3">
              {gateways.map((gw) => (
                <div key={gw.gateway_id} className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2.5 text-xs font-mono">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-cyan-300">{gw.gateway_id}</span>
                    <StatusBadge status={gw.status} />
                  </div>
                  <div className="text-white font-sans font-semibold">{gw.name}</div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                    <div className="text-slate-400">IP: <span className="text-slate-200">{gw.ip_address || '—'}</span></div>
                    <div className="text-slate-400">Ping: <span className="text-emerald-400">{gw.ping_latency_ms ?? 0}ms</span></div>
                    <div className="text-slate-400">Broker: <span className={gw.broker_connected ? 'text-emerald-400' : 'text-rose-400'}>{gw.broker_connected ? 'ON' : 'OFF'}</span></div>
                    <div className="text-slate-400">Buffer: <span className="text-slate-200">{gw.buffered_events_count ?? 0}</span></div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Optional Physical IoT Sensor Nodes (only rendered when sensors exist) ── */}
      {devices.length > 0 && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Radio className="w-4 h-4 text-emerald-400" />
              Physical IoT Sensor Nodes ({devices.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {devices.map((dev) => {
              const telem = telemetryMap[dev.device_id];
              const isOffline = dev.connection_status === 'OFFLINE';
              const displayStatus = telem?.status || dev.connection_status;
              return (
                <div key={dev.device_id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-slate-400">{dev.device_id}</span>
                    {isOffline ? <WifiOff className="w-4 h-4 text-rose-400" /> : <Wifi className="w-4 h-4 text-emerald-400" />}
                  </div>
                  <div className="text-sm font-bold text-white">{dev.name}</div>
                  <div className="flex items-center justify-between pt-1">
                    <StatusBadge status={displayStatus} />
                    <span className="font-mono text-sm font-black text-blue-400">
                      {telem ? `${telem.metric_value} ${telem.unit}` : 'Awaiting reading'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {loading && devices.length === 0 && zones.length === 0 && (
        <div className="text-center text-xs font-mono text-slate-500 py-6">
          Synchronizing Firebase RTDB monitoring feeds...
        </div>
      )}
    </div>
  );
};
