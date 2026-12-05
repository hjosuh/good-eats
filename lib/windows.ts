import { supabase } from '@/lib/supabase';
import type { DailyWindow, WindowPhase } from '@/lib/types';

export function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

export function phaseForWindow(window: DailyWindow | null, now = new Date()): WindowPhase {
  if (!window) return 'before';
  const opens = new Date(window.opens_at).getTime();
  const closes = new Date(window.closes_at).getTime();
  const t = now.getTime();
  if (t < opens) return 'before';
  if (t <= closes) return 'open';
  return 'after';
}

export function formatCountdown(targetIso: string, now = new Date()) {
  const diff = Math.max(0, new Date(targetIso).getTime() - now.getTime());
  const totalSec = Math.floor(diff / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export async function ensureTodayWindow(): Promise<DailyWindow> {
  const { data, error } = await supabase.rpc('ensure_daily_window');
  if (error) throw error;
  return data as DailyWindow;
}
