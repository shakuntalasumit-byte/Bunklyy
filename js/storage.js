import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// ==========================================
// 🚀 SUPABASE CONFIGURATION (PRODUCTION)
// ==========================================
const SUPABASE_URL = "https://pivcytiycqziiedxzajn.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBpdmN5dGl5Y3F6aWllZHh6YWpuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQwODkxNzksImV4cCI6MjA4OTY2NTE3OX0.JbkEJJoIsulloKW5BqbEAHN75VpyUsKefe1GHpmRbCc";
const SUPABASE_TABLE = 'subjects';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let sessionUser = null;
let localCache = [];

function generateId() {
  return window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : Date.now().toString();
}

async function refreshSubjects() {
  if (!supabase || !sessionUser) {
    localCache = [];
    return localCache;
  }

  try {
    const { data, error } = await supabase.from(SUPABASE_TABLE).select('*').eq('user_id', sessionUser.id);
    if (error) throw error;
    localCache = data || [];
    return localCache;
  } catch (err) {
    console.error("Supabase Sync Failed:", err.message);
    localCache = [];
    return localCache;
  }
}

async function init() {
  if (!supabase) throw new Error("Supabase not initialized");

  // 1. Get initial session
  const { data: { session } } = await supabase.auth.getSession();
  sessionUser = session?.user || null;

  // 2. Listen for auth changes
  supabase.auth.onAuthStateChange(async (_event, session) => {
    sessionUser = session?.user || null;
    if (sessionUser) {
      await refreshSubjects();
    } else {
      localCache = [];
    }
    window.dispatchEvent(new CustomEvent('canibunk:auth_state_changed', { detail: sessionUser }));
  });

  // 3. Load initial subjects IF user exists
  if (sessionUser) {
    await refreshSubjects();
  }
  return sessionUser;
}

function getSubjects() {
  return localCache;
}

async function saveSubject(subject) {
  if (!sessionUser) throw new Error("Auth required for save");
  
  if (!subject.id) subject.id = generateId();
  subject.updatedAt = new Date().toISOString();
  subject.user_id = sessionUser.id;

  localCache.push(subject);
  
  const { error } = await supabase.from(SUPABASE_TABLE).insert([subject]);
  if (error) throw error;
  
  return subject;
}

async function updateSubject(id, newSubjectData) {
  if (!sessionUser) throw new Error("Auth required for update");
  
  const index = localCache.findIndex(s => s.id === id);
  if (index === -1) return;

  const updatedSubject = { ...localCache[index], ...newSubjectData, id, updatedAt: new Date().toISOString() };
  localCache[index] = updatedSubject;
  
  const { error } = await supabase.from(SUPABASE_TABLE)
    .update(updatedSubject)
    .eq('id', id)
    .eq('user_id', sessionUser.id);
    
  if (error) throw error;
}

async function deleteSubject(id) {
  if (!sessionUser) throw new Error("Auth required for delete");
  
  localCache = localCache.filter(s => s.id !== id);
  const { error } = await supabase.from(SUPABASE_TABLE).delete().eq('id', id).eq('user_id', sessionUser.id);
  if (error) throw error;
}

async function upsertSubjectByName(name) {
  if (!name || !name.trim()) return null;
  if (!sessionUser) throw new Error("Auth required for upsert");

  const trimmed = name.trim();
  const existing = localCache.find(s => s.name.toLowerCase() === trimmed.toLowerCase());
  if (existing) return existing;

  const newSubject = { id: generateId(), name: trimmed, attended: 0, total: 0, updatedAt: new Date().toISOString(), user_id: sessionUser.id };
  localCache.push(newSubject);
  
  const { error } = await supabase.from(SUPABASE_TABLE).insert([newSubject]);
  if (error && !error.message.includes('duplicate')) throw error;
  
  return newSubject;
}

