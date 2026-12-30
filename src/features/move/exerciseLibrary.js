// A small curated exercise library, grouped by muscle group. Real
// recommendation engines (Fitbod included) draw from thousands of
// exercises with equipment/injury filters — this is a deliberately
// simple starting point: enough variety per muscle group to generate a
// different workout each time without repeating last session's picks.
export const MUSCLE_GROUPS = ['Chest', 'Back', 'Legs', 'Quadriceps', 'Hamstrings', 'Glutes', 'Arms', 'Shoulders', 'Biceps', 'Triceps', 'Core'];

// Quick "select all" shortcuts on the muscle-group picker. Selecting one
// fills in every group in it; individual groups can still be deselected
// afterward without the region shortcut losing its highlighted state (see
// MuscleGroupPicker — it highlights on "any selected", not "all selected").
const UPPER_BODY = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps'];
const LOWER_BODY = ['Legs', 'Quadriceps', 'Hamstrings', 'Glutes'];
export const BODY_REGION_GROUPS = {
  'Whole Body': [...UPPER_BODY, ...LOWER_BODY, 'Core'],
  'Upper Body': UPPER_BODY,
  'Lower Body': LOWER_BODY,
};

// "Legs" and "Arms" act as their own quick-select bundles right in the
// muscle-group chip row: clicking one fills in its whole bundle, and
// unselecting one member doesn't clear the bundle's highlight until
// every member is gone. "Legs" is itself a real, selectable muscle
// group (with its own exercise pool); "Arms" is a pure UI shortcut for
// Biceps/Triceps/Shoulders and is never stored as a value on its own.
export const LEGS_BUNDLE = ['Legs', 'Quadriceps', 'Hamstrings', 'Glutes'];
export const ARMS_BUNDLE = ['Biceps', 'Triceps', 'Shoulders'];

// What a session is made of. Aerobic/Resistance ask for one picker each;
// Combined requires both; Flexibility reuses the muscle-group picker but
// pulls from FLEXIBILITY_LIBRARY and logs as its own movement type.
export const MOVEMENT_MODES = ['Aerobic', 'Resistance', 'Combined', 'Flexibility'];

// What clients see. The stored value stays 'Combined' (it's in saved
// workouts and plans); only the label changed, to something friendlier.
export const MODE_LABELS = { Combined: 'Mixed' };
export function modeLabel(mode) {
  return MODE_LABELS[mode] || mode;
}

// One emoji per choice on the big once-per-workout questions — kept to
// type and training goal so the flow stays playful, not noisy.
export const MODE_EMOJI = { Aerobic: '🏃', Resistance: '🏋️', Flexibility: '🧘', Combined: '🔀' };
export const STYLE_EMOJI = { Strength: '💥', Hypertrophy: '📈', Endurance: '🔋' };

// Quick-pick suggestions for aerobic/cardio movements — these aren't part
// of the resistance library (no sets/reps/weight progression) so they
// live separately.
export const AEROBIC_ACTIVITIES_QUICK = [
  'Treadmill Run', 'Treadmill Walk', 'Backward Treadmill Walk', 'Outdoor Run', 'Stationary Bike', 'Assault Bike', 'Rowing Machine', 'Elliptical', 'Stair Climber', 'Jump Rope',
];

// Built-in options for "what kind of movement are you doing today" —
// everyday/lifestyle activity, logged as aerobic (duration/distance)
// rather than sets and reps. A client's own typed-in additions are
// appended alongside these (see profiles.custom_activities).
export const LIFESTYLE_ACTIVITIES = [
  'Walking', 'Jogging', 'Cycling', 'Hiking', 'Time in Nature', 'Swimming', 'Yoga', 'Dancing', 'Gardening', 'Yard Work',
  'Pickleball', 'Basketball', 'Tennis', 'Soccer', 'Volleyball', 'Golf',
];

// What kind of flexibility work, selected alongside which muscle groups
// to target — logged as its own timed entry (like an aerobic activity)
// in addition to the muscle-group-driven stretch plan.
export const FLEXIBILITY_ACTIVITIES = [
  'Static Stretching', 'Dynamic Stretching', 'Yoga', 'Pilates', 'Mobility Work',
  'Foam Rolling',
  'Tai Chi', 'Balance Training',
];

// ACSM's neuromotor (balance) work. Sessions with these count toward the
// optional Balance goal on Birdseye.
export const BALANCE_ACTIVITIES = ['Tai Chi', 'Balance Training', 'Single-Leg Stand', 'Tandem Stand', 'Heel-to-Toe Walk'];

const BALANCE_LIBRARY = [
  { name: 'Single-Leg Stand', sets: 2, reps: '20-30s per side' },
  { name: 'Tandem Stand', sets: 2, reps: '20-30s per side' },
  { name: 'Heel-to-Toe Walk', sets: 2, reps: '10 steps' },
];

// One stretch from the groups just trained and/or one balance drill,
// added to the end of a suggested workout so it counts toward the weekly
// Flexibility and Balance goals. Balance entries are flagged `balance`.
export function generateCooldown(muscleGroups, { flexibility = true, balance = false } = {}) {
  const out = [];
  if (flexibility) {
    const groups = muscleGroups.flatMap((g) => (FLEXIBILITY_LIBRARY[g] ? [g] : []));
    const pool = groups.length ? groups : Object.keys(FLEXIBILITY_LIBRARY);
    const group = pool[Math.floor(Math.random() * pool.length)];
    const ex = FLEXIBILITY_LIBRARY[group][Math.floor(Math.random() * FLEXIBILITY_LIBRARY[group].length)];
    out.push({ ...ex, muscleGroup: group, type: 'flexibility', supersetId: null });
  }
  if (balance) {
    const ex = BALANCE_LIBRARY[Math.floor(Math.random() * BALANCE_LIBRARY.length)];
    out.push({ ...ex, muscleGroup: 'Balance', type: 'flexibility', balance: true, supersetId: null });
  }
  return out;
}

