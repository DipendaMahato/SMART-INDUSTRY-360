import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Cpu,
  Flame,
  Gauge,
  RefreshCw,
  Ruler,
  Thermometer,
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
  return `${cm} cm`;
}

export const SensorsDashboardPage: React.FC = () => {
  const [live, setLive] = useState<SensorSnapshot | null>(null);
  const [history, setHistory] = useState<SensorSnapshot[]>([]);
  const [rtdbConnected, setRtdbConnected] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);

  const fetchFallback = async () => {
    setRefreshing(true);
    try {
      const res = await api.getFirebaseSensors(30);
      if (res?.live) {
        setLive((prev) => prev ?? res.live);
      }
      if (Array.isArray(res?.history) && res.history.length > 0) {
        setHistory((prev) => (prev.length > 0 ? prev : res.history));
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

  const chartData = useMemo(() => {
    return history.map((entry, idx) => {
      const ts = entry.timestamp ?? entry.device?.last_seen;
      const dist = entry.ultrasonic?.distance_cm;
      const dhtValid = entry.dht?.valid !== false;
      return {
        label: ts ? formatEpochTime(ts) : `#${idx + 1}`,
        smoke: typeof entry.smoke?.value === 'number' ? entry.smoke.value : null,
        distance: typeof dist === 'number' && dist >= 0 ? dist : null,
        temp:
          dhtValid && typeof entry.dht?.temperature_c === 'number'
            ? entry.dht.temperature_c
            : null,
        humidity:
          dhtValid && typeof entry.dht?.humidity_percent === 'number'
            ? entry.dht.humidity_percent
            : null,
      };
    });
  }, [history]);

  const recentRows = useMemo(() => {
    return [...history].reverse().slice(0, 15);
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
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="dashboard-card relative overflow-hidden p-5 sm:p-6 animate-fade-up">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-400/70 to-transparent animate-sweep-x" />
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
                <Cpu className="h-5 w-5" />
              </span>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Sensor Dashboard
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase border ${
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
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                    isSimulated
                      ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                      : 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                  }`}
                >
                  {isSimulated ? 'Simulated' : 'Hardware'}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-sm text-slate-400">
              Real-time industrial IoT sensor telemetry synchronized from Firebase RTDB.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl bg-slate-900/80 border border-slate-800 px-3.5 py-2 text-xs">
              <div className="text-slate-400">Last Seen</div>
              <div className="font-semibold text-slate-200 tabular-nums">
                {formatEpochDateTime(live?.device?.last_seen ?? lastSyncAt)}
              </div>
            </div>
            <button
              type="button"
              onClick={fetchFallback}
              disabled={refreshing}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-100 transition disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* 4 KPI Sensor Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: System Controller */}
        <div
          className={`dashboard-card p-5 animate-fade-up-1 ${
            systemAlert ? 'hazard-glow-red border-red-500/40' : 'border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              System Controller
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                deviceOnline
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-slate-700/50 text-slate-300 border-slate-600'
              }`}
            >
              {deviceOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {deviceOnline ? 'Online' : 'Offline'}
            </span>
          </div>

          <div className="mt-3 flex items-baseline justify-between">
            <div className="text-2xl font-bold text-white tracking-tight">
              {loading && !live ? 'Loading...' : systemStatus}
            </div>
            {systemAlert ? (
              <AlertTriangle className="h-6 w-6 text-red-400 animate-pulse" />
            ) : (
              <CheckCircle2 className="h-6 w-6 text-emerald-400" />
            )}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
            <span className="text-slate-400">System Alert</span>
            <span
              className={`font-semibold ${
                systemAlert ? 'text-red-400' : 'text-emerald-400'
              }`}
            >
              {systemAlert ? 'ACTIVE ALERT' : 'CLEAR'}
            </span>
          </div>
        </div>

        {/* Card 2: Smoke & Gas */}
        <div
          className={`dashboard-card p-5 animate-fade-up-2 ${
            smokeDetected ? 'hazard-glow-red border-red-500/40' : 'border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Smoke &amp; Gas
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                smokeDetected
                  ? 'bg-red-500/15 text-red-300 border-red-500/30'
                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              }`}
            >
              <Flame className="h-3 w-3" />
              {smokeDetected ? 'Detected' : 'Normal'}
            </span>
          </div>

          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-white tabular-nums">
              {live ? smokeValue : '—'}
            </span>
            <span className="text-xs font-medium text-slate-400">ADC</span>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
            <span className="text-slate-400">Air Quality State</span>
            <span className={smokeDetected ? 'font-semibold text-red-400' : 'text-slate-300'}>
              {smokeDetected ? 'Smoke Threshold Exceeded' : 'Clean Air'}
            </span>
          </div>
        </div>

        {/* Card 3: DHT Temp & Humidity */}
        <div
          className={`dashboard-card p-5 animate-fade-up-3 ${
            highTemp ? 'hazard-glow-red border-red-500/40' : 'border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              DHT Temp &amp; Humidity
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                !dhtValid
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : highTemp
                  ? 'bg-red-500/15 text-red-300 border-red-500/30'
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
              <div className="text-2xl font-bold text-white tabular-nums">
                {dhtValid && typeof tempC === 'number' ? `${tempC.toFixed(1)} °C` : '-- °C'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Humidity</div>
              <div className="text-2xl font-bold text-cyan-300 tabular-nums">
                {dhtValid && typeof humidityPct === 'number'
                  ? `${humidityPct.toFixed(1)} %`
                  : '-- %'}
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
            <span className="text-slate-400">Thermal Alert</span>
            <span className={highTemp ? 'font-semibold text-red-400' : 'text-slate-300'}>
              {highTemp ? 'High Temperature' : 'Within Limits'}
            </span>
          </div>
        </div>

        {/* Card 4: Distance, Motion & Buzzers */}
        <div
          className={`dashboard-card p-5 animate-fade-up-4 ${
            obstacleDetected || buzzer1 || buzzer2
              ? 'border-amber-500/40'
              : 'border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Proximity, Motion &amp; Buzzers
            </span>
            <Ruler className="h-4 w-4 text-blue-400" />
          </div>

          <div className="mt-3 flex items-baseline justify-between">
            <div>
              <div className="text-[11px] text-slate-400">Ultrasonic Distance</div>
              <div className="text-2xl font-bold text-white tabular-nums">
                {formatDistance(distanceCm)}
              </div>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                obstacleDetected
                  ? 'bg-red-500/15 text-red-300 border-red-500/30'
                  : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
            >
              {obstacleDetected ? 'Obstacle' : 'Clear'}
            </span>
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
                  ? 'bg-red-500/15 text-red-300 border-red-500/30'
                  : 'bg-slate-900 text-slate-400 border-slate-800'
              }`}
            >
              <Bell className="h-3 w-3" />
              B1:{buzzer1 ? 'ON' : 'OFF'} · B2:{buzzer2 ? 'ON' : 'OFF'}
            </span>
          </div>
        </div>
      </div>

      {/* Real-Time Sensor Trends Chart */}
      <div className="dashboard-card p-5 sm:p-6">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-cyan-400" />
              <h2 className="text-base font-semibold text-white">
                Sensor Telemetry Trends
              </h2>
            </div>
            <p className="text-xs text-slate-400">
              Recent {chartData.length} readings from Firebase RTDB sensor history.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Smoke ADC
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" /> Distance (cm)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-400" /> Temp (°C)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Humidity (%)
            </span>
          </div>
        </div>

        <div className="h-72 w-full">
          {chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-800 text-sm text-slate-400">
              Waiting for sensor history entries...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="smokeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="distGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  dataKey="label"
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  minTickGap={24}
                />
                <YAxis stroke="#64748b" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                    color: '#e2e8f0',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="smoke"
                  name="Smoke ADC"
                  stroke="#f59e0b"
                  fill="url(#smokeGrad)"
                  strokeWidth={2}
                  connectNulls={false}
                />
                <Area
                  type="monotone"
                  dataKey="distance"
                  name="Distance (cm)"
                  stroke="#22d3ee"
                  fill="url(#distGrad)"
                  strokeWidth={2}
                  connectNulls={false}
                />
                <Area
                  type="monotone"
                  dataKey="temp"
                  name="Temp (°C)"
                  stroke="#fb7185"
                  fill="transparent"
                  strokeWidth={2}
                  connectNulls={false}
                />
                <Area
                  type="monotone"
                  dataKey="humidity"
                  name="Humidity (%)"
                  stroke="#34d399"
                  fill="transparent"
                  strokeWidth={2}
                  connectNulls={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Recent Sensor History Table */}
      <div className="dashboard-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Wind className="h-4 w-4 text-emerald-400" />
            <h2 className="text-base font-semibold text-white">Recent Sensor History</h2>
          </div>
          <span className="text-xs text-slate-400">
            Showing latest {recentRows.length} readings
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/80 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Timestamp</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Smoke ADC</th>
                <th className="px-4 py-3 font-semibold">Temp / Humidity</th>
                <th className="px-4 py-3 font-semibold">Distance</th>
                <th className="px-4 py-3 font-semibold">PIR Motion</th>
                <th className="px-4 py-3 font-semibold">Buzzers</th>
                <th className="px-4 py-3 font-semibold">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {recentRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    No sensor history entries available yet.
                  </td>
                </tr>
              ) : (
                recentRows.map((row, index) => {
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
                              ? 'bg-red-500/15 text-red-300 border-red-500/30'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {row.system_status || (rowAlert ? 'ALERT' : 'NORMAL')}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                        <span className={rowSmokeDet ? 'font-semibold text-red-400' : 'text-slate-200'}>
                          {row.smoke?.value ?? '—'}
                        </span>
                        {rowSmokeDet && (
                          <span className="ml-1.5 text-[10px] font-semibold text-red-400">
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
