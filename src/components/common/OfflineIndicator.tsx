import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-4 left-1/2 -translate-x-1/2 z-[90] flex items-center gap-2 px-3.5 py-2 rounded-full bg-amber-500 text-slate-950 text-xs font-bold shadow-xl border border-amber-300 max-w-[92vw]"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">Offline Mode — showing cached app shell</span>
    </div>
  );
};
