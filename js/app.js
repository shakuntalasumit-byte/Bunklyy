console.log("FINAL BUILD V6");
import { AppStorage } from './storage.js';
import { AppUI } from './ui.js';

// --- Configuration & Constants ---
const REQUIRED_ATTENDANCE = 75;

// --- State ---
let isEditMode = false;
let currentEditId = null;

// --- Core App Logic ---

async function handleAuth(e) {
  e.preventDefault();
  const email = document.getElementById('auth-email').value;
  const password = document.getElementById('auth-password').value;
  const submitBtn = document.getElementById('auth-action-btn');
  const errorEl = document.getElementById('auth-error');
  const isSignup = submitBtn.textContent === 'Sign Up';

  submitBtn.disabled = true;
  submitBtn.textContent = isSignup ? 'Creating account...' : 'Logging in...';
  errorEl.style.display = 'none';

  try {
    const { error } = isSignup ? await AppStorage.signup(email, password) : await AppStorage.login(email, password);
    if (error) throw error;
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.style.display = 'block';
    submitBtn.disabled = false;
    submitBtn.textContent = isSignup ? 'Sign Up' : 'Login';
  }
}

async function handleLogout() {
  await AppStorage.logout();
  window.location.reload();
}

function updateRealtimePreview() {
  const attended = parseInt(document.getElementById('classes-attended').value) || 0;
  const total = parseInt(document.getElementById('total-classes').value) || 0;
  const previewDiv = document.getElementById('realtime-preview');
  const percentageDisplay = document.getElementById('live-percentage');
  
  if (total > 0) {
    const pct = ((attended / total) * 100).toFixed(2);
    percentageDisplay.textContent = `${pct}%`;
    previewDiv.style.display = 'block';
    
    percentageDisplay.className = 'live-percentage';
    if (pct >= 75) percentageDisplay.classList.add('text-green');
    else if (pct >= 60) percentageDisplay.classList.add('text-yellow');
    else percentageDisplay.classList.add('text-red');
  } else {
    previewDiv.style.display = 'none';
  }
}

async function handleFormSubmit(e) {
  e.preventDefault();
  AppUI.clearAllErrors(e.target);

  const name = document.getElementById('subject-name').value.trim();
  const attendedInput = document.getElementById('classes-attended');
  const totalInput = document.getElementById('total-classes');
  const editIdEl = document.getElementById('edit-id');
  
  const isEasyMode = document.getElementById('btn-mode-easy').classList.contains('active');
  const easyFreq = parseInt(document.getElementById('easy-frequency').value);

  if (!name) {
    AppUI.showInputError('subject-name', 'Subject name is required');
    return;
  }

  let attended, total;

  if (isEasyMode) {
    total = 20; 
    attended = Math.round((easyFreq / 100) * total);
  } else {
    attended = parseInt(attendedInput.value);
    total = parseInt(totalInput.value);

    if (isNaN(attended) || attended < 0) {
      AppUI.showInputError('classes-attended', 'Invalid number');
      return;
    }
    if (isNaN(total) || total <= 0) {
      AppUI.showInputError('total-classes', 'Must be at least 1');
      return;
    }
    if (attended > total) {
      AppUI.showInputError('classes-attended', 'Cannot exceed total');
      return;
    }
  }

  const subjectData = { name, attended, total };
  const submitBtn = document.getElementById('submit-btn');
  submitBtn.disabled = true;

  try {
    if (editIdEl.value) {
      await AppStorage.updateSubject(editIdEl.value, subjectData);
    } else {
      await AppStorage.saveSubject(subjectData);
    }
    
    e.target.reset();
    editIdEl.value = '';
    exitEditMode();
    refreshUI();
  } catch (err) {
    console.error("Save failed:", err);
    alert("Error saving subject. Please try again.");
  } finally {
    submitBtn.disabled = false;
  }
}

function editSubject(subject) {
  isEditMode = true;
  currentEditId = subject.id;
  
  document.getElementById('edit-id').value = subject.id;
  document.getElementById('subject-name').value = subject.name;
  document.getElementById('classes-attended').value = subject.attended;
  document.getElementById('total-classes').value = subject.total;
  
  document.getElementById('submit-btn').textContent = 'Update Subject';
  document.getElementById('cancel-edit-btn').style.display = 'block';
  document.getElementById('subject-name').focus();
  
  switchMode('exact');
  updateRealtimePreview();
  window.scrollTo({ top: document.querySelector('.form-section').offsetTop - 20, behavior: 'smooth' });
}

