import React from 'react';
import { Activity, Trees, PersonStanding, Dumbbell } from '../../lib/icons';
import { DAY_NAMES } from '../program/programs';
import { itemsOf } from './routine';
import { INK_2, INK_3, PAPER, TEXT_SOFT, LIME, PLUM, BRICK, SKY } from '../../theme';

// Birdseye: the week at a glance (lifting days from a program plus the aerobic, nature and flexibility routine).
export default function RoutineCard({ routine, liftDays = [], weekStartDay = 'sunday', onOpen }) {
  if (!routine?.items?.length) {
    return (
      <button onClick={onOpen} style={{ color: LIME }} className="text-base font-bold py-1">Plan My Week</button>
    );
  }
  const order = weekStartDay === 'monday' ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  const today = new Date().getDay();
  const icons = (d) => [
    liftDays.includes(d) && { k: 'lift', Icon: Dumbbell, color: SKY },
    itemsOf(routine, 'aerobic').some((i) => i.day === d) && { k: 'aer', Icon: Activity, color: PLUM },
    itemsOf(routine, 'nature').some((i) => i.day === d) && { k: 'nat', Icon: Trees, color: LIME },
    itemsOf(routine, 'flexibility').some((i) => i.day === d) && { k: 'flx', Icon: PersonStanding, color: BRICK },
  ].filter(Boolean);
  return (
    <div style={{ background: INK_2, borderTop: `2px solid ${LIME}` }} className="rounded-lg px-4 py-2.5 text-center w-full">
      <div className="flex items-center justify-between mb-1.5">
        <span className="w-10" />
        <span style={{ color: PAPER }} className="text-base font-medium">Weekly Routine</span>
        <button onClick={onOpen} style={{ color: TEXT_SOFT }} className="text-sm underline w-10 text-right">Edit</button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {order.map((d) => (
          <button key={d} onClick={onOpen} style={{ background: d === today ? INK_3 : 'transparent', color: d === today ? PAPER : TEXT_SOFT }} className="rounded-md py-1.5 flex flex-col items-center gap-1 min-h-[3.4rem]" aria-label={`${DAY_NAMES[d]} routine`}>
            <span className="text-[12px] font-medium">{DAY_NAMES[d]}</span>
            <span className="flex flex-col items-center gap-0.5">
              {icons(d).map(({ k, Icon, color }) => <Icon key={k} size={12} color={color} />)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
