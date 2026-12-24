import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { Target } from '../../lib/icons';
import { useSwipeDown, GRAB_BAR_CLASS } from '../../lib/swipeDown';
import { useArmed } from '../../lib/useArmed';
import Portal from '../../Portal';
import { useLiftGoals, LIFT_OPTIONS, liftOption, liftProgress, progressLine, suggestTarget, isoDay, endOfYear, daysUntil } from './liftGoals';
import { INK, INK_2, INK_3, PAPER, PAPER_DIM, TEXT_SOFT, LIME, BRICK } from '../../theme';

// Sets for the lifts goals can be about (own user only), newest data first, paged past Supabase's 1,000-row limit.
function useLiftRows(userId, refreshKey) {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    (async () => {
      const out = [];
      for (let from = 0; from < 20000; from += 1000) {
        const r = await supabase.from('workout_sets')
          .select('exercise_name, weight, reps, set_number, movement_type, created_at')
          .eq('user_id', userId).order('created_at', { ascending: false }).range(from, from + 999);
        if (r.error || !r.data) break;
        out.push(...r.data);
        if (r.data.length < 1000) break;
      }
      if (!cancelled) setRows(out.map((x) => ({ ...x, day: String(x.created_at || '').slice(0, 10) })));
    })();
    return () => { cancelled = true; };
  }, [userId, refreshKey]);
  return rows;
}