function exitEditMode() {
  isEditMode = false;
  currentEditId = null;
  document.getElementById('edit-id').value = '';
  document.getElementById('submit-btn').textContent = 'Save Subject';
  document.getElementById('cancel-edit-btn').style.display = 'none';
  document.getElementById('realtime-preview').style.display = 'none';
}

async function deleteSubject(subject) {
  if (confirm(`Are you sure you want to delete "${subject.name}"?`)) {
    await AppStorage.deleteSubject(subject.id);
    refreshUI();
  }
}

async function handleQuickUpdate(subject, type) {
  let { attended, total } = subject;
  if (type === 'attended') {
    attended++;
    total++;
  } else {
    total++;
  }
  
  await AppStorage.updateSubject(subject.id, { attended, total });
  refreshUI();
}

function switchMode(mode) {
  const exactSection = document.getElementById('exact-inputs');
  const easySection = document.getElementById('easy-inputs');
  const btnExact = document.getElementById('btn-mode-exact');
  const btnEasy = document.getElementById('btn-mode-easy');

  if (mode === 'easy') {
    exactSection.style.display = 'none';
    easySection.style.display = 'block';
    btnEasy.classList.add('active');
    btnExact.classList.remove('active');
    document.getElementById('realtime-preview').style.display = 'none';
  } else {
    exactSection.style.display = 'block';
    easySection.style.display = 'none';
    btnExact.classList.add('active');
    btnEasy.classList.remove('active');
    updateRealtimePreview();
  }
}

function toggleBunkResult() {
  const card = document.getElementById('bunk-result-card');
  const btn = document.getElementById('bunk-decision-btn');
  const resultText = document.getElementById('bunk-result-text');
  
  if (card.classList.contains('hidden')) {
    const subjects = AppStorage.getSubjects();
    if (subjects.length === 0) {
      resultText.textContent = "Add subjects first! 📚";
    } else {
      const dangerSubjects = subjects.filter(s => (s.attended / s.total * 100) < REQUIRED_ATTENDANCE);
      if (dangerSubjects.length > 0) {
        resultText.innerHTML = `Go to class! 💀 <br><small style="font-size: 0.9rem; opacity: 0.8;">${dangerSubjects.length} subjects in danger</small>`;
      } else {
        resultText.textContent = "Safe to bunk! 😎";
      }
    }
    card.classList.remove('hidden');
    btn.textContent = "Close Decision";
  } else {
    card.classList.add('hidden');
    btn.textContent = "Can I bunk today?";
  }
}

async function refreshUI() {
  const container = document.getElementById('subjects-container');
  const decisionContainer = document.getElementById('todays-decision');
  
  await AppUI.renderSubjects(container, editSubject, deleteSubject, handleQuickUpdate);
  await AppUI.renderDecision(decisionContainer);
  await AppUI.renderTodaysClasses();
  AppUI.renderStreak();
}

// --- Timetable Logic ---

