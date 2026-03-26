import { AppStorage } from './storage.js';

const REQUIRED_ATTENDANCE = 75;

function calculatePercentage(att, tot) {
  if (tot <= 0) return '0.00';
  return ((att / tot) * 100).toFixed(2);
}

function getBunkAllowance(attended, total) {
  return Math.max(0, total - attended);
}

function getRecoveryClasses(attended, total) {
  const requiredAttendance = Math.ceil((total * 75) / 100);
  const deficit = requiredAttendance - attended;
  return deficit > 0 ? deficit : 0;
}

async function renderTodaysClasses() {
  const todaysDecisionContainer = document.getElementById('todays-decision');
  if (!todaysDecisionContainer) return;

  const timetableForToday = await AppStorage.getTodaysTimetable();

  if (!timetableForToday || timetableForToday.length === 0) {
    todaysDecisionContainer.style.display = 'none';
    todaysDecisionContainer.innerHTML = '';
    return;
  }

  const allSubjects = AppStorage.getSubjects();
  const subjectsToShow = [];
  timetableForToday.forEach(entry => {
    let subj = allSubjects.find(s => s.name.toLowerCase() === entry.subject_name.toLowerCase());
    if (subj) subjectsToShow.push(subj);
  });

  if (subjectsToShow.length === 0) {
    todaysDecisionContainer.style.display = 'none';
    todaysDecisionContainer.innerHTML = '';
    return;
  }

  todaysDecisionContainer.style.display = 'block';
  todaysDecisionContainer.innerHTML = `
    <div style="font-weight: 800; font-size: 1.25rem; color: var(--primary-main); margin-bottom: 20px; display: flex; align-items: center; justify-content: space-between;">
      <span>📅 Today's Classes</span>
      <span style="font-size: 0.9rem; font-weight: 700; padding: 6px 14px; background: rgba(99, 102, 241, 0.1); color: var(--primary-main); border-radius: 20px; box-shadow: inset 0 2px 4px rgba(99,102,241,0.05);">${new Date().toLocaleDateString('en-US', {weekday: 'short', month: 'short', day:'numeric'})}</span>
    </div>
    <div id="todays-classes-list" style="display: flex; flex-direction: column; gap: 16px;">
      ${subjectsToShow.map(subject => {
        let percentageString = subject.total > 0 ? ((subject.attended/subject.total)*100).toFixed(1) + '%' : '0.0%';
        let percentageColor = (subject.total > 0 && ((subject.attended/subject.total)*100) < REQUIRED_ATTENDANCE) ? '#ef4444' : '#10b981';
        return `
        <div class="today-class-item" data-id="${subject.id}" style="background: white; border: 1px solid #e2e8f0; border-radius: 18px; padding: 18px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 15px rgba(0,0,0,0.03);">
          <div>
            <div style="font-weight: 800; color: var(--text-main); font-size: 1.15rem; margin-bottom: 6px; letter-spacing: -0.3px;">${subject.name}</div>
            <div style="font-size: 0.85rem; color: var(--text-secondary); font-weight: 600;">Overall:
              <span style="background: ${percentageColor}15; padding: 4px 10px; border-radius: 12px; color: ${percentageColor}; font-weight: 800; margin-left: 4px;">
                ${percentageString}
              </span>
              <span style="margin-left: 12px; font-size: 0.8rem; color: #94a3b8;">${subject.attended} / ${subject.total}</span>
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 10px;">
            <button class="btn btn-today-bunk" data-id="${subject.id}" style="background: #fee2e2; color: #ef4444; border: none; width: 52px; height: 52px; border-radius: 16px; font-size: 1.5rem; padding: 0; display: flex; align-items: center; justify-content: center; transition: all 0.2s; box-shadow: 0 4px 12px rgba(239, 68, 68, 0.15);" title="Bunked Class">❌</button>
            <button class="btn btn-today-attend" data-id="${subject.id}" style="background: #d1fae5; color: #10b981; border: none; width: 52px; height: 52px; border-radius: 16px; font-size: 1.5rem; padding: 0; display: flex; align-items: center; justify-content: center; transition: all 0.2s; box-shadow: 0 4px 12px rgba(16, 185, 129, 0.15);" title="Attended Class">✅</button>
          </div>
        </div>
        `}).join('')}
    </div>
  `;

  // Attach programmatic listeners
  todaysDecisionContainer.querySelectorAll('.btn-today-bunk').forEach(btn => {
    btn.addEventListener('click', () => markAttendance(btn.dataset.id, 'bunk'));
  });
  todaysDecisionContainer.querySelectorAll('.btn-today-attend').forEach(btn => {
    btn.addEventListener('click', () => markAttendance(btn.dataset.id, 'attend'));
  });
}

