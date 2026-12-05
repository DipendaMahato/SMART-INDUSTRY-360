import React, { useState, useEffect, useMemo } from 'react';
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
  Server,
  MapPin,
  DoorOpen,
  Users,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import { subscribe as subscribeFirebase, subscribeRecentEvents } from '../../services/firebase';
import { useWebSocket } from '../../context/WebSocketContext';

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
  is_evacuation_route?: boolean;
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

export const OverviewDashboardPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const { subscribe } = useWebSocket();
  const [plantInfo, setPlantInfo] = useState<any>(null);
  const [visionStatus, setVisionStatus] = useState<any>(null);
  const [rtdbEvents, setRtdbEvents] = useState<any[]>([]);
  const [zones, setZones] = useState<RTDBZone[]>([]);
  const [evacPlans, setEvacPlans] = useState<RTDBEvacPlan[]>([]);
  const [gateways, setGateways] = useState<RTDBGateway[]>([]);
  const [aiModels, setAiModels] = useState<RTDBAIModel[]>([]);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [refreshing, setRefreshing] = useState(false);

  const fetchDashboardData = async () => {
    try {
      setRefreshing(true);
      const sum = await api.getDashboardSummary(plantId);
      if (sum?.vision_summary) {
        setVisionStatus((prev: any) => prev || sum.vision_summary);
      }
      setLastRefreshed(new Date());
    } catch (err) {
      console.error('Failed to refresh dashboard summary:', err);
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

    const unsubFbPlant = subscribeFirebase(`plants/${plantId}`, (payload: any) => {
      setPlantInfo(payload || null);
    });

    const unsubFbVis = subscribeFirebase(`vision_status/plant_${plantId}`, (payload: any) => {
      setVisionStatus(payload && typeof payload === 'object' ? payload : null);
      setLastRefreshed(new Date());
    });

    const unsubFbEvents = subscribeRecentEvents(
      plantId,
      (list) => setRtdbEvents(list.slice(0, 6)),
      25
    );

    const unsubFbZones = subscribeFirebase('zones', (payload: any) => {
      const list = normalizeList<RTDBZone>(payload)
        .filter((z) => Number(z.plant_id) === Number(plantId))
        .sort((a, b) => Number(a.id) - Number(b.id));
      setZones(list);
    });

    const unsubFbEvac = subscribeFirebase('evacuation_plans', (payload: any) => {
      const list = normalizeList<RTDBEvacPlan>(payload)
        .filter((p) => Number(p.plant_id) === Number(plantId));
      setEvacPlans(list);
    });

    const unsubFbGateways = subscribeFirebase('gateway_health', (payload: any) => {
      const list = normalizeList<RTDBGateway>(payload)
        .filter((g) => Number(g.plant_id) === Number(plantId));
      setGateways(list);
    });

    const unsubFbModels = subscribeFirebase('ai_models', (payload: any) => {
      const list = normalizeList<RTDBAIModel>(payload)
        .sort((a, b) => Number(a.id) - Number(b.id));
      setAiModels(list);
    });

    const interval = setInterval(fetchDashboardData, 15000);
    return () => {
      unsubVisWs();
      unsubFbPlant();
      unsubFbVis();
      unsubFbEvents();
      unsubFbZones();
      unsubFbEvac();
      unsubFbGateways();
      unsubFbModels();
      clearInterval(interval);
    };
  }, [plantId, subscribe]);

  const zoneSummary = useMemo(() => {
    const clear = zones.filter((z) => z.hazard_status === 'CLEAR').length;
    const warning = zones.filter((z) => z.hazard_status === 'WARNING').length;
    const evacuate = zones.filter((z) => z.hazard_status === 'EVACUATE').length;
    const totalOcc = zones.reduce((acc, z) => acc + (Number(z.current_occupancy) || 0), 0);
    const maxOcc = zones.reduce((acc, z) => acc + (Number(z.max_occupancy) || 0), 0);
    return { clear, warning, evacuate, totalOcc, maxOcc };
  }, [zones]);

  const openRoutes = useMemo(
    () => evacPlans.filter((p) => !p.is_blocked).length,
    [evacPlans]
  );

  const evacByZoneId = useMemo(() => {
    const map: Record<number, RTDBEvacPlan> = {};
    evacPlans.forEach((p) => {
      map[Number(p.zone_id)] = p;
    });
    return map;
  }, [evacPlans]);

  const primaryGateway = gateways[0] || null;
  const activeEventsCount = rtdbEvents.filter((e) => e.status === 'ACTIVE').length;
  const visionEvidenceTotal = visionStatus?.total_evidence_images ?? (
    (visionStatus?.evidence_counts?.FIRE ?? 0) +
    (visionStatus?.evidence_counts?.PPE ?? 0) +
    (visionStatus?.evidence_counts?.FALL ?? 0) +
    (visionStatus?.evidence_counts?.PROXIMITY ?? 0) +
    (visionStatus?.evidence_counts?.MANUAL ?? 0)
  );
  const lastVisionTs = visionStatus?.last_updated || visionStatus?.last_update;

  const modelMetaByType = useMemo(() => {
    const map: Record<string, RTDBAIModel> = {};
    aiModels.forEach((m) => {
      if (m.model_type) map[m.model_type] = m;
    });
    return map;
  }, [aiModels]);

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-[1600px] mx-auto">

      {/* ── Page Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800/70">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/40">
              <Cpu className="w-4 h-4 text-blue-400" />
            </span>
            Command Dashboard
          </h1>
          <p className="text-xs text-slate-400 mt-1 ml-10 flex flex-wrap items-center gap-2">
            {plantInfo?.name ? (
              <>
                <span className="font-semibold text-slate-200">{plantInfo.name} ({plantInfo.code})</span>
                {plantInfo.location && (
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <MapPin className="w-3 h-3" /> {plantInfo.location}
                  </span>
                )}
              </>
            ) : (
              <span>Plant #{plantId} · Firebase Realtime Database Live Safety Feed</span>
            )}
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

      {/* ── Real-Time Firebase RTDB KPI Cards Row ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">

        {/* 1 — YOLO11 Camera & AI Monitor */}
        <div className={`relative overflow-hidden p-5 rounded-2xl border shadow-lg ${
          visionStatus?.camera_connected
            ? 'bg-gradient-to-br from-emerald-950/60 to-slate-900 border-emerald-700/50'
            : 'bg-gradient-to-br from-slate-900 to-slate-900/90 border-slate-800'
        }`}>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-widest text-blue-400/80">Vision Safety Stream</span>
              <Camera className={`w-4 h-4 ${visionStatus?.camera_connected ? 'text-emerald-400' : 'text-slate-500'}`} />
            </div>
            <div className="flex items-baseline gap-2.5">
              <span className={`text-2xl font-black font-mono ${visionStatus?.camera_connected ? 'text-emerald-400' : 'text-slate-300'}`}>
                {visionStatus?.camera_connected ? 'ONLINE' : 'STANDBY'}
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-400">
                {visionStatus?.device_id || 'camera_1'}
              </span>
            </div>
            <div className="text-[11px] font-mono text-slate-400">
              {(visionStatus?.fps ?? 0).toFixed(1)} FPS · {visionStatus?.detection_count ?? 0} Objects · {aiModels.filter((m) => m.status === 'ACTIVE').length || visionStatus?.models?.length || 0} Models
            </div>
          </div>
        </div>

        {/* 2 — Alarm & Active Events */}
        <div className={`relative overflow-hidden p-5 rounded-2xl border shadow-lg ${
          visionStatus?.alarm_active || activeEventsCount > 0 || zoneSummary.evacuate > 0
            ? 'bg-gradient-to-br from-rose-950/70 to-slate-900 border-rose-700/60'
            : 'bg-gradient-to-br from-slate-900 to-slate-900/90 border-slate-800'
        }`}>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-widest text-rose-400/80">Hazard &amp; Alarm Status</span>
              {visionStatus?.alarm_active ? (
                <Volume2 className="w-4 h-4 text-rose-400 animate-pulse" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              )}
            </div>
            <div className={`text-2xl font-black font-mono ${
              visionStatus?.alarm_active || activeEventsCount > 0 ? 'text-rose-400 animate-pulse' : 'text-emerald-400'
            }`}>
              {visionStatus?.alarm_active ? 'ALARM ACTIVE' : activeEventsCount > 0 ? `${activeEventsCount} ACTIVE` : 'ALL CLEAR'}
            </div>
            <div className="text-[11px] font-mono text-slate-400">
              Evidence Saved: {visionEvidenceTotal} · Active Events: {activeEventsCount}
            </div>
          </div>
        </div>

        {/* 3 — Plant Zones & Occupancy (from RTDB zones) */}
        <div className="relative overflow-hidden p-5 rounded-2xl bg-gradient-to-br from-purple-950/40 to-slate-900 border border-purple-800/40 shadow-lg">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-widest text-purple-400/80">Zone Occupancy</span>
              <Users className="w-4 h-4 text-purple-400" />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-white tabular-nums">{zoneSummary.totalOcc}</span>
              <span className="text-sm text-slate-400 font-mono">/ {zoneSummary.maxOcc} cap</span>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="text-emerald-400">{zoneSummary.clear} Clear</span>
              <span className="text-amber-400">{zoneSummary.warning} Warning</span>
              <span className="text-rose-400">{zoneSummary.evacuate} Evacuate</span>
            </div>
          </div>
        </div>

        {/* 4 — Edge Gateway & Evacuation Plans (from RTDB gateway_health & evacuation_plans) */}
        <div className="relative overflow-hidden p-5 rounded-2xl bg-gradient-to-br from-blue-950/40 to-slate-900 border border-blue-800/40 shadow-lg">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-widest text-cyan-400/80">Gateway &amp; Exit Routes</span>
              <Server className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className={`text-2xl font-black font-mono ${
                primaryGateway?.status === 'HEALTHY' ? 'text-emerald-400' : primaryGateway ? 'text-amber-400' : 'text-slate-400'
              }`}>
                {primaryGateway?.status || 'NONE'}
              </span>
              {primaryGateway?.ping_latency_ms != null && (
                <span className="text-xs font-mono text-slate-400">{primaryGateway.ping_latency_ms} ms</span>
              )}
            </div>
            <div className="text-[11px] font-mono text-slate-400">
              {evacPlans.length > 0
                ? `${openRoutes}/${evacPlans.length} Evacuation Routes Clear`
                : 'No gateways configured'}
            </div>
          </div>
        </div>
      </div>

      {/* ── Integrated YOLO11 4-Model Vision Safety Status (vision_status/plant_X) ── */}
      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-400" />
              Integrated YOLO11 Safety Vision Suite (4 Active Models)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Firebase RTDB <code className="font-mono text-slate-300">vision_status/plant_{plantId}</code>
              {lastVisionTs ? ` · Synced ${new Date(lastVisionTs).toLocaleTimeString()}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-blue-300 font-bold">
              {visionStatus?.device_id || 'camera_1'}
            </span>
            <span className={`px-2.5 py-1 rounded-lg border font-bold ${
              visionStatus?.camera_connected
                ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800'
                : 'bg-slate-950 text-slate-400 border-slate-800'
            }`}>
              CAM: {visionStatus?.camera_connected ? 'ONLINE' : 'OFFLINE'}
            </span>
            <span className={`px-2.5 py-1 rounded-lg border font-bold flex items-center gap-1 ${
              visionStatus?.alarm_active
                ? 'bg-rose-950/70 text-rose-400 border-rose-700 animate-pulse'
                : 'bg-slate-950 text-emerald-400 border-slate-800'
            }`}>
              {visionStatus?.alarm_active ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
              ALARM: {visionStatus?.alarm_active ? 'ON' : 'OFF'}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
              FPS: {(visionStatus?.fps ?? 0).toFixed(1)} · OBJ: {visionStatus?.detection_count ?? 0}
            </span>
            <Link
              to="/app/reports"
              className="px-3 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 font-semibold transition-colors"
            >
              Evidence Logs →
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Model 1: Fire */}
          <div className={`p-4 rounded-xl border space-y-1.5 ${
            visionStatus?.fire?.active
              ? 'bg-rose-950/40 border-rose-600/70'
              : 'bg-slate-950/70 border-slate-800'
          }`}>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>MODEL 1 · FIRE (best.pt)</span>
              <Flame className={`w-4 h-4 ${visionStatus?.fire?.active ? 'text-rose-400 animate-pulse' : 'text-orange-400'}`} />
            </div>
            <div className={`text-sm font-black font-mono ${visionStatus?.fire?.active ? 'text-rose-400' : 'text-emerald-400'}`}>
              {visionStatus?.fire?.status_text || 'FIRE: NORMAL'}
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              Conf: {((visionStatus?.fire?.confidence ?? 0) * 100).toFixed(1)}% · Saved: {visionStatus?.evidence_counts?.FIRE ?? 0}
            </div>
            {modelMetaByType['YOLO11_FIRE']?.f1_score != null && (
              <div className="text-[10px] text-slate-500 font-mono">
                F1 {(modelMetaByType['YOLO11_FIRE'].f1_score * 100).toFixed(1)}% · {modelMetaByType['YOLO11_FIRE'].latency_ms}ms
              </div>
            )}
          </div>

          {/* Model 2: PPE */}
          <div className={`p-4 rounded-xl border space-y-1.5 ${
            visionStatus?.ppe?.violation_active
              ? 'bg-rose-950/40 border-rose-600/70'
              : 'bg-slate-950/70 border-slate-800'
          }`}>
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
                : `Violations: 0 · Saved: ${visionStatus?.evidence_counts?.PPE ?? 0}`}
            </div>
            {modelMetaByType['YOLO11_PPE']?.f1_score != null && (
              <div className="text-[10px] text-slate-500 font-mono">
                F1 {(modelMetaByType['YOLO11_PPE'].f1_score * 100).toFixed(1)}% · {modelMetaByType['YOLO11_PPE'].latency_ms}ms
              </div>
            )}
          </div>

          {/* Model 3: Fall */}
          <div className={`p-4 rounded-xl border space-y-1.5 ${
            visionStatus?.fall?.active
              ? 'bg-rose-950/40 border-rose-600/70'
              : 'bg-slate-950/70 border-slate-800'
          }`}>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>MODEL 3 · FALLEN-PERSON</span>
              <UserX className={`w-4 h-4 ${visionStatus?.fall?.active ? 'text-rose-400 animate-pulse' : 'text-purple-400'}`} />
            </div>
            <div className={`text-sm font-black font-mono ${visionStatus?.fall?.active ? 'text-rose-400' : 'text-emerald-400'}`}>
              {visionStatus?.fall?.status_text || 'FALL: NORMAL'}
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              Conf: {((visionStatus?.fall?.confidence ?? 0) * 100).toFixed(1)}% · Saved: {visionStatus?.evidence_counts?.FALL ?? 0}
            </div>
            {modelMetaByType['YOLO11_FALL']?.f1_score != null && (
              <div className="text-[10px] text-slate-500 font-mono">
                F1 {(modelMetaByType['YOLO11_FALL'].f1_score * 100).toFixed(1)}% · {modelMetaByType['YOLO11_FALL'].latency_ms}ms
              </div>
            )}
          </div>

          {/* Model 4: Worker-Forklift Proximity */}
          <div className={`p-4 rounded-xl border space-y-1.5 ${
            visionStatus?.proximity?.active
              ? 'bg-rose-950/40 border-rose-600/70'
              : 'bg-slate-950/70 border-slate-800'
          }`}>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>MODEL 4 · FORKLIFT RISK</span>
              <Truck className={`w-4 h-4 ${visionStatus?.proximity?.active ? 'text-rose-400 animate-pulse' : 'text-cyan-400'}`} />
            </div>
            <div className={`text-sm font-black font-mono ${visionStatus?.proximity?.active ? 'text-rose-400' : 'text-emerald-400'}`}>
              {visionStatus?.proximity?.status_text || 'PROXIMITY: NO VISUAL RISK'}
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              Gap: {visionStatus?.proximity?.closest_gap_ratio != null ? visionStatus.proximity.closest_gap_ratio.toFixed(3) : '—'} (≤{visionStatus?.proximity?.gap_threshold ?? 0.08}) · Saved: {visionStatus?.evidence_counts?.PROXIMITY ?? 0}
            </div>
            {modelMetaByType['YOLO11_PROXIMITY']?.f1_score != null && (
              <div className="text-[10px] text-slate-500 font-mono">
                F1 {(modelMetaByType['YOLO11_PROXIMITY'].f1_score * 100).toFixed(1)}% · {modelMetaByType['YOLO11_PROXIMITY'].latency_ms}ms
              </div>
            )}
          </div>
        </div>

        {/* Live RTDB Events Feed */}
        {rtdbEvents.length > 0 && (
          <div className="pt-3 border-t border-slate-800/80 space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-bold">
              Live Firebase Vision Event Stream ({rtdbEvents.length})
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

      {/* ── Plant Zones, Evacuation Routes & Gateway Health (Live from Firebase RTDB) ── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Zones & Occupancy (2 columns wide) */}
        <div className="xl:col-span-2 p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <DoorOpen className="w-4 h-4 text-purple-400" />
                Plant Zones &amp; Evacuation Readiness ({zones.length})
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Live data from Firebase <code className="font-mono text-slate-300">zones</code> &amp; <code className="font-mono text-slate-300">evacuation_plans</code>
              </p>
            </div>
            <span className="font-mono text-xs text-slate-300 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800">
              {zoneSummary.totalOcc} / {zoneSummary.maxOcc} Total Occupants
            </span>
          </div>

          {zones.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No zone records configured in Firebase RTDB for Plant #{plantId}.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {zones.map((z) => {
                const occPct = z.max_occupancy > 0 ? Math.min(100, Math.round((z.current_occupancy / z.max_occupancy) * 100)) : 0;
                const plan = evacByZoneId[z.id];
                const isEvac = z.hazard_status === 'EVACUATE';
                const isWarn = z.hazard_status === 'WARNING';
                return (
                  <div
                    key={z.id}
                    className={`p-4 rounded-xl border space-y-2.5 ${
                      isEvac
                        ? 'bg-rose-950/30 border-rose-700/70'
                        : isWarn
                        ? 'bg-amber-950/20 border-amber-700/60'
                        : 'bg-slate-950/70 border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-blue-300">
                            {z.code}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">{z.floor_level}</span>
                        </div>
                        <div className="text-xs font-bold text-white mt-1 truncate">{z.name}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${
                          isEvac
                            ? 'bg-rose-600 text-white'
                            : isWarn
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-600/40'
                            : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25'
                        }`}
                      >
                        {z.hazard_status}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-mono text-slate-400">
                        <span>Occupancy</span>
                        <span className="text-slate-200 font-semibold">
                          {z.current_occupancy} / {z.max_occupancy} ({occPct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${occPct > 85 ? 'bg-amber-500' : 'bg-blue-500'}`}
                          style={{ width: `${occPct}%` }}
                        />
                      </div>
                    </div>

                    {plan && (
                      <div className="pt-1 border-t border-slate-800/70 flex items-center justify-between text-[10px] font-mono text-slate-400">
                        <span>{plan.exit_door_id} · {plan.assembly_point_name}</span>
                        <span className={plan.is_blocked ? 'text-rose-400 font-bold' : 'text-emerald-400'}>
                          {plan.is_blocked ? 'BLOCKED' : 'OPEN'}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Edge Gateway Health (1 column wide) */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
          <div className="pb-3 border-b border-slate-800">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-cyan-400" />
              Edge Gateway Health
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Firebase <code className="font-mono text-slate-300">gateway_health</code> telemetry
            </p>
          </div>

          {gateways.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No gateways linked to Plant #{plantId}.
            </div>
          ) : (
            <div className="space-y-3">
              {gateways.map((gw) => (
                <div key={gw.gateway_id} className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-xs font-bold text-cyan-300">{gw.gateway_id}</div>
                      <div className="text-xs font-semibold text-white mt-0.5">{gw.name}</div>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                      gw.status === 'HEALTHY'
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                    }`}>
                      {gw.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                    <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-500">MQTT Broker</div>
                      <div className={`font-bold flex items-center gap-1 mt-0.5 ${gw.broker_connected ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {gw.broker_connected ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                        {gw.broker_connected ? 'CONNECTED' : 'OFFLINE'}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-500">Ping Latency</div>
                      <div className="font-bold text-white mt-0.5">{gw.ping_latency_ms ?? 0} ms</div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-500">Packet Loss</div>
                      <div className="font-bold text-slate-200 mt-0.5">{gw.packet_loss_percent ?? 0}%</div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-500">Buffered Queue</div>
                      <div className="font-bold text-slate-200 mt-0.5">{gw.buffered_events_count ?? 0}</div>
                    </div>
                  </div>

                  <div className="text-[10px] font-mono text-slate-500 flex justify-between pt-1">
                    <span>IP: {gw.ip_address || '—'}</span>
                    <span>
                      {gw.last_heartbeat_at ? new Date(gw.last_heartbeat_at).toLocaleString() : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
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
            Live Vision &amp; Zone Monitoring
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
            Safety Reports &amp; Evidence Logs
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-amber-500 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
        </Link>
      </div>
    </div>
  );
};