// Each exercise is tagged with the equipment it needs, so the plan can be
// narrowed down based on where the session happens (see LOCATION_EQUIPMENT
// below) instead of always suggesting a full gym's worth of machines.
export const EXERCISE_LIBRARY = {
  Chest: [
    { name: 'Barbell Bench Press', sets: 4, reps: '8-10', equipment: 'barbell' },
    { name: 'Dumbbell Chest Press', sets: 4, reps: '10-12', equipment: 'dumbbell' },
    { name: 'Incline Dumbbell Press', sets: 3, reps: '10-12', equipment: 'dumbbell' },
    { name: 'Dumbbell Fly', sets: 3, reps: '12-15', equipment: 'dumbbell' },
    { name: 'Deficit Push-Ups', sets: 3, reps: '12-15', equipment: 'bodyweight' }, // hands elevated on blocks/plates for extra stretch — big ROM
    { name: 'Dips', sets: 3, reps: '10-15', equipment: 'bodyweight' },
    { name: 'Push-Ups', sets: 3, reps: '10-15', equipment: 'bodyweight' },
    { name: 'Machine Chest Press', sets: 3, reps: '10-12', equipment: 'machine' },
    { name: 'Pause Bench Press', sets: 3, reps: '4-6', equipment: 'barbell' }, // a 1-2 second stop on the chest: builds strength off the chest
    { name: 'Pec Deck Fly', sets: 3, reps: '10-15', equipment: 'machine' },
    { name: 'Cable Fly', sets: 3, reps: '10-15', equipment: 'cable' },
    { name: 'Smith Machine Bench Press', sets: 3, reps: '8-12', equipment: 'smith' },
    { name: 'Smith Machine Incline Press', sets: 3, reps: '8-12', equipment: 'smith' },
  ],
  Back: [
    { name: 'Pull-Ups', sets: 4, reps: '8-10', equipment: 'bodyweight' },
    { name: 'Lat Pulldown', sets: 3, reps: '10-12', equipment: 'machine' },
    { name: 'Barbell Row', sets: 4, reps: '8-10', equipment: 'barbell' },
    { name: 'Seated Cable Row', sets: 4, reps: '10-12', equipment: 'cable' },
    { name: 'Smith Machine Row', sets: 3, reps: '8-12', equipment: 'smith' },
    { name: 'Straight-Arm Pulldown', sets: 3, reps: '12-15', equipment: 'cable' }, // long lat stretch overhead
    { name: 'Dumbbell Pullover', sets: 3, reps: '10-12', equipment: 'dumbbell' },     // big overhead ROM
    { name: 'Single-Arm Dumbbell Row', sets: 3, reps: '10-12', equipment: 'dumbbell' },
    { name: 'Inverted Row', sets: 3, reps: '8-12', equipment: 'bodyweight' }, // under a sturdy table or low bar
    { name: 'Chest-Supported Dumbbell Row', sets: 3, reps: '10-12', equipment: 'dumbbell' },
    { name: 'Back Extension', sets: 3, reps: '10-15', equipment: 'bodyweight' },
    { name: 'Dumbbell Shrug', sets: 3, reps: '12-15', equipment: 'dumbbell' },
    { name: 'Conventional Deadlift', sets: 3, reps: '4-6', equipment: 'barbell' },
    { name: 'Sumo Deadlift', sets: 3, reps: '4-6', equipment: 'barbell' },
    { name: 'Trap Bar Deadlift', sets: 3, reps: '5-8', equipment: 'barbell' },
    { name: 'Pendlay Row', sets: 3, reps: '5-8', equipment: 'barbell' },
    { name: 'Power Clean', sets: 4, reps: '3-5', equipment: 'barbell', advanced: true }, // Olympic lift: only with experience
    { name: 'Hang Power Clean', sets: 4, reps: '3-5', equipment: 'barbell', advanced: true },
    { name: 'Power Snatch', sets: 4, reps: '2-4', equipment: 'barbell', advanced: true },
    { name: 'T-Bar Row', sets: 3, reps: '8-12', equipment: 'machine' },
    { name: 'Assisted Pull-Up Machine', sets: 3, reps: '8-12', equipment: 'machine' },
  ],
  Legs: [
    { name: 'Barbell Back Squat', sets: 4, reps: '8-10', equipment: 'barbell' },
    { name: 'Leg Press', sets: 4, reps: '10-15', equipment: 'machine' },
    { name: 'Walking Lunges', sets: 3, reps: '10-12', equipment: 'bodyweight' },
    { name: 'Romanian Deadlift', sets: 3, reps: '10-12', equipment: 'barbell' },
    { name: 'Bulgarian Split Squat', sets: 3, reps: '10-12', equipment: 'dumbbell' }, // deep single-leg stretch
    { name: 'Bodyweight Squat', sets: 4, reps: '15-20', equipment: 'bodyweight' },
    { name: 'Reverse Lunges', sets: 3, reps: '10-12', equipment: 'bodyweight' },
    { name: 'Calf Raises', sets: 3, reps: '12-20', equipment: 'bodyweight' },
    { name: 'Pause Back Squat', sets: 3, reps: '4-6', equipment: 'barbell' },
    { name: 'Hack Squat', sets: 3, reps: '8-12', equipment: 'machine' },
    { name: 'Smith Machine Squat', sets: 3, reps: '8-12', equipment: 'smith' },
    { name: 'Smith Machine Calf Raise', sets: 3, reps: '12-20', equipment: 'smith' },
    { name: 'Seated Calf Raise', sets: 3, reps: '12-20', equipment: 'machine' },
  ],
  Quadriceps: [
    { name: 'Front Squat', sets: 4, reps: '8-10', equipment: 'barbell' },
    { name: 'Smith Machine Split Squat', sets: 3, reps: '8-12', equipment: 'smith' },
    { name: 'Leg Extension', sets: 3, reps: '12-15', equipment: 'machine' },
    { name: 'Goblet Squat', sets: 3, reps: '10-15', equipment: 'dumbbell' },
    { name: 'Step-Ups', sets: 3, reps: '10-12', equipment: 'bodyweight' },
    { name: 'Wall Sit', sets: 3, reps: '30-45s', equipment: 'bodyweight' },
  ],
  Hamstrings: [
    { name: 'Leg Curl', sets: 3, reps: '10-15', equipment: 'machine' },
    { name: 'Romanian Deadlift', sets: 3, reps: '10-12', equipment: 'barbell' },
    { name: 'Nordic Curl (assisted)', sets: 3, reps: '6-10', equipment: 'bodyweight' },
    { name: 'Seated Hamstring Curl', sets: 3, reps: '10-15', equipment: 'machine' },
    { name: 'Single-Leg Romanian Deadlift', sets: 3, reps: '8-12', equipment: 'dumbbell' },
    { name: 'Hamstring Walkout', sets: 3, reps: '6-10', equipment: 'bodyweight' },
    { name: 'Bodyweight Good Morning', sets: 3, reps: '12-15', equipment: 'bodyweight' },
    { name: 'Barbell Good Morning', sets: 3, reps: '6-10', equipment: 'barbell' },
    { name: 'Smith Machine Romanian Deadlift', sets: 3, reps: '8-12', equipment: 'smith' },
  ],
  Glutes: [
    { name: 'Hip Thrust', sets: 4, reps: '8-12', equipment: 'machine' },
    { name: 'Single-Leg Glute Bridge', sets: 3, reps: '12-15', equipment: 'bodyweight' },
    { name: 'Cable Kickback', sets: 3, reps: '12-15', equipment: 'cable' },
    { name: 'Bulgarian Split Squat', sets: 3, reps: '10-12', equipment: 'dumbbell' },
    { name: 'Dumbbell Hip Thrust', sets: 3, reps: '10-15', equipment: 'dumbbell' },
    { name: 'Donkey Kicks', sets: 3, reps: '12-15', equipment: 'bodyweight' },
    { name: 'Kettlebell Swing', sets: 3, reps: '10-15', equipment: 'dumbbell' },
    { name: 'Hip Abduction Machine', sets: 3, reps: '12-15', equipment: 'machine' },
    { name: 'Smith Machine Hip Thrust', sets: 3, reps: '8-12', equipment: 'smith' },
  ],
  Shoulders: [
    { name: 'Overhead Press', sets: 4, reps: '6-8', equipment: 'barbell' },
    { name: 'Lateral Raise', sets: 3, reps: '12-15', equipment: 'dumbbell' },
    { name: 'Face Pull', sets: 3, reps: '12-15', equipment: 'cable' },
    { name: 'Arnold Press', sets: 3, reps: '8-10', equipment: 'dumbbell' },
    { name: 'Front Raise', sets: 3, reps: '10-12', equipment: 'dumbbell' },
    { name: 'Rear Delt Fly', sets: 3, reps: '12-15', equipment: 'dumbbell' },
    { name: 'Pike Push-Up', sets: 3, reps: '8-12', equipment: 'bodyweight' },
    { name: 'Handstand Hold (wall)', sets: 3, reps: '20-30s', equipment: 'bodyweight' },
    { name: 'Plank Shoulder Taps', sets: 3, reps: '10-16', equipment: 'bodyweight' },
    { name: 'Push Press', sets: 4, reps: '4-6', equipment: 'barbell', advanced: true },
    { name: 'Machine Shoulder Press', sets: 3, reps: '8-12', equipment: 'machine' },
    { name: 'Smith Machine Shoulder Press', sets: 3, reps: '8-12', equipment: 'smith' },
  ],
  Biceps: [
    { name: 'Barbell Curl', sets: 3, reps: '8-12', equipment: 'barbell' },
    { name: 'Dumbbell Curl', sets: 3, reps: '8-12', equipment: 'dumbbell' },
    { name: 'Incline Dumbbell Curl', sets: 3, reps: '10-15', equipment: 'dumbbell' }, // deep stretch at the bottom — good ROM pick
    { name: 'Hammer Curl', sets: 3, reps: '10-12', equipment: 'dumbbell' },
    { name: 'Concentration Curl', sets: 3, reps: '10-15', equipment: 'dumbbell' },
    { name: 'Cable Curl', sets: 3, reps: '12-15', equipment: 'cable' },
    { name: 'Preacher Curl', sets: 3, reps: '10-12', equipment: 'barbell' },
    { name: 'Chin-Up (underhand)', sets: 3, reps: '6-10', equipment: 'bodyweight' },
  ],
  Triceps: [
    { name: 'Tricep Pushdown', sets: 3, reps: '10-15', equipment: 'cable' },
    { name: 'Skull Crusher', sets: 3, reps: '8-12', equipment: 'barbell' },
    { name: 'Overhead Tricep Extension', sets: 3, reps: '10-15', equipment: 'dumbbell' }, // long stretch overhead — good ROM pick
    { name: 'Close-Grip Bench Press', sets: 3, reps: '8-10', equipment: 'barbell' },
    { name: 'Dips', sets: 3, reps: '8-12', equipment: 'bodyweight' },
    { name: 'Cable Kickback', sets: 3, reps: '12-15', equipment: 'cable' },
    { name: 'Diamond Push-Ups', sets: 3, reps: '10-15', equipment: 'bodyweight' },
    { name: 'Bench Dips', sets: 3, reps: '10-15', equipment: 'bodyweight' },
    { name: 'Dumbbell Kickback', sets: 3, reps: '12-15', equipment: 'dumbbell' },
  ],
  Core: [
    { name: 'Plank', sets: 3, reps: '30-60s', equipment: 'bodyweight' },
    { name: 'Hanging Leg Raise', sets: 3, reps: '10-12', equipment: 'bodyweight' },
    { name: 'Cable Crunch', sets: 3, reps: '12-15', equipment: 'cable' },
    { name: 'Russian Twist', sets: 3, reps: '15-20', equipment: 'bodyweight' },
    { name: 'Ab Wheel Rollout', sets: 3, reps: '8-10', equipment: 'bodyweight' },
    { name: 'Side Plank', sets: 3, reps: '30-45s', equipment: 'bodyweight' },
    { name: 'Machine Crunch', sets: 3, reps: '10-15', equipment: 'machine' },
  ],
};

// "Something new": lifts that are not part of the everyday library. Suggested workouts leave them out unless the member asks
// to try something new (they are passed in `prefer`); they always show in Swap and Add lists.
const NOVEL_LIFTS = {
  Shoulders: [
    { name: 'Sots Press', sets: 3, reps: '6-8', equipment: 'barbell' },
    { name: 'Landmine Press', sets: 3, reps: '8-10', equipment: 'barbell' },
  ],
  Legs: [
    { name: 'Cossack Squat', sets: 3, reps: '6-8', equipment: 'bodyweight' },
    { name: 'Tibialis Raise', sets: 3, reps: '12-15', equipment: 'bodyweight' },
  ],
  Quadriceps: [{ name: 'Cossack Squat', sets: 3, reps: '6-8', equipment: 'bodyweight' }],
  Hamstrings: [{ name: 'Nordic Hamstring Curl', sets: 3, reps: '5-8', equipment: 'bodyweight' }],
  Glutes: [{ name: 'Cable Pull-Through', sets: 3, reps: '12-15', equipment: 'cable' }],
  Back: [{ name: 'Landmine Row', sets: 3, reps: '8-12', equipment: 'barbell' }],
  Biceps: [{ name: 'Zottman Curl', sets: 3, reps: '8-12', equipment: 'dumbbell' }],
  Core: [
    { name: 'Pallof Press', sets: 3, reps: '10-12', equipment: 'cable' },
    { name: 'Turkish Get-Up', sets: 3, reps: '3-5', equipment: 'dumbbell' },
  ],
};
Object.entries(NOVEL_LIFTS).forEach(([g, list]) => EXERCISE_LIBRARY[g].push(...list.map((e) => ({ ...e, novel: true }))));
export const NOVEL_NAMES = [...new Set(Object.values(NOVEL_LIFTS).flat().map((e) => e.name))];
export const isNovelLift = (name) => NOVEL_NAMES.includes(name);


// Olympic lifts and other technical lifts: only suggested to members who say they are comfortable with them
// (Account > Lifting Preferences).
export const ADVANCED_LIFTS = Object.values(EXERCISE_LIBRARY).flat().filter((e) => e.advanced).map((e) => e.name);

// Stretches for a Flexibility session, keyed by the same muscle groups as
// the resistance library. "sets"/"reps" here mean hold-time reps (e.g. 3
// holds of 20-30s each), not weight training sets.
export const FLEXIBILITY_LIBRARY = {
  Chest: [
    { name: 'Doorway Chest Stretch', sets: 3, reps: '20-30s' },
    { name: 'Cross-Body Shoulder Stretch', sets: 2, reps: '20-30s' },
  ],
  Back: [
    { name: "Child's Pose", sets: 2, reps: '30-45s' },
    { name: 'Cat-Cow', sets: 3, reps: '8-10 reps' },
  ],
  Legs: [
    { name: 'Standing Quad Stretch', sets: 2, reps: '20-30s per side' },
    { name: 'Seated Hamstring Stretch', sets: 2, reps: '20-30s per side' },
    { name: 'Figure-4 Glute Stretch', sets: 2, reps: '20-30s per side' },
  ],
  Quadriceps: [
    { name: 'Standing Quad Stretch', sets: 2, reps: '20-30s per side' },
    { name: 'Couch Stretch', sets: 2, reps: '20-30s per side' },
  ],
  Hamstrings: [
    { name: 'Seated Hamstring Stretch', sets: 2, reps: '20-30s per side' },
    { name: 'Standing Toe Touch', sets: 2, reps: '20-30s' },
  ],
  Glutes: [
    { name: 'Figure-4 Glute Stretch', sets: 2, reps: '20-30s per side' },
    { name: 'Pigeon Pose', sets: 2, reps: '20-30s per side' },
  ],
  Shoulders: [
    { name: 'Overhead Triceps/Shoulder Stretch', sets: 2, reps: '20-30s per side' },
    { name: 'Wall Shoulder Slide', sets: 2, reps: '10-12 reps' },
  ],
  Biceps: [
    { name: 'Extended Arm Wall Stretch', sets: 2, reps: '20-30s per side' },
  ],
  Triceps: [
    { name: 'Overhead Triceps Stretch', sets: 2, reps: '20-30s per side' },
  ],
  Core: [
    { name: 'Cobra Stretch', sets: 2, reps: '20-30s' },
    { name: 'Seated Spinal Twist', sets: 2, reps: '20-30s per side' },
  ],
};

