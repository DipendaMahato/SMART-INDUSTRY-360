import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Cpu,
  Flame,
  RefreshCw,
  Ruler,
  Thermometer,
  Trash2,
  Wifi,
  WifiOff,
  Wind,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../services/api';
import {
  subscribeFirebaseConnection,
  subscribeSensorHistory,
  subscribeSensorLive,
} from '../../services/firebase';

export interface SensorSnapshot {
  id?: string;
  timestamp?: number;
  is_simulated?: boolean;
  system_status?: string;
  system_alert?: boolean;
  device?: {
    online?: boolean;
    last_seen?: number;
  };
  smoke?: {
    value?: number;
    detected?: boolean;
  };
  dht?: {
    temperature_c?: number;
    humidity_percent?: number;
    high_temperature?: boolean;
    valid?: boolean;
  };
  ultrasonic?: {
    distance_cm?: number;
    obstacle_detected?: boolean;
  };
  pir?: {
    zone1?: boolean;
    zone2?: boolean;
  };
  buzzers?: {
    buzzer1?: boolean;
    buzzer2?: boolean;
  };
}

function formatEpochTime(ms?: number | null): string {
  if (!ms || typeof ms !== 'number') return '—';
  try {
    return new Date(ms).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatEpochDateTime(ms?: number | null): string {
  if (!ms || typeof ms !== 'number') return '—';
  try {
    return new Date(ms).toLocaleString([], {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatDistance(cm?: number): string {
  if (typeof cm !== 'number' || Number.isNaN(cm)) return '—';
  if (cm < 0) return 'Out of Range';
  return `${cm.toFixed(1)} cm`;
}

const tooltipStyle = {
  backgroundColor: '#0f172a',
  borderColor: '#334155',
  borderRadius: '0.75rem',
  fontSize: '12px',
  color: '#e2e8f0',
};

export const SensorsDashboardPage: React.FC = () => {
  const [live, setLive] = useState<SensorSnapshot | null>(null);
  const [history, setHistory] = useState<SensorSnapshot[]>([]);
  const [rtdbConnected, setRtdbConnected] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);

  const fetchFallback = async (force = false) => {
    setRefreshing(true);
    try {
      const res = await api.getFirebaseSensors(30);
      if (res?.live) {
        setLive((prev) => (force ? res.live : prev ?? res.live));
      }
      if (Array.isArray(res?.history)) {
        setHistory((prev) => (force || prev.length === 0 ? res.history : prev));
      }
      setLastSyncAt(Date.now());
    } catch {
      // Realtime Firebase subscription remains primary source.
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchFallback();

    const unsubConn = subscribeFirebaseConnection((connected) => {
      setRtdbConnected(connected);
    });

    const unsubLive = subscribeSensorLive((data) => {
      if (data) {
        setLive(data as SensorSnapshot);
        setLastSyncAt(Date.now());
      }
      setLoading(false);
    });

    const unsubHistory = subscribeSensorHistory((rows) => {
      if (Array.isArray(rows)) {
        setHistory(rows as SensorSnapshot[]);
        setLastSyncAt(Date.now());
      }
      setLoading(false);
    }, 30);

    return () => {
      unsubConn();
      unsubLive();
      unsubHistory();
    };
  }, []);

  const handleDeleteEntry = async (id?: string) => {
    if (!id || deleting) return;
    setDeleting(true);
    try {
      await api.deleteSensorHistoryEntry(id);
      setHistory((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      console.error('Failed to delete sensor history entry:', err);
    } finally {
      setDeleting(false);
    }
  };

  const handleClearHistory = async () => {
    if (deleting) return;
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setDeleting(true);
    try {
      await api.clearSensorHistory();
      setHistory([]);
      setConfirmClear(false);
    } catch (err) {
      console.error('Failed to clear sensor history:', err);
    } finally {
      setDeleting(false);
    }
  };

  const chartData = useMemo(() => {
    return history.map((entry, idx) => {
      const ts = entry.timestamp ?? entry.device?.last_seen;
      const dist = entry.ultrasonic?.distance_cm;
      const dhtValid = entry.dht?.valid !== false;
      return {
        label: ts ? formatEpochTime(ts) : `#${idx + 1}`,
        smoke: typeof entry.smoke?.value === 'number' ? entry.smoke.value : null,
        distance: typeof dist === 'number' && dist >= 0 ? Number(dist.toFixed(1)) : null,
        temp:
          dhtValid && typeof entry.dht?.temperature_c === 'number'
            ? Number(entry.dht.temperature_c.toFixed(1))
            : null,
        humidity:
          dhtValid && typeof entry.dht?.humidity_percent === 'number'
            ? Number(entry.dht.humidity_percent.toFixed(1))
            : null,
      };
    });
  }, [history]);

  const hasValidSmoke = useMemo(() => chartData.some((d) => d.smoke !== null), [chartData]);
  const hasValidDht = useMemo(
    () => chartData.some((d) => d.temp !== null || d.humidity !== null),
    [chartData]
  );
  const hasValidDistance = useMemo(() => chartData.some((d) => d.distance !== null), [chartData]);

  // Show the latest 5 history entries sorted newest-first
  const latestHistoryRows = useMemo(() => {
    return [...history]
      .sort(
        (a, b) =>
          (b.timestamp ?? b.device?.last_seen ?? 0) -
          (a.timestamp ?? a.device?.last_seen ?? 0)
      )
      .slice(0, 5);
  }, [history]);

  const deviceOnline = live?.device?.online ?? false;
  const systemAlert = live?.system_alert ?? false;
  const systemStatus = live?.system_status || (deviceOnline ? 'NORMAL' : 'OFFLINE');
  const isSimulated = live?.is_simulated ?? false;
  const smokeValue = live?.smoke?.value ?? 0;
  const smokeDetected = live?.smoke?.detected ?? false;
  const dhtValid = live?.dht?.valid !== false;
  const tempC = live?.dht?.temperature_c;
  const humidityPct = live?.dht?.humidity_percent;
  const highTemp = live?.dht?.high_temperature ?? false;
  const distanceCm = live?.ultrasonic?.distance_cm;
  const obstacleDetected = live?.ultrasonic?.obstacle_detected ?? false;
  const pirZone1 = live?.pir?.zone1 ?? false;
  const pirZone2 = live?.pir?.zone2;
  const buzzer1 = live?.buzzers?.buzzer1 ?? false;
  const buzzer2 = live?.buzzers?.buzzer2 ?? false;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900/95 to-cyan-950/35 border border-slate-800/80 p-5 sm:p-6 shadow-xl animate-fade-up">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-400/70 to-transparent animate-sweep-x" />
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3.5">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 shadow-lg">
              <Cpu className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                  Sensor Dashboard
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase border ${
                    rtdbConnected
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      rtdbConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                    }`}
                  />
                  {rtdbConnected ? 'LIVE' : 'SYNCING'}
                </span>
                {live && (
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase border ${
                      isSimulated
                        ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                        : 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                    }`}
                  >
                    {isSimulated ? 'Simulated' : 'Hardware'}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                Real-time industrial IoT sensor telemetry synchronized from Firebase RTDB.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2 text-xs">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Last Seen</div>
              <div className="font-mono font-semibold text-slate-200 tabular-nums">
                {formatEpochDateTime(live?.device?.last_seen ?? lastSyncAt)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => fetchFallback(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/40 px-3.5 py-2.5 text-xs font-semibold text-slate-100 transition disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-cyan-400' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* 4 KPI Sensor Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: System Controller */}
        <div
          className={`dashboard-card flex flex-col justify-between p-5 rounded-2xl border shadow-lg animate-fade-up ${
            systemAlert
              ? 'bg-gradient-to-br from-rose-950/60 via-slate-900 to-slate-900 border-rose-500/50 hazard-glow-red'
              : 'bg-gradient-to-br from-slate-900 to-slate-950/90 border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              System Controller
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                deviceOnline
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
            >
              {deviceOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {deviceOnline ? 'Online' : 'Offline'}
            </span>
          </div>

          <div className="mt-3 flex items-center justify-between">
            <div className="text-2xl font-black font-mono text-white tracking-tight">
              {loading && !live ? 'Loading...' : systemStatus}
            </div>
            {systemAlert ? (
              <AlertTriangle className="h-6 w-6 text-rose-400 animate-pulse" />
            ) : (
              <CheckCircle2 className="h-6 w-6 text-emerald-400" />
            )}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
            <span className="text-slate-400">System Alert</span>
            <span className={`font-semibold ${systemAlert ? 'text-rose-400' : 'text-emerald-400'}`}>
              {systemAlert ? 'ACTIVE ALERT' : 'CLEAR'}
            </span>
          </div>
        </div>

        {/* Card 2: Smoke & Gas */}
        <div
          className={`dashboard-card flex flex-col justify-between p-5 rounded-2xl border shadow-lg animate-fade-up-1 ${
            smokeDetected
              ? 'bg-gradient-to-br from-rose-950/60 via-slate-900 to-slate-900 border-rose-500/50 hazard-glow-red'
              : 'bg-gradient-to-br from-slate-900 to-slate-950/90 border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Smoke &amp; Gas
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                smokeDetected
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              }`}
            >
              <Flame className="h-3 w-3" />
              {smokeDetected ? 'Detected' : 'Normal'}
            </span>
          </div>

          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black font-mono text-white tabular-nums">
              {live ? smokeValue : '—'}
            </span>
            <span className="text-xs font-mono font-semibold text-amber-400">ADC</span>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
            <span className="text-slate-400">Air Quality</span>
            <span className={smokeDetected ? 'font-semibold text-rose-400' : 'text-slate-300'}>
              {smokeDetected ? 'Threshold Exceeded' : 'Clean Air'}
            </span>
          </div>
        </div>

        {/* Card 3: DHT Temp & Humidity */}
        <div
          className={`dashboard-card flex flex-col justify-between p-5 rounded-2xl border shadow-lg animate-fade-up-2 ${
            highTemp
              ? 'bg-gradient-to-br from-rose-950/60 via-slate-900 to-slate-900 border-rose-500/50 hazard-glow-red'
              : 'bg-gradient-to-br from-slate-900 to-slate-950/90 border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              DHT Temp &amp; Humidity
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                !dhtValid
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : highTemp
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                  : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
              }`}
            >
              <Thermometer className="h-3 w-3" />
              {!dhtValid ? 'Signal Invalid' : highTemp ? 'High Temp' : 'Valid'}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <div className="text-[11px] text-slate-400">Temperature</div>
              <div className="text-2xl font-black font-mono text-white tabular-nums">
                {dhtValid && typeof tempC === 'number' ? `${tempC.toFixed(1)}°C` : '-- °C'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Humidity</div>
              <div className="text-2xl font-black font-mono text-cyan-300 tabular-nums">
                {dhtValid && typeof humidityPct === 'number'
                  ? `${humidityPct.toFixed(1)}%`
                  : '-- %'}
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
            <span className="text-slate-400">Thermal Status</span>
            <span className={highTemp ? 'font-semibold text-rose-400' : 'text-slate-300'}>
              {highTemp ? 'High Temperature' : 'Within Limits'}
            </span>
          </div>
        </div>

        {/* Card 4: Proximity, Motion & Buzzers */}
        <div
          className={`dashboard-card flex flex-col justify-between p-5 rounded-2xl border shadow-lg animate-fade-up-3 ${
            obstacleDetected || buzzer1 || buzzer2
              ? 'bg-gradient-to-br from-amber-950/40 via-slate-900 to-slate-900 border-amber-500/40'
              : 'bg-gradient-to-br from-slate-900 to-slate-950/90 border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Ultrasonic, PIR &amp; Buzzers
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                obstacleDetected
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                  : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
            >
              {obstacleDetected ? 'Obstacle' : 'Clear'}
            </span>
          </div>

          <div className="mt-3 flex items-baseline justify-between">
            <div>
              <div className="text-[11px] text-slate-400">Distance</div>
              <div className="text-2xl font-black font-mono text-white tabular-nums">
                {formatDistance(distanceCm)}
              </div>
            </div>
            <Ruler className="h-5 w-5 text-cyan-400" />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-3 text-[11px]">
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium border ${
                pirZone1
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : 'bg-slate-900 text-slate-400 border-slate-800'
              }`}
            >
              <Activity className="h-3 w-3" />
              PIR Z1: {pirZone1 ? 'Motion' : 'Clear'}
            </span>
            {typeof pirZone2 === 'boolean' && (
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium border ${
                  pirZone2
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    : 'bg-slate-900 text-slate-400 border-slate-800'
                }`}
              >
                Z2: {pirZone2 ? 'Motion' : 'Clear'}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium border ${
                buzzer1 || buzzer2
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                  : 'bg-slate-900 text-slate-400 border-slate-800'
              }`}
            >
              <Bell className="h-3 w-3" />
              B1:{buzzer1 ? 'ON' : 'OFF'} · B2:{buzzer2 ? 'ON' : 'OFF'}
            </span>
          </div>
        </div>
      </div>

      {/* 3 Dedicated Per-Sensor Telemetry Graphs */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Graph 1: Smoke & Gas ADC */}
        <div className="dashboard-card animate-fade-up-1 p-5 rounded-2xl border border-slate-800 bg-slate-900/95 shadow-xl">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-400/70 to-transparent" />
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400">
                <Flame className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-white">Smoke &amp; Gas Trend</h3>
                <p className="text-[11px] text-slate-400">ADC Level (0 – 4095)</p>
              </div>
            </div>
            <span className="font-mono text-xs font-bold text-amber-300">
              {live ? `${smokeValue} ADC` : '—'}
            </span>
          </div>

          <div className="h-56 w-full">
            {!hasValidSmoke ? (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-400">
                No smoke telemetry recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="smokeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="label"
                    stroke="#64748b"
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    minTickGap={22}
                  />
                  <YAxis stroke="#64748b" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area
                    type="monotone"
                    dataKey="smoke"
                    name="Smoke ADC"
                    stroke="#f59e0b"
                    fill="url(#smokeGrad)"
                    strokeWidth={2}
                    dot={{ r: 2, fill: '#f59e0b' }}
                    connectNulls={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Graph 2: DHT Temperature & Humidity */}
        <div className="dashboard-card animate-fade-up-2 p-5 rounded-2xl border border-slate-800 bg-slate-900/95 shadow-xl">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-rose-400/70 to-transparent" />
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-400">
                <Thermometer className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-white">Temperature &amp; Humidity</h3>
                <p className="text-[11px] text-slate-400">DHT Sensor (°C / %)</p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-slate-300">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-rose-400" /> °C
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> %
              </span>
            </div>
          </div>

          <div className="h-56 w-full">
            {!hasValidDht ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 px-4 text-center text-xs text-slate-400">
                <span>Waiting for valid DHT sensor readings.</span>
                <span className="mt-1 text-[11px] text-slate-500">
                  Recent readings marked DHT signal invalid.
                </span>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="tempGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#fb7185" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#fb7185" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="humGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#34d399" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="label"
                    stroke="#64748b"
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    minTickGap={22}
                  />
                  <YAxis stroke="#64748b" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area
                    type="monotone"
                    dataKey="temp"
                    name="Temp (°C)"
                    stroke="#fb7185"
                    fill="url(#tempGrad)"
                    strokeWidth={2}
                    dot={{ r: 2, fill: '#fb7185' }}
                    connectNulls={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="humidity"
                    name="Humidity (%)"
                    stroke="#34d399"
                    fill="url(#humGrad)"
                    strokeWidth={2}
                    dot={{ r: 2, fill: '#34d399' }}
                    connectNulls={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Graph 3: Ultrasonic Distance */}
        <div className="dashboard-card animate-fade-up-3 p-5 rounded-2xl border border-slate-800 bg-slate-900/95 shadow-xl">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-400/70 to-transparent" />
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
                <Ruler className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-white">Ultrasonic Distance</h3>
                <p className="text-[11px] text-slate-400">Proximity Range (cm)</p>
              </div>
            </div>
            <span className="font-mono text-xs font-bold text-cyan-300">
              {formatDistance(distanceCm)}
            </span>
          </div>

          <div className="h-56 w-full">
            {!hasValidDistance ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 px-4 text-center text-xs text-slate-400">
                <span>No in-range distance readings yet.</span>
                <span className="mt-1 text-[11px] text-slate-500">
                  Out-of-range (-1) samples are excluded from scale.
                </span>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="distGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="label"
                    stroke="#64748b"
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    minTickGap={22}
                  />
                  <YAxis stroke="#64748b" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area
                    type="monotone"
                    dataKey="distance"
                    name="Distance (cm)"
                    stroke="#22d3ee"
                    fill="url(#distGrad)"
                    strokeWidth={2}
                    dot={{ r: 2, fill: '#22d3ee' }}
                    connectNulls={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Recent Sensor History (Latest 5 Entries + Delete Controls) */}
      <div className="dashboard-card animate-fade-up-4 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/95 shadow-xl">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent" />
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Wind className="h-4 w-4 text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-white">Recent Sensor History</h2>
              <p className="text-[11px] text-slate-400">
                Showing latest {latestHistoryRows.length} recorded entries ({history.length} total in history).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={handleClearHistory}
                  disabled={deleting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white transition disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {deleting ? 'Clearing...' : 'Confirm Clear All'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  disabled={deleting}
                  className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 transition cursor-pointer"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleClearHistory}
                disabled={history.length === 0 || deleting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-300 transition disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear History
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Timestamp</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Smoke ADC</th>
                <th className="px-4 py-3 font-semibold">Temp / Humidity</th>
                <th className="px-4 py-3 font-semibold">Distance</th>
                <th className="px-4 py-3 font-semibold">PIR Motion</th>
                <th className="px-4 py-3 font-semibold">Buzzers</th>
                <th className="px-4 py-3 font-semibold">Source</th>
                <th className="px-4 py-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {latestHistoryRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    No sensor history entries available.
                  </td>
                </tr>
              ) : (
                latestHistoryRows.map((row, index) => {
                  const rowTs = row.timestamp ?? row.device?.last_seen;
                  const rowDhtValid = row.dht?.valid !== false;
                  const rowAlert = row.system_alert ?? false;
                  const rowSmokeDet = row.smoke?.detected ?? false;
                  const rowPir1 = row.pir?.zone1 ?? false;
                  const rowPir2 = row.pir?.zone2;
                  const rowB1 = row.buzzers?.buzzer1 ?? false;
                  const rowB2 = row.buzzers?.buzzer2 ?? false;

                  return (
                    <tr
                      key={row.id ?? `${rowTs ?? index}`}
                      className="hover:bg-slate-800/35 transition-colors"
                    >
                      <td className="px-4 py-3 text-slate-300 tabular-nums whitespace-nowrap">
                        {formatEpochDateTime(rowTs)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                            rowAlert
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {row.system_status || (rowAlert ? 'ALERT' : 'NORMAL')}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                        <span className={rowSmokeDet ? 'font-semibold text-rose-400' : 'text-slate-200'}>
                          {row.smoke?.value ?? '—'}
                        </span>
                        {rowSmokeDet && (
                          <span className="ml-1.5 text-[10px] font-semibold text-rose-400">
                            (SMOKE)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-300">
                        {rowDhtValid && typeof row.dht?.temperature_c === 'number'
                          ? `${row.dht.temperature_c.toFixed(1)} °C / ${
                              typeof row.dht?.humidity_percent === 'number'
                                ? row.dht.humidity_percent.toFixed(1)
                                : '--'
                            }%`
                          : 'Signal Invalid'}
                      </td>
                      <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-300">
                        {formatDistance(row.ultrasonic?.distance_cm)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-300">
                        Z1: {rowPir1 ? 'Motion' : 'Clear'}
                        {typeof rowPir2 === 'boolean' ? ` · Z2: ${rowPir2 ? 'Motion' : 'Clear'}` : ''}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-300">
                        B1:{rowB1 ? 'ON' : 'OFF'} · B2:{rowB2 ? 'ON' : 'OFF'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                          {row.is_simulated ? 'Simulated' : 'Hardware'}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteEntry(row.id)}
                          disabled={!row.id || deleting}
                          title="Delete this entry"
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-300 transition disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
