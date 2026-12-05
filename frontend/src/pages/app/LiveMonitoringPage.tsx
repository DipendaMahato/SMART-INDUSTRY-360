import React, { useState, useEffect } from 'react';
import {
  Activity,
  Radio,
  Search,
  Filter,
  RefreshCw,
  Battery,
  Wifi,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Gauge,
  Cpu,
  Layers,
  Sparkles,
  Zap,
  List,
  LayoutGrid,
  X,
  ShieldAlert,
  Camera,
  Flame,
  HardHat,
  UserX,
  Truck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../../services/api';
import { subscribe as subscribeFirebase } from '../../services/firebase';
import { useWebSocket } from '../../context/WebSocketContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Device, Telemetry, VisionStatus, RTDBEvent } from '../../types';

export const LiveMonitoringPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const { subscribe } = useWebSocket();
  const [devices, setDevices] = useState<Device[]>([]);
  const [telemetryMap, setTelemetryMap] = useState<Record<string, Telemetry>>({});
  const [visionStatus, setVisionStatus] = useState<VisionStatus | null>(null);
  const [rtdbEvents, setRtdbEvents] = useState<RTDBEvent[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState<'GRID' | 'TABLE'>('GRID');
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
      if (vis) setVisionStatus(vis);
    } catch (err) {
      console.error('Failed to load telemetry data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchMonitoringData();

    const unsubTel = subscribe('TELEMETRY_INGESTED', (t: Telemetry) => {
      setTelemetryMap((prev) => ({ ...prev, [t.device_id]: t }));
    });
    const unsubVisWs = subscribe('VISION_STATUS_UPDATED', (payload: VisionStatus) => {
      setVisionStatus(payload);
    });
    const unsubVisFb = subscribeFirebase(`vision_status/plant_${plantId}`, (payload: any) => {
      if (payload && typeof payload === 'object') {
        setVisionStatus(payload as VisionStatus);
      }
    });
    const unsubEventsFb = subscribeFirebase('events', (payload: any) => {
      if (payload && typeof payload === 'object') {
        const list = Object.values(payload as Record<string, RTDBEvent>)
          .filter((ev) => !ev?.plant_id || ev.plant_id === plantId)
          .sort((a, b) => (b?.started_at_ms || 0) - (a?.started_at_ms || 0));
        setRtdbEvents(list.slice(0, 10));
      } else {
        setRtdbEvents([]);
      }
    });

    const interval = setInterval(() => fetchMonitoringData(false), 5000);
    return () => {
      unsubTel();
      unsubVisWs();
      unsubVisFb();
      unsubEventsFb();
      clearInterval(interval);
    };
  }, [plantId, subscribe]);

  // Dynamically extract active device types present in the system
  const availableTypes = Array.from(new Set(devices.map((d) => d.device_type))).filter(Boolean);

  const formatTypeName = (type: string) => {
    return type
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const formatMetricName = (name: string) => {
    return name
      .replace(/_/g, ' ')
      .toUpperCase();
  };

  // KPI Calculations
  const totalNodes = devices.length;
  let nominalCount = 0;
  let warningCount = 0;
  let criticalCount = 0;

  devices.forEach((dev) => {
    const telem = telemetryMap[dev.device_id];
    const status = telem ? telem.status : dev.connection_status;
    if (status === 'CRITICAL') criticalCount++;
    else if (status === 'WARNING') warningCount++;
    else nominalCount++;
  });

  const filteredDevices = devices.filter((d) => {
    const matchesSearch =
      d.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      d.device_id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      `zone ${d.zone_id}`.toLowerCase().includes(searchTerm.toLowerCase());

    const telem = telemetryMap[d.device_id];
    const status = telem ? telem.status : d.connection_status;
    const matchesStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'NORMAL' && (status === 'NORMAL' || status === 'ONLINE')) ||
      status === statusFilter;

    const matchesType = typeFilter === 'ALL' || d.device_type === typeFilter;
    return matchesSearch && matchesStatus && matchesType;
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* ── Page Header ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <Activity className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white flex items-center gap-2">
                Live Industrial Telemetry & Sensor Nodes
                <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  LIVE STREAM
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                Real-time multi-sensor telemetry, threshold compliance monitoring, and hardware signal fidelity.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => fetchMonitoringData(true)}
            disabled={refreshing}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 text-xs font-semibold transition-all shadow-sm disabled:opacity-50"
            title="Refresh Telemetry Stream"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-emerald-400' : ''}`} />
            <span className="hidden sm:inline">Refresh Feeds</span>
          </button>

          {/* View Toggle */}
          <div className="flex p-1 bg-slate-900 border border-slate-800 rounded-xl">
            <button
              onClick={() => setViewMode('GRID')}
              className={`p-1.5 rounded-lg text-xs font-semibold transition-all ${
                viewMode === 'GRID'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Grid View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('TABLE')}
              className={`p-1.5 rounded-lg text-xs font-semibold transition-all ${
                viewMode === 'TABLE'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Dense Table View"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ── Operational Telemetry KPI Overview ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total Nodes */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5">
            <span className="uppercase tracking-wider font-mono text-[11px]">Active Nodes</span>
            <Radio className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-3xl font-black font-mono text-white">
            {totalNodes}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${totalNodes > 0 ? 'bg-blue-400' : 'bg-slate-600'}`} />
            <span>{totalNodes > 0 ? 'Telemetry polling active' : 'No IoT sensors registered'}</span>
          </div>
        </div>

        {/* Nominal Nodes */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5">
            <span className="uppercase tracking-wider font-mono text-[11px]">Normal Baseline</span>
            <CheckCircle2 className={`w-4 h-4 ${nominalCount > 0 ? 'text-emerald-400' : 'text-slate-500'}`} />
          </div>
          <div className={`text-3xl font-black font-mono ${nominalCount > 0 ? 'text-emerald-400' : 'text-slate-400'}`}>
            {nominalCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {totalNodes > 0 ? 'Safe operating parameters' : 'Awaiting physical sensors'}
          </div>
        </div>

        {/* Warnings */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5">
            <span className="uppercase tracking-wider font-mono text-[11px]">Threshold Alerts</span>
            <AlertTriangle className={`w-4 h-4 ${warningCount > 0 ? 'text-amber-400' : 'text-slate-500'}`} />
          </div>
          <div className={`text-3xl font-black font-mono ${warningCount > 0 ? 'text-amber-400' : 'text-slate-300'}`}>
            {warningCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {warningCount > 0 ? 'Approaching max limit' : totalNodes > 0 ? 'Zero active warnings' : 'No active sensor alerts'}
          </div>
        </div>

        {/* Critical Breaches */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5">
            <span className="uppercase tracking-wider font-mono text-[11px]">Critical Breaches</span>
            <ShieldAlert className={`w-4 h-4 ${criticalCount > 0 ? 'text-rose-400' : 'text-slate-500'}`} />
          </div>
          <div className={`text-3xl font-black font-mono ${criticalCount > 0 ? 'text-rose-400' : 'text-slate-300'}`}>
            {criticalCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {criticalCount > 0 ? 'Hazard safety threshold triggered' : totalNodes > 0 ? 'All channels within limit' : 'No active sensor breaches'}
          </div>
        </div>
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
                Firebase RTDB (vision_status/plant_{plantId}) · Fire, PPE Violations, Fallen-Person &amp; Worker-Forklift Proximity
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
          {visionStatus?.last_updated && (
            <span className="text-slate-500 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Last Vision Sync: {new Date(visionStatus.last_updated).toLocaleTimeString()}
            </span>
          )}
        </div>

        {rtdbEvents.length > 0 && (
          <div className="pt-2 space-y-2">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
              Recent RTDB Camera Events ({rtdbEvents.length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {rtdbEvents.slice(0, 6).map((ev) => (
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

      {/* ── Search & Filter Controls ── */}
      <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search sensor name, ID, or zone..."
            className="w-full pl-9 pr-8 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 text-xs">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 focus:outline-none focus:border-blue-500"
            >
              <option value="ALL">All Statuses</option>
              <option value="NORMAL">Normal / Online</option>
              <option value="WARNING">Warning</option>
              <option value="CRITICAL">Critical</option>
              <option value="OFFLINE">Offline</option>
            </select>
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 focus:outline-none focus:border-blue-500"
          >
            <option value="ALL">All Sensor Types</option>
            {availableTypes.map((t) => (
              <option key={t} value={t}>
                {formatTypeName(t)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Content: Grid View ── */}
      {viewMode === 'GRID' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {devices.length === 0 ? (
            <div className="col-span-full p-14 text-center rounded-2xl bg-slate-900/90 border border-slate-800 shadow-xl max-w-xl mx-auto">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-4">
                <Radio className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-white">No Sensor Nodes Registered</h3>
              <p className="text-xs text-slate-400 mt-1.5 max-w-sm mx-auto leading-relaxed">
                All placeholder devices have been removed. Register physical industrial IoT sensors (ESP32 / MQTT) via the <code className="font-mono text-slate-300">/api/v1/devices</code> API to monitor hardware telemetry alongside the live camera stream above.
              </p>
            </div>
          ) : filteredDevices.length === 0 ? (
            <div className="col-span-full p-12 text-center rounded-2xl bg-slate-900 border border-slate-800">
              <Radio className="w-10 h-10 text-slate-600 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-300">No telemetry nodes match your filter</h3>
              <p className="text-xs text-slate-500 mt-1">Try broadening your search query or status filter.</p>
            </div>
          ) : (
            filteredDevices.map((dev) => {
              const telem = telemetryMap[dev.device_id];
              const status = telem ? telem.status : dev.connection_status;

              // Calculate threshold percentage
              let thresholdPct = 0;
              if (telem && telem.max_threshold) {
                thresholdPct = Math.min(Math.round((telem.metric_value / telem.max_threshold) * 100), 100);
              }

              const isCritical = status === 'CRITICAL';
              const isWarning = status === 'WARNING';

              const valueColor = isCritical
                ? 'text-rose-400'
                : isWarning
                ? 'text-amber-400'
                : 'text-white';

              const cardBorder = isCritical
                ? 'border-rose-600/80 shadow-rose-950/40 bg-rose-950/20'
                : isWarning
                ? 'border-amber-600/70 shadow-amber-950/20 bg-amber-950/15'
                : 'border-slate-800 hover:border-slate-700 bg-slate-900/90';

              const progressColor = isCritical
                ? 'bg-rose-500'
                : isWarning
                ? 'bg-amber-500'
                : 'bg-emerald-500';

              // WiFi signal evaluation
              const wifiStrength =
                dev.signal_strength_dbm > -65
                  ? 'text-emerald-400'
                  : dev.signal_strength_dbm > -75
                  ? 'text-blue-400'
                  : 'text-amber-400';

              // Battery evaluation
              const batteryColor =
                dev.battery_percentage > 70
                  ? 'text-emerald-400'
                  : dev.battery_percentage > 30
                  ? 'text-blue-400'
                  : 'text-rose-400';

              return (
                <div
                  key={dev.id}
                  className={`p-5 rounded-2xl border transition-all duration-300 shadow-xl space-y-4 flex flex-col justify-between ${cardBorder}`}
                >
                  <div className="space-y-3.5">
                    {/* Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                            {dev.device_id}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-400">
                            Zone {dev.zone_id}
                          </span>
                        </div>
                        <h3 className="font-bold text-white text-sm mt-1.5 leading-snug">
                          {dev.name}
                        </h3>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {formatTypeName(dev.device_type)}
                        </div>
                      </div>
                      <StatusBadge status={status} pulse={isCritical} />
                    </div>

                    {/* Primary Measurement Card */}
                    <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800/80 space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 uppercase tracking-wider">
                        <span>{telem ? formatMetricName(telem.metric_name) : 'SENSOR READING'}</span>
                        {telem && telem.quality_score != null && (
                          <span className="text-emerald-400 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            Fidelity: {(telem.quality_score * 100).toFixed(0)}%
                          </span>
                        )}
                      </div>

                      <div className="flex items-baseline justify-between">
                        <div className={`text-3xl font-black font-mono tracking-tight ${valueColor}`}>
                          {telem ? (
                            <>
                              <span>{telem.metric_value}</span>
                              <span className="text-xs font-normal text-slate-400 ml-1.5 font-sans">
                                {telem.unit}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs text-slate-500 font-sans font-normal">
                              Listening on MQTT stream...
                            </span>
                          )}
                        </div>

                        {telem && telem.max_threshold && (
                          <div className="text-right text-[11px] font-mono text-slate-400">
                            <div className="text-slate-500 text-[10px] uppercase">Threshold Limit</div>
                            <div className="font-bold text-slate-200">
                              &lt; {telem.max_threshold} {telem.unit}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Threshold Progress Gauge */}
                      {telem && telem.max_threshold && (
                        <div className="space-y-1 pt-1">
                          <div className="w-full h-1.5 rounded-full bg-slate-850 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${progressColor}`}
                              style={{ width: `${thresholdPct}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-[10px] font-mono text-slate-500">
                            <span>0 {telem.unit}</span>
                            <span className={isCritical ? 'text-rose-400 font-bold' : isWarning ? 'text-amber-400' : 'text-slate-400'}>
                              {thresholdPct}% of Safe Operating Limit
                            </span>
                            <span>{telem.max_threshold} {telem.unit}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Footer Hardware & Wireless Health */}
                  <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono text-slate-400">
                    <div className="flex items-center gap-3">
                      <div className={`flex items-center gap-1 ${wifiStrength}`} title="Signal RSSI">
                        <Wifi className="w-3.5 h-3.5" />
                        <span>{dev.signal_strength_dbm} dBm</span>
                      </div>
                      <div className={`flex items-center gap-1 ${batteryColor}`} title="Battery Reserve">
                        <Battery className="w-3.5 h-3.5" />
                        <span>{dev.battery_percentage}%</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 text-slate-500 text-[10px]" title="Last Transmission">
                      <Clock className="w-3 h-3 text-slate-500" />
                      <span>{new Date(dev.last_seen_at).toLocaleTimeString()}</span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ── Content: Table View ── */}
      {viewMode === 'TABLE' && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px] uppercase tracking-wider">
                <th className="pb-3 font-semibold">Sensor ID</th>
                <th className="pb-3 font-semibold">Device Name</th>
                <th className="pb-3 font-semibold">Zone</th>
                <th className="pb-3 font-semibold">Sensor Type</th>
                <th className="pb-3 font-semibold">Current Value</th>
                <th className="pb-3 font-semibold">Threshold Limit</th>
                <th className="pb-3 font-semibold">Health Status</th>
                <th className="pb-3 font-semibold">Signal</th>
                <th className="pb-3 font-semibold">Battery</th>
                <th className="pb-3 font-semibold">Last Seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-sans">
              {filteredDevices.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center">
                    <Radio className="w-10 h-10 text-slate-600 mx-auto mb-3" />
                    <div className="text-sm font-bold text-slate-200">
                      {devices.length === 0 ? 'No Sensor Nodes Registered' : 'No matching sensor nodes found'}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {devices.length === 0
                        ? 'Register your real plant sensors on the Devices page to start live monitoring.'
                        : 'Try adjusting your search or filter criteria.'}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredDevices.map((dev) => {
                  const telem = telemetryMap[dev.device_id];
                  const status = telem ? telem.status : dev.connection_status;

                  return (
                    <tr key={dev.id} className="hover:bg-slate-850/60 transition-colors">
                      <td className="py-3 font-mono font-bold text-blue-400">
                        {dev.device_id}
                      </td>
                      <td className="py-3 font-semibold text-white">
                        {dev.name}
                      </td>
                      <td className="py-3 font-mono text-slate-400">
                        Zone {dev.zone_id}
                      </td>
                      <td className="py-3 text-slate-300">
                        {formatTypeName(dev.device_type)}
                      </td>
                      <td className="py-3 font-mono font-bold">
                        {telem ? (
                          <span className={status === 'CRITICAL' ? 'text-rose-400' : status === 'WARNING' ? 'text-amber-400' : 'text-white'}>
                            {telem.metric_value} {telem.unit}
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-3 font-mono text-slate-400">
                        {telem && telem.max_threshold ? `< ${telem.max_threshold} ${telem.unit}` : 'N/A'}
                      </td>
                      <td className="py-3">
                        <StatusBadge status={status} />
                      </td>
                      <td className="py-3 font-mono text-slate-300">
                        {dev.signal_strength_dbm} dBm
                      </td>
                      <td className="py-3 font-mono text-slate-300">
                        {dev.battery_percentage}%
                      </td>
                      <td className="py-3 font-mono text-slate-400 text-[11px]">
                        {new Date(dev.last_seen_at).toLocaleTimeString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
