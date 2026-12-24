import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Radio,
  Bell,
  ArrowLeft,
  Footprints,
  LogOut,
} from 'lucide-react';
import { api } from '../../services/api';
import { subscribe as subscribeFirebase } from '../../services/firebase';
import { useAuth } from '../../context/AuthContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { StatusBadge } from '../../components/common/StatusBadge';

export const WorkerPortalPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { isConnected, subscribe } = useWebSocket();
  const selectedZone = 1;
  const [sosCountdown, setSosCountdown] = useState<number | null>(null);
  const [sosDispatched, setSosDispatched] = useState<boolean>(false);
  const [activeAlerts, setActiveAlerts] = useState<any[]>([]);
  const [visionStatus, setVisionStatus] = useState<any>(null);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [a, vis] = await Promise.all([
          api.getAlerts(),
          api.getVisionStatus(1).catch(() => null),
        ]);
        setActiveAlerts(a.filter((al) => al.delivery_status !== 'ACKNOWLEDGED'));
        if (vis) setVisionStatus(vis);
      } catch (err) {
        console.error('Error loading worker portal data:', err);
      }
    };
    loadData();

    const unsubAlert = subscribe('ALERT_DISPATCHED', (payload) => {
      setActiveAlerts((prev) => [payload, ...prev]);
    });
    const unsubVision = subscribe('VISION_STATUS_UPDATED', (payload) => {
      setVisionStatus(payload);
    });
    const unsubFbVision = subscribeFirebase('vision_status/plant_1', (payload: any) => {
      if (payload && typeof payload === 'object') {
        setVisionStatus(payload);
      }
    });

    return () => {
      unsubAlert();
      unsubVision();
      unsubFbVision();
    };
  }, [subscribe]);

  // Handle SOS hold or countdown
  const initiateSos = () => {
    if (sosCountdown !== null || sosDispatched) return;
    setSosCountdown(3);
    const interval = setInterval(() => {
      setSosCountdown((prev) => {
        if (prev === null) {
          clearInterval(interval);
          return null;
        }
        if (prev <= 1) {
          clearInterval(interval);
          executeSosDispatch();
          return null;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const cancelSosCountdown = () => {
    setSosCountdown(null);
  };

  const executeSosDispatch = async () => {
    try {
      await api.triggerWorkerSOS(selectedZone, `Worker ${user?.full_name || 'Anonymous'} pressed SOS button`);
      setSosDispatched(true);
    } catch (err) {
      console.error('SOS dispatch error:', err);
    }
  };

  const handleAcknowledgeAlert = async (id: number) => {
    try {
      await api.acknowledgeAlert(id, 'Acknowledged on Worker Mobile Handheld');
      setActiveAlerts((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col max-w-md mx-auto border-x border-slate-900 shadow-2xl">
      {/* Top Header */}
      <header className="p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between sticky top-0 z-30">
        <Link to="/" className="text-slate-400 hover:text-white flex items-center gap-1.5 text-xs font-semibold">
          <ArrowLeft className="w-4 h-4" />
          <span>Exit Portal</span>
        </Link>
        <div className="text-center">
          <div className="text-xs font-bold text-white tracking-tight flex items-center gap-1.5 justify-center">
            <Radio className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
            WORKER SAFETY PORTAL
          </div>
          <div className="text-[10px] text-slate-400 font-mono">
            {user?.full_name || 'Worker Alex Morgan'} • {isConnected ? 'ONLINE' : 'OFFLINE'}
          </div>
        </div>
        <Link to="/app/monitoring" className="text-xs font-bold text-blue-400 hover:text-blue-300">
          Monitoring
        </Link>
      </header>

      {/* Main Body */}
      <div className="p-4 space-y-5 flex-1 overflow-y-auto">
        {/* Active Worker Profile Card */}
        <div className="p-3.5 rounded-xl bg-gradient-to-r from-emerald-950/50 via-slate-900 to-slate-900 border border-emerald-800/40 flex items-center justify-between shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center font-black text-emerald-300 text-sm ring-2 ring-emerald-500/20 shrink-0">
              {user?.full_name?.charAt(0) || 'W'}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-white text-xs">{user?.full_name || 'Alex Morgan'}</span>
                <span className="px-1.5 py-0.2 rounded text-[9px] font-mono font-bold bg-emerald-950 text-emerald-300 border border-emerald-800">
                  {user?.role || 'WORKER'}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {user?.department || 'Production Line Operations'} · Badge: {user?.username || 'worker'}
              </div>
            </div>
          </div>
          <button
            onClick={() => {
              navigate('/');
            }}
            className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 transition-colors shrink-0"
            title="Exit to Home"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* SOS Emergency Distress Hero Button */}
        <div className="p-6 rounded-2xl bg-gradient-to-b from-rose-950/40 to-slate-900 border border-rose-900/60 text-center space-y-4">
          <div className="text-xs font-bold text-rose-400 uppercase tracking-widest font-mono">
            EMERGENCY DISTRESS ALARM
          </div>

          {sosDispatched ? (
            <div className="p-4 rounded-xl bg-rose-900/80 border border-rose-600 text-white space-y-2 animate-bounce">
              <div className="font-black text-lg">DISTRESS DISPATCHED!</div>
              <p className="text-xs text-rose-100">
                Medical and Safety teams notified. Siren activated. Stay calm and move towards nearest emergency exit.
              </p>
            </div>
          ) : sosCountdown !== null ? (
            <div className="space-y-3">
              <div className="text-4xl font-black text-rose-500 font-mono animate-ping">
                {sosCountdown}
              </div>
              <p className="text-xs text-rose-300">Dispatching emergency extraction alert...</p>
              <button
                onClick={cancelSosCountdown}
                className="px-6 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold uppercase tracking-wider border border-slate-600 transition-colors"
              >
                Cancel SOS
              </button>
            </div>
          ) : (
            <button
              onClick={initiateSos}
              className="w-36 h-36 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white font-black text-2xl tracking-wider uppercase shadow-2xl shadow-rose-950 border-4 border-rose-400/80 flex flex-col items-center justify-center mx-auto transition-transform"
            >
              <Radio className="w-8 h-8 mb-1 animate-pulse" />
              <span>SOS</span>
              <span className="text-[10px] font-sans font-normal opacity-90 tracking-normal">TAP TO TRIGGER</span>
            </button>
          )}

          <p className="text-[11px] text-slate-400">
            Triggers audible siren, notifies Control Room, and directs rapid response unit to your zone.
          </p>
        </div>

        {/* Live YOLO11 Camera Safety Alert */}
        {visionStatus?.alarm_active && (
          <div className="p-3.5 rounded-xl bg-rose-950/80 border border-rose-600 text-rose-100 space-y-1.5 animate-pulse shadow-lg">
            <div className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 text-rose-300">
              <AlertTriangle className="w-4 h-4 text-rose-400" />
              <span>AI Safety Camera Alarm Active</span>
            </div>
            <div className="text-[11px] font-mono space-y-0.5">
              {visionStatus.fire?.active && <div>• {visionStatus.fire.status_text}</div>}
              {visionStatus.ppe?.violation_active && <div>• {visionStatus.ppe.status_text}</div>}
              {visionStatus.fall?.active && <div>• {visionStatus.fall.status_text}</div>}
              {visionStatus.proximity?.active && <div>• {visionStatus.proximity.status_text}</div>}
            </div>
          </div>
        )}

        {/* Active Emergency Broadcasts / Alerts */}
        {activeAlerts.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-mono uppercase tracking-wider text-amber-400 flex items-center gap-1.5 font-bold">
              <Bell className="w-3.5 h-3.5" />
              Personal Safety Broadcasts ({activeAlerts.length})
            </div>
            {activeAlerts.map((alt) => (
              <div
                key={alt.id}
                className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-800/80 text-xs space-y-2"
              >
                <div className="flex items-center justify-between font-bold text-amber-200">
                  <span>{alt.title}</span>
                  <StatusBadge status={alt.alert_level} />
                </div>
                <p className="text-slate-300 text-[11px] leading-relaxed">{alt.message}</p>
                <button
                  onClick={() => handleAcknowledgeAlert(alt.id)}
                  className="w-full py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-xs uppercase tracking-wider transition-colors"
                >
                  Confirm Safe & Acknowledge
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Muster Point Instructions */}
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2 text-xs">
          <div className="font-bold text-white flex items-center gap-1.5">
            <Footprints className="w-3.5 h-3.5 text-emerald-400" />
            Emergency Evacuation Instructions
          </div>
          <p className="text-slate-400 text-[11px] leading-relaxed">
            Upon continuous siren sounding: Exit through designated fire doors to <strong>Muster Point Alpha (North Parking Lot)</strong>. Do not use elevators or return for personal items.
          </p>
        </div>
      </div>
    </div>
  );
};