// Two stretches per muscle group, or one each when many groups are picked (keeps the session short).
export function generateFlexibilityPlan(muscleGroups, perGroup = muscleGroups.length > 3 ? 1 : 2) {
  const picked = [];
  const used = new Set(); // the same stretch can sit under two groups (Legs and Quadriceps); never twice in one workout
  for (const group of muscleGroups) {
    const pool = (FLEXIBILITY_LIBRARY[group] || []).filter((e) => !used.has(e.name));
    for (const ex of shuffle(pool).slice(0, perGroup)) {
      used.add(ex.name);
      picked.push({ ...ex, muscleGroup: group, type: 'flexibility', supersetId: null });
    }
  }
  return picked;
}

// Where a session happens, and what equipment is realistically available
// there. Falls back to the full pool for a muscle group if filtering would
// leave it empty, rather than suggesting nothing.
export const WORKOUT_LOCATIONS = ['At the Gym', 'In the Home', 'The Great Outdoors'];

// Two emoji flank each location label. The person-shaped one swaps to
// match the account's gender (Female/Male); anything else stays fixed.
// Falls back to the plain, non-gendered glyph when gender isn't set.
export function locationEmojis(location, gender) {
  const g = gender === 'Female' ? 'female' : gender === 'Male' ? 'male' : 'neutral';
  const pick = (neutral, female, male) => (g === 'female' ? female : g === 'male' ? male : neutral);
  switch (location) {
    case 'The Great Outdoors':
      return ['🌲', pick('🚵', '🚵‍♀️', '🚵‍♂️')];
    case 'In the Home':
      return [pick('🧘', '🧘‍♀️', '🧘‍♂️'), '🏡'];
    case 'At the Gym':
      return [pick('🏋️', '🏋️‍♀️', '🏋️‍♂️'), pick('⛹️', '⛹️‍♀️', '⛹️‍♂️')];
    default:
      return ['', ''];
  }
}

export const LOCATION_EQUIPMENT = {
  'The Great Outdoors': ['bodyweight'],
  'In the Home': ['bodyweight', 'dumbbell'],
  'At the Gym': ['bodyweight', 'dumbbell', 'barbell', 'machine', 'cable', 'smith'],
};

export function filterByLocation(pool, location) {
  const allowed = LOCATION_EQUIPMENT[location];
  if (!allowed) return pool;
  const filtered = pool.filter((e) => !e.equipment || allowed.includes(e.equipment));
  return filtered.length > 0 ? filtered : pool;
}

// The three training styles a client can pick for a session. Each one
// overrides the library's default sets/reps target and how aggressively
// weight progresses between sessions.
export const TRAINING_STYLES = ['Strength', 'Hypertrophy', 'Endurance'];

export const STYLE_CONFIG = {
  Strength: { sets: 4, reps: '3-6', incrementMultiplier: 1.5, restSeconds: 150, blurb: 'Heavy loads, low reps, full recovery between sets.', nsca: '85%+ of your max · rest 2-5 min', suggest: '4–5 exercises · 3–5 × 3–6 · RPE 8–9' },
  Hypertrophy: { sets: 4, reps: '8-12', incrementMultiplier: 1, restSeconds: 90, blurb: 'Moderate reps, steady load progression, shorter rests.', nsca: '67-85% of your max · rest 30-90 sec', suggest: '5–6 exercises · 3–4 × 8–12 · RPE 7–9' },
  Endurance: { sets: 3, reps: '15-20', incrementMultiplier: 0.6, restSeconds: 45, blurb: 'Lighter loads, higher reps, minimal rest.', nsca: 'Under 67% of your max · rest under 30 sec', suggest: '4–6 exercises · 2–3 × 15–20 · RPE 6–8' },
};

// NSCA program-design convention: multi-joint compound lifts (squat,
// deadlift, press, row, pull-up...) are placed before single-joint
// accessory/isolation work (curls, extensions, flys, raises...), since
// they demand the most technique and energy and should be done while
// fresh.
const COMPOUND_PATTERN = /Squat|Deadlift|Press|Push-Up|Row|Pulldown|Pull-Up|Chin-Up|Dip|Hip Thrust|Lunge|Step-Up|Good Morning|Clean|Snatch/i;
export function isCompound(name) {
  return COMPOUND_PATTERN.test(name);
}

const MAX_EXERCISES = 6;

// A leg day with no squat/leg-press variation anywhere in it is missing
// the single most load-bearing lower-body movement — guaranteed below
// rather than left to chance shuffling.
const LEG_GROUPS = ['Legs', 'Quadriceps']; // a glutes- or hamstrings-only day doesn't need a squat forced in
const SQUAT_PATTERN = /Squat|Leg Press/i;
function ensureSquatVariation(final, muscleGroups, style, location, recentNames, exclude = []) {
  if (!muscleGroups.some((g) => LEG_GROUPS.includes(g))) return final;
  if (final.some((ex) => SQUAT_PATTERN.test(ex.name))) return final;
  const styleConfig = STYLE_CONFIG[style] || {};
  for (const group of LEG_GROUPS) {
    if (!muscleGroups.includes(group)) continue;
    const pool = filterByLocation(EXERCISE_LIBRARY[group] || [], location).filter((e) => SQUAT_PATTERN.test(e.name) && !e.novel && !exclude.includes(e.name));
    if (pool.length === 0) continue;
    const pick = pool.find((e) => !recentNames.includes(e.name)) || pool[0];
    const added = { ...pick, muscleGroup: group, sets: styleConfig.sets ?? pick.sets, reps: holdReps(pick) ?? styleConfig.reps ?? pick.reps };
    // Bump the lowest-priority pick (the list is already sorted
    // barbell-compound-first) rather than growing past MAX_EXERCISES.
    // Take it from a muscle that has two or more picks, so no muscle loses its only lift (biceps or shoulders, say).
    const per = {}; final.forEach((ex) => { per[ex.muscleGroup] = (per[ex.muscleGroup] || 0) + 1; });
    let di = -1;
    for (let i = final.length - 1; i >= 0; i -= 1) { if (per[final[i].muscleGroup] > 1) { di = i; break; } }
    if (di < 0) di = final.length - 1;
    return [...final.slice(0, di), ...final.slice(di + 1), added];
  }
  return final;
}

// The exercise each muscle group's session should default to leading
// with — the single most load-bearing, technically-demanding lift for
// that group, done first while fresh. Back depends on gender: Pull-Ups
// are the default, Lat Pulldown the equivalent machine-assisted version.
const ANCHOR_EXERCISES = {
  Chest: () => 'Barbell Bench Press',
  Legs: () => 'Barbell Back Squat',
  Back: (gender) => (gender === 'Female' ? 'Lat Pulldown' : 'Pull-Ups'),
};

// Strength work repeats its main lifts on purpose. For hypertrophy and endurance the anchor lift takes turns:
// if it was in the last workout, a different lift for that muscle leads this time (it returns the next session).
const VPULL_RE = /Pull-Ups?\b|Chin-Ups?\b/i;
function ensureAnchors(final, muscleGroups, gender, style, location, recentNames = [], exclude = []) {
  const styleConfig = STYLE_CONFIG[style] || {};
  let result = final;
  const keep = new Set(muscleGroups.map((g) => ANCHOR_EXERCISES[g]?.(gender)).filter(Boolean));
  for (const group of muscleGroups) {
    const anchorFn = ANCHOR_EXERCISES[group];
    if (!anchorFn) continue;
    const anchorName = anchorFn(gender);
    if (exclude.includes(anchorName)) continue; // sore or injured: never forced in
    if (result.some((ex) => ex.name === anchorName)) continue;
    if (style !== 'Strength' && group === 'Back' && (recentNames.includes(anchorName) || (VPULL_RE.test(anchorName) && recentNames.some((n) => VPULL_RE.test(n))))) continue;
    if (VPULL_RE.test(anchorName) && result.some((ex) => VPULL_RE.test(ex.name))) continue; // already has a chin-up or pull-up
    const pick = filterByLocation(EXERCISE_LIBRARY[group] || [], location).find((e) => e.name === anchorName);
    if (!pick) continue; // not available at this location (e.g. no pull-up bar outdoors)
    const added = { ...pick, muscleGroup: group, sets: styleConfig.sets ?? pick.sets, reps: holdReps(pick) ?? styleConfig.reps ?? pick.reps };
    // Bump the lowest-priority pick rather than growing past MAX_EXERCISES, but never another anchor lift
    // or the squat variation (otherwise each anchor added would push out the one before it).
    // Prefer dropping from a muscle that has two or more picks, so no muscle loses its only exercise.
    // The anchor replaces a same-family lift already picked (a machine chest press, say) instead of sitting beside it.
    const sameFamily = (ex) => !keep.has(ex.name) && liftFamily(ex.name) === liftFamily(anchorName);
    // A twin in another muscle's list only goes if that muscle keeps another lift (a triceps close-grip bench isn't swapped for the chest bench).
    const count = (g) => result.filter((x) => x.muscleGroup === g).length;
    const own = liftFamily(anchorName) ? result.findIndex((ex) => sameFamily(ex) && ex.muscleGroup === group) : -1;
    const twin = !liftFamily(anchorName) ? -1 : own >= 0 ? own : result.findIndex((ex) => sameFamily(ex) && count(ex.muscleGroup) > 1);
    if (twin >= 0) { result = [...result.slice(0, twin), ...result.slice(twin + 1), added]; continue; }
    // A same-family lift is already in (another muscle's only one): don't stack a second bench or squat beside it.
    if (liftFamily(anchorName) && ONE_PER_WORKOUT.has(liftFamily(anchorName)) && result.some(sameFamily)) continue;
    const perMuscle = {};
    result.forEach((ex) => { perMuscle[ex.muscleGroup] = (perMuscle[ex.muscleGroup] || 0) + 1; });
    const droppable = (ex) => !keep.has(ex.name) && !SQUAT_PATTERN.test(ex.name);
    let drop = -1;
    for (let i = result.length - 1; i >= 0; i -= 1) {
      if (droppable(result[i]) && perMuscle[result[i].muscleGroup] > 1) { drop = i; break; }
    }
    if (drop < 0) for (let i = result.length - 1; i >= 0; i -= 1) { if (droppable(result[i])) { drop = i; break; } }
    result = drop >= 0 ? [...result.slice(0, drop), ...result.slice(drop + 1), added] : [...result, added];
  }
  return result;
}

