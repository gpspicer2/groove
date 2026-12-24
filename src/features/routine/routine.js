import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabaseClient';

// A weekly routine for the non-lifting goals: which days to do aerobic work, time in nature and flexibility.
// Lives in profiles.routine (jsonb). Until that column exists in Supabase, a copy on this device keeps it working.
// { items: [{ id, kind: 'aerobic' | 'nature' | 'flexibility', day (0 = Sunday), minutes, activity, place: 'out' (outdoors, counts toward Nature) }] }
const key = (userId) => `groove:routine:${userId}`;
function readLocal(userId) {
  try { const raw = localStorage.getItem(key(userId)); const v = raw ? JSON.parse(raw) : null; return v && Array.isArray(v.items) ? v : null; } catch { return null; }
}
function writeLocal(userId, r) {
  try { if (r) localStorage.setItem(key(userId), JSON.stringify(r)); else localStorage.removeItem(key(userId)); } catch { /* storage blocked */ }
}

export function useRoutine(userId) {
  const [routine, setRoutine] = useState(() => (userId ? readLocal(userId) : null));
  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    setRoutine(readLocal(userId));
    (async () => {
      const { data, error } = await supabase.from('profiles').select('routine').eq('id', userId).maybeSingle();
      if (cancelled || error || !data || data.routine === undefined) return;
      const local = readLocal(userId);
      if (data.routine && Array.isArray(data.routine.items)) { setRoutine(data.routine); writeLocal(userId, data.routine); }
      else if (local) supabase.from('profiles').update({ routine: local }).eq('id', userId).then(() => {});
    })();
    const onChange = () => setRoutine(readLocal(userId));
    window.addEventListener('groove:routine', onChange);
    return () => { cancelled = true; window.removeEventListener('groove:routine', onChange); };
  }, [userId]);

  const save = useCallback(async (next) => {
    writeLocal(userId, next);
    setRoutine(next);
    window.dispatchEvent(new Event('groove:routine'));
    await supabase.from('profiles').update({ routine: next }).eq('id', userId); // quietly ignored if the column isn't there yet
  }, [userId]);

  return { routine, save };
}

export const KINDS = ['aerobic', 'nature', 'flexibility'];
export const KIND_LABEL = { aerobic: 'Aerobic', nature: 'Nature', flexibility: 'Flexibility' };
export const AEROBIC_CHOICES = ['Walking', 'Running', 'Cycling', 'Assault Bike', 'Swimming', 'Elliptical', 'Hiking', 'Rowing', 'Dancing'];
export const FLEX_CHOICES = ['Stretching', 'Yoga', 'Foam Rolling', 'Mobility Work', 'Pilates', 'Tai Chi'];
export const MINUTE_CHOICES = [10, 15, 20, 30, 45, 60, 90, 120];
export const NATURE_TITLE = 'Time in Nature';

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// The last day (yyyy-mm-dd) of the current week, for items that should not repeat.
export function endOfWeek(weekStartDay = 'sunday') {
  const d = new Date(); d.setHours(12, 0, 0, 0);
  const start = weekStartDay === 'monday' ? 1 : 0;
  d.setDate(d.getDate() + ((start + 6 - d.getDay() + 7) % 7));
  return iso(d);
}
export const todayIso = () => iso(new Date());

export const itemsOf = (routine, kind) => (routine?.items || []).filter((i) => i.kind === kind);

