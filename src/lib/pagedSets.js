import { supabase } from './supabaseClient';

// Supabase returns at most 1,000 rows per request, so a member with a lot of logged sets silently lost the newest ones
// (a walk logged today didn't count toward the goal). This reads every page, newest first, and returns { data, error }.
export async function fetchAllSets(userId, columns = '*') {
  const rows = [];
  for (let from = 0; from < 60000; from += 1000) {
    const r = await supabase.from('workout_sets').select(columns).eq('user_id', userId).order('created_at', { ascending: false }).range(from, from + 999);
    if (r.error) return { data: rows.length ? rows : null, error: rows.length ? null : r.error };
    rows.push(...(r.data || []));
    if ((r.data || []).length < 1000) break;
  }
  return { data: rows, error: null };
}