// Picks `count` exercises per selected muscle group, preferring ones not
// in `recentNames` (last workout's picks) so back-to-back sessions don't
// look identical — falls back to repeats only if a group runs out of
// fresh options. Sets/reps on each pick are overridden by the chosen
// training style rather than the library's default. The final list is
// then stably sorted compound-first (see COMPOUND_PATTERN above),
// preserving the muscle-group order otherwise.
// Within one workout the big lifts keep the day's rep range and single-joint (isolation) lifts run a little higher,
// so a session isn't the same sets x reps all the way down. Hypertrophy ranges stay inside NSCA's 6-12; a strength
// day's assistance lifts go to 8-10; high-rep (12+) ranges stay as they are.
export function repsFor(name, reps) {
  if (isCompound(name)) return reps;
  const m = String(reps).match(/^(\d+)(?:-(\d+))?$/);
  if (!m) return reps;
  const lo = Number(m[1]);
  const hi = m[2] ? Number(m[2]) : lo;
  if (lo >= 12) return reps;
  if (hi <= 6) return '8-10';
  const nlo = Math.min(12, lo + 2);
  const nhi = Math.min(12, Math.max(hi, nlo + 2));
  return nhi > nlo ? `${nlo}-${nhi}` : String(nlo);
}

// Holds (Plank, Wall Sit) are timed ("30-60s"), so a training style's rep range doesn't apply to them.
export const holdReps = (ex) => (/\d\s*s\b/i.test(String(ex?.reps || '')) ? ex.reps : null);

// Lifts that are the same movement in a different setup (a bench press and a machine chest press, a lat pulldown and
// pull-ups, three kinds of curl) count as one family. A suggested workout takes one lift per family while other families
// are still available, so a session has variety; it only doubles up when a muscle has nothing else left to offer.
// Deadlift variations are the exception: never two in one workout. Different families stay separate (a fly is not a press,
// an incline press is not a flat one, a Romanian deadlift is not a deadlift).
const FAMILY_RULES = [
  ['deadlift', /Deadlift/i, /Romanian|Stiff|Single-Leg|Smith/i],
  ['hinge', /Romanian|Good Morning/i],
  ['incline-press', /Incline (Dumbbell )?Press|Incline Press/i],
  ['dip', /^Dips$|Bench Dips/i],
  ['push-up', /Push-Ups?$/i, /Pike|Scapular/i],
  ['rear-delt', /Rear Delt|Face Pull/i],
  ['fly', /Fly$/i, /Rear Delt/i],
  ['bench', /Bench Press|Chest Press/i],
  ['vertical-press', /Overhead Press|Arnold Press|Shoulder Press|Push Press|Pike Push-Up/i],
  ['lateral', /Lateral Raise|Front Raise/i],
  ['pulldown', /Pulldown|Pull-Up|Chin-Up/i, /Straight-Arm/i],
  ['row', /\bRow\b/i],
  ['squat', /Squat|Leg Press/i, /Split Squat/i],
  ['lunge', /Lunge|Split Squat|Step-Up/i],
  ['leg-curl', /Leg Curl|Hamstring Curl|Nordic/i],
  ['hip-thrust', /Hip Thrust|Glute Bridge/i],
  ['curl', /Curl/i, /Leg Curl|Hamstring Curl/i],
  ['tricep', /Pushdown|Skull Crusher|Overhead Tricep|Kickback|Diamond/i],
  ['calf', /Calf Raise/i],
  ['plank', /Plank/i],
  ['crunch', /Crunch|Leg Raise|Ab Wheel/i],
];
// Movements that never appear twice in one suggested workout, even when a count was asked for (a second calf raise or hinge adds
// nothing; it is better to run a lift short than to pad it with a copy).
// A single-leg or single-arm version of a movement (single-leg RDL, Bulgarian split squat) never shares a workout with the
// regular version of the same movement (Romanian deadlift, squats): that reads as the same lift done twice.
const UNI_RE = /Single-(Leg|Arm)|One-(Leg|Arm)|Bulgarian|Split Squat/i;
const uniPattern = (name) => (/Romanian|Good Morning/i.test(name) ? 'hinge' : /Squat|Leg Press/i.test(name) ? 'squat' : /Glute Bridge|Hip Thrust/i.test(name) ? 'thrust' : /\bRow\b/i.test(name) ? 'row' : null);
export const uniClash = (name, others) => {
  const k = uniPattern(name); if (!k) return false;
  const uni = UNI_RE.test(name);
  return others.some((o) => o !== name && uniPattern(o) === k && UNI_RE.test(o) !== uni);
};
const ONE_PER_WORKOUT = new Set(['calf', 'hinge', 'deadlift', 'leg-curl', 'hip-thrust', 'plank', 'crunch', 'lateral', 'rear-delt', 'dip', 'push-up', 'vertical-press', 'bench', 'incline-press', 'fly']);
// Small finishing work goes last in the list, after the big lifts.
const FINISHERS = new Set(['calf', 'plank', 'crunch']);
export const liftFamily = (name) => {
  for (const [id, yes, no] of FAMILY_RULES) if (yes.test(name) && !(no && no.test(name))) return id;
  return null;
};

