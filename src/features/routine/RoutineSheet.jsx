import React, { useState } from 'react';
import Portal from '../../Portal';
import { Activity, Trees, PersonStanding, Sparkles } from '../../lib/icons';
import { useSwipeDown, GRAB_BAR_CLASS } from '../../lib/swipeDown';
import { DAY_NAMES } from '../program/programs';
import { KINDS, KIND_LABEL, AEROBIC_CHOICES, FLEX_CHOICES, MINUTE_CHOICES, itemsOf, routineTotals, suggestRoutine } from './routine';
import { INK, INK_2, INK_3, PAPER, PAPER_DIM, TEXT_SOFT, LIME, PLUM, BRICK } from '../../theme';

const COLOR = { aerobic: PLUM, nature: LIME, flexibility: BRICK };
const ICON = { aerobic: Activity, nature: Trees, flexibility: PersonStanding };
const TEXT_ON = { aerobic: INK, nature: INK, flexibility: INK };

// Map the week for aerobic, nature and flexibility, the way a program maps lifting days. weekdays: lifting days from the program.
export default function RoutineSheet({ routine, goals, liftDays = [], weekStartDay = 'sunday', onSave, onClose }) {
  const sheet = useSwipeDown(onClose);
  const [items, setItems] = useState(routine?.items || []);
  const order = weekStartDay === 'monday' ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  const totals = routineTotals({ items });
  const field = { background: INK_3, color: PAPER };

  const toggle = (kind, day) => {
    const has = items.find((i) => i.kind === kind && i.day === day);
    if (has) { setItems(items.filter((i) => i !== has)); return; }
    const sibling = itemsOf({ items }, kind)[0];
    const fallback = kind === 'flexibility' ? 15 : kind === 'nature' ? 60 : 30;
    setItems([...items, {
      id: `r${Date.now().toString(36)}${day}${kind[0]}`, kind, day,
      minutes: sibling?.minutes || fallback,
      ...(kind === 'aerobic' ? { activity: sibling?.activity || 'Walking' } : kind === 'flexibility' ? { activity: sibling?.activity || 'Stretching' } : {}),
    }]);
  };
  const setAll = (kind, patch) => setItems(items.map((i) => (i.kind === kind ? { ...i, ...patch } : i)));
  const fill = () => setItems(suggestRoutine({
    aerobicMinutes: goals.aerobic, natureMinutes: goals.nature, flexDays: goals.flexibility,
    trackAerobic: goals.trackAerobic, trackNature: goals.trackNature, trackFlex: goals.trackFlexibility, busy: new Set(liftDays),
  }).items);

  const goalLine = (kind) => {
    if (kind === 'aerobic' && goals.trackAerobic) return `${totals.aerobic} of ${goals.aerobic} min`;
    if (kind === 'nature' && goals.trackNature) return `${totals.nature} of ${goals.nature} min`;
    if (kind === 'flexibility' && goals.trackFlexibility) return `${totals.flexibility} of ${goals.flexibility} ${goals.flexibility === 1 ? 'day' : 'days'}`;
    return kind === 'flexibility' ? `${totals.flexibility} ${totals.flexibility === 1 ? 'day' : 'days'}` : `${totals[kind]} min`;
  };

  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-end justify-center">
        <div style={{ background: 'rgba(0,0,0,0.5)' }} className="absolute inset-0" onClick={onClose} />
        <div ref={sheet.ref} {...sheet.handlers} style={{ background: INK_2, ...sheet.style }} className="relative w-full max-w-md rounded-t-xl px-4 pt-5 pb-6 max-h-[90vh] overflow-y-auto text-center">
          <div style={{ background: TEXT_SOFT, opacity: 0.45 }} className={GRAB_BAR_CLASS} />
          <div style={{ color: PAPER }} className="text-base font-medium">Weekly Routine</div>
          <div style={{ color: PAPER_DIM }} className="text-sm mt-0.5 mb-2">Tap the days. They show on your calendar every week.</div>
          {liftDays.length > 0 && (
            <div style={{ color: TEXT_SOFT }} className="text-[13px] mb-2">Lifting days from your program: {order.filter((d) => liftDays.includes(d)).map((d) => DAY_NAMES[d]).join(', ')}</div>
          )}
          <button onClick={fill} style={{ background: INK_3, color: PAPER }} className="w-full rounded-md py-2.5 text-sm font-medium mb-3 inline-flex items-center justify-center gap-1.5">
            <Sparkles size={14} color={LIME} /> Fill In for Me
          </button>

          {KINDS.map((kind) => {
            const Icon = ICON[kind];
            const mine = itemsOf({ items }, kind);
            return (
              <div key={kind} style={{ background: INK_3 }} className="rounded-lg px-3 py-3 mb-2.5 text-left">
                <div className="flex items-center justify-between mb-2">
                  <span style={{ color: PAPER }} className="text-sm font-medium inline-flex items-center gap-1.5"><Icon size={15} color={COLOR[kind]} /> {KIND_LABEL[kind]}</span>
                  <span style={{ color: TEXT_SOFT }} className="text-[13px]">{goalLine(kind)}</span>
                </div>
                <div className="flex gap-1 mb-2">
                  {order.map((d) => {
                    const on = mine.some((i) => i.day === d);
                    return (
                      <button
                        key={d} onClick={() => toggle(kind, d)} aria-pressed={on}
                        style={{ background: on ? COLOR[kind] : INK_2, color: on ? TEXT_ON[kind] : PAPER, outline: liftDays.includes(d) && !on ? `1px dashed ${TEXT_SOFT}` : 'none' }}
                        className="flex-1 h-10 rounded-md text-[13px] font-medium"
                      >
                        {DAY_NAMES[d].slice(0, 3)}
                      </button>
                    );
                  })}
                </div>
                {mine.length > 0 && (
                  <div className="flex gap-2">
                    {kind !== 'nature' && (
                      <select value={mine[0].activity} onChange={(e) => setAll(kind, { activity: e.target.value })} style={field} className="flex-1 min-w-0 rounded-md px-2 py-2 text-sm">
                        {(kind === 'aerobic' ? AEROBIC_CHOICES : FLEX_CHOICES).map((a) => <option key={a} value={a}>{a}</option>)}
                      </select>
                    )}
                    <select value={mine[0].minutes} onChange={(e) => setAll(kind, { minutes: Number(e.target.value) })} style={field} className={`${kind === 'nature' ? 'flex-1' : 'w-28'} rounded-md px-2 py-2 text-sm`}>
                      {MINUTE_CHOICES.map((m) => <option key={m} value={m}>{m} min</option>)}
                    </select>
                  </div>
                )}
              </div>
            );
          })}

          <button onClick={() => { onSave(items.length ? { items } : null); onClose(); }} style={{ background: LIME, color: INK }} className="w-full rounded-md py-3 text-sm font-medium mt-1">
            Save Routine
          </button>
          <button onClick={onClose} style={{ color: TEXT_SOFT }} className="w-full text-sm py-2">Cancel</button>
        </div>
      </div>
    </Portal>
  );
}
