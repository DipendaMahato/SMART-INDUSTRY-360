import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Radio,
  LogOut,
  ShieldAlert,
  ChevronDown,
  Building2,
  Database,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { subscribe as subscribeFirebase, subscribeFirebaseConnection } from '../../services/firebase';
import { api } from '../../services/api';

interface AppHeaderProps {
  selectedPlantId: number;
  onSelectPlant: (id: number) => void;
  unackedCount?: number;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  selectedPlantId,
  onSelectPlant,
}) => {
  const { user, role } = useAuth();
  const { isConnected } = useWebSocket();
  const navigate = useNavigate();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [firebaseConnected, setFirebaseConnected] = useState(false);
  const [backendHandshakeOk, setBackendHandshakeOk] = useState(false);
  const [handshakeLatency, setHandshakeLatency] = useState<number | null>(null);
  const [checkingHandshake, setCheckingHandshake] = useState(false);
  const [plants, setPlants] = useState<{ id: number; name: string }[]>([
    { id: 1, name: 'Plant 1' },
  ]);

  const checkBackendHandshake = () => {
    setCheckingHandshake(true);
    api.getFirebaseStatus(true)
      .then((res) => {
        setBackendHandshakeOk(Boolean(res?.enabled && res?.roundtrip_ok));
        setHandshakeLatency(typeof res?.latency_ms === 'number' ? res.latency_ms : null);
      })
      .catch(() => {
        setBackendHandshakeOk(false);
        setHandshakeLatency(null);
      })
      .finally(() => setCheckingHandshake(false));
  };

  useEffect(() => {
    const unsubFb = subscribeFirebaseConnection((connected) => {
      setFirebaseConnected(connected);
    });
    const unsubPlants = subscribeFirebase('plants', (payload: any) => {
      if (!payload) return;
      const rawList = Array.isArray(payload) ? payload : Object.values(payload);
      const parsed = rawList
        .filter((p: any) => p && p.id != null && p.name)
        .map((p: any) => ({
          id: Number(p.id),
          name: p.code ? `${p.name} (${p.code})` : String(p.name),
        }));
      if (parsed.length > 0) {
        setPlants(parsed);
      }
    });
    checkBackendHandshake();
    const timer = setInterval(checkBackendHandshake, 30000);
    return () => {
      unsubFb();
      unsubPlants();
      clearInterval(timer);
    };
  }, []);

  return (
    <header className="sticky top-0 z-30 h-16 w-full bg-slate-900/95 border-b border-slate-800 flex items-center justify-between px-4 sm:px-6 backdrop-blur-md">
      {/* Left: Plant Switcher & Brand quick link */}
      <div className="flex items-center gap-4">
        <Link to="/app/monitoring" className="flex items-center gap-2 group">
          <div className="w-8 h-8 rounded bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400 group-hover:bg-blue-600/30 transition-all">
            <ShieldAlert className="w-4 h-4 text-blue-400" />
          </div>
          <span className="font-bold text-sm tracking-tight text-slate-100 hidden sm:inline">
            SMART INDUSTRY <span className="text-blue-500">360</span>
          </span>
        </Link>

        {/* Plant Switcher */}
        <div className="flex items-center gap-2 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700/70 text-xs">
          <Building2 className="w-3.5 h-3.5 text-slate-400" />
          <select
            value={selectedPlantId}
            onChange={(e) => onSelectPlant(Number(e.target.value))}
            className="bg-transparent text-slate-200 focus:outline-none cursor-pointer font-medium"
          >
            {plants.map((p) => (
              <option key={p.id} value={p.id} className="bg-slate-900 text-slate-200">
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Right: Firebase Status, WS Status, User */}
      <div className="flex items-center gap-3">
        {/* Live Firebase RTDB Status indicator */}
        <button
          type="button"
          onClick={checkBackendHandshake}
          disabled={checkingHandshake}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border transition-colors ${
            firebaseConnected && backendHandshakeOk
              ? 'bg-amber-950/60 text-amber-300 border-amber-700/60 hover:border-amber-500/80'
              : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:border-slate-500'
          }`}
          title={
            firebaseConnected && backendHandshakeOk
              ? `Firebase RTDB handshake verified (${handshakeLatency ?? '—'} ms) · Click to re-verify`
              : 'Click to verify backend <-> Firebase RTDB handshake'
          }
        >
          <Database className={`w-3 h-3 ${checkingHandshake ? 'animate-spin text-amber-400' : firebaseConnected && backendHandshakeOk ? 'text-amber-400' : 'text-slate-500'}`} />
          <span className="hidden lg:inline font-semibold">
            {firebaseConnected && backendHandshakeOk ? 'FIREBASE RTDB' : 'RTDB CHECK'}
          </span>
        </button>

        {/* Live WebSocket Status indicator */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border ${
            isConnected
              ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/60'
              : 'bg-rose-950/60 text-rose-400 border-rose-800/60 animate-pulse'
          }`}
          title={isConnected ? 'Live WebSocket telemetry stream active' : 'WebSocket reconnecting...'}
        >
          {isConnected ? (
            <>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="hidden md:inline font-semibold">LIVE WS STREAM</span>
            </>
          ) : (
            <>
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <span className="hidden md:inline font-semibold">RECONNECTING</span>
            </>
          )}
        </div>

        {/* User Account / Role Menu */}
        <div className="relative">
          <button
            onClick={() => setShowUserMenu(!showUserMenu)}
            className="flex items-center gap-2 pl-2 pr-2.5 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 text-xs transition-colors shadow-sm"
          >
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center font-black text-xs border ${
              role === 'SUPER_ADMIN'
                ? 'bg-purple-600/30 border-purple-500/50 text-purple-300 ring-2 ring-purple-500/20'
                : role === 'CONTROL_ROOM_OPERATOR'
                ? 'bg-blue-600/30 border-blue-500/50 text-blue-300 ring-2 ring-blue-500/20'
                : 'bg-emerald-600/30 border-emerald-500/50 text-emerald-300 ring-2 ring-emerald-500/20'
            }`}>
              {user?.full_name?.charAt(0) || 'U'}
            </div>
            <div className="text-left hidden sm:block">
              <div className="text-slate-100 font-bold truncate max-w-[130px]">
                {user?.full_name || 'Operator'}
              </div>
              <div className={`text-[10px] font-mono tracking-tight font-bold ${
                role === 'SUPER_ADMIN'
                  ? 'text-purple-400'
                  : role === 'CONTROL_ROOM_OPERATOR'
                  ? 'text-blue-400'
                  : 'text-emerald-400'
              }`}>
                {user?.username === 'user' ? 'PORTAL USER' : role === 'SUPER_ADMIN' ? 'SUPER ADMIN' : role === 'CONTROL_ROOM_OPERATOR' ? 'OPERATOR' : role || 'USER'}
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {showUserMenu && (
            <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl py-2 z-50 text-xs animate-in fade-in slide-in-from-top-2 duration-150">
              <div className="px-4 py-3 border-b border-slate-800 space-y-1">
                <div className="font-bold text-white text-sm">{user?.full_name}</div>
                <div className="text-slate-400 text-[11px] truncate">{user?.email}</div>
                <div className="flex items-center gap-1.5 pt-1">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                    role === 'SUPER_ADMIN'
                      ? 'bg-purple-950 text-purple-300 border-purple-800'
                      : role === 'CONTROL_ROOM_OPERATOR'
                      ? 'bg-blue-950 text-blue-300 border-blue-800'
                      : 'bg-emerald-950 text-emerald-300 border-emerald-800'
                  }`}>
                    {role}
                  </span>
                  <span className="text-[10px] text-slate-400 font-medium">
                    {user?.department || 'Operations'}
                  </span>
                </div>
              </div>
              <Link
                to="/worker"
                onClick={() => setShowUserMenu(false)}
                className="w-full text-left px-4 py-2.5 text-slate-300 hover:bg-slate-800/80 flex items-center gap-2 transition-colors"
              >
                <Radio className="w-3.5 h-3.5 text-rose-400" />
                Switch to Worker Mobile Portal
              </Link>
              <button
                onClick={() => {
                  setShowUserMenu(false);
                  navigate('/');
                }}
                className="w-full text-left px-4 py-2.5 text-slate-300 hover:bg-slate-800/80 flex items-center gap-2 transition-colors border-t border-slate-800/80"
              >
                <LogOut className="w-3.5 h-3.5" />
                Return to Home Page
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