// A hinge or deadlift done this week stays out; only if that leaves a very thin workout (a hamstrings-only day) does it come back.
export function generateWorkout(muscleGroups, style, recentNames = [], location = null, perGroup = 2, gender = null, exclude = [], maxCount = MAX_EXERCISES, prefer = [], emphasis = []) {
  const first = generateWorkoutCore(muscleGroups, style, recentNames, location, perGroup, gender, exclude, maxCount, prefer, emphasis, false);
  return first.length >= 3 || (maxCount !== MAX_EXERCISES && first.length >= maxCount) ? first : generateWorkoutCore(muscleGroups, style, recentNames, location, perGroup, gender, exclude, maxCount, prefer, emphasis, true);
}
function generateWorkoutCore(muscleGroups, style, recentNames = [], location = null, perGroup = 2, gender = null, exclude = [], maxCount = MAX_EXERCISES, prefer = [], emphasis = [], allowStaleHinge = false) {
  const styleConfig = STYLE_CONFIG[style] || {};
  // A day with more muscles than the usual cap gets one lift each (at most 8), unless a length was asked for.
  if (maxCount === MAX_EXERCISES) maxCount = Math.max(maxCount, Math.min(8, muscleGroups.length + (muscleGroups.length >= 6 ? 1 : 0)));
  const picked = [];
  // Some movements (Romanian Deadlift, Bulgarian Split Squat...) are
  // listed under more than one muscle group on purpose, so two different
  // groups can otherwise both pick the exact same exercise into one
  // workout — a duplicate name, which breaks name-keyed UI state (the
  // active/collapsed exercise cards) downstream. Track what's already
  // picked and skip repeats.
  const usedNames = new Set();
  const usedFamilies = new Set();
  const lists = muscleGroups.map((group) => {
    const pool = filterByLocation(EXERCISE_LIBRARY[group] || [], location).filter((e) => !exclude.includes(e.name) && (!e.novel || prefer.includes(e.name)));
    // A pull-up or chin-up done this week rules out every pull-up and chin-up (they are the same movement), and the two never
    // sit in one workout.
    const pool2 = recentNames.some((n) => VPULL_RE.test(n)) ? pool.filter((e) => !VPULL_RE.test(e.name)) : pool;
    // A lift counts as recent when it, or any lift of the same movement family, was done lately (a Romanian deadlift this week
    // also rules out single-leg RDLs and good mornings), so the workout leans on other patterns and complementary muscles.
    // Deadlifts and Romanian deadlifts / good mornings count as one pattern for recency: a Romanian deadlift yesterday
    // keeps conventional, sumo and trap bar deadlifts out for the week too (and the other way round).
    const recFam = (n) => { const f = liftFamily(n); return f === 'deadlift' ? 'hinge' : f; };
    const recentFam = new Set(recentNames.map(recFam).filter(Boolean));
    const isRecent = (e) => recentNames.includes(e.name) || (recFam(e.name) != null && recentFam.has(recFam(e.name)));
    const recencyIdx = (e) => { const f = recFam(e.name); const i = recentNames.findIndex((n) => n === e.name || (f && recFam(n) === f)); return i < 0 ? 1e9 : i; };
    const fresh = pool2.filter((e) => !isRecent(e));
    // recentNames runs most recent first, so when a muscle runs out of fresh options the one
    // done longest ago comes back first.
    // A hinge or deadlift done this week never comes back as a fallback, even if the muscle runs out of fresh options.
    const stale = pool2.filter((e) => isRecent(e) && (allowStaleHinge || recFam(e.name) !== 'hinge')).sort((a, b) => recencyIdx(b) - recencyIdx(a));
    // Lifts the member loves come first (the shuffle still varies the rest).
    const loved = (e) => Number(prefer.includes(e.name));
    return { group, ordered: [...shuffle(fresh).sort((x, y) => loved(y) - loved(x)), ...stale], at: 0 };
  });
  // Round-robin: every muscle gets its first exercise before any muscle gets a second, so a short
  // session still covers each muscle (arms and core don't get squeezed out by extra chest and back).
  // A single-muscle day needs about five exercises and a two-muscle day six (ACSM/NSCA: several exercises and 2-4 sets
  // per major muscle group), so keep going round after round until that many are picked or the lists run dry.
  const target = Math.min(maxCount, Math.max(perGroup * muscleGroups.length, muscleGroups.length === 1 ? 5 : muscleGroups.length === 2 ? 6 : 0));
  // Pass 1 takes only lifts from families not yet in the workout; pass 2 fills any gap with what is left.
  for (const allowRepeat of [false, true]) for (let round = 0; round < 8 && picked.length < target; round += 1) {
    for (const l of lists) {
      if (picked.length >= target) break;
      // First choice: a lift whose family isn't in the workout yet. Failing that, anything left (but never a second deadlift).
      const open = (e) => !usedNames.has(e.name) && !uniClash(e.name, [...usedNames]) && !(VPULL_RE.test(e.name) && [...usedNames].some((n) => VPULL_RE.test(n)));
      let idx = l.ordered.findIndex((e, i) => i >= l.at && open(e) && !usedFamilies.has(liftFamily(e.name)));
      if (idx < 0 && allowRepeat) idx = l.ordered.findIndex((e, i) => i >= l.at && open(e) && !ONE_PER_WORKOUT.has(liftFamily(e.name)));
      // A muscle with nothing picked yet may reuse a one-only family (a tricep dip after a chest dip) rather than drop out; deadlifts never repeat.
      if (idx < 0 && allowRepeat && !picked.some((p) => p.muscleGroup === l.group)) idx = l.ordered.findIndex((e, i) => i >= l.at && open(e) && liftFamily(e.name) !== 'deadlift');
      if (idx < 0) continue;
      const ex = l.ordered[idx];
      l.ordered.splice(idx, 1);
      usedNames.add(ex.name);
      if (liftFamily(ex.name)) usedFamilies.add(liftFamily(ex.name));
      picked.push({ ...ex, muscleGroup: l.group, sets: style === 'Strength' && !isCompound(ex.name) ? Math.min(3, styleConfig.sets ?? ex.sets) : styleConfig.sets ?? ex.sets, reps: holdReps(ex) ?? (styleConfig.reps ? repsFor(ex.name, styleConfig.reps) : ex.reps) });
    }
  }
  // "More of" some muscles: those groups get up to four lifts each (so asking for legs gives a mostly-legs day), the others give up their extras (never below one each),
  // and the session may run one lift longer to make room.
  const emph = emphasis.filter((g) => muscleGroups.includes(g));
  let capMax = maxCount;
  if (emph.length > 0 && emph.length < muscleGroups.length) {
    // room for the extra lifts without any other muscle losing its only one (at most 8 in all)
    capMax = Math.min(8, Math.max(maxCount + 1, muscleGroups.length + 3 * emph.length));
    for (const g of emph) {
      const l = lists.find((x) => x.group === g);
      if (!l) continue;
      let have = picked.filter((p) => p.muscleGroup === g).length;
      for (const allowRepeat of [false, true]) {
        for (let i = 0; i < l.ordered.length && have < 4; i += 1) {
          const e = l.ordered[i];
          if (usedNames.has(e.name) || uniClash(e.name, [...usedNames]) || (VPULL_RE.test(e.name) && [...usedNames].some((n) => VPULL_RE.test(n)))) continue;
          const fam = liftFamily(e.name);
          if (allowRepeat ? (fam && (ONE_PER_WORKOUT.has(fam) || picked.filter((p2) => liftFamily(p2.name) === fam).length >= 2)) : (fam && usedFamilies.has(fam))) continue;
          l.ordered.splice(i, 1); i -= 1;
          usedNames.add(e.name); if (fam) usedFamilies.add(fam);
          picked.push({ ...e, muscleGroup: g, sets: style === 'Strength' && !isCompound(e.name) ? Math.min(3, styleConfig.sets ?? e.sets) : styleConfig.sets ?? e.sets, reps: holdReps(e) ?? (styleConfig.reps ? repsFor(e.name, styleConfig.reps) : e.reps) });
          have += 1;
        }
      }
    }
    while (picked.length > capMax) {
      const per = {}; picked.forEach((p) => { per[p.muscleGroup] = (per[p.muscleGroup] || 0) + 1; });
      let drop = -1;
      for (let i = picked.length - 1; i >= 0; i -= 1) { if (!emph.includes(picked[i].muscleGroup) && per[picked[i].muscleGroup] > 1) { drop = i; break; } }
      if (drop < 0) break;
      picked.splice(drop, 1);
    }
  }
  // Each targeted group's anchor lift (see ANCHOR_EXERCISES) outranks
  // everything else — that's what "defaults to starting with X" means —
  // then barbell compounds, then other compounds, then isolation.
  const anchorNames = new Set(
    muscleGroups.map((g) => ANCHOR_EXERCISES[g]?.(gender)).filter(Boolean)
  );
  const tier = (ex) => (anchorNames.has(ex.name) ? 4 : LEGS_BUNDLE.includes(ex.muscleGroup) && SQUAT_PATTERN.test(ex.name) ? 3 : ex.equipment === 'barbell' ? 2 : isCompound(ex.name) ? 1 : 0);
  // A muscle area's lifts stay together (legs, then back, and so on in the order picked), big lifts before single-joint work
  // inside each area, and calves / core finishers at the very end.
  const areaOf = (g) => (LEGS_BUNDLE.includes(g) ? 'Legs' : ARMS_BUNDLE.includes(g) ? 'Arms' : g);
  const areaOrder = []; muscleGroups.forEach((g) => { const a2 = areaOf(g); if (!areaOrder.includes(a2)) areaOrder.push(a2); });
  // Grip is freshest at the start: a heavy squat still leads a leg day, then deadlifts (conventional, sumo, trap bar, cleans),
  // then pull-ups and chin-ups, before everything else (Romanian deadlifts and rows stay with their muscle area).
  const gripRank = (ex) => (anchorNames.has(ex.name) && SQUAT_PATTERN.test(ex.name) ? 0 : /Deadlift/i.test(ex.name) && !/Romanian|Stiff|Single-Leg/i.test(ex.name) ? 1 : /Clean|Snatch/i.test(ex.name) ? 1 : /Pull-Up|Chin-Up/i.test(ex.name) && !/Assisted/i.test(ex.name) ? 2 : 3);
  const rank = (ex, i) => [FINISHERS.has(liftFamily(ex.name)) ? 1 : 0, gripRank(ex), Math.max(0, areaOrder.indexOf(areaOf(ex.muscleGroup))), -tier(ex), Math.max(0, muscleGroups.indexOf(ex.muscleGroup)), i];
  const byRank = (a, b) => { const x = rank(a.ex, a.i); const y = rank(b.ex, b.i); for (let k = 0; k < x.length; k += 1) if (x[k] !== y[k]) return x[k] - y[k]; return 0; };
  const ordered = picked
    .map((ex, i) => ({ ex, i }))
    .sort(byRank)
    .map(({ ex }) => ex);
  // A 10-exercise session runs too long — 6 keeps the heaviest/most
  // important lifts (already sorted to the front) and trims the rest.
  // Every muscle that was picked keeps its best lift, so a crowded day (chest, back, legs, shoulders and arms) can't
  // trim biceps or shoulders out entirely; the remaining spots go to the highest-ranked lifts.
  const firstOf = new Set();
  const reserved = new Set();
  ordered.forEach((ex) => { if (!firstOf.has(ex.muscleGroup)) { firstOf.add(ex.muscleGroup); reserved.add(ex); } });
  let spare = Math.max(0, capMax - Math.min(reserved.size, capMax));
  const capped = ordered.filter((ex) => {
    if (reserved.has(ex)) return true;
    if (spare > 0) { spare -= 1; return true; }
    return false;
  }).slice(0, Math.max(capMax, Math.min(reserved.size, capMax)));
  const withSquat = ensureSquatVariation(capped, muscleGroups, style, location, recentNames, exclude);
  const withAnchors = ensureAnchors(withSquat, muscleGroups, gender, style, location, recentNames, exclude);
  // Safety net: if a helper added the regular lift after its single-leg twin was picked, drop the single-leg one.
  const clean = withAnchors.filter((ex, _i, arr) => !(UNI_RE.test(ex.name) && uniClash(ex.name, arr.map((x) => x.name))));
  const finalList = clean
    .map((ex, i) => ({ ex, i }))
    .sort(byRank)
    .map(({ ex }) => ex);
  // Hypertrophy days aren't 8-12 all the way down: the first big lift runs heavier (6-8), the other big lifts alternate 8-10 and 10-12, and
  // single-joint work lighter and higher (12-15), the same spread the programs use. Compounds stay inside NSCA's 6-12.
  if (style !== 'Hypertrophy') return finalList;
  const bigRanges = ['6-8', '8-10', '10-12'];
  let big = 0;
  return finalList.map((ex) => {
    if (holdReps(ex)) return ex;
    if (isCompound(ex.name)) { const reps = big === 0 ? bigRanges[0] : bigRanges[1 + ((big - 1) % 2)]; big += 1; return { ...ex, reps }; }
    return { ...ex, reps: '12-15' };
  });
}

function parseRepRange(repsStr) {
  const match = String(repsStr).match(/(\d+)\s*-\s*(\d+)/);
  if (!match) return [null, null];
  return [Number(match[1]), Number(match[2])];
}

// A simple, style-aware progression rule, not a real algorithm: hit the
// top of your rep range → nudge weight up next time; miss the bottom →
// back off or hold; land in range → repeat the same weight for another
// clean set before adding load. Bigger, multi-joint lifts get a bigger
// jump than isolation/curl-type movements, and Power sessions push
// harder per jump than Endurance ones. `daysSince` (time since that last
// logged set) scales the jump further — a long layoff backs the
// suggestion off toward "match last time" rather than pushing more load
// on stale form, while a same-week repeat progresses at full strength.
export function suggestNextWeight(exercise, lastSet, style, daysSince = null) {
  if (!lastSet || lastSet.weight == null || lastSet.reps == null) return null;
  const [lo, hi] = parseRepRange(exercise.reps);
  // Compound barbell-type lifts jump by a real plate increment (5 lb a
  // side); isolation/dumbbell work jumps smaller — but either way, the
  // final number always lands on a multiple of 5. Rounding only the
  // increment (not the result) let fractional weights compound over
  // time into odd suggestions like 77.5 lb.
  const baseIncrement = isCompound(exercise.name) ? 10 : 5;
  const styleMultiplier = STYLE_CONFIG[style]?.incrementMultiplier ?? 1;
  const roundToFive = (n) => Math.round(n / 5) * 5;

  // Been away a while — don't push added load onto detrained form.
  const longLayoff = daysSince != null && daysSince > 21;
  const increment = Math.max(5, roundToFive(baseIncrement * styleMultiplier * (longLayoff ? 0.5 : 1)));
  const lastWeight = roundToFive(lastSet.weight);

  // Today's rep target is far from what last time's set was (a heavy day after a light one, or the reverse):
  // work out about what weight fits the new reps from last time's set (Epley estimate of a one-rep max).
  const fixed = Number(String(exercise.reps).match(/^\s*(\d+)\s*$/)?.[1]) || null; // a fixed target like "5"
  const tLo = lo ?? fixed;
  const tHi = hi ?? fixed;
  const far = tHi != null && lastSet.reps > 0 && lastSet.reps <= 20 && (lastSet.reps > tHi + 2 || lastSet.reps < tLo - 1);
  if (far && !longLayoff && lastSet.weight > 0 && !lastSet.isBodyweight) {
    const oneRm = lastSet.weight * (1 + lastSet.reps / 30);
    const fit = Math.max(0, roundToFive(oneRm / (1 + (tLo + tHi) / 2 / 30)));
    if (fit > 0 && fit !== lastWeight) return { weight: fit, note: `Fits ${tLo === tHi ? tLo : `${tLo}-${tHi}`} reps (from ${lastSet.weight}×${lastSet.reps} last time)` };
  }

  if (hi == null) return { weight: lastWeight, note: 'Match last time' };

  if (longLayoff) {
    return {
      weight: lastWeight,
      note: `It's been ${daysSince} days — start back at your last weight and see how it feels`,
    };
  }
  if (lastSet.reps >= hi) {
    return { weight: lastWeight + increment, note: `Hit ${lastSet.reps} last time — try +${increment} lb` };
  }
  if (lastSet.reps < lo) {
    return { weight: Math.max(0, lastWeight - increment), note: `Came up short last time — try -${increment} lb` };
  }
  return { weight: lastWeight, note: 'In range — repeat this weight for one more clean set' };
}