// One calendar plan per routine item per day, from today forward. isDone(kind, dateStr) hides what is already logged.
export function routinePlans(routine, isDone = () => false, horizonDays = 28) {
  if (!routine?.items?.length) return [];
  const out = [];
  const today = new Date(); today.setHours(12, 0, 0, 0);
  for (let i = 0; i < horizonDays; i += 1) {
    const d = new Date(today.getTime() + i * 864e5);
    const dateStr = iso(d);
    routine.items.filter((x) => x.day === d.getDay()).forEach((x) => {
      if (x.until && dateStr > x.until) return; // a this-week-only item
      if (isDone(x.kind, dateStr)) return;
      const minutes = Number(x.minutes) || 30;
      const base = { id: `routine-${x.id}-${dateStr}`, planned_for: dateStr, notes: null, routine: x };
      if (x.kind === 'nature') out.push({ ...base, title: NATURE_TITLE, details: { kind: 'aerobic', minutes, nature: true } });
      else if (x.kind === 'flexibility') out.push({ ...base, title: x.activity || 'Stretching', details: { kind: 'flexibility', minutes, ...(x.place === 'out' ? { nature: true } : {}) } });
      else out.push({ ...base, title: x.activity || 'Walking', details: { kind: 'aerobic', minutes, ...(x.place === 'out' ? { nature: true } : {}) } });
    });
  }
  return out.sort((a, b) => (a.planned_for < b.planned_for ? -1 : 1));
}

// What the routine adds up to in a week, for the sheet's totals.
export function routineTotals(routine) {
  const sum = (k) => itemsOf(routine, k).reduce((n, i) => n + (Number(i.minutes) || 0), 0);
  // Aerobic is in moderate-equivalent minutes: running and other vigorous activities count double.
  const aerobicEq = itemsOf(routine, 'aerobic').reduce((n, i) => n + (Number(i.minutes) || 0) * (/\b(run|running|jog|jogging|sprint|jump rope|assault bike|hiit)\b/i.test(i.activity || '') ? 2 : 1), 0);
  // Outdoor aerobic and flexibility sessions count toward Nature too.
  const outdoor = (routine?.items || []).filter((i) => i.kind !== 'nature' && i.place === 'out').reduce((n, i) => n + (Number(i.minutes) || 0), 0);
  return { aerobic: aerobicEq, nature: sum('nature') + outdoor, flexibility: itemsOf(routine, 'flexibility').length };
}

// A starting routine from the member's goals, avoiding days already taken by lifting. busy: Set of weekdays (0-6).
// Aerobic spreads its minutes over rest days first; nature goes to the weekend; flexibility to light days after lifting.
export function suggestRoutine({ aerobicMinutes = 150, natureMinutes = 120, flexDays = 2, trackAerobic = true, trackNature = true, trackFlex = true, busy = new Set() }) {
  const items = [];
  let n = 0;
  const id = () => `r${Date.now().toString(36)}${n++}`;
  const order = [1, 2, 3, 4, 5, 6, 0];
  const free = order.filter((d) => !busy.has(d));
  const days = free.length >= 3 ? free : order;
  const spread = (count, from) => {
    const pool = from.length ? from : order;
    const step = pool.length / Math.max(count, 1);
    return Array.from({ length: Math.min(count, pool.length) }, (_, i) => pool[Math.floor(i * step)]);
  };
  const pickMin = (m) => MINUTE_CHOICES.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
  if (trackAerobic) {
    const count = Math.max(2, Math.min(5, Math.round(aerobicMinutes / 30)));
    const each = pickMin(aerobicMinutes / count);
    spread(count, days).forEach((d) => items.push({ id: id(), kind: 'aerobic', day: d, minutes: each, activity: 'Walking' }));
  }
  if (trackNature) {
    const count = natureMinutes >= 180 ? 3 : natureMinutes >= 90 ? 2 : 1;
    const each = pickMin(natureMinutes / count);
    const weekend = [6, 0, 5].filter((d) => !items.some((i) => i.kind === 'nature' && i.day === d));
    weekend.slice(0, count).forEach((d) => items.push({ id: id(), kind: 'nature', day: d, minutes: each }));
  }
  if (trackFlex) {
    // Flexibility goes on days with nothing else planned when possible (it pairs with rest days too).
    const used = new Set(items.map((i) => i.day));
    const lone = order.filter((d) => !used.has(d));
    const pool = lone.length >= flexDays ? lone : order;
    spread(flexDays, pool).forEach((d) => items.push({ id: id(), kind: 'flexibility', day: d, minutes: 15, activity: 'Stretching' }));
  }
  return { items };
}
