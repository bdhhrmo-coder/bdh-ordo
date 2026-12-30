// Shown while the server cannot be reached. Nothing is stored on this PC: the banner only tells
// staff what to do (keep open forms, use the paper register) and checks again every 15 seconds.
import { Printer, RefreshCw, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isServerDown, setServerDown } from '../../lib/api';
import { APP_NAME } from '../../lib/app';

async function ping() {
  try {
    const r = await fetch('/api/health', { cache: 'no-store' });
    setServerDown(!r.ok);
  } catch { setServerDown(true); }
}

export default function ConnectionBanner() {
  const [down, setDown] = useState(isServerDown());
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    const on = () => setDown(true), off = () => setDown(false);
    window.addEventListener('server-unreachable', on);
    window.addEventListener('server-reachable', off);
    return () => { window.removeEventListener('server-unreachable', on); window.removeEventListener('server-reachable', off); };
  }, []);
  useEffect(() => {
    if (!down) return;
    const t = setInterval(ping, 15000);
    return () => clearInterval(t);
  }, [down]);
  if (!down) return null;
  const retry = async () => { setChecking(true); await ping(); setChecking(false); };
  return (
    <div role="alert" className="fixed top-0 inset-x-0 z-[60] bg-rose-700 text-white shadow-lg">
      <div className="max-w-[1500px] mx-auto px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <WifiOff className="w-5 h-5 shrink-0" />
        <div className="flex-1 min-w-[260px]">
          <b>{APP_NAME} cannot reach the server.</b> Nothing new is being saved. Keep any open form as it is.
          Record new documents on the paper register and encode them when the system is back. Checking again every 15 seconds.
        </div>
        <a href="/paper-register.html" target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-md bg-white/15 hover:bg-white/25 px-3 py-1.5 font-medium"><Printer className="w-4 h-4" />Paper register</a>
        <button onClick={retry} disabled={checking} className="inline-flex items-center gap-1.5 rounded-md bg-white text-rose-800 hover:bg-rose-50 px-3 py-1.5 font-medium disabled:opacity-60">
          <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />{checking ? 'Checking…' : 'Try again'}</button>
      </div>
    </div>
  );
}