// A handful of dynamic (movement-based, not static-hold) drills per
// muscle group, to raise tissue temperature and rehearse the day's
// movement patterns before the first working set — not the same as the
// static FLEXIBILITY_LIBRARY stretches, which are for after/during.
// One short line per drill, shown from the (i) on a warm-up row.
export const DRILL_INFO = {
  'Heel Scoops': 'Walk forward and, with each step, flick the heel up and back toward your glute, then scoop it forward into the next stride. Warms up quads and hips. Stay tall.',
  'Arm Circles': 'Stand tall with arms out to the sides. Make small circles that grow bigger, then switch direction. Keep shoulders down, away from your ears.',
  'Band Pull-Aparts': 'Hold a light band at chest height with straight arms. Pull it apart by squeezing your shoulder blades together, then return slowly.',
  'Scapular Push-Ups': 'In a plank with straight arms, let your chest sink between your shoulder blades, then push the floor away. Only the shoulder blades move.',
  'Scapular Pulls': 'Hang from a bar with straight arms. Pull your shoulder blades down and together to lift slightly, then relax back. Arms stay straight.',
  'Cat-Cow': 'On hands and knees, round your back up like a cat, then let your belly drop and lift your chest. Move slowly with your breath.',
  'Shoulder Rolls': 'Roll your shoulders up, back and down in big slow circles. Do some backward and some forward.',
  'Downward Dog to Cobra': 'From a hips-high downward dog, sweep your chest forward and down, then lift into a gentle cobra. Flow back and repeat.',
  'Leg Swings': 'Hold something steady and swing one leg forward and back, then side to side. Start small and let the swing grow. Switch legs.',
  'Walking Lunges': 'Step forward into a lunge, lowering your back knee toward the floor, then step through into the next one. Keep your chest up.',
  'Bodyweight Squats': 'Feet shoulder-width apart. Sit your hips back and down, keep your chest up, then stand tall. Heels stay down.',
  "World's Greatest Stretch": 'Step into a deep lunge, set both hands inside your front foot, then rotate and reach one arm to the sky. Switch sides.',
  'Glute Bridges': 'Lie on your back, knees bent. Press through your heels to lift your hips, squeeze your glutes at the top, then lower with control.',
  'Fire Hydrants': 'On hands and knees, lift one knee out to the side like a dog at a hydrant, keeping your hips level. Switch sides.',
  'Torso Twists': 'Stand with feet apart and arms bent. Rotate your torso side to side with control, letting your hips follow a little.',
  'Bird Dogs': 'On hands and knees, reach one arm forward and the opposite leg back. Keep your back flat and hips level, then switch.',
};

export const DYNAMIC_WARMUP_LIBRARY = {
  Chest: ['Arm Circles', 'Band Pull-Aparts', 'Scapular Push-Ups'],
  Back: ['Band Pull-Aparts', 'Scapular Pulls', 'Cat-Cow'],
  Shoulders: ['Arm Circles', 'Band Pull-Aparts', 'Shoulder Rolls'],
  Biceps: ['Arm Circles', 'Band Pull-Aparts'],
  Triceps: ['Arm Circles', "Downward Dog to Cobra"],
  Legs: ['Heel Scoops', 'Leg Swings', 'Walking Lunges', 'Bodyweight Squats'],
  Quadriceps: ['Heel Scoops', 'Leg Swings', 'Bodyweight Squats', "World's Greatest Stretch"],
  Hamstrings: ['Leg Swings', "World's Greatest Stretch", 'Walking Lunges'],
  Glutes: ['Glute Bridges', 'Fire Hydrants', 'Walking Lunges'],
  Core: ['Cat-Cow', 'Torso Twists', 'Bird Dogs'],
};

// Picks 2-3 distinct drills covering the targeted muscle groups, in
// group order, rather than every group's own full set — a leg day
// doesn't need six different drills, just enough to get moving.
// Drills that load a sore joint or muscle are left out of the warm-up (the id is a BODY_AREAS or MUSCLE_AREAS id).
const SQUAT_DRILLS = ['Bodyweight Squats', 'Walking Lunges'];
const WARMUP_AVOID = {
  knees: SQUAT_DRILLS,
  hips: [...SQUAT_DRILLS, 'Fire Hydrants', 'Glute Bridges', "World's Greatest Stretch"],
  lower_back: ['Torso Twists', 'Bodyweight Squats'],
  shoulders: ['Arm Circles', 'Scapular Push-Ups', 'Downward Dog to Cobra'],
  elbows: ['Scapular Push-Ups', 'Downward Dog to Cobra'],
  m_quads: [...SQUAT_DRILLS, 'Heel Scoops'],
  m_glutes: [...SQUAT_DRILLS, 'Fire Hydrants', 'Glute Bridges', "World's Greatest Stretch"],
  m_hamstrings: [...SQUAT_DRILLS, 'Heel Scoops', 'Leg Swings', "World's Greatest Stretch", 'Glute Bridges'],
  m_calves: ['Walking Lunges'],
  m_core: ['Torso Twists', 'Bird Dogs'],
  m_chest: ['Scapular Push-Ups'],
};
const GENTLE_DRILLS = ['Cat-Cow', 'Shoulder Rolls', 'Arm Circles', 'Band Pull-Aparts', 'Scapular Pulls'];
export function generateDynamicWarmup(muscleGroups, avoidAreas = []) {
  const avoid = new Set(avoidAreas.flatMap((id) => WARMUP_AVOID[id] || []));
  const drills = [];
  for (const group of muscleGroups) {
    for (const name of DYNAMIC_WARMUP_LIBRARY[group] || []) {
      if (avoid.has(name)) continue;
      if (!drills.includes(name)) drills.push(name);
      if (drills.length >= 3) return drills;
    }
  }
  // Not enough left after skipping the sore ones: top up with easy drills that don't load them.
  for (const name of GENTLE_DRILLS) {
    if (drills.length >= 3) break;
    if (!avoid.has(name) && !drills.includes(name) && (drills.length > 0 || avoidAreas.length > 0)) drills.push(name);
  }
  return drills.slice(0, 3);
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Short, readable session title: collapses a full region or bundle back
// into its name, so "Whole Body" doesn't read as eleven muscle groups.
export function workoutTitle(muscleGroups = [], activities = []) {
  let rest = [...muscleGroups];
  const names = [];
  const take = (name, group) => {
    if (group.every((g) => rest.includes(g))) { names.push(name); rest = rest.filter((g) => !group.includes(g)); }
  };
  take('Whole Body', BODY_REGION_GROUPS['Whole Body']);
  take('Upper Body', BODY_REGION_GROUPS['Upper Body']);
  take('Lower Body', BODY_REGION_GROUPS['Lower Body']);
  take('Legs', LEGS_BUNDLE);
  take('Arms', ARMS_BUNDLE);
  return [...names, ...rest, ...activities].join(' + ') || 'Workout';
}

export function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

// "Anything sore or not feeling right?" before a suggested lifting workout. Each area lists the kinds of
// movement that load it hardest; those exercises are left out of the suggestion for that day.
export const BODY_AREAS = [
  { id: 'neck', label: 'Neck' },
  { id: 'shoulders', label: 'Shoulders' },
  { id: 'elbows', label: 'Elbows / wrists' },
  { id: 'upper_back', label: 'Upper Back' },
  { id: 'lower_back', label: 'Lower Back' },
  { id: 'hips', label: 'Hips' },
  { id: 'knees', label: 'Knees' },
  { id: 'ankles', label: 'Ankles / feet' },
];
const AREA_AVOID = {
  neck: /Shrug|Overhead|Pull-Ups|Chin-Ups|Upright|Face Pull/i,
  shoulders: /Overhead|Push Press|Snatch|Shoulder Press|Military|Arnold|Incline.*Press|Decline.*Press|Landmine|Dips|Pike|Handstand|Raise|Upright|Pull-Ups|Chin-Ups|Pullover|Fly/i,
  elbows: /(Barbell|Dumbbell|Hammer|Cable|Preacher|Concentration|EZ) Curl|Pushdown|Tricep|Skull|Dips|Push-Up|Close-Grip|Kickback|Pull-Ups|Chin-Ups/i,
  upper_back: /Row|Pull-Ups|Chin-Ups|Pulldown|Pullover|Shrug|Face Pull|Rear Delt|Reverse Fly/i,
  lower_back: /Deadlift|Clean|Snatch|Good Morning|Barbell Row|Bent|Back Squat|Front Squat|Goblet Squat|Back Extension|Hyperextension|Romanian|Overhead Press|Arnold|Seated Cable Row|Hanging Leg|Russian Twist|Ab Wheel|Bulgarian|Walking Lunges/i,
  hips: /Squat|Lunge|Step-Up|Hip Thrust|Deadlift|Abduction|Glute/i,
  knees: /Squat|Wall Sit|Lunge|Step-Up|Leg Press|Leg Extension|Jump|Nordic|Sissy/i,
  ankles: /Jump|Lunge|Step-Up|Calf|Skip|Sprint|Box|Bulgarian|Handstand/i,
};
// Muscles too sore to train today (as opposed to joints): everything listed under that muscle group is left out, plus the big
// lifts that lean on it from another group (a deadlift works glutes and hamstrings but is filed under Back).
export const MUSCLE_AREAS = [
  { id: 'm_chest', label: 'Chest', groups: ['Chest'], also: /Bench|Push-Up|Dips|Fly|Pec|Chest/i },
  { id: 'm_quads', label: 'Quads', groups: ['Quadriceps'], also: /Squat|Leg Press|Leg Extension|Lunge|Step-Up|Hack|Wall Sit|Sissy/i },
  { id: 'm_hamstrings', label: 'Hamstrings', groups: ['Hamstrings'], also: /Deadlift|Romanian|Good Morning|Leg Curl|Nordic|Hip Thrust|Back Extension|Glute-Ham/i },
  { id: 'm_glutes', label: 'Glutes', groups: ['Glutes'], also: /Squat|Deadlift|Lunge|Step-Up|Hip Thrust|Glute|Romanian|Good Morning|Leg Press|Bridge|Kickback|Abduction/i },
  { id: 'm_calves', label: 'Calves', groups: [], also: /Calf|Jump|Skip|Sprint/i },
  { id: 'm_biceps', label: 'Biceps', groups: ['Biceps'], also: /Curl|Chin-Up|Pull-Up|Row|Pulldown/i },
  { id: 'm_triceps', label: 'Triceps', groups: ['Triceps'], also: /Tricep|Skull|Pushdown|Dips|Close-Grip|Bench|Push-Up|Overhead Press|Kickback/i },
  { id: 'm_core', label: 'Core', groups: ['Core'], also: /Plank|Crunch|Leg Raise|Russian|Ab Wheel|Wood ?chop|Sit-Up|Hanging/i },
];
export const areaLabel = (id) => (BODY_AREAS.find((a) => a.id === id) || MUSCLE_AREAS.find((a) => a.id === id) || {}).label;
export function avoidForAreas(areaIds = []) {
  const res = areaIds.map((id) => AREA_AVOID[id]).filter(Boolean);
  const muscles = areaIds.map((id) => MUSCLE_AREAS.find((m) => m.id === id)).filter(Boolean);
  if (res.length === 0 && muscles.length === 0) return [];
  const names = new Set();
  Object.entries(EXERCISE_LIBRARY).forEach(([g, list]) => list.forEach((e) => {
    if (res.some((re) => re.test(e.name))) names.add(e.name);
    // "Also" names only count for the lifts that really are that movement, not every exercise in an unrelated group.
    if (muscles.some((m) => m.groups.includes(g) || (m.also.test(e.name) && !(m.id === 'm_chest' && /Tricep|Shoulder/.test(e.name))))) names.add(e.name);
  }));
  return [...names];
}

// Shorten a long workout title ("Chest + Back + Legs + Core") to its first two items and a +N, keeping the order the
// muscles were chosen in (the ones that were prioritized come first).
export function shortWorkoutTitle(title) {
  const items = String(title || '').split(' + ');
  return items.length > 2 ? `${items[0]} + ${items[1]} +${items.length - 2}` : String(title || '');
}

// Foam rolling lives under Flexibility. Picking one of the three regions builds a short roll-through (slow passes,
// pausing on tender spots); with Clean slate it is just a timed Foam Rolling entry.
const ROLLS = {
  upperBack: { name: 'Foam Roll: Upper Back', muscleGroup: 'Back', sets: 1, reps: '30-60s' },
  lats: { name: 'Foam Roll: Lats', muscleGroup: 'Back', sets: 1, reps: '30-60s per side' },
  pecs: { name: 'Foam Roll: Chest', muscleGroup: 'Chest', sets: 1, reps: '30-60s per side' },
  rearShoulder: { name: 'Foam Roll: Rear Shoulder', muscleGroup: 'Shoulders', sets: 1, reps: '30-45s per side' },
  calves: { name: 'Foam Roll: Calves', muscleGroup: 'Legs', sets: 1, reps: '30-60s per side' },
  hamstrings: { name: 'Foam Roll: Hamstrings', muscleGroup: 'Hamstrings', sets: 1, reps: '30-60s per side' },
  quads: { name: 'Foam Roll: Quads', muscleGroup: 'Quadriceps', sets: 1, reps: '30-60s per side' },
  glutes: { name: 'Foam Roll: Glutes', muscleGroup: 'Glutes', sets: 1, reps: '30-60s per side' },
  lowerBack: { name: 'Foam Roll: Lower Back', muscleGroup: 'Back', sets: 1, reps: '30-45s' },
  itBand: { name: 'Foam Roll: Outer Thigh', muscleGroup: 'Legs', sets: 1, reps: '30-45s per side' },
  adductors: { name: 'Foam Roll: Inner Thigh', muscleGroup: 'Legs', sets: 1, reps: '30-45s per side' },
};
const FOAM_PLANS = {
  'Foam Roll: Upper Body': ['upperBack', 'lats', 'pecs', 'rearShoulder'],
  'Foam Roll: Lower Body': ['calves', 'hamstrings', 'quads', 'itBand', 'adductors', 'glutes', 'lowerBack'],
  'Foam Roll: Full Body': ['calves', 'hamstrings', 'quads', 'glutes', 'lowerBack', 'upperBack', 'lats', 'pecs'],
};
export const isFoamRegion = (name) => Object.prototype.hasOwnProperty.call(FOAM_PLANS, name);
// Rolls in a sensible order (feet up the body), skipping any already in the list.
export function generateFoamRollPlan(regionName, used = new Set()) {
  return (FOAM_PLANS[regionName] || []).map((k) => ROLLS[k]).filter((r) => !used.has(r.name)).map((r) => { used.add(r.name); return { ...r, type: 'flexibility', supersetId: null }; });
}

// Typed names match the library however they are spelled: case, hyphens, spaces and plurals don't matter
// ("plate loaded row", "Plate-Loaded Row" and "plate-loaded rows" are the same lift), and foam rolls match in
// any word order ("quads foam roll", "foam rolling quads", "Foam Roll: Quads").
const wordKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
  .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)).join('').replace(/\s+/g, '');
