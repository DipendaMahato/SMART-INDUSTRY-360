import React, { useState, useEffect } from 'react';
import {
  Camera,
  Flame,
  HardHat,
  UserX,
  Truck,
  Volume2,
  VolumeX,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Trash2,
  Eye,
  Clock,
  Layers,
  AlertTriangle,
  X,
  Image as ImageIcon,
  Terminal,
} from 'lucide-react';
import { api } from '../../services/api';
import { useWebSocket } from '../../context/WebSocketContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { VisionStatus, VisionAlertEvent } from '../../types';

export const VisionMonitoringPage: React.FC<{ plantId: number }> = ({ plantId }) => {
  const { subscribe } = useWebSocket();
  const [status, setStatus] = useState<VisionStatus | null>(null);
  const [events, setEvents] = useState<VisionAlertEvent[]>([]);
  const [filterType, setFilterType] = useState<string>('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const [previewEvent, setPreviewEvent] = useState<VisionAlertEvent | null>(null);
  const [clearing, setClearing] = useState(false);

  const loadVisionData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const [st, evs] = await Promise.all([
        api.getVisionStatus(plantId),
        api.getVisionEvents(plantId, filterType),
      ]);
      setStatus(st);
      setEvents(evs || []);
    } catch (err) {
      console.error('Failed to load vision monitoring data:', err);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadVisionData();

    const unsubStatus = subscribe('VISION_STATUS_UPDATED', (payload: VisionStatus) => {
      setStatus(payload);
    });
    const unsubEvent = subscribe('VISION_EVENT_RECORDED', () => {
      loadVisionData(false);
    });
    const unsubVerified = subscribe('VISION_EVENT_VERIFIED', () => {
      loadVisionData(false);
    });

    const interval = setInterval(() => loadVisionData(false), 4000);
    return () => {
      unsubStatus();
      unsubEvent();
      unsubVerified();
      clearInterval(interval);
    };
  }, [plantId, filterType, subscribe]);

  const handleVerify = async (id: number, verificationStatus: 'VERIFIED' | 'FALSE_ALARM') => {
    if (id < 0) return;
    try {
      await api.verifyVisionEvent(id, verificationStatus);
      await loadVisionData(true);
    } catch (err: any) {
      alert(err.message || 'Verification failed');
    }
  };

  const handleDeleteEvent = async (id: number) => {
    if (id < 0) return;
    if (!window.confirm('Delete this vision event record?')) return;
    try {
      await api.deleteVisionEvent(id);
      if (previewEvent?.id === id) setPreviewEvent(null);
      await loadVisionData(true);
    } catch (err: any) {
      alert(err.message || 'Delete failed');
    }
  };

  const handleClearAll = async () => {
    if (!window.confirm('Clear all database-logged vision alert records?')) return;
    setClearing(true);
    try {
      await api.clearAllVisionEvents(plantId);
      await loadVisionData(true);
    } catch (err: any) {
      alert(err.message || 'Failed to clear vision events');
    } finally {
      setClearing(false);
    }
  };

  const counts = status?.evidence_counts || { FIRE: 0, PPE: 0, FALL: 0, PROXIMITY: 0, MANUAL: 0 };
  const getModelConfig = (key: string) => status?.models?.find((m) => m.key === key);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* ── Page Header ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
            <Camera className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white flex flex-wrap items-center gap-2.5">
              <span>Integrated AI Vision Safety (4 YOLO11 Models)</span>
              <span
                className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                  status?.monitor_connected
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    status?.monitor_connected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                  }`}
                />
                {status?.monitor_connected ? 'WEBCAM STREAM ACTIVE' : 'MONITOR STANDBY'}
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Simultaneous Fire, PPE Violation, Fallen-Person, and Worker-Forklift Proximity detection with Windows sound alarm and evidence capture.
            </p>
          </div>
        </div>

        <button
          onClick={() => loadVisionData(true)}
          disabled={refreshing}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 text-xs font-semibold transition-all shadow-sm disabled:opacity-50 self-start lg:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-blue-400' : ''}`} />
          <span>Refresh Vision Stream</span>
        </button>
      </div>

      {/* ── Top HUD Bar (Mirrors OpenCV System Status Panel) ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5">
            <span className="uppercase tracking-wider font-mono text-[11px]">Laptop Webcam</span>
            <Camera className={`w-4 h-4 ${status?.camera_connected ? 'text-emerald-400' : 'text-slate-500'}`} />
          </div>
          <div className={`text-2xl font-black font-mono ${status?.camera_connected ? 'text-emerald-400' : 'text-slate-300'}`}>
            {status?.camera_connected ? 'CONNECTED' : 'OFFLINE'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {status?.last_updated
              ? `Last frame sync: ${new Date(status.last_updated).toLocaleTimeString()}`
              : 'Run vision_safety_monitor.py to stream'}
          </div>
        </div>

        <div
          className={`p-4 rounded-2xl border shadow-lg ${
            status?.alarm_active
              ? 'bg-rose-950/50 border-rose-700/70'
              : 'bg-slate-900/90 border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5">
            <span className="uppercase tracking-wider font-mono text-[11px]">Sound Alarm</span>
            {status?.alarm_active ? (
              <Volume2 className="w-4 h-4 text-rose-400 animate-pulse" />
            ) : (
              <VolumeX className="w-4 h-4 text-emerald-400" />
            )}
          </div>
          <div
            className={`text-2xl font-black font-mono ${
              status?.alarm_active ? 'text-rose-400 animate-pulse' : 'text-emerald-400'
            }`}
          >
            {status?.alarm_active ? 'ALARM: ON' : 'ALARM: OFF'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {status?.alarm_active ? 'Windows audible alarm triggered' : 'All 4 vision channels clear'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5">
            <span className="uppercase tracking-wider font-mono text-[11px]">Inference Speed</span>
            <Layers className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-black font-mono text-white">
            {(status?.fps ?? 0).toFixed(1)} <span className="text-sm text-slate-400">FPS</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            640px · 4 concurrent YOLO11 models
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1.5">
            <span className="uppercase tracking-wider font-mono text-[11px]">Detected Objects</span>
            <Eye className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-black font-mono text-purple-400">
            {status?.detection_count ?? 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {status?.total_evidence_images ?? 0} total evidence images saved
          </div>
        </div>
      </div>

      {/* ── 4 YOLO11 Model Cards ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* MODEL 1: YOLO11 FIRE DETECTION */}
        {(() => {
          const active = status?.fire?.active ?? false;
          const conf = (status?.fire?.confidence ?? 0) * 100;
          const cfg = getModelConfig('FIRE');
          return (
            <div
              className={`p-5 rounded-2xl border shadow-xl space-y-4 transition-all ${
                active
                  ? 'bg-rose-950/35 border-rose-600/80 shadow-rose-950/40'
                  : 'bg-slate-900/90 border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl border ${active ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-slate-800 border-slate-700 text-orange-400'}`}>
                    <Flame className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                      Model 1 · {cfg?.weights_file || 'best.pt'}
                    </div>
                    <h3 className="font-bold text-white text-base">YOLO11 Fire Detection</h3>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border ${
                    active
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                      : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  }`}
                >
                  {status?.fire?.status_text || 'FIRE: NORMAL'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-950/80 border border-slate-800/80 text-xs font-mono">
                <div>
                  <div className="text-[10px] text-slate-500">CONFIDENCE</div>
                  <div className={`text-lg font-bold ${active ? 'text-rose-400' : 'text-slate-200'}`}>
                    {conf.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">THRESHOLD</div>
                  <div className="text-lg font-bold text-slate-200">30%</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">SAVED ALERTS</div>
                  <div className="text-lg font-bold text-amber-400">{counts.FIRE || 0}</div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1">
                <span>Folder: Industrial_Safety_Results/Fire_Alerts</span>
                <span className={cfg?.weights_present ? 'text-emerald-400' : 'text-amber-400'}>
                  {cfg?.weights_present ? '● best.pt Ready' : '○ best.pt Pending'}
                </span>
              </div>
            </div>
          );
        })()}

        {/* MODEL 2: YOLO11 PPE DETECTION */}
        {(() => {
          const active = status?.ppe?.violation_active ?? false;
          const detections = status?.ppe?.detections || [];
          const cfg = getModelConfig('PPE');
          return (
            <div
              className={`p-5 rounded-2xl border shadow-xl space-y-4 transition-all ${
                active
                  ? 'bg-rose-950/35 border-rose-600/80 shadow-rose-950/40'
                  : 'bg-slate-900/90 border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl border ${active ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-slate-800 border-slate-700 text-amber-400'}`}>
                    <HardHat className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                      Model 2 · {cfg?.weights_file || 'SmartIndustry360_PPE_Best.pt'}
                    </div>
                    <h3 className="font-bold text-white text-base">YOLO11 PPE Detection</h3>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border ${
                    active
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                      : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  }`}
                >
                  {status?.ppe?.status_text || 'PPE: NO VIOLATION CLASS DETECTED'}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800/80 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span>ACTIVE PPE CLASSES ({detections.length})</span>
                  <span>SAVED VIOLATIONS: <strong className="text-amber-400">{counts.PPE || 0}</strong></span>
                </div>
                {detections.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {detections.map((d, idx) => (
                      <span
                        key={idx}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                          d.violation
                            ? 'bg-rose-950 text-rose-300 border-rose-700'
                            : 'bg-emerald-950 text-emerald-300 border-emerald-800'
                        }`}
                      >
                        {d.class}: {(d.confidence * 100).toFixed(0)}%
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 font-mono">
                    Waiting for camera PPE detections (NO-Hardhat, NO-Safety Vest, NO-Mask, Hardhat...)
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1">
                <span>Folder: Industrial_Safety_Results/PPE_Violations</span>
                <span className={cfg?.weights_present ? 'text-emerald-400' : 'text-amber-400'}>
                  {cfg?.weights_present ? '● Weights Ready' : '○ Weights Pending'}
                </span>
              </div>
            </div>
          );
        })()}

        {/* MODEL 3: YOLO11 FALLEN-PERSON DETECTION */}
        {(() => {
          const active = status?.fall?.active ?? false;
          const conf = (status?.fall?.confidence ?? 0) * 100;
          const detections = status?.fall?.detections || [];
          const cfg = getModelConfig('FALL');
          return (
            <div
              className={`p-5 rounded-2xl border shadow-xl space-y-4 transition-all ${
                active
                  ? 'bg-rose-950/35 border-rose-600/80 shadow-rose-950/40'
                  : 'bg-slate-900/90 border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl border ${active ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-slate-800 border-slate-700 text-purple-400'}`}>
                    <UserX className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                      Model 3 · {cfg?.weights_file || 'SmartIndustry360_Fall_Best.pt'}
                    </div>
                    <h3 className="font-bold text-white text-base">YOLO11 Fallen-Person Detection</h3>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border ${
                    active
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                      : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  }`}
                >
                  {status?.fall?.status_text || 'FALL: NORMAL'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-950/80 border border-slate-800/80 text-xs font-mono">
                <div>
                  <div className="text-[10px] text-slate-500">FALL CONFIDENCE</div>
                  <div className={`text-lg font-bold ${active ? 'text-rose-400' : 'text-slate-200'}`}>
                    {conf.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">POSTURE DETS</div>
                  <div className="text-lg font-bold text-slate-200">{detections.length}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">SAVED FALLS</div>
                  <div className="text-lg font-bold text-amber-400">{counts.FALL || 0}</div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1">
                <span>Folder: Industrial_Safety_Results/Fall_Alerts</span>
                <span className={cfg?.weights_present ? 'text-emerald-400' : 'text-amber-400'}>
                  {cfg?.weights_present ? '● Weights Ready' : '○ Weights Pending'}
                </span>
              </div>
            </div>
          );
        })()}

        {/* MODEL 4: YOLO11 WORKER-FORKLIFT PROXIMITY DETECTION */}
        {(() => {
          const active = status?.proximity?.active ?? false;
          const gap = status?.proximity?.closest_gap_ratio;
          const detections = status?.proximity?.detections || [];
          const cfg = getModelConfig('PROXIMITY');
          const persons = detections.filter((d) => d.class === 'PERSON').length;
          const forklifts = detections.filter((d) => d.class === 'FORKLIFT').length;
          return (
            <div
              className={`p-5 rounded-2xl border shadow-xl space-y-4 transition-all ${
                active
                  ? 'bg-rose-950/35 border-rose-600/80 shadow-rose-950/40'
                  : 'bg-slate-900/90 border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl border ${active ? 'bg-rose-500/20 border-rose-500/40 text-rose-400' : 'bg-slate-800 border-slate-700 text-cyan-400'}`}>
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                      Model 4 · {cfg?.weights_file || 'SmartIndustry360_Proximity_Best.pt'}
                    </div>
                    <h3 className="font-bold text-white text-base">YOLO11 Worker-Forklift Proximity</h3>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border ${
                    active
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                      : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  }`}
                >
                  {status?.proximity?.status_text || 'PROXIMITY: NO VISUAL RISK'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-950/80 border border-slate-800/80 text-xs font-mono">
                <div>
                  <div className="text-[10px] text-slate-500">GAP RATIO (LIMIT 0.08)</div>
                  <div className={`text-lg font-bold ${active ? 'text-rose-400' : 'text-slate-200'}`}>
                    {gap != null ? gap.toFixed(3) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">WORKERS / FORKLIFTS</div>
                  <div className="text-lg font-bold text-slate-200">{persons} / {forklifts}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">PROXIMITY ALERTS</div>
                  <div className="text-lg font-bold text-amber-400">{counts.PROXIMITY || 0}</div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1">
                <span>Folder: Industrial_Safety_Results/Proximity_Alerts</span>
                <span className={cfg?.weights_present ? 'text-emerald-400' : 'text-amber-400'}>
                  {cfg?.weights_present ? '● Weights Ready' : '○ Weights Pending'}
                </span>
              </div>
            </div>
          );
        })()}
      </div>

      {/* ── Launch Guide Banner when Monitor is Offline ── */}
      {!status?.monitor_connected && (
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Terminal className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <div className="font-bold text-white">Local Webcam Vision Runner Ready</div>
              <p className="text-slate-400">
                Run <code className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-blue-300 font-mono">python vision_safety_monitor.py</code> in the project root with your 4 YOLO11 <code className="font-mono text-slate-300">.pt</code> files. Live detections, FPS, sound alarm status, and captured evidence images will stream here automatically.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ── Evidence Image Gallery & Alert Feed ── */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-blue-400" />
              Captured Safety Evidence & Alerts ({events.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Automatic 5-second interval captures from Fire_Alerts, PPE_Violations, Fall_Alerts, Proximity_Alerts, and Manual_Screenshots.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {['ALL', 'FIRE', 'PPE', 'FALL', 'PROXIMITY', 'MANUAL'].map((tab) => (
              <button
                key={tab}
                onClick={() => setFilterType(tab)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition-all border ${
                  filterType === tab
                    ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {tab}
                {tab !== 'ALL' && ` (${counts[tab] || 0})`}
              </button>
            ))}

            {events.some((e) => e.id > 0) && (
              <button
                onClick={handleClearAll}
                disabled={clearing}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 text-[11px] font-semibold transition-all disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{clearing ? 'Clearing...' : 'Clear Logs'}</span>
              </button>
            )}
          </div>
        </div>

        {events.length === 0 ? (
          <div className="p-12 text-center rounded-2xl bg-slate-950/60 border border-slate-800/80">
            <Camera className="w-10 h-10 text-slate-600 mx-auto mb-3" />
            <h4 className="text-sm font-bold text-slate-200">No Vision Evidence Captured Yet</h4>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              When Fire, PPE violations, Possible Falls, Worker-Forklift Proximity risks, or manual screenshots (`S`) occur in <code className="font-mono text-slate-400">vision_safety_monitor.py</code>, snapshots will appear here immediately.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {events.map((ev) => (
              <div
                key={`${ev.id}-${ev.image_filename}`}
                className="rounded-2xl bg-slate-950/90 border border-slate-800 overflow-hidden flex flex-col justify-between shadow-lg hover:border-slate-700 transition-all"
              >
                <div>
                  <div
                    onClick={() => ev.image_url && setPreviewEvent(ev)}
                    className="h-44 bg-slate-900 relative flex items-center justify-center cursor-pointer overflow-hidden group"
                  >
                    {ev.image_url ? (
                      <img
                        src={ev.image_url}
                        alt={ev.status_label}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="text-center text-slate-600 text-xs font-mono">
                        <Camera className="w-8 h-8 mx-auto mb-1" />
                        No Snapshot File
                      </div>
                    )}
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 backdrop-blur-sm text-[10px] font-mono font-bold text-white border border-white/10">
                      {ev.event_type}
                    </span>
                    {ev.alarm_triggered && (
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-rose-600/90 text-[10px] font-mono font-bold text-white flex items-center gap-1">
                        <Volume2 className="w-3 h-3" /> ALARM
                      </span>
                    )}
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white">{ev.status_label}</div>
                        <div className="text-[11px] text-slate-400">{ev.model_name}</div>
                      </div>
                      <StatusBadge status={ev.verification_status} />
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1">
                      <span>
                        Conf: <strong className="text-slate-200">{(ev.confidence * 100).toFixed(1)}%</strong>
                        {ev.gap_ratio != null && ` · Gap: ${ev.gap_ratio.toFixed(3)}`}
                      </span>
                      <span className="flex items-center gap-1 text-slate-500">
                        <Clock className="w-3 h-3" />
                        {new Date(ev.created_at).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                {ev.id > 0 && (
                  <div className="px-4 py-2.5 bg-slate-900/80 border-t border-slate-800/80 flex items-center justify-between gap-2">
                    {ev.verification_status === 'PENDING' ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleVerify(ev.id, 'VERIFIED')}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold uppercase"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Verify
                        </button>
                        <button
                          onClick={() => handleVerify(ev.id, 'FALSE_ALARM')}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold uppercase"
                        >
                          <XCircle className="w-3 h-3" /> False Alarm
                        </button>
                      </div>
                    ) : (
                      <span className="text-[10px] font-mono text-slate-500">
                        {ev.image_folder || 'Logged'}
                      </span>
                    )}
                    <button
                      onClick={() => handleDeleteEvent(ev.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      title="Delete event"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Fullscreen Evidence Preview Modal ── */}
      {previewEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewEvent(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-bold text-white text-sm">{previewEvent.status_label}</div>
                <div className="text-xs text-slate-400 font-mono">
                  {previewEvent.model_name} · {previewEvent.image_filename}
                </div>
              </div>
              <button
                onClick={() => setPreviewEvent(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {previewEvent.image_url && (
              <img
                src={previewEvent.image_url}
                alt={previewEvent.status_label}
                className="w-full max-h-[75vh] object-contain bg-black"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
