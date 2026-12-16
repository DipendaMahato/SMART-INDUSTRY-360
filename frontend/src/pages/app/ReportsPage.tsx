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
  Image as ImageIcon,
  X,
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
  const [snapshotPreview, setSnapshotPreview] = useState<{ title: string; imageUrl: string; capturedAt?: string } | null>(null);
  const [loadingSnapshotId, setLoadingSnapshotId] = useState<string | null>(null);

  const openRtdbSnapshot = async (ev: any) => {
    try {
      setLoadingSnapshotId(ev.id);
      const res = await api.getRtdbEventImage(ev.id);
      const imageUrl = res?.image_data_url || res?.image_url;
      if (imageUrl) {
        setSnapshotPreview({
          title: `[${ev.type}] ${ev.title || ev.type}`,
          imageUrl,
          capturedAt: res?.captured_at || ev.started_at,
        });
      }
    } catch {
      // No snapshot stored for this event
    } finally {
      setLoadingSnapshotId(null);
    }
  };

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
    const hasRtdbCounts = Boolean(visionStatus?.evidence_counts);
    types.forEach((t) => {
      const cnt = hasRtdbCounts
        ? Number(visionStatus.evidence_counts[t] ?? 0)
        : Number(metrics?.vision_metrics?.by_event_type?.[t] ?? 0);
      out[t] = cnt;
      total += cnt;
    });
    return {
      byType: out,
      total: hasRtdbCounts ? Math.max(total, Number(visionStatus?.total_evidence_images ?? 0)) : total,
    };
  }, [metrics, visionStatus]);

  const activeEventsCount = rtdbEvents.filter((ev) => ev.status === 'ACTIVE').length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* ── Page Header Banner ── */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900/95 to-indigo-950/40 border border-slate-800/80 p-5 sm:p-6 shadow-xl animate-fade-up">
        <div className="absolute -right-16 -top-16 w-52 h-52 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none animate-float-slow" />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-2.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400 shadow-lg">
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
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-700 text-slate-300 hover:text-white hover:border-blue-500/40 text-xs font-semibold transition-all shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-blue-400' : ''}`} />
              <span className="hidden sm:inline">Refresh Data</span>
            </button>

            <a
              href={api.getExportUrl(plantId)}
              download
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold transition-all shadow-lg shadow-blue-900/35 hover:scale-[1.02]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </a>

            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-all border border-slate-700"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Report</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Live Summary KPI Cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <div className="dashboard-card animate-fade-up p-5 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950/90 border border-slate-800 shadow-lg space-y-2.5">
          <div className="absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-blue-400 via-indigo-500 to-transparent" />
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="uppercase tracking-wider font-mono text-[11px]">Evidence Captured</span>
            <div className="p-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400">
              <Camera className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black font-mono text-white tabular-nums">{evidenceCounts.total}</div>
          <div className="text-[11px] text-slate-400 font-mono pt-1 border-t border-slate-800/70">
            {visionEvents.length} verified records
          </div>
        </div>

        <div
          className={`dashboard-card animate-fade-up-1 p-5 rounded-2xl border shadow-lg space-y-2.5 ${
            visionStatus?.alarm_active
              ? 'bg-gradient-to-br from-rose-950/70 to-slate-900 border-rose-600/70 hazard-glow-red'
              : 'bg-gradient-to-br from-slate-900 to-slate-950/90 border-slate-800'
          }`}
        >
          <div className={`absolute top-0 inset-x-0 h-0.5 ${visionStatus?.camera_connected ? 'bg-gradient-to-r from-emerald-400 to-transparent' : 'bg-gradient-to-r from-slate-600 to-transparent'}`} />
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="uppercase tracking-wider font-mono text-[11px]">Camera Stream</span>
            <div className={`p-1.5 rounded-lg border ${visionStatus?.alarm_active ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'}`}>
              {visionStatus?.alarm_active ? <Volume2 className="w-4 h-4 animate-pulse" /> : <VolumeX className="w-4 h-4" />}
            </div>
          </div>
          <div className={`text-2xl font-black font-mono ${visionStatus?.camera_connected ? 'text-emerald-400' : 'text-white'}`}>
            {visionStatus?.camera_connected ? 'ONLINE' : 'STANDBY'}
          </div>
          <div className="text-[11px] text-slate-400 font-mono pt-1 border-t border-slate-800/70">
            Alarm: <span className={visionStatus?.alarm_active ? 'text-rose-400 font-bold' : 'text-emerald-400'}>{visionStatus?.alarm_active ? 'ON' : 'OFF'}</span>
          </div>
        </div>

        <div className="dashboard-card animate-fade-up-2 p-5 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950/90 border border-slate-800 shadow-lg space-y-2.5">
          <div className="absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-purple-400 via-fuchsia-500 to-transparent" />
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="uppercase tracking-wider font-mono text-[11px]">RTDB Camera Events</span>
            <div className="p-1.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-400">
              <Activity className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black font-mono text-purple-400 tabular-nums">{rtdbEvents.length}</div>
          <div className="text-[11px] text-slate-400 font-mono pt-1 border-t border-slate-800/70">
            {activeEventsCount} currently active
          </div>
        </div>

        <div className="dashboard-card animate-fade-up-3 p-5 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950/90 border border-slate-800 shadow-lg space-y-2.5">
          <div className="absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-cyan-400 via-sky-500 to-transparent" />
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span className="uppercase tracking-wider font-mono text-[11px]">Live Throughput</span>
            <div className="p-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
              <Gauge className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black font-mono text-cyan-400 tabular-nums">
            {(visionStatus?.fps ?? 0).toFixed(1)} <span className="text-sm text-slate-400">FPS</span>
          </div>
          <div className="text-[11px] text-slate-400 font-mono pt-1 border-t border-slate-800/70">
            Objects in Frame: {visionStatus?.detection_count ?? 0}
          </div>
        </div>
      </div>

      {/* ── YOLO11 Vision Safety Evidence & Alert Summary ── */}
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/95 border border-slate-800 shadow-2xl animate-fade-up-4 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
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
              <span
                key={et}
                className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-blue-500/40 text-slate-300 transition-colors"
              >
                {et}: <strong className="text-blue-400">{evidenceCounts.byType[et] ?? 0}</strong>
              </span>
            ))}
          </div>
        </div>

        {/* Live Firebase RTDB Events Ledger */}
        {rtdbEvents.length > 0 && (
          <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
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
                    <th className="pb-2 text-right">Snapshot</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {rtdbEvents.slice(0, 20).map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-2.5 font-mono font-bold text-blue-400">{ev.type}</td>
                      <td className="py-2.5 text-white font-medium">
                        {ev.title || ev.type}
                        {ev.violations?.length ? ` (${ev.violations.join(', ')})` : ''}
                      </td>
                      <td className="py-2.5 font-mono text-amber-300">{ev.severity || 'HIGH'}</td>
                      <td className="py-2.5">
                        <StatusBadge status={ev.status || 'ACTIVE'} />
                      </td>
                      <td className="py-2.5 font-mono text-slate-300">
                        {ev.confidence ? `${(ev.confidence * 100).toFixed(1)}%` : ''}
                        {ev.gap_ratio != null ? `Gap ${ev.gap_ratio}` : !ev.confidence ? '—' : ''}
                      </td>
                      <td className="py-2.5 font-mono text-[11px] text-slate-400">
                        {ev.started_at ? new Date(ev.started_at).toLocaleString() : '—'}
                      </td>
                      <td className="py-2.5 font-mono text-[11px] text-slate-400">
                        {ev.ended_at ? new Date(ev.ended_at).toLocaleString() : 'Ongoing'}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openRtdbSnapshot(ev)}
                          disabled={loadingSnapshotId === ev.id}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-blue-600/20 border border-slate-700 hover:border-blue-500/40 text-blue-300 text-[11px] font-mono transition-colors disabled:opacity-50"
                        >
                          <ImageIcon className="w-3 h-3" />
                          <span>{loadingSnapshotId === ev.id ? '...' : 'View'}</span>
                        </button>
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
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    No YOLO11 vision alert evidence captured yet.
                  </td>
                </tr>
              ) : (
                visionEvents.slice(0, 25).map((ev) => (
                  <tr key={`${ev.id}-${ev.image_filename}`} className="hover:bg-slate-800/35 transition-colors">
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