const ROLL_ALIASES = { itband: 'Outer Thigh', adductor: 'Inner Thigh', pec: 'Chest', pecs: 'Chest', hammy: 'Hamstrings', calf: 'Calves', thoracic: 'Upper Back', trap: 'Upper Back', lat: 'Lats' };
export function findKnownMove(typed, preferGroup = null) {
  const raw = String(typed || '').trim();
  if (!raw) return null;
  const foam = /foam\s*roll(?:er|ing|s)?/i;
  if (foam.test(raw)) {
    const rest = raw.replace(new RegExp(foam.source, 'ig'), ' ').replace(/[:()]/g, ' ').trim();
    if (!rest) return null;
    const alias = ROLL_ALIASES[wordKey(rest)];
    const want = wordKey(alias || rest);
    const hit = Object.values(ROLLS).find((r) => wordKey(r.name.replace('Foam Roll:', '')) === want);
    return hit ? { ...hit, kind: 'roll' } : null;
  }
  const key = wordKey(raw);
  for (const [g, list] of Object.entries(FLEXIBILITY_LIBRARY)) {
    const hit = list.find((e) => wordKey(e.name) === key);
    if (hit) return { ...hit, muscleGroup: g, kind: 'stretch' };
  }
  const groups = [...(preferGroup && EXERCISE_LIBRARY[preferGroup] ? [preferGroup] : []), ...Object.keys(EXERCISE_LIBRARY)];
  for (const g of groups) {
    const hit = (EXERCISE_LIBRARY[g] || []).find((e) => wordKey(e.name) === key);
    if (hit) return { ...hit, muscleGroup: g, kind: 'lift' };
  }
  return null;
}


// Looser matching while someone types an exercise name: "squats", "db press", "rdl" or "pullup" offer the closest library moves
// so they never start from scratch. Scores shared words (plurals, short forms and starts of words count), then the movement family.
const NAME_ALIASES = { db: 'dumbbell', dbs: 'dumbbell', bb: 'barbell', kb: 'kettlebell', ohp: 'overhead press', rdl: 'romanian deadlift', sldl: 'single leg romanian deadlift', pullup: 'pull ups', pullups: 'pull ups', chinup: 'chin up', chinups: 'chin up', pushup: 'push ups', pushups: 'push ups', lat: 'lat', abs: 'crunch', quads: 'quadriceps', hams: 'hamstring', tri: 'tricep', bi: 'bicep', delt: 'shoulder', delts: 'shoulder' };
const nameTokens = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
  .flatMap((w) => (NAME_ALIASES[w] ? NAME_ALIASES[w].split(' ') : [w]))
  .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