async function markAttendance(id, actionType) {
  const subjects = AppStorage.getSubjects();
  const subject = subjects.find(s => s.id === id);
  if (!subject) return;

  let newAttended = parseInt(subject.attended || 0, 10);
  let newTotal = parseInt(subject.total || 0, 10);

  if (actionType === 'attend') {
    newAttended += 1;
    newTotal += 1;
  } else if (actionType === 'bunk') {
    newTotal += 1;
  }

  try {
    await AppStorage.updateSubject(id, { attended: newAttended, total: newTotal });
    window.dispatchEvent(new Event('canibunk:subject_updated'));
  } catch(err) {
    alert("Error updating database!");
  }
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatLastUpdated(timestamp) {
  if (!timestamp) return 'Updated today';
  const now = new Date();
  const updated = new Date(timestamp);
  const nowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const updatedStart = new Date(updated.getFullYear(), updated.getMonth(), updated.getDate());
  const diffTime = Math.max(0, nowStart - updatedStart);
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24)); 
  if (diffDays <= 0) return 'Updated today';
  if (diffDays === 1) return 'Updated 1 day ago';
  if (diffDays > 2) return `Updated ${diffDays} days ago — You may be out of sync ⚠️`;
  return `Updated ${diffDays} days ago`;
}

async function renderSubjects(container, onEdit, onDelete, onQuickUpdate) {
  const allSubjects = AppStorage.getSubjects();

  if (allSubjects.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📚</div>
        <h3>No subjects added yet</h3>
        <p>Start by adding your first subject</p>
      </div>
    `;
    return;
  }

  let subjects = allSubjects;
  const todayEntries = await AppStorage.getTodaysTimetable();
  if (todayEntries && todayEntries.length > 0) {
    const todayNames = new Set(todayEntries.map(e => e.subject_name.toLowerCase()));
    const filtered = allSubjects.filter(s => todayNames.has(s.name.toLowerCase()));
    if (filtered.length > 0) subjects = filtered;
  }

  container.innerHTML = '';

  subjects.forEach(subject => {
    const card = document.createElement('div');
    card.className = 'subject-card';
    card.dataset.id = subject.id;
    
    const percentage = calculatePercentage(subject.attended, subject.total);
    const pctFloat = parseFloat(percentage);
    
    let theme = 'red';
    let riskMsg = "You're in trouble 💀";
    if (pctFloat >= 75) {
      theme = 'green';
      riskMsg = "Chill, you're doing fine 😎";
    } else if (pctFloat >= 60) {
      theme = 'yellow';
      riskMsg = "Careful now ⚠️";
    }
    
    const updateMsg = formatLastUpdated(subject.updatedAt);
    const updateClass = updateMsg.includes('out of sync') ? 'update-warning' : 'update-safe';

    const attNum = parseInt(subject.attended, 10) || 0;
    const totNum = parseInt(subject.total, 10) || 0;
    const attendPct = totNum > 0 ? Math.min(100, (((attNum + 1) / totNum) * 100)).toFixed(2) : '0.00';
    const missPct = totNum > 0 ? ((attNum / totNum) * 100).toFixed(2) : '0.00';

    card.innerHTML = `
      <div class="card-content">
        <div class="subject-header">
          <div>
            <h3 class="subject-title">${escapeHTML(subject.name)}</h3>
            <div class="subject-stats">
              Attended: ${subject.attended} / ${subject.total}
            </div>
            <div class="last-updated ${updateClass}">${updateMsg}</div>
          </div>
          <div class="percentage-badge badge-${theme}">${percentage}%</div>
        </div>

        <div class="decision-preview" style="margin-top: 16px; margin-bottom: 20px; padding: 12px 16px; background: rgba(248, 250, 252, 0.8); border-radius: 12px; border: 1px dashed rgba(148, 163, 184, 0.4); font-size: 0.9rem;">
          <div style="margin-bottom: 8px; color: var(--text-main); font-weight: 600;">What happens if I bunk today?</div>
          <div style="display: flex; justify-content: space-between; align-items: center; color: var(--text-secondary); margin-bottom: 4px;">
            <span>✅ If you attend:</span>
            <span style="color: #10b981; font-weight: 700;">📈 ${attendPct}%</span>
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center; color: var(--text-secondary);">
            <span>❌ If you skip:</span>
            <span style="color: #f43f5e; font-weight: 700;">📉 ${missPct}%</span>
          </div>
        </div>

        <div class="quick-update-actions" style="margin-top: 0;">
          <button class="btn-quick btn-quick-attend">Attended ✅</button>
          <button class="btn-quick btn-quick-miss">Missed ❌</button>
        </div>

        <div class="progress-wrapper">
          <div class="progress-bar-container">
            <div class="progress-fill progress-${theme}" style="width: ${Math.min(pctFloat, 100)}%"></div>
          </div>
          <div class="risk-indicator risk-text-${theme}">${riskMsg}</div>
        </div>
        
        ${(() => {
          if (pctFloat >= REQUIRED_ATTENDANCE) {
            const bunks = getBunkAllowance(subject.attended, subject.total);
            if (bunks === 0) {
              return `<div class="bunk-prediction" style="color: #f59e0b; background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.4); font-weight: 700;">On the edge! Missing next class puts you in danger ⚠️</div>`;
            } else if (bunks <= 2) {
              return `<div class="bunk-prediction" style="color: #f43f5e; background: rgba(244, 63, 94, 0.08); border: 1px dashed rgba(244, 63, 94, 0.5); font-weight: 800;">Danger Zone: Only ${bunks} class${bunks === 1 ? '' : 'es'} left before danger ⚠️</div>`;
            }
            return `<div class="bunk-prediction prediction-safe">You can miss ${bunks} classes — Go enjoy your day 😎</div>`;
          } else {
            const req = getRecoveryClasses(subject.attended, subject.total);
            if (req > subject.total && req > 15) {
              return `<div class="bunk-prediction" style="color: #f43f5e; background: rgba(244, 63, 94, 0.1); border: 1px solid rgba(244, 63, 94, 0.2);">Attendance too low for easy recovery 🚨</div>`;
            }
            return `<div class="bunk-prediction prediction-warning">No escape today 💀 — Attend next ${req} classes</div>`;
          }
        })()}

        <div class="card-actions">
          <button class="action-btn action-edit" title="Edit Subject">
            <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>
            Edit
          </button>
          <button class="action-btn action-delete" title="Delete Subject">
            <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
            Delete
          </button>
        </div>
      </div>
    `;
    
    card.querySelector('.btn-quick-attend').addEventListener('click', () => onQuickUpdate(subject, 'attended'));
    card.querySelector('.btn-quick-miss').addEventListener('click', () => onQuickUpdate(subject, 'missed'));
    card.querySelector('.action-edit').addEventListener('click', () => onEdit(subject));
    card.querySelector('.action-delete').addEventListener('click', () => onDelete(subject));

    container.appendChild(card);
  });
}

function showInputError(inputId, message) {
  const input = document.getElementById(inputId);
  if (!input) return;
  input.classList.add('is-invalid');
  const errorId = inputId.replace('subject-', 'error-').replace('classes-', 'error-').replace('total-', 'error-');
  const errorSpan = document.getElementById(errorId);
  if (errorSpan) errorSpan.textContent = message;
}

function clearAllErrors(form) {
  form.querySelectorAll('.is-invalid').forEach(input => input.classList.remove('is-invalid'));
  form.querySelectorAll('.error-message').forEach(span => span.textContent = '');
}

async function renderDecision(container) {
  const allSubjects = AppStorage.getSubjects();
  if (allSubjects.length === 0) {
    container.style.display = 'none';
    return;
  }

  let subjectsToDecide = allSubjects;
  const todayEntries = await AppStorage.getTodaysTimetable();
  if (todayEntries && todayEntries.length > 0) {
    const todayNames = new Set(todayEntries.map(e => e.subject_name.toLowerCase()));
    const filtered = allSubjects.filter(s => todayNames.has(s.name.toLowerCase()));
    if (filtered.length > 0) subjectsToDecide = filtered;
  }

  container.style.display = 'block';
  const attendList = [];
  const skipList = [];

  subjectsToDecide.forEach(sub => {
    const pct = (sub.total > 0) ? (sub.attended / sub.total) * 100 : 0;
    if (pct < REQUIRED_ATTENDANCE) {
      attendList.push({ ...sub, pct });
    } else {
      skipList.push({ ...sub, pct });
    }
  });

  attendList.sort((a, b) => a.pct - b.pct);
  skipList.sort((a, b) => a.pct - b.pct);

  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  let html = '';

  if (attendList.length === 0) {
    html += `<div class="decision-safe-all">All clear! You are perfectly safe to choose today. 😎</div>`;
  } else {
    html += `<div class="decision-attend-box">`;
    html += `<h3 class="decision-header">Attend Today ⚠️ — ${todayName}</h3>`;
    html += `<div class="decision-list" style="display: flex; flex-direction: column; gap: 12px;">`;
    attendList.forEach(sub => {
      const theme = sub.pct >= 75 ? 'green' : (sub.pct >= 60 ? 'yellow' : 'red');
      html += `
        <div class="decision-item" style="background: white; border: 1px solid rgba(226, 232, 240, 0.8); padding: 18px 20px; border-radius: 16px; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.02);">
          <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
            <span class="decision-name" style="font-weight: 700; color: var(--text-primary); font-size: 1.05rem;">${escapeHTML(sub.name)}</span>
            <span class="badge-${theme}" style="padding: 6px 14px; border-radius: 10px; font-weight: 800">${sub.pct.toFixed(2)}%</span>
          </div>
          <div class="progress-bar-container" style="height: 6px; background: rgba(226, 232, 240, 0.6); border-radius: 100px; overflow: hidden; width: 100%;">
            <div class="progress-${theme}" style="height: 100%; width: ${Math.min(sub.pct, 100)}%;"></div>
          </div>
        </div>
      `;
    });
    html += `</div></div>`;

    if (skipList.length > 0) {
      html += `<div class="decision-skip-box" style="margin-top: 28px;">`;
      html += `<h3 class="decision-header">You can skip ✅</h3>`;
      html += `<div class="decision-list" style="display: flex; flex-direction: column; gap: 12px;">`;
      skipList.forEach(sub => {
        const theme = sub.pct >= 75 ? 'green' : (sub.pct >= 60 ? 'yellow' : 'red');
        html += `
        <div class="decision-item" style="background: white; border: 1px solid rgba(226, 232, 240, 0.8); padding: 18px 20px; border-radius: 16px; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.02);">
          <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
            <span class="decision-name" style="font-weight: 700; color: var(--text-primary); font-size: 1.05rem;">${escapeHTML(sub.name)}</span>
            <span class="badge-${theme}" style="padding: 6px 14px; border-radius: 10px; font-weight: 800">${sub.pct.toFixed(2)}%</span>
          </div>
          <div class="progress-bar-container" style="height: 6px; background: rgba(226, 232, 240, 0.6); border-radius: 100px; overflow: hidden; width: 100%;">
            <div class="progress-${theme}" style="height: 100%; width: ${Math.min(sub.pct, 100)}%;"></div>
          </div>
        </div>
        `;
      });
      html += `</div></div>`;
    }
  }
  container.innerHTML = html;
}

function renderStreak() {
  const container = document.getElementById('streak-display');
  if (!container) return;
  const { streak_count: count } = AppStorage.getStreak();
  container.style.display = 'block';

  if (count <= 0) {
    container.innerHTML = `
      <div style="background: linear-gradient(135deg, #f1f5f9, #e2e8f0); border-radius: 16px; padding: 14px 20px; display: flex; align-items: center; gap: 12px; border: 1.5px dashed #cbd5e1;">
        <span style="font-size:1.6rem;">🔥</span>
        <div>
          <div style="font-weight:800;font-size:1rem;color:#475569;">Start your streak!</div>
          <div style="font-size:0.8rem;color:#94a3b8;font-weight:600;">Mark attendance today to begin</div>
        </div>
      </div>
    `;
    return;
  }

  let msg, bgColor;
  if (count >= 7) {
    msg = "You're on fire 🚀";
    bgColor = 'linear-gradient(135deg, #f97316, #ef4444)';
  } else if (count >= 3) {
    msg = 'Keep going 💪';
    bgColor = 'linear-gradient(135deg, #f59e0b, #f97316)';
  } else {
    msg = 'Good start 🔥';
    bgColor = 'linear-gradient(135deg, #fbbf24, #f59e0b)';
  }

  container.innerHTML = `
    <div style="background: ${bgColor}; border-radius: 16px; padding: 14px 20px; display: flex; align-items: center; justify-content: space-between; box-shadow: 0 4px 20px rgba(249, 115, 22, 0.25);">
      <div style="display:flex;align-items:center;gap:12px;">
        <span style="font-size:1.8rem;line-height:1;">&#128293;</span>
        <div>
          <div style="font-weight:900;font-size:1.3rem;color:#fff;">${count} Day Streak</div>
          <div style="font-size:0.82rem;color:rgba(255,255,255,0.88);font-weight:600;">${msg}</div>
        </div>
      </div>
      <div style="background: rgba(255,255,255,0.2); border-radius: 12px; padding: 6px 14px; font-weight:800; font-size:1.1rem; color:#fff;">x${count}</div>
    </div>
  `;
}

// --- Public API ---
export const AppUI = {
  renderSubjects,
  renderDecision,
  showInputError,
  clearAllErrors,
  escapeHTML,
  getBunkAllowance,
  getRecoveryClasses,
  renderTodaysClasses,
  markAttendance,
  renderStreak
};