function openTimetable() {
  document.getElementById('timetable-overlay').style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

function closeTimetable() {
  document.getElementById('timetable-overlay').style.display = 'none';
  document.body.style.overflow = '';
  resetTimetableUI();
}

function resetTimetableUI() {
  document.getElementById('timetable-input').value = '';
  document.getElementById('upload-placeholder').style.display = 'block';
  document.getElementById('upload-preview-container').style.display = 'none';
  document.getElementById('timetable-editor-container').style.display = 'none';
  const scanBtn = document.getElementById('btn-scan-timetable');
  scanBtn.style.opacity = '0.4';
  scanBtn.style.pointerEvents = 'none';
  scanBtn.textContent = '✨ Scan Timetable';
}

async function handleTimetableFile(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (event) => {
    document.getElementById('timetable-preview-img').src = event.target.result;
    document.getElementById('upload-placeholder').style.display = 'none';
    document.getElementById('upload-preview-container').style.display = 'block';
    
    const scanBtn = document.getElementById('btn-scan-timetable');
    scanBtn.style.opacity = '1';
    scanBtn.style.pointerEvents = 'auto';
  };
  reader.readAsDataURL(file);
}

async function scanTimetable() {
  const scanBtn = document.getElementById('btn-scan-timetable');
  scanBtn.textContent = 'Scanning... ⏳';
  scanBtn.disabled = true;

  // Artificial delay to simulate processing
  await new Promise(r => setTimeout(r, 1800));

  const mockSubjects = ['Physics', 'TOC', 'Compiler Design', 'English', 'Microbiology', 'Chemistry', 'Sociology'];
  const detected = mockSubjects.sort(() => 0.5 - Math.random()).slice(0, 5);
  
  renderTimetableEditor(detected);
  
  scanBtn.style.display = 'none';
  document.getElementById('upload-zone').style.display = 'none';
  document.getElementById('timetable-editor-container').style.display = 'block';
}

function renderTimetableEditor(subjects) {
  const chipContainer = document.getElementById('subject-chips-container');
  const dayContainer = document.getElementById('timetable-days-container');
  
  // 1. Render Chips
  chipContainer.innerHTML = subjects.map(s => `
    <div class="subject-chip" data-name="${s}">
      ${s} <span class="remove-chip" style="margin-left:6px; opacity:0.6; cursor:pointer;">&times;</span>
    </div>
  `).join('');

  // Chip remove listeners
  chipContainer.querySelectorAll('.remove-chip').forEach(x => {
    x.onclick = (e) => {
      e.stopPropagation();
      x.parentElement.remove();
      updateDayRowOptions();
    };
  });

  // 2. Render Day Rows
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  dayContainer.innerHTML = days.map(day => `
    <div class="day-row" data-day="${day}" style="background:rgba(248,250,252,0.8); padding:16px; border-radius:16px; border:1px solid #e2e8f0;">
      <div style="font-weight:800; color:#475569; margin-bottom:10px; font-size:0.95rem;">${day}</div>
      <div class="day-selections" style="display:flex; flex-wrap:wrap; gap:8px;">
        <button class="btn-add-day-subject" style="padding:6px 12px; border:1.5px dashed #cbd5e1; border-radius:10px; background:white; font-size:0.85rem; font-weight:700; color:#94a3b8; cursor:pointer;">+ Add Subject</button>
      </div>
    </div>
  `).join('');

  dayContainer.querySelectorAll('.btn-add-day-subject').forEach(btn => {
    btn.onclick = () => addSubjectDropdownToDay(btn.parentElement, subjects);
  });
}

function addSubjectDropdownToDay(container, subjects) {
  const currentChips = Array.from(document.querySelectorAll('.subject-chip')).map(c => c.dataset.name);
  if (currentChips.length === 0) return;

  const select = document.createElement('select');
  select.className = 'day-subject-select';
  select.style.cssText = 'padding:8px 12px; border-radius:10px; border:1.5px solid #6366f1; background:white; font-size:0.85rem; font-weight:700; color:#1e293b; outline:none;';
  
  select.innerHTML = `<option value="">Select...</option>` + currentChips.map(c => `<option value="${c}">${c}</option>`).join('') + `<option value="REMOVE">❌ Remove</option>`;
  
  select.onchange = () => {
    if (select.value === 'REMOVE') select.remove();
  };

  container.insertBefore(select, container.lastElementChild);
}

function updateDayRowOptions() {
  const currentChips = Array.from(document.querySelectorAll('.subject-chip')).map(c => c.dataset.name);
  document.querySelectorAll('.day-subject-select').forEach(sel => {
    const val = sel.value;
    sel.innerHTML = `<option value="">Select...</option>` + currentChips.map(c => `<option value="${c}" ${c===val?'selected':''}>${c}</option>`).join('') + `<option value="REMOVE">❌ Remove</option>`;
  });
}

function addManualSubject() {
  const input = document.getElementById('manual-subject-input');
  const name = input.value.trim();
  if (!name) return;

  const chipContainer = document.getElementById('subject-chips-container');
  const chip = document.createElement('div');
  chip.className = 'subject-chip';
  chip.dataset.name = name;
  chip.innerHTML = `${name} <span class="remove-chip" style="margin-left:6px; opacity:0.6; cursor:pointer;">&times;</span>`;
  
  chip.querySelector('.remove-chip').onclick = () => {
    chip.remove();
    updateDayRowOptions();
  };

  chipContainer.appendChild(chip);
  input.value = '';
  updateDayRowOptions();
}

async function confirmTimetable() {
  const btn = document.getElementById('btn-confirm-timetable');
  btn.textContent = 'Saving... 🔒';
  btn.disabled = true;

  const subjectsToCreate = Array.from(document.querySelectorAll('.subject-chip')).map(c => c.dataset.name);
  const timetableEntries = [];

  document.querySelectorAll('.day-row').forEach(row => {
    const day = row.dataset.day;
    row.querySelectorAll('.day-subject-select').forEach(sel => {
      if (sel.value && sel.value !== 'REMOVE') {
        timetableEntries.push({ day_of_week: day, subject_name: sel.value });
      }
    });
  });

  try {
    // 1. Create subjects in DB
    if (subjectsToCreate.length > 0) {
      await AppStorage.batchUpsertSubjects(subjectsToCreate);
    }
    
    // 2. Save Timetable
    await AppStorage.saveTimetableEntries(timetableEntries);
    
    // 3. Update Streak & Close
    await AppStorage.updateStreak();
    
    // 4. Refresh & UI
    await AppStorage.refreshSubjects();
    await refreshUI();
    closeTimetable();
  } catch (err) {
    console.error(err);
    alert('Failed to save timetable. Try again.');
  } finally {
    btn.textContent = '✅ Save Timetable';
    btn.disabled = false;
  }
}

// --- Initialization ---

async function init() {
  const authOverlay = document.getElementById('auth-overlay');
  const appContainer = document.querySelector('.app-container');

  // 1. Initialize Storage (Session + Auth Listener)
  const sessionUser = await AppStorage.init();

  // 2. Auth State Change Listener (Event-based)
  window.addEventListener('canibunk:auth_state_changed', (e) => {
    const user = e.detail;
    if (user) {
      authOverlay.style.display = 'none';
      appContainer.style.display = 'block';
      AppStorage.loadStreakFromSupabase().then(() => refreshUI());
    } else {
      authOverlay.style.display = 'flex';
      appContainer.style.display = 'none';
    }
  });

  // 3. Manual Refresh Listener
  window.addEventListener('canibunk:subject_updated', () => refreshUI());

  // 4. Setup DOM Event Listeners
  setupEventListeners();

  // 5. Initial Load
  if (sessionUser) {
    authOverlay.style.display = 'none';
    appContainer.style.display = 'block';
    await AppStorage.loadStreakFromSupabase();
    await refreshUI();
  } else {
    authOverlay.style.display = 'flex';
    appContainer.style.display = 'none';
  }
}

function setupEventListeners() {
  // Auth
  document.getElementById('auth-form').addEventListener('submit', handleAuth);
  document.getElementById('auth-switch-link').addEventListener('click', (e) => {
    e.preventDefault();
    const btn = document.getElementById('auth-action-btn');
    const text = document.getElementById('auth-switch-text');
    const link = document.getElementById('auth-switch-link');
    if (btn.textContent === 'Login') {
      btn.textContent = 'Sign Up';
      text.textContent = 'Already have an account?';
      link.textContent = 'Login here';
    } else {
      btn.textContent = 'Login';
      text.textContent = "Don't have an account?";
      link.textContent = 'Sign up here';
    }
  });
  
  const pwInput = document.getElementById('auth-password');
  const pwToggle = document.getElementById('toggle-password');
  if (pwToggle) {
    pwToggle.addEventListener('click', () => {
      const type = pwInput.getAttribute('type') === 'password' ? 'text' : 'password';
      pwInput.setAttribute('type', type);
      pwToggle.textContent = type === 'password' ? '👁️' : '🙈';
    });
  }

  // App Actions
  document.getElementById('subject-form').addEventListener('submit', handleFormSubmit);
  document.getElementById('cancel-edit-btn').addEventListener('click', exitEditMode);
  document.getElementById('btn-logout').addEventListener('click', handleLogout);
  document.getElementById('bunk-decision-btn').addEventListener('click', toggleBunkResult);
  
  // Realtime Preview
  document.getElementById('classes-attended').addEventListener('input', updateRealtimePreview);
  document.getElementById('total-classes').addEventListener('input', updateRealtimePreview);
  
  // Mode Switches
  document.getElementById('btn-mode-exact').addEventListener('click', () => switchMode('exact'));
  document.getElementById('btn-mode-easy').addEventListener('click', () => switchMode('easy'));
  
  // Timetable
  document.getElementById('btn-open-timetable').addEventListener('click', openTimetable);
  document.getElementById('close-timetable-btn').addEventListener('click', closeTimetable);
  document.getElementById('timetable-input').addEventListener('change', handleTimetableFile);
  document.getElementById('btn-scan-timetable').addEventListener('click', scanTimetable);
  document.getElementById('btn-add-manual-subject').addEventListener('click', addManualSubject);
  document.getElementById('btn-confirm-timetable').addEventListener('click', confirmTimetable);
  document.getElementById('remove-timetable-btn').addEventListener('click', resetTimetableUI);

  // Today's Classes Flow
  const tcModal = document.getElementById('todays-classes-modal');
  document.getElementById('btn-open-tc').addEventListener('click', () => {
    tcModal.style.display = 'flex';
    renderTCSubjects();
  });
  tcModal.querySelector('.modal-close').addEventListener('click', () => {
    tcModal.style.display = 'none';
    document.getElementById('tc-step-1').style.display = 'block';
    document.getElementById('tc-step-2').style.display = 'none';
    document.getElementById('tc-success-msg').style.display = 'none';
  });
  document.getElementById('tc-btn-next').addEventListener('click', proceedToTCUpdates);
  document.getElementById('tc-btn-done').addEventListener('click', () => {
    tcModal.style.display = 'none';
    refreshUI();
  });
}

// --- Today's Classes Logic ---
function renderTCSubjects() {
  const container = document.getElementById('tc-subject-selection');
  const subjects = AppStorage.getSubjects();
  if (subjects.length === 0) {
    container.innerHTML = '<p>No subjects found. Add some first!</p>';
    return;
  }
  container.innerHTML = subjects.map(s => `
    <label class="tc-checkbox-item">
      <input type="checkbox" value="${s.id}">
      <span>${s.name}</span>
    </label>
  `).join('');
}

function proceedToTCUpdates() {
  const selectedIds = Array.from(document.querySelectorAll('#tc-subject-selection input:checked')).map(i => i.value);
  if (selectedIds.length === 0) {
    alert("Please select at least one subject!");
    return;
  }
  
  document.getElementById('tc-step-1').style.display = 'none';
  document.getElementById('tc-step-2').style.display = 'block';
  
  const updateList = document.getElementById('tc-update-list');
  const subjects = AppStorage.getSubjects().filter(s => selectedIds.includes(s.id));
  
  updateList.innerHTML = subjects.map(s => `
    <div class="tc-update-row" data-id="${s.id}">
      <span class="tc-subject-name">${s.name}</span>
      <div class="tc-btn-group">
        <button class="tc-btn bunk" data-action="bunk">Missed ❌</button>
        <button class="tc-btn attend" data-action="attend">Attended ✅</button>
      </div>
    </div>
  `).join('');
  
  updateList.querySelectorAll('.tc-btn').forEach(btn => {
    btn.onclick = async () => {
      const row = btn.closest('.tc-update-row');
      const id = row.dataset.id;
      const action = btn.dataset.action;
      
      btn.textContent = 'Saving...';
      btn.disabled = true;
      
      try {
        await AppUI.markAttendance(id, action);
        row.style.opacity = '0.5';
        row.style.pointerEvents = 'none';
        checkTCCompletion();
      } catch(e) {
        btn.textContent = action === 'attend' ? 'Attended ✅' : 'Missed ❌';
        btn.disabled = false;
      }
    };
  });
}

function checkTCCompletion() {
  const rows = document.querySelectorAll('.tc-update-row');
  const finished = Array.from(rows).every(r => r.style.opacity === '0.5');
  if (finished) {
    document.getElementById('tc-update-list').style.display = 'none';
    document.getElementById('tc-success-msg').style.display = 'block';
    AppStorage.updateStreak();
  }
}

// Entry Point
document.addEventListener('DOMContentLoaded', init);
