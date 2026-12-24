import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabaseClient';

// Lift goals ("hit 185 lb on bench by the end of the year") live in profiles.lift_goals (jsonb array). Until that
// column exists in Supabase, a copy on this device keeps everything working (same idea as injuries and the program).
// Each: { id, lift (a LIFT_OPTIONS id), target (lb), by (YYYY-MM-DD), startedAt (YYYY-MM-DD), startLb (estimated max when set) }
const key = (userId) => `groove:liftGoals:${userId}`;
function readLocal(userId) {
  try { const raw = localStorage.getItem(key(userId)); const v = raw ? JSON.parse(raw) : []; return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeLocal(userId, list) {
  try { localStorage.setItem(key(userId), JSON.stringify(list)); } catch { /* storage blocked */ }
}

export function useLiftGoals(userId) {
  const [goals, setGoals] = useState(() => (userId ? readLocal(userId) : []));
  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    setGoals(readLocal(userId));
    (async () => {
      const { data, error } = await supabase.from('profiles').select('lift_goals').eq('id', userId).maybeSingle();
      if (cancelled || error || !data || data.lift_goals === undefined) return;
      const local = readLocal(userId);
      if (Array.isArray(data.lift_goals) && data.lift_goals.length) { setGoals(data.lift_goals); writeLocal(userId, data.lift_goals); }
      else if (local.length) supabase.from('profiles').update({ lift_goals: local }).eq('id', userId).then(() => {});
    })();
    const onChange = () => setGoals(readLocal(userId));
    window.addEventListener('groove:liftGoals', onChange);
    return () => { cancelled = true; window.removeEventListener('groove:liftGoals', onChange); };
  }, [userId]);

  const save = useCallback(async (next) => {
    writeLocal(userId, next);
    setGoals(next);
    window.dispatchEvent(new Event('groove:liftGoals'));
    await supabase.from('profiles').update({ lift_goals: next }).eq('id', userId); // quietly ignored if the column isn't there yet
  }, [userId]);

  return { goals, save };
}

// The lifts a goal can be about, and which logged exercise names count toward each.
export const LIFT_OPTIONS = [
  { id: 'bench', label: 'Bench Press', match: /bench press/i, not: /dumbbell|incline|decline|close|smith|machine|plate|pause|floor/i },
  { id: 'squat', label: 'Back Squat', match: /back squat/i, not: /smith|machine|bodyweight/i },
  { id: 'deadlift', label: 'Deadlift', match: /deadlift/i, not: /romanian|single|stiff|dumbbell|deficit/i },
  { id: 'press', label: 'Overhead Press', match: /overhead press|military press|barbell shoulder press|standing press/i, not: /dumbbell|machine|smith|seated/i },
  { id: 'row', label: 'Barbell Row', match: /barbell row|bent[- ]over row|pendlay/i, not: /dumbbell|machine/i },
];
export const liftOption = (id) => LIFT_OPTIONS.find((o) => o.id === id) || LIFT_OPTIONS[0];
const countsFor = (opt, name) => opt.match.test(name || '') && !opt.not.test(name || '');

// Epley estimate of a one-rep max, trusted up to 12 reps.
const epley = (w, r) => (r > 0 && r <= 12 ? w * (1 + r / 30) : 0);

const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const endOfYear = (now = new Date()) => `${now.getFullYear()}-12-31`;
export const daysUntil = (dateStr, now = new Date()) => {
  const a = new Date(`${dateStr}T12:00:00`); const b = new Date(now); b.setHours(12, 0, 0, 0);
  return Math.round((a - b) / 864e5);
};

// rows: the member's workout sets with { exercise_name, weight, reps, set_number, movement_type, day (YYYY-MM-DD) }.
// Warm-up sets (set 0) and anything that isn't a lift are left out.
export function liftProgress(goal, rows, now = new Date()) {
  const opt = liftOption(goal.lift);
  // Lifts logged before the goal was set still show where you are, so all history counts for "now".
  const all = (rows || []).filter((r) => (r.movement_type || 'resistance') === 'resistance' && Number(r.set_number) !== 0
    && Number(r.weight) > 0 && Number(r.reps) > 0 && countsFor(opt, r.exercise_name));
  let top = null; let est = 0;
  all.forEach((r) => {
    const w = Number(r.weight);
    if (!top || w > top.weight) top = { weight: w, reps: Number(r.reps) };
    est = Math.max(est, epley(w, Number(r.reps)));
  });
  const estNow = Math.round(est);
  const hit = Boolean(top && top.weight >= goal.target);
  // Where the estimated max stood a month ago, to read the recent pace.
  const monthAgo = isoDay(new Date(now.getTime() - 28 * 864e5));
  let estThen = 0;
  all.filter((r) => r.day <= monthAgo).forEach((r) => { estThen = Math.max(estThen, epley(Number(r.weight), Number(r.reps))); });
  const perWeekNow = estThen > 0 ? (est - estThen) / 4 : null;
  const left = daysUntil(goal.by, now);
  const weeksLeft = Math.max(left / 7, 0);
  const gap = Math.max(0, goal.target - est);
  const need = weeksLeft > 0 ? gap / weeksLeft : gap;
  const start = Number(goal.startLb) > 0 ? Number(goal.startLb) : 0;
  const span = Math.max(goal.target - start, 1);
  const frac = hit ? 1 : Math.max(0, Math.min(1, (est - start) / span));
  let status = 'steady';
  if (hit) status = 'hit';
  else if (left < 0) status = 'over';
  else if (!all.length) status = 'new';
  else if (perWeekNow != null && perWeekNow >= need) status = 'ahead';
  return { top, est: estNow, hit, left, weeksLeft, need, perWeekNow, frac, status };
}

// A friendly one-line read of progress for the card.
export function progressLine(p, goal) {
  if (p.status === 'hit') return `Reached! Your best set was ${p.top.weight} lb.`;
  if (p.status === 'over') return `The date passed. Your estimated max is ${p.est || 0} lb. Pick a new date or goal.`;
  if (p.status === 'new') return `Log a ${liftOption(goal.lift).label} to see where you stand.`;
  const need = p.need < 0.25 ? 'a small bump' : `about +${(Math.round(p.need * 2) / 2).toString()} lb a week`;
  const weeks = Math.max(1, Math.round(p.weeksLeft));
  return `${p.status === 'ahead' ? 'On pace. ' : ''}Needs ${need}, ${weeks} ${weeks === 1 ? 'week' : 'weeks'} left.`;
}

// A reasonable first target: the estimated max plus a bit, to the next 5 lb.
export function suggestTarget(est) {
  if (!est) return 135;
  return Math.max(5, Math.round((est * 1.06 + 2.5) / 5) * 5);
}