async function batchUpsertSubjects(names) {
  if (!names || names.length === 0 || !sessionUser) return 0;

  const validNames = names.map(n => (n || '').trim()).filter(n => n.length > 0);
  if (validNames.length === 0) return 0;

  let accessToken = SUPABASE_ANON_KEY;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) accessToken = session.access_token;
  } catch (e) {}

  const rows = validNames.map(name => ({
    id: generateId(),
    name,
    attended: 0,
    total: 0,
    updatedAt: new Date().toISOString(),
    user_id: sessionUser.id
  }));

  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_TABLE}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
        'apikey': SUPABASE_ANON_KEY,
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify(rows),
      signal: controller.signal
    });

    clearTimeout(abortTimer);

    if (!response.ok && response.status !== 409) {
      const err = await response.text();
      throw new Error(`Batch save failed: ${err}`);
    }

    rows.forEach(s => {
      if (!localCache.find(c => c.name.toLowerCase() === s.name.toLowerCase())) {
        localCache.push(s);
      }
    });

    return validNames.length;
  } catch (err) {
    clearTimeout(abortTimer);
    throw err;
  }
}

async function saveTimetableEntries(entries) {
  if (!sessionUser) return false;

  try {
    let accessToken = SUPABASE_ANON_KEY;
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) accessToken = session.access_token;

    // Delete existing
    await fetch(`${SUPABASE_URL}/rest/v1/timetable?user_id=eq.${sessionUser.id}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'apikey': SUPABASE_ANON_KEY
      }
    });

    const payload = entries.map(e => ({
      user_id: sessionUser.id,
      subject_name: e.subject_name,
      day_of_week: e.day_of_week
    }));

    if (payload.length === 0) return true;

    const response = await fetch(`${SUPABASE_URL}/rest/v1/timetable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
        'apikey': SUPABASE_ANON_KEY,
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify(payload)
    });

    return response.ok;
  } catch (err) {
    console.error('[Bunkly] Timetable save failed:', err.message);
    return false;
  }
}

async function getTodaysTimetable() {
  if (!sessionUser) return [];
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const todayStr = days[new Date().getDay()];
  
  try {
    const { data, error } = await supabase.from('timetable').select('subject_name').eq('user_id', sessionUser.id).ilike('day_of_week', todayStr);
    if (error) return [];
    return data || [];
  } catch (err) {
    return [];
  }
}

async function login(email, password) {
  if (!supabase) throw new Error("Not initialized");
  return supabase.auth.signInWithPassword({ email, password });
}

async function signup(email, password) {
  if (!supabase) throw new Error("Not initialized");
  return supabase.auth.signUp({ email, password });
}

async function logout() {
  if (!supabase) return;
  return supabase.auth.signOut();
}

function getSessionUser() {
  return sessionUser;
}

// --- Streak System ---
function getLocalDateStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getYesterdayStr() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getStreak() {
  return {
    streak_count: Math.max(0, parseInt(localStorage.getItem('canibunk_streak') || '0', 10)),
    last_active_date: localStorage.getItem('canibunk_last_active') || null
  };
}

async function updateStreak() {
  const today = getLocalDateStr();
  const yesterday = getYesterdayStr();
  const current = getStreak();

  if (current.last_active_date === today) return current;

  let newCount = current.last_active_date === yesterday ? current.streak_count + 1 : 1;
  localStorage.setItem('canibunk_streak', String(newCount));
  localStorage.setItem('canibunk_last_active', today);

  if (sessionUser) {
    supabase.from('user_streaks').upsert(
      { user_id: sessionUser.id, streak_count: newCount, last_active_date: today },
      { onConflict: 'user_id' }
    ).catch(e => console.warn('Streak sync error:', e.message));
  }

  return { streak_count: newCount, last_active_date: today };
}

async function loadStreakFromSupabase() {
  if (!sessionUser) return;
  try {
    const { data } = await supabase.from('user_streaks').select('streak_count, last_active_date').eq('user_id', sessionUser.id).single();
    if (data) {
      localStorage.setItem('canibunk_streak', String(Math.max(0, data.streak_count)));
      localStorage.setItem('canibunk_last_active', data.last_active_date || '');
    }
  } catch (e) {}
}

async function getUser() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data?.user || null;
}


// --- Public API ---
export const AppStorage = {
  init,
  getSubjects,
  refreshSubjects,
  saveSubject,
  updateSubject,
  deleteSubject,
  upsertSubjectByName,
  batchUpsertSubjects,
  saveTimetableEntries,
  getTodaysTimetable,
  login,
  signup,
  logout,
  getSessionUser,
  getStreak,
  updateStreak,
  loadStreakFromSupabase,
  getUser
};
