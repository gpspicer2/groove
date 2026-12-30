import { estimateKcal } from '../../lib/calories';
import RevealPills from '../../lib/RevealPills';
import { useSingleOpenRow } from '../../lib/useSingleOpenRow';
import React, { useState, useEffect, useCallback, useRef, Fragment } from 'react';
import { revealSoon } from '../../lib/reveal';
import { useSwipeDown, GRAB_BAR_CLASS } from '../../lib/swipeDown';
import { useKeyboardLift } from '../../lib/keyboardLift';
import { useArmed } from '../../lib/useArmed';
import { Timer, RotateCcw, Plus, X, Check, Replace, ChevronDown, ChevronUp, Trash2, Link2, GripVertical, SlidersHorizontal, Info, Activity, Dumbbell, PersonStanding, MoreHorizontal, Play, TrendingUp } from '../../lib/icons';
import { supabase } from '../../lib/supabaseClient';
import Portal from '../../Portal';
import ExperienceSheet from '../experience/ExperienceSheet';
import FirstTimeHint from '../onboarding/FirstTimeHint';
import SwipeHint from '../../SwipeHint';
import { titleCaseWords } from '../../lib/text';
import IntensityGuideModal from '../../IntensityGuideModal';
import { useAuth } from '../../auth/AuthContext';
import { logMeasurement } from '../../lib/measurements';
import Trends from '../birdseye/Trends';
import { getAutoStartRestTimer } from '../../restPreference';
import { INK, INK_2, INK_3, PAPER, PAPER_DIM, TEXT_SOFT, SKY, LIME, BRICK, AMBER, VIOLET, MOSS, ON_AMBER, PLUM } from '../../theme';
import { fetchAllSets } from '../../lib/pagedSets';
import { workoutTitle, shortWorkoutTitle, plural, modeLabel, MODE_EMOJI, STYLE_EMOJI, MUSCLE_GROUPS, EXERCISE_LIBRARY, FLEXIBILITY_LIBRARY, FLEXIBILITY_ACTIVITIES, MOVEMENT_MODES, AEROBIC_ACTIVITIES_QUICK, LIFESTYLE_ACTIVITIES, TRAINING_STYLES, STYLE_CONFIG, LOCATION_EQUIPMENT, WORKOUT_LOCATIONS, locationEmojis, filterByLocation, generateWorkout, holdReps, repsFor, isCompound, LEGS_BUNDLE, ARMS_BUNDLE, generateFlexibilityPlan, generateFoamRollPlan, generateFoamRollsForGroups, findKnownMove, similarMoves, variationFor, beginnerAvoid, STARTER_SESSION, generateCooldown, BALANCE_ACTIVITIES, generateDynamicWarmup, suggestNextWeight, BODY_AREAS, avoidForAreas, areaLabel, liftFamily, DYNAMIC_WARMUP_LIBRARY, DRILL_INFO, plateAlias } from './exerciseLibrary';
import CheckInSheet from './CheckInSheet';
import ReadinessSheet from './ReadinessSheet';
import PasteWorkoutSheet from './PasteWorkoutSheet';
import { useInjuries, activeInjuries } from '../injury/injuries';
import StravaMark, { STRAVA_ORANGE } from '../strava/StravaMark';
import { notifyFeltOff } from '../../lib/push';
import { setOneRms, oneRmFor, targetLoad } from './oneRm';
import { recentlyTrained } from './muscles';
import { MuscleGroupPicker, ActivityPicker } from './MovementTypePicker';
import { DEFAULT_PLAN_MINUTES, PLAN_MINUTE_OPTIONS } from '../plan/plan';
import { predictedMaxHR, computeHrZones } from '../../lib/heartRate';
import { titleCaseLive } from '../../lib/titleCase';
import { dayLabel } from '../../lib/dayLabel';
import { useProgram, useProgramLifted } from '../program/useProgram';
import ProgramSheet from '../program/ProgramSheet';
import { guideFor } from './exerciseGuides';
import { unlockAudio, doubleBeep, keepAwake } from '../../lib/beep';
import { flexSuggestion, flexSession } from '../program/flex';
import { startOfWeek } from '../../lib/week';
import { MoveProgramCard, MoveProgramLink, useProgramWeek, useHr } from '../program/ProgramCards';
import { programTitle, zoneText, intervalLine, skipDeloadSession, buildTwinByName } from '../program/programs';
import { useExperience } from '../experience/useExperience';
import { blockedByExperience, knowsLift, lovedLifts } from '../experience/movements';

// Whether a workout was started as a clean slate (remembered on this device).
// The reps to carry over when one lift takes another's place. A hold (Plank, Wall Sit: "30-45s", logged by seconds) must
// not pass its time target to a normal lift (a chin-up asking for 30 seconds), nor a rep range to a hold.
function repsAfterSwap(name, oldReps, style) {
  const lib = Object.values(EXERCISE_LIBRARY).flat().find((e) => e.name === name);
  const newHold = holdReps(lib);
  if (newHold) return newHold;
  if (holdReps({ reps: oldReps })) return STYLE_CONFIG[style]?.reps ? repsFor(name, STYLE_CONFIG[style].reps) : (lib?.reps || '8-12');
  return oldReps;
}

// The muscle areas a workout actually trained, from its logged lifts, biggest share first (Legs and Arms count as one area
// each). Null when no lifts were logged.
function areasFromSets(list) {
  const done = list.filter((x) => x.movementType !== 'aerobic' && x.movementType !== 'flexibility' && x.muscleGroup && x.muscleGroup !== 'Warm-up' && x.muscleGroup !== 'Cardio');
  if (done.length === 0) return null;
  const areaOf = (g) => (LEGS_BUNDLE.includes(g) ? 'Legs' : ARMS_BUNDLE.includes(g) ? 'Arms' : g);
  const per = new Map();
  done.forEach((x) => { const a = areaOf(x.muscleGroup); if (!per.has(a)) per.set(a, new Set()); per.get(a).add(x.exerciseName); });
  return [...per.keys()].sort((a, b) => per.get(b).size - per.get(a).size);
}

function isPastedWorkout(id) {
  try { return Boolean(id) && localStorage.getItem(`groove:pasted:${id}`) === '1'; } catch { return false; }
}

function isCleanSlateWorkout(id) {
  try { return Boolean(id) && localStorage.getItem(`groove:cleanSlate:${id}`) === '1'; } catch { return false; }
}

function formatMoneyLikeWeight(w) {
  if (w == null || w === '') return null;
  return `${w} lb`;
}

function mapWorkout(row) {
  return {
    id: row.id,
    muscleGroups: row.muscle_groups || [],
    activities: row.activities || [],
    movementMode: row.movement_mode || null,
    style: row.style || null,
    location: row.location || null,
    programId: row.program_id || null,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    deletedAt: row.deleted_at || null,
    plan: row.plan || [],
    fromStrava: String(row.external_id || '').startsWith('strava:'),
    stravaTitle: ((row.plan || []).find((e) => e && e.kind === 'strava') || {}).title || '',
  };
}

function daysBetween(a, b) {
  return Math.round((a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24));
}

const LIVE_BACKUP_KEY = 'groove:liveBackup';
// A checked-off exercise reads green (a soft tint of the Birdseye green).
const DONE_BG = `color-mix(in srgb, ${LIME} 28%, ${INK_2})`;
const BARBELL_MIN_LB = 45;
const EZ_BAR_LB = 20;

// The aerobic piece that opens a resistance session starts unnamed so the
// client picks their own activity (treadmill, bike, jump rope...) instead
// of every workout assuming a treadmill.
const WARMUP_AEROBIC_PLACEHOLDER = 'Aerobic Warm-up';
// "More of Legs" means the whole lower body: add its specific muscles so the day gets a squat, a hinge, a quad, a hamstring and a glute lift.
const expandMore = (arr) => { const m = arr || []; return m.includes('Legs') ? [...new Set([...m, 'Quadriceps', 'Hamstrings', 'Glutes'])] : m; };
// Names that are flexibility work even when typed into the resistance form.
// A bare "Foam Rolling" (optionally with a region) rather than one specific roll.
const FOAM_INTENT_RE = /^foam\s*roll(?:er|ing|s)?(?:\s*\(?\s*(upper|lower|full)\s*body\s*\)?)?$/i;
const FLEX_NAME_RE = /stretch|yoga|pilates|foam roll|mobility|tai chi|balance training/i;
// Same, minus yoga: yoga logged from an aerobic list keeps counting as aerobic too.
const FLEX_ONLY_RE = /stretch|pilates|foam roll|mobility|tai chi|balance training/i;

function mapSet(row0) {
  // Old "Plate-Loaded X" sets are read as X with the Plate-Loaded tag, so history carries over.
  const alias = plateAlias(row0.exercise_name);
  const row = alias ? { ...row0, exercise_name: alias.name, distance: [row0.distance, 'Plate-Loaded'].filter(Boolean).join(' · ') } : row0;
  return {
    id: row.id,
    workoutId: row.workout_id,
    exerciseName: row.exercise_name,
    muscleGroup: row.muscle_group,
    setNumber: row.set_number,
    // A warm-up set is saved as set 0 (no database change needed); it never counts as a working set.
    isWarmup: row.set_number === 0 && (row.movement_type || 'resistance') === 'resistance',
    weight: row.weight != null ? Number(row.weight) : null,
    reps: row.reps != null ? Number(row.reps) : null,
    movementType: row.movement_type || 'resistance',
    isBodyweight: Boolean(row.is_bodyweight),
    durationSeconds: row.duration_seconds != null ? Number(row.duration_seconds) : null,
    distance: row.distance || null,
    lightMinutes: row.light_minutes != null ? Number(row.light_minutes) : null,
    moderateMinutes: row.moderate_minutes != null ? Number(row.moderate_minutes) : null,
    vigorousMinutes: row.vigorous_minutes != null ? Number(row.vigorous_minutes) : null,
  };
}

function isSameDay(iso) {
  return !iso || new Date(iso).toDateString() === new Date().toDateString();
}

// "3 exercises · 5 sets" for lifting; "30 min · 3 mi" for cardio-only
// sessions, where "1 set" means nothing to anyone.
function workoutSummary(allSets, allExerciseCount) {
  // The dynamic warm-up counts toward flexibility but isn't a lift or a set.
  const workoutSets = allSets.filter((s) => s.muscleGroup !== 'Warm-up');
  const exerciseCount = allSets.length === workoutSets.length ? allExerciseCount : new Set(workoutSets.map((s) => s.exerciseName)).size;
  if (workoutSets.length === 0 && allSets.length > 0) return 'Dynamic warm-up';
  const nonAerobic = workoutSets.filter((s) => s.movementType !== 'aerobic');
  if (workoutSets.length > 0 && nonAerobic.length === 0) {
    const minutes = workoutSets.reduce((m, s) => m + (s.lightMinutes || 0) + (s.moderateMinutes || 0) + (s.vigorousMinutes || 0), 0)
      || Math.round(workoutSets.reduce((m, s) => m + (s.durationSeconds || 0), 0) / 60);
    const distances = workoutSets.map((s) => s.distance).filter(Boolean);
    return [minutes > 0 && `${minutes} min`, ...distances].filter(Boolean).join(' · ') || (exerciseCount === 1 ? '1 activity' : `${exerciseCount} activities`);
  }
  return `${plural(exerciseCount, 'exercise')} · ${plural(workoutSets.filter((s) => !s.isWarmup).length, 'set')}`;
}

function totalWeightLifted(workoutSets) {
  return workoutSets
    .filter((s) => s.movementType === 'resistance' && !s.isWarmup)
    .reduce((sum, s) => sum + (s.weight || 0) * (s.reps || 0), 0);
}

// A short title for a history row: at most two items, then "+N" (the full title shows when opened).
// A flexibility session reads as what you did (Yoga), not every muscle stretched.
function historyTitle(w) {
  const base = w.movementMode === 'Flexibility' && (w.activities || []).length > 0
    ? workoutTitle([], w.activities)
    : workoutTitle(w.muscleGroups, w.activities);
  return shortWorkoutTitle(base);
}

// Which kinds of movement a history entry holds, for its "bullet" icons (like the Birdseye calendar).
function historyKinds(w, workoutSets) {
  const t = new Set(workoutSets.map((x) => x.movementType));
  const mode = w.movementMode;
  const resistance = mode === 'Resistance' || mode === 'Combined' || t.has('resistance');
  const aerobic = mode === 'Aerobic' || mode === 'Combined' || t.has('aerobic') || (mode !== 'Flexibility' && mode !== 'Resistance' && (w.activities || []).length > 0);
  const flexibility = mode === 'Flexibility' || t.has('flexibility');
  return [
    aerobic && { key: 'a', Icon: Activity, color: PLUM, label: 'Aerobic' },
    resistance && { key: 'r', Icon: Dumbbell, color: SKY, label: 'Resistance' },
    flexibility && { key: 'f', Icon: PersonStanding, color: BRICK, label: 'Flexibility' },
  ].filter(Boolean);
}

function formatDuration(seconds) {
  if (seconds == null) return null;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// A logged aerobic set's intensity breakdown, e.g. "20m moderate, 10m
// vigorous" — falls back to the old total-duration display for sets
// logged before the light/moderate/vigorous split existed.
function formatIntensityMinutes(s) {
  // Stretching is just "how long" (no intensity), so it reads "10m", not "10m light".
  if (s.movementType === 'flexibility' && s.lightMinutes && !s.moderateMinutes && !s.vigorousMinutes && !/yoga/i.test(s.exerciseName || '')) return `${s.lightMinutes}m`;
  const parts = [];
  if (s.lightMinutes) parts.push(`${s.lightMinutes}m light`);
  if (s.moderateMinutes) parts.push(`${s.moderateMinutes}m moderate`);
  if (s.vigorousMinutes) parts.push(`${s.vigorousMinutes}m vigorous`);
  if (parts.length > 0) return parts.join(', ');
  return formatDuration(s.durationSeconds) || '—';
}

// A tap-to-step minute count instead of a text field that summons the
// keyboard — quicker for the common case of a short cardio burst
// between resistance sets (a couple of taps to "2 min", not typing).
// Plain typed number, not a stepper — feedback said the +/- arrows were
// annoying for something that's often a specific known number (a timer
// readout, a watch's screen) rather than a small count worth tapping up.
function LabeledMinutesInput({ label, value, onChange }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span style={{ color: TEXT_SOFT }} className="text-[12px]">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="0"
        style={{ background: INK_3, color: PAPER, fontFamily: 'Outfit, sans-serif' }}
        className="w-14 h-9 rounded-md text-center text-base font-semibold outline-none"
      />
    </div>
  );
}

// RPE + talk-test description for each intensity, plus this client's own
// The Light/Moderate/Vigorous minute inputs shared by every aerobic
// logging form, plus a "Not sure?" link into the intensity guide —
// kept in one place so it's identical everywhere it appears.
function IntensityMinutesGroup({ light, setLight, moderate, setModerate, vigorous, setVigorous, hrZones }) {
  const [showGuide, setShowGuide] = useState(false);
  return (
    <>
      <div className="flex items-end justify-center gap-2 mb-2">
        <LabeledMinutesInput label="Light" value={light} onChange={setLight} />
        <LabeledMinutesInput label="Moderate" value={moderate} onChange={setModerate} />
        <LabeledMinutesInput label="Vigorous" value={vigorous} onChange={setVigorous} />
        <button onClick={() => setShowGuide(true)} style={{ color: SKY }} className="text-[13px] underline underline-offset-2 whitespace-nowrap pb-2 pl-1">
          Not sure?
        </button>
      </div>
      {showGuide && <IntensityGuideModal onClose={() => setShowGuide(false)} hrZones={hrZones} />}
    </>
  );
}

// Groups planExercises into render units: pairs sharing a supersetId
// become one unit, everything else stands alone. Superset members are
// always kept adjacent by the functions that build/edit the plan.
function groupPlan(exercises) {
  const groups = [];
  let i = 0;
  while (i < exercises.length) {
    const ex = exercises[i];
    if (ex.supersetId && exercises[i + 1]?.supersetId === ex.supersetId) {
      groups.push([{ ...ex, index: i }, { ...exercises[i + 1], index: i + 1 }]);
      i += 2;
    } else {
      groups.push([{ ...ex, index: i }]);
      i += 1;
    }
  }
  return groups;
}

// A group is "aerobic" if it's a single aerobic or flexibility-activity
// exercise — those already carry their own compact "+" to log another
// cardio burst right after them, so a standalone insertion row directly
// touching one is redundant.
function isAerobicGroup(group) {
  return group.length === 1 && (group[0].type === 'aerobic' || group[0].type === 'flexibility-activity');
}

// After a removal, drop any leftover lone supersetId so a former pair
// doesn't render as an orphaned "superset" of one.
function cleanupSupersets(exercises) {
  const counts = {};
  exercises.forEach((e) => { if (e.supersetId) counts[e.supersetId] = (counts[e.supersetId] || 0) + 1; });
  return exercises.map((e) => (e.supersetId && counts[e.supersetId] < 2 ? { ...e, supersetId: null } : e));
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

// Local calendar date as YYYY-MM-DD — new Date().toISOString() gives the
// UTC date instead, which can silently land on the wrong day depending
// on time zone and time of day.
function todayLocalISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Starting, finishing, or discarding a workout swaps the whole view out
// from under wherever the page happened to be scrolled — without this
// it can land mid-scroll (e.g. still scrolled down from the exercise
// list you were just looking at), which reads as broken.
function scrollAppToTop() {
  requestAnimationFrame(() => {
    document.getElementById('app-scroll')?.scrollTo({ top: 0, behavior: 'auto' });
  });
}

// History starts short and reveals a few more workouts per "Show More".
const HISTORY_FIRST_PAGE = 3;
const HISTORY_PAGE = 5;

export default function MoveTab({ onJournalAfterWorkout, deepLinkWorkoutId, onConsumeDeepLink, logDate, onConsumeLogDate, planRequest, onConsumePlanRequest, onPlanSaved, onActiveWorkoutChange, programRequest, onConsumeProgramRequest }) {
  const { user, profile, updateProfile } = useAuth();
  const hrZones = computeHrZones(
    profile?.resting_hr_bpm != null ? Number(profile.resting_hr_bpm) : null,
    profile?.max_hr_bpm != null ? Number(profile.max_hr_bpm) : predictedMaxHR(profile?.age != null ? Number(profile.age) : null)
  );
  const [workouts, setWorkouts] = useState([]);
  const [sets, setSets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 0 }); // exercises complete, shown under the tabs
  const [selectedLocation, setSelectedLocation] = useState('At the Gym');
  const [selectedDate, setSelectedDate] = useState(todayLocalISO);
  const [movementMode, setMovementMode] = useState('');
  const [combinedActivity, setCombinedActivity] = useState(''); // '' = choose each time
  const [combinedLayout, setCombinedLayout] = useState(''); // 'serial' | 'integrated-exercises' | 'integrated-sets'
  const [selectedGroups, setSelectedGroups] = useState([]);
  const [selectedActivities, setSelectedActivities] = useState([]);
  const [selectedFlexActivities, setSelectedFlexActivities] = useState([]);
  const [foamRegion, setFoamRegion] = useState('Full Body'); // asked once Foam Rolling is picked
  const [selectedStyle, setSelectedStyle] = useState('');
  // Skips generateWorkout()'s suggested exercise picks in favor of an
  // empty plan the client builds themselves via "Add to Workout".
  const [cleanSlate, setCleanSlate] = useState(false);
  // Planning a future workout reuses this same start flow; the button saves
  // a plan instead of starting. startingPlan is a plan being carried out today.
  const [planning, setPlanning] = useState(null); // { id|null, date }
  const [startingPlan, setStartingPlan] = useState(null); // { id, title }
  const [planMinutes, setPlanMinutes] = useState(DEFAULT_PLAN_MINUTES); // planned aerobic minutes
  const [activeWorkoutId, setActiveWorkoutId] = useState(null);
  const [planExercises, setPlanExercises] = useState([]);
  const [expandedHistoryId, setExpandedHistoryId] = useState(null);
  // Opening a past workout scrolls it into view.
  useEffect(() => { if (expandedHistoryId) revealSoon(document.getElementById(`history-${expandedHistoryId}`)); }, [expandedHistoryId]);
  // Extra space under History while a workout opened from the calendar is
  // expanded, so the page can scroll far enough to put it at the very top.
  const [scrollPad, setScrollPad] = useState(false);
  useEffect(() => { if (expandedHistoryId == null) setScrollPad(false); }, [expandedHistoryId]);
  const [editingHistoryId, setEditingHistoryId] = useState(null);
  const setArm = useArmed();
  const [historyShown, setHistoryShown] = useState(HISTORY_FIRST_PAGE);
  const [addingAerobicToId, setAddingAerobicToId] = useState(null);
  const [addingExerciseToId, setAddingExerciseToId] = useState(null);
  const [checkInWorkoutId, setCheckInWorkoutId] = useState(null);
  const [bodyweight, setBodyweight] = useState(null);
  useEffect(() => {
    const on = (e) => { if (Number(e.detail) > 0) setBodyweight(Number(e.detail)); };
    window.addEventListener('groove:bodyweightChanged', on);
    return () => window.removeEventListener('groove:bodyweightChanged', on);
  }, []);
  const [assignedProgram, setAssignedProgram] = useState(null); // { id, name, exercises: [...] }
  // Self-guided training program (goal + days a week), and the session being started from it.
  const { program, save: saveProgram } = useProgram(user?.id);
  const [showProgramSheet, setShowProgramSheet] = useState(false);
  const [programSession, setProgramSession] = useState(null);
  const [aerobicSession, setAerobicSession] = useState(null); // a program cardio session being set up (weight loss)
  const [autoStart, setAutoStart] = useState(false);
  const [quickLog, setQuickLog] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false); // the "Paste a Workout" sheet
  const [pastedPlan, setPastedPlan] = useState(null); // exercises read from pasted text, used instead of a suggestion
  const [pasteGo, setPasteGo] = useState(false);
  // "How's your body today?" asked before a suggested lifting workout; the answer shapes the picks.
  const { injuries: allInjuries } = useInjuries(user?.id);
  const injuries = activeInjuries(allInjuries);
  const [starterGone, setStarterGone] = useState(() => { try { return localStorage.getItem('groove:starterDismissed') === '1'; } catch { return false; } });
  const [readiness, setReadiness] = useState(null); // { areas: [...], tired }
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [wishes, setWishes] = useState(null); // { more: [muscles], gear } from "What do you want more of?" before a suggested workout
  const [wishesOpen, setWishesOpen] = useState(false);

  // Custom activities live in one list; flexibility ones carry a "flex:" prefix so they only show in the flexibility picker
  // (and everyday ones never show up there).
  const allCustom = profile?.custom_activities || [];
  const customActivities = allCustom.filter((a) => !a.startsWith('flex:'));
  const customFlexActivities = allCustom.filter((a) => a.startsWith('flex:')).map((a) => a.slice(5));

  const loadData = useCallback(async () => {
    // Only this person's own workouts: the coach login is allowed to read every member's, which used to leak their
    // workouts (and unfinished ones, which reopened as if they were the coach's own) into Move.
    if (!user?.id) return;
    const [workoutRes, setRes, profileRes, programRes] = await Promise.all([
      supabase.from('workouts').select('*').eq('user_id', user.id).order('started_at', { ascending: false }),
      fetchAllSets(user.id),
      user ? supabase.from('profiles').select('bodyweight_lb').eq('id', user.id).maybeSingle() : Promise.resolve({ data: null }),
      user ? supabase.from('programs').select('id, name').eq('client_id', user.id).order('created_at', { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    if (workoutRes.error || setRes.error) {
      setLoadError("Couldn't load your workouts. Try refreshing the page.");
      return;
    }
    setWorkouts(workoutRes.data.map(mapWorkout));
    setSets([...setRes.data].sort((a, b) => (a.set_number ?? 0) - (b.set_number ?? 0)).map(mapSet));
    setBodyweight(profileRes.data?.bodyweight_lb != null ? Number(profileRes.data.bodyweight_lb) : null);
    if (user) {
      const rmRes = await supabase.from('estimated_1rms').select('exercise_name, estimated_1rm_lb').eq('user_id', user.id).order('created_at', { ascending: false });
      if (!rmRes.error) setOneRms(rmRes.data);
    }

    if (programRes.data) {
      const { data: exerciseRows } = await supabase
        .from('program_exercises')
        .select('*')
        .eq('program_id', programRes.data.id)
        .order('order_index', { ascending: true });
      setAssignedProgram({
        id: programRes.data.id,
        name: programRes.data.name,
        exercises: (exerciseRows || []).map((r) => ({
          name: r.exercise_name,
          muscleGroup: r.muscle_group,
          sets: r.target_sets,
          reps: r.target_reps,
          type: 'resistance',
          supersetId: null,
        })),
      });
    } else {
      setAssignedProgram(null);
    }
  }, [user]);

  useEffect(() => {
    (async () => {
      await loadData();
      setLoading(false);
    })();
  }, [loadData]);
  // Strava brought in new workouts: reload (not while a workout is open here).
  const activeIdRef = useRef(null);
  useEffect(() => {
    const f = () => { if (!activeIdRef.current) loadData(); };
    window.addEventListener('groove:workoutsChanged', f);
    return () => window.removeEventListener('groove:workoutsChanged', f);
  }, [loadData]);

  // Resume any workout left in progress (completed_at still null) after a
  // reload, app switch, or crash — otherwise its row and logged sets stay
  // in the database (still counted by Birdseye) with no way to reach it
  // from Move, since activeWorkoutId/planExercises are plain React state
  // that resets to empty on every mount.
  useEffect(() => {
    if (loading || activeWorkoutId) return;
    // Only the newest unfinished workout comes back, and a stray empty one from days ago doesn't (those used to pile up and
    // reopen one after another every time a workout was cancelled).
    const dayAgo = Date.now() - 24 * 3600 * 1000;
    const inProgress = workouts
      .filter((w) => !w.completedAt && !w.deletedAt && (new Date(w.startedAt).getTime() >= dayAgo || sets.some((x) => x.workoutId === w.id)))
      .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))[0];
    if (!inProgress) return;
    setActiveWorkoutId(inProgress.id);
    setPlanExercises(inProgress.plan || []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, workouts]);

  // One-time tidy per app open: a finished lifting workout from the last two weeks whose title still lists a muscle area that
  // has no logged lifts (planned or ticked, then dropped) gets re-titled from what was actually done.
  const retitled = useRef(false);
  useEffect(() => {
    if (loading || retitled.current || sets.length === 0) return;
    retitled.current = true;
    const since = Date.now() - 14 * 864e5;
    workouts.filter((w) => w.completedAt && !w.deletedAt && !w.fromStrava && w.movementMode !== 'Flexibility' && w.movementMode !== 'Aerobic' && new Date(w.startedAt).getTime() >= since).forEach((w) => {
      const trained = areasFromSets(sets.filter((x) => x.workoutId === w.id));
      if (!trained) return;
      const areaOf = (g) => (LEGS_BUNDLE.includes(g) ? 'Legs' : ARMS_BUNDLE.includes(g) ? 'Arms' : g);
      const listed = w.muscleGroups.map(areaOf);
      if (listed.every((g) => trained.includes(g)) && trained.every((g) => listed.includes(g))) return;
      supabase.from('workouts').update({ muscle_groups: trained }).eq('id', w.id).then(({ error }) => {
        if (!error) setWorkouts((prev) => prev.map((x) => (x.id === w.id ? { ...x, muscleGroups: trained } : x)));
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, workouts, sets]);

  const activeWorkout = workouts.find((w) => w.id === activeWorkoutId) || null;
  activeIdRef.current = activeWorkoutId;
  const completedWorkouts = workouts.filter((w) => w.completedAt && !w.deletedAt);
  const programLifted = useProgramLifted(user?.id, program, `${completedWorkouts.length}-${sets.length}`);
  const hrNow = useHr(program);
  const experience = useExperience(user?.id);
  const [showGymSheet, setShowGymSheet] = useState(false);
  const programWeek = useProgramWeek(user?.id, program, true, `${workouts.length}-${completedWorkouts.length}-${sets.length}`, profile?.week_start_day || 'sunday');

  // Safety net against a lost live workout: keep a local copy of the plan
  // while one is active. If the workout later vanishes from the database
  // (and wasn't finished or discarded on purpose), offer to restore it.
  const [lostBackup, setLostBackup] = useState(null);
  useEffect(() => {
    if (!activeWorkout) return;
    try {
      localStorage.setItem(LIVE_BACKUP_KEY, JSON.stringify({
        id: activeWorkout.id,
        savedAt: Date.now(),
        meta: {
          muscle_groups: activeWorkout.muscleGroups,
          activities: activeWorkout.activities,
          movement_mode: activeWorkout.movementMode,
          style: activeWorkout.style,
          location: activeWorkout.location,
          started_at: activeWorkout.startedAt,
        },
        plan: planExercises,
      }));
    } catch { /* storage blocked */ }
  }, [activeWorkout, planExercises, sets.length]); // logging a set also refreshes the stamp that sends a fresh open to Move
  useEffect(() => {
    if (loading || activeWorkoutId) { setLostBackup(null); return; }
    try {
      const raw = localStorage.getItem(LIVE_BACKUP_KEY);
      if (!raw) { setLostBackup(null); return; }
      const b = JSON.parse(raw);
      const tooOld = Date.now() - b.savedAt > 48 * 3600 * 1000;
      const stillThere = workouts.some((w) => w.id === b.id);
      setLostBackup(!tooOld && !stillThere && b.plan?.length ? b : null);
    } catch { setLostBackup(null); }
  }, [loading, workouts, activeWorkoutId]);

  async function restoreLostWorkout() {
    const b = lostBackup;
    if (!b) return;
    const { data, error } = await supabase.from('workouts').insert({ ...b.meta, plan: b.plan }).select().single();
    if (error) { setLoadError(error.message); return; }
    try { localStorage.removeItem(LIVE_BACKUP_KEY); } catch { /* */ }
    setLostBackup(null);
    setWorkouts((prev) => [mapWorkout(data), ...prev]);
    setPlanExercises(b.plan);
    setActiveWorkoutId(data.id);
  }
  function dismissLostWorkout() {
    try { localStorage.removeItem(LIVE_BACKUP_KEY); } catch { /* */ }
    setLostBackup(null);
  }

  // Reports up to ClientApp so the shared header (outside this tab's own
  // tree) can swap to "Moving" and show a running weight tally while a
  // workout is in progress here.
  useEffect(() => {
    if (!onActiveWorkoutChange) return;
    if (!activeWorkout) {
      onActiveWorkoutChange(null);
      return;
    }
    const totalWeight = Math.round(totalWeightLifted(sets.filter((s) => s.workoutId === activeWorkout.id)));
    const kcal = estimateKcal(sets.filter((s) => s.workoutId === activeWorkout.id), bodyweight);
    // A clean slate has no plan to measure against (you add movements as you go), so no progress bar.
    onActiveWorkoutChange({ totalWeight, kcal, done: progress.done, total: isCleanSlateWorkout(activeWorkout?.id) ? 0 : progress.total });
  }, [activeWorkout, sets, onActiveWorkoutChange, bodyweight, progress]);

  // Keep the active workout's plan mirrored to the database as it's
  // edited (exercises added/removed/reordered, supersets formed) so the
  // resume effect above always has an up-to-date plan to rebuild from.
  useEffect(() => {
    if (!activeWorkoutId) return;
    const t = setTimeout(() => {
      supabase.from('workouts').update({ plan: planExercises }).eq('id', activeWorkoutId).then(({ error }) => {
        if (error) setLoadError(error.message);
      });
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkoutId, planExercises]);

  // Planning (or starting) a planned workout from Birdseye's calendar.
  useEffect(() => {
    if (!planRequest) return;
    const { mode, plan, date } = planRequest;
    const d = plan?.details;
    setSelectedLocation(d?.location || '');
    setMovementMode(d?.mode || '');
    setSelectedGroups(d?.groups || []);
    setSelectedActivities(d?.activities || []);
    setSelectedFlexActivities(d?.flexActivities || []);
    setFoamRegion(d?.foamRegion || 'Full Body');
    setSelectedStyle(d?.style || '');
    setCombinedLayout(d?.combinedLayout || '');
    setCombinedActivity(d?.combinedActivity || '');
    setPlanMinutes(Number(d?.minutes) || DEFAULT_PLAN_MINUTES);
    setCleanSlate(false);
    if (mode === 'plan') {
      setStartingPlan(null);
      setPlanning({ id: plan?.id || null, date });
      setSelectedDate(date);
    } else {
      setPlanning(null);
      setStartingPlan({ id: plan.id, title: plan.title });
      // A missed plan is logged on the day it was planned for.
      setSelectedDate(date && date < todayLocalISO() ? date : todayLocalISO());
    }
    scrollAppToTop();
    onConsumePlanRequest && onConsumePlanRequest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planRequest]);

  // Starting a session from a program (here in Move or from Birdseye): fill in
  // the choices, and for a lifting session begin right away.
  // "New to lifting? Start here": a gentle full-body session (simple moves, 2 light sets of 10-12), built in one tap.
  function beginStarter(location) {
    setPlanning(null);
    setStartingPlan(null);
    setSelectedDate(todayLocalISO());
    setCleanSlate(false);
    setSelectedLocation(location);
    setMovementMode('Resistance');
    setSelectedGroups(STARTER_SESSION.groups);
    setSelectedStyle(STARTER_SESSION.style);
    setProgramSession({ ...STARTER_SESSION });
    setAutoStart(true);
    scrollAppToTop();
  }
  // "Paste a Workout": a workout written as text becomes a lifting workout with those exercises, sets and reps, no suggestion step.
  function beginPasted(exercises) {
    const list = exercises.map(({ matched, typed, ...ex }) => ex); // eslint-disable-line no-unused-vars
    if (list.length === 0) return;
    setPasteOpen(false);
    setPlanning(null);
    setStartingPlan(null);
    setSelectedDate(todayLocalISO());
    setCleanSlate(false);
    if (!selectedLocation) setSelectedLocation('At the Gym');
    setMovementMode('Resistance');
    setSelectedGroups([...new Set(list.map((e) => e.muscleGroup))]);
    setSelectedStyle('Hypertrophy');
    setProgramSession(null);
    setAerobicSession(null);
    setPastedPlan(list);
    setPasteGo(true);
    scrollAppToTop();
  }
  useEffect(() => {
    if (!pasteGo || loading) return;
    if (activeWorkoutId) { setPasteGo(false); setPastedPlan(null); return; }
    if (pastedPlan && movementMode === 'Resistance' && selectedStyle && selectedGroups.length > 0 && selectedLocation) {
      setPasteGo(false);
      startWorkout();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasteGo, loading, pastedPlan, movementMode, selectedStyle, selectedGroups, selectedLocation]);
  // "Quick Log": one tap on a usual cardio activity (a walk, a run) starts the workout with it already chosen, so the next thing
  // you see is the minutes box. Walking, running, cycling and hiking default to The Great Outdoors; anything else keeps the place
  // already chosen.
  const OUTDOOR_ACTIVITY_RE = /walk|jog|run|cycl|bik|hik/i;
  function beginQuickAerobic(name) {
    setPlanning(null);
    setStartingPlan(null);
    setSelectedDate(todayLocalISO());
    setCleanSlate(false);
    if (OUTDOOR_ACTIVITY_RE.test(name)) setSelectedLocation('The Great Outdoors');
    else if (!selectedLocation) setSelectedLocation('At the Gym');
    setMovementMode('Aerobic');
    setSelectedActivities([name]);
    setAerobicSession(null);
    setSelectedGroups([]);
    setSelectedStyle('');
    setProgramSession(null);
    setQuickLog(true);
    scrollAppToTop();
  }
  useEffect(() => {
    if (!quickLog || loading) return;
    if (activeWorkoutId) { setQuickLog(false); return; }
    if (movementMode === 'Aerobic' && selectedActivities.length > 0 && selectedLocation) {
      setQuickLog(false);
      startWorkout();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickLog, loading, movementMode, selectedActivities, selectedLocation]);
  // The member's most-logged cardio activities from their recent workouts (Walking when there is no history yet).
  const quickAerobicNames = (() => {
    const done = new Set(completedWorkouts.map((w) => w.id));
    const counts = {};
    sets.forEach((x) => {
      if (x.movementType === 'aerobic' && done.has(x.workoutId) && x.exerciseName && x.exerciseName !== WARMUP_AEROBIC_PLACEHOLDER && !/warm-?up/i.test(x.exerciseName)) counts[x.exerciseName] = (counts[x.exerciseName] || 0) + 1;
    });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([n]) => n).slice(0, 3);
    return top.length ? top : ['Walking'];
  })();
  function dismissStarter() {
    try { localStorage.setItem('groove:starterDismissed', '1'); } catch { /* storage blocked */ }
    setStarterGone(true);
  }

  // Started on a deload day but feeling good: swap the unfinished targets for a normal week's, without starting over.
  function skipDeloadLive() {
    if (!activeWorkout || !program) return;
    const key = `groove:programSession:${activeWorkout.id}`;
    let m = null;
    try { m = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* ignore */ }
    const twin = m && buildTwinByName(program, m.name);
    if (!twin) return;
    let mains = 0;
    setPlanExercises((prev) => prev.map((ex) => {
      if (ex.type !== 'resistance' || holdReps(ex)) return ex;
      const isMain = !twin.acc || (isCompound(ex.name) && mains++ < twin.mainCount);
      const rx = isMain ? twin.presc : twin.acc;
      // Same variety as a fresh session: single-joint lifts run a couple of reps above the big lifts.
      return { ...ex, sets: rx.sets, reps: isMain && !twin.acc ? (isCompound(ex.name) ? rx.reps : repsFor(ex.name, rx.reps)) : rx.reps, rpe: rx.rpe };
    }));
    try { localStorage.setItem(key, JSON.stringify({ ...m, main: twin.presc, sec: twin.sec, acc: twin.acc, phase: 'Build' })); } catch { /* storage blocked */ }
  }

  function beginProgramSession(sess) {
    setPlanning(null);
    setStartingPlan(null);
    setSelectedDate(todayLocalISO());
    setCleanSlate(false);
    if (sess.kind === 'aerobic') {
      // Cardio day: set up an easy walk to swap or confirm, then tap Log Workout.
      setSelectedLocation(sess.run ? 'The Great Outdoors' : 'At the Gym');
      setMovementMode('Aerobic');
      // Heart-rate cardio (weight loss) leaves the activity up to the member; older cardio days still suggest a walk.
      setSelectedActivities((prev) => (sess.run ? ['Outdoor Run'] : sess.zone ? [] : prev.length ? prev : ['Walking']));
      setAerobicSession(sess.zone || sess.run ? sess : null);
      setSelectedGroups([]);
      setSelectedStyle('');
      setProgramSession(null);
    } else {
      setSelectedLocation('At the Gym');
      setMovementMode('Resistance');
      setSelectedGroups(sess.groups);
      setSelectedStyle(sess.style);
      setProgramSession(sess);
      setAutoStart(true);
    }
    scrollAppToTop();
  }
  useEffect(() => {
    if (!programRequest) return;
    beginProgramSession(programRequest.session);
    onConsumeProgramRequest && onConsumeProgramRequest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programRequest]);
  useEffect(() => {
    if (!autoStart || loading) return;
    // A start request that came while a workout was already open must not wait around and fire when that workout finishes.
    if (activeWorkoutId) { setAutoStart(false); return; }
    if (movementMode === 'Resistance' && selectedStyle && selectedGroups.length > 0 && selectedLocation && programSession) {
      setAutoStart(false);
      startWorkout();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, loading, movementMode, selectedStyle, selectedGroups, selectedLocation, programSession]);

  // A day picked on Birdseye's calendar: land on Move's first question
  // with that date already chosen, ready to walk through logging.
  useEffect(() => {
    if (!logDate) return;
    setSelectedDate(logDate);
    scrollAppToTop();
    onConsumeLogDate && onConsumeLogDate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logDate]);

  useEffect(() => {
    if (!deepLinkWorkoutId || loading) return;
    const idx = completedWorkouts.findIndex((w) => w.id === deepLinkWorkoutId);
    if (idx === -1) return;
    // The linked workout may sit past the "Show More" cutoff; reveal up
    // to it, then scroll once it has rendered.
    if (idx >= historyShown) { setHistoryShown(idx + 1); return; }
    setExpandedHistoryId(deepLinkWorkoutId);
    setScrollPad(true);
    // Wait a beat for the padding and the expanded card to render (and
    // the tab slide to settle) before scrolling it to the top.
    setTimeout(() => {
      document.getElementById(`history-${deepLinkWorkoutId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
    onConsumeDeepLink && onConsumeDeepLink();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkWorkoutId, loading, historyShown]);

  // Most recent logged set for each exercise, across any past workout —
  // shown as "last time" so you can judge whether to push weight up.
  // Also reports days since that session, so the suggestion can account
  // for how much time has passed.
  // The last time this exercise was done (before this workout). With a variation (grip, bar...) it prefers the
  // last set done that same way; `matchedVariant` says whether it found one (otherwise it is the overall last).
  function lastPerformance(exerciseName, variant = null, plate = false) {
    const all = sets
      .filter((s) => s.exerciseName === exerciseName && s.workoutId !== activeWorkoutId && s.movementType === 'resistance' && !s.isWarmup);
    const same = variant || plate ? all.filter((s) => (!variant || splitDist(s.distance).variant === variant) && splitDist(s.distance).plate === Boolean(plate)) : [];
    const matches = (same.length ? same : all)
      .map((s) => {
        const w = workouts.find((wk) => wk.id === s.workoutId);
        return { ...s, startedAt: w?.startedAt || null };
      })
      .filter((s) => s.startedAt)
      .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
    const last = matches[0];
    if (!last) return null;
    return { ...last, daysSince: daysBetween(new Date(), new Date(last.startedAt)), matchedVariant: Boolean((variant || plate) && same.length) };
  }

  function toggleGroup(group) {
    setSelectedGroups((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]
    );
  }

  function toggleActivity(activity) {
    setSelectedActivities((prev) =>
      prev.includes(activity) ? prev.filter((a) => a !== activity) : [...prev, activity]
    );
  }

  function toggleFlexActivity(activity) {
    setSelectedFlexActivities((prev) =>
      prev.includes(activity) ? prev.filter((a) => a !== activity) : [...prev, activity]
    );
  }

  async function addCustomActivity(name) {
    const trimmed = titleCaseWords(name);
    const flex = movementMode === 'Flexibility';
    if (!trimmed || (flex ? customFlexActivities : customActivities).includes(trimmed) || LIFESTYLE_ACTIVITIES.includes(trimmed) || FLEXIBILITY_ACTIVITIES.includes(trimmed)) return;
    await updateProfile({ custom_activities: [...allCustom, flex ? `flex:${trimmed}` : trimmed] });
    if (flex) setSelectedFlexActivities((prev) => [...prev, trimmed]);
    else setSelectedActivities((prev) => [...prev, trimmed]);
  }

  async function removeCustomActivity(name) {
    const flex = movementMode === 'Flexibility';
    await updateProfile({ custom_activities: allCustom.filter((a) => a !== (flex ? `flex:${name}` : name)) });
    if (flex) setSelectedFlexActivities((prev) => prev.filter((a) => a !== name));
    else setSelectedActivities((prev) => prev.filter((a) => a !== name));
  }

  function selectMode(mode) {
    setCombinedLayout('');
    if (movementMode === mode) {
      setMovementMode('');
      setSelectedGroups([]);
      setSelectedActivities([]);
      setSelectedFlexActivities([]);
      setSelectedStyle('');
      return;
    }
    setMovementMode(mode);
    setSelectedGroups([]);
    setSelectedActivities([]);
    setSelectedFlexActivities([]);
    setSelectedStyle('');
  }

  function canStartMode() {
    if (!movementMode || !selectedLocation) return false;
    if (movementMode === 'Aerobic') return selectedActivities.length > 0;
    if (movementMode === 'Resistance') return selectedGroups.length > 0 && Boolean(selectedStyle);
    if (movementMode === 'Combined') return selectedGroups.length > 0 && Boolean(selectedStyle) && Boolean(combinedLayout);
    if (movementMode === 'Flexibility') return selectedGroups.length > 0 || selectedFlexActivities.length > 0; // stretches, a timed activity, or both
    return false;
  }

  // Starts the workout on the next render (after the body check sheet has saved its answers).
  const [quickStart, setQuickStart] = useState(false);
  useEffect(() => { if (quickStart) { setQuickStart(false); startWorkout(); } }); // eslint-disable-line react-hooks/exhaustive-deps

  function resetStartChoices() {
    setAerobicSession(null);
    setSelectedGroups([]);
    setSelectedActivities([]);
    setSelectedFlexActivities([]);
    setSelectedStyle('');
    setSelectedLocation('At the Gym');
    setMovementMode('');
    setCombinedLayout('');
    setCombinedActivity('');
    setCleanSlate(false);
    setPastedPlan(null);
    setPlanMinutes(DEFAULT_PLAN_MINUTES);
    setSelectedDate(todayLocalISO());
  }

  async function savePlan() {
    if (!canStartMode() || !planning) return;
    const flexNamesOut = selectedFlexActivities.map((a) => (a === 'Foam Rolling' && !cleanSlate && selectedGroups.length === 0 ? `Foam Rolling (${foamRegion})` : a));
    const details = {
      location: selectedLocation,
      mode: movementMode,
      groups: movementMode === 'Aerobic' ? [] : selectedGroups,
      activities: selectedActivities,
      flexActivities: selectedFlexActivities,
      ...(selectedFlexActivities.includes('Foam Rolling') ? { foamRegion } : {}),
      style: movementMode === 'Resistance' || movementMode === 'Combined' ? selectedStyle : '',
      combinedLayout,
      combinedActivity,
      // Aerobic minutes (assumed moderate) count tentatively toward the weekly goal.
      ...(movementMode === 'Aerobic' || movementMode === 'Combined' ? { minutes: planMinutes } : {}),
    };
    const title = workoutTitle(details.groups, movementMode === 'Aerobic' || movementMode === 'Combined' ? selectedActivities : movementMode === 'Flexibility' ? flexNamesOut : []);
    // Editing keeps whatever title/notes were written; a new plan gets an auto title.
    const { error } = planning.id
      ? await supabase.from('planned_workouts').update({ planned_for: planning.date, details }).eq('id', planning.id)
      : await supabase.from('planned_workouts').insert({ planned_for: planning.date, title, details });
    if (error) { setLoadError(`Couldn't save your plan: ${error.message}`); return; }
    setPlanning(null);
    resetStartChoices();
    scrollAppToTop();
    onPlanSaved && onPlanSaved();
  }

  function cancelPlanning() {
    setPlanning(null);
    resetStartChoices();
  }

  async function startWorkout() {
    if (!canStartMode()) return;
    // A suggested lifting workout first asks how the body feels (then comes straight back here).
    if ((movementMode === 'Resistance' || movementMode === 'Combined') && !cleanSlate && !pastedPlan && !readiness) { setReadinessOpen(true); return; }
    // A suggested lifting workout (a program session too, but not the new-to-lifting starter) then asks what to get more of.
    if ((movementMode === 'Resistance' || movementMode === 'Combined') && !cleanSlate && !pastedPlan && !programSession?.starter && !wishes) { setWishesOpen(true); return; }
    const usesResistance = movementMode === 'Resistance' || movementMode === 'Combined';
    const usesAerobic = movementMode === 'Aerobic' || movementMode === 'Combined';
    const usesFlexibility = movementMode === 'Flexibility';
    const flexNamesOut = selectedFlexActivities.map((a) => (a === 'Foam Rolling' && !cleanSlate && selectedGroups.length === 0 ? `Foam Rolling (${foamRegion})` : a));

    let plan = [];
    if (usesResistance && !cleanSlate && !pastedPlan) {
      // Strength repeats its main lifts on purpose; every other goal avoids anything done in the last 7 days,
      // so the same movement doesn't come around twice in a week (most recent first).
      const weekAgo = Date.now() - 7 * 864e5;
      const lastWorkout = completedWorkouts[0];
      const recentWorkouts = selectedStyle === 'Strength' && programSession && !programSession.flex
        ? (lastWorkout ? [lastWorkout] : [])
        : workouts.filter((w) => !w.deletedAt && new Date(w.startedAt).getTime() >= weekAgo).sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
      const recentNames = recentWorkouts.flatMap((w) => [
        ...sets.filter((x) => x.workoutId === w.id && x.movementType !== 'aerobic' && x.movementType !== 'flexibility').map((x) => x.exerciseName),
        ...(w.plan || []).filter((e) => e && e.type === 'resistance').map((e) => e.name),
      ]);
      let hidden = [];
      try { hidden = JSON.parse(localStorage.getItem('groove:hiddenExercises') || '[]'); } catch { /* */ }
      // A one-muscle program day (chest day, arm day) needs more picks per muscle.
      const perGroup = programSession?.starter ? 1 : programSession ? Math.max(2, Math.ceil(programSession.exercises / Math.max(1, selectedGroups.length))) : 2;
      // Everything to leave out: hidden swaps, a starter session's technical lifts, sore areas and injuries, lifts the member
      // marked "Skip it", and Olympic lifts they haven't said they know.
      const blocked = [...hidden, ...(programSession?.starter ? beginnerAvoid() : []), ...avoidForAreas([...(readiness?.areas || []), ...injuries.map((i) => i.area)]), ...blockedByExperience(experience.answers, experience.experience?.gym)];
      const wishBase = (wishes?.skip || []).length && selectedGroups.some((g) => !wishes.skip.includes(g)) ? selectedGroups.filter((g) => !wishes.skip.includes(g)) : selectedGroups;
      const wishGroups = [...wishBase, ...expandMore(wishes?.more).filter((g) => !wishBase.includes(g))]; // muscles added from "Add Muscles"
      const wishMore = expandMore(wishes?.more).filter((g) => wishGroups.includes(g));
      const wishCap = typeof wishes?.count === 'number' ? wishes.count : null;
      const WISH_GEAR = { free: ['barbell', 'dumbbell'], machines: ['machine', 'cable', 'smith'], bodyweight: ['bodyweight'] };
      const gearOut = WISH_GEAR[wishes?.gear] ? Object.values(EXERCISE_LIBRARY).flat().filter((e) => !WISH_GEAR[wishes.gear].includes(e.equipment)).map((e) => e.name) : [];
      const buildPlan = (extra) => generateWorkout(wishGroups, selectedStyle, [...new Set(recentNames)], selectedLocation, wishCap ? Math.max(2, Math.ceil(wishCap / Math.max(1, wishGroups.length))) : perGroup, profile?.gender, [...blocked, ...extra], wishCap || (programSession?.leads ? programSession.exercises + 3 : programSession && programSession.exercises > 6 ? programSession.exercises : undefined), [...lovedLifts(experience.answers), ...(wishes?.fresh ? freshPicks(wishGroups, blocked) : [])], wishMore)
        .map((ex) => ({ ...ex, type: 'resistance', supersetId: null }));
      plan = buildPlan(gearOut);
      if (plan.length < Math.min(3, wishCap || 3)) plan = buildPlan([]);
      if (wishCap && plan.length > wishCap) plan = plan.slice(0, wishCap);
      // Powerlifting days name their lifts: put the day's first and second lift at the front (using a fallback when the
      // first choice is skipped, blocked or not available where the member is training).
      if (programSession?.leads) {
        const leadEntries = [];
        programSession.leads.forEach((lead, i) => {
          const options = lead.names
            .filter((n) => !blocked.includes(n) && !leadEntries.some((e) => e.name === n))
            .sort((a, b) => (lovedLifts(experience.answers).includes(b) - lovedLifts(experience.answers).includes(a)) || (Number(knowsLift(experience.answers, b)) - Number(knowsLift(experience.answers, a))));
          for (const n of options) {
            const group = Object.keys(EXERCISE_LIBRARY).find((g) => EXERCISE_LIBRARY[g].some((e) => e.name === n));
            const lib = group ? EXERCISE_LIBRARY[group].find((e) => e.name === n) : null;
            if (!lib || (LOCATION_EQUIPMENT[selectedLocation] && !LOCATION_EQUIPMENT[selectedLocation].includes(lib.equipment))) continue;
            leadEntries.push({ ...lib, muscleGroup: group, type: 'resistance', supersetId: null, lead: i });
            break;
          }
        });
        const names = new Set(leadEntries.map((e) => e.name));
        // Don't pile another squat, bench or deadlift variation onto a day whose main lift is that pattern.
        const family = (leadEntries[0]?.name.match(/Squat|Deadlift|Bench/) || [])[0];
        plan = [...leadEntries, ...plan.filter((ex) => !names.has(ex.name) && !(family && ex.name.includes(family)))];
      }
      // Run down: a shorter session with one fewer set per exercise.
      // Lifts the member asked to lead with go first (library lifts keep their usual sets and reps; hand-typed ones use the style's).
      if (wishes?.lead?.length) {
        const cfg = STYLE_CONFIG[selectedStyle] || {};
        const leadEntries = wishes.lead.map((n) => {
          const g = Object.keys(EXERCISE_LIBRARY).find((k) => EXERCISE_LIBRARY[k].some((e) => e.name === n));
          const lib = g ? EXERCISE_LIBRARY[g].find((e) => e.name === n) : null;
          const own = recentLifts.find((r) => r.name === n);
          return lib ? { ...lib, muscleGroup: g, type: 'resistance', supersetId: null } : { name: n, muscleGroup: own?.group || selectedGroups[0], sets: cfg.sets || 3, reps: cfg.reps || '8-12', type: 'resistance', supersetId: null };
        });
        const names = new Set(leadEntries.map((e) => e.name));
        plan = [...leadEntries, ...plan.filter((ex) => !names.has(ex.name))];
        if (wishCap && plan.length > wishCap) plan = plan.slice(0, Math.max(wishCap, leadEntries.length));
      }
      if (readiness?.tired) plan = plan.slice(0, 4).map((ex) => ({ ...ex, sets: Math.max(2, (ex.sets || 3) - 1) }));
    }
    if (pastedPlan) plan = pastedPlan.map((e) => ({ ...e }));
    if (usesResistance) {
      // Every resistance session opens with an easy aerobic piece (the
      // client chooses the activity) and a dynamic warm-up (clean slate
      // included) — both removable.
      // The warm-up follows the lifts actually in the workout (not just the muscles ticked) and skips drills that load anything sore.
      const liftGroups = [...new Set(plan.filter((e) => e.type === 'resistance' && e.muscleGroup).map((e) => e.muscleGroup))];
      const warmupDrills = generateDynamicWarmup(liftGroups.length ? liftGroups : selectedGroups, [...(readiness?.areas || []), ...injuries.map((i) => i.area)]);
      plan = [
        { name: WARMUP_AEROBIC_PLACEHOLDER, muscleGroup: 'Cardio', type: 'aerobic', supersetId: null, targetNote: '' },
        ...(warmupDrills.length ? [{ name: 'Dynamic Warm-up', muscleGroup: 'Warm-up', type: 'warmup', supersetId: null, drills: warmupDrills }] : []),
        ...plan,
        // 1-2 stretch/balance drills at the end, color-coded to their goals.
        ...(cleanSlate ? [] : generateCooldown(selectedGroups, {
          flexibility: profile?.track_flexibility_goal !== false,
          balance: profile?.track_balance_goal === true || Number(profile?.age) >= 65,
        })),
      ];
    }
    if (usesFlexibility) {
      // Foam rolling goes first (roll, then stretch). With Clean slate it stays a plain timed activity.
      const usedRolls = new Set();
      // Muscles picked decide what gets rolled (otherwise the Upper / Lower / Full Body choice). A foam rolling session is
      // just the rolls: stretches for the muscles only join in when a stretching activity is also picked.
      const foam = selectedFlexActivities.includes('Foam Rolling');
      const rolls = !foam ? [] : (selectedGroups.length > 0 ? generateFoamRollsForGroups(selectedGroups, usedRolls) : generateFoamRollPlan(`Foam Roll: ${foamRegion}`, usedRolls));
      const wantsStretches = !foam || selectedFlexActivities.some((a) => /stretch/i.test(a));
      plan = cleanSlate ? [...rolls] : [...rolls, ...(wantsStretches ? generateFlexibilityPlan(selectedGroups) : [])];
      const flexActivityEntries = selectedFlexActivities.filter((n) => n !== 'Foam Rolling').map((name) => ({
        name, muscleGroup: 'Flexibility', type: 'flexibility-activity', supersetId: null, targetNote: '',
      }));
      plan = [...plan, ...flexActivityEntries];
    }
    if (usesAerobic) {
      // Stretching-type names picked here are flexibility work, not cardio.
      const activityEntries = selectedActivities.map((name) => (FLEX_ONLY_RE.test(name)
        ? { name, muscleGroup: 'Flexibility', type: 'flexibility-activity', supersetId: null, targetNote: '' }
        : { name, muscleGroup: 'Cardio', type: 'aerobic', supersetId: null, targetNote: '' }));
      plan = [...plan, ...activityEntries];
    }

    // A session from a program sets the number of exercises, sets and reps.
    const sameGroups = programSession && selectedGroups.length === programSession.groups.length && programSession.groups.every((g) => selectedGroups.includes(g));
    const appliedSession = programSession && !cleanSlate && movementMode === 'Resistance' && selectedStyle === programSession.style && sameGroups ? programSession : null;
    if (appliedSession) {
      let j = 0; let mains = 0; let lightLeads = 0;
      plan = plan.flatMap((ex) => {
        if (ex.type !== 'resistance') return [ex];
        const idx = j++;
        if (idx >= appliedSession.exercises) return [];
        // In a strength session only the first few big (compound) lifts get the heavy prescription;
        // single-joint lifts always get the lighter accessory one, wherever they fall in the list.
        // Powerlifting days: first lift main, second lift secondary, everything else accessory.
        if (appliedSession.leads) {
          const rl = ex.lead === 0 ? appliedSession.presc : ex.lead === 1 ? (appliedSession.sec || appliedSession.acc) : appliedSession.acc;
          return [{ ...ex, sets: rl.sets, reps: holdReps(ex) ?? rl.reps, rpe: rl.rpe }];
        }
        const isMain = !appliedSession.acc || (isCompound(ex.name) && mains++ < appliedSession.mainCount);
        const rxn = isMain ? appliedSession.presc : appliedSession.acc;
        // Holds keep their own timed target; a deload and a strength session (main lifts + accessories) stay as prescribed; otherwise isolation lifts run a couple of reps higher.
        // A Light day (12-15 everywhere) still opens with its first two big lifts a little heavier, 10-12, so the day isn't one flat prescription.
        const lightLead = isMain && appliedSession.label === 'Light' && appliedSession.phase !== 'Deload' && rxn.reps === '12-15' && isCompound(ex.name) && lightLeads++ < 2;
        const reps = holdReps(ex) ?? (lightLead ? '10-12' : appliedSession.phase === 'Deload' || appliedSession.acc ? rxn.reps : repsFor(ex.name, rxn.reps));
        return [{ ...ex, sets: rxn.sets, reps, rpe: rxn.rpe }];
      });
    }

    const isToday = selectedDate === todayLocalISO();
    // Noon avoids the date silently shifting by a day if this ever
    // crosses a UTC day boundary near midnight in the client's time zone.
    const startedAt = isToday ? new Date().toISOString() : new Date(`${selectedDate}T12:00:00`).toISOString();

    // A suggested lifting session is named (and counted) by the muscles it actually trains, biggest share first,
    // so a day that is mostly chest and back isn't titled "Legs + Back + Chest" because legs were ticked.
    let savedGroups = selectedGroups;
    if (usesResistance && !cleanSlate && !programSession) {
      // Legs and Arms are bundles of several muscles; count them as one area so the title stays "Legs", not four names.
      const areaOf = (g) => (LEGS_BUNDLE.includes(g) ? 'Legs' : ARMS_BUNDLE.includes(g) ? 'Arms' : g);
      const counts = {};
      plan.filter((e) => e.type === 'resistance').forEach((e) => { const a = areaOf(e.muscleGroup); counts[a] = (counts[a] || 0) + 1; });
      const present = selectedGroups.filter((g) => counts[areaOf(g)]);
      if (present.length > 0) savedGroups = [...present].sort((x, y) => counts[areaOf(y)] - counts[areaOf(x)] || selectedGroups.indexOf(x) - selectedGroups.indexOf(y));
    }
    const { data, error } = await supabase
      .from('workouts')
      .insert({
        muscle_groups: usesResistance || usesFlexibility ? savedGroups : [],
        activities: usesAerobic ? selectedActivities : usesFlexibility ? flexNamesOut : [],
        movement_mode: movementMode,
        style: usesResistance ? selectedStyle : null,
        location: selectedLocation,
        started_at: startedAt,
        plan,
      })
      .select()
      .single();
    if (error) { setPastedPlan(null); setLoadError(error.message); return; }
    if ((readiness && (readiness.areas.length > 0 || readiness.tired)) || injuries.length > 0) { try { localStorage.setItem(`groove:readiness:${data.id}`, JSON.stringify({ areas: readiness?.areas || [], tired: Boolean(readiness?.tired), injuries: injuries.map((i) => i.label) })); } catch { /* storage blocked */ } }
    setReadiness(null);
    setWishes(null);
    // Carrying out a planned workout uses it up.
    if (startingPlan) {
      await supabase.from('planned_workouts').delete().eq('id', startingPlan.id);
      setStartingPlan(null);
    }
    if (cleanSlate) { try { localStorage.setItem(`groove:cleanSlate:${data.id}`, '1'); } catch { /* storage blocked */ } }
    if (pastedPlan) { try { localStorage.setItem(`groove:pasted:${data.id}`, '1'); } catch { /* storage blocked */ } setPastedPlan(null); }
    if (appliedSession) {
      try { localStorage.setItem(`groove:programSession:${data.id}`, JSON.stringify({ program: program ? programTitle(program) : 'Starter', name: appliedSession.name, main: appliedSession.presc, sec: appliedSession.sec, acc: appliedSession.acc, exercises: appliedSession.exercises, mainCount: appliedSession.mainCount, phase: appliedSession.phase })); } catch { /* storage blocked */ }
    }
    setProgramSession(null);
    if (aerobicSession && usesAerobic) {
      const z = aerobicSession.zone;
      if (aerobicSession.run) {
        try { localStorage.setItem(`groove:programSession:${data.id}`, JSON.stringify({ program: program ? programTitle(program) : 'Program', name: aerobicSession.name, aerobic: { minutes: aerobicSession.minutes, run: true, line: aerobicSession.runLine, paceLabel: aerobicSession.paceLabel, paceText: aerobicSession.paceText } })); } catch { /* storage blocked */ }
      } else try { localStorage.setItem(`groove:programSession:${data.id}`, JSON.stringify({ program: program ? programTitle(program) : 'Program', name: aerobicSession.name, aerobic: { minutes: aerobicSession.minutes, zone: z.label, zoneText: zoneText(z, hrNow), intervals: aerobicSession.intervals ? intervalLine(aerobicSession) : null, hardText: aerobicSession.intervals ? zoneText(z, hrNow) : null, easyText: aerobicSession.easyZone ? zoneText(aerobicSession.easyZone, hrNow) : null } })); } catch { /* storage blocked */ }
    }
    setAerobicSession(null);
    if (movementMode === 'Combined' && combinedLayout) {
      try { localStorage.setItem(`groove:combinedLayout:${data.id}`, combinedLayout); } catch { /* storage blocked */ }
    }
    if (movementMode === 'Combined' && combinedActivity) {
      try { localStorage.setItem(`groove:combinedActivity:${data.id}`, combinedActivity); } catch { /* storage blocked */ }
    }
    setCombinedLayout('');
    setCombinedActivity('');
    setWorkouts((prev) => [mapWorkout(data), ...prev]);
    setActiveWorkoutId(data.id);
    setPlanExercises(plan);
    setSelectedGroups([]);
    setSelectedActivities([]);
    setSelectedFlexActivities([]);
    setSelectedStyle('');
    setSelectedLocation('At the Gym');
    setMovementMode('');
    setCleanSlate(false);
    setSelectedDate(todayLocalISO());
    scrollAppToTop();
  }

  // Lets a past resistance (or flexibility) movement pick up aerobic
  // work after the fact, bumping it to Combined so it counts toward
  // both goals — same idea as mid-session mixing, just for history.
  async function addAerobicToHistory(workoutId, name, { light, moderate, vigorous }, distance) {
    const durationSeconds = ((light || 0) + (moderate || 0) + (vigorous || 0)) * 60;
    const { data, error } = await supabase
      .from('workout_sets')
      .insert({
        workout_id: workoutId,
        exercise_name: name,
        muscle_group: 'Cardio',
        set_number: 1,
        movement_type: 'aerobic',
        duration_seconds: durationSeconds || null,
        distance: distance || null,
        light_minutes: light || null,
        moderate_minutes: moderate || null,
        vigorous_minutes: vigorous || null,
      })
      .select()
      .single();
    if (error) { setLoadError(error.message); return; }
    setSets((prev) => [...prev, mapSet(data)]);
    const w = workouts.find((x) => x.id === workoutId);
    if (w && (w.movementMode === 'Resistance' || w.movementMode === 'Flexibility')) {
      const { data: wdata, error: werror } = await supabase.from('workouts').update({ movement_mode: 'Combined' }).eq('id', workoutId).select().single();
      if (!werror) setWorkouts((prev) => prev.map((x) => (x.id === workoutId ? mapWorkout(wdata) : x)));
    }
    setAddingAerobicToId(null);
  }

  async function deleteWorkout(workoutId) {
    const { error } = await supabase.from('workouts').update({ deleted_at: new Date().toISOString() }).eq('id', workoutId).select().single();
    if (error) { setLoadError(error.message); return; }
    setWorkouts((prev) => prev.map((w) => (w.id === workoutId ? { ...w, deletedAt: new Date().toISOString() } : w)));
    setExpandedHistoryId((id) => (id === workoutId ? null : id));
  }

  async function startAssignedProgram(location) {
    if (!assignedProgram || !location) return;
    const muscleGroups = [...new Set(assignedProgram.exercises.map((e) => e.muscleGroup))];
    const { data, error } = await supabase
      .from('workouts')
      .insert({ muscle_groups: muscleGroups, location, movement_mode: 'Resistance', program_id: assignedProgram.id })
      .select()
      .single();
    if (error) { setLoadError(error.message); return; }
    setWorkouts((prev) => [mapWorkout(data), ...prev]);
    setActiveWorkoutId(data.id);
    setPlanExercises(assignedProgram.exercises.map((e) => ({ ...e })));
  }

  function replaceExercise(index, next) {
    const ex = planExercises[index];
    const style = activeWorkout?.style;
    setPlanExercises((prev) =>
      prev.map((e, i) => {
        if (i !== index) return e;
        // A typed name that is really a stretch or foam roll becomes a flexibility card (and the reverse for a lift), with that
        // move's own sets and reps.
        if (next.kind === 'roll' || next.kind === 'stretch') return { ...e, name: next.name, muscleGroup: next.muscleGroup || e.muscleGroup, type: 'flexibility', sets: next.sets ?? 2, reps: next.reps ?? '20-30s' };
        if (next.kind === 'lift' && (ex.type === 'flexibility')) return { ...e, name: next.name, muscleGroup: next.muscleGroup || e.muscleGroup, type: 'resistance', sets: STYLE_CONFIG[style]?.sets ?? next.sets ?? 3, reps: holdReps(next) ?? STYLE_CONFIG[style]?.reps ?? next.reps ?? '10-12' };
        return { ...e, name: next.name, ...(next.muscleGroup ? { muscleGroup: next.muscleGroup } : {}), sets: ex.type === 'flexibility' ? (next.sets ?? ex.sets) : ex.sets, reps: ex.type === 'flexibility' ? (next.reps ?? ex.reps) : repsAfterSwap(next.name, ex.reps, style) };
      })
    );
  }

  // "New Suggestion": swaps every lift in a suggested workout (nothing logged yet) for a fresh set, skipping what is in the
  // workout now and anything done in the last 7 days, so the new picks don't overlap with this week.
  function newSuggestion(opts = {}) {
    if (!activeWorkout) return;
    const w = activeWorkout;
    let ready = {};
    try { ready = JSON.parse(localStorage.getItem(`groove:readiness:${w.id}`) || 'null') || {}; } catch { /* */ }
    let hidden = [];
    try { hidden = JSON.parse(localStorage.getItem('groove:hiddenExercises') || '[]'); } catch { /* */ }
    const weekAgo = Date.now() - 7 * 864e5;
    const week = workouts.filter((x) => !x.deletedAt && x.id !== w.id && new Date(x.startedAt).getTime() >= weekAgo).sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
    const recentNames = week.flatMap((x) => [
      ...sets.filter((y) => y.workoutId === x.id && y.movementType !== 'aerobic' && y.movementType !== 'flexibility').map((y) => y.exerciseName),
      ...(x.plan || []).filter((e) => e && e.type === 'resistance').map((e) => e.name),
    ]);
    const oldLifts = planExercises.filter((e) => e.type === 'resistance');
    const current = oldLifts.map((e) => e.name);
    // A program session keeps its sets, reps and number of lifts (and a strength day keeps its named main lifts).
    let prog = null;
    try { prog = JSON.parse(localStorage.getItem(`groove:programSession:${w.id}`) || 'null'); } catch { /* */ }
    const keep = prog ? (w.style === 'Strength' ? Math.min(oldLifts.length, prog.mainCount || 2) : 0) : 0;
    const blocked = [...hidden, ...avoidForAreas([...(ready.areas || []), ...injuries.map((i) => i.area)]), ...blockedByExperience(experience.answers, experience.experience?.gym)];
    // Today's lifts count as "recent" so none of them come straight back (most recent first), unless a muscle has nothing else.
    const keptLifts = oldLifts.slice(0, keep);
    // What the person asked for more of: the chosen muscles are listed again so they get extra picks, and an equipment choice
    // leaves everything else out (relaxed if that would leave nothing).
    const baseGroups = (opts.skip || []).length && w.muscleGroups.some((g) => !opts.skip.includes(g)) ? w.muscleGroups.filter((g) => !opts.skip.includes(g)) : w.muscleGroups;
    const useGroups = [...baseGroups, ...expandMore(opts.more).filter((g) => !baseGroups.includes(g))]; // muscles added from "Add Muscles"
    const more = expandMore(opts.more).filter((g) => useGroups.includes(g));
    const lenCap = typeof opts.count === 'number' ? opts.count : null;
    const GEAR = { free: ['barbell', 'dumbbell'], machines: ['machine', 'cable', 'smith'], bodyweight: ['bodyweight'] };
    const gearOut = GEAR[opts.gear] ? Object.values(EXERCISE_LIBRARY).flat().filter((e) => !GEAR[opts.gear].includes(e.equipment)).map((e) => e.name) : [];
    const vpullRecent = recentNames.filter((n) => /Pull-Ups?\b|Chin-Ups?\b/i.test(n));
    const build = (extra, recent = [...new Set([...current, ...recentNames])]) => generateWorkout(useGroups, w.style, recent, w.location, lenCap ? Math.max(2, Math.ceil(lenCap / Math.max(1, useGroups.length))) : 2, profile?.gender, [...blocked, ...keptLifts.map((e) => e.name), ...extra], lenCap || prog ? (lenCap || (more.length ? Math.max(1, oldLifts.length - keep) : oldLifts.length + 3)) : ready.tired ? 4 : undefined, [...lovedLifts(experience.answers), ...(opts.fresh ? freshPicks(useGroups, blocked) : [])], more)
      .map((ex) => ({ ...ex, type: 'resistance', supersetId: null }));
    let generated = build(gearOut);
    if (generated.length < 3) generated = build([]);
    if (lenCap && generated.length > lenCap) generated = generated.slice(0, lenCap);
    if (generated.length === 0) return 'Nothing else fits right now. Try a different location, or loosen the sore areas.';
    // Small pools (outdoors, a sore area, few lifts left after this week) can hand back the same lifts. In that case lifts from
    // earlier this week may return, but never today's current ones and never a pull-up or chin-up.
    const overlap = (list) => list.filter((e) => current.includes(e.name)).length / Math.max(1, list.length);
    let note = '';
    if (overlap(generated) >= 0.6) {
      const again = build(gearOut, [...new Set([...current, ...vpullRecent])]);
      if (again.length >= 3 && overlap(again) < overlap(generated)) { generated = again; note = 'There weren\'t enough fresh lifts left, so a few from earlier this week came back.'; }
      if (overlap(generated) >= 0.6) note = 'That is about all that fits for these muscles here today. Try At the Gym, or loosen the sore areas or equipment.';
    }
    let next = generated;
    if (prog) {
      // Reuse the session's prescription from its normal (rep-counted) lifts; a hold keeps its own seconds target.
      const rx = oldLifts.slice(keep).filter((o) => !holdReps(o));
      let n = 0;
      next = generated.slice(0, more.length || lenCap ? generated.length : Math.max(0, oldLifts.length - keep)).map((ex) => {
        if (holdReps(ex) || rx.length === 0) return ex;
        const o = rx[Math.min(n, rx.length - 1)]; n += 1;
        return { ...ex, sets: o.sets, reps: o.reps, targetNote: o.targetNote };
      });
    }
    next = [...keptLifts, ...next];
    const queue = ready.tired && !prog ? next.map((ex) => ({ ...ex, sets: Math.max(2, (ex.sets || 3) - 1) })) : next;
    setPlanExercises((prev) => {
      const firstIdx = prev.findIndex((e) => e.type === 'resistance');
      const rest = prev.filter((e) => e.type !== 'resistance');
      const at = firstIdx < 0 ? rest.length : firstIdx;
      return [...rest.slice(0, at), ...queue, ...rest.slice(at)];
    });
    return note;
  }

  function moveGroup(groupIndex, direction) {
    setPlanExercises((prev) => {
      const groups = groupPlan(prev).map((g) => g.map(({ index, ...rest }) => rest));
      const swapWith = groupIndex + direction;
      if (swapWith < 0 || swapWith >= groups.length) return prev;
      const next = [...groups];
      [next[groupIndex], next[swapWith]] = [next[swapWith], next[groupIndex]];
      return next.flat();
    });
  }

  // Drag-and-drop reorder: moves the group at fromIndex to sit at
  // toIndex (unlike moveGroup, not limited to swapping adjacent pairs).
  function reorderGroup(fromIndex, toIndex) {
    setPlanExercises((prev) => {
      const groups = groupPlan(prev).map((g) => g.map(({ index, ...rest }) => rest));
      if (toIndex < 0 || toIndex >= groups.length || fromIndex === toIndex) return prev;
      const next = [...groups];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next.flat();
    });
  }

  // Turn a standing exercise into a superset after the workout has started.
  // Pair the lift at i with another lift already in the workout (the next one by default); the partner moves up to sit right after it.
  function pairExisting(i, j = i + 1) {
    setPlanExercises((prev) => {
      const a = prev[i]; const b = prev[j];
      if (!a || !b || i === j || a.supersetId || b.supersetId || a.type !== 'resistance' || b.type !== 'resistance') return prev;
      const id = uid();
      const n = prev.filter((_, k) => k !== j);
      const ai = n.indexOf(a);
      n[ai] = { ...a, supersetId: id };
      n.splice(ai + 1, 0, { ...b, supersetId: id });
      return n;
    });
  }
  function pairNew(i, pick) {
    setPlanExercises((prev) => {
      const a = prev[i];
      if (!a || a.supersetId) return prev;
      const id = uid();
      const partner = { name: pick.name, muscleGroup: pick.muscleGroup || a.muscleGroup, type: 'resistance', supersetId: id, sets: a.sets, reps: repsAfterSwap(pick.name, a.reps, activeWorkout?.style) };
      const n = [...prev];
      n[i] = { ...a, supersetId: id };
      n.splice(i + 1, 0, partner);
      return n;
    });
  }
  function pairCardio(i, name) {
    setPlanExercises((prev) => {
      const a = prev[i];
      if (!a || a.supersetId) return prev;
      const id = uid();
      const partner = { name, muscleGroup: 'Cardio', type: 'aerobic', supersetId: id, targetNote: '' };
      const n = [...prev];
      n[i] = { ...a, supersetId: id };
      n.splice(i + 1, 0, partner);
      return n;
    });
    upgradeToCombinedIfNeeded('aerobic');
  }
  function unpair(i) {
    setPlanExercises((prev) => {
      const id = prev[i]?.supersetId;
      return id ? prev.map((e) => (e.supersetId === id ? { ...e, supersetId: null } : e)) : prev;
    });
  }

  // A workout started as one mode can pick up a different kind of
  // movement mid-session (aerobic work added into a resistance day,
  // say) — bump its stored mode to Combined so goal counts and the
  // calendar reflect what actually happened, not just how it started.
  async function upgradeToCombinedIfNeeded(addedType) {
    if (!activeWorkoutId || !activeWorkout) return;
    const mode = activeWorkout.movementMode;
    const needsUpgrade =
      (addedType === 'aerobic' && (mode === 'Resistance' || mode === 'Flexibility')) ||
      (addedType === 'resistance' && (mode === 'Aerobic' || mode === 'Flexibility'));
    if (!needsUpgrade) return;
    const { data, error } = await supabase.from('workouts').update({ movement_mode: 'Combined' }).eq('id', activeWorkoutId).select().single();
    if (error) return;
    setWorkouts((prev) => prev.map((w) => (w.id === activeWorkoutId ? mapWorkout(data) : w)));
  }

  function addExercise(name, muscleGroup) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const styleConfig = STYLE_CONFIG[activeWorkout?.style] || {};
    const fromLibrary = (EXERCISE_LIBRARY[muscleGroup] || []).find(
      (e) => e.name.toLowerCase() === trimmed.toLowerCase()
    );
    setPlanExercises((prev) => [
      ...prev,
      {
        name: fromLibrary?.name || trimmed,
        muscleGroup,
        type: 'resistance',
        supersetId: null,
        sets: styleConfig.sets ?? fromLibrary?.sets ?? 3,
        reps: holdReps(fromLibrary) ?? styleConfig.reps ?? fromLibrary?.reps ?? '10-12',
      },
    ]);
    upgradeToCombinedIfNeeded('resistance');
  }

  function addSuperset(a, b) {
    const styleConfig = STYLE_CONFIG[activeWorkout?.style] || {};
    const pairId = uid();
    const build = (m) => ({
      name: m.name.trim(),
      muscleGroup: m.muscleGroup,
      type: 'resistance',
      supersetId: pairId,
      sets: styleConfig.sets ?? 3,
      reps: styleConfig.reps ?? '10-12',
    });
    setPlanExercises((prev) => [...prev, build(a), build(b)]);
  }

  function addAerobic(name, targetNote, insertAt = null) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const flex = FLEX_ONLY_RE.test(trimmed);
    const newEx = { name: trimmed, muscleGroup: flex ? 'Flexibility' : 'Cardio', type: flex ? 'flexibility-activity' : 'aerobic', supersetId: null, targetNote: targetNote.trim() };
    setPlanExercises((prev) => {
      if (insertAt == null || insertAt >= prev.length) return [...prev, newEx];
      return [...prev.slice(0, insertAt), newEx, ...prev.slice(insertAt)];
    });
    if (!flex) upgradeToCombinedIfNeeded('aerobic');
  }

  // A single stretch (holds, like the suggested ones in a flexibility workout).
  function addStretch(name, muscleGroup, lib) {
    setPlanExercises((prev) => [...prev, { name, muscleGroup: muscleGroup || 'Flexibility', type: 'flexibility', supersetId: null, sets: lib?.sets ?? 2, reps: lib?.reps ?? '20-30s' }]);
  }

  function addFlexibility(name, targetNote = '') {
    const trimmed = name.trim();
    if (!trimmed) return;
    // "Foam Rolling" (typed, picked or suggested) always becomes the real roll cards, each with its hold timer, never a bare timed activity.
    const foam = trimmed.match(FOAM_INTENT_RE);
    if (foam) {
      const region = foam[1] ? `${foam[1][0].toUpperCase()}${foam[1].slice(1).toLowerCase()} Body` : 'Full Body';
      setPlanExercises((prev) => {
        const used = new Set(prev.map((e) => e.name));
        const rolls = generateFoamRollPlan(`Foam Roll: ${region}`, used);
        return rolls.length ? [...prev, ...rolls] : prev;
      });
      return;
    }
    setPlanExercises((prev) => [...prev, { name: trimmed, muscleGroup: 'Flexibility', type: 'flexibility-activity', supersetId: null, targetNote: targetNote.trim() }]);
  }

  function addWarmup(muscleGroups) {
    let sore = [];
    try { sore = (JSON.parse(localStorage.getItem(`groove:readiness:${activeWorkoutId}`) || 'null') || {}).areas || []; } catch { /* */ }
    const drills = generateDynamicWarmup(muscleGroups, [...sore, ...injuries.map((i) => i.area)]);
    if (drills.length === 0) return;
    const newEx = { name: 'Dynamic Warm-up', muscleGroup: 'Warm-up', type: 'warmup', supersetId: null, drills };
    // Aerobic work done as part of the warm-up stays above the dynamic
    // drills — so slot the drills in after any leading aerobic entries.
    setPlanExercises((prev) => {
      if (prev.some((e) => e.type === 'warmup')) return prev;
      let at = 0;
      while (at < prev.length && (prev[at].type === 'aerobic' || prev[at].type === 'flexibility-activity')) at++;
      return [...prev.slice(0, at), newEx, ...prev.slice(at)];
    });
  }

  function updateWarmupDrills(updater) {
    setPlanExercises((prev) => prev.map((e) => (e.type === 'warmup' ? { ...e, drills: updater(e.drills) } : e)));
  }
  function addWarmupDrill(name) {
    const trimmed = titleCaseWords(name);
    if (!trimmed) return;
    updateWarmupDrills((drills) => [...drills, trimmed]);
  }
  function renameWarmupDrill(index, name) {
    const trimmed = titleCaseWords(name);
    if (!trimmed) return;
    updateWarmupDrills((drills) => drills.map((d, i) => (i === index ? trimmed : d)));
  }
  function removeWarmupDrill(index) {
    updateWarmupDrills((drills) => drills.filter((_, i) => i !== index));
  }
  function reorderWarmupDrill(fromIndex, toIndex) {
    updateWarmupDrills((drills) => {
      if (toIndex < 0 || toIndex >= drills.length || fromIndex === toIndex) return drills;
      const next = [...drills];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }

  function removeExercise(index, hasLoggedSets) {
    setPlanExercises((prev) => cleanupSupersets(prev.filter((_, i) => i !== index)));
  }

  async function logSet(payload) {
    const { data, error } = await supabase
      .from('workout_sets')
      .insert({
        workout_id: activeWorkoutId,
        exercise_name: payload.exerciseName,
        muscle_group: payload.muscleGroup,
        set_number: payload.setNumber,
        weight: payload.weight,
        reps: payload.reps,
        movement_type: payload.movementType || 'resistance',
        is_bodyweight: Boolean(payload.isBodyweight),
        duration_seconds: payload.durationSeconds ?? null,
        distance: payload.distance ?? null,
        light_minutes: payload.lightMinutes ?? null,
        moderate_minutes: payload.moderateMinutes ?? null,
        vigorous_minutes: payload.vigorousMinutes ?? null,
      })
      .select()
      .single();
    if (error) { setLoadError(error.message); return; }
    setSets((prev) => [...prev, mapSet(data)]);
  }

  async function deleteSet(id) {
    const { error } = await supabase.from('workout_sets').delete().eq('id', id);
    if (error) { setLoadError(error.message); return; }
    setSets((prev) => prev.filter((s) => s.id !== id));
  }

  async function updateSet(id, fields) {
    const { data, error } = await supabase.from('workout_sets').update(fields).eq('id', id).select().single();
    if (error) { setLoadError(error.message); return; }
    setSets((prev) => prev.map((s) => (s.id === id ? mapSet(data) : s)));
  }

  // Adding a brand-new resistance exercise to a past (already-finished)
  // movement — same idea as addAerobicToHistory, since planExercises
  // (used for the active-workout flow) doesn't apply to history at all.
  async function addExerciseToHistory(workoutId, name, muscleGroup, weight, reps) {
    const { data, error } = await supabase
      .from('workout_sets')
      .insert({
        workout_id: workoutId,
        exercise_name: name,
        muscle_group: muscleGroup,
        set_number: 1,
        movement_type: 'resistance',
        weight: weight,
        reps: reps,
      })
      .select()
      .single();
    if (error) { setLoadError(error.message); return; }
    setSets((prev) => [...prev, mapSet(data)]);
    // If this muscle group wasn't already part of the workout's own
    // record, add it so Birdseye/History summaries reflect it too.
    const w = workouts.find((x) => x.id === workoutId);
    if (w && !w.muscleGroups.includes(muscleGroup)) {
      const nextGroups = [...w.muscleGroups, muscleGroup];
      const { data: wdata, error: werror } = await supabase.from('workouts').update({ muscle_groups: nextGroups }).eq('id', workoutId).select().single();
      if (!werror) setWorkouts((prev) => prev.map((x) => (x.id === workoutId ? mapWorkout(wdata) : x)));
    }
    setAddingExerciseToId(null);
  }

  // "Log & Finish" on a one-activity cardio workout: the set is saved first, then the workout finishes once it shows up in `sets`.
  const [finishSoon, setFinishSoon] = useState(false);
  useEffect(() => {
    if (finishSoon && activeWorkoutId && sets.some((x) => x.workoutId === activeWorkoutId)) {
      setFinishSoon(false);
      finishWorkout();
    }
  });

  async function finishWorkout() {
    // A workout with nothing logged would just clutter History as "0 exercises".
    if (!sets.some((s) => s.workoutId === activeWorkoutId)) {
      if (window.confirm("Nothing's logged yet. Cancel this workout instead?")) discardWorkout(true);
      return;
    }
    // The title follows what was actually done (not what was planned or ticked at the start): the muscle areas of the lifts
    // logged, biggest share first. Legs and Arms count as one area each.
    const update = { completed_at: new Date().toISOString() };
    const trained = areasFromSets(sets.filter((x) => x.workoutId === activeWorkoutId));
    if (trained && activeWorkout?.movementMode !== 'Flexibility') update.muscle_groups = trained;
    const { data, error } = await supabase
      .from('workouts')
      .update(update)
      .eq('id', activeWorkoutId)
      .select()
      .single();
    if (error) { setLoadError(error.message); return; }
    setWorkouts((prev) => prev.map((w) => (w.id === activeWorkoutId ? mapWorkout(data) : w)));
    try { localStorage.removeItem(LIVE_BACKUP_KEY); localStorage.setItem('groove:finishedAt', String(Date.now())); } catch { /* */ }
    window.dispatchEvent(new Event('groove:workoutsChanged')); // Birdseye re-counts goals so the confetti shows right here
    setCheckInWorkoutId(activeWorkoutId);
    setActiveWorkoutId(null);
    setPlanExercises([]);
    scrollAppToTop();
  }

  // Effort + "anything hurt?" after a workout. If those columns haven't been
  // added in Supabase yet the save quietly does nothing.
  async function saveCheckIn(fields, reflect = false) {
    const id = checkInWorkoutId;
    setCheckInWorkoutId(null);
    // One sheet now: the reflection is offered inside it, so there's no second pop-up after. The effort rating is saved
    // first so the reflection can see it and skip asking again.
    if (fields) {
      await supabase.from('workouts').update(fields).eq('id', id);
      if (fields.felt_off) notifyFeltOff();
    }
    if (reflect && onJournalAfterWorkout) onJournalAfterWorkout(id);
  }

  // Reopens a finished workout as the live one, so a session that was
  // ended early (or lost mid-session) picks up exactly where it left off
  // with the full logging UI, instead of being limited to history editing.
  async function resumeWorkout(w) {
    // A brand-new workout with nothing logged (e.g. one the app started on its
    // own) shouldn't block going back to the real one: clear it first.
    if (activeWorkoutId && activeWorkoutId !== w.id) {
      if (sets.some((x) => x.workoutId === activeWorkoutId)) return;
      const emptyId = activeWorkoutId;
      const { error: delError } = await supabase.from('workouts').delete().eq('id', emptyId);
      if (delError) { setLoadError(delError.message); return; }
      setWorkouts((prev) => prev.filter((x) => x.id !== emptyId));
      try { localStorage.removeItem(LIVE_BACKUP_KEY); } catch { /* */ }
    }
    const { data, error } = await supabase
      .from('workouts')
      .update({ completed_at: null })
      .eq('id', w.id)
      .select()
      .single();
    if (error) { setLoadError(error.message); return; }
    const mapped = mapWorkout(data);
    let plan = (mapped.plan || []).filter((e) => !(e && e.kind === 'strava'));
    if (plan.length === 0) {
      const seen = new Set();
      const wSets = sets.filter((x) => x.workoutId === w.id);
      wSets.forEach((x) => {
        if (seen.has(x.exerciseName)) return;
        seen.add(x.exerciseName);
        const type = x.movementType === 'aerobic' ? 'aerobic' : x.movementType === 'flexibility' ? 'flexibility' : 'resistance';
        plan.push(type === 'resistance'
          ? { name: x.exerciseName, muscleGroup: x.muscleGroup, type, supersetId: null, sets: 3, reps: '8-12' }
          : { name: x.exerciseName, muscleGroup: x.muscleGroup || 'Cardio', type, supersetId: null, targetNote: '' });
      });
    }
    setWorkouts((prev) => prev.map((x) => (x.id === w.id ? mapped : x)));
    setEditingHistoryId(null);
    setPlanExercises(plan);
    setActiveWorkoutId(w.id);
    scrollAppToTop();
  }

  // Fix a mis-tapped location after the workout has started.
  async function changeLocation(loc) {
    if (!activeWorkoutId || !loc) return;
    const { data, error } = await supabase.from('workouts').update({ location: loc }).eq('id', activeWorkoutId).select().single();
    if (error) { setLoadError(error.message); return; }
    setWorkouts((prev) => prev.map((w) => (w.id === activeWorkoutId ? mapWorkout(data) : w)));
  }

  // Same fix for a finished workout, from History > Edit this workout.
  async function changeHistoryLocation(id, loc) {
    const { data, error } = await supabase.from('workouts').update({ location: loc }).eq('id', id).select().single();
    if (error) { setLoadError(error.message); return; }
    setWorkouts((prev) => prev.map((w) => (w.id === id ? mapWorkout(data) : w)));
    window.dispatchEvent(new Event('groove:workoutsChanged')); // nature minutes follow the place
  }

  async function discardWorkout(skipConfirm = false) {
    if (skipConfirm !== true && !window.confirm('Cancel this workout? Anything you logged in it will be cleared.')) return;
    const { error } = await supabase.from('workouts').delete().eq('id', activeWorkoutId);
    if (error) { setLoadError(error.message); return; }
    // Any other unfinished workout with nothing logged is a leftover from the same mis-start; clear those too so cancelling
    // doesn't just reveal the next one.
    const leftovers = workouts.filter((w) => w.id !== activeWorkoutId && !w.completedAt && !w.deletedAt && !sets.some((x) => x.workoutId === w.id)).map((w) => w.id);
    if (leftovers.length) await supabase.from('workouts').delete().in('id', leftovers);
    setWorkouts((prev) => prev.filter((w) => w.id !== activeWorkoutId && !leftovers.includes(w.id)));
    setSets((prev) => prev.filter((s) => s.workoutId !== activeWorkoutId));
    try { localStorage.removeItem(LIVE_BACKUP_KEY); } catch { /* */ }
    setActiveWorkoutId(null);
    setPlanExercises([]);
    scrollAppToTop();
  }

  if (loading) {
    return (
      <div className="max-w-md mx-auto px-4 py-32" aria-busy="true" />
    );
  }

  // Muscle groups worked recently, for the 48-hour recovery note on the start screen.
  const workoutStart = new Map(workouts.map((w) => [w.id, w.startedAt]));
  const recentTrained = sets
    .filter((s) => s.movementType !== 'aerobic' && s.movementType !== 'flexibility' && s.muscleGroup && s.muscleGroup !== 'Warm-up' && workoutStart.has(s.workoutId))
    .map((s) => ({ group: s.muscleGroup, at: workoutStart.get(s.workoutId) }));

  // Lifts the member has actually done, most recent first (custom ones like Belt Squat included): they lead the Swap and Lead With lists.
  const recentLifts = (() => {
    const seen = new Map();
    sets.filter((x) => x.movementType !== 'aerobic' && x.movementType !== 'flexibility' && x.muscleGroup && x.muscleGroup !== 'Warm-up' && workoutStart.has(x.workoutId) && x.exerciseName)
      .forEach((x) => { const t = new Date(workoutStart.get(x.workoutId)).getTime() || 0; const cur = seen.get(x.exerciseName); if (!cur || t > cur.t) seen.set(x.exerciseName, { name: x.exerciseName, group: x.muscleGroup, t }); });
    return [...seen.values()].sort((a, b) => b.t - a.t);
  })();

  // Choices for "Lead With": what the member does most recently, then the library lifts for the chosen muscles.
  const leadOptions = [
    ...recentLifts.filter((r) => selectedGroups.includes(r.group) || selectedGroups.some((g) => LEGS_BUNDLE.includes(g) && LEGS_BUNDLE.includes(r.group))).map((r) => ({ name: r.name })),
    ...selectedGroups.flatMap((g) => (EXERCISE_LIBRARY[g] || []).map((e) => ({ name: e.name }))),
  ].filter((o, i, a) => a.findIndex((x) => x.name === o.name) === i);

  // A flex day (after the plan's sessions are done) and a "suggest for me" muscle pick both come from what this week has covered.
  const weekStart = startOfWeek(new Date(), profile?.week_start_day || 'sunday');
  const flexSug = flexSuggestion(recentTrained, weekStart, Date.now(), true);
  const flexForCard = flexSug ? { label: flexSug.label, session: flexSession(flexSug) } : null;
  const pickSug = flexSuggestion(recentTrained, weekStart);

  return (
    <div
      style={activeWorkout ? { border: `2px solid ${SKY}`, borderRadius: 16 } : undefined}
      className={`max-w-md mx-auto px-4 pb-12 ${activeWorkout ? 'pt-3' : ''}`}
    >
      {loadError && (
        <button onClick={() => setLoadError('')} style={{ background: INK_2, color: BRICK }} className="w-full rounded-md px-4 py-3 mb-4 text-sm text-center">
          {/load failed|failed to fetch|networkerror/i.test(loadError) ? "Couldn't reach the server for a moment. Check that your last set saved. Tap to dismiss." : `${loadError} (tap to dismiss)`}
        </button>
      )}

      {wishesOpen && <NewSuggestionSheet groups={selectedGroups} leadOptions={leadOptions} onClose={() => { setWishesOpen(false); setReadiness(null); }} deload={programSession?.phase === 'Deload' && programSession?.kind === 'resistance'} onConfirm={(o) => { if (o?.skipDeload && programSession && program) setProgramSession(skipDeloadSession(program, programSession)); setWishes(o); setWishesOpen(false); setQuickStart(true); }} onPaste={() => { setWishesOpen(false); setReadiness(null); setPasteOpen(true); }} />}
      {readinessOpen && <ReadinessSheet injuries={injuries} onCancel={() => setReadinessOpen(false)} onConfirm={(r) => { setReadiness(r); setReadinessOpen(false); setQuickStart(true); }} />}
      {checkInWorkoutId && <CheckInSheet onSave={(f) => saveCheckIn(f)} onReflect={onJournalAfterWorkout ? (f) => saveCheckIn(f, true) : null} onSkip={() => setCheckInWorkoutId(null)} />}
      {showProgramSheet && user && (
        <ProgramSheet userId={user.id} program={program} onSave={saveProgram} onClose={() => setShowProgramSheet(false)} weekStartDay={profile?.week_start_day || 'sunday'} />
      )}

      {!activeWorkout && lostBackup && (
        <div style={{ background: INK_2, borderLeft: `3px solid ${AMBER}` }} className="rounded-md px-4 py-3 mb-4 text-center">
          <div style={{ color: PAPER }} className="text-sm font-medium mb-1">Looks Like a Workout Was Lost</div>
          <div style={{ color: TEXT_SOFT }} className="text-sm mb-3">
            We kept a copy of your last session's exercises ({new Date(lostBackup.savedAt).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}). Restore it to keep going — logged sets may need re-entering.
          </div>
          <div className="flex gap-2">
            <button onClick={restoreLostWorkout} style={{ background: AMBER, color: ON_AMBER }} className="flex-1 rounded-md py-2 text-sm font-medium">Restore Workout</button>
            <button onClick={dismissLostWorkout} style={{ color: TEXT_SOFT }} className="px-3 text-sm">Dismiss</button>
          </div>
        </div>
      )}

      {activeWorkout ? (
        <ActiveWorkout
          recentLifts={recentLifts}
          onProgress={(p) => setProgress((prev) => (prev.done === p.done && prev.total === p.total ? prev : p))}
          guide={workoutGuide(activeWorkout)}
          onSkipDeload={program ? skipDeloadLive : null}
          onChangeLocation={changeLocation}
          combinedActivity={(() => {
            try { return localStorage.getItem(`groove:combinedActivity:${activeWorkout.id}`) || ''; } catch { return ''; }
          })()}
          combinedLayout={(() => {
            if (activeWorkout.movementMode !== 'Combined') return null;
            try { return localStorage.getItem(`groove:combinedLayout:${activeWorkout.id}`) || 'serial'; } catch { return 'serial'; }
          })()}
          workout={activeWorkout}
          exercises={planExercises}
          sets={sets.filter((s) => s.workoutId === activeWorkout.id)}
          lastPerformance={lastPerformance}
          bodyweight={bodyweight}
          hrZones={hrZones}
          onLogSet={logSet}
          onDeleteSet={deleteSet}
          onUpdateSet={updateSet}
          onReplace={replaceExercise}
          onNewSuggestion={newSuggestion}
          onMoveGroup={moveGroup}
          onReorderGroup={reorderGroup}
          onPairExisting={pairExisting}
          onPairNew={pairNew}
          onPairCardio={pairCardio}
          onUnpair={unpair}
          onAddExercise={addExercise}
          onAddSuperset={addSuperset}
          onAddAerobic={addAerobic}
          onAddFlexibility={addFlexibility}
          onAddStretch={addStretch}
          onAddWarmup={() => addWarmup(activeWorkout.muscleGroups)}
          onAddWarmupDrill={addWarmupDrill}
          onRenameWarmupDrill={renameWarmupDrill}
          onRemoveWarmupDrill={removeWarmupDrill}
          onReorderWarmupDrill={reorderWarmupDrill}
          onRemoveExercise={removeExercise}
          onFinish={finishWorkout}
          onFinishSoon={() => setFinishSoon(true)}
          onDiscard={() => discardWorkout(true)}
        />
      ) : (
        <>
        {planning && (
          <div style={{ background: INK_2, borderTop: `2px solid ${SKY}` }} className="rounded-lg px-4 py-3 mb-2 text-center">
            <div style={{ color: SKY }} className="text-base uppercase tracking-wide font-bold">Planning a Workout</div>
            <button onClick={cancelPlanning} style={{ color: TEXT_SOFT }} className="text-sm underline mt-0.5">Cancel</button>
          </div>
        )}
        {startingPlan && !planning && (
          <div style={{ background: INK_2, borderTop: `2px solid ${SKY}` }} className="rounded-lg px-4 py-3 mb-2 text-center">
            <div style={{ color: SKY }} className="text-base uppercase tracking-wide font-bold">{selectedDate < todayLocalISO() ? 'Missed plan' : "Today's plan"}</div>
            <div style={{ color: PAPER }} className="text-sm font-medium">{startingPlan.title}</div>
            <button onClick={() => { setStartingPlan(null); resetStartChoices(); }} style={{ color: TEXT_SOFT }} className="text-sm underline mt-0.5">Dismiss</button>
          </div>
        )}
        {!planning && program && (
          <MoveProgramCard program={program} week={programWeek} lifted={programLifted} flex={flexForCard} onStart={beginProgramSession} onManage={() => setShowProgramSheet(true)} />
        )}
        {!planning && !program && !starterGone && !startingPlan && !selectedLocation && !movementMode && !completedWorkouts.some((w) => w.movementMode === 'Resistance' || w.movementMode === 'Combined') && (
          <div style={{ background: INK_2, borderTop: `2px solid ${SKY}` }} className="rounded-lg px-4 py-2 mb-2 text-center">
            <div style={{ color: PAPER }} className="text-base font-medium">New to lifting? Start here</div>
            <div style={{ color: TEXT_SOFT }} className="text-[13px] leading-snug mb-1.5">A gentle full-body workout, about 25 minutes.</div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => beginStarter('At the Gym')} style={{ background: SKY, color: INK }} className="rounded-md py-2 text-sm font-medium">At the Gym</button>
              <button onClick={() => beginStarter('In the Home')} style={{ background: INK_3, color: PAPER }} className="rounded-md py-2 text-sm font-medium">At Home</button>
            </div>
            <button onClick={dismissStarter} style={{ color: TEXT_SOFT }} className="text-[13px] mt-0.5 py-0.5">No thanks, I know my way around</button>
          </div>
        )}
        {!planning && !program && !selectedLocation && !movementMode && <MoveProgramLink onOpen={() => setShowProgramSheet(true)} />}
        {/* First-timers: a way to tell Groove what their gym has, so suggested workouts fit. Hides once they answer. */}
        {!planning && !selectedLocation && !movementMode && completedWorkouts.length === 0 && !experience.experience?.gym?.has && (
          <FirstTimeHint id="gym" userId={user?.id} label="Want Workouts That Fit Your Gym?" color={SKY} onOpen={() => setShowGymSheet(true)} className="mb-2 -mt-1" />
        )}
        {showGymSheet && <ExperienceSheet answers={experience.answers} gym={experience.experience?.gym} onSave={experience.save} onClose={() => setShowGymSheet(false)} startOnGym />}
        {aerobicSession && movementMode === 'Aerobic' && !planning && (
          <div style={{ background: INK_2, borderLeft: `3px solid ${SKY}` }} className="rounded-lg px-4 py-2.5 mb-2 text-left">
            <div style={{ color: PAPER }} className="text-sm font-medium">{aerobicSession.name} · {aerobicSession.minutes} min</div>
            {aerobicSession.run ? (
              <div style={{ color: TEXT_SOFT }} className="text-sm leading-snug">{aerobicSession.runLine}</div>
            ) : (<>
              <div style={{ color: TEXT_SOFT }} className="text-sm leading-snug">{aerobicSession.zone.label} · {zoneText(aerobicSession.zone, hrNow)}{aerobicSession.intervals ? ` (easy ${zoneText(aerobicSession.easyZone, hrNow)})` : ''}</div>
              {aerobicSession.intervals && <div style={{ color: TEXT_SOFT }} className="text-sm leading-snug">{intervalLine(aerobicSession)}</div>}
              <div style={{ color: TEXT_SOFT }} className="text-sm leading-snug">Pick any activity you enjoy that keeps you in this range.</div>
            </>)}
          </div>
        )}
        {!planning && !startingPlan && !movementMode && !aerobicSession && (
          <div className="mb-2 flex items-center gap-1.5 overflow-x-auto flex-nowrap -mx-1 px-1 [scrollbar-width:none]" data-no-swipe>
            <span style={{ color: TEXT_SOFT }} className="text-[13px] shrink-0 pr-0.5">Quick Log</span>
            {quickAerobicNames.map((n) => (
              <button key={n} onClick={() => beginQuickAerobic(n)} style={{ background: INK_2, color: SKY }} className="rounded-full px-3 py-1 text-[13px] font-medium shrink-0 whitespace-nowrap">{n}</button>
            ))}
          </div>
        )}
        {pasteOpen && <PasteWorkoutSheet onBuild={beginPasted} onClose={() => setPasteOpen(false)} />}
        <StartWorkout
          recentTrained={recentTrained}
          pickSuggestion={pickSug}
          onPickGroups={setSelectedGroups}
          planning={planning}
          dataTour="move-start"
          gender={profile?.gender}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
          selectedLocation={selectedLocation}
          onSelectLocation={setSelectedLocation}
          movementMode={movementMode}
          onSelectMode={selectMode}
          combinedLayout={combinedLayout}
          onSelectCombinedLayout={setCombinedLayout}
          combinedActivity={combinedActivity}
          onSelectCombinedActivity={setCombinedActivity}
          selectedGroups={selectedGroups}
          onToggleGroup={toggleGroup}
          selectedActivities={selectedActivities}
          onToggleActivity={toggleActivity}
          selectedFlexActivities={selectedFlexActivities}
          foamRegion={foamRegion}
          onFoamRegion={setFoamRegion}
          onToggleFlexActivity={toggleFlexActivity}
          customActivities={customActivities}
          customFlexActivities={customFlexActivities}
          onAddCustomActivity={addCustomActivity}
          onRemoveCustomActivity={removeCustomActivity}
          selectedStyle={selectedStyle}
          onSelectStyle={setSelectedStyle}
          planMinutes={planMinutes}
          onPlanMinutes={setPlanMinutes}
          onStart={planning ? savePlan : startWorkout}
          canStart={canStartMode()}
          assignedProgram={planning ? null : assignedProgram}
          onStartAssignedProgram={startAssignedProgram}
          cleanSlate={cleanSlate}
          onToggleCleanSlate={setCleanSlate}
        />
        </>
      )}

      <div data-tour="move-history" className="mt-8">
        <div style={{ color: TEXT_SOFT }} className="text-base uppercase tracking-wide mb-2 text-center">History</div>
        {completedWorkouts.length === 0 ? (
          <div style={{ background: INK_2, color: TEXT_SOFT }} className="rounded-md px-4 py-6 text-center text-sm">
            No workouts logged yet — finish one and it'll show up here.
          </div>
        ) : (
          <div className="space-y-2">
            {completedWorkouts.slice(0, historyShown).map((w) => {
              const workoutSets = sets.filter((s) => s.workoutId === w.id);
              const exerciseNames = [...new Set(workoutSets.map((s) => s.exerciseName))];
              const expanded = expandedHistoryId === w.id;
              const editing = editingHistoryId === w.id;
              const date = new Date(w.startedAt);
              const total = totalWeightLifted(workoutSets);
              const kcal = estimateKcal(workoutSets, bodyweight);
              return (
                <div id={`history-${w.id}`} key={w.id} style={{ background: INK_2, borderLeft: `3px solid ${w.fromStrava ? STRAVA_ORANGE : SKY}` }} className="rounded-md px-4 py-3">
                  <button
                    onClick={() => { setExpandedHistoryId(expanded ? null : w.id); if (expanded) setEditingHistoryId(null); }}
                    className="w-full flex items-center justify-between gap-3"
                  >
                    <span className="flex flex-col items-center justify-center gap-1 w-5 shrink-0" aria-label={historyKinds(w, workoutSets).map((k) => k.label).join(' and ')}>
                      {historyKinds(w, workoutSets).map(({ key, Icon, color }) => <Icon key={key} size={16} color={color} />)}
                    </span>
                    <div className="text-left flex-1 min-w-0">
                      <div style={{ color: PAPER }} className="text-sm font-medium flex items-center gap-1.5 min-w-0">
                        {w.fromStrava && <StravaMark size={14} title="From Strava" />}
                        <span className="truncate">
                          {historyTitle(w)}
                          {w.stravaTitle && w.stravaTitle.toLowerCase() !== historyTitle(w).toLowerCase() && (
                            <> - <em style={{ color: PAPER_DIM }} className="font-normal">{w.stravaTitle}</em></>
                          )}
                        </span>
                      </div>
                      <div style={{ color: TEXT_SOFT }} className="text-[13px] truncate">
                        {dayLabel(date)} · {workoutSummary(workoutSets, exerciseNames.length).replace(/(\d+) exercises?/, '$1 ex')}
                      </div>
                    </div>
                    {expanded ? <ChevronUp size={16} color={TEXT_SOFT} /> : <ChevronDown size={16} color={TEXT_SOFT} />}
                  </button>
                  {expanded && (
                    <div style={{ borderTop: `1px dashed ${INK_3}` }} className="mt-3 pt-3 space-y-3">
                      <div style={{ color: TEXT_SOFT }} className="text-sm text-center">
                        {workoutTitle(w.muscleGroups, w.activities)}{w.location && ` · ${w.location}`}
                        {(total > 0 || kcal > 0) && <div>{[total > 0 && `${Math.round(total).toLocaleString()} lb lifted`, kcal > 0 && `about ${kcal} kcal`].filter(Boolean).join(' · ')}</div>}
                      </div>
                      {exerciseNames.map((name) => {
                        const exSets = workoutSets.filter((s) => s.exerciseName === name);
                        const isAerobic = exSets[0]?.movementType === 'aerobic';
                        const isFlexibility = exSets[0]?.movementType === 'flexibility';
                        return (
                          <div key={name}>
                            <div style={{ color: PAPER }} className="text-sm mb-1">{name}</div>
                            {editing ? (
                              <div className="space-y-1.5">
                                {exSets.map((s) => (
                                  <div key={s.id} data-armed={setArm.armed === s.id} style={setArm.armed === s.id ? { background: BRICK, color: PAPER } : undefined} className="flex items-center gap-2 justify-center rounded-md py-0.5">
                                    {s.movementType === 'aerobic' ? (
                                      <AerobicEditRow set={s} onSave={(fields) => updateSet(s.id, fields)} />
                                    ) : isFlexibility ? (
                                      <span style={{ color: PAPER_DIM }} className="text-sm">
                                        {s.lightMinutes || s.moderateMinutes || s.vigorousMinutes ? formatIntensityMinutes(s) : s.durationSeconds ? `${s.durationSeconds}s` : s.reps ? `${s.reps} ${s.muscleGroup === 'Warm-up' ? 'drills' : 'reps'}` : '—'}
                                      </span>
                                    ) : (
                                      <>
                                        <input
                                          type="number"
                                          defaultValue={s.weight ?? ''}
                                          onBlur={(e) => updateSet(s.id, { weight: e.target.value === '' ? null : parseFloat(e.target.value) })}
                                          style={{ background: INK_3, color: PAPER }}
                                          className="w-14 rounded-md px-2 py-1.5 text-sm outline-none text-center"
                                        />
                                        <span style={{ color: TEXT_SOFT }} className="text-sm">×</span>
                                        <input
                                          type="number"
                                          defaultValue={s.reps ?? ''}
                                          onBlur={(e) => updateSet(s.id, { reps: e.target.value === '' ? null : parseInt(e.target.value, 10) })}
                                          style={{ background: INK_3, color: PAPER }}
                                          className="w-14 rounded-md px-2 py-1.5 text-sm outline-none text-center"
                                        />
                                      </>
                                    )}
                                    <button onClick={() => setArm.press(s.id, () => deleteSet(s.id))} data-armed={setArm.armed === s.id} style={{ color: setArm.armed === s.id ? PAPER : BRICK }} className="p-2 -m-1">
                                      <X size={14} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div style={{ color: TEXT_SOFT }} className="text-sm text-center">
                                {exSets.map((s) => (
                                  s.movementType === 'aerobic'
                                    ? `${formatIntensityMinutes(s)}${s.distance ? ` · ${s.distance}` : ''}`
                                    : s.movementType === 'flexibility'
                                    ? (s.durationSeconds ? `${s.durationSeconds}s` : s.reps ? `${s.reps} drills` : '—')
                                    : `${s.distance ? `${s.distance} ` : ''}${s.weight ?? '—'}×${s.reps ?? '—'}`
                                )).join(', ')}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {editing && (
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          <span style={{ color: TEXT_SOFT }} className="text-[13px]">Where</span>
                          {WORKOUT_LOCATIONS.map((loc) => (
                            <button
                              key={loc} onClick={() => changeHistoryLocation(w.id, loc)} aria-pressed={w.location === loc}
                              style={{ background: w.location === loc ? SKY : INK_3, color: w.location === loc ? INK : PAPER_DIM }}
                              className="rounded-full px-3 py-1 text-[13px] font-medium"
                            >{loc}</button>
                          ))}
                        </div>
                      )}
                      {editing && (
                        addingExerciseToId === w.id ? (
                          <AddExerciseToHistoryForm
                            onAdd={(name, muscleGroup, weight, reps) => addExerciseToHistory(w.id, name, muscleGroup, weight, reps)}
                            onCancel={() => setAddingExerciseToId(null)}
                          />
                        ) : addingAerobicToId === w.id ? (
                          <AddAerobicToHistoryForm
                            onAdd={(name, minutesByZone, distance) => addAerobicToHistory(w.id, name, minutesByZone, distance)}
                            onCancel={() => setAddingAerobicToId(null)}
                            hrZones={hrZones}
                          />
                        ) : (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => setAddingExerciseToId(w.id)}
                              style={{ background: INK_3, color: SKY }}
                              className="flex-1 rounded-md py-2.5 text-sm font-medium flex items-center justify-center gap-1.5"
                            >
                              <Plus size={14} /> Add exercise
                            </button>
                            <button
                              onClick={() => setAddingAerobicToId(w.id)}
                              style={{ background: INK_3, color: SKY }}
                              className="flex-1 rounded-md py-2.5 text-sm font-medium flex items-center justify-center gap-1.5"
                            >
                              <Plus size={14} /> Add aerobic
                            </button>
                          </div>
                        )
                      )}
                      <div className="flex items-center justify-center gap-4">
                        <button
                          onClick={() => { setEditingHistoryId(editing ? null : w.id); setAddingAerobicToId(null); setAddingExerciseToId(null); }}
                          style={{ color: SKY }}
                          className="text-sm py-2 text-center underline"
                        >
                          {editing ? 'Done editing' : 'Edit this workout'}
                        </button>
                        {(!activeWorkout || !sets.some((x) => x.workoutId === activeWorkout.id)) && !editing && (
                          <button
                            onClick={() => resumeWorkout(w)}
                            style={{ color: LIME }}
                            className="text-sm py-2 text-center underline"
                          >
                            Resume workout
                          </button>
                        )}
                        <button
                          onClick={() => setArm.press('w' + w.id, () => deleteWorkout(w.id))}
                          data-armed={setArm.armed === 'w' + w.id}
                          style={setArm.armed === 'w' + w.id ? { background: BRICK, color: PAPER } : { color: BRICK }}
                          className={`text-sm py-2 text-center ${setArm.armed === 'w' + w.id ? 'rounded-md' : 'underline'}`}
                        >
                          {setArm.armed === 'w' + w.id ? 'Tap again to delete' : 'Delete workout'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {completedWorkouts.length > historyShown && (
              <button
                onClick={() => setHistoryShown((n) => n + HISTORY_PAGE)}
                style={{ color: SKY }}
                className="w-full text-sm py-2 text-center underline"
              >
                Show More
              </button>
            )}
          </div>
        )}
        <div aria-hidden style={{ height: scrollPad ? '75vh' : 0 }} />
      </div>
    </div>
  );
}

function StartWorkout({
  gender,
  selectedDate, onSelectDate,
  selectedLocation, onSelectLocation,
  movementMode, onSelectMode, combinedLayout, onSelectCombinedLayout, combinedActivity, onSelectCombinedActivity,
  selectedGroups, onToggleGroup,
  selectedActivities, onToggleActivity,
  selectedFlexActivities, onToggleFlexActivity, foamRegion, onFoamRegion,
  customActivities, customFlexActivities = [], onAddCustomActivity, onRemoveCustomActivity,
  selectedStyle, onSelectStyle, onStart, canStart,
  assignedProgram, onStartAssignedProgram,
  cleanSlate, onToggleCleanSlate,
  planning, planMinutes, onPlanMinutes,
  recentTrained = [],
  pickSuggestion = null, onPickGroups,
  dataTour,
}) {
  const recoveryHits = recentlyTrained(selectedGroups, recentTrained);
  const startEmoji = gender === 'Female' ? ' 💃🏻' : gender === 'Male' ? ' 🕺' : '';
  const [skipProgram, setSkipProgram] = useState(false);
  const [askIntegrated, setAskIntegrated] = useState(false);
  const [pendingLayout, setPendingLayout] = useState(null);
  const [pendingActivity, setPendingActivity] = useState(null);
  const [pendingIntensity, setPendingIntensity] = useState('Moderate');
  const [pendingMinutes, setPendingMinutes] = useState(5);
  const closeIntegrated = () => { setAskIntegrated(false); setPendingLayout(null); setPendingActivity(null); };
  const [showCombinedInfo, setShowCombinedInfo] = useState(false);
  // Tapping Start while something's missing used to just silently do
  // nothing (the button was disabled, with no explanation) — which read
  // as the app freezing. Now the button always responds: if something's
  // missing, it flags which section needs attention instead of no-op'ing.
  const [attemptedStart, setAttemptedStart] = useState(false);
  const showProgramOffer = assignedProgram && selectedLocation && !skipProgram;

  // Each answered question auto-scrolls so its own heading sits at the
  // top of the screen — the newly-revealed next question lands right
  // below it, already in view, instead of being left off-screen below
  // the fold. Scrolling to the question just answered (rather than the
  // new one) keeps that one visible too, matching "previous question up
  // top, followed by the next one."
  const locationHeadingRef = useRef(null);
  const modeHeadingRef = useRef(null);
  const activitiesHeadingRef = useRef(null);
  const flexActivitiesHeadingRef = useRef(null);
  const groupsHeadingRef = useRef(null);
  // Flexibility: muscles are optional once an activity is picked, so the list stays folded until it is needed or tapped.
  const [flexMusclesToggle, setFlexMusclesToggle] = useState(null);
  // Once answered, the location and workout-type steps fold into one line of chips (tap a chip to change it).
  const [editLoc, setEditLoc] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const styleHeadingRef = useRef(null);
  function scrollHeadingToTop(ref) {
    requestAnimationFrame(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
  useEffect(() => { if (selectedLocation) scrollHeadingToTop(locationHeadingRef); }, [selectedLocation]);
  useEffect(() => { if (movementMode) scrollHeadingToTop(modeHeadingRef); }, [movementMode]);
  useEffect(() => { if (selectedActivities.length > 0) scrollHeadingToTop(activitiesHeadingRef); }, [selectedActivities.length]);
  useEffect(() => { if (selectedFlexActivities.length > 0) scrollHeadingToTop(flexActivitiesHeadingRef); }, [selectedFlexActivities.length]);
  useEffect(() => { if (selectedGroups.length > 0) scrollHeadingToTop(groupsHeadingRef); }, [selectedGroups.length]);
  useEffect(() => { if (selectedStyle) scrollHeadingToTop(styleHeadingRef); }, [selectedStyle]);

  const needsGroups = movementMode === 'Resistance' || movementMode === 'Combined' || movementMode === 'Flexibility';
  const needsActivities = movementMode === 'Aerobic';
  const needsFlexActivities = movementMode === 'Flexibility';
  const needsStyle = movementMode === 'Resistance' || movementMode === 'Combined';
  // Once muscles and a goal are both picked, they fold into two chips (tap one to change), like location and type above.
  const [editSel, setEditSel] = useState(false);
  const foldedSel = needsStyle && Boolean(selectedStyle) && selectedGroups.length > 0 && !editSel && !planning;

  const styleMissing = attemptedStart && needsStyle && !selectedStyle;
  const groupsMissing = attemptedStart && needsGroups && selectedGroups.length === 0 && !(movementMode === 'Flexibility' && selectedFlexActivities.length > 0);
  const activitiesMissing = attemptedStart && needsActivities && selectedActivities.length === 0;
  const flexActivitiesMissing = attemptedStart && needsFlexActivities && selectedFlexActivities.length === 0 && selectedGroups.length === 0;
  const modeMissing = attemptedStart && selectedLocation && !movementMode;

  function handleStartClick() {
    if (canStart) { onStart(); return; }
    setAttemptedStart(true);
  }

  const isToday = selectedDate === todayLocalISO();
  const friendlyDate = new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

  return (
    <div data-tour={dataTour} style={{ background: INK_2, borderTop: `2px solid ${SKY}` }} className="rounded-lg px-4 py-3 mb-2">
      <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2">
        {!planning && (
          <button
            onClick={() => onSelectDate(todayLocalISO())}
            style={{ background: isToday ? SKY : INK_3, color: isToday ? INK : PAPER_DIM }}
            className="rounded-full px-3 py-1 text-[13px] font-medium"
          >
            Today
          </button>
        )}
        <div className="relative">
          <button
            type="button"
            tabIndex={-1}
            style={{ background: !isToday || planning ? SKY : INK_3, color: !isToday || planning ? INK : PAPER_DIM }}
            className="rounded-full px-3 py-1 text-[13px] font-medium"
          >
            {planning ? friendlyDate : isToday ? 'Past Date' : friendlyDate}
          </button>
          {/* An invisible native date input sits directly on top of the
              button so tapping it opens the OS calendar picker in one
              tap, instead of first revealing this input and requiring a
              second tap on it. */}
          <input
            type="date"
            value={selectedDate}
            {...(planning ? { min: todayLocalISO() } : { max: todayLocalISO() })}
            onChange={(e) => { if (e.target.value) onSelectDate(e.target.value); }}
            style={{ colorScheme: 'dark' }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>
        {selectedLocation && !showProgramOffer && !editLoc && (
          <button onClick={() => setEditLoc(true)} style={{ background: INK_3, color: PAPER }} className="rounded-full px-3 py-1 text-[13px] font-medium">
            {locationEmojis(selectedLocation, gender)[0]} {selectedLocation}
          </button>
        )}
        {selectedLocation && !showProgramOffer && !editLoc && movementMode && !editMode && (
          <button onClick={() => setEditMode(true)} style={{ background: INK_3, color: PAPER }} className="rounded-full px-3 py-1 text-[13px] font-medium">
            {MODE_EMOJI[movementMode]} {modeLabel(movementMode)}
          </button>
        )}
      </div>
      {(!selectedLocation || editLoc) && (<>
      <div ref={locationHeadingRef} style={{ color: PAPER }} className="text-base font-medium mb-2 text-center">
        {planning ? 'Where will you move?' : isToday ? 'Where are we moving today?' : 'Where did you move?'}
      </div>
      <div className="grid grid-cols-3 gap-2 mb-3">
        {WORKOUT_LOCATIONS.map((loc) => {
          const selected = selectedLocation === loc;
          const [left] = locationEmojis(loc, gender);
          return (
            <button
              key={loc}
              onClick={() => { onSelectLocation(selected ? '' : loc); setEditLoc(false); }}
              style={{ background: selected ? SKY : INK_3, color: selected ? INK : PAPER }}
              className="rounded-xl px-1.5 py-2 text-sm font-medium flex flex-col items-center justify-center gap-0.5 leading-tight"
            >
              <span className="text-lg leading-none">{left}</span>
              {/* Always two lines (last word on the second) so all three tiles match. */}
              <span>{loc.split(' ').slice(0, -1).join(' ')}<br />{loc.split(' ').slice(-1)[0]}</span>
            </button>
          );
        })}
      </div>
      </>)}

      {showProgramOffer && (
        <div style={{ background: INK_3, borderLeft: `3px solid ${LIME}` }} className="rounded-md px-4 py-3 mb-5 text-center">
          <div style={{ color: LIME }} className="text-sm uppercase tracking-wide mb-1">Greg Assigned</div>
          <div style={{ color: PAPER }} className="text-sm font-medium mb-3">{assignedProgram.name}</div>
          <button
            onClick={() => onStartAssignedProgram(selectedLocation)}
            style={{ background: LIME, color: INK }}
            className="w-full rounded-md py-2.5 text-sm font-medium mb-2"
          >
            Start assigned plan
          </button>
          <button onClick={() => setSkipProgram(true)} style={{ color: TEXT_SOFT }} className="w-full text-sm py-1 underline">
            Build my own instead
          </button>
        </div>
      )}

      {selectedLocation && !showProgramOffer && (
        <>
          {(!movementMode || editMode) && (<>
          <div ref={modeHeadingRef} style={{ color: modeMissing ? BRICK : PAPER }} className="text-sm font-medium mb-1.5 text-center">
            What kind of workout?{modeMissing ? ' Pick one to continue' : ''}
          </div>
          <div className="grid grid-cols-4 gap-1.5 mb-2">
            {['Aerobic', 'Resistance', 'Flexibility', 'Combined'].map((mode) => {
              const selected = movementMode === mode;
              return (
                <button
                  key={mode}
                  onClick={() => { onSelectMode(mode); setEditMode(false); }}
                  style={{ background: selected ? SKY : INK_3, color: selected ? INK : PAPER }}
                  className="rounded-xl px-0.5 py-2 flex flex-col items-center gap-0.5"
                >
                  <span className="text-lg leading-none">{MODE_EMOJI[mode]}</span>
                  <span className="text-[13px] font-medium">{modeLabel(mode)}</span>
                </button>
              );
            })}
          </div>
          </>)}
          {movementMode === 'Combined' && (
            <div className="mb-5">
              <div style={{ color: TEXT_SOFT }} className="text-sm text-center mb-2 flex items-center justify-center gap-1.5">
                How should the aerobic work fit in?
                <button onClick={() => setShowCombinedInfo(true)} style={{ color: SKY }} className="p-1 -m-1" title="Serial vs. Integrated"><Info size={14} /></button>
              </div>
              <div className="flex gap-2 mb-1.5">
                {[
                  { key: 'serial', label: 'Serial' },
                  { key: 'integrated', label: 'Integrated' },
                ].map(({ key, label }) => {
                  const selected = key === 'serial' ? combinedLayout === 'serial' : combinedLayout.startsWith('integrated');
                  return (
                    <button
                      key={key}
                      onClick={() => (key === 'serial' ? onSelectCombinedLayout('serial') : setAskIntegrated(true))}
                      style={{ background: selected ? SKY : INK_3, color: selected ? INK : PAPER }}
                      className="flex-1 rounded-md py-2.5 text-sm font-medium"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <div style={{ color: TEXT_SOFT }} className="text-sm text-center">
                {combinedLayout === 'serial' && 'Resistance and aerobic blocks, one after the other.'}
                {combinedLayout === 'integrated-exercises' && `${combinedActivity ? combinedActivity.split('|')[0] : 'Aerobic'} bursts woven in between exercises.`}
                {combinedLayout === 'integrated-sets' && `${combinedActivity ? combinedActivity.split('|')[0] : 'Aerobic'} bursts woven in between sets.`}
                {!combinedLayout && 'Serial: blocks back to back. Integrated: aerobic mixed into your lifting.'}
              </div>
            </div>
          )}
          {showCombinedInfo && (
            <Portal>
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setShowCombinedInfo(false)}>
                <div style={{ background: 'rgba(0,0,0,0.5)' }} className="absolute inset-0" />
                <div style={{ background: INK_2 }} className="relative w-full max-w-sm rounded-xl p-5" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between mb-3">
                    <div style={{ color: SKY }} className="text-sm font-medium uppercase tracking-wide">Serial Vs. Integrated</div>
                    <button onClick={() => setShowCombinedInfo(false)} style={{ color: TEXT_SOFT }} className="p-1 -m-1"><X size={18} /></button>
                  </div>
                  <div style={{ color: PAPER }} className="text-sm leading-relaxed space-y-3">
                    <p><strong>Serial:</strong> one type at a time, like a run and then your lifts.</p>
                    <p><strong>Integrated:</strong> cardio bursts mixed in between exercises or sets.</p>
                  </div>
                </div>
              </div>
            </Portal>
          )}
          {askIntegrated && (
            <Portal>
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={closeIntegrated}>
                <div style={{ background: 'rgba(0,0,0,0.5)' }} className="absolute inset-0" />
                <div style={{ background: INK_2 }} className="relative w-full max-w-sm rounded-xl p-5" onClick={(e) => e.stopPropagation()}>
                  {!pendingLayout ? (
                    <>
                      <div style={{ color: PAPER }} className="text-base font-medium mb-1">Where should the aerobic work go?</div>
                      <div style={{ color: TEXT_SOFT }} className="text-sm mb-4">You can always add or remove it as you go.</div>
                      <div className="space-y-2">
                        {[
                          { key: 'integrated-exercises', label: 'Between Exercises' },
                          { key: 'integrated-sets', label: 'Between Sets' },
                        ].map(({ key, label }) => (
                          <button
                            key={key}
                            onClick={() => setPendingLayout(key)}
                            style={{ background: INK_3, color: PAPER }}
                            className="w-full rounded-md py-3 text-sm font-medium"
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : pendingActivity ? (
                    <>
                      <div style={{ color: PAPER }} className="text-base font-medium mb-1">{pendingActivity}: how hard, how long?</div>
                      <div style={{ color: TEXT_SOFT }} className="text-sm mb-4">Your usual burst — you'll log it with one tap.</div>
                      <div className="flex items-center gap-1.5 mb-3">
                        {['Light', 'Moderate', 'Vigorous'].map((lvl) => (
                          <button
                            key={lvl}
                            onClick={() => setPendingIntensity(lvl)}
                            style={{ background: pendingIntensity === lvl ? AMBER : INK_3, color: pendingIntensity === lvl ? ON_AMBER : PAPER_DIM }}
                            className="flex-1 py-2 rounded-md text-sm"
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                      <label className="flex items-center justify-center gap-2 mb-4">
                        <input
                          type="number"
                          inputMode="numeric"
                          value={pendingMinutes}
                          onChange={(e) => setPendingMinutes(e.target.value === '' ? '' : Number(e.target.value))}
                          style={{ background: INK_3, color: PAPER, fontFamily: 'Outfit, sans-serif' }}
                          className="w-16 rounded-md px-2 py-2 text-sm outline-none text-center"
                        />
                        <span style={{ color: TEXT_SOFT }} className="text-sm">minutes</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <button onClick={() => setPendingActivity(null)} style={{ color: TEXT_SOFT }} className="text-sm py-2.5 px-3">Back</button>
                        <button
                          onClick={() => {
                            onSelectCombinedLayout(pendingLayout);
                            onSelectCombinedActivity(`${pendingActivity}|${pendingIntensity}|${Number(pendingMinutes) > 0 ? Number(pendingMinutes) : 5}`);
                            closeIntegrated();
                          }}
                          style={{ background: AMBER, color: ON_AMBER }}
                          className="flex-1 rounded-md py-2.5 text-sm font-medium"
                        >
                          Done
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ color: PAPER }} className="text-base font-medium mb-1">What will you do {pendingLayout === 'integrated-sets' ? 'between sets' : 'between exercises'}?</div>
                      <div style={{ color: TEXT_SOFT }} className="text-sm mb-4">Same thing every time? Pick it for a one-tap button.</div>
                      <div className="flex flex-wrap gap-1.5 mb-3">
                        {AEROBIC_ACTIVITIES_QUICK.slice(0, 10).map((a) => (
                          <button
                            key={a}
                            onClick={() => setPendingActivity(a)}
                            style={{ background: INK_3, color: PAPER }}
                            className="px-3 py-2 rounded-full text-sm"
                          >
                            {a}
                          </button>
                        ))}
                      </div>
                      <button
                        onClick={() => { onSelectCombinedLayout(pendingLayout); onSelectCombinedActivity(''); closeIntegrated(); }}
                        style={{ background: INK_3, color: AMBER }}
                        className="w-full rounded-md py-3 text-sm font-medium"
                      >
                        I'll choose each time
                      </button>
                    </>
                  )}
                </div>
              </div>
            </Portal>
          )}
        </>
      )}

      {selectedLocation && !showProgramOffer && needsActivities && (
        <>
          <div ref={activitiesHeadingRef} style={{ color: activitiesMissing ? BRICK : PAPER }} className="text-base font-medium mb-3 text-center">
            What are you doing?{activitiesMissing ? ' Pick at least one' : ''}
          </div>
          <ActivityPicker
            selectedActivities={selectedActivities}
            onToggleActivity={onToggleActivity}
            customActivities={customActivities}
            onAddCustomActivity={onAddCustomActivity}
            onRemoveCustomActivity={onRemoveCustomActivity}
          />
        </>
      )}

      {selectedLocation && !showProgramOffer && needsFlexActivities && (
        <>
          <div ref={flexActivitiesHeadingRef} style={{ color: flexActivitiesMissing ? BRICK : PAPER }} className="text-base font-medium mb-3 text-center">
            What kind of flexibility work?{flexActivitiesMissing ? ' Pick at least one' : ''}
          </div>
          <ActivityPicker
            baseActivities={FLEXIBILITY_ACTIVITIES}
            selectedActivities={selectedFlexActivities}
            onToggleActivity={onToggleFlexActivity}
            customActivities={customFlexActivities}
            onAddCustomActivity={onAddCustomActivity}
            onRemoveCustomActivity={onRemoveCustomActivity}
          />
          {selectedFlexActivities.includes('Foam Rolling') && selectedGroups.length === 0 && (
            <div className="mt-3">
              <div style={{ color: PAPER }} className="text-base font-medium mb-2 text-center">What are we rolling?</div>
              <div className="grid grid-cols-3 gap-2">
                {['Upper Body', 'Lower Body', 'Full Body'].map((r) => (
                  <button
                    key={r}
                    onClick={() => onFoamRegion(r)}
                    style={{ background: foamRegion === r ? SKY : INK_3, color: foamRegion === r ? INK : PAPER }}
                    className="rounded-xl py-2.5 text-sm font-medium"
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {selectedLocation && !showProgramOffer && foldedSel && (
        <div className="flex flex-wrap items-center justify-center gap-2 mb-3 mt-1">
          <button onClick={() => setEditSel(true)} style={{ background: INK_3, color: PAPER }} className="rounded-full px-3 py-1.5 text-sm font-medium max-w-full truncate">{selectedGroups.length > 3 ? `${selectedGroups.slice(0, 3).join(', ')} +${selectedGroups.length - 3}` : selectedGroups.join(', ')}</button>
          <button onClick={() => setEditSel(true)} style={{ background: INK_3, color: PAPER }} className="rounded-full px-3 py-1.5 text-sm font-medium">{STYLE_EMOJI[selectedStyle]} {selectedStyle}</button>
        </div>
      )}

      {selectedLocation && !showProgramOffer && needsGroups && !foldedSel && (
        <>
          {(() => {
            const foldable = movementMode === 'Flexibility';
            const open = !foldable || (flexMusclesToggle ?? groupsMissing);
            const summary = selectedGroups.length ? selectedGroups.join(', ') : selectedFlexActivities.length ? 'optional' : 'tap to choose';
            return (
              <>
                {foldable ? (
                  <button
                    ref={groupsHeadingRef}
                    onClick={() => setFlexMusclesToggle(!open)}
                    style={{ color: groupsMissing ? BRICK : PAPER }}
                    className="w-full flex items-center justify-center gap-2 text-base font-medium mt-2 mb-3 min-w-0"
                  >
                    <span className="shrink-0">Which muscles?{groupsMissing ? ' Pick at least one' : ''}</span>
                    {!open && <span style={{ color: TEXT_SOFT }} className="text-sm font-normal truncate">{summary}</span>}
                    {open ? <ChevronUp size={16} color={TEXT_SOFT} className="shrink-0" /> : <ChevronDown size={16} color={TEXT_SOFT} className="shrink-0" />}
                  </button>
                ) : (
                  <div ref={groupsHeadingRef} style={{ color: groupsMissing ? BRICK : PAPER }} className="text-base font-medium mb-3 text-center mt-2">
                    Which muscles?{groupsMissing ? ' Pick at least one' : ''}
                  </div>
                )}
                {open && (
                  <>
                    <MuscleGroupPicker selectedGroups={selectedGroups} onToggleGroup={onToggleGroup} />
                    {pickSuggestion && onPickGroups && selectedGroups.length === 0 && (
                      <button onClick={() => onPickGroups(pickSuggestion.groups)} style={{ background: INK_3, color: SKY }} className="w-full rounded-md px-4 py-2.5 mt-3 text-sm text-center">
                        Fill in my week: {pickSuggestion.label}
                      </button>
                    )}
                  </>
                )}
                {recoveryHits.size > 0 && (open || selectedGroups.length > 0) && (
                  <div style={{ background: INK_3, color: PAPER_DIM }} className="rounded-md px-4 py-2.5 mt-3 text-sm text-center">
                    {[...recoveryHits.entries()].slice(0, 3).map(([g, h]) => `${g} ${h < 24 ? 'today' : 'yesterday'}`).join(', ')}. Muscles recover best with about 48 hours between sessions. Your call!
                  </div>
                )}
              </>
            );
          })()}
        </>
      )}

      {selectedLocation && needsStyle && !foldedSel && (
        <>
          <div ref={styleHeadingRef} style={{ color: styleMissing ? BRICK : PAPER }} className="text-base font-medium text-center mb-2 mt-2">
            What's the goal?{styleMissing ? ' Pick one to continue' : ''}
          </div>
          <div className="grid grid-cols-3 gap-2 mb-2">
            {TRAINING_STYLES.map((style) => {
              const selected = selectedStyle === style;
              return (
                <button
                  key={style}
                  onClick={() => { onSelectStyle(style); setEditSel(false); }}
                  style={{
                    background: selected ? SKY : INK_3,
                    outline: styleMissing ? `1.5px solid ${BRICK}` : 'none',
                  }}
                  className="text-center rounded-xl px-1 py-2.5 flex flex-col items-center gap-0.5"
                >
                  <span className="text-lg leading-none">{STYLE_EMOJI[style]}</span>
                  <span style={{ color: selected ? INK : PAPER }} className="text-sm font-medium">{style}</span>
                  <span style={{ color: selected ? INK : TEXT_SOFT }} className="text-xs">{STYLE_CONFIG[style].reps.replace('-', '–')} reps</span>
                </button>
              );
            })}
          </div>
          {selectedStyle && (
            <div style={{ color: TEXT_SOFT }} className="text-[13px] text-center mb-3">
              {STYLE_CONFIG[selectedStyle].blurb} {STYLE_CONFIG[selectedStyle].nsca}.
            </div>
          )}
        </>
      )}

      {((needsStyle && selectedLocation && selectedStyle) || (movementMode === 'Flexibility' && (selectedGroups.length > 0 || selectedFlexActivities.includes('Foam Rolling')))) && !showProgramOffer && (
        <div className="flex items-center gap-2 mb-3">
          <button
            onClick={() => onToggleCleanSlate(false)}
            style={{ background: !cleanSlate ? SKY : INK_3, color: !cleanSlate ? INK : PAPER_DIM }}
            className="flex-1 rounded-md py-2 text-sm font-medium"
          >
            Suggested workout
          </button>
          <button
            onClick={() => onToggleCleanSlate(true)}
            style={{ background: cleanSlate ? SKY : INK_3, color: cleanSlate ? INK : PAPER_DIM }}
            className="flex-1 rounded-md py-2 text-sm font-medium"
          >
            Clean slate
          </button>
        </div>
      )}

      {planning && (movementMode === 'Aerobic' || movementMode === 'Combined') && (
        <div className="mb-4">
          <div style={{ color: PAPER }} className="text-base font-medium mb-2 text-center">
            How long{movementMode === 'Combined' ? ' is the aerobic part' : ''}?
          </div>
          <div className="flex justify-center gap-1.5">
            {PLAN_MINUTE_OPTIONS.map((m) => (
              <button
                key={m}
                onClick={() => onPlanMinutes(m)}
                style={{ background: planMinutes === m ? SKY : INK_3, color: planMinutes === m ? INK : PAPER_DIM }}
                className="flex-1 rounded-full py-2 text-sm font-medium"
              >
                {m}
              </button>
            ))}
          </div>
          <div style={{ color: TEXT_SOFT }} className="text-xs text-center mt-1">minutes</div>
        </div>
      )}

      {!showProgramOffer && (
        <button
          onClick={handleStartClick}
          style={{ background: canStart ? SKY : INK_3, color: canStart ? INK : TEXT_SOFT }}
          className="w-full rounded-xl py-2.5 text-base font-medium"
        >
          {planning ? '📅 Save Plan' : <>🪩 Log Workout{startEmoji}</>}
        </button>
      )}
      {!showProgramOffer && !canStart && (
        <div style={{ color: TEXT_SOFT }} className="text-[13px] text-center mt-1">
          {!selectedLocation ? 'First, pick where you are moving.'
            : !movementMode ? 'Next, pick a type of workout.'
            : movementMode === 'Aerobic' ? 'Pick an activity to get started.'
            : movementMode === 'Flexibility' ? 'Pick a muscle or an activity to get started.'
            : selectedGroups.length === 0 ? 'Pick at least one muscle to get started.'
            : !selectedStyle ? 'Pick a goal to get started.'
            : movementMode === 'Combined' && !combinedLayout ? 'Pick how to mix them to get started.' : ''}
        </div>
      )}
    </div>
  );
}

// Plain-words suggestions shown at the top of a lifting workout: from the
// program session it came from, or the general guide for its training style.
function workoutGuide(workout) {
  if (!workout) return null;
  const dash = (x) => String(x).replace('-', '–');
  try {
    const raw = localStorage.getItem(`groove:programSession:${workout.id}`);
    if (raw) {
      const m = JSON.parse(raw);
      if (m.aerobic) {
        const a = m.aerobic;
        if (a.run) return { title: `${m.program} · ${m.name}`, lines: [a.line, `About ${a.minutes} min. Log your run when you finish.`] };
        const lines = [`${a.minutes} min · ${a.zone} · ${a.zoneText}`];
        if (a.intervals) lines.push(`${a.intervals} (hard ${a.hardText}${a.easyText ? `, easy ${a.easyText}` : ''})`);
        lines.push('Any activity you enjoy that keeps you in this range.');
        return { title: `${m.program} · ${m.name}`, lines };
      }
      const lines = [`${m.exercises} exercises · ${m.main.sets} × ${dash(m.main.reps)} · RPE ${dash(m.main.rpe)} · rest ${dash(m.main.rest)}`];
      if (m.sec) lines.push(`Second lift ${m.sec.sets} × ${dash(m.sec.reps)} · RPE ${dash(m.sec.rpe)} · rest ${dash(m.sec.rest)}`);
      if (m.acc) lines.push(`Accessories ${m.acc.sets} × ${dash(m.acc.reps)} · RPE ${dash(m.acc.rpe)}`);
      return { title: `${m.program} · ${m.name}`, lines, deload: m.phase === 'Deload' };
    }
  } catch { /* ignore */ }
  // Foam rolling sessions: one line on how to roll, and where the how-to lives.
  if (workout.movementMode === 'Flexibility' && (workout.plan || []).some((e) => e && /^Foam Roll:/.test(e.name || '') && e.type === 'flexibility')) {
    return { title: null, lines: ['Roll slowly and pause 20–30 sec on tender spots. Open a roll and tap ⓘ for how.'] };
  }
  const cfg = STYLE_CONFIG[workout.style];
  // A clean slate is yours to build: no "Suggested: ..." line, just where to start.
  if ((workout.movementMode === 'Resistance' || workout.movementMode === 'Combined') && isCleanSlateWorkout(workout.id)) {
    return { title: null, lines: ['Clean slate: add your first exercise below.'] };
  }
  if ((workout.movementMode === 'Resistance' || workout.movementMode === 'Combined') && isPastedWorkout(workout.id)) {
    return { title: null, lines: ['Your pasted workout. Tap Add to Workout to add more.'] };
  }
  if ((workout.movementMode === 'Resistance' || workout.movementMode === 'Combined') && cfg?.suggest) {
    const lines = [`Suggested: ${cfg.suggest}`];
    try {
      const r = JSON.parse(localStorage.getItem(`groove:readiness:${workout.id}`) || 'null');
      if (r) {
        const names = (r.areas || []).map((id) => areaLabel(id)).filter(Boolean).map((l) => l.toLowerCase());
        const inj = (r.injuries || []).map((l) => l.toLowerCase());
        const bits = [names.length ? `built around ${names.join(', ')}` : '', inj.length ? `working around ${inj.join(', ')}` : '', r.tired ? 'a lighter session' : ''].filter(Boolean);
        if (bits.length) lines.push(`Adjusted: ${bits.join(' · ')}`);
      }
    } catch { /* ignore */ }
    return { title: null, lines };
  }
  return null;
}

function ActiveWorkout({
  guide, onChangeLocation, onSkipDeload,
  combinedLayout,
  combinedActivity: combinedActivityRaw,
  workout, exercises, sets, lastPerformance, bodyweight, hrZones,
  onLogSet, onDeleteSet, onUpdateSet, onReplace, onNewSuggestion, onMoveGroup, onReorderGroup, onPairExisting, onPairNew, onPairCardio, onUnpair,
  onAddExercise, onAddSuperset, onAddAerobic, onAddFlexibility, onAddStretch, onAddWarmup,
  onAddWarmupDrill, onRenameWarmupDrill, onRemoveWarmupDrill, onReorderWarmupDrill,
  onRemoveExercise, onFinish, onFinishSoon, onDiscard, onProgress, recentLifts,
}) {
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState(false);
  const [addMode, setAddMode] = useState(null); // 'resistance' | 'superset' | 'aerobic' | 'flexibility'
  // The "Add Resistance Exercise" button splits in place into "Single
  // Exercise" / "Superset" instead of navigating to a separate chooser
  // card — tapping anywhere outside it collapses it back.
  const [splitAddOpen, setSplitAddOpen] = useState(false);
  const [serialAeroOpen, setSerialAeroOpen] = useState(false);
  const splitAddRef = useRef(null);
  useEffect(() => {
    if (!splitAddOpen) return;
    function onDocPointerDown(e) {
      if (splitAddRef.current && !splitAddRef.current.contains(e.target)) setSplitAddOpen(false);
    }
    document.addEventListener('pointerdown', onDocPointerDown);
    return () => document.removeEventListener('pointerdown', onDocPointerDown);
  }, [splitAddOpen]);
  const [swapIndex, setSwapIndex] = useState(null);
  const [pairIndex, setPairIndex] = useState(null); // an exercise being turned into a superset
  const [pairPicking, setPairPicking] = useState(false);
  // The one exercise currently expanded for logging — the rest stay
  // collapsed to a single numbered row. Starts on the first exercise so
  // there's an obvious place to begin instead of an all-collapsed list.
  const discardArm = useArmed();
  // Remember which exercise was open, so reopening the app lands right back on it.
  const groupMemoryKey = `groove:activeGroup:${workout.id}`;
  const [activeGroupKey, setActiveGroupKey] = useState(() => {
    try { return localStorage.getItem(groupMemoryKey) || null; } catch { return null; }
  });
  // Exercises ticked off with the check button (stay green after reopening).
  const doneMemoryKey = `groove:doneGroups:${workout.id}`;
  const [doneKeys, setDoneKeys] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(doneMemoryKey) || '[]')); } catch { return new Set(); }
  });
  useEffect(() => {
    try { localStorage.setItem(doneMemoryKey, JSON.stringify([...doneKeys])); } catch { /* storage blocked */ }
  }, [doneKeys, doneMemoryKey]);
  // Un-checked on purpose (even though its sets were all logged): stays not-done until ticked again.
  const undoneMemoryKey = `groove:undoneGroups:${workout.id}`;
  const [undoneKeys, setUndoneKeys] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(undoneMemoryKey) || '[]')); } catch { return new Set(); }
  });
  useEffect(() => {
    try { localStorage.setItem(undoneMemoryKey, JSON.stringify([...undoneKeys])); } catch { /* storage blocked */ }
  }, [undoneKeys, undoneMemoryKey]);
  const markDone = (k) => {
    setDoneKeys((prev) => (prev.has(k) ? prev : new Set(prev).add(k)));
    setUndoneKeys((prev) => { if (!prev.has(k)) return prev; const n = new Set(prev); n.delete(k); return n; });
  };
  // After ticking an exercise off, the next unfinished one opens and scrolls into view.
  const advanceFrom = (gi) => {
    const next = groupInfoRef.current.slice(gi + 1).find((g) => !g.complete && g.type !== 'warmup' && g.key !== undefined);
    if (next) { setActiveGroupKey(next.key); setPendingScrollKey(next.key); }
  };
  const unmarkDone = (k) => {
    setDoneKeys((prev) => { if (!prev.has(k)) return prev; const n = new Set(prev); n.delete(k); return n; });
    setUndoneKeys((prev) => (prev.has(k) ? prev : new Set(prev).add(k)));
  };
  // Filled in while the cards render: each exercise's key and whether it's complete.
  const groupInfoRef = useRef([]);
  // On reopening a workout already underway with nothing left open, open the
  // first exercise that isn't complete yet.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (autoOpened.current) return;
    autoOpened.current = true;
    if (activeGroupKey || sets.length === 0) return;
    // Prefer the first unfinished exercise after the last finished one, so
    // a skipped warm-up above doesn't pull you back up the list.
    const info = groupInfoRef.current.filter((g) => g.type !== 'warmup');
    const lastDone = info.map((g) => g.complete).lastIndexOf(true);
    const next = info.slice(lastDone + 1).find((g) => !g.complete) || info.find((g) => !g.complete);
    if (next) setActiveGroupKey(next.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      if (activeGroupKey) localStorage.setItem(groupMemoryKey, activeGroupKey);
      else localStorage.removeItem(groupMemoryKey);
    } catch { /* storage blocked */ }
  }, [activeGroupKey, groupMemoryKey]);
  // Drag-to-reorder: the dragged card follows the finger via a live
  // translateY (dragOffsetY) rather than snapping the list around mid-
  // drag — the actual reorder only happens once, on release, based on
  // where the card ended up. groupRefs tracks each rendered group's DOM
  // node so drop-time can measure which slot the pointer is over.
  const groupRefs = useRef([]);
  const dragStateRef = useRef(null);
  const [draggingIndex, setDraggingIndex] = useState(null);
  const [reorder, setReorder] = useState(false); // drag handles only show while reordering
  // A suggested lifting workout can be swapped for a whole new suggestion until the first lift is logged.
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestNote, setSuggestNote] = useState('');
  const [locAsk, setLocAsk] = useState(null); // the new place, while we ask whether to swap the lifts for it
  const canShuffle = Boolean(onNewSuggestion) && !isCleanSlateWorkout(workout.id) && !isPastedWorkout(workout.id)
    && !(() => { try { return JSON.parse(localStorage.getItem(`groove:programSession:${workout.id}`) || 'null')?.aerobic; } catch { return null; } })()
    && exercises.some((e) => e.type === 'resistance') && !exercises.some((e) => e.supersetId)
    && !sets.some((x) => x.movementType !== 'aerobic' && x.movementType !== 'flexibility');
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [undoMove, setUndoMove] = useState(null); // the last drag, so a slip can be taken back
  const undoRef = useRef(null);
  const [dragTo, setDragTo] = useState(null); // where the dragged card would land, so the others part to leave a gap
  const [dragH, setDragH] = useState(0);

  // React attaches its synthetic touchstart/touchmove listeners as
  // passive by default, so e.preventDefault() inside an onTouchMove prop
  // silently does nothing — touch-action:none was carrying the entire
  // burden of blocking native scroll, with no fallback if the browser's
  // gesture-arbitration timing didn't cooperate. Registering the
  // move/end listeners on window directly (passive:false, same pattern
  // as native drag-and-drop libraries) makes preventDefault actually work
  // and decouples the gesture from any particular DOM node staying
  // mounted/unchanged for its whole duration — both plausible sources of
  // the drag working only "some of the time."
  // Hold an exercise for about half a second to pick it up and drag it, without opening Reorder first.
  const lpRef = useRef({ timer: null, x: 0, y: 0, touch: null });
  function pressStart(e, gi, group, gKey) {
    clearTimeout(lpRef.current.timer);
    if (group[0].type === 'warmup' || groups.length < 2 || draggingIndex != null) return;
    // An open exercise is where the numbers get typed, so only closed rows can be picked up by holding.
    if (activeGroupKey === gKey) return;
    const el = e.target;
    if (el.closest && (el.closest('input, textarea, select, label, a, [data-no-swipe]') || /\b(Log|Finish|Start|Stop|Restart)\b/.test(el.closest('button')?.textContent || ''))) return;
    const t = e.touches[0];
    lpRef.current = { timer: null, x: t.clientX, y: t.clientY, touch: t };
    lpRef.current.timer = setTimeout(() => {
      lpRef.current.timer = null;
      try { navigator.vibrate && navigator.vibrate(12); } catch { /* not supported */ }
      // The tap that ends the hold shouldn't also open or close the card.
      const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener('click', eat, true);
      setTimeout(() => window.removeEventListener('click', eat, true), 900);
      handleDragStart({ touches: [lpRef.current.touch] }, gi);
    }, 650);
  }
  function pressMove(e) {
    const lp = lpRef.current; if (!lp.timer) return;
    const t = e.touches[0];
    if (Math.abs(t.clientX - lp.x) > 8 || Math.abs(t.clientY - lp.y) > 8) { clearTimeout(lp.timer); lp.timer = null; } else lp.touch = t;
  }
  function pressEnd() { clearTimeout(lpRef.current.timer); lpRef.current.timer = null; }
  function handleDragStart(e, gi) {
    const t = e.touches[0];
    const scroller = document.getElementById('app-scroll');
    const state = { fromIndex: gi, startY: t.clientY, startScroll: scroller ? scroller.scrollTop : 0, lastY: t.clientY, touchId: t.identifier };
    // Where every card sits in the scrolling list right now (their layout, not the live shifting), so the landing spot
    // can be worked out as the finger moves and the other cards can part to leave a gap there.
    state.mids = groupRefs.current.map((el) => { if (!el) return 0; const r = el.getBoundingClientRect(); return r.top + r.height / 2 + (scroller ? scroller.scrollTop : 0); });
    state.to = gi;
    state.h = (groupRefs.current[gi]?.getBoundingClientRect().height || 0) + 12;
    dragStateRef.current = state;
    setDraggingIndex(gi);
    setDragOffsetY(0);
    setDragTo(gi);
    setDragH(state.h);
    function landing() {
      const y = state.lastY + (scroller ? scroller.scrollTop : 0);
      let k = 0;
      state.mids.forEach((m, i) => { if (i !== state.fromIndex && m < y) k += 1; });
      state.to = k;
      setDragTo(k);
    }

    function findTouch(ev, list) {
      return [...list].find((x) => x.identifier === state.touchId) || list[0];
    }
    const offset = () => state.lastY - state.startY + (scroller ? scroller.scrollTop - state.startScroll : 0);

    // Holding the item near the top or bottom of the screen scrolls the page, so it can be dragged anywhere
    // (the card keeps following the finger because the scroll distance is added to its offset).
    let raf = 0;
    function autoScroll() {
      if (dragStateRef.current !== state || !scroller) return;
      const box = scroller.getBoundingClientRect();
      const zone = 110;
      let v = 0;
      if (state.lastY < box.top + zone + 90) v = -Math.ceil(((box.top + zone + 90 - state.lastY) / zone) * 14);
      else if (state.lastY > box.bottom - zone) v = Math.ceil(((state.lastY - (box.bottom - zone)) / zone) * 14);
      if (v) { scroller.scrollTop += v; setDragOffsetY(offset()); landing(); }
      raf = requestAnimationFrame(autoScroll);
    }
    raf = requestAnimationFrame(autoScroll);

    function onMove(ev) {
      if (dragStateRef.current !== state) return;
      if (ev.touches.length === 0) return;
      ev.preventDefault();
      const touch = findTouch(ev, ev.touches);
      state.lastY = touch.clientY;
      setDragOffsetY(offset());
      landing();
    }

    function onEnd(ev) {
      if (dragStateRef.current === state) {
        if (state.to !== state.fromIndex) { onReorderGroup(state.fromIndex, state.to); setUndoMove({ from: state.fromIndex, to: state.to }); clearTimeout(undoRef.current); undoRef.current = setTimeout(() => setUndoMove(null), 8000); }
        dragStateRef.current = null;
        setDraggingIndex(null);
        setDragOffsetY(0);
        setDragTo(null);
      }
      cancelAnimationFrame(raf);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    }

    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd, { passive: false });
    window.addEventListener('touchcancel', onEnd, { passive: false });
  }
  // Counts UP from the moment a set is logged, rather than down from a
  // fixed target — a stalled count-up stays informative ("it's been a
  // while"), where a count-down that hits 0:00 and keeps running reads as
  // broken. Tracked by group index so the banner renders right under the
  // movement that's actually resting, not in one spot at the bottom.
  const [restStartedAt, setRestStartedAt] = useState(null);
  const [restGroupIndex, setRestGroupIndex] = useState(null);
  const [restElapsed, setRestElapsed] = useState(0);
  const [warmupOpen, setWarmupOpen] = useState(false);
  const finishArm = useArmed();

  const groups = groupPlan(exercises);
  // The warm-up parts (aerobic + dynamic drills) fold into one row; they open on tap, or when one is the active card.
  const warmupEndGi = groups.findIndex((g) => g[0].type === 'warmup');
  // A one-activity cardio workout (a walk, a run) opens its card right away: the only thing to do is type the minutes.
  useEffect(() => {
    if (activeGroupKey == null && groups.length === 1 && groups[0].length === 1 && groups[0][0].type === 'aerobic' && groups[0][0].name !== WARMUP_AEROBIC_PLACEHOLDER) {
      setActiveGroupKey(`aerobic-${groups[0][0].name}`);
    }
  });
  const warmupKeys = warmupEndGi >= 0 ? groups.slice(0, warmupEndGi + 1).map((g) => `${g[0].type || 'ex'}-${g[0].name}`) : [];
  const warmupShown = warmupOpen || warmupKeys.some((k) => activeGroupKey && String(activeGroupKey).startsWith(k));
  // An exercise counts as complete once it's ticked, or its target sets are logged
  // (cardio: anything logged). Same key rule as the cards below.
  function isGroupDone(group, groupKey) {
    if (undoneKeys.has(groupKey)) return false;
    if (doneKeys.has(groupKey)) return true;
    return group.every((m) => {
      const n = sets.filter((x) => x.exerciseName === m.name && !x.isWarmup).length;
      return n > 0 && (m.type === 'aerobic' || m.type === 'flexibility-activity' || n >= (m.sets || 1));
    });
  }
  const progressCounts = new Map();
  const doneFlags = groups.map((group) => {
    const base = group.length === 2 ? `superset-${group[0].name}-${group[1].name}` : `${group[0].type || 'ex'}-${group[0].name}`;
    const n = progressCounts.get(base) || 0;
    progressCounts.set(base, n + 1);
    return isGroupDone(group, n === 0 ? base : `${base}#${n}`);
  });
  const doneCount = doneFlags.filter(Boolean).length;
  useEffect(() => { onProgress && onProgress({ done: doneCount, total: groups.length }); }, [doneCount, groups.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // Recomputed fresh every render — see the dupeCount disambiguation below.
  const groupKeyCounts = new Map();
  groupInfoRef.current = [];

  // Nothing is expanded by default — a suggested workout starts fully
  // collapsed, and clients tap in when they're ready to log or edit.


  // Newly added exercises scroll to the top of their own card, instead
  // of leaving the page parked at the bottom where the add form was.
  const [pendingScrollKey, setPendingScrollKey] = useState(null);
  useEffect(() => {
    if (!pendingScrollKey) return;
    const id = requestAnimationFrame(() => {
      const el = [...document.querySelectorAll('[data-group-key]')].find((n) => n.dataset.groupKey === pendingScrollKey);
      if (el) { el.style.scrollMarginTop = '64px'; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); setPendingScrollKey(null); }
    });
    return () => cancelAnimationFrame(id);
  }, [pendingScrollKey, exercises]);
  // Opening any exercise brings its card to the top (below the pinned title).
  useEffect(() => { if (activeGroupKey) setPendingScrollKey(activeGroupKey); }, [activeGroupKey]);

  function closeAddForm() {
    setAddMenuOpen(false);
    setAddMode(null);
  }

  // Aerobic bursts between exercises exist only for Combined workouts;
  // plain Resistance stays resistance-only (apart from the opening
  // warm-up block). Integrated-between-sets moves the quick-add into
  // each exercise card instead of the gaps.
  const [presetName, presetIntensity, presetMinutes] = (combinedActivityRaw || '').split('|');
  const combinedActivity = presetName || '';
  const preset = presetName && presetMinutes ? { intensity: presetIntensity, minutes: Number(presetMinutes) } : null;
  const isCombined = workout.movementMode === 'Combined';
  const lifts = workout.movementMode === 'Resistance' || isCombined;
  const betweenSets = isCombined && combinedLayout === 'integrated-sets';
  // Cardio buttons between exercises belong to the Integrated layout.
  // Serial keeps blocks back to back: one "Add Aerobic" at the end instead.
  const canQuickAddAerobic = isCombined && combinedLayout === 'integrated-exercises';
  const serialBlock = isCombined && combinedLayout === 'serial';
  // insertAt is the flat planExercises index to splice the new aerobic
  // entry into — null (or past the end) just appends, so the same
  // handler covers "before the first exercise", "between two exercises",
  // and "after the last one".
  function submitQuickAerobic(name, intensity, minutes, insertAt) {
    onAddAerobic(name, '', insertAt);
    const flex = FLEX_ONLY_RE.test(name);
    onLogSet({
      exerciseName: name,
      muscleGroup: flex ? 'Flexibility' : 'Cardio',
      setNumber: 1,
      movementType: flex ? 'flexibility' : 'aerobic',
      weight: null,
      reps: null,
      durationSeconds: minutes * 60,
      lightMinutes: intensity === 'Light' ? minutes : null,
      moderateMinutes: intensity === 'Moderate' ? minutes : null,
      vigorousMinutes: intensity === 'Vigorous' ? minutes : null,
    });
  }

  function startRest(groupIndex) {
    setRestStartedAt(Date.now());
    setRestGroupIndex(groupIndex);
    setRestElapsed(0);
  }

  useEffect(() => {
    if (restStartedAt == null) return;
    const t = setInterval(() => setRestElapsed(Math.round((Date.now() - restStartedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [restStartedAt]);

  function handleResistanceLog(payload, groupIndex) {
    onLogSet(payload);
    if (payload.movementType !== 'aerobic' && getAutoStartRestTimer()) startRest(groupIndex);
  }

  const restTarget = STYLE_CONFIG[workout.style]?.restSeconds || 90;

  function RestBanner() {
    return (
      <div style={{ background: INK_2, borderLeft: `3px solid ${LIME}` }} className="rounded-md px-4 py-2.5 mb-3 flex items-center gap-3">
        <span style={{ color: LIME, fontFamily: 'Outfit, sans-serif' }} className="text-sm font-medium tabular-nums">
          Rest {Math.floor(restElapsed / 60)}:{String(restElapsed % 60).padStart(2, '0')}
        </span>
        <div style={{ color: TEXT_SOFT }} className="text-sm flex-1">
          {restElapsed < restTarget ? `Target ${Math.floor(restTarget / 60)}:${String(restTarget % 60).padStart(2, '0')}` : 'Ready when you are'}
        </div>
        <button onClick={() => { setRestStartedAt(Date.now()); setRestElapsed(0); }} style={{ color: TEXT_SOFT }} className="p-1.5" aria-label="Restart rest timer">
          <RotateCcw size={14} />
        </button>
        <button onClick={() => setRestStartedAt(null)} style={{ color: TEXT_SOFT }} className="p-1.5 -mr-1.5" aria-label="Stop rest timer">
          <X size={14} />
        </button>
      </div>
    );
  }

  return (
    <div className="mb-8">
      <div style={{ background: INK, zIndex: 5 }} className="sticky top-0 py-1 -mt-1.5 mb-2 text-center">
       <div>
        <div style={{ color: PAPER }} className="text-xl font-extrabold leading-tight truncate px-2">
          {workoutTitle(workout.muscleGroups, workout.activities)}
        </div>
        <div style={{ color: SKY }} className="text-sm">
          {[!isSameDay(workout.startedAt) && dayLabel(workout.startedAt), workout.style].filter(Boolean).map((t) => <span key={t}>{t} · </span>)}
          <button onClick={() => setEditingLocation((v) => !v)} className="underline decoration-dotted underline-offset-2" aria-label="Change Location">
            {workout.location || 'Add location'}
          </button>
        </div>
        {locAsk && canShuffle && (
          <div style={{ background: INK_2 }} className="rounded-md px-3 py-2 mt-1.5 text-sm text-center">
            <div style={{ color: PAPER }}>Moving to {locAsk}. Want a new workout for it?</div>
            <div className="flex justify-center gap-4 mt-1">
              <button onClick={() => { setLocAsk(null); setSuggestNote(''); setSuggestOpen(true); }} style={{ color: SKY }} className="font-medium underline underline-offset-2 py-1">Yes, New Suggestion</button>
              <button onClick={() => setLocAsk(null)} style={{ color: TEXT_SOFT }} className="py-1">Keep This One</button>
            </div>
          </div>
        )}
        {editingLocation && (
          <div className="flex justify-center gap-1.5 mt-1.5">
            {WORKOUT_LOCATIONS.map((loc) => (
              <button
                key={loc}
                onClick={() => { if (loc !== workout.location && canShuffle) setLocAsk(loc); onChangeLocation && onChangeLocation(loc); setEditingLocation(false); }}
                style={{ background: workout.location === loc ? SKY : INK_3, color: workout.location === loc ? INK : PAPER_DIM }}
                className="rounded-full px-3 py-1 text-sm"
              >
                {loc}
              </button>
            ))}
          </div>
        )}
       </div>
      </div>
      {guide && (
        <div className="mb-3 text-center">
          {guide.title && <div style={{ color: PAPER_DIM }} className="text-sm font-medium">{guide.title}</div>}
          {guide.lines.map((l) => <div key={l} style={{ color: TEXT_SOFT }} className="text-sm">{l}</div>)}
          {guide.deload && onSkipDeload && <button onClick={onSkipDeload} style={{ color: TEXT_SOFT }} className="text-xs underline mt-1">Not a Deload Day? Change It</button>}
        </div>
      )}

      {groups.some((g) => g[0].type !== 'warmup' && g[0].name !== WARMUP_AEROBIC_PLACEHOLDER) && <SwipeHint id="exercises">Tip: tap the ⋯ on an exercise to swap or remove it, or tap Reorder to drag them around.</SwipeHint>}
      <div className="space-y-3 mb-4">
        {canQuickAddAerobic && !addMenuOpen && groups.length > 0 && !isAerobicGroup(groups[0]) && (
          <QuickAerobicButton
            fixedName={combinedActivity} preset={preset}
            onSubmit={(name, intensity, minutes) => submitQuickAerobic(name, intensity, minutes, groups[0][0].index)}
          />
        )}
        {lifts && !addMenuOpen && groups.length > 0 && !exercises.some((e) => e.type === 'warmup') && (
          <button
            onClick={() => { onAddWarmup(); setActiveGroupKey('warmup-Dynamic Warm-up'); }}
            style={{ background: INK_2, color: VIOLET, borderLeft: `3px solid ${VIOLET}` }}
            className="w-full rounded-md py-2.5 text-sm font-medium flex items-center justify-center gap-1.5"
          >
            <Plus size={14} /> Add Dynamic Warm-up
          </button>
        )}
        {warmupEndGi >= 0 && (
          <button
            onClick={() => setWarmupOpen((v) => !(v || warmupShown))}
            style={{ background: INK_2, borderLeft: `3px solid ${VIOLET}` }}
            className="w-full rounded-md px-4 py-2.5 flex items-center justify-between text-left"
          >
            <span style={{ color: PAPER }} className="text-base font-bold">Warm-up</span>
            <span style={{ color: TEXT_SOFT }} className="text-sm flex items-center gap-1.5">
              {warmupEndGi + 1} {warmupEndGi === 0 ? 'part' : 'parts'} {warmupShown ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </span>
          </button>
        )}
        {groups.map((group, gi) => {
          const showRest = restGroupIndex === gi;
          // Keyed by name (already the app's implicit unique identifier for
          // an exercise within one workout — loggedSets/lastPerformance are
          // both looked up by name too), not by array position: `index`
          // above is reassigned by groupPlan on every render, so keying on
          // it would remount each card's local state (like the collapsed
          // "Done" toggle) whenever reordering shifted its position.
          const baseGroupKey = group.length === 2 ? `superset-${group[0].name}-${group[1].name}` : `${group[0].type || 'ex'}-${group[0].name}`;
          // generateWorkout no longer lets two groups share a name, but a
          // manually-added exercise still can — two same-key cards used to
          // make React confuse which DOM node is which, visibly corrupting
          // both drag-reorder and swipe-to-edit. Disambiguate by how many
          // times this base key has already shown up earlier in the list.
          const dupeCount = groupKeyCounts.get(baseGroupKey) || 0;
          groupKeyCounts.set(baseGroupKey, dupeCount + 1);
          const groupKey = dupeCount === 0 ? baseGroupKey : `${baseGroupKey}#${dupeCount}`;
          // Warm-up parts read a, b; the working exercises then count from 1.
          const displayIndex = warmupEndGi >= 0 ? (gi <= warmupEndGi ? String.fromCharCode(97 + gi) : gi - warmupEndGi) : gi + 1;
          const lead = group[0];
          const isDone = isGroupDone(group, groupKey);
          groupInfoRef.current.push({ key: groupKey, complete: isDone, type: lead.type });
          let card;

          if (group.length === 2) {
            card = (
              <SupersetCard
                index={displayIndex}
                members={group}
                style={workout.style}
                bodyweight={bodyweight}
                sets={sets}
                lastPerformance={lastPerformance}
                onLogSet={(payload) => handleResistanceLog(payload, gi)}
                onDeleteSet={onDeleteSet}
                onOpenSwap={setSwapIndex}
                onRemove={(index, hasLoggedSets) => onRemoveExercise(index, hasLoggedSets)}
                onSplit={() => onUnpair(group[0].index)}
                isDone={isDone}
                onDone={() => { markDone(groupKey); advanceFrom(gi); }}
                onUndo={isDone ? () => unmarkDone(groupKey) : null}
                isActive={activeGroupKey === groupKey}
                onActivate={() => setActiveGroupKey(groupKey)}
                onCollapse={() => setActiveGroupKey((k) => (k === groupKey ? null : k))}
              />
            );
          } else {
            const ex = group[0];
            const loggedSets = sets.filter((s) => s.exerciseName === ex.name);
            if (ex.type === 'warmup') {
              card = (
                <WarmupCard
                  index={displayIndex}
                  onMoveUp={gi > 0 ? () => onMoveGroup(gi, -1) : null}
                  onMoveDown={gi < groups.length - 1 ? () => onMoveGroup(gi, 1) : null}
                  exercise={ex}
                  loggedSets={loggedSets}
                  onLogSet={(payload) => onLogSet(payload)}
                  onDeleteSet={onDeleteSet}
                  onRemove={() => onRemoveExercise(ex.index, loggedSets.length > 0)}
                  onAddDrill={onAddWarmupDrill}
                  onRenameDrill={onRenameWarmupDrill}
                  onRemoveDrill={onRemoveWarmupDrill}
                  onReorderDrill={onReorderWarmupDrill}
                  isActive={activeGroupKey === groupKey}
                  onActivate={() => setActiveGroupKey(groupKey)}
                  onCollapse={() => setActiveGroupKey((k) => (k === groupKey ? null : k))}
                  onDone={() => { markDone(groupKey); advanceFrom(gi); }}
                />
              );
            } else if (ex.type === 'aerobic' || ex.type === 'flexibility-activity') {
              card = (
                <AerobicCard
                  index={displayIndex}
                  onMoveUp={gi > 0 ? () => onMoveGroup(gi, -1) : null}
                  onMoveDown={gi < groups.length - 1 ? () => onMoveGroup(gi, 1) : null}
                  exercise={ex}
                  movementType={ex.type === 'flexibility-activity' ? 'flexibility' : 'aerobic'}
                  loggedSets={loggedSets}
                  onLogSet={onLogSet}
                  onDeleteSet={onDeleteSet}
                  onRemove={() => onRemoveExercise(ex.index, loggedSets.length > 0)}
                  onOpenSwap={ex.type === 'aerobic' ? () => setSwapIndex(ex.index) : undefined}
                  onChooseActivity={ex.type === 'aerobic' && ex.name === WARMUP_AEROBIC_PLACEHOLDER ? (name) => { onReplace(ex.index, { name }); setActiveGroupKey(`aerobic-${name}`); } : undefined}
                  hrZones={hrZones}
                  isActive={activeGroupKey === groupKey}
                  onActivate={() => setActiveGroupKey(groupKey)}
                  onCollapse={() => setActiveGroupKey((k) => (k === groupKey ? null : k))}
                  isDone={isDone}
                  onDone={() => { markDone(groupKey); advanceFrom(gi); }}
                  onUndo={isDone ? () => unmarkDone(groupKey) : null}
                  onQuickAdd={canQuickAddAerobic ? (name, intensity, minutes) => submitQuickAerobic(name, intensity, minutes, (groups[gi + 1]?.[0].index) ?? exercises.length) : null}
                  onFinishSoon={groups.length === 1 && ex.type === 'aerobic' && loggedSets.length === 0 && ex.name !== WARMUP_AEROBIC_PLACEHOLDER ? onFinishSoon : null}
                />
              );
            } else if (ex.type === 'flexibility') {
              card = (
                <FlexibilityCard
                  index={displayIndex}
                  onMoveUp={gi > 0 ? () => onMoveGroup(gi, -1) : null}
                  onMoveDown={gi < groups.length - 1 ? () => onMoveGroup(gi, 1) : null}
                  exercise={ex}
                  loggedSets={loggedSets}
                  onLogSet={onLogSet}
                  onDeleteSet={onDeleteSet}
                  onOpenSwap={() => setSwapIndex(ex.index)}
                  onRemove={() => onRemoveExercise(ex.index, loggedSets.length > 0)}
                  isActive={activeGroupKey === groupKey}
                  onActivate={() => setActiveGroupKey(groupKey)}
                  onCollapse={() => setActiveGroupKey((k) => (k === groupKey ? null : k))}
                  onDone={() => { markDone(groupKey); advanceFrom(gi); }}
                  onUndo={isDone ? () => unmarkDone(groupKey) : null}
                />
              );
            } else {
              card = (
                <ExerciseCard
                  index={displayIndex}
                  onNever={() => { try { const h = JSON.parse(localStorage.getItem('groove:hiddenExercises') || '[]'); if (!h.includes(ex.name)) localStorage.setItem('groove:hiddenExercises', JSON.stringify([...h, ex.name])); } catch { /* */ } setSwapIndex(ex.index); }}
                  onMoveUp={gi > 0 ? () => onMoveGroup(gi, -1) : null}
                  onMoveDown={gi < groups.length - 1 ? () => onMoveGroup(gi, 1) : null}
                  exercise={ex}
                  style={workout.style}
                  bodyweight={bodyweight}
                  loggedSets={loggedSets}
                  last={lastPerformance(ex.name)}
                  lastFor={(v, p) => lastPerformance(ex.name, v, p)}
                  onLogSet={(payload) => handleResistanceLog({ ...payload, exerciseName: ex.name, muscleGroup: ex.muscleGroup }, gi)}
                  onDeleteSet={onDeleteSet}
                  onUpdateSet={onUpdateSet}
                  onOpenSwap={() => setSwapIndex(ex.index)}
                  onSuperset={() => setPairIndex(ex.index)}
                  modalityChoices={loggedSets.length === 0 ? modalityChoices(ex, exercises.map((e) => e.name), workout.location) : []}
                  onModalityPick={(next) => { onReplace(ex.index, next); setActiveGroupKey(`resistance-${next.name}`); }}
                  onRemove={() => onRemoveExercise(ex.index, loggedSets.length > 0)}
                  isActive={activeGroupKey === groupKey}
                  onActivate={() => setActiveGroupKey(groupKey)}
                  onCollapse={() => setActiveGroupKey((k) => (k === groupKey ? null : k))}
                  isDone={isDone}
                  onDone={() => { markDone(groupKey); advanceFrom(gi); }}
                  onUndo={isDone ? () => unmarkDone(groupKey) : null}
                  combinedActivity={combinedActivity}
                  preset={preset}
                  onQuickAerobic={betweenSets ? (name, intensity, minutes) => onLogSet({
                    exerciseName: ex.name,
                    muscleGroup: ex.muscleGroup,
                    setNumber: loggedSets.length + 1,
                    movementType: 'aerobic',
                    weight: null,
                    reps: null,
                    durationSeconds: minutes * 60,
                    distance: name,
                    lightMinutes: intensity === 'Light' ? minutes : null,
                    moderateMinutes: intensity === 'Moderate' ? minutes : null,
                    vigorousMinutes: intensity === 'Vigorous' ? minutes : null,
                  }) : null}
                />
              );
            }
          }

          const isDragging = draggingIndex === gi;
          const nextGroup = groups[gi + 1];
          const insertAfter = nextGroup ? nextGroup[0].index : exercises.length;
          return (
            <Fragment key={groupKey}>
            {gi === (warmupEndGi >= 0 ? warmupEndGi + 1 : 0) && (<>
{(groups.length > 2 || canShuffle) && (
          <div className="flex justify-between -mb-1">
            {canShuffle ? <button onClick={() => { setSuggestNote(''); setSuggestOpen(true); }} style={{ color: SKY }} className="text-sm underline underline-offset-2 py-1">New Suggestion</button> : <span />}
            {groups.length > 2 && <button onClick={() => setReorder((v) => !v)} style={{ color: reorder ? SKY : TEXT_SOFT }} className="text-sm underline underline-offset-2 py-1">{reorder ? 'Done Reordering' : 'Reorder'}</button>}
          </div>
        )}
        {undoMove && (
          <div style={{ background: INK_2, color: PAPER }} className="rounded-md px-3 py-2 text-sm flex items-center justify-between">
            <span>Exercise moved.</span>
            <button onClick={() => { onReorderGroup(undoMove.to, undoMove.from); setUndoMove(null); }} style={{ color: SKY }} className="font-medium underline underline-offset-2">Undo</button>
          </div>
        )}
        {suggestNote && <div style={{ color: PAPER_DIM, background: INK_2 }} className="rounded-md px-3 py-2 text-sm text-center">{suggestNote}</div>}
            </>)}
            <div className={warmupEndGi >= 0 && gi <= warmupEndGi && !warmupShown ? 'hidden' : 'space-y-3'}>
              <div
                data-group-key={groupKey}
                ref={(el) => (groupRefs.current[gi] = el)}
                onTouchStart={(e) => pressStart(e, gi, group, groupKey)}
                onTouchMove={pressMove}
                onTouchEnd={pressEnd}
                onTouchCancel={pressEnd}
                style={{
                  WebkitTouchCallout: 'none',
                  WebkitUserSelect: isDragging || draggingIndex != null ? 'none' : undefined,
                  opacity: isDragging ? 0.9 : 1,
                  transform: isDragging ? `translateY(${dragOffsetY}px)` : (() => {
                    // The cards between where the dragged one started and where it would land slide over by its height, opening a gap.
                    if (draggingIndex == null || dragTo == null) return 'none';
                    if (draggingIndex < dragTo && gi > draggingIndex && gi <= dragTo) return `translateY(${-dragH}px)`;
                    if (draggingIndex > dragTo && gi >= dragTo && gi < draggingIndex) return `translateY(${dragH}px)`;
                    return 'none';
                  })(),
                  position: isDragging ? 'relative' : 'static',
                  zIndex: isDragging ? 20 : 'auto',
                  boxShadow: isDragging ? '0 8px 20px rgba(0,0,0,0.25)' : 'none',
                  transition: isDragging ? 'none' : 'transform 0.18s ease',
                }}
                className="flex items-stretch gap-1 groove-lp"
              >
                {reorder && <button
                  data-no-swipe
                  onTouchStart={(e) => handleDragStart(e, gi)}
                  style={{
                    color: TEXT_SOFT,
                    touchAction: 'none',
                    // Narrower than Apple's 44pt tap-target guidance by
                    // request (it was eating real screen width, and kept
                    // catching an upward-scrolling thumb) — viable now
                    // that the actual drag-drop bug is fixed; size was
                    // never really the cause of the old reliability
                    // issue. Still suppress iOS's long-press
                    // callout/selection on it either way.
                    WebkitTouchCallout: 'none',
                    WebkitUserSelect: 'none',
                    userSelect: 'none',
                    WebkitTapHighlightColor: 'transparent',
                  }}
                  className="shrink-0 w-6 flex items-center justify-center cursor-grab active:cursor-grabbing"
                  title="Drag to reorder"
                >
                  <GripVertical size={14} />
                </button>}
                <div className="flex-1 min-w-0 space-y-3">
                  {card}
                  {showRest && <RestBanner />}
                </div>
              </div>
              {canQuickAddAerobic && !addMenuOpen && group[0].type !== 'warmup' && !isAerobicGroup(group) && !(nextGroup && isAerobicGroup(nextGroup)) && (
                <QuickAerobicButton
                  fixedName={combinedActivity} preset={preset}
                  onSubmit={(name, intensity, minutes) => submitQuickAerobic(name, intensity, minutes, insertAfter)}
                />
              )}
              {group[0].type === 'warmup' && (
                <div className="pl-6 pt-1">
                  <div style={{ borderTop: `2px dashed ${VIOLET}`, opacity: 0.4 }} />
                </div>
              )}
            </div>
            </Fragment>
          );
        })}
      </div>

      {addMenuOpen ? (
        addMode === null ? (
          <div style={{ background: INK_2 }} className="rounded-md px-4 py-3 mb-4 groove-ease-in">
            <div className="flex items-center justify-between mb-2">
              <span style={{ color: TEXT_SOFT }} className="text-sm">Add what to your workout?</span>
              <button onClick={closeAddForm} style={{ color: TEXT_SOFT }} className="text-sm underline">Cancel</button>
            </div>
            <div className="flex gap-2">
              {(!lifts || serialBlock || workout.movementMode === 'Resistance') && (
                <button onClick={() => { if (serialBlock || workout.movementMode === 'Resistance') { closeAddForm(); setSerialAeroOpen(true); } else setAddMode('aerobic'); }} style={{ background: INK_3, color: AMBER }} className="flex-1 rounded-md py-2.5 text-sm font-medium">
                  Aerobic
                </button>
              )}
              <button onClick={() => setAddMode('resistance-choice')} style={{ background: INK_3, color: SKY }} className="flex-1 rounded-md py-2.5 text-sm font-medium">
                Resistance
              </button>
              <button onClick={() => setAddMode('flexibility')} style={{ background: INK_3, color: BRICK }} className="flex-1 rounded-md py-2.5 text-sm font-medium">
                {lifts ? 'Stretch' : 'Flexibility'}
              </button>
            </div>
          </div>
        ) : addMode === 'resistance-choice' ? (
          <div style={{ background: INK_2 }} className="rounded-md px-4 py-3 mb-4">
            <div className="flex items-center justify-between mb-2">
              <span style={{ color: TEXT_SOFT }} className="text-sm">Resistance</span>
              <button onClick={() => setAddMode(null)} style={{ color: TEXT_SOFT }} className="text-sm underline">Back</button>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setAddMode('resistance')} style={{ background: INK_3, color: SKY }} className="flex-1 rounded-md py-2.5 text-sm font-medium">
                Single Exercise
              </button>
              <button onClick={() => setAddMode('superset')} style={{ background: INK_3, color: LIME }} className="flex-1 rounded-md py-2.5 text-sm font-medium">
                Superset
              </button>
            </div>
          </div>
        ) : addMode === 'resistance' ? (
          <AddExerciseForm
            muscleGroups={workout.muscleGroups}
            location={workout.location}
            onAdd={(name, group) => {
              const typed = titleCaseWords(name);
              // Whatever is typed is matched to the library first (spelling, hyphens and plurals don't matter), so a stretch or
              // foam roll typed here comes up as the same flexibility card, with the same settings, as one picked from the list.
              const known = findKnownMove(typed, group);
              if (known && known.kind !== 'lift') {
                onAddStretch(known.name, known.muscleGroup, known);
                setActiveGroupKey(`flexibility-${known.name}`);
                closeAddForm();
                return;
              }
              if (FLEX_NAME_RE.test(typed) && !known) {
                onAddFlexibility(typed);
                setActiveGroupKey(`flexibility-activity-${typed}`);
                closeAddForm();
                return;
              }
              const finalName = known?.name || typed;
              const useGroup = known && !(EXERCISE_LIBRARY[group] || []).some((e) => e.name === known.name) ? known.muscleGroup : group;
              onAddExercise(finalName, useGroup);
              setActiveGroupKey(`resistance-${finalName}`);
              setPendingScrollKey(`resistance-${finalName}`);
              closeAddForm();
            }}
            onCancel={closeAddForm}
          />
        ) : addMode === 'superset' ? (
          <AddSupersetForm
            muscleGroups={workout.muscleGroups}
            location={workout.location}
            onAdd={(a, b) => {
              const known = (x) => { const k = findKnownMove(x.name, x.muscleGroup); return k && k.kind === 'lift' ? k.name : titleCaseWords(x.name); };
              const A = { ...a, name: known(a) };
              const B = { ...b, name: known(b) };
              onAddSuperset(A, B);
              setActiveGroupKey(`superset-${A.name.trim()}-${B.name.trim()}`);
              setPendingScrollKey(`superset-${A.name.trim()}-${B.name.trim()}`);
              closeAddForm();
            }}
            onCancel={closeAddForm}
          />
        ) : addMode === 'flexibility' ? (
          <AddStretchForm
            muscleGroups={workout.muscleGroups}
            usedNames={exercises.map((e) => e.name)}
            onAddStretch={(name, group, lib) => { onAddStretch(name, group, lib); setActiveGroupKey(`flexibility-${name}`); setPendingScrollKey(`flexibility-${name}`); }}
            onAddActivity={(name) => { onAddFlexibility(name, ''); setActiveGroupKey(`flexibility-activity-${name}`); setPendingScrollKey(`flexibility-activity-${name}`); }}
            onDone={closeAddForm}
          />
        ) : (
          <AddAerobicForm
            onAdd={(name, note) => { onAddAerobic(name, note); setActiveGroupKey(`aerobic-${name.trim()}`); closeAddForm(); }}
            onCancel={closeAddForm}
          />
        )
      ) : serialAeroOpen ? (
        <QuickAerobicForm
          onCancel={() => setSerialAeroOpen(false)}
          onSubmit={(name, intensity, minutes) => { submitQuickAerobic(name, intensity, minutes, exercises.length); setSerialAeroOpen(false); }}
        />
      ) : lifts && splitAddOpen ? (
        <div ref={splitAddRef} className="flex gap-2 mb-4">
          <button
            onClick={() => { setAddMode('resistance'); setAddMenuOpen(true); setSplitAddOpen(false); }}
            style={{ background: INK_2, color: SKY, borderLeft: `3px solid ${SKY}` }}
            className="flex-1 rounded-md py-2.5 text-sm font-medium"
          >
            Single Exercise
          </button>
          <button
            onClick={() => { setAddMode('superset'); setAddMenuOpen(true); setSplitAddOpen(false); }}
            style={{ background: INK_2, color: LIME, borderLeft: `3px solid ${LIME}` }}
            className="flex-1 rounded-md py-2.5 text-sm font-medium"
          >
            Superset
          </button>
        </div>
      ) : (
        // One quiet Add button; it opens Aerobic / Resistance / Stretch so the bottom of the workout stays clean.
        <button
          onClick={() => { setAddMode(null); setAddMenuOpen(true); }}
          style={{ background: INK_2, color: SKY, borderLeft: `3px solid ${SKY}` }}
          className="w-full rounded-md py-2.5 px-1 mb-4 text-sm font-medium flex items-center justify-center gap-1"
        >
          <Plus size={13} /> Add to Workout
        </button>
      )}

      <button
        onClick={() => finishArm.press('f', onFinish)}
        data-armed={finishArm.armed === 'f'}
        style={finishArm.armed === 'f' ? { background: INK_2, color: SKY, outline: `2px solid ${SKY}`, outlineOffset: -2 } : { background: SKY, color: INK }}
        className="w-full rounded-md py-3.5 text-sm font-medium flex items-center justify-center gap-1.5 mt-6 mb-3"
      >
        <Check size={16} /> {finishArm.armed === 'f' ? 'Tap again to finish' : 'Finish Workout'}
      </button>

      <button
        onClick={() => (sets.length === 0 ? onDiscard() : discardArm.press('d', onDiscard))}
        data-armed={discardArm.armed === 'd'}
        style={discardArm.armed === 'd' ? { background: BRICK, color: PAPER } : { color: BRICK }}
        className={`w-full text-sm py-2 text-center ${discardArm.armed === 'd' ? 'rounded-md' : 'underline'}`}
      >
        {discardArm.armed === 'd' ? 'Tap again to cancel (what you logged here is cleared)' : 'Cancel workout'}
      </button>

      {pairIndex !== null && !pairPicking && (
        <PairChooser
          exercise={exercises[pairIndex]}
          next={exercises[pairIndex + 1] && exercises[pairIndex + 1].type === 'resistance' && !exercises[pairIndex + 1].supersetId ? exercises[pairIndex + 1] : null}
          others={exercises.map((e, k) => ({ e, k })).filter(({ e, k }) => k !== pairIndex && k !== pairIndex + 1 && e.type === 'resistance' && !e.supersetId && e.muscleGroup !== 'Warm-up')}
          onNext={() => { onPairExisting(pairIndex); setActiveGroupKey(null); setPairIndex(null); }}
          onPickExisting={(k) => { onPairExisting(pairIndex, k); setActiveGroupKey(null); setPairIndex(null); }}
          onOther={() => setPairPicking(true)}
          onCardio={(name) => { onPairCardio(pairIndex, name); setActiveGroupKey(null); setPairIndex(null); }}
          onClose={() => setPairIndex(null)}
        />
      )}
      {pairIndex !== null && pairPicking && (
        <SwapPicker
          exercise={exercises[pairIndex]}
          usedNames={exercises.map((e) => e.name)}
          location={workout.location}
          history={recentLifts}
          onPick={(next) => { onPairNew(pairIndex, next); setActiveGroupKey(null); setPairIndex(null); setPairPicking(false); }}
          onClose={() => { setPairIndex(null); setPairPicking(false); }}
        />
      )}
      {suggestOpen && (
        <NewSuggestionSheet
          groups={workout.muscleGroups}
          onClose={() => setSuggestOpen(false)}
          onConfirm={(opts) => { setSuggestOpen(false); setSuggestNote(onNewSuggestion(opts) || ''); }}
        />
      )}
      {swapIndex !== null && (
        <SwapPicker
          exercise={exercises[swapIndex]}
          usedNames={exercises.map((e) => e.name)}
          location={workout.location}
          history={recentLifts}
          onPick={(next) => {
            const wasOpenAerobic = exercises[swapIndex]?.type === 'aerobic';
            onReplace(swapIndex, next);
            // Renaming changes the card's key; keep an aerobic card open
            // so the client can log right after choosing their activity.
            if (wasOpenAerobic) setActiveGroupKey(`aerobic-${next.name}`);
            setSwapIndex(null);
          }}
          onClose={() => setSwapIndex(null)}
        />
      )}
    </div>
  );
}

// A one-tap way to log a burst of cardio between resistance sets
// (jump rope, a quick jog, etc.) without going through Add to Workout's
// multi-step flow — one small form (activity, intensity, minutes) logs
// it immediately instead of just adding an exercise card to fill in later.
// The actual cardio-burst mini-form, shared by the full-row
// QuickAerobicButton (used between two non-aerobic exercises) and the
// compact "+" trigger built into an AerobicCard's own collapsed row
// (used right next to an aerobic exercise, where a whole separate
// insertion row would just be redundant real estate).
function QuickAerobicForm({ onSubmit, onCancel, fixedName }) {
  const [name, setName] = useState(fixedName || AEROBIC_ACTIVITIES_QUICK[0]);
  const [intensity, setIntensity] = useState('Moderate');
  const [minutes, setMinutes] = useState(5);

  function submit() {
    onSubmit(name, intensity, minutes);
  }

  return (
    <div style={{ background: INK_2, borderLeft: `3px solid ${AMBER}` }} className="rounded-md px-3 py-3 mb-4 space-y-3">
      <div className="flex items-center justify-between">
        <span style={{ color: PAPER }} className="text-sm font-medium">{fixedName || 'Cardio burst'}</span>
        <button onClick={onCancel} style={{ color: TEXT_SOFT }} className="p-1 -m-1" aria-label="Cancel"><X size={16} /></button>
      </div>
      {!fixedName && (
        <div className="flex flex-wrap gap-1.5">
          {[...new Set([...AEROBIC_ACTIVITIES_QUICK, ...LIFESTYLE_ACTIVITIES])].slice(0, 10).map((a) => (
            <button
              key={a}
              onClick={() => setName(a)}
              style={{ background: name === a ? AMBER : INK_3, color: name === a ? ON_AMBER : PAPER_DIM }}
              className="px-2.5 py-1 rounded-full text-sm"
            >
              {a}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-1.5">
        {['Light', 'Moderate', 'Vigorous'].map((lvl) => (
          <button
            key={lvl}
            onClick={() => setIntensity(lvl)}
            style={{ background: intensity === lvl ? AMBER : INK_3, color: intensity === lvl ? ON_AMBER : PAPER_DIM }}
            className="flex-1 py-1.5 rounded-md text-sm"
          >
            {lvl}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value === '' ? '' : Number(e.target.value))}
          onFocus={(e) => e.target.select()}
          aria-label="Minutes"
          style={{ background: INK_3, color: PAPER, fontFamily: 'Outfit, sans-serif' }}
          className="w-14 rounded-md px-2 py-2 text-sm outline-none text-center"
        />
        <span style={{ color: TEXT_SOFT }} className="text-sm">min</span>
        <button onClick={submit} style={{ background: AMBER, color: ON_AMBER }} className="flex-1 rounded-md py-2 text-sm font-medium">Log It</button>
      </div>
    </div>
  );
}

function QuickAerobicButton({ onSubmit, fixedName, preset }) {
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState(false); // log something different from the one-tap preset
  const [justLogged, setJustLogged] = useState(false);
  const hasPreset = Boolean(fixedName && preset);

  if (!open) {
    return (
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => {
            if (hasPreset) {
              onSubmit(fixedName, preset.intensity, preset.minutes);
              setJustLogged(true);
              setTimeout(() => setJustLogged(false), 1200);
            } else setOpen(true);
          }}
          style={{ background: INK_2, color: AMBER, borderLeft: `3px solid ${AMBER}` }}
          className="flex-1 min-w-0 rounded-md py-1.5 text-sm font-medium flex items-center justify-center gap-1.5"
        >
          {justLogged ? <Check size={14} /> : <Plus size={14} />} {justLogged ? 'Logged' : fixedName ? `${fixedName}${preset ? ` · ${preset.minutes} min` : ''}` : 'Add Aerobic'}
        </button>
        {hasPreset && (
          <button
            onClick={() => { setOther(true); setOpen(true); }}
            style={{ background: INK_2, color: TEXT_SOFT }}
            className="shrink-0 rounded-md px-3 py-1.5 text-sm"
          >
            Other
          </button>
        )}
      </div>
    );
  }

  return (
    <QuickAerobicForm
      fixedName={other ? undefined : fixedName}
      onCancel={() => { setOpen(false); setOther(false); }}
      onSubmit={(name, intensity, minutes) => { onSubmit(name, intensity, minutes); setOpen(false); setOther(false); }}
    />
  );
}

// Change the minutes or intensity of a logged aerobic entry right in History (no need to delete and re-log).
function AerobicEditRow({ set, onSave }) {
  const startIntensity = set.vigorousMinutes ? 'Vigorous' : set.lightMinutes ? 'Light' : 'Moderate';
  const total = (set.lightMinutes || 0) + (set.moderateMinutes || 0) + (set.vigorousMinutes || 0) || Math.round((set.durationSeconds || 0) / 60) || 0;
  const [minutes, setMinutes] = useState(String(total || ''));
  const [intensity, setIntensity] = useState(startIntensity);
  function save(nextMinutes = minutes, nextIntensity = intensity) {
    const m = Number(nextMinutes);
    if (!(m > 0)) return;
    onSave({
      duration_seconds: Math.round(m * 60),
      light_minutes: nextIntensity === 'Light' ? m : null,
      moderate_minutes: nextIntensity === 'Moderate' ? m : null,
      vigorous_minutes: nextIntensity === 'Vigorous' ? m : null,
    });
  }
  return (
    <div className="flex items-center gap-1.5 justify-center">
      <input
        type="number"
        inputMode="numeric"
        value={minutes}
        aria-label="Minutes"
        onChange={(e) => setMinutes(e.target.value)}
        onBlur={() => save()}
        style={{ background: INK_3, color: PAPER }}
        className="w-14 rounded-md px-1 py-1.5 text-sm outline-none text-center"
      />
      <span style={{ color: TEXT_SOFT }} className="text-xs">min</span>
      {['Light', 'Moderate', 'Vigorous'].map((lvl) => (
        <button
          key={lvl}
          onClick={() => { setIntensity(lvl); save(minutes, lvl); }}
          style={{ background: intensity === lvl ? SKY : INK_3, color: intensity === lvl ? INK : PAPER_DIM }}
          className="px-1.5 py-1.5 rounded-md text-xs"
        >
          {lvl}
        </button>
      ))}
      </div>
  );
}

// Tap a logged between-sets cardio burst to change its activity,
// intensity, or minutes — or remove it.
function EditBurstModal({ set, onSave, onRemove, onClose }) {
  const startIntensity = set.vigorousMinutes ? 'Vigorous' : set.lightMinutes ? 'Light' : 'Moderate';
  const [name, setName] = useState(set.distance || '');
  const [intensity, setIntensity] = useState(startIntensity);
  const [minutes, setMinutes] = useState((set.lightMinutes || 0) + (set.moderateMinutes || 0) + (set.vigorousMinutes || 0) || Math.round((set.durationSeconds || 0) / 60) || 5);

  function save() {
    const m = Number(minutes) > 0 ? Number(minutes) : 1;
    onSave({
      distance: name.trim() || null,
      duration_seconds: m * 60,
      light_minutes: intensity === 'Light' ? m : null,
      moderate_minutes: intensity === 'Moderate' ? m : null,
      vigorous_minutes: intensity === 'Vigorous' ? m : null,
    });
  }

  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={onClose}>
        <div style={{ background: 'rgba(0,0,0,0.5)' }} className="absolute inset-0" />
        <div style={{ background: INK_2 }} className="relative w-full max-w-md rounded-t-xl px-4 pt-4 pb-6 space-y-3" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between">
            <div style={{ color: PAPER }} className="text-sm font-medium">Edit Cardio Burst</div>
            <button onClick={onClose} style={{ color: TEXT_SOFT }} className="p-2 -m-2" aria-label="Close"><X size={18} /></button>
          </div>
          <input
            value={name}
            onChange={(e) => setName(titleCaseLive(e.target.value))}
            placeholder="Activity"
            style={{ background: INK_3, color: PAPER }}
            className="w-full rounded-md px-3 py-2.5 text-sm outline-none text-center"
          />
          <div className="flex gap-1.5">
            {['Light', 'Moderate', 'Vigorous'].map((lvl) => (
              <button
                key={lvl}
                onClick={() => setIntensity(lvl)}
                style={{ background: intensity === lvl ? AMBER : INK_3, color: intensity === lvl ? ON_AMBER : PAPER_DIM }}
                className="flex-1 py-1.5 rounded-md text-sm"
              >
                {lvl}
              </button>
            ))}
          </div>
          <label className="flex items-center justify-center gap-2">
            <input
              type="number"
              inputMode="numeric"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value === '' ? '' : Number(e.target.value))}
              onFocus={(e) => e.target.select()}
              style={{ background: INK_3, color: PAPER, fontFamily: 'Outfit, sans-serif' }}
              className="w-16 rounded-md px-2 py-2 text-sm outline-none text-center"
            />
            <span style={{ color: TEXT_SOFT }} className="text-sm">min</span>
          </label>
          <div className="flex gap-2">
            <button onClick={onRemove} style={{ background: INK_3, color: BRICK }} className="rounded-md px-4 py-2.5 text-sm font-medium">Remove</button>
            <button onClick={save} style={{ background: AMBER, color: ON_AMBER }} className="flex-1 rounded-md py-2.5 text-sm font-medium">Save</button>
          </div>
        </div>
      </div>
    </Portal>
  );
}

// "Make it a superset": pair this exercise with the next one in the list, or add another to go with it.
function PairChooser({ exercise, next, others = [], onNext, onPickExisting, onOther, onCardio, onClose }) {
  const sheet = useSwipeDown(onClose);
  const [cardio, setCardio] = useState(false);
  const [listing, setListing] = useState(false);
  const [custom, setCustom] = useState('');
  const btn = 'w-full rounded-md py-3 text-sm font-medium mb-2';
  return (
    <Portal>
      <div style={{ background: 'rgba(0,0,0,0.6)' }} className="fixed inset-0 flex items-end justify-center z-50" onClick={onClose}>
        <div ref={sheet.ref} {...sheet.handlers} style={{ background: INK_2, ...sheet.style }} className="w-full max-w-sm rounded-t-2xl px-5 py-5 text-center" onClick={(e) => e.stopPropagation()}>
          <div style={{ background: TEXT_SOFT, opacity: 0.45 }} className={GRAB_BAR_CLASS} />
          <div style={{ color: PAPER }} className="text-base font-bold">Superset {exercise.name} with...</div>
          <div style={{ color: TEXT_SOFT }} className="text-sm mt-1 mb-3">Back to back, no rest between them.</div>
          {cardio ? (
            <>
              <div style={{ color: TEXT_SOFT }} className="text-sm mb-2">Which cardio?</div>
              <div className="flex flex-wrap justify-center gap-1.5 mb-3">
                {[...new Set([...AEROBIC_ACTIVITIES_QUICK, ...LIFESTYLE_ACTIVITIES])].slice(0, 10).map((a) => (
                  <button key={a} onClick={() => onCardio(a)} style={{ background: INK_3, color: PAPER }} className="px-3 py-1.5 rounded-full text-sm">{a}</button>
                ))}
              </div>
              <div className="flex gap-2 mb-2">
                <input value={custom} onChange={(e) => setCustom(titleCaseLive(e.target.value))} onFocus={keepInView} placeholder="Or type your own" style={nameBoxStyle} className="flex-1 min-w-0 rounded-md px-3 py-2.5 text-base outline-none" />
                <button disabled={!custom.trim()} onClick={() => onCardio(titleCaseWords(custom))} style={{ background: custom.trim() ? AMBER : INK_3, color: custom.trim() ? ON_AMBER : TEXT_SOFT }} className="shrink-0 rounded-md px-4 py-2.5 text-sm font-medium">Use</button>
              </div>
            </>
          ) : (
          listing ? (
            <>
              <div style={{ color: TEXT_SOFT }} className="text-sm mb-2">Pick one from your workout</div>
              <div className="max-h-[45vh] overflow-y-auto">
                {others.map(({ e, k }) => <button key={k} onClick={() => onPickExisting(k)} style={{ background: INK_3, color: PAPER }} className={btn}>{e.name}</button>)}
              </div>
              <button onClick={() => setListing(false)} style={{ color: TEXT_SOFT }} className="w-full text-sm py-1">Back</button>
            </>
          ) : (
          <>
          {next && <button onClick={onNext} style={{ background: INK_3, color: PAPER }} className={btn}>{next.name} (next in your list)</button>}
          {others.length > 0 && <button onClick={() => setListing(true)} style={{ background: INK_3, color: PAPER }} className={btn}>Another From Your Workout</button>}
          <button onClick={onOther} style={{ background: INK_3, color: PAPER }} className={btn}>A New Exercise</button>
          <button onClick={() => setCardio(true)} style={{ background: INK_3, color: PAPER }} className={btn}>A cardio burst (jump rope, bike...)</button>
          </>
          )
          )}
          <button onClick={onClose} style={{ color: TEXT_SOFT }} className="w-full text-sm py-2">Cancel</button>
        </div>
      </div>
    </Portal>
  );
}

// "What do you want more of?" before a whole new suggestion: pick muscles to get extra lifts, and/or the kind of equipment.
// A couple of the "something new" lifts for the chosen muscles (random, never blocked by injuries or Skip It).
function freshPicks(groups, blocked = []) {
  const names = [];
  groups.forEach((g) => (EXERCISE_LIBRARY[g] || []).forEach((e) => { if (e.novel && !blocked.includes(e.name) && !names.includes(e.name)) names.push(e.name); }));
  return names.sort(() => Math.random() - 0.5).slice(0, 2);
}

function NewSuggestionSheet({ groups, onConfirm, onClose, onPaste, deload, leadOptions }) {
  const [fresh, setFresh] = useState(false);
  const [lead, setLead] = useState([]);
  const [leadQ, setLeadQ] = useState('');
  const lift = useKeyboardLift();
  const [skipDeload, setSkipDeload] = useState(false);
  const [say, setSay] = useState(false); // "I Want a Say" swaps the three choices for the pickers
  const [more, setMore] = useState([]);
  const [skip, setSkip] = useState([]);
  const [gear, setGear] = useState('any');
  const [count, setCount] = useState('auto');
  const [specific, setSpecific] = useState(false);
  const sheet = useSwipeDown(onClose);
  const toggleMoreList = (list) => {
    const on = list.every((g) => more.includes(g));
    setSkip((x) => x.filter((y) => !list.includes(y)));
    setMore((m) => (on ? m.filter((x) => !list.includes(x)) : [...new Set([...m, ...list])]));
  };
  const toggleSkip = (g) => { setMore((x) => x.filter((y) => y !== g)); setSkip((m) => (m.includes(g) ? m.filter((x) => x !== g) : (m.length >= groups.length - 1 ? m : [...m, g]))); };
  const chip = (on) => ({ background: on ? SKY : INK_3, color: on ? INK : PAPER });
  const gears = [['any', 'Anything'], ['free', 'Free Weights'], ['machines', 'Machines and Cables'], ['bodyweight', 'Bodyweight']];
  const counts = [['auto', 'Auto'], ...[3, 4, 5, 6, 7, 8, 9].map((n) => [n, String(n)])];
  const areas = [['Chest', ['Chest']], ['Back', ['Back']], ['Legs', ['Legs']], ['Shoulders', ['Shoulders']], ['Arms', ['Biceps', 'Triceps']], ['Core', ['Core']]];
  const specifics = ['Quadriceps', 'Hamstrings', 'Glutes', 'Biceps', 'Triceps'];
  const specificOpen = specific || specifics.some((g) => more.includes(g));
  const label = (t) => <div style={{ color: TEXT_SOFT }} className="text-xs font-medium mb-1.5 text-center">{t}</div>;
  const pick = { background: INK_3, color: PAPER };
  const selectCls = 'w-full rounded-md px-2.5 py-2.5 text-sm';
  const big = 'w-full rounded-md py-3 text-sm font-medium';
  const build = (o) => onConfirm({ ...(o || { more: [], skip: [], gear: 'any', count: null }), skipDeload, lead, fresh });
  const deloadRow = deload && (
    <div style={{ color: TEXT_SOFT }} className="text-sm mb-3">{skipDeload ? 'Plan: a normal week, heavier lifts.' : 'Plan: a deload day, lighter sets at about RPE 6. Tap I Want a Say to change it.'}</div>
  );
  return (
    <Portal>
      <div style={lift.style} className="fixed inset-0 z-50 flex items-end justify-center">
        <div style={{ background: 'rgba(0,0,0,0.5)' }} className="absolute inset-0" onClick={onClose} />
        <div ref={sheet.ref} {...sheet.handlers} style={{ background: INK_2, ...sheet.style, ...lift.sheetMax }} className="relative w-full max-w-md rounded-t-xl px-4 pt-5 pb-6 text-center max-h-[92vh] overflow-y-auto">
          <div style={{ background: TEXT_SOFT, opacity: 0.45 }} className={GRAB_BAR_CLASS} />
          {!say ? (
            <>
              <div style={{ color: PAPER }} className="text-base font-medium mb-3">Want a say in this workout?</div>
              {deloadRow}
              <div className="space-y-2">
                <button onClick={() => build()} style={{ background: SKY, color: INK }} className={big}>Build It for Me</button>
                <button onClick={() => setSay(true)} style={pick} className={big}>I Want a Say</button>
                {onPaste && <button onClick={onPaste} style={pick} className={big}>Paste a Workout</button>}
              </div>
              <button onClick={onClose} style={{ color: TEXT_SOFT }} className="w-full text-sm py-2 mt-2">Cancel</button>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between mb-3">
                <button onClick={() => setSay(false)} style={{ color: TEXT_SOFT }} className="text-sm underline">Back</button>
                <div style={{ color: PAPER }} className="text-base font-medium">I Want a Say</div>
                <span className="w-8" />
              </div>
              {label('More of')}
              <div className="flex flex-wrap justify-center gap-2 mb-2">
                {areas.map(([l, list]) => (
                  <button key={l} onClick={() => toggleMoreList(list)} style={chip(list.every((g) => more.includes(g)))} className="rounded-full px-3.5 py-1.5 text-sm">{l}</button>
                ))}
              </div>
              <button onClick={() => setSpecific((v) => !v)} style={{ color: TEXT_SOFT }} className="text-sm py-1 mb-2 flex items-center justify-center gap-1 mx-auto">
                More Specific Muscles {specificOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {specificOpen && (
                <div className="flex flex-wrap justify-center gap-2 mb-3">
                  {specifics.map((g) => <button key={g} onClick={() => toggleMoreList([g])} style={chip(more.includes(g))} className="rounded-full px-3.5 py-1.5 text-sm">{g}</button>)}
                </div>
              )}
              {groups.length > 1 && (
                <>
                  {label('Skip Today')}
                  <div className="flex flex-wrap justify-center gap-2 mb-3">
                    {groups.map((g) => <button key={g} onClick={() => toggleSkip(g)} style={chip(skip.includes(g))} className="rounded-full px-3.5 py-1.5 text-sm">{g}</button>)}
                  </div>
                </>
              )}
              <button onClick={() => setFresh((v) => !v)} style={chip(fresh)} className="rounded-full px-4 py-2 text-sm mb-3">{fresh ? '✓ ' : ''}Try Something New</button>
              {leadOptions && (
                <div className="mb-3">
                  {label('Lead With (Optional)')}
                  {lead.length > 0 && (
                    <div className="flex flex-wrap justify-center gap-2 mb-2">
                      {lead.map((n) => <button key={n} onClick={() => setLead((l) => l.filter((x) => x !== n))} style={chip(true)} className="rounded-full px-3.5 py-1.5 text-sm">{n} ✕</button>)}
                    </div>
                  )}
                  <input value={leadQ} onChange={(e) => setLeadQ(titleCaseLive(e.target.value))} placeholder="Search for a lift" style={{ background: INK_3, color: PAPER }} className="w-full rounded-md px-3 py-2.5 text-base text-center outline-none" />
                  <div className="flex flex-wrap justify-center gap-2 mt-2">
                    {leadOptions.filter((o) => !lead.includes(o.name) && (!leadQ.trim() || wordsMatch(o.name, leadQ.trim()))).slice(0, 6).map((o) => (
                      <button key={o.name} disabled={lead.length >= 3} onClick={() => { setLead((l) => [...l, o.name]); setLeadQ(''); }} style={{ ...pick, opacity: lead.length >= 3 ? 0.5 : 1 }} className="rounded-full px-3.5 py-1.5 text-sm">{o.name}</button>
                    ))}
                  </div>
                </div>
              )}
              {deload && (
                <div className="mb-3">
                  {label("Today's Plan")}
                  <select value={skipDeload ? 'normal' : 'deload'} onChange={(e) => setSkipDeload(e.target.value === 'normal')} style={{ background: INK_3, color: PAPER }} className={selectCls}>
                    <option value="deload">Deload Day (As Planned)</option>
                    <option value="normal">Normal Week, Heavier Lifts</option>
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 mb-4">
                <div>
                  {label('Equipment')}
                  <select value={gear} onChange={(e) => setGear(e.target.value)} style={{ background: INK_3, color: PAPER }} className={selectCls}>
                    {gears.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
                  </select>
                </div>
                <div>
                  {label('How Many Exercises?')}
                  <select value={count} onChange={(e) => setCount(e.target.value === 'auto' ? 'auto' : Number(e.target.value))} style={{ background: INK_3, color: PAPER }} className={selectCls}>
                    {counts.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
                  </select>
                </div>
              </div>
              <button onClick={() => build({ more, skip, gear, count: count === 'auto' ? null : count })} style={{ background: SKY, color: INK }} className={big}>Build It</button>
              <button onClick={onClose} style={{ color: TEXT_SOFT }} className="w-full text-sm py-2 mt-1">Cancel</button>
            </>
          )}
        </div>
      </div>
    </Portal>
  );
}

// The word in a lift's name that says how it is loaded (Barbell, Dumbbell, Machine, Plate-Loaded...); tapping it offers the
// same movement with other equipment.
const EQUIP_WORD_RE = /(Barbell|Dumbbell|Smith Machine|Plate-Loaded|Machine|Cable|Kettlebell|Trap Bar|EZ Bar)/;
function equipmentOf(e) {
  const m = (e.name || '').match(EQUIP_WORD_RE);
  if (m) return m[1];
  return ({ barbell: 'Barbell', dumbbell: 'Dumbbell', machine: 'Machine', cable: 'Cable', smith: 'Smith Machine', bodyweight: 'Bodyweight', kettlebell: 'Kettlebell' })[e.equipment] || null;
}
// Same movement with different equipment. Each kind of lift lists the setups that make sense for it; a setup that exists in the
// library uses that lift, otherwise the name is built by swapping the equipment word (Cable Fly -> Plate-Loaded Fly).
const FAMILY_EQUIP = {
  bench: ['Barbell', 'Dumbbell', 'Machine', 'Smith Machine', 'Cable'],
  'incline-press': ['Barbell', 'Dumbbell', 'Machine', 'Smith Machine', 'Cable'],
  'vertical-press': ['Barbell', 'Dumbbell', 'Machine', 'Smith Machine', 'Cable'],
  fly: ['Dumbbell', 'Cable', 'Machine'],
  row: ['Barbell', 'Dumbbell', 'Cable', 'Machine', 'Smith Machine'],
  pulldown: ['Cable', 'Machine'],
  squat: ['Barbell', 'Dumbbell', 'Smith Machine', 'Machine'],
  lunge: ['Dumbbell', 'Barbell', 'Smith Machine'],
  curl: ['Barbell', 'Dumbbell', 'Cable', 'Machine'],
  tricep: ['Cable', 'Dumbbell', 'Machine'],
  lateral: ['Dumbbell', 'Cable', 'Machine'],
  'hip-thrust': ['Barbell', 'Dumbbell', 'Machine', 'Smith Machine'],
};
const EQUIP_KEY = { Barbell: 'barbell', Dumbbell: 'dumbbell', Machine: 'machine', 'Plate-Loaded': 'machine', Cable: 'cable', 'Smith Machine': 'smith', Kettlebell: 'kettlebell', 'Trap Bar': 'barbell', 'EZ Bar': 'barbell' };
const UNI_NAME_RE = /Single-(Leg|Arm)|Bulgarian|Split Squat|Assisted/i;
// Technique variations (a pause bench, a close-grip bench, a Pendlay row) aren't a change of equipment.
const TECH_NAME_RE = /Pause|Close-Grip|Pendlay|Concentration|Hammer|Preacher|Inverted|Incline Dumbbell Curl|Front|Goblet|Sumo/i;
function modalityChoices(exercise, usedNames, location) {
  if (!exercise || exercise.type !== 'resistance') return [];
  const family = liftFamily(exercise.name);
  const current = equipmentOf(exercise);
  if (!family || !current || !EQUIP_WORD_RE.test(exercise.name)) return [];
  const allowed = FAMILY_EQUIP[family] || (family === 'deadlift' || family === 'hinge' ? ['Barbell', 'Dumbbell', 'Trap Bar'] : null);
  if (!allowed) return [];
  const lib = [];
  Object.entries(EXERCISE_LIBRARY).forEach(([g, list]) => list.forEach((e) => lib.push({ ...e, muscleGroup: g })));
  const okHere = (key) => !LOCATION_EQUIPMENT[location] || LOCATION_EQUIPMENT[location].includes(key);
  const out = [];
  allowed.forEach((label) => {
    if (label === current) { out.push({ label, current: true }); return; }
    if (!okHere(EQUIP_KEY[label])) return;
    const found = lib.find((e) => liftFamily(e.name) === family && equipmentOf(e) === label && EQUIP_WORD_RE.test(e.name) && !UNI_NAME_RE.test(e.name) && !TECH_NAME_RE.test(e.name) && !usedNames.includes(e.name));
    if (found) { out.push({ label, ex: found }); return; }
    const name = exercise.name.replace(EQUIP_WORD_RE, label);
    if (usedNames.includes(name)) return;
    out.push({ label, ex: { name, sets: exercise.sets, reps: exercise.reps, equipment: EQUIP_KEY[label], muscleGroup: exercise.muscleGroup, type: 'resistance' } });
  });
  return out.length > 1 ? out : [];
}

function SwapPicker({ exercise, usedNames, location, onPick, onClose, history = [] }) {
  const sheet = useSwipeDown(onClose);
  const lift = useKeyboardLift();
  const [custom, setCustom] = useState('');
  const isAerobic = exercise.type === 'aerobic';
  const isFlex = exercise.type === 'flexibility';
  const choosing = isAerobic && exercise.name === WARMUP_AEROBIC_PLACEHOLDER;
  // Swap within the same muscle, or tap another muscle to pick from its list.
  const [group, setGroup] = useState(exercise.muscleGroup);
  const allGroups = Object.keys(isFlex ? FLEXIBILITY_LIBRARY : EXERCISE_LIBRARY);
  const pool = (isAerobic
    ? [...new Set([...AEROBIC_ACTIVITIES_QUICK, ...LIFESTYLE_ACTIVITIES])].map((name) => ({ name }))
    : isFlex
      ? (FLEXIBILITY_LIBRARY[group] || [])
      : filterByLocation(EXERCISE_LIBRARY[group] || [], location)
  ).filter((e) => e.name !== exercise.name && !usedNames.includes(e.name));
  // What the member actually does comes first (most recent on top), including lifts typed in by hand.
  const rank = new Map(history.map((h, i) => [h.name, i]));
  const byRecent = (list) => [...list].sort((a, b) => (rank.has(a.name) ? rank.get(a.name) : 1e6) - (rank.has(b.name) ? rank.get(b.name) : 1e6));
  const known = new Set(Object.values(EXERCISE_LIBRARY).flat().map((e) => e.name));
  const ownExtras = isAerobic || isFlex ? [] : history.filter((h) => h.group === group && !known.has(h.name) && h.name !== exercise.name && !usedNames.includes(h.name)).map((h) => ({ name: h.name, sets: 3, reps: '8-12' }));
  // Strength lifts: the same movement in another setup (other deadlifts, other chest presses...) comes first, from any muscle
  // group, then the rest of the muscle group's list.
  const family = !isAerobic && !isFlex ? liftFamily(exercise.name) : null;
  const related = family === 'deadlift' ? ['deadlift', 'hinge'] : family === 'hinge' ? ['hinge', 'deadlift'] : [family];
  const similar = [];
  if (family && group === exercise.muscleGroup) {
    related.forEach((fam) => {
      Object.entries(EXERCISE_LIBRARY).forEach(([g, list]) => {
        filterByLocation(list, location).forEach((e) => {
          if (liftFamily(e.name) === fam && e.name !== exercise.name && !usedNames.includes(e.name) && !similar.some((s) => s.name === e.name)) similar.push({ ...e, muscleGroup: g });
        });
      });
    });
  }
  const q = custom.trim();
  const rest = byRecent([...ownExtras, ...pool]).filter((e) => !similar.some((s) => s.name === e.name) && (!q || wordsMatch(e.name, q)));
  const similarShown = byRecent(similar).filter((e) => !q || wordsMatch(e.name, q));
  const swapRow = (e, g) => (
    <button
      key={e.name}
      onClick={() => onPick(isAerobic ? e : { ...e, muscleGroup: g })}
      style={{ background: INK_3, color: PAPER }}
      className="w-full text-center rounded-md px-2.5 py-2.5 text-[13px] leading-tight"
    >
      {e.name}
    </button>
  );

  return (
    <Portal>
    <div style={lift.style} className="fixed inset-0 z-50 flex items-end justify-center" onClick={onClose}>
      <div style={{ background: 'rgba(0,0,0,0.5)' }} className="absolute inset-0" />
      <div
        ref={sheet.ref} {...sheet.handlers}
        style={{ background: INK_2, ...sheet.style, ...lift.sheetMax }}
        className="relative w-full max-w-md rounded-t-xl px-4 pt-4 pb-6 max-h-[70vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ background: TEXT_SOFT, opacity: 0.45 }} className={GRAB_BAR_CLASS} />
        <div className="flex items-center justify-between mb-3">
          <div style={{ color: PAPER }} className="text-sm font-medium">{choosing ? 'Choose your activity' : `Swap "${exercise.name}" for…`}</div>
          <button onClick={onClose} style={{ color: TEXT_SOFT }} className="p-2 -m-2">
            <X size={18} />
          </button>
        </div>
        <div className="flex items-center gap-2 mb-2.5">
          <input
            value={custom}
            onChange={(e) => setCustom(titleCaseLive(e.target.value))}
            onFocus={keepInView}
            placeholder={isAerobic ? 'Search or type your own' : 'Search or type your own exercise'}
            style={nameBoxStyle}
            className="flex-1 min-w-0 rounded-md px-3 py-2.5 text-base outline-none"
          />
          <button
            disabled={!custom.trim()}
            onClick={() => { const k = findKnownMove(custom, group); onPick(k ? { name: k.name, muscleGroup: k.muscleGroup, sets: k.sets, reps: k.reps, kind: k.kind } : { name: titleCaseWords(custom) }); }}
            style={{ background: custom.trim() ? SKY : INK_3, color: custom.trim() ? INK : TEXT_SOFT }}
            className="shrink-0 rounded-md px-4 py-2.5 text-sm font-medium"
          >
            {choosing ? 'Use' : 'Swap'}
          </button>
        </div>
        {!isAerobic && !isFlex && <SimilarSuggestions flip query={custom} group={group} location={location} exclude={[exercise?.name, ...(usedNames || [])]} onPick={(e) => onPick({ name: e.name, muscleGroup: e.muscleGroup, sets: e.sets, reps: e.reps, kind: e.kind })} />}
        {!isAerobic && allGroups.length > 1 && (
          <div className="flex gap-1.5 mb-3 overflow-x-auto flex-nowrap -mx-1 px-1 [scrollbar-width:none]" data-no-swipe>
            {allGroups.map((g) => (
              <button key={g} onClick={() => setGroup(g)} style={{ background: group === g ? SKY : INK_3, color: group === g ? INK : PAPER_DIM }} className="px-3 py-1.5 rounded-full text-[13px] shrink-0 whitespace-nowrap">{g}</button>
            ))}
          </div>
        )}
        {similarShown.length + rest.length === 0 ? (
          <div style={{ color: TEXT_SOFT }} className="text-sm py-3 text-center">
            {q ? 'Nothing in this list matches. Tap Swap to use what you typed.' : `No other ${group.toLowerCase()} ${isAerobic ? 'activities' : 'exercises'} left to pick from.`}
          </div>
        ) : (
          <div>
            {similarShown.length > 0 && <div style={{ color: SKY }} className="text-xs font-medium pb-1 text-center">Similar Lifts</div>}
            <div className="grid grid-cols-2 gap-1.5">{similarShown.map((e) => swapRow(e, e.muscleGroup))}</div>
            {similarShown.length > 0 && rest.length > 0 && <div style={{ color: TEXT_SOFT }} className="text-xs font-medium pt-2.5 pb-1 text-center">More {group}</div>}
            <div className="grid grid-cols-2 gap-1.5">{rest.map((e) => swapRow(e, group))}</div>
          </div>
        )}
        {!isAerobic && !isFlex && <SimilarSuggestions query={custom} group={group} location={location} exclude={[exercise?.name, ...(usedNames || [])]} onPick={(e) => onPick({ name: e.name, muscleGroup: e.muscleGroup, sets: e.sets, reps: e.reps, kind: e.kind })} />}
      </div>
    </div>
    </Portal>
  );
}

// Swap one dynamic warm-up drill for another: drills that go with the same muscles first, then every other drill.
function DrillSwapSheet({ name, current, onPick, onClose }) {
  const sheet = useSwipeDown(onClose);
  const groups = Object.entries(DYNAMIC_WARMUP_LIBRARY);
  const open = (d) => d !== name && !current.includes(d);
  const similar = [...new Set(groups.filter(([, list]) => list.includes(name)).flatMap(([, list]) => list))].filter(open);
  const rest = [...new Set(groups.flatMap(([, list]) => list))].filter((d) => open(d) && !similar.includes(d)).sort();
  const row = (d) => (
    <button key={d} onClick={() => onPick(d)} style={{ background: INK_3, color: PAPER }} className="w-full text-center rounded-md px-4 py-3 text-sm">{d}</button>
  );
  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={onClose}>
        <div style={{ background: 'rgba(0,0,0,0.5)' }} className="absolute inset-0" />
        <div ref={sheet.ref} {...sheet.handlers} style={{ background: INK_2, ...sheet.style }} className="relative w-full max-w-md rounded-t-xl px-4 pt-4 pb-6 max-h-[70vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
          <div style={{ background: TEXT_SOFT, opacity: 0.45 }} className={GRAB_BAR_CLASS} />
          <div className="flex items-center justify-between mb-3">
            <div style={{ color: PAPER }} className="text-sm font-medium">Swap "{name}" for…</div>
            <button onClick={onClose} style={{ color: TEXT_SOFT }} className="p-2 -m-2"><X size={18} /></button>
          </div>
          <div className="space-y-1">
            {similar.length > 0 && <div style={{ color: VIOLET }} className="text-xs font-medium pt-1 pb-0.5 text-center">Similar Drills</div>}
            {similar.map(row)}
            {similar.length > 0 && rest.length > 0 && <div style={{ color: TEXT_SOFT }} className="text-xs font-medium pt-2 pb-0.5 text-center">More Drills</div>}
            {rest.map(row)}
          </div>
        </div>
      </div>
    </Portal>
  );
}

// Closest library moves to what is being typed (see similarMoves), so a typed "squats" offers Back Squat, Front Squat, Goblet Squat...
// Typing boxes for exercise names: clearly outlined on the card, 16 px (no phone zoom), and scrolled into view
// above the keyboard when tapped, so you can always see what you are typing.
const nameBoxStyle = { background: INK, color: PAPER, border: `1.5px solid ${TEXT_SOFT}` };
const keepInView = (e) => { const el = e.target; setTimeout(() => { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { /* old browser */ } }, 320); };
const wordsMatch = (name, q) => { const w = String(q || '').toLowerCase().split(/\s+/).filter(Boolean); const n = name.toLowerCase(); return w.every((x) => n.includes(x)); };

function SimilarSuggestions({ query, group, location, kinds, exclude = [], onPick, flip = false }) {
  const found = similarMoves(query, { group, location, kinds, exclude, limit: 5 });
  const exact = found.some((e) => e.name.toLowerCase() === String(query || '').trim().toLowerCase());
  if (found.length === 0 || exact) return null;
  return (
    <div className={`flex items-center gap-1.5 overflow-x-auto flex-nowrap -mx-1 px-1 [scrollbar-width:none] ${flip ? 'mb-2' : 'mt-2'}`} data-no-swipe>
      <span style={{ color: TEXT_SOFT }} className="text-[12px] shrink-0">Did you mean</span>
      {found.map((e) => (
        <button key={e.name} onClick={() => onPick(e)} style={{ background: INK_3, color: PAPER }} className="rounded-full px-3 py-1 text-[13px] shrink-0 whitespace-nowrap">
          {e.name}
        </button>
      ))}
    </div>
  );
}

function MovementPicker({ label, group, setGroup, name, setName, location }) {
  const libraryOptions = filterByLocation(EXERCISE_LIBRARY[group] || [], location).filter((e) => !name.trim() || wordsMatch(e.name, name));
  return (
    <div className="mb-3">
      {label && <div style={{ color: SKY }} className="text-sm mb-2 text-center">{label}</div>}
      <input
        type="text"
        value={name}
        onChange={(e) => setName(titleCaseLive(e.target.value))}
        onFocus={keepInView}
        placeholder="Type an exercise, or pick below"
        style={nameBoxStyle}
        className="w-full rounded-md px-3 py-2.5 text-base outline-none mb-2"
      />
      <SimilarSuggestions flip query={name} group={group} location={location} onPick={(e) => { setGroup(e.muscleGroup); setName(e.name); }} />
      <div className="flex gap-1.5 mb-2 overflow-x-auto flex-nowrap -mx-1 px-1 [scrollbar-width:none]" data-no-swipe>
        {MUSCLE_GROUPS.map((g) => (
          <button
            key={g}
            onClick={() => setGroup(g)}
            style={{ background: group === g ? SKY : INK_3, color: group === g ? INK : PAPER_DIM }}
            className="px-3 py-1.5 rounded-full text-[13px] shrink-0 whitespace-nowrap"
          >
            {g}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
        {libraryOptions.map((ex) => (
          <button
            key={ex.name}
            onClick={() => setName(ex.name)}
            style={{ background: name === ex.name ? SKY : INK_3, color: name === ex.name ? INK : PAPER }}
            className="rounded-md px-2 py-2 text-[13px] leading-tight"
          >
            {ex.name}
          </button>
        ))}
        {libraryOptions.length === 0 && <div style={{ color: TEXT_SOFT }} className="col-span-2 text-sm py-2 text-center">No match in {group}. Use what you typed.</div>}
      </div>
    </div>
  );
}

function AddExerciseForm({ muscleGroups, location, onAdd, onCancel }) {
  const [group, setGroup] = useState(muscleGroups[0] || MUSCLE_GROUPS[0]);
  const [name, setName] = useState('');

  return (
    <div style={{ background: INK_2 }} className="rounded-md px-4 py-3 mb-4">
      <MovementPicker group={group} setGroup={setGroup} name={name} setName={setName} location={location} />
      <div className="flex items-center gap-2">
        <button onClick={onCancel} style={{ color: TEXT_SOFT }} className="text-sm py-2.5 px-3">
          Cancel
        </button>
        <button
          onClick={() => onAdd(name, group)}
          disabled={!name.trim()}
          style={{ background: name.trim() ? SKY : INK_3, color: name.trim() ? INK : TEXT_SOFT }}
          className="flex-1 rounded-md py-2.5 text-sm font-medium"
        >
          Add to Workout
        </button>
      </div>
    </div>
  );
}

function AddSupersetForm({ muscleGroups, location, onAdd, onCancel }) {
  const [groupA, setGroupA] = useState(muscleGroups[0] || MUSCLE_GROUPS[0]);
  const [nameA, setNameA] = useState('');
  const [groupB, setGroupB] = useState(muscleGroups[1] || muscleGroups[0] || MUSCLE_GROUPS[0]);
  const [nameB, setNameB] = useState('');
  const canAdd = nameA.trim() && nameB.trim();

  return (
    <div style={{ background: INK_2 }} className="rounded-md px-4 py-3 mb-4">
      <div style={{ color: TEXT_SOFT }} className="text-sm mb-3 text-center">
        Paired exercises, done back-to-back with no rest between them.
      </div>
      <MovementPicker label="Exercise 1" group={groupA} setGroup={setGroupA} name={nameA} setName={setNameA} location={location} />
      <div style={{ borderTop: `1px dashed ${INK_3}` }} className="pt-3">
        <MovementPicker label="Exercise 2" group={groupB} setGroup={setGroupB} name={nameB} setName={setNameB} location={location} />
      </div>
      <div className="flex items-center gap-2">
        <button onClick={onCancel} style={{ color: TEXT_SOFT }} className="text-sm py-2.5 px-3">
          Cancel
        </button>
        <button
          onClick={() => onAdd({ name: nameA, muscleGroup: groupA }, { name: nameB, muscleGroup: groupB })}
          disabled={!canAdd}
          style={{ background: canAdd ? SKY : INK_3, color: canAdd ? INK : TEXT_SOFT }}
          className="flex-1 rounded-md py-2.5 text-sm font-medium"
        >
          Add superset
        </button>
      </div>
    </div>
  );
}

function AddExerciseToHistoryForm({ onAdd, onCancel }) {
  const [name, setName] = useState('');
  const [muscleGroup, setMuscleGroup] = useState(MUSCLE_GROUPS[0]);
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');

  function handleAdd() {
    onAdd(
      titleCaseWords(name),
      muscleGroup,
      weight.trim() === '' ? null : parseFloat(weight),
      reps.trim() === '' ? null : parseInt(reps, 10)
    );
  }

  return (
    <div style={{ background: INK_3 }} className="rounded-md px-3 py-3">
      <input
        type="text"
        value={name}
        onChange={(e) => setName(titleCaseLive(e.target.value))}
        onFocus={keepInView}
        placeholder="Exercise name"
        style={nameBoxStyle}
        className="w-full rounded-md px-3 py-2.5 text-base outline-none text-center mb-2"
      />
      <div style={{ color: TEXT_SOFT }} className="text-sm mb-1.5 text-center">Muscle Group</div>
      <div className="flex flex-wrap justify-center gap-2 mb-2">
        {MUSCLE_GROUPS.map((g) => (
          <button
            key={g}
            onClick={() => setMuscleGroup(g)}
            style={{ background: muscleGroup === g ? SKY : INK_2, color: muscleGroup === g ? INK : PAPER_DIM }}
            className="px-3 py-1.5 rounded-full text-sm font-medium"
          >
            {g}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-center gap-2 mb-2">
        <input
          type="number"
          inputMode="decimal"
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          placeholder="weight"
          style={{ background: INK_2, color: PAPER }}
          className="w-20 rounded-md px-2 py-2 text-sm outline-none text-center"
        />
        <span style={{ color: TEXT_SOFT }} className="text-sm">×</span>
        <input
          type="number"
          inputMode="numeric"
          value={reps}
          onChange={(e) => setReps(e.target.value)}
          placeholder="reps"
          style={{ background: INK_2, color: PAPER }}
          className="w-20 rounded-md px-2 py-2 text-sm outline-none text-center"
        />
      </div>
      <div className="flex items-center gap-2">
        <button onClick={onCancel} style={{ color: TEXT_SOFT }} className="text-sm py-2.5 px-3">
          Cancel
        </button>
        <button
          onClick={handleAdd}
          disabled={!name.trim()}
          style={{ background: name.trim() ? SKY : INK_2, color: name.trim() ? INK : TEXT_SOFT }}
          className="flex-1 rounded-md py-2.5 text-sm font-medium"
        >
          Add
        </button>
      </div>
    </div>
  );
}

function AddAerobicToHistoryForm({ onAdd, onCancel, hrZones }) {
  const [name, setName] = useState('');
  const [light, setLight] = useState('');
  const [moderate, setModerate] = useState('');
  const [vigorous, setVigorous] = useState('');
  const [distance, setDistance] = useState('');

  function handleAdd() {
    onAdd(
      name.trim(),
      { light: parseInt(light, 10) || 0, moderate: parseInt(moderate, 10) || 0, vigorous: parseInt(vigorous, 10) || 0 },
      distance.trim() || null
    );
  }

  return (
    <div style={{ background: INK_3 }} className="rounded-md px-3 py-3">
      <input
        type="text"
        value={name}
        onChange={(e) => setName(titleCaseLive(e.target.value))}
        placeholder="Activity name"
        style={{ background: INK_2, color: PAPER }}
        className="w-full rounded-md px-3 py-2.5 text-sm outline-none text-center mb-2"
      />
      <IntensityMinutesGroup light={light} setLight={setLight} moderate={moderate} setModerate={setModerate} vigorous={vigorous} setVigorous={setVigorous} hrZones={hrZones} />
      <input
        type="text"
        value={distance}
        onChange={(e) => setDistance(e.target.value)}
        placeholder="distance (optional)"
        style={{ background: INK_2, color: PAPER }}
        className="w-full rounded-md px-2 py-2 text-sm outline-none text-center mb-2"
      />
      <div className="flex items-center gap-2">
        <button onClick={onCancel} style={{ color: TEXT_SOFT }} className="text-sm py-2.5 px-3">
          Cancel
        </button>
        <button
          onClick={handleAdd}
          disabled={!name.trim()}
          style={{ background: name.trim() ? SKY : INK_2, color: name.trim() ? INK : TEXT_SOFT }}
          className="flex-1 rounded-md py-2.5 text-sm font-medium"
        >
          Add
        </button>
      </div>
    </div>
  );
}

// "+ Stretch": pick a muscle, tap the stretches to add (they stay open so several can go in), or log a
// timed activity like Yoga, or type your own stretch.
function AddStretchForm({ muscleGroups, usedNames, onAddStretch, onAddActivity, onDone }) {
  const groups = [...new Set([...muscleGroups.filter((g) => FLEXIBILITY_LIBRARY[g]), ...Object.keys(FLEXIBILITY_LIBRARY)])];
  const [group, setGroup] = useState(groups[0]);
  const [custom, setCustom] = useState('');
  const [added, setAdded] = useState([]);
  const taken = (name) => usedNames.includes(name) || added.includes(name);
  const list = (FLEXIBILITY_LIBRARY[group] || []).filter((e) => !taken(e.name));
  function addLib(e) {
    onAddStretch(e.name, group, e);
    setAdded((a) => [...a, e.name]);
  }
  function addCustom() {
    const name = titleCaseWords(custom).trim();
    if (!name) return;
    const known = findKnownMove(name);
    if (FOAM_INTENT_RE.test(name)) { onAddActivity(name); setAdded((x) => [...x, name]); setCustom(''); return; }
    if (known && known.kind !== 'lift') onAddStretch(known.name, known.muscleGroup, known);
    else onAddStretch(name, 'Flexibility', { sets: 2, reps: '20-30s' });
    setAdded((a) => [...a, name]);
    setCustom('');
  }
  return (
    <div style={{ background: INK_2, borderLeft: `3px solid ${BRICK}` }} className="rounded-md px-4 py-3 mb-4 groove-ease-in">
      <div style={{ color: PAPER }} className="text-base font-medium mb-2 text-center">Add a Stretch</div>
      <div className="flex flex-wrap justify-center gap-1.5 mb-2.5">
        {groups.map((g) => (
          <button
            key={g}
            onClick={() => setGroup(g)}
            style={{ background: group === g ? BRICK : INK_3, color: group === g ? PAPER : PAPER_DIM }}
            className="px-3 py-1.5 rounded-full text-sm"
          >
            {g}
          </button>
        ))}
      </div>
      <div className="space-y-1.5 mb-3">
        {list.length === 0 ? (
          <div style={{ color: TEXT_SOFT }} className="text-sm text-center py-1">All the {group.toLowerCase()} stretches are in your workout.</div>
        ) : list.map((e) => (
          <button
            key={e.name}
            onClick={() => addLib(e)}
            style={{ background: INK_3, color: PAPER }}
            className="w-full rounded-md px-3 py-2.5 text-sm flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-1.5 min-w-0"><Plus size={14} color={BRICK} /> <span className="truncate">{e.name}</span></span>
            <span style={{ color: TEXT_SOFT }} className="shrink-0">{e.sets}×{e.reps}</span>
          </button>
        ))}
      </div>
      <div style={{ borderTop: `1px dashed ${INK_3}` }} className="pt-2.5 mb-2.5">
        <div style={{ color: TEXT_SOFT }} className="text-sm mb-1.5 text-center">Foam Roll</div>
        <div className="flex flex-wrap justify-center gap-1.5">
          {['Upper Body', 'Lower Body', 'Full Body'].map((r) => (
            <button key={r} onClick={() => { onAddActivity(`Foam Rolling ${r}`); setAdded((x) => [...x, `Foam Roll ${r}`]); }} style={{ background: INK_3, color: PAPER_DIM }} className="px-3 py-1.5 rounded-full text-sm">{r}</button>
          ))}
        </div>
      </div>
      <div style={{ borderTop: `1px dashed ${INK_3}` }} className="pt-2.5">
        <div style={{ color: TEXT_SOFT }} className="text-sm mb-1.5 text-center">Or log time doing</div>
        <div className="flex flex-wrap justify-center gap-1.5 mb-2.5">
          {FLEXIBILITY_ACTIVITIES.filter((a) => !taken(a) && a !== 'Foam Rolling').map((a) => (
            <button
              key={a}
              onClick={() => { onAddActivity(a); setAdded((x) => [...x, a]); }}
              style={{ background: INK_3, color: PAPER_DIM }}
              className="px-3 py-1.5 rounded-full text-sm"
            >
              {a}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={custom}
            onChange={(e) => setCustom(titleCaseLive(e.target.value))}
            onKeyDown={(e) => { if (e.key === 'Enter') addCustom(); }}
            onFocus={keepInView}
            placeholder="Or type your own stretch"
            style={nameBoxStyle}
            className="flex-1 min-w-0 rounded-md px-3 py-2.5 text-base outline-none text-center"
          />
          <button
            onClick={addCustom}
            disabled={!custom.trim()}
            style={{ background: custom.trim() ? BRICK : INK_3, color: custom.trim() ? PAPER : TEXT_SOFT }}
            className="shrink-0 rounded-md px-4 py-2.5 text-sm font-medium"
          >
            Add
          </button>
        </div>
        <SimilarSuggestions query={custom} kinds={['stretch']} exclude={[...usedNames, ...added]} onPick={(e) => { onAddStretch(e.name, e.muscleGroup, e); setAdded((a) => [...a, e.name]); setCustom(''); }} />
      </div>
      <button onClick={onDone} style={{ background: SKY, color: INK }} className="w-full rounded-md py-2.5 text-sm font-medium mt-3">
        {added.length > 0 ? `Done (${added.length} added)` : 'Cancel'}
      </button>
    </div>
  );
}

function AddAerobicForm({ onAdd, onCancel, activities = AEROBIC_ACTIVITIES_QUICK, targetPlaceholder = 'Target, optional (e.g. 10 min @ moderate pace)' }) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');

  return (
    <div style={{ background: INK_2 }} className="rounded-md px-4 py-3 mb-4">
      <div style={{ color: TEXT_SOFT }} className="text-sm mb-2 text-center">Pick an activity, or type your own</div>
      <div className="flex flex-wrap justify-center gap-2 mb-3">
        {activities.map((a) => (
          <button
            key={a}
            onClick={() => setName(a)}
            style={{ background: name === a ? SKY : INK_3, color: name === a ? INK : PAPER_DIM }}
            className="px-3 py-1.5 rounded-full text-sm"
          >
            {a}
          </button>
        ))}
      </div>
      <input
        type="text"
        value={name}
        onChange={(e) => setName(titleCaseLive(e.target.value))}
        placeholder="Activity name"
        style={{ background: INK_3, color: PAPER }}
        className="w-full rounded-md px-3 py-2.5 text-sm outline-none text-center mb-3"
      />
      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={targetPlaceholder}
        style={{ background: INK_3, color: PAPER }}
        className="w-full rounded-md px-3 py-2.5 text-sm outline-none text-center mb-3"
      />
      <div className="flex items-center gap-2">
        <button onClick={onCancel} style={{ color: TEXT_SOFT }} className="text-sm py-2.5 px-3">
          Cancel
        </button>
        <button
          onClick={() => onAdd(name, note)}
          disabled={!name.trim()}
          style={{ background: name.trim() ? SKY : INK_3, color: name.trim() ? INK : TEXT_SOFT }}
          className="flex-1 rounded-md py-2.5 text-sm font-medium"
        >
          Add to Workout
        </button>
      </div>
    </div>
  );
}

function formatDaysSince(days) {
  if (days == null) return '';
  if (days === 0) return 'today';
  if (days === 1) return '1 day ago';
  if (days < 14) return `${days} days ago`;
  const weeks = Math.round(days / 7);
  return `${weeks} week${weeks === 1 ? '' : 's'} ago`;
}

function CardHeader({ title, index, onOpenSwap, onRemove, onDone, onTitleClick }) {
  return (
    <div className="relative flex items-center justify-center mb-1 min-h-[2rem]">
      <div onClick={onTitleClick || onDone} style={{ color: PAPER, paddingInline: `${((onDone ? 1 : 0) + (onOpenSwap ? 1 : 0) + 1) * 1.9}rem` }} className={`min-w-0 text-base font-bold text-center ${onDone ? 'cursor-pointer' : ''}`}>
        {index != null && <span style={{ color: TEXT_SOFT }} className="font-medium mr-1.5">{index}.</span>}{title}
      </div>
      <div className="absolute right-0 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
        {onDone && (
          <button onClick={onDone} style={{ color: TEXT_SOFT }} className="p-2 -m-1" title="Done — collapse this exercise">
            <Check size={14} />
          </button>
        )}
        {onOpenSwap && (
          <button onClick={onOpenSwap} style={{ color: TEXT_SOFT }} className="p-2 -m-1" title="Swap for another exercise">
            <Replace size={14} />
          </button>
        )}
        <button onClick={onRemove} style={{ color: TEXT_SOFT }} className="p-2 -m-1">
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

function roundToFive(n) {
  return Math.round(n / 5) * 5;
}

// Pull-ups, dips and chin-ups default to "use bodyweight" because the
// lifter's own weight is the load. Any other exercise (walking lunges,
// push-ups...) can still be switched to bodyweight from its edit panel.
// Bodyweight lifts show the real load (bodyweight plus whatever was added,
// e.g. 185 + 15 = 200), or "BW" when nothing was added.
function bwLabel(totalWeight, bodyweight) {
  const total = Math.round(Number(totalWeight) || 0);
  const added = total - Math.round(Number(bodyweight) || 0);
  return added > 0 ? String(total) : 'BW';
}

function isBodyweightEligible(name) {
  return /pull-up|dip|chin-up/i.test(name || '');
}

// byTime/useBodyweight are controlled from outside (ExerciseCard's swipe-
// to-edit settings panel) so those toggles live in one place instead of
// cluttering every card — callers that don't need that (SupersetCard)
// just own the same two bits of state locally and pass them through.
const AUTO_WARMUP = false;
function WeightRepsInput({ exercise, style, bodyweight, last, onLog, nextSetNumber, onFinish, byTime, useBodyweight, loggedSets, variantKey = null, variantHasHistory = false, plateTag = false }) {
  // Reopening the app mid-workout remounts this component, wiping the
  // weight/reps the user had typed in for the next set — but any set
  // already logged THIS workout survived (it's persisted), so prefer
  // continuing from that over falling back to last time's suggestion.
  const liftSets = (loggedSets || []).filter((s) => s.movementType !== 'aerobic');
  const workSets = liftSets.filter((s) => !s.isWarmup);
  const mostRecentLogged = workSets.length > 0
    ? [...workSets].sort((a, b) => (b.setNumber ?? 0) - (a.setNumber ?? 0))[0]
    : null;
  // The suggestion follows what was just lifted: once a working set is logged this workout, the next set is judged from
  // that set (so lifting more than the suggestion moves the suggestion), not from the last workout.
  const suggestionTotal = mostRecentLogged && mostRecentLogged.weight != null && mostRecentLogged.reps != null && !mostRecentLogged.durationSeconds
    ? (() => {
      const s2 = suggestNextWeight(exercise, { ...mostRecentLogged, isBodyweight: mostRecentLogged.isBodyweight }, style, 0);
      return s2 && s2.weight === Math.round(mostRecentLogged.weight / 5) * 5 ? { ...s2, note: 'Same as your last set' } : s2;
    })()
    : suggestNextWeight(exercise, last, style, last?.daysSince);
  // On a bodyweight lift (dips, pull-ups) the box is the weight ADDED to bodyweight, but logged sets store bodyweight + added.
  // Judge the suggestion from the added part only (a set of "BW x 15" at an older, lighter bodyweight is zero added), so it
  // never says "185 lb" to someone who weighs more than that. No added weight and nothing to progress = no suggestion.
  const suggestion = (() => {
    if (!useBodyweight) return suggestionTotal;
    const src = mostRecentLogged && mostRecentLogged.reps != null && !mostRecentLogged.durationSeconds ? mostRecentLogged : last;
    if (!src || src.weight == null || src.reps == null) return null;
    const added = src.isBodyweight ? Math.max(0, src.weight - (bodyweight || 0)) : 0;
    const s3 = suggestNextWeight(exercise, { ...src, weight: added, isBodyweight: true }, style, mostRecentLogged ? 0 : last?.daysSince);
    return s3 && s3.weight > 0 ? s3 : null;
  })();
  // Starts from the last/suggested weight for this exercise (or 0 if
  // there's no history yet), and from 8 reps — the middle of a typical
  // working-set rep range. Weight/reps then carry over set-to-set, so a
  // straight set of identical sets is just repeated taps of "Log set"
  // with no adjustment needed.
  const startWeightBase = useBodyweight
    ? (mostRecentLogged?.isBodyweight ? Math.max(0, (mostRecentLogged.weight ?? 0) - (bodyweight || 0)) : 0)
    : (mostRecentLogged?.weight ?? suggestion?.weight ?? last?.weight ?? null);
  // A barbell weighs 45 lb on its own, so a barbell lift is never lighter.
  // A name that says machine, plate-loaded, Smith, dumbbell, cable etc. is never a free barbell, even if the exercise
  // inherited 'barbell' from a swap or a typed name.
  const notFreeBar = /plate.?loaded|machine|smith|dumbbell|cable|kettlebell|landmine|assisted|bodyweight|single.?(leg|arm)|\bT-?Bar\b/i.test(exercise.name || '');
  // Typed-in names count too: the usual barbell lifts even without the word "barbell" (Pendlay Row, Deadlift, Back Squat...).
  const barbellName = /barbell|pendlay|deadlift|(back|front|pause|box|zercher) squat|(bench|overhead|military|push) press|power clean|snatch|good morning|bent.?over row|skull crusher|preacher curl|\bez.?bar|trap bar/i.test(exercise.name || '');
  const ezBar = /ez/i.test(variantKey || '');
  // The Equipment chip on lunges and squats (Barbell / Dumbbells / Smith Machine) decides the tools, whatever the name says.
  const pickedBar = variantKey === 'Barbell' || variantKey === 'Zercher';
  const pickedSmith = variantKey === 'Smith Machine';
  const pickedDb = variantKey === 'Dumbbells';
  const isBarbell = pickedBar || (!pickedSmith && !pickedDb && !notFreeBar && (exercise.equipment === 'barbell' || barbellName || ezBar));
  // An EZ bar is lighter than an Olympic bar (about 20 lb); with no bar chosen yet on a curl or extension, don't block the Log button.
  const ezCapable = /curl|extension|skull/i.test(exercise.name || '');
  const barLb = ezBar ? EZ_BAR_LB : ezCapable && !variantKey ? 0 : BARBELL_MIN_LB;
  const barbellFloor = isBarbell && !useBodyweight ? barLb : 0;
  // Free weights (barbell, dumbbell, kettlebell) open with a lighter warm-up set based on what the lifter has been working
  // with; the later sets go to the working weight. Machines, cables, bodyweight and holds just start at the working weight.
  const freeWeight = !useBodyweight && !byTime && (isBarbell || pickedDb || /dumbbell|kettlebell/i.test(exercise.name || '') || exercise.equipment === 'dumbbell');
  const workingW = suggestion?.weight ?? last?.weight ?? null;
  // Off (2026-11-22, Greg: the box should open on the suggested weight): flip AUTO_WARMUP to bring the half-weight first set back.
  const warmW = (() => {
    if (!AUTO_WARMUP || !freeWeight || !(workingW > 0)) return null;
    if (isBarbell) return workingW <= barLb + 10 ? null : Math.max(barLb, roundToFive(workingW * 0.5));
    return workingW < 20 ? null : Math.max(5, roundToFive(workingW * 0.5));
  })();
  const warmReps = style === 'Strength' ? 5 : 8;
  // The warm-up set is the first set of the exercise; once it is logged, set 2 goes to the working weight.
  const warmDone = warmW != null && liftSets.length > 0 && workSets.length === 0;
  const warmNow = warmW != null && liftSets.length === 0;
  const startWeight = warmNow ? warmW : warmDone ? workingW : startWeightBase;
  // Plate-loaded machines are usually loaded by the plates on each side, so those lifts can be typed per side
  // (stored as the total of both sides, so lb lifted and kcal stay right). On by default for them, remembered per exercise.
  const plateName = plateTag || pickedSmith || /plate.?loaded|smith|hack squat|leg press|t-?bar|belt squat|^hip thrust$/i.test(exercise.name || '');
  const perSideEligible = !useBodyweight && (plateName || isBarbell); // barbells too: plates per side + the bar
  const perSideKey = `groove:perSide:${(exercise.name || '').toLowerCase()}${plateTag ? ':plate' : ''}`;
  // A T-bar row has all its plates on one bar, and a belt squat shows its total load on the machine, so both start on total weight.
  const perSideDefault = plateName && !/t-?bar|belt squat/i.test(exercise.name || '');
  const [perSideOn, setPerSideOn] = useState(() => {
    try { const v = localStorage.getItem(perSideKey); return v == null ? perSideDefault : v === '1'; } catch { return perSideDefault; }
  });
  const f = perSideEligible && perSideOn ? 2 : 1; // total pounds = typed number x f + what the machine itself adds
  // Some machines have a sled or carriage that weighs something; set it once per exercise (0 = ignore it).
  const sledKey = `groove:machineAdds:${(exercise.name || '').toLowerCase()}${ezBar ? ':ez' : ''}`;
  const sledDefault = isBarbell ? barLb : 0;
  const [sled, setSled] = useState(() => { try { const v = localStorage.getItem(sledKey); return v == null ? sledDefault : Number(v) || 0; } catch { return sledDefault; } });
  const [sledOpen, setSledOpen] = useState(false);
  // Choosing a different bar (EZ vs straight) loads that bar's remembered weight.
  const firstSled = useRef(true);
  useEffect(() => {
    if (firstSled.current) { firstSled.current = false; return; }
    try { const v = localStorage.getItem(sledKey); setSled(v == null ? sledDefault : Number(v) || 0); } catch { setSled(sledDefault); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sledKey]);
  const extra = f === 2 ? sled : 0;
  function changeSled(v) {
    const n = v === '' ? 0 : Math.max(0, Number(v) || 0);
    setSled(n);
    try { localStorage.setItem(sledKey, String(n)); } catch { /* storage unavailable */ }
  }
  const fromTotal = (v) => (f === 2 ? Math.max(0, Math.round((v - extra) / 2 / 2.5) * 2.5) : roundToFive(v));
  // Always the total weight, the same number a logged set chip shows. (Per-side lives only in the weight box, with a Total line under it.)
  const shownW = (w) => formatMoneyLikeWeight(w) ?? '—';
  function togglePerSide() {
    weightTouched.current = true;
    const next = !perSideOn;
    setPlates([]);
    setPerSideOn(next);
    try { localStorage.setItem(perSideKey, next ? '1' : '0'); } catch { /* storage unavailable */ }
    setWeight((w) => (w === '' ? '' : next ? Math.max(0, Math.round(((Number(w) - sled) / 2) * 10) / 10) : Number(w) * 2 + sled));
  }
  const [weight, setWeight] = useState(Math.max(f === 1 ? barbellFloor : 0, startWeight != null ? fromTotal(startWeight) : 0));
  const belowBarbell = barbellFloor > 0 && Number(weight) * f + extra < barbellFloor;
  // Switching to/from bodyweight changes what the number means (added
  // load vs. total), so start the field over instead of carrying it across.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    setWeight(useBodyweight ? 0 : Math.max(isBarbell && f === 1 ? barLb : 0, fromTotal(mostRecentLogged?.isBodyweight ? 0 : (mostRecentLogged?.weight ?? suggestion?.weight ?? last?.weight ?? 0))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useBodyweight]);
  // Choosing a grip / bar that has its own history moves the weight box to what that variation last used.
  const firstVariant = useRef(true);
  useEffect(() => {
    if (firstVariant.current) { firstVariant.current = false; return; }
    if (!variantHasHistory || !last) return;
    const w = suggestNextWeight(exercise, last, style, last?.daysSince)?.weight ?? last.weight;
    if (w == null) return;
    const base = useBodyweight ? (last.isBodyweight ? Math.max(0, last.weight - (bodyweight || 0)) : 0) : fromTotal(w);
    setWeight(Math.max(isBarbell && !useBodyweight && f === 1 ? barLb : 0, base));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variantKey]);
  const [reps, setReps] = useState(warmNow ? warmReps : warmDone ? (last?.reps ?? 8) : (mostRecentLogged?.reps ?? 8));
  const repsRef = useRef(null);
  const jumpTimer = useRef(null);
  useEffect(() => () => clearTimeout(jumpTimer.current), []);
  // A weight ending in 0 or 5 is usually finished (135, 45, 22.5), so hop to reps after a short pause
  // (the pause lets 10 become 105 for anyone still typing).
  // Plate buttons remember the order they were tapped so Undo can take the last one back off.
  const [plates, setPlates] = useState([]);
  const [optsOpen, setOptsOpen] = useState(false);
  const [tipOn, setTipOn] = useState(() => { try { return localStorage.getItem('groove:plateTip') !== '1'; } catch { return false; } });
  function dismissTip() {
    setTipOn(false);
    try { localStorage.setItem('groove:plateTip', '1'); } catch { /* storage unavailable */ }
  }
  function addPlate(pl) {
    weightTouched.current = true;
    setPlates((p) => [...p, pl]);
    setWeight((w) => Math.round(((Number(w) || 0) + pl) * 10) / 10);
    if (tipOn) dismissTip();
  }
  function undoPlate() {
    weightTouched.current = true;
    if (plates.length > 0) {
      const last = plates[plates.length - 1];
      setPlates((p) => p.slice(0, -1));
      setWeight((w) => Math.max(0, Math.round(((Number(w) || 0) - last) * 10) / 10));
    } else {
      setWeight(0);
    }
  }
  function weightTyped(v) {
    weightTouched.current = true;
    setPlates([]);
    setWeight(v === '' ? '' : Number(v));
    clearTimeout(jumpTimer.current);
    if (!byTime && /[05]$/.test(String(v)) && Number(v) > 0) jumpTimer.current = setTimeout(() => { repsRef.current?.focus(); }, 650);
  }
  const [seconds, setSeconds] = useState(mostRecentLogged?.durationSeconds ?? (isHoldExercise(exercise) ? Number(String(exercise.reps).match(/\d+/)?.[0]) || 30 : 30));
  // Hold timer: counts the seconds box down, double beep at zero.
  const [timeLeft, setTimeLeft] = useState(null);
  useEffect(() => {
    if (timeLeft == null) return undefined;
    if (timeLeft <= 0) { doubleBeep(); keepAwake(false); setTimeLeft(null); return undefined; }
    const t = setTimeout(() => setTimeLeft((n) => (n == null ? null : n - 1)), 1000);
    return () => clearTimeout(t);
  }, [timeLeft]);
  const lockedAwake = useRef(false); // only release the screen lock if this timer took it
  // Starting from a tap while the seconds box still has the keyboard up: the tap is taken on touch-down (before the keyboard
  // closes and the page shifts), and the box is put away so the countdown is what you see.
  function toggleTimer() {
    try { document.activeElement?.blur?.(); } catch { /* nothing focused */ }
    unlockAudio();
    const starting = timeLeft == null;
    lockedAwake.current = starting;
    setTimeLeft(starting ? Number(seconds) : null);
    keepAwake(starting);
  }
  function restartTimer() {
    try { document.activeElement?.blur?.(); } catch { /* nothing focused */ }
    unlockAudio();
    setTimeLeft(Number(seconds));
  }
  useEffect(() => () => { if (lockedAwake.current) keepAwake(false); }, []);

  // History can arrive after the card first draws; until the weight box is touched, keep it on the warm-up weight.
  const weightTouched = useRef(false);
  useEffect(() => {
    if (!warmNow || weightTouched.current) return;
    setWeight(Math.max(f === 1 ? barbellFloor : 0, fromTotal(warmW)));
    setReps(warmReps);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warmNow, warmW]);
  // Right after the warm-up set is logged, the next set starts at the working weight.
  // The Warm-up box: ticked by itself for the suggested lighter first set. A ticked set is saved as a warm-up
  // (set 0): it shows in the exercise's history but never counts toward target sets or lb lifted.
  const [warmCheck, setWarmCheck] = useState(warmNow);
  function toggleWarm() {
    const next = !warmCheck;
    setWarmCheck(next);
    if (!next && warmNow && !weightTouched.current && workingW > 0) {
      setWeight(Math.max(f === 1 ? barbellFloor : 0, fromTotal(workingW)));
      setReps(last?.reps ?? 8);
    }
  }

  function handleLog() {
    if (belowBarbell) return;
    const isWarm = warmCheck && !byTime && nextSetNumber === 1;
    const setNo = isWarm ? 0 : nextSetNumber;
    setPlates([]);
    const countPayload = byTime ? { reps: null, durationSeconds: seconds } : { reps, durationSeconds: null };
    if (useBodyweight) {
      onLog({ setNumber: setNo, weight: (bodyweight || 0) + weight, isBodyweight: true, ...countPayload });
    } else {
      onLog({ setNumber: setNo, weight: (Number(weight) || 0) * f + extra, isBodyweight: false, ...countPayload });
    }
    if (isWarm) {
      setWarmCheck(false);
      if (workingW > 0) setWeight(Math.max(f === 1 ? barbellFloor : 0, fromTotal(workingW)));
      setReps(last?.reps ?? 8);
    }
  }

  // One short line for target/last/suggested; units sit inside the boxes so
  // there is no label row above them.
  const rmTarget = targetLoad(style, oneRmFor(exercise.name));
  const contextBits = [
    `Target ${exercise.sets}×${exercise.reps}${exercise.rpe ? ` · RPE ${String(exercise.rpe).replace('-', '–')}` : ''}`,
    rmTarget && `Aim ${rmTarget.low}–${rmTarget.high} lb`,
    last && `Last ${last.isBodyweight ? bwLabel(last.weight, bodyweight) : shownW(last.weight)}×${last.durationSeconds ? `${last.durationSeconds}s` : (last.reps ?? '—')}`,
    warmNow ? `Warm-up set, then ${shownW(workingW)}` : suggestion && (useBodyweight ? `Try +${suggestion.weight} lb` : `Try ${shownW(suggestion.weight)}`),
  ].filter(Boolean);

  const boxClass = 'w-full rounded-md pl-1.5 pr-7 py-2.5 text-base outline-none text-center';
  const boxStyle = { background: INK_3, color: PAPER, fontFamily: 'Outfit, sans-serif' };
  const unitClass = 'absolute right-2 top-1/2 -translate-y-1/2 text-xs pointer-events-none';

  return (
    <>
      <div className="flex items-center justify-center gap-2">
        <label className={`relative ${byTime ? 'w-[3.7rem]' : 'w-[4.3rem]'} shrink-0`}>
          <input
            type="number"
            inputMode="decimal"
            value={weight}
            onChange={(e) => weightTyped(e.target.value)}
            onFocus={(e) => e.target.select()}
            style={boxStyle}
            className={boxClass}
            aria-label={f === 2 ? 'Weight in pounds on each side' : 'Weight in pounds'}
          />
          <span style={{ color: TEXT_SOFT }} className={unitClass}>{useBodyweight ? '+lb' : f === 2 ? 'ea' : 'lb'}</span>
        </label>
        {byTime ? (
          <>
          <label className="relative w-[3.7rem] shrink-0">
            <input
              type="number"
              inputMode="numeric"
              value={seconds}
              onChange={(e) => setSeconds(e.target.value === '' ? '' : Number(e.target.value))}
              onFocus={(e) => e.target.select()}
              style={boxStyle}
              className={boxClass}
              aria-label="Seconds"
            />
            <span style={{ color: TEXT_SOFT }} className={unitClass}>sec</span>
          </label>
          {Number(seconds) > 0 && timeLeft != null && (
            <button
              onPointerDown={(e) => { e.preventDefault(); restartTimer(); }}
              onClick={(e) => { if (e.detail === 0) restartTimer(); }}
              style={{ background: INK_3, color: PAPER }}
              className="rounded-md py-2.5 px-2 min-w-[2.5rem] flex items-center justify-center"
              aria-label="Restart timer"
            >
              <RotateCcw size={18} />
            </button>
          )}
          {Number(seconds) > 0 && (
            <button
              onPointerDown={(e) => { e.preventDefault(); toggleTimer(); }}
              onClick={(e) => { if (e.detail === 0) toggleTimer(); }}
              style={{ background: timeLeft != null ? SKY : INK_3, color: timeLeft != null ? INK : PAPER }}
              className="rounded-md py-2.5 px-2 min-w-[2.5rem] text-base font-medium tabular-nums flex items-center justify-center"
              aria-label={timeLeft != null ? 'Stop timer' : 'Start hold timer'}
            >
              {timeLeft != null ? `${timeLeft}s` : <Timer size={18} />}
            </button>
          )}
          </>
        ) : (
          <label className="relative w-[4.3rem] shrink-0">
            <input
              type="number"
              inputMode="numeric"
              ref={repsRef}
              value={reps}
              onChange={(e) => setReps(e.target.value === '' ? '' : Number(e.target.value))}
              onFocus={(e) => e.target.select()}
              style={boxStyle}
              className={boxClass}
              aria-label="Reps"
            />
            <span style={{ color: TEXT_SOFT }} className={unitClass}>reps</span>
          </label>
        )}
        <button
          // Without this, tapping Log while a weight/reps field is still
          // focused blurs it first — closing the mobile keyboard and
          // shrinking the viewport right as the tap lands, which reads as
          // the page itself jumping/scrolling. Blocking the default
          // mousedown keeps focus (and the keyboard) exactly where it was.
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleLog}
          disabled={belowBarbell}
          style={{ background: belowBarbell ? INK_3 : SKY, color: belowBarbell ? TEXT_SOFT : INK }}
          className="flex-1 rounded-md py-2.5 text-base font-medium flex items-center justify-center gap-1"
        >
          <Plus size={16} /> Log
        </button>
        {onFinish && nextSetNumber > 1 && (
          <button
            onClick={onFinish}
            style={{ background: INK_3, color: PAPER }}
            className="rounded-md py-3 px-3"
            title="Finish this exercise"
          >
            <Check size={14} />
          </button>
        )}
      </div>
      {perSideEligible && (
        <div className="mt-1.5 flex flex-col items-center gap-1.5">
          {tipOn && (
            <div style={{ background: INK_3, color: PAPER_DIM }} className="rounded-md px-3 py-1.5 text-sm text-center flex items-start gap-2">
              <span>{perSideOn ? 'Tap the plates on one side. The total is added for you.' : 'Counting plates? Tap Weight Options to enter them per side.'}</span>
              <button onClick={dismissTip} aria-label="Got it" style={{ color: TEXT_SOFT }} className="shrink-0 -mr-1 px-1 underline">Got it</button>
            </div>
          )}
          {perSideOn && (
            <div className="flex items-center justify-center gap-1">
              {[45, 25, 10, 5].map((pl) => (
                <button
                  key={pl}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => addPlate(pl)}
                  style={{ background: INK_3, color: PAPER }}
                  className="rounded-full px-2.5 py-1.5 text-sm tabular-nums shrink-0"
                  aria-label={`Add a ${pl} pound plate to each side`}
                >
                  +{pl}
                </button>
              ))}
              <button onMouseDown={(e) => e.preventDefault()} onClick={undoPlate} style={{ color: TEXT_SOFT }} className="px-1.5 py-1 text-sm underline shrink-0">
                {plates.length > 0 ? 'Undo' : 'Clear'}
              </button>
            </div>
          )}
          {perSideOn && (
            <div style={{ color: PAPER_DIM }} className="text-sm tabular-nums">
              Total {(Number(weight) || 0) * 2 + extra} lb
              <span style={{ color: TEXT_SOFT }}> (2 × {Number(weight) || 0}{extra > 0 ? ` + ${isBarbell ? 'bar' : 'machine'} ${extra}` : ''})</span>
            </div>
          )}
          <button onClick={() => setOptsOpen((v) => !v)} style={{ color: TEXT_SOFT }} className="text-sm underline">
            {optsOpen ? 'Hide Weight Options' : 'Weight Options'}
          </button>
          {optsOpen && (
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex items-center justify-center gap-4 whitespace-nowrap">
                <button
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={togglePerSide}
                  style={{ background: INK_3, color: PAPER }}
                  className="rounded-full px-3 py-1 text-sm"
                >
                  {perSideOn ? 'Use Total Weight' : 'Use Per Side'}
                </button>
                {perSideOn && (
                  <button onClick={() => setSledOpen((v) => !v)} style={{ background: INK_3, color: PAPER }} className="rounded-full px-3 py-1 text-sm">
                    {isBarbell ? `Bar ${sled} lb` : sled > 0 ? `Machine +${sled}` : 'Machine Adds'}
                  </button>
                )}
              </div>
              {perSideOn && sledOpen && (
                <div style={{ color: TEXT_SOFT }} className="text-sm flex items-center gap-2 whitespace-nowrap">
                  {isBarbell ? 'The bar weighs' : 'The sled itself weighs'}
                  <input
                    type="number"
                    inputMode="decimal"
                    value={sled || ''}
                    placeholder="0"
                    onChange={(e) => changeSled(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    style={{ background: INK_3, color: PAPER }}
                    className="w-16 rounded-md px-2 py-1 text-base text-center outline-none"
                    aria-label={isBarbell ? 'Bar weight in pounds' : 'Machine weight in pounds'}
                  />
                  lb
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <div className="mt-1.5 flex items-center justify-center gap-2 flex-wrap">
        {!byTime && nextSetNumber === 1 && (
          <button
            onClick={toggleWarm}
            aria-pressed={warmCheck}
            style={{ background: warmCheck ? SKY : INK_3, color: warmCheck ? INK : PAPER_DIM, fontFamily: 'Outfit, sans-serif' }}
            className="rounded-full pl-1.5 pr-2.5 py-1 text-sm flex items-center gap-1"
          >
            <span style={{ border: `1.5px solid ${warmCheck ? INK : TEXT_SOFT}` }} className="w-4 h-4 rounded-[4px] flex items-center justify-center">
              {warmCheck && <Check size={12} strokeWidth={3} />}
            </span>
            Warm-up
          </button>
        )}
        {contextBits.length > 0 && (
          <span style={{ color: TEXT_SOFT }} className="text-[13px] text-center">{contextBits.join(' · ')}</span>
        )}
      </div>
      {belowBarbell && <div style={{ color: TEXT_SOFT }} className="text-sm text-center mt-1 mb-2">The bar alone is {barLb} lb.</div>}
    </>
  );
}

// Swipe left reveals Swap/Edit/Delete — same reveal-a-drawer pattern as
// Birdseye's goal rows (see GoalRow): the row's own content never moves,
// three buttons slide in from off-screen to overlay it.
// Options for an exercise row, behind a visible "..." button (it used to be a left swipe, which fought with
// swiping between tabs and was hard to discover): Swap, Move up / down, Edit, Remove.
// `menuSide` is where the button sits: right on a collapsed row, left on an open card.
function SwipeActions({ children, title, onSwap, onSuperset, supersetLabel = 'Make a Superset', onEdit, editLabel = 'Edit Settings', onRemove, onUndo, onNever, onMoveUp, onMoveDown, onHistory, menuSide = 'right', menuClass }) {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false); // the rarely used actions stay folded until asked for
  const hasMore = Boolean(onNever || onEdit || onMoveUp || onMoveDown);
  const arm = useArmed();
  const sheet = useSwipeDown(() => setOpen(false));
  const close = () => setOpen(false);
  const row = (key, label, Icon, color, onClick, wide = false) => (
    <button key={key} onClick={onClick} style={{ background: INK_3, color: PAPER }} className={`w-full flex items-center justify-center gap-1.5 rounded-md py-2.5 px-2 text-sm font-medium${wide ? ' col-span-2' : ''}`}>
      <Icon size={15} color={color} /> {label}
    </button>
  );
  // The buttons sit two across; when a group has an odd number, the last one stretches across so there is no gap.
  const group = (list) => list.filter(Boolean).map((r, i, all) => row(r[0], r[1], r[2], r[3], r[4], all.length % 2 === 1 && i === all.length - 1));
  return (
    <div className="relative rounded-md">
      {children}
      <button
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        style={{ color: TEXT_SOFT }}
        className={`absolute top-1/2 -translate-y-1/2 ${menuClass || (menuSide === 'left' ? 'left-0.5 top-5' : 'right-1')} z-[1] w-9 h-9 flex items-center justify-center rounded-full`}
        aria-label="Exercise options"
      >
        <MoreHorizontal size={18} />
      </button>
      {open && (
        <Portal>
          <div style={{ background: 'rgba(0,0,0,0.6)' }} className="fixed inset-0 flex items-end md:items-center justify-center z-50" onClick={close}>
            <div ref={sheet.ref} {...sheet.handlers} style={{ background: INK_2, ...sheet.style }} className="w-full max-w-sm rounded-t-2xl md:rounded-2xl px-5 py-5" onClick={(e) => e.stopPropagation()}>
              <div style={{ background: TEXT_SOFT, opacity: 0.45 }} className={GRAB_BAR_CLASS} />
              {title && <div style={{ color: PAPER }} className="text-base font-bold text-center mb-2.5">{title}</div>}
              <div className="grid grid-cols-2 gap-2">
                {group([
                  onUndo && ['undo', 'Not Finished Yet', Check, LIME, () => { close(); onUndo(); }],
                  onSwap && ['swap', 'Swap', Replace, LIME, () => { close(); onSwap(); }],
                  onSuperset && ['superset', supersetLabel, Link2, LIME, () => { close(); onSuperset(); }],
                  onHistory && ['history', 'Your History', TrendingUp, SKY, () => { close(); onHistory(); }],
                ])}
                {hasMore && !more && (
                  <button onClick={() => setMore(true)} style={{ color: TEXT_SOFT }} className="col-span-2 text-sm py-1.5 flex items-center justify-center gap-1">More Options <ChevronDown size={14} /></button>
                )}
                {more && group([
                  onNever && ['never', 'Never Suggest', Replace, TEXT_SOFT, () => { close(); onNever(); }],
                  onEdit && ['edit', editLabel, SlidersHorizontal, SKY, () => { close(); onEdit(); }],
                  onMoveUp && ['up', 'Move Up', ChevronUp, TEXT_SOFT, () => { close(); onMoveUp(); }],
                  onMoveDown && ['down', 'Move Down', ChevronDown, TEXT_SOFT, () => { close(); onMoveDown(); }],
                ])}
                <button
                  onClick={() => arm.press('remove', () => { close(); onRemove(); })}
                  data-armed={arm.armed === 'remove'}
                  style={{ background: BRICK, color: PAPER, outline: arm.armed === 'remove' ? `2px solid ${PAPER}` : 'none', outlineOffset: -4 }}
                  className="col-span-2 w-full flex items-center justify-center gap-1.5 rounded-md py-2.5 text-sm font-medium"
                >
                  <Trash2 size={15} /> {arm.armed === 'remove' ? 'Tap Again to Remove' : 'Remove'}
                </button>
              </div>
              <button onClick={close} style={{ color: TEXT_SOFT }} className="w-full text-sm pt-3 pb-1 text-center">Cancel</button>
            </div>
          </div>
        </Portal>
      )}
    </div>
  );
}

// Holds (Plank, Wall Sit) are counted in seconds, not reps: their target reads like "30-60s".
const isHoldExercise = (ex) => /\d\s*s\b/i.test(String(ex?.reps || ''));

// Once a month, on a bodyweight lift (pull-ups, dips...), a quick check that the weight on file is still right, because it sets
// the load those lifts are counted at. Asked at most every 30 days per phone.
function BodyweightNudge({ bodyweight }) {
  const { user } = useAuth();
  const key = `groove:bwAsked:${user?.id || ''}`;
  const [shown, setShown] = useState(() => { try { return Date.now() - Number(localStorage.getItem(key) || 0) > 30 * 864e5; } catch { return false; } });
  const [val, setVal] = useState(bodyweight != null ? String(bodyweight) : '');
  if (!shown || !user) return null;
  const close = () => { try { localStorage.setItem(key, String(Date.now())); } catch { /* storage blocked */ } setShown(false); };
  async function save() {
    const v = parseFloat(val);
    if (v > 0) {
      await supabase.from('profiles').update({ bodyweight_lb: v }).eq('id', user.id);
      logMeasurement(user.id, 'bodyweight', v);
      window.dispatchEvent(new CustomEvent('groove:bodyweightChanged', { detail: v }));
    }
    close();
  }
  return (
    <div style={{ background: INK_3 }} className="rounded-md px-3 py-2 mb-2 text-sm text-center">
      <div style={{ color: PAPER_DIM }}>Still {bodyweight != null ? `${bodyweight} lb` : 'your weight'}? Bodyweight lifts use it.</div>
      <div className="flex items-center justify-center gap-2 mt-1.5">
        <input type="number" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} aria-label="Bodyweight in pounds" style={{ background: INK_2, color: PAPER }} className="w-20 rounded-md px-2 py-1.5 text-base text-center outline-none" />
        <button onClick={save} style={{ background: SKY, color: INK }} className="rounded-md px-3 py-1.5 text-sm font-medium">Update</button>
        <button onClick={close} style={{ color: TEXT_SOFT }} className="px-2 py-1.5 text-sm">Not Now</button>
      </div>
    </div>
  );
}

// "One Side at a Time" (unilateral or alternating dumbbell work) rides along in the set's `distance` text after the
// grip / handle choice ("Neutral Grip · One Side"), so no database change is needed. These keep the two apart.
const SIDE_TAG = 'One Side';
const DEFICIT_TAG = 'Deficit';
const PLATE_TAG = 'Plate-Loaded';
const PLATE_OPTION = { label: 'Equipment', options: ['Plate-Loaded'], empty: 'Weight Stack' };
function splitDist(d) {
  const parts = String(d || '').split(' · ').filter(Boolean);
  return { variant: parts.filter((x) => x !== SIDE_TAG && x !== DEFICIT_TAG && x !== PLATE_TAG).join(' · ') || null, each: parts.includes(SIDE_TAG), deficit: parts.includes(DEFICIT_TAG), plate: parts.includes(PLATE_TAG) };
}
function joinDist(variant, each, deficit, plate) {
  const out = [variant, each ? SIDE_TAG : null, deficit ? DEFICIT_TAG : null, plate ? PLATE_TAG : null].filter(Boolean).join(' · ');
  return out || null;
}
// "One Side at a Time" only where alternating or single-arm / single-leg work makes sense with dumbbells (or kettlebells):
// presses, rows, raises, curls, kickbacks, overhead extensions, lunges and step-ups. Not for flies, pullovers, shrugs, goblet
// squats, hip thrusts or swings, anything done with a bar, plate, cable or machine, or lifts that are already one-sided.
function isSideEligible(exercise, variant) {
  const name = exercise?.name || '';
  if (variant && /Barbell|EZ|Plate|Cable|Machine|Smith|Bodyweight|Rope|Straight|V-Bar|Split/i.test(variant)) return false;
  if (/Barbell|Cable|Machine|Smith|Plate|Preacher|Concentration|Single-(Arm|Leg)|One-(Arm|Leg)|Bulgarian|Leg Curl|Hamstring|Pullover|Fly$|Shrug|Goblet|Hip Thrust|Swing|Squat|Deadlift|Romanian|Good Morning|Calf|Crunch/i.test(name) && !/Rear Delt Fly/i.test(name)) return false;
  const free = /dumbbell|kettlebell/i.test(name) || exercise?.equipment === 'dumbbell' || /^Dumbbells?$/i.test(variant || '') || variant === 'Single Arm';
  if (!free) return false;
  // Overhead extensions and skull crushers are only one-sided with a dumbbell.
  if (/Tricep Extension|Skull Crusher/i.test(name)) return variant ? /^Dumbbells?$/i.test(variant) : exercise?.equipment === 'dumbbell' || /Dumbbell/i.test(name);
  return /Press|Row|Raise|Curl|Kickback|Lunge|Step-Up|Rear Delt Fly|Extension/i.test(name);
}
// Plate-Loaded is an option on the press, row and pulldown machines and cables (the same lift, loaded with plates instead of a stack),
// so its history stays with the lift. It turns on the plate buttons and keeps its own Last / Try.
function isPlateOptionEligible(exercise) {
  const n = exercise?.name || '';
  if (!/machine|cable/i.test(exercise?.equipment || '') && !/machine|cable/i.test(n)) return false;
  if (/plate|smith|t-?bar|hack|leg press|barbell|dumbbell|kettlebell|pendlay/i.test(n)) return false;
  return /(Chest|Shoulder|Incline|Decline) Press|Pulldown|Row|Pullover|Pec Deck/i.test(n);
}
// Deficit (standing on a plate or platform) suits the conventional, sumo and trap bar deadlifts (not Romanian or single-leg ones) and lunges / split squats.
function isDeficitEligible(exercise) {
  const n = exercise?.name || '';
  if (/lunge|split squat/i.test(n)) return true; // a front-foot (or rear-foot) deficit on a plate or step
  return /deadlift/i.test(n) && !/romanian|single/i.test(n);
}
function loadEach(name) { try { return localStorage.getItem(`groove:oneSide:${name}`) === '1'; } catch { return false; } }
function saveEach(name, on) { try { if (on) localStorage.setItem(`groove:oneSide:${name}`, '1'); else localStorage.removeItem(`groove:oneSide:${name}`); } catch { /* storage blocked */ } }

function SideCheck({ checked, onChange, label = 'One Side at a Time' }) {
  return (
    <label className="mb-2 flex items-center justify-center gap-2 text-sm" style={{ color: PAPER_DIM }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4" style={{ accentColor: SKY }} />
      {label}
    </label>
  );
}

function ExerciseCard({
  index, exercise, style, bodyweight, loggedSets, last, onLogSet, onDeleteSet, onOpenSwap, onRemove,
  isActive, onActivate, onCollapse, onQuickAerobic, onUpdateSet, combinedActivity, preset, isDone, onDone, onUndo, onNever, onSuperset, onMoveUp, onMoveDown, lastFor, modalityChoices: modChoices = [], onModalityPick,
}) {
  const [modOpen, setModOpen] = useState(false);
  const nextSetNumber = loggedSets.filter((s) => s.movementType !== 'aerobic' && !s.isWarmup).length + 1;
  const [showSettings, setShowSettings] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const guide = guideFor(exercise.name);
  // Grip / handle / bar: chosen per set for Pull-Ups, otherwise once and kept for this workout (never carried to the next one).
  const variation = variationFor(exercise.name);
  const lastRaw = [...loggedSets].reverse().find((x) => x.movementType !== 'aerobic' && x.distance)?.distance || null;
  const lastLabel = splitDist(lastRaw).variant;
  // Show the grip/bar on each logged set only when the sets differ (or it changes every set); the chip above already says it.
  const mixedVariants = Boolean(variation?.perSet) || new Set(loggedSets.map((x) => x.distance).filter(Boolean)).size > 1;
  const [variant, setVariant] = useState(() => (variation && !variation.perSet && variation.options.includes(lastLabel) ? lastLabel : variation && !variation.perSet && variation.label !== 'Grip' && variation.options.includes(readSetup(exercise.name).variant) ? readSetup(exercise.name).variant : null));
  const [eachSide, setEachSide] = useState(() => (lastRaw ? splitDist(lastRaw).each : loadEach(exercise.name)));
  const sideOk = isSideEligible(exercise, variant);
  const deficitOk = isDeficitEligible(exercise);
  const [deficit, setDeficit] = useState(() => splitDist(lastRaw).deficit);
  const plateOk = isPlateOptionEligible(exercise);
  const [plate, setPlate] = useState(() => (lastRaw ? splitDist(lastRaw).plate : Boolean(readSetup(exercise.name).plate)));
  useEffect(() => { writeSetup(exercise.name, { variant: variation && !variation.perSet && variation.label !== 'Grip' ? variant : null, plate: plateOk ? plate : false }); }, [variant, plate]); // eslint-disable-line react-hooks/exhaustive-deps
  const logWithVariant = (p) => { onLogSet('distance' in p ? p : { ...p, distance: joinDist(variant, sideOk && eachSide, deficitOk && deficit, plateOk && plate) }); if (variation?.perSet) setVariant(null); };
  // Last / Try follow the chosen variation once there is history for it.
  const lastV = (variant || (plateOk && plate)) && lastFor ? lastFor(variant, plateOk && plate) : null;
  const lastShown = lastV && lastV.matchedVariant ? lastV : last;
  const [editingBurst, setEditingBurst] = useState(null);
  const [useBodyweight, setUseBodyweight] = useState(isBodyweightEligible(exercise?.name) && bodyweight != null);
  const [byTime, setByTime] = useState(isHoldExercise(exercise));
  const { armed, press } = useArmed();

  if (!isActive) {
    return (
      <SwipeActions title={exercise.name} onSwap={onOpenSwap} onSuperset={onSuperset} onEdit={() => { onActivate(); setShowSettings(true); }} onRemove={onRemove} onUndo={onUndo} onNever={onNever} onMoveUp={onMoveUp} onMoveDown={onMoveDown}>
        <button
          onClick={onActivate}
          style={{ background: isDone ? DONE_BG : INK_2, borderLeft: `3px solid ${isDone ? LIME : SKY}` }}
          className="w-full rounded-md pl-4 pr-11 py-3 flex items-center justify-between text-left"
        >
          <span className="min-w-0">
            <span style={{ color: PAPER }} className="text-base font-bold flex items-baseline gap-2">
              <span style={{ color: TEXT_SOFT }} className="font-medium">{index}.</span> <span>{exercise.name}{isDone && ' ✅'}</span>
            </span>
            <span style={{ color: TEXT_SOFT }} className="text-sm block pl-6">
              {loggedSets.length > 0 ? `${loggedSets.length} logged` : `${exercise.sets}×${exercise.reps}`}
            </span>
          </span>
        </button>
      </SwipeActions>
    );
  }

  return (
    <SwipeActions title={exercise.name} menuSide="left" onSwap={onOpenSwap} onSuperset={onSuperset} onEdit={() => setShowSettings((v) => !v)} onRemove={onRemove} onUndo={onUndo} onNever={onNever} onMoveUp={onMoveUp} onMoveDown={onMoveDown} onHistory={exercise.type === 'resistance' ? () => setStatsOpen(true) : null}>
      <div style={{ background: isDone ? DONE_BG : INK_2, borderLeft: `3px solid ${isDone ? LIME : SKY}` }} className="rounded-md px-4 py-2.5 groove-ease-in">
        <div className="flex items-center justify-between mb-1">
          <span className="w-6 shrink-0" aria-hidden="true" />
          <span onClick={onCollapse} style={{ color: PAPER }} className="flex-1 min-w-0 cursor-pointer text-base font-bold flex items-center justify-center gap-2 text-center">
            <span style={{ color: TEXT_SOFT }} className="font-medium">{index}.</span>
            <span>
              {(() => {
                const m = modChoices.length ? exercise.name.match(EQUIP_WORD_RE) : null;
                if (!m) return exercise.name;
                const i = exercise.name.indexOf(m[1]);
                return (<>{exercise.name.slice(0, i)}<button onClick={(e) => { e.stopPropagation(); setModOpen((v) => !v); }} style={{ color: SKY, textDecoration: 'underline dotted', textUnderlineOffset: 4 }} title="Switch equipment">{m[1]}</button>{exercise.name.slice(i + m[1].length)}</>);
              })()}
              {isDone && ' ✅'}
            </span>
          </span>
          <span className="flex items-center shrink-0">
            {guide && <button onClick={() => setGuideOpen(true)} style={{ color: SKY }} className="p-2 -m-1" aria-label={`How to: ${exercise.name}`}><Info size={16} /></button>}
            <button onClick={onCollapse} style={{ color: TEXT_SOFT }} className="p-2 -m-1 ml-1" title="Collapse">
              <ChevronUp size={16} />
            </button>
          </span>
        </div>
        {modOpen && modChoices.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1.5 mb-2 groove-ease-in">
            {modChoices.map((c) => (
              <button
                key={c.label}
                onClick={() => { setModOpen(false); if (!c.current) onModalityPick(c.ex); }}
                style={c.current ? { background: SKY, color: INK } : { background: INK_3, color: PAPER }}
                className="px-3 py-1 rounded-full text-sm"
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
        {guideOpen && guide && <ExerciseGuideSheet name={exercise.name} guide={guide} accent={SKY} onClose={() => setGuideOpen(false)} />}
        {statsOpen && <ExerciseStatsSheet name={exercise.name} onClose={() => setStatsOpen(false)} />}

        {showSettings && (
          <div style={{ background: INK_3 }} className="rounded-md px-3 py-2.5 mb-2.5 flex items-center justify-center gap-4">
            <button onClick={() => setByTime((v) => !v)} style={{ color: TEXT_SOFT }} className="text-sm flex items-center gap-1.5">
              <Check size={12} style={{ opacity: byTime ? 1 : 0.25 }} /> Log by seconds
            </button>
            <button onClick={() => setUseBodyweight((v) => !v)} style={{ color: TEXT_SOFT }} className="text-sm flex items-center gap-1.5">
              <Check size={12} style={{ opacity: useBodyweight ? 1 : 0.25 }} /> Use bodyweight{bodyweight != null ? ` (${bodyweight})` : ''}
            </button>
          </div>
        )}

        {loggedSets.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1 mb-1">
            {loggedSets.map((s) => (s.movementType === 'aerobic' || !onUpdateSet ? (
              <button
                key={s.id}
                onClick={() => {
                  if (s.movementType === 'aerobic' && onUpdateSet) setEditingBurst(s);
                  else press(s.id, () => onDeleteSet(s.id));
                }}
                style={{ background: armed === s.id ? BRICK : INK_3, color: armed === s.id ? PAPER : PAPER_DIM, fontFamily: 'Outfit, sans-serif' }}
                data-armed={armed === s.id}
                className="rounded-full px-2.5 py-1 text-sm tabular-nums flex items-center gap-1"
              >
                {s.movementType === 'aerobic'
                  ? `${s.distance ? `${s.distance} · ` : ''}${formatIntensityMinutes(s)}`
                  : <>{s.distance && mixedVariants ? <span style={{ color: TEXT_SOFT }} className="text-[13px] mr-1">{s.distance}</span> : null}{s.isWarmup ? <span style={{ color: TEXT_SOFT }} className="text-[13px] mr-1">W</span> : null}{s.isBodyweight ? bwLabel(s.weight, bodyweight) : s.weight ?? '—'}×{s.durationSeconds ? `${s.durationSeconds}s` : (s.reps ?? '—')}</>}
                <span style={{ borderLeft: `1px solid ${TEXT_SOFT}`, opacity: 0.9 }} className="pl-1.5 ml-0.5 flex items-center"><X size={12} strokeWidth={3} /></span>
              </button>
            ) : (
              // A lift's set: tap the numbers to flip it between a warm-up and a working set, tap the X to delete it.
              <span
                key={s.id}
                style={{ background: armed === s.id ? BRICK : INK_3, color: armed === s.id ? PAPER : PAPER_DIM, fontFamily: 'Outfit, sans-serif' }}
                data-armed={armed === s.id}
                className="rounded-full text-sm tabular-nums flex items-center overflow-hidden"
              >
                <button
                  onClick={() => onUpdateSet(s.id, { set_number: s.isWarmup ? loggedSets.filter((x) => x.movementType !== 'aerobic' && !x.isWarmup).length + 1 : 0 })}
                  aria-label={s.isWarmup ? 'Make this a working set' : 'Mark this set as a warm-up'}
                  title={s.isWarmup ? 'Tap to make this a working set' : 'Tap to mark as a warm-up'}
                  className="pl-2.5 pr-1.5 py-1 flex items-center gap-1"
                >
                  {s.distance && mixedVariants ? <span style={{ color: TEXT_SOFT }} className="text-[13px] mr-1">{s.distance}</span> : null}{s.isWarmup ? <span style={{ color: armed === s.id ? PAPER : TEXT_SOFT }} className="text-[13px] mr-1">W</span> : null}{s.isBodyweight ? bwLabel(s.weight, bodyweight) : s.weight ?? '—'}×{s.durationSeconds ? `${s.durationSeconds}s` : (s.reps ?? '—')}
                </button>
                <button
                  onClick={() => press(s.id, () => onDeleteSet(s.id))}
                  aria-label="Delete this set"
                  style={{ borderLeft: `1px solid ${TEXT_SOFT}` }}
                  className="pl-1.5 pr-2.5 py-1 flex items-center self-stretch"
                >
                  <X size={12} strokeWidth={3} />
                </button>
              </span>
            )))}
          </div>
        )}

        {useBodyweight && <BodyweightNudge bodyweight={bodyweight} />}
        <SetupRow
          variation={variation} variant={variant} onVariant={setVariant}
          plateOk={plateOk} plate={plate} onPlate={setPlate}
          sideOk={sideOk} eachSide={eachSide} onEach={(v) => { setEachSide(v); saveEach(exercise.name, v); }}
          deficitOk={deficitOk} deficit={deficit} onDeficit={setDeficit}
        />
        <WeightRepsInput
          key={plateOk && plate ? 'plate' : 'std'} plateTag={Boolean(plateOk && plate)}
          exercise={exercise} style={style} bodyweight={bodyweight} last={lastShown} variantKey={variant} variantHasHistory={Boolean(lastV && lastV.matchedVariant)}
          onLog={logWithVariant} nextSetNumber={nextSetNumber} onFinish={loggedSets.length > 0 ? () => { onDone && onDone(); onCollapse(); } : null}
          byTime={byTime} useBodyweight={useBodyweight} loggedSets={loggedSets}
        />
        {onQuickAerobic && nextSetNumber > 1 && (
          <div className="mt-2"><QuickAerobicButton fixedName={combinedActivity} preset={preset} onSubmit={onQuickAerobic} /></div>
        )}
        {editingBurst && (
          <EditBurstModal
            set={editingBurst}
            onClose={() => setEditingBurst(null)}
            onSave={(fields) => { onUpdateSet(editingBurst.id, fields); setEditingBurst(null); }}
            onRemove={() => { onDeleteSet(editingBurst.id); setEditingBurst(null); }}
          />
        )}
      </div>
    </SwipeActions>
  );
}

// Grip / handle / bar choice for an exercise (tap again to clear).
// All the per-exercise choices (grip, bar or equipment, plate-loaded, one side at a time, deficit) live behind ONE small chip,
// so an open lift stays clean. The chip says what is chosen; tap it to change. Pull-Ups (a grip every set) keep it open.
const setupKey = (name) => `groove:setup:${(name || '').toLowerCase()}`;
function readSetup(name) { try { return JSON.parse(localStorage.getItem(setupKey(name)) || '{}') || {}; } catch { return {}; } }
function writeSetup(name, v) { try { localStorage.setItem(setupKey(name), JSON.stringify(v)); } catch { /* storage blocked */ } }
function SetupRow({ variation, variant, onVariant, plateOk, plate, onPlate, sideOk, eachSide, onEach, deficitOk, deficit, onDeficit }) {
  const any = Boolean(variation) || plateOk || sideOk || deficitOk;
  const [open, setOpen] = useState(Boolean(variation?.perSet));
  if (!any) return null;
  const summary = [variant, plateOk && plate ? 'Plate-Loaded' : null, sideOk && eachSide ? 'One Side' : null, deficitOk && deficit ? 'Deficit' : null].filter(Boolean).join(' · ');
  return (
    <div className="mb-2">
      <div className="flex justify-center">
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          style={{ background: summary ? SKY : INK_3, color: summary ? INK : PAPER_DIM }}
          className="rounded-full px-3 py-1 text-[13px] font-medium inline-flex items-center gap-1 max-w-full"
        >
          <span className="truncate">{summary ? `Setup: ${summary}` : 'Setup'}</span>
          {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>
      {open && (
        <div style={{ background: INK_3 }} className="rounded-lg mt-1.5 px-3 py-2.5 space-y-2">
          {variation && <VariationChips inline variation={variation} value={variant} onChange={onVariant} />}
          {plateOk && <VariationChips inline variation={PLATE_OPTION} value={plate ? 'Plate-Loaded' : null} onChange={(v) => onPlate(v === 'Plate-Loaded')} />}
          {sideOk && <SideCheck checked={eachSide} onChange={onEach} />}
          {deficitOk && <SideCheck label="Deficit" checked={deficit} onChange={onDeficit} />}
        </div>
      )}
    </div>
  );
}

function VariationChips({ variation, value, onChange, inline = false }) {
  // A compact drop-down (the phone's own picker) instead of a row of chips: label on the left, the choice on the right.
  return (
    <div className={`${inline ? '' : 'mb-2 '}flex items-center justify-center gap-2`}>
      <span style={{ color: TEXT_SOFT }} className="text-[13px]">{variation.label}{variation.perSet ? ' This Set' : ''}</span>
      <select
        value={value || ''}
        onChange={(e) => onChange(e.target.value || null)}
        aria-label={variation.label}
        style={{ background: value ? SKY : INK_3, color: value ? INK : PAPER_DIM }}
        className={`rounded-full pl-3 pr-2 py-1 text-sm outline-none ${inline ? "max-w-[11rem]" : "max-w-[60%]"}`}
      >
        <option value="">{variation.empty || 'Choose'}</option>
        {variation.options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

// Each superset member owns its own reps/seconds + bodyweight toggle —
// supersets are rare enough that these stay inline rather than behind
// a swipe-to-edit panel like the main list gets.
// One member of a superset pair — gets the same swipe-to-edit/delete
// treatment and collapsed-settings-behind-Edit pattern as a standalone
// ExerciseCard, so the gesture is consistent everywhere in a workout
// rather than supersets being the one place with permanent inline
// toggles and tap-target icon buttons instead.
function SupersetMember({ exercise, style, bodyweight, loggedSets, last, lastFor, onLogSet, onDeleteSet, onOpenSwap, onRemove, onSplit, onUndo, nextSetNumber }) {
  const { armed, press } = useArmed();
  const [showSettings, setShowSettings] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const guide = guideFor(exercise.name);
  const variation = variationFor(exercise.name);
  const lastRaw = [...loggedSets].reverse().find((x) => x.distance)?.distance || null;
  const lastLabel = splitDist(lastRaw).variant;
  // Show the grip/bar on each logged set only when the sets differ (or it changes every set); the chip above already says it.
  const mixedVariants = Boolean(variation?.perSet) || new Set(loggedSets.map((x) => x.distance).filter(Boolean)).size > 1;
  const [variant, setVariant] = useState(() => (variation && !variation.perSet && variation.options.includes(lastLabel) ? lastLabel : variation && !variation.perSet && variation.label !== 'Grip' && variation.options.includes(readSetup(exercise.name).variant) ? readSetup(exercise.name).variant : null));
  const [eachSide, setEachSide] = useState(() => (lastRaw ? splitDist(lastRaw).each : loadEach(exercise.name)));
  const sideOk = isSideEligible(exercise, variant);
  const deficitOk = isDeficitEligible(exercise);
  const [deficit, setDeficit] = useState(() => splitDist(lastRaw).deficit);
  const plateOk = isPlateOptionEligible(exercise);
  const [plate, setPlate] = useState(() => (lastRaw ? splitDist(lastRaw).plate : Boolean(readSetup(exercise.name).plate)));
  useEffect(() => { writeSetup(exercise.name, { variant: variation && !variation.perSet && variation.label !== 'Grip' ? variant : null, plate: plateOk ? plate : false }); }, [variant, plate]); // eslint-disable-line react-hooks/exhaustive-deps
  const logWithVariant = (p) => { onLogSet('distance' in p ? p : { ...p, distance: joinDist(variant, sideOk && eachSide, deficitOk && deficit, plateOk && plate) }); if (variation?.perSet) setVariant(null); };
  const lastV = (variant || (plateOk && plate)) && lastFor ? lastFor(variant, plateOk && plate) : null;
  const lastShown = lastV && lastV.matchedVariant ? lastV : last;
  const [useBodyweight, setUseBodyweight] = useState(isBodyweightEligible(exercise?.name) && bodyweight != null);
  const [byTime, setByTime] = useState(isHoldExercise(exercise));

  return (
    <SwipeActions title={exercise.name} menuSide="left" onSwap={onOpenSwap} onSuperset={onSplit} supersetLabel="Split Superset" onUndo={onUndo} onEdit={() => setShowSettings((v) => !v)} onRemove={onRemove} onHistory={() => setStatsOpen(true)}>
      <div>
        <div style={{ color: PAPER }} className="text-base font-bold text-center mb-1 px-8">
          {exercise.name}
          {guide && <button onClick={() => setGuideOpen(true)} style={{ color: SKY }} className="inline-flex align-middle p-1.5 -my-1" aria-label={`How to: ${exercise.name}`}><Info size={15} /></button>}
        </div>
        {guideOpen && guide && <ExerciseGuideSheet name={exercise.name} guide={guide} accent={SKY} onClose={() => setGuideOpen(false)} />}
        {statsOpen && <ExerciseStatsSheet name={exercise.name} onClose={() => setStatsOpen(false)} />}
        {showSettings && (
          <div className="flex items-center justify-center gap-2 mb-2">
            <button
              onClick={() => setByTime((v) => !v)}
              style={{ background: INK_3, color: PAPER }}
              className="text-sm rounded-md px-3 py-1.5"
            >
              {byTime ? 'Log by reps' : 'Log by seconds'}
            </button>
            <button
              onClick={() => setUseBodyweight((v) => !v)}
              style={{ background: INK_3, color: PAPER }}
              className="text-sm rounded-md px-3 py-1.5 flex items-center gap-1"
            >
              <Check size={12} style={{ opacity: useBodyweight ? 1 : 0.25 }} /> Use bodyweight{bodyweight != null ? ` (${bodyweight})` : ''}
            </button>
          </div>
        )}
        {loggedSets.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1.5 mb-2">
            {loggedSets.map((s) => (
              <button
                key={s.id}
                onClick={() => press(s.id, () => onDeleteSet(s.id))}
                style={{ background: armed === s.id ? BRICK : INK_3, color: armed === s.id ? PAPER : PAPER_DIM, fontFamily: 'Outfit, sans-serif' }}
                data-armed={armed === s.id}
                className="rounded-full px-2.5 py-1 text-sm tabular-nums flex items-center gap-1"
              >
                {s.distance && mixedVariants ? <span style={{ color: TEXT_SOFT }} className="text-[13px] mr-1">{s.distance}</span> : null}{s.isWarmup ? <span style={{ color: TEXT_SOFT }} className="text-[13px] mr-1">W</span> : null}{s.isBodyweight ? bwLabel(s.weight, bodyweight) : s.weight ?? '—'}×{s.durationSeconds ? `${s.durationSeconds}s` : (s.reps ?? '—')}
              <span style={{ borderLeft: `1px solid ${TEXT_SOFT}`, opacity: 0.9 }} className="pl-1.5 ml-0.5 flex items-center"><X size={12} strokeWidth={3} /></span>
              </button>
            ))}
          </div>
        )}
        {useBodyweight && <BodyweightNudge bodyweight={bodyweight} />}
        <SetupRow
          variation={variation} variant={variant} onVariant={setVariant}
          plateOk={plateOk} plate={plate} onPlate={setPlate}
          sideOk={sideOk} eachSide={eachSide} onEach={(v) => { setEachSide(v); saveEach(exercise.name, v); }}
          deficitOk={deficitOk} deficit={deficit} onDeficit={setDeficit}
        />
        <WeightRepsInput
          key={plateOk && plate ? 'plate' : 'std'} plateTag={Boolean(plateOk && plate)}
          exercise={exercise}
          style={style}
          bodyweight={bodyweight}
          last={lastShown}
          variantKey={variant}
          variantHasHistory={Boolean(lastV && lastV.matchedVariant)}
          onLog={logWithVariant}
          nextSetNumber={nextSetNumber}
          byTime={byTime}
          useBodyweight={useBodyweight}
          loggedSets={loggedSets}
        />
      </div>
    </SwipeActions>
  );
}

// A cardio partner inside a superset (jump rope between squats, say): minutes + effort, logged as aerobic.
function SupersetCardio({ exercise, loggedSets, onLogSet, onDeleteSet, onOpenSwap, onRemove, onSplit, onUndo }) {
  const { armed, press } = useArmed();
  const lastMin = loggedSets.length ? Math.round((loggedSets[loggedSets.length - 1].durationSeconds || 120) / 60) : 2;
  const [minutes, setMinutes] = useState(lastMin);
  const [intensity, setIntensity] = useState('Moderate');
  function log() {
    const m = Number(minutes) || 0;
    if (m <= 0) return;
    onLogSet({
      setNumber: loggedSets.length + 1, movementType: 'aerobic', weight: null, reps: null, durationSeconds: m * 60,
      lightMinutes: intensity === 'Light' ? m : null, moderateMinutes: intensity === 'Moderate' ? m : null, vigorousMinutes: intensity === 'Vigorous' ? m : null,
    });
  }
  return (
    <SwipeActions title={exercise.name} menuSide="left" onSwap={onOpenSwap} onSuperset={onSplit} supersetLabel="Split Superset" onUndo={onUndo} onRemove={onRemove}>
      <div>
        <div style={{ color: PAPER }} className="text-base font-bold text-center mb-1 px-8">{exercise.name} <span style={{ color: AMBER }} className="text-sm font-medium">cardio</span></div>
        {loggedSets.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1.5 mb-2">
            {loggedSets.map((x) => (
              <button
                key={x.id}
                onClick={() => press(x.id, () => onDeleteSet(x.id))}
                data-armed={armed === x.id}
                style={{ background: armed === x.id ? BRICK : INK_3, color: armed === x.id ? PAPER : PAPER_DIM, fontFamily: 'Outfit, sans-serif' }}
                className="rounded-full px-2.5 py-1 text-sm tabular-nums flex items-center gap-1"
              >
                {Math.round((x.durationSeconds || 0) / 60)} min
                <span style={{ borderLeft: `1px solid ${TEXT_SOFT}`, opacity: 0.9 }} className="pl-1.5 ml-0.5 flex items-center"><X size={12} strokeWidth={3} /></span>
              </button>
            ))}
          </div>
        )}
        <div className="flex gap-1.5 mb-2">
          {['Light', 'Moderate', 'Vigorous'].map((lvl) => (
            <button key={lvl} onClick={() => setIntensity(lvl)} style={{ background: intensity === lvl ? AMBER : INK_3, color: intensity === lvl ? ON_AMBER : PAPER_DIM }} className="flex-1 py-1.5 rounded-md text-sm">{lvl}</button>
          ))}
        </div>
        <div className="flex items-center justify-center gap-2">
          <label className="relative w-[4.3rem] shrink-0">
            <input type="number" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value === '' ? '' : Number(e.target.value))} onFocus={(e) => e.target.select()} aria-label="Minutes" style={{ background: INK_3, color: PAPER, fontFamily: 'Outfit, sans-serif' }} className="w-full rounded-md pl-1.5 pr-7 py-2.5 text-base outline-none text-center" />
            <span style={{ color: TEXT_SOFT }} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs pointer-events-none">min</span>
          </label>
          <button onMouseDown={(e) => e.preventDefault()} onClick={log} style={{ background: AMBER, color: ON_AMBER }} className="flex-1 rounded-md py-2.5 text-base font-medium flex items-center justify-center gap-1"><Plus size={16} /> Log</button>
        </div>
      </div>
    </SwipeActions>
  );
}

function SupersetCard({ index, members, style, bodyweight, sets, lastPerformance, onLogSet, onDeleteSet, onOpenSwap, onRemove, onSplit, isDone, onDone, onUndo, isActive, onActivate, onCollapse }) {
  if (isActive === false) {
    const logged = members.reduce((n, ex) => n + sets.filter((s) => s.exerciseName === ex.name).length, 0);
    return (
      <button
        onClick={onActivate}
        style={{ background: isDone ? DONE_BG : INK_2, borderLeft: `3px solid ${LIME}` }}
        className="w-full rounded-md px-4 py-3 flex items-center justify-between text-left"
      >
        <span style={{ color: PAPER }} className="text-base font-bold flex items-center gap-2 min-w-0">
          <span style={{ color: TEXT_SOFT }} className="font-medium">{index}.</span>
          <Link2 size={12} color={LIME} className="shrink-0" />
          <span className="line-clamp-2 leading-tight">{members.map((m) => m.name).join(" + ")}{isDone && ' ✅'}</span>
        </span>
        <span style={{ color: TEXT_SOFT }} className="text-sm shrink-0 ml-2">{logged > 0 ? `${logged} logged` : 'superset'}</span>
      </button>
    );
  }
  return (
    <div style={{ background: isDone ? DONE_BG : INK_2, borderLeft: `3px solid ${LIME}` }} className="rounded-md px-4 py-3">
      <div onClick={onCollapse} className={`flex items-center justify-center gap-1.5 mb-3 ${onCollapse ? 'cursor-pointer' : ''}`}>
        {index != null && <span style={{ color: TEXT_SOFT }} className="text-sm font-medium">{index}.</span>}
        <Link2 size={12} color={LIME} />
        <span style={{ color: LIME }} className="text-sm uppercase tracking-wide">Superset</span>
        {onCollapse && (
          <button onClick={onCollapse} style={{ color: TEXT_SOFT }} className="p-1 ml-1" title="Collapse">
            <ChevronUp size={14} />
          </button>
        )}
      </div>
      <div className="space-y-3">
        {members.map((ex) => {
          const loggedSets = sets.filter((s) => s.exerciseName === ex.name);
          if (ex.type === 'aerobic') {
            return (
              <SupersetCardio
                key={ex.index}
                exercise={ex}
                loggedSets={loggedSets}
                onLogSet={(payload) => onLogSet({ ...payload, exerciseName: ex.name, muscleGroup: 'Cardio' })}
                onDeleteSet={onDeleteSet}
                onOpenSwap={() => onOpenSwap(ex.index)}
                onRemove={() => onRemove(ex.index, loggedSets.length > 0)}
                onSplit={onSplit}
                onUndo={onUndo}
              />
            );
          }
          return (
            <SupersetMember
              key={ex.index}
              exercise={ex}
              style={style}
              bodyweight={bodyweight}
              loggedSets={loggedSets}
              last={lastPerformance(ex.name)}
              lastFor={(v, p) => lastPerformance(ex.name, v, p)}
              onLogSet={(payload) => onLogSet({ ...payload, exerciseName: ex.name, muscleGroup: ex.muscleGroup })}
              onDeleteSet={onDeleteSet}
              onOpenSwap={() => onOpenSwap(ex.index)}
              onRemove={() => onRemove(ex.index, loggedSets.length > 0)}
              onSplit={onSplit}
              onUndo={onUndo}
              nextSetNumber={loggedSets.filter((s) => !s.isWarmup).length + 1}
            />
          );
        })}
      </div>
      {onDone && (
        <button
          onClick={() => { onDone(); onCollapse && onCollapse(); }}
          style={{ background: INK_3, color: PAPER }}
          className="w-full mt-3 rounded-md py-2.5 text-sm font-medium flex items-center justify-center gap-1.5"
        >
          <Check size={14} /> {isDone ? 'Done' : 'Finish superset'}
        </button>
      )}
    </div>
  );
}

// Purely informational — a few drills to run through before the first
// working set, no sets/reps/logging. Just a checklist and a way to
// dismiss it once it's done (or if it's not wanted).
function WarmupInfoModal({ onClose }) {
  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
        <div style={{ background: 'rgba(0,0,0,0.5)' }} className="absolute inset-0" />
        <div style={{ background: INK_2 }} className="relative w-full max-w-sm rounded-xl p-5" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between mb-3">
            <div style={{ color: VIOLET }} className="text-sm font-medium uppercase tracking-wide">Why warm up?</div>
            <button onClick={onClose} style={{ color: TEXT_SOFT }} className="p-1 -m-1">
              <X size={18} />
            </button>
          </div>
          <div style={{ color: PAPER }} className="text-sm leading-relaxed">
            Easy moves that prep the muscles you're about to train.
          </div>
        </div>
      </div>
    </Portal>
  );
}

// Each drill gets the same swipe-to-edit/delete pattern as a regular
// exercise (edit here just means retyping the name) plus the same
// touch-drag reordering as the main exercise list — its own small-scale
// copy of that gesture, scoped to this card's drill rows.
function WarmupCard({ index, exercise, loggedSets = [], onLogSet, onDeleteSet, onRemove, onAddDrill, onRenameDrill, onRemoveDrill, onReorderDrill, isActive, onActivate, onCollapse, onDone, onMoveUp, onMoveDown }) {
  const isDone = loggedSets.length > 0; // the set is logged only once every drill is checked
  // Finishing every drill logs the warm-up as a flexibility set, so it
  // counts toward the weekly flexibility goal; unchecking one takes it back.
  const completedSet = loggedSets.find((s) => s.movementType === 'flexibility');
  const [checked, setChecked] = useState(() => new Set(completedSet ? exercise.drills : []));
  const [showInfo, setShowInfo] = useState(false);
  const [editingIndex, setEditingIndex] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [addingOther, setAddingOther] = useState(false);
  const [otherValue, setOtherValue] = useState('');
  const [swapDrill, setSwapDrill] = useState(null);
  const [infoDrill, setInfoDrill] = useState(null);

  const rowRefs = useRef([]);
  const dragStateRef = useRef(null);
  const [draggingIndex, setDraggingIndex] = useState(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  // Every hook above must run on every render regardless of isActive —
  // this early return has to come after all of them (React error #300:
  // conditionally skipping hook declarations desyncs hook count between
  // renders and crashes the whole page, not just this card).
  if (isActive === false) {
    const doneCount = exercise.drills.filter((d) => checked.has(d)).length;
    return (
      <SwipeActions title={exercise.name} onRemove={onRemove} onMoveUp={onMoveUp} onMoveDown={onMoveDown}>
        <button
          onClick={onActivate}
          style={{ background: isDone ? DONE_BG : INK_2, borderLeft: `3px solid ${isDone ? LIME : VIOLET}` }}
          className="w-full rounded-md pl-4 pr-11 py-3 flex items-center justify-between text-left"
        >
          <span style={{ color: PAPER }} className="text-base font-bold flex items-center gap-2">
            <span style={{ color: TEXT_SOFT }} className="font-medium">{index}.</span> {exercise.name}{isDone && ' ✅'}
          </span>
          <span style={{ color: TEXT_SOFT }} className="text-sm shrink-0 ml-2">
            {doneCount > 0 ? `${doneCount}/${exercise.drills.length} done` : `${exercise.drills.length} drills`}
          </span>
        </button>
      </SwipeActions>
    );
  }

  function toggle(name) {
    const next = new Set(checked);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setChecked(next);
    const allDone = exercise.drills.length > 0 && exercise.drills.every((d) => next.has(d));
    if (allDone && !completedSet && onLogSet) {
      onLogSet({
        exerciseName: exercise.name,
        muscleGroup: 'Warm-up',
        setNumber: 1,
        movementType: 'flexibility',
        weight: null,
        reps: exercise.drills.length,
        durationSeconds: null,
      });
    } else if (!allDone && completedSet && onDeleteSet) {
      onDeleteSet(completedSet.id);
    }
  }

  // "Finish Warm-up": ticks any drills left (so it counts toward flexibility like a full warm-up), closes the card and
  // opens the first exercise.
  function finishWarmup() {
    if (exercise.drills.length > 0 && !completedSet && onLogSet) {
      setChecked(new Set(exercise.drills));
      onLogSet({
        exerciseName: exercise.name,
        muscleGroup: 'Warm-up',
        setNumber: 1,
        movementType: 'flexibility',
        weight: null,
        reps: exercise.drills.length,
        durationSeconds: null,
      });
    }
    onDone && onDone();
    onCollapse && onCollapse();
  }

  function startEdit(i) {
    setEditingIndex(i);
    setEditValue(exercise.drills[i]);
  }
  function saveEdit() {
    if (editingIndex == null) return;
    onRenameDrill(editingIndex, editValue);
    setEditingIndex(null);
  }

  function handleDragStart(e, i) {
    const t = e.touches[0];
    const state = { fromIndex: i, startY: t.clientY, touchId: t.identifier };
    dragStateRef.current = state;
    setDraggingIndex(i);
    setDragOffsetY(0);

    function findTouch(list) {
      return [...list].find((x) => x.identifier === state.touchId) || list[0];
    }
    function onMove(ev) {
      if (dragStateRef.current !== state) return;
      if (ev.touches.length === 0) return;
      ev.preventDefault();
      const touch = findTouch(ev.touches);
      setDragOffsetY(touch.clientY - state.startY);
    }
    function onEnd(ev) {
      if (dragStateRef.current === state) {
        const touch = ev.changedTouches.length ? findTouch(ev.changedTouches) : null;
        if (touch) {
          const y = touch.clientY;
          let closestIndex = state.fromIndex;
          let closestDist = Infinity;
          rowRefs.current.forEach((el, idx) => {
            if (!el || idx === state.fromIndex) return;
            const rect = el.getBoundingClientRect();
            const mid = rect.top + rect.height / 2;
            const dist = Math.abs(y - mid);
            if (dist < closestDist) { closestDist = dist; closestIndex = idx; }
          });
          if (closestIndex !== state.fromIndex) onReorderDrill(state.fromIndex, closestIndex);
        }
        dragStateRef.current = null;
        setDraggingIndex(null);
        setDragOffsetY(0);
      }
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    }
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd, { passive: false });
    window.addEventListener('touchcancel', onEnd, { passive: false });
  }

  return (
    <div style={{ background: isDone ? DONE_BG : INK_2, borderLeft: `3px solid ${isDone ? LIME : VIOLET}` }} className="rounded-md px-4 py-3">
      <div className="flex items-center justify-between mb-2">
        <div onClick={onCollapse} style={{ color: PAPER }} className="flex-1 min-w-0 cursor-pointer text-base font-bold flex items-center gap-1.5">
          <span style={{ color: TEXT_SOFT }} className="font-medium">{index}.</span> {exercise.name}
          <button onClick={(e) => { e.stopPropagation(); setShowInfo(true); }} style={{ color: VIOLET }} className="p-1 -m-1" title="Why warm up?">
            <Info size={14} />
          </button>
        </div>
        <div className="flex items-center gap-0.5">
          {/* The same check as an aerobic card's: marks the whole warm-up done and opens the next exercise. */}
          <button onClick={finishWarmup} style={{ color: isDone ? LIME : TEXT_SOFT }} className="p-2 -m-1" title="Finish the warm-up">
            <Check size={14} />
          </button>
          {onCollapse && (
            <button onClick={onCollapse} style={{ color: TEXT_SOFT }} className="p-2 -m-1" title="Collapse">
              <ChevronUp size={14} />
            </button>
          )}
          <button onClick={onRemove} style={{ color: TEXT_SOFT }} className="p-2 -m-1">
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <div className="space-y-1.5">
        {exercise.drills.map((name, i) => {
          const done = checked.has(name);
          const isDragging = draggingIndex === i;
          if (editingIndex === i) {
            return (
              <div key={i} className="flex items-stretch gap-1">
                {/* Matches the drag-handle column every other row has
                    (now on the left), so the card's overall width/
                    alignment doesn't visibly shift while renaming. */}
                <div className="shrink-0 w-5" />
                <div className="flex-1 min-w-0 flex items-center gap-1.5">
                  <input
                    autoFocus
                    value={editValue}
                    onChange={(e) => setEditValue(titleCaseLive(e.target.value))}
                    onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditingIndex(null); }}
                    style={{ background: INK_3, color: PAPER }}
                    className="flex-1 min-w-0 rounded-md px-3 py-2 text-sm outline-none"
                  />
                  <button onClick={saveEdit} style={{ background: VIOLET, color: INK }} className="shrink-0 rounded-md p-2" title="Save">
                    <Check size={16} />
                  </button>
                  <button onClick={() => setEditingIndex(null)} style={{ color: TEXT_SOFT }} className="shrink-0 rounded-md p-2" title="Cancel">
                    <X size={16} />
                  </button>
                </div>
              </div>
            );
          }
          return (
            <div
              key={i}
              ref={(el) => (rowRefs.current[i] = el)}
              style={{
                opacity: isDragging ? 0.9 : 1,
                transform: isDragging ? `translateY(${dragOffsetY}px)` : 'none',
                position: isDragging ? 'relative' : 'static',
                zIndex: isDragging ? 20 : 'auto',
                transition: isDragging ? 'none' : 'transform 0.15s ease',
              }}
              className="flex items-stretch gap-1"
            >
              <button
                data-no-swipe
                onTouchStart={(e) => handleDragStart(e, i)}
                style={{
                  color: TEXT_SOFT,
                  touchAction: 'none',
                  WebkitTouchCallout: 'none',
                  WebkitUserSelect: 'none',
                  userSelect: 'none',
                  WebkitTapHighlightColor: 'transparent',
                }}
                className="shrink-0 w-5 flex items-center justify-center cursor-grab active:cursor-grabbing"
                title="Drag to reorder"
              >
                <GripVertical size={12} />
              </button>
              <div className="flex-1 min-w-0">
                <SwipeActions title={name} onSwap={() => setSwapDrill(i)} editLabel="Rename" onEdit={() => startEdit(i)} onRemove={() => onRemoveDrill(i)}>
                  <button
                    onClick={() => toggle(name)}
                    style={{ background: INK_3, color: done ? TEXT_SOFT : PAPER }}
                    className="w-full rounded-md pl-3 pr-10 py-2 text-sm flex items-center gap-2 text-left"
                  >
                    <span
                      style={{ borderColor: done ? VIOLET : TEXT_SOFT, background: done ? VIOLET : 'transparent' }}
                      className="shrink-0 w-4 h-4 rounded-full border-2 flex items-center justify-center"
                    >
                      {done && <Check size={10} color={INK} />}
                    </span>
                    <span style={{ textDecoration: done ? 'line-through' : 'none' }}>{name}</span>
                    {DRILL_INFO[name] && (
                      <span
                        role="button"
                        aria-label={`How to do ${name}`}
                        onClick={(e) => { e.stopPropagation(); setInfoDrill(infoDrill === name ? null : name); }}
                        style={{ color: infoDrill === name ? VIOLET : TEXT_SOFT }}
                        className="shrink-0 p-1 -m-1"
                      >
                        <Info size={14} />
                      </span>
                    )}
                  </button>

                </SwipeActions>
                  {infoDrill === name && DRILL_INFO[name] && (
                    <div style={{ background: INK_3, color: PAPER_DIM }} className="rounded-md px-3 py-2 mt-1 text-[13px] leading-snug">{DRILL_INFO[name]}</div>
                  )}
              </div>
            </div>
          );
        })}
      </div>
      {swapDrill !== null && exercise.drills[swapDrill] && (
        <DrillSwapSheet
          name={exercise.drills[swapDrill]}
          current={exercise.drills}
          onPick={(next) => { onRenameDrill(swapDrill, next); setSwapDrill(null); }}
          onClose={() => setSwapDrill(null)}
        />
      )}
      {addingOther ? (
        <div className="flex items-center gap-1.5 mt-1.5">
          <input
            autoFocus
            value={otherValue}
            onChange={(e) => setOtherValue(titleCaseLive(e.target.value))}
            onKeyDown={(e) => { if (e.key === 'Enter') { onAddDrill(otherValue); setOtherValue(''); setAddingOther(false); } }}
            placeholder="Movement name"
            style={{ background: INK_3, color: PAPER }}
            className="flex-1 rounded-md px-3 py-2 text-sm outline-none"
          />
          <button
            onClick={() => { onAddDrill(otherValue); setOtherValue(''); setAddingOther(false); }}
            style={{ background: VIOLET, color: INK }}
            className="rounded-md px-3 py-2 text-sm font-medium"
          >
            Add
          </button>
          <button onClick={() => { setAddingOther(false); setOtherValue(''); }} style={{ color: TEXT_SOFT }} className="text-sm px-2">
            Cancel
          </button>
        </div>
      ) : (
        <button
          onClick={() => setAddingOther(true)}
          style={{ color: VIOLET }}
          className="w-full text-sm py-2 mt-1 flex items-center justify-center gap-1"
        >
          <Plus size={12} /> Add Your Own
        </button>
      )}
      <button
        onClick={finishWarmup}
        style={{ background: INK_3, color: PAPER }}
        className="w-full mt-1.5 rounded-md py-2.5 text-sm font-medium flex items-center justify-center gap-1.5"
      >
        <Check size={14} /> {isDone ? 'Done' : 'Finish Warm-up'}
      </button>
      {showInfo && <WarmupInfoModal onClose={() => setShowInfo(false)} />}
    </div>
  );
}

function AerobicCard({ index, exercise, movementType = 'aerobic', loggedSets, onLogSet, onDeleteSet, onOpenSwap, onRemove, onChooseActivity, hrZones, isActive, onActivate, onCollapse, onQuickAdd, isDone, onDone, onUndo, onMoveUp, onMoveDown, onFinishSoon }) {
  const [light, setLight] = useState('');
  const [moderate, setModerate] = useState('');
  const [vigorous, setVigorous] = useState('');
  const [distance, setDistance] = useState('');
  // Treadmills, runs, walks, bikes and the like also take a speed, and a treadmill an incline (kept in the set's distance text).
  const [speed, setSpeed] = useState('');
  const [incline, setIncline] = useState('');
  const showSpeed = movementType !== 'flexibility' && /treadmill|run|jog|walk|hik|cycl|bik|elliptical|stair|row|ski|swim/i.test(exercise.name);
  const showIncline = movementType !== 'flexibility' && /treadmill|walk|run|jog|hik/i.test(exercise.name);
  const isJump = movementType !== 'flexibility' && /jump rope/i.test(exercise.name);
  const [jumps, setJumps] = useState('');
  const detailText = () => [isJump && jumps.trim() ? `${jumps.trim()} jumps` : distance.trim(), showSpeed && speed.trim() ? `${speed.trim()} mph` : '', showIncline && incline.trim() ? `${incline.trim()}% incline` : ''].filter(Boolean).join(' · ');
  // Stretching and the like is just "how long": no intensity split. (Yoga keeps it, since yoga also counts toward aerobic.)
  const simpleFlex = movementType === 'flexibility' && !/yoga/i.test(exercise.name);
  const [flexMinutes, setFlexMinutes] = useState('');
  // A standalone "+ Add Aerobic Activity" row right next to an aerobic
  // card is redundant real estate — this card can just offer its own
  // compact "+" to log another cardio burst right after it.
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const { armed, press } = useArmed();

  if (isActive === false) {
    return (
      <>
        <SwipeActions title={exercise.name} menuClass={onQuickAdd ? 'right-12' : 'right-1'} onSwap={onOpenSwap} onRemove={onRemove} onUndo={onUndo} onMoveUp={onMoveUp} onMoveDown={onMoveDown}>
        <div style={{ background: isDone ? DONE_BG : INK_2, borderLeft: `3px solid ${isDone ? LIME : movementType === 'flexibility' ? BRICK : AMBER}` }} className="rounded-md flex items-stretch overflow-hidden">
          <button
            onClick={onActivate}
            className={`flex-1 min-w-0 pl-4 ${onQuickAdd ? 'pr-11' : 'pr-11'} py-3 flex items-center justify-between text-left`}
          >
            <span style={{ color: PAPER }} className="text-base font-bold flex items-center gap-2">
              <span style={{ color: TEXT_SOFT }} className="font-medium">{index}.</span> {exercise.name}{isDone && ' ✅'}
            </span>
            <span style={{ color: TEXT_SOFT }} className="text-sm shrink-0 ml-2">
              {loggedSets.length > 0 ? `${loggedSets.length} logged` : ''}
            </span>
          </button>
          {onQuickAdd && (
            <button
              onClick={() => setShowQuickAdd((v) => !v)}
              style={{ color: AMBER, borderLeft: `1px dashed ${INK_3}` }}
              className="shrink-0 w-11 flex items-center justify-center"
              title="Add another aerobic activity"
            >
              <Plus size={16} />
            </button>
          )}
        </div>
        </SwipeActions>
        {showQuickAdd && (
          <div className="mt-3">
            <QuickAerobicForm
              onCancel={() => setShowQuickAdd(false)}
              onSubmit={(name, intensity, minutes) => { onQuickAdd(name, intensity, minutes); setShowQuickAdd(false); }}
            />
          </div>
        )}
      </>
    );
  }

  const canLog = simpleFlex ? (parseInt(flexMinutes, 10) || 0) > 0 : (parseInt(light, 10) || 0) + (parseInt(moderate, 10) || 0) + (parseInt(vigorous, 10) || 0) > 0 || detailText() !== '';

  function handleLog() {
    const l = simpleFlex ? (parseInt(flexMinutes, 10) || 0) : (parseInt(light, 10) || 0);
    const m = simpleFlex ? 0 : (parseInt(moderate, 10) || 0);
    const v = simpleFlex ? 0 : (parseInt(vigorous, 10) || 0);
    const durationSeconds = (l + m + v) * 60;
    if (durationSeconds === 0 && !detailText()) return;
    onLogSet({
      exerciseName: exercise.name,
      muscleGroup: exercise.muscleGroup || 'Cardio',
      setNumber: loggedSets.length + 1,
      movementType,
      weight: null,
      reps: null,
      durationSeconds: durationSeconds || null,
      distance: detailText() || null,
      lightMinutes: l || null,
      moderateMinutes: m || null,
      vigorousMinutes: v || null,
    });
    setLight('');
    setModerate('');
    setVigorous('');
    setDistance('');
    setJumps('');
    setFlexMinutes('');
  }

  return (
    <SwipeActions title={exercise.name} menuSide="left" onSwap={onOpenSwap} onRemove={onRemove} onUndo={onUndo} onMoveUp={onMoveUp} onMoveDown={onMoveDown}>
    <div style={{ background: isDone ? DONE_BG : INK_2, borderLeft: `3px solid ${isDone ? LIME : movementType === 'flexibility' ? BRICK : AMBER}` }} className="rounded-md px-4 py-3 groove-ease-in">
      <div className="flex items-center justify-between mb-1">
        <span className="w-6 shrink-0" aria-hidden="true" />
        <span onClick={onCollapse} style={{ color: PAPER }} className="flex-1 min-w-0 cursor-pointer text-base font-bold flex items-center justify-center gap-2 text-center">
          {index != null && <span style={{ color: TEXT_SOFT }} className="font-medium">{index}.</span>} {exercise.name}{isDone && ' ✅'}
        </span>
        <button onClick={onCollapse} style={{ color: TEXT_SOFT }} className="p-2 -m-1 shrink-0" title="Collapse">
          <ChevronUp size={16} />
        </button>
      </div>
      {exercise.targetNote && (
        <div style={{ color: TEXT_SOFT }} className="text-sm mb-2 text-center">Target: {exercise.targetNote}</div>
      )}

      {onChooseActivity && loggedSets.length === 0 && (
        <div className="mb-3">
          <div style={{ color: TEXT_SOFT }} className="text-sm mb-1.5 text-center">What are you doing?</div>
          <div className="flex flex-wrap justify-center gap-1.5">
            {AEROBIC_ACTIVITIES_QUICK.slice(0, 10).map((a) => (
              <button
                key={a}
                onClick={() => onChooseActivity(a)}
                style={{ background: INK_3, color: PAPER }}
                className="px-3 py-1.5 rounded-full text-sm"
              >
                {a}
              </button>
            ))}
            {onOpenSwap && (
              <button onClick={onOpenSwap} style={{ background: INK_3, color: AMBER }} className="px-3 py-1.5 rounded-full text-sm">
                More…
              </button>
            )}
          </div>
        </div>
      )}

      {loggedSets.length > 0 && (
        <div className="flex flex-wrap justify-center gap-1.5 mb-2">
          {loggedSets.map((s) => (
            <button
              key={s.id}
              onClick={() => press(s.id, () => onDeleteSet(s.id))}
              style={{ background: armed === s.id ? BRICK : INK_3, color: armed === s.id ? PAPER : PAPER_DIM, fontFamily: 'Outfit, sans-serif' }}
                data-armed={armed === s.id}
              className="rounded-full px-2.5 py-1 text-sm tabular-nums flex items-center gap-1"
            >
              {formatIntensityMinutes(s)}{s.distance ? ` · ${s.distance}` : ''}
            <span style={{ borderLeft: `1px solid ${TEXT_SOFT}`, opacity: 0.9 }} className="pl-1.5 ml-0.5 flex items-center"><X size={12} strokeWidth={3} /></span>
              </button>
          ))}
        </div>
      )}

      {simpleFlex ? (
        <div className="flex justify-center mb-2">
          <input
            type="number"
            inputMode="numeric"
            value={flexMinutes}
            onChange={(e) => setFlexMinutes(e.target.value)}
            placeholder="min"
            aria-label="Minutes"
            style={{ background: INK_3, color: PAPER, fontFamily: 'Outfit, sans-serif' }}
            className="w-20 rounded-md px-2 py-2 text-sm outline-none text-center"
          />
        </div>
      ) : (
        <IntensityMinutesGroup light={light} setLight={setLight} moderate={moderate} setModerate={setModerate} vigorous={vigorous} setVigorous={setVigorous} hrZones={hrZones} />
      )}
      {(showSpeed || showIncline) && (
        <div className="flex gap-2 mb-2">
          <input
            type="text"
            value={distance}
            onChange={(e) => setDistance(e.target.value)}
            placeholder="Distance"
            style={{ background: INK_3, color: PAPER }}
            className="flex-[1.4] min-w-0 rounded-md px-2 py-2 text-sm outline-none text-center"
          />
          {showSpeed && (
            <input type="text" inputMode="decimal" value={speed} onChange={(e) => setSpeed(e.target.value)} placeholder="mph" aria-label="Speed in miles per hour" style={{ background: INK_3, color: PAPER }} className="flex-1 min-w-0 rounded-md px-2 py-2 text-sm outline-none text-center" />
          )}
          {showIncline && (
            <input type="text" inputMode="decimal" value={incline} onChange={(e) => setIncline(e.target.value)} placeholder="Incline %" aria-label="Incline percent" style={{ background: INK_3, color: PAPER }} className="flex-1 min-w-0 rounded-md px-2 py-2 text-sm outline-none text-center" />
          )}
        </div>
      )}
      <div className="flex gap-2">
        {isJump && (
          <input
            type="text"
            inputMode="numeric"
            value={jumps}
            onChange={(e) => setJumps(e.target.value.replace(/[^\d]/g, ''))}
            placeholder="Jumps"
            aria-label="Number of jumps"
            style={{ background: INK_3, color: PAPER }}
            className="flex-1 min-w-0 rounded-md px-2 py-2 text-sm outline-none text-center"
          />
        )}
        {movementType !== 'flexibility' && !isJump && !(showSpeed || showIncline) && (
          <input
            type="text"
            value={distance}
            onChange={(e) => setDistance(e.target.value)}
            placeholder="Distance"
            style={{ background: INK_3, color: PAPER }}
            className="flex-1 min-w-0 rounded-md px-2 py-2 text-sm outline-none text-center"
          />
        )}
        {onFinishSoon && (
          <button
            onClick={() => { handleLog(); onFinishSoon(); }}
            disabled={!canLog}
            style={{ background: canLog ? SKY : INK_3, color: canLog ? INK : TEXT_SOFT }}
            className={`${showSpeed || showIncline ? 'flex-1' : 'shrink-0'} rounded-md py-2 px-3 text-sm font-medium flex items-center justify-center gap-1`}
          >
            <Check size={14} /> Log &amp; Finish
          </button>
        )}
        <button
          onClick={handleLog}
          disabled={!canLog}
          style={onFinishSoon ? { background: INK_3, color: canLog ? PAPER : TEXT_SOFT } : { background: canLog ? SKY : INK_3, color: canLog ? INK : TEXT_SOFT }}
          className={`${movementType === 'flexibility' || (showSpeed || showIncline) && !onFinishSoon ? 'flex-1' : onFinishSoon ? 'shrink-0 px-3' : 'w-24 shrink-0'} rounded-md py-2 text-sm font-medium flex items-center justify-center gap-1`}
        >
          <Plus size={14} /> Log
        </button>
        {loggedSets.length > 0 && onDone && (
          <button
            onClick={() => { onDone(); onCollapse && onCollapse(); }}
            style={{ background: INK_3, color: PAPER }}
            className="shrink-0 rounded-md py-2 px-2.5"
            title="Finish this activity"
          >
            <Check size={14} />
          </button>
        )}
      </div>
    </div>
    </SwipeActions>
  );
}

// How to do an exercise: set up, move, what to watch, plus a few basics for its kind (lift, stretch or roll).
// A lift's own history without leaving the workout: the same chart as Birdseye's Trends, locked to this exercise.
function ExerciseStatsSheet({ name, onClose }) {
  const { user, profile } = useAuth();
  const sheet = useSwipeDown(onClose);
  return (
    <Portal>
      <div style={{ background: 'rgba(0,0,0,0.6)' }} className="fixed inset-0 flex items-end md:items-center justify-center z-50" onClick={onClose}>
        <div ref={sheet.ref} {...sheet.handlers} style={{ background: INK_2, ...sheet.style }} className="w-full max-w-sm rounded-t-2xl md:rounded-2xl px-5 py-5 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
          <div style={{ background: TEXT_SOFT, opacity: 0.45 }} className={GRAB_BAR_CLASS} />
          <div style={{ color: PAPER }} className="text-base font-bold text-center mb-2">{name}</div>
          <Trends embedded active userId={user?.id} profile={profile} weekStartDay={profile?.week_start_day || 'sunday'} focusExercise={name} />
        </div>
      </div>
    </Portal>
  );
}

function ExerciseGuideSheet({ name, guide, accent, onClose }) {
  const sheet = useSwipeDown(onClose);
  const row = (label, text) => (
    <div className="mb-3 text-left">
      <div style={{ color: accent }} className="text-[13px] uppercase tracking-wide font-bold mb-0.5">{label}</div>
      <div style={{ color: PAPER }} className="text-sm leading-snug">{text}</div>
    </div>
  );
  return (
    <Portal>
      <div style={{ background: 'rgba(0,0,0,0.6)' }} className="fixed inset-0 flex items-end md:items-center justify-center z-50" onClick={onClose}>
        <div ref={sheet.ref} {...sheet.handlers} style={{ background: INK_2, ...sheet.style }} className="w-full max-w-sm rounded-t-2xl md:rounded-2xl px-5 py-5 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
          <div style={{ background: TEXT_SOFT, opacity: 0.45 }} className={GRAB_BAR_CLASS} />
          <div style={{ color: PAPER }} className="text-base font-bold text-center mb-3">{name.replace('Foam Roll: ', '')}</div>
          {row('Set up', guide.setup)}
          {row('Move', guide.move)}
          {row('Watch for', guide.watch)}
          <div style={{ borderTop: `1px dashed ${INK_3}` }} className="pt-3 mb-3 text-left">
            <div style={{ color: TEXT_SOFT }} className="text-[13px] uppercase tracking-wide font-bold mb-1">The Basics</div>
            {(guide.rules || []).map((t) => <div key={t} style={{ color: PAPER_DIM }} className="text-[13px] leading-snug mb-1">{t}</div>)}
          </div>
          <button onClick={onClose} style={{ background: INK_3, color: PAPER }} className="w-full rounded-md py-3 text-sm font-medium">Got It</button>
        </div>
      </div>
    </Portal>
  );
}

function FlexibilityCard({ index, exercise, loggedSets, onLogSet, onDeleteSet, onOpenSwap, onRemove, isActive = true, onActivate, onCollapse, onDone, onUndo, onMoveUp, onMoveDown }) {
  // Prefill the hold time from the target ("20-30s per side" -> 20), so one tap logs a hold.
  // Some stretches (Cat-Cow) are counted in reps, not held for seconds.
  const isReps = /rep/i.test(String(exercise.reps || ''));
  const targetSeconds = isReps || /\ds/.test(String(exercise.reps || '')) ? String(exercise.reps).match(/\d+/)?.[0] || '' : '';
  const [seconds, setSeconds] = useState(targetSeconds);
  const { armed, press } = useArmed();
  const [guideOpen, setGuideOpen] = useState(false);
  // A simple hold timer: counts down the target seconds and buzzes at zero.
  const [timeLeft, setTimeLeft] = useState(null);
  useEffect(() => {
    if (timeLeft == null) return undefined;
    if (timeLeft <= 0) { doubleBeep(); keepAwake(false); setTimeLeft(null); return undefined; }
    const t = setTimeout(() => setTimeLeft((n) => (n == null ? null : n - 1)), 1000);
    return () => clearTimeout(t);
  }, [timeLeft]);
  function flexToggle() {
    try { document.activeElement?.blur?.(); } catch { /* nothing focused */ }
    unlockAudio();
    const starting = timeLeft == null;
    setTimeLeft(starting ? Number(seconds) : null);
    keepAwake(starting);
  }
  function flexRestart() {
    try { document.activeElement?.blur?.(); } catch { /* nothing focused */ }
    unlockAudio();
    setTimeLeft(Number(seconds));
  }
  const guide = guideFor(exercise.name);
  const nextSetNumber = loggedSets.length + 1;
  const isBalance = exercise.balance || BALANCE_ACTIVITIES.includes(exercise.name);
  const accent = isBalance ? VIOLET : BRICK;
  const isDone = loggedSets.length >= (exercise.sets || 1);

  function handleLog() {
    const amount = seconds === '' ? null : parseInt(seconds, 10) || null;
    onLogSet({
      exerciseName: exercise.name,
      muscleGroup: exercise.muscleGroup,
      setNumber: nextSetNumber,
      movementType: 'flexibility',
      weight: null,
      reps: isReps ? amount : null,
      durationSeconds: isReps ? null : amount,
    });
    setSeconds(targetSeconds);
  }

  // Collapsed, like the lifts: one slim row.
  if (!isActive) {
    return (
      <SwipeActions title={exercise.name} onSwap={onOpenSwap} onRemove={onRemove} onUndo={onUndo} onMoveUp={onMoveUp} onMoveDown={onMoveDown}>
        <button
          onClick={onActivate}
          style={{ background: isDone ? DONE_BG : INK_2, borderLeft: `3px solid ${isDone ? LIME : accent}` }}
          className="w-full rounded-md pl-4 pr-11 py-3 flex items-center justify-between text-left"
        >
          <span className="min-w-0">
            <span style={{ color: PAPER }} className="text-base font-bold flex items-baseline gap-2">
              <span style={{ color: TEXT_SOFT }} className="font-medium">{index}.</span> <span>{exercise.name}{isDone && ' ✅'}</span>
            </span>
            <span style={{ color: TEXT_SOFT }} className="text-sm block pl-6">
              {loggedSets.length > 0 ? `${loggedSets.length} logged` : `${exercise.sets}×${exercise.reps}`}
            </span>
          </span>
        </button>
      </SwipeActions>
    );
  }

  return (
    <SwipeActions title={exercise.name} menuSide="left" onSwap={onOpenSwap} onRemove={onRemove} onUndo={onUndo} onMoveUp={onMoveUp} onMoveDown={onMoveDown}>
    <div style={{ background: isDone ? DONE_BG : INK_2, borderLeft: `3px solid ${isDone ? LIME : accent}` }} className="rounded-md px-4 py-2.5 groove-ease-in">
      <div className="flex items-center justify-between mb-1">
        <span className="w-6 shrink-0" aria-hidden="true" />
        <span onClick={onCollapse} style={{ color: PAPER }} className="flex-1 min-w-0 cursor-pointer text-base font-bold flex items-center justify-center gap-2 text-center">
          <span style={{ color: TEXT_SOFT }} className="font-medium">{index}.</span> {exercise.name}
        </span>
        <span className="flex items-center shrink-0">
          {guide && <button onClick={() => setGuideOpen(true)} style={{ color: accent }} className="p-2 -m-1" aria-label={`How to: ${exercise.name}`}><Info size={16} /></button>}
          <button onClick={onCollapse} style={{ color: TEXT_SOFT }} className="p-2 -m-1 ml-1" title="Collapse">
            <ChevronUp size={16} />
          </button>
        </span>
      </div>

      {/* Target and the holds already logged share one row, so logging a hold does not make the card taller. */}
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 mb-1.5">
        <span style={{ color: TEXT_SOFT }} className="text-sm">
          Target {exercise.sets}×{exercise.reps}
        </span>
        {loggedSets.map((s) => (
          <button
            key={s.id}
            onClick={() => press(s.id, () => onDeleteSet(s.id))}
            style={{ background: armed === s.id ? BRICK : INK_3, color: armed === s.id ? PAPER : PAPER_DIM, fontFamily: 'Outfit, sans-serif' }}
            data-armed={armed === s.id}
            className="rounded-full px-2 py-0.5 text-[13px] tabular-nums flex items-center gap-1"
          >
            {s.reps ? `${s.reps} reps` : s.durationSeconds ? `${s.durationSeconds}s` : '—'}
            <span style={{ borderLeft: `1px solid ${TEXT_SOFT}`, opacity: 0.9 }} className="pl-1 ml-0.5 flex items-center"><X size={11} strokeWidth={3} /></span>
          </button>
        ))}
      </div>
      <div className="flex items-center justify-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          value={seconds}
          onChange={(e) => setSeconds(e.target.value)}
          placeholder={isReps ? 'reps' : 'sec'}
          style={{ background: INK_3, color: PAPER, fontFamily: 'Outfit, sans-serif' }}
          className="w-16 rounded-md px-2 py-2 text-sm outline-none text-center"
        />
        {!isReps && Number(seconds) > 0 && timeLeft != null && (
          <button
            onPointerDown={(e) => { e.preventDefault(); flexRestart(); }}
            onClick={(e) => { if (e.detail === 0) flexRestart(); }}
            style={{ background: INK_3, color: PAPER_DIM }}
            className="shrink-0 rounded-md px-2.5 py-2 text-sm"
            aria-label="Restart timer"
          >
            <RotateCcw size={16} />
          </button>
        )}
        {!isReps && Number(seconds) > 0 && (
          <button
            onPointerDown={(e) => { e.preventDefault(); flexToggle(); }}
            onClick={(e) => { if (e.detail === 0) flexToggle(); }}
            style={{ background: timeLeft != null ? accent : INK_3, color: timeLeft != null ? PAPER : PAPER_DIM }}
            className="shrink-0 rounded-md px-2.5 py-2 text-sm tabular-nums"
            aria-label={timeLeft != null ? 'Stop timer' : 'Start hold timer'}
          >
            {timeLeft != null ? `${timeLeft}s` : <Timer size={16} />}
          </button>
        )}
        <button
          onClick={handleLog}
          style={{ background: accent, color: PAPER }}
          className="flex-1 whitespace-nowrap rounded-md py-2 text-sm font-medium flex items-center justify-center gap-1"
        >
          <Plus size={14} /> Log {isReps ? 'set' : 'hold'} {nextSetNumber}
        </button>
        {loggedSets.length > 0 && (
          <button
            onClick={() => { onDone && onDone(); onCollapse && onCollapse(); }}
            style={{ background: INK_3, color: PAPER }}
            className="rounded-md py-2 px-2.5"
            title="Finish this exercise"
          >
            <Check size={14} />
          </button>
        )}
      </div>
      {guideOpen && guide && <ExerciseGuideSheet name={exercise.name} guide={guide} accent={accent} onClose={() => setGuideOpen(false)} />}
    </div>
    </SwipeActions>
  );
}