export function similarMoves(typed, { group = null, location = null, kinds = ['lift'], limit = 5, exclude = [] } = {}) {
  const q = nameTokens(typed);
  if (q.join('').length < 2) return [];
  const pool = [];
  if (kinds.includes('lift')) {
    const groups = Object.keys(EXERCISE_LIBRARY);
    groups.forEach((g) => filterByLocation(EXERCISE_LIBRARY[g] || [], location).forEach((e) => pool.push({ ...e, muscleGroup: g, kind: 'lift' })));
  }
  if (kinds.includes('stretch')) Object.entries(FLEXIBILITY_LIBRARY).forEach(([g, list]) => list.forEach((e) => pool.push({ ...e, muscleGroup: g, kind: 'stretch' })));
  const anchors = new Set(Object.values(ANCHOR_EXERCISES).map((f) => f('Male')));
  const qFam = liftFamily(String(typed));
  const seen = new Set();
  const scored = [];
  pool.forEach((e) => {
    if (exclude.includes(e.name) || seen.has(e.name)) return;
    seen.add(e.name);
    const t = nameTokens(e.name);
    let hits = 0;
    q.forEach((w) => { if (t.some((x) => x === w || ((w.length >= 3 || (q.length === 1 && w.length >= 2)) && x.startsWith(w)) || (x.length >= 4 && w.startsWith(x)))) hits += 1; });
    const fam = qFam && liftFamily(e.name) === qFam ? 1 : 0;
    if (hits === 0 && !fam) return;
    // all typed words found beats a partial match; a same-family lift is a softer match; a shorter name is the plainer move
    const score = (hits / q.length) * 10 + fam * 3 + (hits === q.length ? 3 : 0) - t.length * 0.2 + (group && e.muscleGroup === group ? 0.5 : 0) + (anchors.has(e.name) ? 2.5 : 0);
    scored.push({ e, score });
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map(({ e }) => e);
}

// How-to for each roll, shown from the (i) on a roll's card. Short on purpose: set up, move, what to watch.
export const ROLL_GUIDES = {
  'Foam Roll: Upper Back': { setup: 'Lie on your back with the roller across your upper back, just under your shoulder blades. Cross your arms over your chest or hold your head, and lift your hips.', move: 'Use your feet to roll slowly up toward your shoulders, a few inches at a time.', watch: 'Stay above your low back and keep your chin tucked. Skip your neck.' },
  'Foam Roll: Lats': { setup: 'Lie on your side with the roller under your armpit area and your bottom arm reaching overhead.', move: 'Roll slowly between your armpit and the middle of your ribs, turning a little toward your chest and back.', watch: 'Keep it moderate. This spot is often tender.' },
  'Foam Roll: Chest': { setup: 'Lie face down with the roller under the front of one shoulder and that arm out to the side, palm down.', move: 'Roll very slightly up and down, and turn your body a little to find tight spots.', watch: 'Stay on the muscle, not the collarbone or shoulder joint.' },
  'Foam Roll: Rear Shoulder': { setup: 'Lie on your side with the roller behind your shoulder, arm hugged across your chest.', move: 'Make small rolls along the back of the shoulder and shoulder blade edge.', watch: 'Small, gentle movements. Avoid pressing on the joint itself.' },
  'Foam Roll: Calves': { setup: 'Sit with the roller under your calves, hands behind you, and lift your hips. Cross the other leg on top for more pressure.', move: 'Roll from just above your ankle to just below your knee. Turn your toes in and out to reach every side.', watch: 'Skip the back of the knee and the Achilles tendon.' },
  'Foam Roll: Hamstrings': { setup: 'Sit with the roller under your thighs, hands behind you, and lift your hips. Cross legs for more pressure.', move: 'Roll from just above your knee up toward your sit bones.', watch: 'Stay off the back of the knee and the bony part under your butt.' },
  'Foam Roll: Quads': { setup: 'Lie face down on your forearms with the roller under your thighs, like a plank.', move: 'Roll from just above your knee up to the top of your thigh. Turn slightly in and out to catch the sides.', watch: 'Stay off the kneecap and the hip bone. Ease up if the area near your knee is sore.' },
  'Foam Roll: Outer Thigh': { setup: 'Lie on your side with the roller under the side of your thigh. Put your top foot on the floor in front for support.', move: 'Roll from your hip down to just above your knee, using your arms and top foot to control pressure.', watch: 'This one is tender. Use light pressure and stay off the knee.' },
  'Foam Roll: Inner Thigh': { setup: 'Lie face down with one leg bent out to the side and the roller along your inner thigh.', move: 'Roll gently from just above the knee toward the groin and back.', watch: 'Stay off the groin and knee. Keep pressure light.' },
  'Foam Roll: Lower Back': { setup: 'Lie on your back with the roller across your lower back, just above your hips, knees bent and hands crossed on your chest.', move: 'Lift your hips slightly and rock a few inches up and down, using your feet to control the pressure.', watch: 'Keep the pressure light and your core braced. Stop if you feel pinching or nerve-like pain. Rolling your glutes and hips often eases low back tightness more safely.' },
  'Foam Roll: Glutes': { setup: 'Sit on the roller with one ankle crossed over the opposite knee. Lean toward the crossed-leg side.', move: 'Roll in small lengths across the glute, from the top of the hip to the sit bone.', watch: 'Keep your low back relaxed and skip the tailbone.' },
};
export const ROLL_RULES = [
  'Roll slowly, about an inch per second, and breathe.',
  'When you find a tender spot, pause on it for 20 to 30 seconds.',
  'Mild to moderate discomfort is normal. Sharp pain, numbness or tingling means stop.',
  'Skip joints, your low back, your neck and any bruised or injured area.',
];

// Grip / handle / bar choices for exercises where it matters. Stored on each logged set (its `distance` column,
// which resistance sets don't otherwise use), so the weights and "Last" still follow the exercise as a whole.
// `perSet` exercises (Pull-Ups) pick a variation for every set; the others pick once and keep it for the workout.
const GRIPS = ['Wide', 'Neutral', 'Close'];
export const VARIATIONS = {
  'Lat Pulldown': { label: 'Grip', options: [...GRIPS, 'Underhand'] },
  'Pull-Ups': { label: 'Grip', options: GRIPS, perSet: true },
  'Chin-Up (underhand)': { label: 'Grip', options: GRIPS },
  'Barbell Row': { label: 'Grip', options: ['Overhand', 'Underhand', 'Neutral'] },
  'Seated Cable Row': { label: 'Grip', options: ['Overhand', 'Underhand', 'Neutral'] },
  'Barbell Curl': { label: 'Grip or Bar', options: ['Standard', 'Wide', 'Close', 'Reverse', 'EZ Bar'] },
  'Cable Curl': { label: 'Grip or Bar', options: ['Standard', 'Wide', 'Close', 'Reverse', 'EZ Bar'] },
  'Preacher Curl': { label: 'Grip or Bar', options: ['Standard', 'Wide', 'Close', 'Reverse', 'EZ Bar'] },
  'Tricep Pushdown': { label: 'Handle', options: ['Straight Bar', 'EZ Bar', 'Rope', 'Split Rope', 'Single Split Rope', 'V-Bar', 'Single Arm'] },
  'Overhead Tricep Extension': { label: 'Handle', options: ['Dumbbell', 'EZ Bar', 'Rope', 'Split Rope', 'Single Split Rope', 'Straight Bar', 'Single Arm'] },
  'Skull Crusher': { label: 'Bar', options: ['EZ Bar', 'Straight Bar', 'Dumbbells'] },
  // Squat styles: bar position (high, low, Zercher in the elbows) and stance (wide, narrow, cannonball = heels raised and narrow, very deep).
  'Barbell Back Squat': { label: 'Style', options: ['High Bar', 'Low Bar', 'Zercher', 'Wide Stance', 'Narrow Stance', 'Cannonball'] },
  'Front Squat': { label: 'Stance', options: ['Standard', 'Wide', 'Narrow', 'Cannonball'] },
  'Goblet Squat': { label: 'Stance', options: ['Standard', 'Wide', 'Narrow', 'Cannonball'] },
  'Smith Machine Squat': { label: 'Stance', options: ['Standard', 'Wide', 'Narrow', 'Cannonball'] },
  // Lunges and the bodyweight squat can be loaded however the lifter likes; the choice changes the weight tools
  // (a barbell has its 45 lb bar, a Smith bar takes plates, dumbbells get a warm-up set) and keeps its own history.
  'Walking Lunges': { label: 'Equipment', options: ['Bodyweight', 'Dumbbells', 'Barbell', 'Zercher', 'Smith Machine'] },
  'Reverse Lunges': { label: 'Equipment', options: ['Bodyweight', 'Dumbbells', 'Barbell', 'Zercher', 'Smith Machine'] },
  'Bulgarian Split Squat': { label: 'Equipment', options: ['Bodyweight', 'Dumbbells', 'Barbell', 'Zercher', 'Smith Machine'] },
  'Bodyweight Squat': { label: 'Equipment', options: ['Bodyweight', 'Dumbbells', 'Barbell', 'Smith Machine'] },
  // Raises can be done with whatever is handy; each kind keeps its own Last / Try weight.
  'Front Raise': { label: 'Equipment', options: ['Dumbbells', 'Barbell', 'EZ Bar', 'Plate', 'Cable'] },
  'Lateral Raise': { label: 'Equipment', options: ['Dumbbells', 'Cable', 'Machine'] },
  // Calf raises: standing or seated, one leg or two, and whatever load is handy; each keeps its own Last / Try.
  'Calf Raises': { label: 'Style', options: ['Bodyweight', 'Single Leg', 'Dumbbells', 'Machine', 'Smith Machine', 'Seated', 'Leg Press'] },
};
export const variationFor = (name) => VARIATIONS[name] || null;

// A first lifting session keeps to simple, forgiving moves: no barbell lifts, dips, hangs or other technical exercises.
const BEGINNER_AVOID = /Barbell|Deadlift|Front Squat|Dips|Pull-Ups|Chin-Up|Handstand|Pike|Nordic|Skull|Bulgarian|Arnold|Ab Wheel|Hanging|Walking Lunges|Step-Up|Pullover|Overhead Press|Close-Grip|Diamond|Deficit|Fly|Incline/i;
export function beginnerAvoid() {
  const names = new Set();
  Object.values(EXERCISE_LIBRARY).forEach((list) => list.forEach((e) => { if (BEGINNER_AVOID.test(e.name)) names.add(e.name); }));
  return [...names];
}
// The "New to lifting? Start here" session, shaped like a program session so Move builds it the same way.
export const STARTER_SESSION = {
  id: 'starter', kind: 'resistance', name: 'Full Body', shortName: 'Full Body', groups: ['Chest', 'Back', 'Legs', 'Shoulders', 'Core'], style: 'Hypertrophy', label: '',
  presc: { sets: 2, reps: '10-12', rpe: '6', rest: '60-90 sec' }, acc: null, exercises: 5, mainCount: 0, phase: 'Build', starter: true,
};

// Rolls for the muscles someone picked (Legs means the whole lower body), in a sensible feet-to-head order, at most 8.
const FOAM_ORDER = ['calves', 'hamstrings', 'quads', 'itBand', 'adductors', 'glutes', 'lowerBack', 'upperBack', 'lats', 'pecs', 'rearShoulder'];
const FOAM_GROUPS = {
  calves: ['Legs'], hamstrings: ['Hamstrings', 'Legs'], quads: ['Quadriceps', 'Legs'], itBand: ['Quadriceps', 'Legs'], adductors: ['Quadriceps', 'Legs'],
  glutes: ['Glutes', 'Legs'], lowerBack: ['Back'], upperBack: ['Back'], lats: ['Back'], pecs: ['Chest'], rearShoulder: ['Shoulders'],
};
export function generateFoamRollsForGroups(groups, used = new Set()) {
  const wanted = new Set(groups);
  return FOAM_ORDER.filter((k) => FOAM_GROUPS[k].some((g) => wanted.has(g)))
    .map((k) => ROLLS[k])
    .filter((r) => !used.has(r.name))
    .slice(0, 9)
    .map((r) => { used.add(r.name); return { ...r, type: 'flexibility', supersetId: null }; });
}

// Old "Plate-Loaded X" lifts are now the same lift with a Plate-Loaded checkbox, so past sets are read under the base name
// (and tagged) and history carries over. Returns { name, plate: true } or null.
const PLATE_BASE = { 'Plate-Loaded Chest Press': 'Machine Chest Press', 'Plate-Loaded Row': 'Seated Cable Row' };
export function plateAlias(name) {
  const n = String(name || '');
  if (PLATE_BASE[n]) return { name: PLATE_BASE[n], plate: true };
  const m = n.match(/^Plate-Loaded (.+)$/);
  if (!m) return null;
  const guess = `Machine ${m[1]}`;
  const exists = Object.values(EXERCISE_LIBRARY).some((list) => list.some((e) => e.name === guess));
  return exists ? { name: guess, plate: true } : null;
}
