import React, { useState, useEffect, useMemo } from 'react';
import {
  FileBarChart,
  Download,
  RefreshCw,
  Camera,
  Printer,
  Volume2,
  VolumeX,
  Activity,
  Gauge,
} from 'lucide-react';
import { api } from '../../services/api';
import { VisionAlertEvent } from '../../types';
import { StatusBadge } from '../../components/common/StatusBadge';
import { subscribe as subscribeFirebase, subscribeRecentEvents } from '../../services/firebase';

export const ReportsPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const [metrics, setMetrics] = useState<any>(null);
  const [visionEvents, setVisionEvents] = useState<VisionAlertEvent[]>([]);
  const [visionStatus, setVisionStatus] = useState<any>(null);
  const [rtdbEvents, setRtdbEvents] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const [m, vis] = await Promise.all([
        api.getReportMetrics(plantId),
        api.getVisionEvents(plantId).catch(() => []),
      ]);
      setMetrics(m);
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

    return () => {
      unsubFbEvents();
      unsubFbStatus();
    };
  }, [plantId]);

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

  const activeEventsCount = rtdbEvents.filter((ev) => ev.status === 'ACTIVE').length;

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
              Safety &amp; Vision Evidence Reports
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Live YOLO11 detection evidence counts, Firebase RTDB camera events, and CSV export.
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

      {/* ── Live Summary KPI Cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="uppercase tracking-wider font-mono text-[11px]">Evidence Captured</span>
            <Camera className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-3xl font-black font-mono text-white">{evidenceCounts.total}</div>
          <div className="text-[11px] text-slate-400 font-mono">
            {visionEvents.length} backend records
          </div>
        </div>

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
            Alarm: {visionStatus?.alarm_active ? 'ON' : 'OFF'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="uppercase tracking-wider font-mono text-[11px]">RTDB Camera Events</span>
            <Activity className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-3xl font-black font-mono text-purple-400">{rtdbEvents.length}</div>
          <div className="text-[11px] text-slate-400 font-mono">
            {activeEventsCount} currently active
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="uppercase tracking-wider font-mono text-[11px]">Live Throughput</span>
            <Gauge className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-3xl font-black font-mono text-cyan-400">
            {(visionStatus?.fps ?? 0).toFixed(1)} <span className="text-sm text-slate-400">FPS</span>
          </div>
          <div className="text-[11px] text-slate-400 font-mono">
            Objects: {visionStatus?.detection_count ?? 0}
          </div>
        </div>
      </div>

      {/* ── YOLO11 Vision Safety Evidence & Alert Summary ── */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-400" />
              YOLO11 Vision Safety Evidence Ledger ({evidenceCounts.total})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Detections captured across Fire, PPE, Fall, Worker-Forklift Proximity, and Manual screenshots.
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
                        {ev.gap_ratio != null ? `Gap ${ev.gap_ratio}` : !ev.confidence ? '—' : ''}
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
    </div>
  );
};
