import React, { useState, useEffect, useMemo } from 'react';
import {
  FileBarChart,
  Download,
  RefreshCw,
  CheckCircle2,
  Camera,
  Cpu,
  DoorOpen,
  Printer,
  Trash2,
  Search,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../../services/api';
import { Incident, VisionAlertEvent } from '../../types';
import { StatusBadge } from '../../components/common/StatusBadge';
import { subscribe as subscribeFirebase, subscribeRecentEvents } from '../../services/firebase';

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

export const ReportsPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const [metrics, setMetrics] = useState<any>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [visionEvents, setVisionEvents] = useState<VisionAlertEvent[]>([]);
  const [visionStatus, setVisionStatus] = useState<any>(null);
  const [rtdbEvents, setRtdbEvents] = useState<any[]>([]);
  const [zones, setZones] = useState<RTDBZone[]>([]);
  const [evacPlans, setEvacPlans] = useState<RTDBEvacPlan[]>([]);
  const [aiModels, setAiModels] = useState<RTDBAIModel[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [clearing, setClearing] = useState(false);

  const fetchData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const [m, inc, vis] = await Promise.all([
        api.getReportMetrics(plantId),
        api.getIncidents(plantId),
        api.getVisionEvents(plantId).catch(() => []),
      ]);
      setMetrics(m);
      setIncidents(inc || []);
      setVisionEvents(vis || []);
    } catch (err) {
      console.error('Failed to load reports data:', err);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setVisionStatus(null);
    fetchData();

    const unsubFbEvents = subscribeRecentEvents(
      plantId,
      (list) => {
        setRtdbEvents(list);
        fetchData(false);
      },
      50
    );
    const unsubFbStatus = subscribeFirebase(`vision_status/plant_${plantId}`, (payload: any) => {
      setVisionStatus(payload && typeof payload === 'object' ? payload : null);
    });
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
    const unsubModels = subscribeFirebase('ai_models', (payload: any) => {
      setAiModels(
        normalizeList<RTDBAIModel>(payload)
          .sort((a, b) => Number(a.id) - Number(b.id))
      );
    });

    return () => {
      unsubFbEvents();
      unsubFbStatus();
      unsubZones();
      unsubEvac();
      unsubModels();
    };
  }, [plantId]);

  const handleClearAll = async () => {
    try {
      setClearing(true);
      await api.clearAllIncidents(plantId);
      await fetchData();
    } catch (err) {
      console.error('Failed to clear incident logs:', err);
    } finally {
      setClearing(false);
    }
  };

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

  const evidenceCounts = useMemo(() => {
    const types = ['FIRE', 'PPE', 'FALL', 'PROXIMITY', 'MANUAL'];
    const out: Record<string, number> = {};
    let total = 0;
    types.forEach((t) => {
      const cnt = Math.max(
        metrics?.vision_metrics?.by_event_type?.[t] ?? 0,
        visionStatus?.evidence_counts?.[t] ?? 0
      );
      out[t] = cnt;
      total += cnt;
    });
    return { byType: out, total: Math.max(total, visionStatus?.total_evidence_images ?? 0) };
  }, [metrics, visionStatus]);

  const zoneSummary = useMemo(() => {
    const totalOcc = zones.reduce((acc, z) => acc + (Number(z.current_occupancy) || 0), 0);
    const maxOcc = zones.reduce((acc, z) => acc + (Number(z.max_occupancy) || 0), 0);
    const clearZones = zones.filter((z) => z.hazard_status === 'CLEAR').length;
    const openExits = evacPlans.filter((p) => !p.is_blocked).length;
    return { totalOcc, maxOcc, clearZones, openExits };
  }, [zones, evacPlans]);

  const aiStats = useMemo(() => {
    const active = aiModels.filter((m) => m.status === 'ACTIVE').length;
    const f1Vals = aiModels.map((m) => m.f1_score).filter((v): v is number => v != null);
    const latVals = aiModels.map((m) => m.latency_ms).filter((v): v is number => v != null);
    const avgF1 = f1Vals.length ? (f1Vals.reduce((a, b) => a + b, 0) / f1Vals.length) * 100 : null;
    const avgLatency = latVals.length ? latVals.reduce((a, b) => a + b, 0) / latVals.length : null;
    return { active, avgF1, avgLatency };
  }, [aiModels]);

  const filteredIncidents = incidents.filter((inc) =>
    inc.incident_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
    inc.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    inc.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* ── Page Header ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
            <FileBarChart className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              Safety Auditing &amp; Vision Reports
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Real-time Firebase RTDB metrics for YOLO11 vision evidence, AI model benchmarks, and zone evacuation compliance.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => fetchData(true)}
            disabled={refreshing}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 text-xs font-semibold transition-all shadow-sm disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-blue-400' : ''}`} />
            <span className="hidden sm:inline">Refresh Data</span>
          </button>

          <a
            href={api.getExportUrl(plantId)}
            download
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold transition-all shadow-lg shadow-blue-900/30"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </a>

          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-all border border-slate-700"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* ── Real-Time Firebase Report KPI Cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        {/* 1 — Evidence Captures */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="uppercase tracking-wider font-mono text-[11px]">Vision Evidence</span>
            <Camera className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-3xl font-black font-mono text-white">
            {evidenceCounts.total}
          </div>
          <div className="text-[11px] text-slate-400 font-mono">
            {rtdbEvents.length} RTDB event logs · {visionEvents.length} verified records
          </div>
        </div>

        {/* 2 — Camera & Alarm State */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="uppercase tracking-wider font-mono text-[11px]">Camera Stream</span>
            {visionStatus?.alarm_active ? (
              <Volume2 className="w-4 h-4 text-rose-400 animate-pulse" />
            ) : (
              <VolumeX className="w-4 h-4 text-emerald-400" />
            )}
          </div>
          <div className={`text-2xl font-black font-mono ${visionStatus?.camera_connected ? 'text-emerald-400' : 'text-slate-300'}`}>
            {visionStatus?.camera_connected ? 'ONLINE' : 'STANDBY'}
          </div>
          <div className="text-[11px] text-slate-400 font-mono">
            FPS: {(visionStatus?.fps ?? 0).toFixed(1)} · Alarm: {visionStatus?.alarm_active ? 'ON' : 'OFF'}
          </div>
        </div>

        {/* 3 — Zone Evacuation Readiness */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="uppercase tracking-wider font-mono text-[11px]">Zone Occupancy</span>
            <DoorOpen className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-3xl font-black font-mono text-purple-400">
            {zoneSummary.totalOcc} <span className="text-base text-slate-500">/ {zoneSummary.maxOcc}</span>
          </div>
          <div className="text-[11px] text-emerald-400 font-mono font-semibold">
            {zoneSummary.clearZones}/{zones.length} Zones Clear · {zoneSummary.openExits} Exits Open
          </div>
        </div>

        {/* 4 — YOLO11 AI Suite Health */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="uppercase tracking-wider font-mono text-[11px]">YOLO11 AI Suite</span>
            <Cpu className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-3xl font-black font-mono text-emerald-400">
            {aiStats.avgF1 != null ? `${aiStats.avgF1.toFixed(1)}%` : `${aiStats.active}`}
          </div>
          <div className="text-[11px] text-slate-400 font-mono">
            {aiStats.active}/{aiModels.length} Active Models
            {aiStats.avgLatency != null ? ` · ${aiStats.avgLatency.toFixed(1)}ms avg` : ''}
          </div>
        </div>
      </div>

      {/* ── YOLO11 AI Model Benchmark Table (from Firebase ai_models & vision_status.models) ── */}
      {aiModels.length > 0 && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
                <Cpu className="w-4 h-4 text-blue-400" />
                YOLO11 Model Benchmarks &amp; Thresholds ({aiModels.length})
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Live model metadata synchronized from Firebase RTDB <code className="font-mono text-slate-300">ai_models</code>
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px] uppercase">
                  <th className="pb-2.5">Model</th>
                  <th className="pb-2.5">Version</th>
                  <th className="pb-2.5">Precision</th>
                  <th className="pb-2.5">Recall</th>
                  <th className="pb-2.5">F1 Score</th>
                  <th className="pb-2.5">Latency</th>
                  <th className="pb-2.5">Threshold</th>
                  <th className="pb-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {aiModels.map((m) => {
                  const cfg = visionModelsByNum[Number(m.id)];
                  return (
                    <tr key={m.id} className="hover:bg-slate-850/40">
                      <td className="py-2.5 font-semibold text-white">{m.model_name}</td>
                      <td className="py-2.5 font-mono text-slate-400">{m.version}</td>
                      <td className="py-2.5 font-mono text-slate-300">
                        {m.precision != null ? `${(m.precision * 100).toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2.5 font-mono text-slate-300">
                        {m.recall != null ? `${(m.recall * 100).toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2.5 font-mono font-bold text-emerald-400">
                        {m.f1_score != null ? `${(m.f1_score * 100).toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2.5 font-mono text-blue-400">
                        {m.latency_ms != null ? `${m.latency_ms} ms` : '—'}
                      </td>
                      <td className="py-2.5 font-mono text-slate-400">
                        {cfg?.confidence_threshold != null ? `${Math.round(cfg.confidence_threshold * 100)}%` : '—'}
                      </td>
                      <td className="py-2.5">
                        <StatusBadge status={m.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── YOLO11 Vision Safety Evidence & Alert Summary ── */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-400" />
              YOLO11 Vision Safety Evidence Ledger ({evidenceCounts.total})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Captured detections across Fire, PPE, Fall, Worker-Forklift Proximity, and Manual screenshots.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-mono">
            {['FIRE', 'PPE', 'FALL', 'PROXIMITY', 'MANUAL'].map((et) => (
              <span key={et} className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
                {et}: <strong className="text-blue-400">{evidenceCounts.byType[et] ?? 0}</strong>
              </span>
            ))}
          </div>
        </div>

        {/* Live Firebase RTDB Events Ledger */}
        {rtdbEvents.length > 0 && (
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-wider text-blue-400 font-bold">
              Firebase RTDB Live Camera Events ({rtdbEvents.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px] uppercase">
                    <th className="pb-2">Type</th>
                    <th className="pb-2">Title</th>
                    <th className="pb-2">Severity</th>
                    <th className="pb-2">Status</th>
                    <th className="pb-2">Confidence / Gap</th>
                    <th className="pb-2">Started</th>
                    <th className="pb-2">Ended</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {rtdbEvents.slice(0, 20).map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2 font-mono font-bold text-blue-400">{ev.type}</td>
                      <td className="py-2 text-white font-medium">
                        {ev.title || ev.type}
                        {ev.violations?.length ? ` (${ev.violations.join(', ')})` : ''}
                      </td>
                      <td className="py-2 font-mono text-amber-300">{ev.severity || 'HIGH'}</td>
                      <td className="py-2">
                        <StatusBadge status={ev.status || 'ACTIVE'} />
                      </td>
                      <td className="py-2 font-mono text-slate-300">
                        {ev.confidence ? `${(ev.confidence * 100).toFixed(1)}%` : ''}
                        {ev.gap_ratio != null ? `Gap ${ev.gap_ratio}` : (!ev.confidence ? '—' : '')}
                      </td>
                      <td className="py-2 font-mono text-[11px] text-slate-400">
                        {ev.started_at ? new Date(ev.started_at).toLocaleString() : '—'}
                      </td>
                      <td className="py-2 font-mono text-[11px] text-slate-400">
                        {ev.ended_at ? new Date(ev.ended_at).toLocaleString() : 'Ongoing'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px] uppercase tracking-wider">
                <th className="pb-3 font-semibold">Category</th>
                <th className="pb-3 font-semibold">YOLO11 Model</th>
                <th className="pb-3 font-semibold">Detected Status</th>
                <th className="pb-3 font-semibold">Confidence</th>
                <th className="pb-3 font-semibold">Alarm</th>
                <th className="pb-3 font-semibold">Evidence File</th>
                <th className="pb-3 font-semibold">Verification</th>
                <th className="pb-3 font-semibold">Captured At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-sans">
              {visionEvents.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No YOLO11 vision alert evidence captured yet.
                  </td>
                </tr>
              ) : (
                visionEvents.slice(0, 25).map((ev) => (
                  <tr key={`${ev.id}-${ev.image_filename}`} className="hover:bg-slate-850/60 transition-colors">
                    <td className="py-3 font-mono font-bold text-blue-400">{ev.event_type}</td>
                    <td className="py-3 text-slate-300">{ev.model_name}</td>
                    <td className="py-3 font-semibold text-white">{ev.status_label}</td>
                    <td className="py-3 font-mono text-slate-300">{(ev.confidence * 100).toFixed(1)}%</td>
                    <td className="py-3 font-mono">
                      <span className={ev.alarm_triggered ? 'text-rose-400 font-bold' : 'text-slate-500'}>
                        {ev.alarm_triggered ? 'ON' : 'OFF'}
                      </span>
                    </td>
                    <td className="py-3 font-mono text-[11px] text-slate-400">
                      {ev.image_url ? (
                        <a href={ev.image_url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
                          {ev.image_filename}
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3">
                      <StatusBadge status={ev.verification_status} />
                    </td>
                    <td className="py-3 text-slate-400 font-mono text-[11px]">
                      {ev.created_at ? new Date(ev.created_at).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Zone Occupancy & Evacuation Compliance Ledger ── */}
      {zones.length > 0 && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
                <DoorOpen className="w-4 h-4 text-purple-400" />
                Plant Zones &amp; Evacuation Compliance ({zones.length})
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Live zone status and emergency egress verification from Firebase RTDB.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px] uppercase">
                  <th className="pb-2.5">Code</th>
                  <th className="pb-2.5">Zone Name</th>
                  <th className="pb-2.5">Floor / Type</th>
                  <th className="pb-2.5">Occupancy</th>
                  <th className="pb-2.5">Exit Door</th>
                  <th className="pb-2.5">Primary Route</th>
                  <th className="pb-2.5">Assembly Point</th>
                  <th className="pb-2.5">Hazard Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {zones.map((z) => {
                  const plan = evacByZoneId[z.id];
                  return (
                    <tr key={z.id} className="hover:bg-slate-850/40">
                      <td className="py-2.5 font-mono font-bold text-blue-300">{z.code}</td>
                      <td className="py-2.5 font-semibold text-white">{z.name}</td>
                      <td className="py-2.5 text-slate-400 font-mono text-[11px]">{z.floor_level} · {z.zone_type}</td>
                      <td className="py-2.5 font-mono text-slate-200">{z.current_occupancy} / {z.max_occupancy}</td>
                      <td className="py-2.5 font-mono text-slate-300">{plan?.exit_door_id || '—'}</td>
                      <td className="py-2.5 text-slate-400 max-w-xs truncate">{plan?.primary_route_name || '—'}</td>
                      <td className="py-2.5 text-slate-400">{plan?.assembly_point_name || '—'}</td>
                      <td className="py-2.5"><StatusBadge status={z.hazard_status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Incident Ledger (expanded only when incidents exist; concise status bar otherwise) ── */}
      {incidents.length === 0 ? (
        <div className="px-5 py-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <span className="font-bold text-white">Plant Incident Ledger Clear</span>
              <span className="text-slate-400 ml-2">0 historical or open plant incidents recorded for Plant #{plantId}.</span>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <CheckCircle2 className="w-3 h-3 inline mr-1" />
            ALL CLEAR
          </span>
        </div>
      ) : (
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
                Recorded Incident History ({filteredIncidents.length})
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {metrics?.mtta_seconds != null ? `MTTA: ${metrics.mtta_seconds}s` : 'MTTA: —'} · {metrics?.mttr_minutes != null ? `MTTR: ${metrics.mttr_minutes}m` : 'MTTR: —'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search incidents..."
                  className="pl-9 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
                />
              </div>
              <button
                onClick={handleClearAll}
                disabled={clearing}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 text-xs font-semibold transition-all disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{clearing ? 'Clearing...' : 'Clear Logs'}</span>
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px] uppercase">
                  <th className="pb-2">Incident #</th>
                  <th className="pb-2">Category</th>
                  <th className="pb-2">Severity</th>
                  <th className="pb-2">Title</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredIncidents.map((inc) => (
                  <tr key={inc.id}>
                    <td className="py-2.5 font-mono font-bold text-blue-400">{inc.incident_number}</td>
                    <td className="py-2.5 text-slate-300">{inc.category}</td>
                    <td className="py-2.5 font-mono text-amber-300">{inc.severity}</td>
                    <td className="py-2.5 text-white">{inc.title}</td>
                    <td className="py-2.5"><StatusBadge status={inc.status} /></td>
                    <td className="py-2.5 font-mono text-[11px] text-slate-400">
                      {inc.created_at ? new Date(inc.created_at).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
