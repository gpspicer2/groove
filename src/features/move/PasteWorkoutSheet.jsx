import React, { useMemo, useState } from 'react';
import Portal from '../../Portal';
import { useSwipeDown, GRAB_BAR_CLASS } from '../../lib/swipeDown';
import { parseWorkout } from './pasteWorkout';
import { INK, INK_2, INK_3, PAPER, PAPER_DIM, TEXT_SOFT, SKY } from '../../theme';

// "Paste a Workout": drop in a workout written as text, see how Groove read it, then build it.
export default function PasteWorkoutSheet({ onBuild, onClose }) {
  // The draft is kept on the phone, so a stray swipe or tap outside never loses what was pasted.
  const [text, setText] = useState(() => { try { return localStorage.getItem('groove:pasteDraft') || ''; } catch { return ''; } });
  const edit = (v) => { setText(v); try { localStorage.setItem('groove:pasteDraft', v); } catch { /* ignore */ } };
  const build = (list) => { try { localStorage.removeItem('groove:pasteDraft'); } catch { /* ignore */ } onBuild(list); };
  const sheet = useSwipeDown(onClose);
  const { exercises, skipped } = useMemo(() => parseWorkout(text), [text]);
  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-end justify-center">
        <div style={{ background: 'rgba(0,0,0,0.5)' }} className="absolute inset-0" />
        <div ref={sheet.ref} {...sheet.handlers} style={{ background: INK_2, ...sheet.style }} className="relative w-full max-w-md rounded-t-xl px-4 pt-5 pb-6 max-h-[92vh] overflow-y-auto">
          <div style={{ background: TEXT_SOFT, opacity: 0.45 }} className={GRAB_BAR_CLASS} />
          <div style={{ color: PAPER }} className="text-base font-medium text-center">Paste a Workout</div>
          <div style={{ color: PAPER_DIM }} className="text-sm mt-1 mb-3 text-center">One exercise per line, like "Bench Press 3x8".</div>
          <textarea
            value={text}
            onChange={(e) => edit(e.target.value)}
            rows={6}
            data-no-sheet-drag
            placeholder={'Bench Press 3x8\nIncline DB Press 3x10-12\nLateral Raise 3x15\nPlank 3x45s'}
            style={{ background: INK_3, color: PAPER }}
            className="w-full rounded-md px-3 py-2.5 text-base outline-none resize-none mb-3 overflow-y-auto"
          />
          {exercises.length > 0 && (
            <div className="mb-3">
              {exercises.map((e, i) => (
                <div key={i} style={{ borderBottom: `1px solid ${INK_3}` }} className="flex items-baseline justify-between gap-3 py-1.5">
                  <div className="min-w-0">
                    <span style={{ color: PAPER }} className="text-sm font-medium">{e.name}</span>
                    {!e.matched && <span style={{ color: TEXT_SOFT }} className="text-xs"> · Custom</span>}
                  </div>
                  <span style={{ color: SKY }} className="text-sm shrink-0">{e.sets}×{e.reps}</span>
                </div>
              ))}
            </div>
          )}
          {skipped.length > 0 && (
            <div style={{ color: TEXT_SOFT }} className="text-[13px] mb-3">Skipped: {skipped.slice(0, 4).join(', ')}{skipped.length > 4 ? ` +${skipped.length - 4}` : ''}</div>
          )}
          <button
            onClick={() => build(exercises)}
            disabled={exercises.length === 0}
            style={{ background: exercises.length ? SKY : INK_3, color: exercises.length ? INK : TEXT_SOFT }}
            className="w-full rounded-md py-3 text-sm font-medium"
          >
            {exercises.length ? `Build It · ${exercises.length} Exercise${exercises.length === 1 ? '' : 's'}` : 'Paste Something to Start'}
          </button>
          <div className="flex justify-between">
            {text && <button onClick={() => edit('')} style={{ color: TEXT_SOFT }} className="text-sm py-2 mt-1 underline">Clear Text</button>}
            <button onClick={onClose} style={{ color: TEXT_SOFT }} className="text-sm py-2 mt-1 ml-auto">Cancel</button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
