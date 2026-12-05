import React, { useState, useEffect } from 'react';
import {
  FileBarChart,
  Download,
  Printer,
  CheckCircle2,
  Clock,
  RefreshCw,
  AlertTriangle,
  Activity,
  Layers,
  ShieldCheck,
  TrendingUp,
  Search,
  Filter,
  Flame,
  Zap,
  Info,
  Trash2,
  Camera,
} from 'lucide-react';
import { api } from '../../services/api';
import { subscribe as subscribeFirebase } from '../../services/firebase';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Incident, VisionAlertEvent } from '../../types';

export const ReportsPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const [metrics, setMetrics] = useState<any>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [visionEvents, setVisionEvents] = useState<VisionAlertEvent[]>([]);
  const [rtdbEvents, setRtdbEvents] = useState<any[]>([]);
  const [rtdbEvidenceCounts, setRtdbEvidenceCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [clearing, setClearing] = useState(false);

  const handleDeleteIncident = async (id: number, incNumber: string) => {
    if (!window.confirm(`Are you sure you want to permanently delete incident ${incNumber}?`)) return;
    setDeletingId(id);
    try {
      await api.deleteIncident(id);
      await fetchData(true);
    } catch (err: any) {
      alert(err.message || 'Failed to delete incident');
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAll = async () => {
    if (!window.confirm('Are you sure you want to clear all incident records? This will purge historical event logs.')) return;
    setClearing(true);
    try {
      await api.clearAllIncidents(plantId);
      await fetchData(true);
    } catch (err: any) {
      alert(err.message || 'Failed to clear incidents');
    } finally {
      setClearing(false);
    }
  };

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
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
    // Subscribe to public-read Firebase RTDB paths (`events` & `vision_status`)
    const unsubFbEvents = subscribeFirebase('events', (payload: any) => {
      if (payload && typeof payload === 'object') {
        const list = Object.values(payload as Record<string, any>)
          .filter((ev) => !ev?.plant_id || ev.plant_id === plantId)
          .sort((a, b) => (b?.started_at_ms || 0) - (a?.started_at_ms || 0));
        setRtdbEvents(list);
      } else {
        setRtdbEvents([]);
      }
      fetchData(false);
    });
    const unsubFbStatus = subscribeFirebase(`vision_status/plant_${plantId}`, (payload: any) => {
      if (payload && typeof payload === 'object' && payload.evidence_counts) {
        setRtdbEvidenceCounts(payload.evidence_counts);
      }
    });
    return () => {
      unsubFbEvents();
      unsubFbStatus();
    };
  }, [plantId]);

  // Distributions from backend metrics
  const severityCounts = metrics?.incident_distribution?.by_severity || {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
  };
  const categoryCounts = metrics?.incident_distribution?.by_category || {};
  const statusCounts = metrics?.incident_distribution?.by_status || {};
  const totalIncidents = metrics?.total_incidents ?? incidents.length;

  // Filtered incidents for detailed table
  const filteredIncidents = incidents.filter((inc) => {
    const matchesSearch =
      inc.incident_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inc.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inc.category.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesSeverity = severityFilter === 'ALL' || inc.severity === severityFilter;
    return matchesSearch && matchesSeverity;
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* ── Page Header ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
              <FileBarChart className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                Safety Auditing & Compliance Reports
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                Empirical incident response metrics, MTTA/MTTR latency analysis, and certified CSV export.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => fetchData(true)}
            disabled={refreshing}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 text-xs font-semibold transition-all shadow-sm disabled:opacity-50"
            title="Refresh Analytics Metrics"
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

      {/* ── Key Performance Indicators (Latency & SLA Grid) ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* MTTA */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5">
            <span className="uppercase tracking-wider font-mono text-[11px]">Mean Ack Time (MTTA)</span>
            <Clock className={`w-4 h-4 ${metrics?.mtta_seconds != null ? 'text-emerald-400' : 'text-slate-500'}`} />
          </div>
          <div className={`text-3xl font-black font-mono ${metrics?.mtta_seconds != null ? 'text-emerald-400' : 'text-slate-400'}`}>
            {metrics?.mtta_seconds != null ? `${metrics.mtta_seconds}s` : '—'}
          </div>
          {metrics?.mtta_seconds != null ? (
            <div className={`flex items-center gap-1 text-[11px] font-semibold mt-1 ${metrics.mtta_seconds <= 45 ? 'text-emerald-400' : 'text-amber-400'}`}>
              <CheckCircle2 className="w-3 h-3" />
              <span>{metrics.mtta_seconds <= 45 ? 'Target < 45s SLA (Compliant)' : 'Exceeds 45s SLA Target'}</span>
            </div>
          ) : (
            <div className="text-[11px] text-slate-500 mt-1">
              No acknowledged incidents yet
            </div>
          )}
        </div>

        {/* MTTR */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5">
            <span className="uppercase tracking-wider font-mono text-[11px]">Mean Resolve Time (MTTR)</span>
            <Activity className={`w-4 h-4 ${metrics?.mttr_minutes != null ? 'text-blue-400' : 'text-slate-500'}`} />
          </div>
          <div className={`text-3xl font-black font-mono ${metrics?.mttr_minutes != null ? 'text-blue-400' : 'text-slate-400'}`}>
            {metrics?.mttr_minutes != null ? `${metrics.mttr_minutes}m` : '—'}
          </div>
          {metrics?.mttr_minutes != null ? (
            <div className={`flex items-center gap-1 text-[11px] font-semibold mt-1 ${metrics.mttr_minutes <= 30 ? 'text-blue-400' : 'text-amber-400'}`}>
              <CheckCircle2 className="w-3 h-3" />
              <span>{metrics.mttr_minutes <= 30 ? 'Target < 30m SLA (Compliant)' : 'Exceeds 30m SLA Target'}</span>
            </div>
          ) : (
            <div className="text-[11px] text-slate-500 mt-1">
              No resolved incidents yet
            </div>
          )}
        </div>

        {/* Sensor Uptime */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5">
            <span className="uppercase tracking-wider font-mono text-[11px]">Sensor Uptime</span>
            <Layers className={`w-4 h-4 ${metrics?.device_uptime_percent != null ? 'text-purple-400' : 'text-slate-500'}`} />
          </div>
          <div className={`text-3xl font-black font-mono ${metrics?.device_uptime_percent != null ? 'text-purple-400' : 'text-slate-400'}`}>
            {metrics?.device_uptime_percent != null ? `${metrics.device_uptime_percent}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {metrics?.device_uptime_percent != null
              ? 'Continuous telemetry feed'
              : metrics?.vision_metrics?.camera_connected
              ? 'Camera online · 0 IoT sensors registered'
              : 'No IoT sensors registered'}
          </div>
        </div>

        {/* False Alarm Rate */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5">
            <span className="uppercase tracking-wider font-mono text-[11px]">False Alarm Rate</span>
            <AlertTriangle className={`w-4 h-4 ${metrics?.false_alarm_rate_percent != null ? 'text-amber-400' : 'text-slate-500'}`} />
          </div>
          <div className={`text-3xl font-black font-mono ${metrics?.false_alarm_rate_percent != null ? 'text-amber-400' : 'text-slate-400'}`}>
            {metrics?.false_alarm_rate_percent != null ? `${metrics.false_alarm_rate_percent}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {metrics?.false_alarm_rate_percent != null ? 'Target: < 5.0% threshold' : 'No evaluated events yet'}
          </div>
        </div>
      </div>

      {/* ── Analytical Breakdown Section ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Severity Distribution */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
                <Flame className="w-4 h-4 text-rose-400" />
                Incidents by Severity
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">Historical distribution of event urgency levels</p>
            </div>
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
              {totalIncidents} Total
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Critical', count: severityCounts.CRITICAL || 0, color: 'rose', bg: 'bg-rose-500/10', border: 'border-rose-500/30', text: 'text-rose-400' },
              { label: 'High',     count: severityCounts.HIGH || 0,     color: 'amber', bg: 'bg-amber-500/10', border: 'border-amber-500/30', text: 'text-amber-400' },
              { label: 'Medium',   count: severityCounts.MEDIUM || 0,   color: 'blue',  bg: 'bg-blue-500/10',  border: 'border-blue-500/30',  text: 'text-blue-400' },
              { label: 'Low',      count: severityCounts.LOW || 0,      color: 'slate', bg: 'bg-slate-800/40', border: 'border-slate-700/50', text: 'text-slate-300' },
            ].map((item) => {
              const pct = totalIncidents > 0 ? Math.round((item.count / totalIncidents) * 100) : 0;
              return (
                <div key={item.label} className={`p-3.5 rounded-xl border ${item.bg} ${item.border} text-center space-y-1`}>
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider font-mono">
                    {item.label}
                  </div>
                  <div className={`text-2xl font-black font-mono ${item.text}`}>
                    {item.count}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    {pct}% of Total
                  </div>
                </div>
              );
            })}
          </div>

          {/* Progress Bar of Severity */}
          <div className="space-y-1.5 pt-2">
            <div className="w-full h-3 rounded-full bg-slate-950 overflow-hidden flex">
              <div
                style={{ width: `${totalIncidents > 0 ? ((severityCounts.CRITICAL || 0) / totalIncidents) * 100 : 0}%` }}
                className="bg-rose-500 h-full transition-all"
                title={`Critical: ${severityCounts.CRITICAL || 0}`}
              />
              <div
                style={{ width: `${totalIncidents > 0 ? ((severityCounts.HIGH || 0) / totalIncidents) * 100 : 0}%` }}
                className="bg-amber-500 h-full transition-all"
                title={`High: ${severityCounts.HIGH || 0}`}
              />
              <div
                style={{ width: `${totalIncidents > 0 ? ((severityCounts.MEDIUM || 0) / totalIncidents) * 100 : 0}%` }}
                className="bg-blue-500 h-full transition-all"
                title={`Medium: ${severityCounts.MEDIUM || 0}`}
              />
              <div
                style={{ width: `${totalIncidents > 0 ? ((severityCounts.LOW || 0) / totalIncidents) * 100 : 0}%` }}
                className="bg-slate-600 h-full transition-all"
                title={`Low: ${severityCounts.LOW || 0}`}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" /> Critical</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> High</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" /> Medium</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-600" /> Low</span>
            </div>
          </div>
        </div>

        {/* Category & Status Breakdown */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
                <Zap className="w-4 h-4 text-indigo-400" />
                Category & Resolution Health
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">Classification breakdown and workflow lifecycle</p>
            </div>
            <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded border ${
              metrics?.safety_audit_compliance_score != null
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}>
              Audit Score: {metrics?.safety_audit_compliance_score != null ? `${metrics.safety_audit_compliance_score}%` : 'Standby'}
            </span>
          </div>

          {/* Category Bars */}
          <div className="space-y-2.5">
            {Object.keys(categoryCounts).length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center">
                No category data available yet.
              </div>
            ) : (
              Object.entries(categoryCounts).map(([cat, count]: [string, any]) => {
                const pct = totalIncidents > 0 ? Math.round((count / totalIncidents) * 100) : 0;
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-300">{cat}</span>
                      <span className="font-mono text-slate-400">{count} ({pct}%)</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-950 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Lifecycle Status Summary Pills */}
          <div className="pt-3 border-t border-slate-800 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="p-2 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-500 font-mono uppercase">Resolved</div>
              <div className="text-base font-bold text-emerald-400 font-mono mt-0.5">
                {statusCounts.RESOLVED || 0}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-500 font-mono uppercase">In Progress</div>
              <div className="text-base font-bold text-blue-400 font-mono mt-0.5">
                {(statusCounts.ACKNOWLEDGED || 0) + (statusCounts.RESPONDING || 0)}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-[10px] text-slate-500 font-mono uppercase">New / Open</div>
              <div className="text-base font-bold text-amber-400 font-mono mt-0.5">
                {statusCounts.NEW || 0}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Detailed Historical Incidents Log Table ── */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
              Recorded Incident History Logs ({filteredIncidents.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Certified event ledger with timestamps, classifications, and resolution status.
            </p>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex items-center gap-2.5">
            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search incident number, title..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-blue-500"
            >
              <option value="ALL">All Severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>

            {incidents.length > 0 && (
              <button
                onClick={handleClearAll}
                disabled={clearing}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 text-xs font-semibold transition-all disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{clearing ? 'Clearing...' : 'Clear All Logs'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px] uppercase tracking-wider">
                <th className="pb-3 font-semibold">Incident #</th>
                <th className="pb-3 font-semibold">Category</th>
                <th className="pb-3 font-semibold">Severity</th>
                <th className="pb-3 font-semibold">Title</th>
                <th className="pb-3 font-semibold">Zone</th>
                <th className="pb-3 font-semibold">Status</th>
                <th className="pb-3 font-semibold">Created</th>
                <th className="pb-3 font-semibold">Resolved</th>
                <th className="pb-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-sans">
              {filteredIncidents.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center">
                    <ShieldCheck className="w-10 h-10 text-emerald-400/60 mx-auto mb-2" />
                    <div className="text-sm font-bold text-slate-200">
                      {incidents.length === 0 ? 'No Incident Records Found' : 'No matching incidents found'}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {incidents.length === 0
                        ? 'The certified event ledger is completely clear. All plant zones are operating safely without incidents.'
                        : 'Try adjusting your search query or severity filters.'}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredIncidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-slate-850/60 transition-colors">
                    <td className="py-3 font-mono font-bold text-blue-400">
                      {inc.incident_number}
                    </td>
                    <td className="py-3 font-semibold text-slate-300">
                      {inc.category}
                    </td>
                    <td className="py-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          inc.severity === 'CRITICAL'
                            ? 'bg-rose-950 text-rose-300 border border-rose-800'
                            : inc.severity === 'HIGH'
                            ? 'bg-amber-950 text-amber-300 border border-amber-800'
                            : inc.severity === 'MEDIUM'
                            ? 'bg-blue-950 text-blue-300 border border-blue-800'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {inc.severity}
                      </span>
                    </td>
                    <td className="py-3 max-w-xs text-white font-medium truncate">
                      {inc.title}
                    </td>
                    <td className="py-3 text-slate-400 font-mono">
                      Zone {inc.zone_id}
                    </td>
                    <td className="py-3">
                      <StatusBadge status={inc.status} />
                    </td>
                    <td className="py-3 text-slate-400 font-mono text-[11px]">
                      {inc.created_at ? new Date(inc.created_at).toLocaleString() : '—'}
                    </td>
                    <td className="py-3 text-slate-400 font-mono text-[11px]">
                      {inc.resolved_at ? new Date(inc.resolved_at).toLocaleString() : 'In Progress'}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        onClick={() => handleDeleteIncident(inc.id, inc.incident_number)}
                        disabled={deletingId === inc.id}
                        title="Delete incident"
                        className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── YOLO11 Vision Safety Evidence & Alert Summary ── */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-400" />
              YOLO11 Vision Safety Evidence Ledger ({visionEvents.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Recorded camera detections and evidence snapshots across Fire, PPE, Fall, Worker-Forklift Proximity, and Manual captures.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-mono">
            {['FIRE', 'PPE', 'FALL', 'PROXIMITY', 'MANUAL'].map((et) => {
              const cnt = Math.max(
                metrics?.vision_metrics?.by_event_type?.[et] ?? 0,
                rtdbEvidenceCounts?.[et] ?? 0
              );
              return (
                <span key={et} className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
                  {et}: <strong className="text-blue-400">{cnt}</strong>
                </span>
              );
            })}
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
                        <a
                          href={ev.image_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-400 hover:underline"
                        >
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