const when = (dateStr) => new Date(`${dateStr}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export default function LiftGoalCard({ userId, active = true, refreshKey, className = '' }) {
  const { goals, save } = useLiftGoals(userId);
  const rows = useLiftRows(active ? userId : null, refreshKey);
  const [editing, setEditing] = useState(null); // a goal, or {} for a new one

  const best = (liftId) => liftProgress({ lift: liftId, target: 1, by: endOfYear() }, rows).est;

  return (
    <>
      <div style={{ background: INK_2, borderTop: `2px solid ${LIME}` }} className={`rounded-lg px-4 py-3 text-center ${className}`}>
        {goals.length === 0 ? (
          <button onClick={() => setEditing({})} style={{ color: LIME }} className="text-base font-bold inline-flex items-center gap-1.5">
            <Target size={16} color={LIME} /> Set a Lift Goal
          </button>
        ) : (
          <>
            <div className="flex items-center justify-between mb-1.5">
              <span className="w-12" />
              <div style={{ color: PAPER }} className="text-base font-medium inline-flex items-center gap-1.5"><Target size={16} color={LIME} /> Lift Goals</div>
              <button onClick={() => setEditing({})} style={{ color: TEXT_SOFT }} className="text-sm underline w-12 text-right">Add</button>
            </div>
            {goals.map((g) => {
              const p = liftProgress(g, rows);
              return (
                <button key={g.id} onClick={() => setEditing(g)} className="block w-full text-left py-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span style={{ color: PAPER }} className="text-sm font-medium">{liftOption(g.lift).label} {g.target} lb</span>
                    <span style={{ color: TEXT_SOFT }} className="text-[13px]">by {when(g.by)}</span>
                  </div>
                  <div style={{ background: INK_3 }} className="h-2 rounded-full overflow-hidden my-1">
                    <div style={{ background: LIME, width: `${Math.round(p.frac * 100)}%` }} className="h-full rounded-full" />
                  </div>
                  <div style={{ color: PAPER_DIM }} className="text-[13px]">
                    {p.est ? `Estimated max ${p.est} lb · ` : ''}{progressLine(p, g)}
                  </div>
                </button>
              );
            })}
          </>
        )}
      </div>
      {editing && (
        <LiftGoalSheet
          goal={editing.id ? editing : null}
          bestFor={best}
          onSave={(g) => { save(editing.id ? goals.map((x) => (x.id === g.id ? g : x)) : [...goals, g]); setEditing(null); }}
          onRemove={editing.id ? () => { save(goals.filter((x) => x.id !== editing.id)); setEditing(null); } : null}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function LiftGoalSheet({ goal, bestFor, onSave, onRemove, onClose }) {
  const sheet = useSwipeDown(onClose);
  const { armed, press } = useArmed();
  const [lift, setLift] = useState(goal?.lift || 'bench');
  const est = bestFor(lift);
  const [target, setTarget] = useState(goal?.target || 0);
  const [by, setBy] = useState(goal?.by || (daysUntil(endOfYear()) >= 14 ? endOfYear() : isoDay(new Date(Date.now() + 84 * 864e5))));
  const shown = target || suggestTarget(est);
  const inWeeks = (w) => isoDay(new Date(Date.now() + w * 7 * 864e5));
  const chip = (on) => ({ background: on ? LIME : INK_3, color: on ? INK : PAPER });
  const field = { background: INK_3, color: PAPER };
  const today = isoDay(new Date());
  const pace = Math.max(0.1, daysUntil(by) / 7);
  const perWeek = Math.max(0, (shown - est) / pace);

  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-end justify-center">
        <div style={{ background: 'rgba(0,0,0,0.5)' }} className="absolute inset-0" onClick={onClose} />
        <div ref={sheet.ref} {...sheet.handlers} style={{ background: INK_2, ...sheet.style }} className="relative w-full max-w-md rounded-t-xl px-4 pt-5 pb-6 max-h-[88vh] overflow-y-auto text-center">
          <div style={{ background: TEXT_SOFT, opacity: 0.45 }} className={GRAB_BAR_CLASS} />
          <div style={{ color: PAPER }} className="text-base font-medium mb-3">{goal ? 'Lift Goal' : 'Set a Lift Goal'}</div>

          <div style={{ color: PAPER_DIM }} className="text-[13px] mb-1.5 text-left">Which lift?</div>
          <div className="flex flex-wrap gap-2 mb-3">
            {LIFT_OPTIONS.map((o) => (
              <button key={o.id} onClick={() => { setLift(o.id); setTarget(0); }} style={chip(lift === o.id)} className="rounded-full px-3.5 py-1.5 text-sm">{o.label}</button>
            ))}
          </div>

          <div style={{ color: PAPER_DIM }} className="text-[13px] mb-1.5 text-left">How much weight?</div>
          <div className="flex items-center justify-center gap-3 mb-1">
            <button onClick={() => setTarget(Math.max(5, shown - 5))} style={{ background: INK_3, color: PAPER }} className="w-11 h-11 rounded-full text-xl" aria-label="Down 5 pounds">−</button>
            <div className="flex items-baseline gap-1">
              <input type="number" inputMode="decimal" value={shown} onChange={(e) => setTarget(Number(e.target.value) || 0)} style={field} className="w-24 rounded-md py-2 text-center text-xl font-medium" />
              <span style={{ color: TEXT_SOFT }} className="text-sm">lb</span>
            </div>
            <button onClick={() => setTarget(shown + 5)} style={{ background: INK_3, color: PAPER }} className="w-11 h-11 rounded-full text-xl" aria-label="Up 5 pounds">+</button>
          </div>
          <div style={{ color: TEXT_SOFT }} className="text-[13px] mb-3">{est ? `Your estimated max right now: ${est} lb` : 'Log this lift and Groove will estimate your max.'}</div>

          <div style={{ color: PAPER_DIM }} className="text-[13px] mb-1.5 text-left">By when?</div>
          <div className="flex flex-wrap gap-2 mb-2">
            <button onClick={() => setBy(inWeeks(8))} style={chip(by === inWeeks(8))} className="rounded-full px-3.5 py-1.5 text-sm">8 Weeks</button>
            <button onClick={() => setBy(inWeeks(12))} style={chip(by === inWeeks(12))} className="rounded-full px-3.5 py-1.5 text-sm">12 Weeks</button>
            <button onClick={() => setBy(endOfYear())} style={chip(by === endOfYear())} className="rounded-full px-3.5 py-1.5 text-sm">End of Year</button>
          </div>
          <input type="date" min={today} value={by} onChange={(e) => e.target.value && setBy(e.target.value)} style={field} className="w-full rounded-md px-3 py-2.5 text-sm mb-2" />
          {est > 0 && shown > est && (
            <div style={{ color: perWeek > 5 ? BRICK : TEXT_SOFT }} className="text-[13px] mb-3">
              {perWeek > 5 ? 'That is a big jump for the time. Consider a later date.' : `About +${(Math.round(perWeek * 2) / 2)} lb a week. Steady work gets there.`}
            </div>
          )}

          <button
            onClick={() => onSave({ id: goal?.id || String(Date.now()), lift, target: shown, by, startedAt: goal?.startedAt || today, startLb: goal?.lift === lift ? goal.startLb : est || 0 })}
            disabled={shown < 5 || by < today}
            style={{ background: LIME, color: INK, opacity: shown < 5 || by < today ? 0.4 : 1 }}
            className="w-full rounded-md py-3 text-sm font-medium mt-1"
          >
            {goal ? 'Save Goal' : 'Set Goal'}
          </button>
          {onRemove && (
            <button data-armed={armed === 'rm' ? 'true' : undefined} onClick={() => press('rm', onRemove)} style={armed === 'rm' ? { background: BRICK, color: PAPER } : { color: BRICK }} className={`w-full text-sm py-2 mt-2 ${armed === 'rm' ? 'rounded-md' : ''}`}>
              {armed === 'rm' ? 'Tap again to remove' : 'Remove Goal'}
            </button>
          )}
          <button onClick={onClose} style={{ color: TEXT_SOFT }} className="w-full text-sm py-2">Cancel</button>
        </div>
      </div>
    </Portal>
  );
}
