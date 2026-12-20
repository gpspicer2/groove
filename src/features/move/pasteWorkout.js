// "Paste a Workout": turns pasted text (a note, a text message, a coach's plan) into a list of exercises.
// One exercise per line. Understands "Bench Press 3x8", "3 x 8-12 Bench Press", "Squat - 4 sets of 5 @ 225 lb",
// "1. Row 3x10", "Plank 3x45s", bullets, and bare names. Lines it can't make sense of (headers like "Workout A") are
// returned as `skipped`, so nothing disappears quietly. Pure functions, no React.
import { findKnownMove, similarMoves, holdReps, EXERCISE_LIBRARY } from './exerciseLibrary.js';
import { titleCaseLive } from '../../lib/titleCase.js';

const MAX_LINES = 20;

// Gym shorthand people type: "DB Press", "BB Row", "OHP", "RDL".
const SHORT = { db: 'dumbbell', dbs: 'dumbbell', bb: 'barbell', kb: 'kettlebell', ohp: 'overhead press', rdl: 'romanian deadlift', sldl: 'single leg romanian deadlift' };
const expand = (s) => String(s || '').split(/(\s+)/).map((w) => SHORT[w.toLowerCase().replace(/[^a-z]/g, '')] || w).join('');
const stem = (w) => w.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '');
const words = (s) => String(s || '').split(/[\s\-/]+/).map(stem).filter(Boolean);

// Clean one line down to a name plus sets / reps (reps may be "8", "8-12" or a hold like "45s").
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };
// "three sets of eight to ten" -> "3 sets of 8-10" (only on lines that talk about sets or rounds)
function numberWords(line) {
  if (!/\b(?:sets?|rounds?)\b/i.test(line)) return line;
  const w = Object.keys(NUM).join('|');
  let out = line.replace(new RegExp(`\\b(twenty|thirty|forty|fifty)[- ](one|two|three|four|five|six|seven|eight|nine)\\b`, 'gi'), (_, a, b) => String(NUM[a.toLowerCase()] + NUM[b.toLowerCase()]));
  out = out.replace(new RegExp(`\\b(${w})\\b(?!-(?:arm|leg|hand|side))`, 'gi'), (m) => String(NUM[m.toLowerCase()]));
  return out.replace(/(\d+)\s+to\s+(\d+)/gi, '$1-$2');
}

export function parseLine(raw) {
  let line = String(raw || '').replace(/[\u2013\u2014]/g, '-').replace(/\t/g, ' ').trim();
  line = line.replace(/^\s*(?:[-*\u2022\u25CF]|\d+[.)])\s+/, '').trim();
  if (!line) return null;
  line = numberWords(line);
  let sets = null; let reps = null;
  // 3x8, 3 x 8-12, 3x45s, 4 sets of 5, 3 sets x 10 reps
  const m = line.match(/(\d+)\s*(?:x|\u00D7|(?:sets?|rounds?)\s*(?:of|x)?)\s*(\d+(?:\s*-\s*\d+)?)\s*(s\b|sec\w*|seconds?|reps?)?/i);
  if (m) {
    sets = Math.min(10, Math.max(1, Number(m[1])));
    reps = m[2].replace(/\s+/g, '');
    if (m[3] && /^s/i.test(m[3])) reps = `${reps}s`;
    line = line.replace(m[0], ' ');
  }
  // weight (kept out of the name; Groove suggests its own working weight)
  line = line.replace(/@?\s*\d+(?:\.\d+)?\s*(?:lbs?|pounds?|kg)\b/ig, ' ');
  line = line.replace(/\b(?:rpe|rir)\s*\d+(?:\.\d+)?/ig, ' ').replace(/\brest\s*\d+\s*\w*/ig, ' ');
  if (sets != null && line.includes(',')) line = line.split(',')[0]; // "Belt squat, start light" -> "Belt squat"
  const name = line.replace(/[()[\]:,;@|]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-.]+|[\s\-.]+$/g, '').trim();
  return { name, sets, reps };
}

// Find the library lift for a typed name: an exact match, else the nearest lift whose words all line up.
function matchLift(rawName) {
  const name = expand(rawName);
  const exact = findKnownMove(name);
  if (exact && exact.kind === 'lift') return { lib: exact, exact: true };
  const q = words(name);
  if (!q.length) return { lib: null };
  const cands = similarMoves(name, { limit: 4 });
  const near = cands.find((c) => {
    const t = words(c.name);
    return q.every((w) => t.some((x) => x === w || x.startsWith(w) || w.startsWith(x)));
  });
  return near ? { lib: { ...near, kind: 'lift' }, exact: false } : { lib: null, guess: cands[0] || null };
}

// Text in, plan out. Each entry is a ready-to-use resistance plan item plus `matched` / `typed` for the preview.
export function parseWorkout(text) {
  const lines = String(text || '').split(/\r?\n/);
  const out = [];
  const skipped = [];
  for (const raw of lines) {
    const p = parseLine(raw);
    if (!p || !p.name) continue;
    if (/^(?:workout|day|week|session|warm[\s-]?up|cool[\s-]?down|notes?|superset)\b/i.test(p.name) && p.sets == null) { skipped.push(raw.trim()); continue; }
    const { lib, guess } = matchLift(p.name);
    if (!lib && p.sets == null) { skipped.push(raw.trim()); continue; } // no match and no sets x reps: a header, not an exercise
    if (out.length >= MAX_LINES) { skipped.push(raw.trim()); continue; }
    if (lib) {
      const hold = holdReps(lib);
      const reps = p.reps ? (hold && !/s$/i.test(p.reps) ? `${p.reps}s` : p.reps) : lib.reps;
      out.push({ name: lib.name, muscleGroup: lib.muscleGroup, equipment: lib.equipment, type: 'resistance', supersetId: null, sets: p.sets ?? lib.sets ?? 3, reps: reps ?? '10-12', matched: true, typed: p.name });
    } else {
      out.push({ name: titleCaseLive(p.name), muscleGroup: guess?.muscleGroup || null, type: 'resistance', supersetId: null, sets: p.sets ?? 3, reps: p.reps || '10-12', matched: false, typed: p.name });
    }
  }
  // An unknown lift takes the muscle group most of the others share (it only drives the title and the warm-up).
  const counts = {};
  out.forEach((e) => { if (e.muscleGroup) counts[e.muscleGroup] = (counts[e.muscleGroup] || 0) + 1; });
  const common = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || Object.keys(EXERCISE_LIBRARY)[0];
  out.forEach((e) => { if (!e.muscleGroup) e.muscleGroup = common; });
  return { exercises: out, skipped };
}
