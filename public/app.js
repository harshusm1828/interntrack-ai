const state = {
  currentUser: null,
  opportunities: [],
  matchedOpportunities: [],
  applications: [],
  currentQuiz: [],
  initialized: false
};

const VIEW_META = {
  dashboard: {
    title: 'Dashboard Overview',
    subtitle: 'Manage your private internship & placement applications, deadlines, and AI recommendations.'
  },
  matcher: {
    title: 'AI Job & Internship Matcher',
    subtitle: 'Enter your skills to calculate match scores and spot skill gaps.'
  },
  resume: {
    title: 'ATS Resume Analyzer',
    subtitle: 'Get instant AI feedback on structure, action verbs, metrics, and keywords.'
  },
  builder: {
    title: 'Resume Builder',
    subtitle: 'Build your own ATS-ready Resume, preview live, and export as PDF.'
  },
  tracker: {
    title: 'Application Tracker',
    subtitle: 'Your private application pipeline—only you can view or edit your entries.'
  },
  interview: {
    title: 'Interview Prep AI Coach',
    subtitle: 'Practice technical and behavioral questions with STAR-method tips.'
  },
  admin: {
    title: 'Admin Control Panel',
    subtitle: 'Placement Cell administration: publish drives, manage opportunities, and oversee student access.'
  }
};

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add('hidden'), 2800);
}

async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(
      res.status === 404
        ? 'API route not found (404). Please restart "node server.js" in VS Code terminal.'
        : `Server returned an unexpected response (${res.status}).`
    );
  }
  if (!res.ok) {
    if (res.status === 401 && state.currentUser) {
      handleSessionExpired();
    }
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

function handleSessionExpired() {
  state.currentUser = null;
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
}

function switchView(viewId) {
  if (viewId === 'admin' && state.currentUser?.role !== 'admin') {
    showToast('Admin access only.');
    return;
  }

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewId);
  });
  document.querySelectorAll('.view').forEach((view) => {
    view.classList.toggle('active', view.id === `view-${viewId}`);
  });
  const meta = VIEW_META[viewId] || VIEW_META.dashboard;
  document.getElementById('page-title').textContent = meta.title;
  document.getElementById('page-subtitle').textContent = meta.subtitle;

  if (viewId === 'admin' && state.currentUser?.role === 'admin') {
    loadAdminOverview().catch((err) => showToast(err.message));
  }
}

/* -------------------- AUTHENTICATION UI -------------------- */
function switchAuthTab(tab) {
  const isLogin = tab === 'login';
  document.getElementById('auth-login-wrap').classList.toggle('hidden', !isLogin);
  document.getElementById('auth-register-wrap').classList.toggle('hidden', isLogin);
  document.getElementById('login-error').classList.add('hidden');
  document.getElementById('register-error').classList.add('hidden');
  const topBtn = document.getElementById('pay-top-switch');
  const topLbl = document.getElementById('pay-top-switch-label');
  if (topBtn && topLbl) {
    topBtn.dataset.authTab = isLogin ? 'register' : 'login';
    topLbl.textContent = isLogin ? 'Sign Up' : 'Sign In';
  }
}

function applyUserSession(user) {
  state.currentUser = user;
  const isAdmin = user.role === 'admin';

  document.getElementById('user-display-name').textContent = user.name;
  document.getElementById('user-display-email').textContent = user.email;
  document.getElementById('user-avatar').textContent = (user.name || 'U').charAt(0).toUpperCase();

  const rolePill = document.getElementById('user-role-pill');
  rolePill.textContent = isAdmin ? 'ADMIN' : 'STUDENT';
  rolePill.classList.toggle('admin', isAdmin);

  document.querySelectorAll('.admin-only').forEach((el) => {
    el.classList.toggle('hidden', !isAdmin);
  });

  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');

  switchView(isAdmin ? 'admin' : 'dashboard');
}

async function enterWorkspace(user) {
  applyUserSession(user);
  await loadWorkspaceData();
}

async function loadWorkspaceData() {
  state.opportunities = await apiRequest('/api/opportunities');
  populateResumeTargetRoles(state.opportunities);
  initBuilderForUser(state.currentUser);
  const tasks = [loadApplications(), runAIMatch(), loadInterviewQuestions('fullstack'), loadAiStatus()];
  if (state.currentUser?.role === 'admin') {
    tasks.push(loadAdminOverview());
  }
  await Promise.all(tasks);
}

async function loadAiStatus() {
  try {
    const status = await apiRequest('/api/ai/status');
    const pill = document.getElementById('ai-status-pill');
    if (!pill) return;
    pill.textContent = status.configured ? `✨ ${status.provider}` : `⚙️ ${status.provider}`;
    pill.className = `chip ${status.configured ? 'matched' : ''}`;
  } catch {
    // ignore
  }
}

/* -------------------- DASHBOARD & TRACKER -------------------- */
async function loadApplications() {
  state.applications = await apiRequest('/api/applications');
  renderDashboardStats();
  renderDeadlineReminders();
  renderRecentApplications();
  renderApplicationsTable();
}

function getDeadlineInfo(deadlineStr) {
  if (!deadlineStr) return { label: 'No deadline', badgeClass: '' };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${deadlineStr}T00:00:00`);
  const diffDays = Math.ceil((target - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return { label: `Overdue (${Math.abs(diffDays)}d)`, badgeClass: 'missing' };
  if (diffDays === 0) return { label: 'Due Today', badgeClass: 'missing' };
  if (diffDays <= 7) return { label: `Due in ${diffDays}d`, badgeClass: 'mid' };
  return { label: `${diffDays}d left`, badgeClass: 'matched' };
}

function renderDeadlineReminders() {
  const container = document.getElementById('dashboard-deadlines');
  if (!container) return;

  const activeWithDeadlines = state.applications
    .filter((a) => a.deadline && a.status !== 'Rejected' && a.status !== 'Offer')
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
    .slice(0, 4);

  if (activeWithDeadlines.length === 0) {
    container.innerHTML = '<p class="empty-state">No upcoming deadlines. Add a deadline in Application Tracker.</p>';
    return;
  }

  container.innerHTML = activeWithDeadlines
    .map((app) => {
      const info = getDeadlineInfo(app.deadline);
      return `
      <div class="list-item">
        <div>
          <strong>${escapeHtml(app.role)}</strong>
          <div class="muted" style="margin:0">${escapeHtml(app.company)} • ${escapeHtml(app.deadline)}</div>
        </div>
        <span class="chip ${info.badgeClass}">${escapeHtml(info.label)}</span>
      </div>`;
    })
    .join('');
}

function renderDashboardStats() {
  const apps = state.applications;
  const total = apps.length;
  const interviews = apps.filter((a) => a.status === 'Interview').length;
  const offers = apps.filter((a) => a.status === 'Offer').length;
  const avgMatch = total > 0
    ? Math.round(apps.reduce((sum, a) => sum + (Number(a.matchScore) || 0), 0) / total)
    : 0;

  document.getElementById('stat-total').textContent = total;
  document.getElementById('stat-interviews').textContent = interviews;
  document.getElementById('stat-offers').textContent = offers;
  document.getElementById('stat-avg-match').textContent = `${avgMatch}%`;
}

function renderRecentApplications() {
  const container = document.getElementById('dashboard-recent-apps');
  const recent = state.applications.slice(0, 4);
  if (recent.length === 0) {
    container.innerHTML = '<p class="empty-state">No applications tracked yet. Add one or apply from AI Matcher!</p>';
    return;
  }
  container.innerHTML = recent
    .map(
      (app) => `
      <div class="list-item">
        <div>
          <strong>${escapeHtml(app.role)}</strong>
          <div class="muted" style="margin:0">${escapeHtml(app.company)} • ${escapeHtml(app.type)}</div>
        </div>
        <span class="chip">${escapeHtml(app.status)}</span>
      </div>`
    )
    .join('');
}

function renderApplicationsTable() {
  const tbody = document.getElementById('applications-tbody');
  const filter = document.getElementById('tracker-filter-status').value;
  const filtered = filter === 'All'
    ? state.applications
    : state.applications.filter((a) => a.status === filter);

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-state">No applications in your private tracker yet.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((app) => {
      const deadlineInfo = getDeadlineInfo(app.deadline);
      return `
      <tr>
        <td><strong>${escapeHtml(app.company)}</strong></td>
        <td>${escapeHtml(app.role)}</td>
        <td>${escapeHtml(app.type)}</td>
        <td><span class="match-badge ${app.matchScore < 70 ? 'mid' : ''}">${app.matchScore}%</span></td>
        <td>
          <select class="compact-select status-select" data-id="${escapeHtml(app.id)}">
            ${['Saved', 'Applied', 'Interview', 'Offer', 'Rejected']
              .map((s) => `<option value="${s}" ${app.status === s ? 'selected' : ''}>${s}</option>`)
              .join('')}
          </select>
        </td>
        <td>
          ${escapeHtml(app.deadline || '—')}
          ${app.deadline ? `<div style="margin-top:4px"><span class="chip ${deadlineInfo.badgeClass}">${escapeHtml(deadlineInfo.label)}</span></div>` : ''}
        </td>
        <td>${escapeHtml(app.notes || '—')}</td>
        <td><button class="btn btn-danger delete-app-btn" data-id="${escapeHtml(app.id)}">Delete</button></td>
      </tr>`;
    })
    .join('');
}

/* -------------------- AI JOB MATCHER -------------------- */
async function runAIMatch() {
  const skillsRaw = document.getElementById('skills-input').value;
  const skills = skillsRaw.split(',').map((s) => s.trim()).filter(Boolean);
  const targetRole = document.getElementById('target-role-input').value.trim();

  state.matchedOpportunities = await apiRequest('/api/match', {
    method: 'POST',
    body: JSON.stringify({ skills, targetRole })
  });

  renderOpportunities();
  renderDashboardTopMatches();
  renderSkillRecommendations();
}

function renderSkillRecommendations() {
  const container = document.getElementById('dashboard-skill-recs');
  if (!container) return;

  const counts = {};
  state.matchedOpportunities.forEach((opp) => {
    (opp.missingSkills || []).forEach((skill) => {
      counts[skill] = (counts[skill] || 0) + 1;
    });
  });

  const topMissing = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  if (topMissing.length === 0) {
    container.innerHTML = '<p class="empty-state">Awesome! Your skills cover all listed opportunities.</p>';
    return;
  }

  container.innerHTML = topMissing
    .map(
      ([skill, freq]) => `
      <div class="list-item">
        <div>
          <strong>Learn ${escapeHtml(skill)}</strong>
          <div class="muted" style="margin:0">Requested in ${freq} matching ${freq > 1 ? 'opportunities' : 'opportunity'}</div>
        </div>
        <span class="chip missing">High Impact</span>
      </div>`
    )
    .join('');
}

function renderDashboardTopMatches() {
  const container = document.getElementById('dashboard-top-matches');
  const top = state.matchedOpportunities.slice(0, 3);
  if (top.length === 0) {
    container.innerHTML = '<p class="empty-state">Run AI Match to see recommendations.</p>';
    return;
  }
  container.innerHTML = top
    .map(
      (opp) => `
      <div class="list-item">
        <div>
          <strong>${escapeHtml(opp.title)}</strong>
          <div class="muted" style="margin:0">${escapeHtml(opp.company)} • ${escapeHtml(opp.stipend)}</div>
        </div>
        <span class="match-badge ${opp.matchScore < 70 ? 'mid' : ''}">${opp.matchScore}% Match</span>
      </div>`
    )
    .join('');
}

function renderOpportunities() {
  const container = document.getElementById('opportunities-list');
  const typeFilter = document.getElementById('filter-type').value;
  const modeFilter = document.getElementById('filter-mode').value;

  const list = state.matchedOpportunities.filter((opp) => {
    const typeOk = typeFilter === 'All' || opp.type === typeFilter;
    const modeOk = modeFilter === 'All' || opp.mode === modeFilter;
    return typeOk && modeOk;
  });

  if (list.length === 0) {
    container.innerHTML = '<div class="card glass empty-state">No opportunities match your filters.</div>';
    return;
  }

  container.innerHTML = list
    .map(
      (opp) => `
      <article class="opp-card">
        <div class="opp-top">
          <div>
            <h3>${escapeHtml(opp.title)}</h3>
            <p class="muted" style="margin:0">${escapeHtml(opp.company)} • ${escapeHtml(opp.location)}</p>
          </div>
          <span class="match-badge ${opp.matchScore < 70 ? 'mid' : ''}">${opp.matchScore}% Match</span>
        </div>
        <div class="opp-meta">
          <span>💼 ${escapeHtml(opp.type)}</span>
          <span>🌐 ${escapeHtml(opp.mode)}</span>
          <span>💰 ${escapeHtml(opp.stipend)}</span>
          <span>📅 Due ${escapeHtml(opp.deadline)}</span>
        </div>
        <p style="font-size:0.88rem">${escapeHtml(opp.description)}</p>
        <div class="chip-row">
          ${(opp.matchedSkills || []).map((s) => `<span class="chip matched">✓ ${escapeHtml(s)}</span>`).join('')}
          ${(opp.missingSkills || []).map((s) => `<span class="chip missing">+ ${escapeHtml(s)}</span>`).join('')}
        </div>
        <div class="ai-note">🤖 <strong>AI Insight:</strong> ${escapeHtml(opp.aiReason)}</div>
        <button class="btn btn-dark apply-track-btn" data-opp-id="${escapeHtml(opp.id)}">
          Apply &amp; Track Application <span class="arrow-circle">→</span>
        </button>
      </article>`
    )
    .join('');
}

function populateResumeTargetRoles(opportunities) {
  const select = document.getElementById('resume-target-role');
  select.innerHTML = '<option value="">General Tech Internship / Job</option>';
  opportunities.forEach((opp) => {
    const opt = document.createElement('option');
    opt.value = opp.id;
    opt.textContent = `${opp.title} (${opp.company})`;
    select.appendChild(opt);
  });
}

/* -------------------- ATS RESUME ANALYZER -------------------- */
async function handleAnalyzeResume() {
  const resumeText = document.getElementById('resume-textarea').value;
  const opportunityId = document.getElementById('resume-target-role').value;

  try {
    const result = await apiRequest('/api/analyze-resume', {
      method: 'POST',
      body: JSON.stringify({ resumeText, opportunityId })
    });

    document.getElementById('resume-results-empty').classList.add('hidden');
    document.getElementById('resume-results-body').classList.remove('hidden');

    document.getElementById('ats-score-value').textContent = result.atsScore;
    document.getElementById('ats-word-count').textContent = `${result.wordCount} words analyzed`;
    document.getElementById('bd-sections').textContent = result.breakdown.sections;
    document.getElementById('bd-verbs').textContent = result.breakdown.actionVerbs;
    document.getElementById('bd-metrics').textContent = result.breakdown.metricsFound;
    document.getElementById('bd-keywords').textContent = result.breakdown.keywordMatch;

    document.getElementById('ats-matched-keywords').innerHTML = result.matchedKeywords.length
      ? result.matchedKeywords.map((k) => `<span class="chip matched">${escapeHtml(k)}</span>`).join('')
      : '<span class="muted">None detected yet</span>';

    document.getElementById('ats-missing-keywords').innerHTML = result.missingKeywords.length
      ? result.missingKeywords.map((k) => `<span class="chip missing">${escapeHtml(k)}</span>`).join('')
      : '<span class="chip matched">All target keywords covered!</span>';

    document.getElementById('ats-suggestions').innerHTML = result.suggestions
      .map((s) => `<li>${escapeHtml(s)}</li>`)
      .join('');
  } catch (err) {
    showToast(err.message);
  }
}

/* -------------------- INTERVIEW PREP & QUIZ -------------------- */
function switchPrepMode(mode) {
  const isQa = mode === 'qa';
  document.getElementById('prep-tab-qa').classList.toggle('active', isQa);
  document.getElementById('prep-tab-quiz').classList.toggle('active', !isQa);
  document.getElementById('interview-questions-list').classList.toggle('hidden', !isQa);
  document.getElementById('interview-quiz-panel').classList.toggle('hidden', isQa);
  if (isQa) {
    document.getElementById('quiz-score-pill').classList.add('hidden');
  }
}

function renderQuizList(quizItems) {
  state.currentQuiz = quizItems || [];
  const container = document.getElementById('interview-quiz-list');
  document.getElementById('quiz-score-pill').classList.add('hidden');
  document.getElementById('submit-quiz-btn').classList.remove('hidden');
  document.getElementById('retake-quiz-btn').classList.add('hidden');

  if (state.currentQuiz.length === 0) {
    container.innerHTML = '<p class="empty-state">No quiz questions available for this topic.</p>';
    return;
  }

  container.innerHTML = state.currentQuiz
    .map(
      (item, qIdx) => `
      <div class="quiz-card" data-q-idx="${qIdx}">
        <h4>Quiz Q${qIdx + 1}. ${escapeHtml(item.question)}</h4>
        <div class="quiz-options">
          ${item.options
            .map(
              (opt, oIdx) => `
              <label class="quiz-option" data-opt-idx="${oIdx}">
                <input type="radio" name="quiz-q-${qIdx}" value="${oIdx}" />
                <span>${escapeHtml(opt)}</span>
              </label>`
            )
            .join('')}
        </div>
        <div class="quiz-explanation hidden" id="quiz-exp-${qIdx}">
          💡 ${escapeHtml(item.explanation)}
        </div>
      </div>`
    )
    .join('');
}

function gradeQuiz() {
  if (!state.currentQuiz.length) return;
  let score = 0;

  state.currentQuiz.forEach((item, qIdx) => {
    const selected = document.querySelector(`input[name="quiz-q-${qIdx}"]:checked`);
    const selectedIdx = selected ? Number(selected.value) : -1;
    const card = document.querySelector(`.quiz-card[data-q-idx="${qIdx}"]`);
    const optionLabels = card.querySelectorAll('.quiz-option');

    optionLabels.forEach((lbl) => {
      const optIdx = Number(lbl.dataset.optIdx);
      lbl.classList.remove('correct', 'wrong');
      if (optIdx === item.correctIndex) {
        lbl.classList.add('correct');
      } else if (optIdx === selectedIdx && selectedIdx !== item.correctIndex) {
        lbl.classList.add('wrong');
      }
      lbl.querySelector('input').disabled = true;
    });

    if (selectedIdx === item.correctIndex) score++;
    document.getElementById(`quiz-exp-${qIdx}`).classList.remove('hidden');
  });

  const total = state.currentQuiz.length;
  const pct = Math.round((score / total) * 100);
  const pill = document.getElementById('quiz-score-pill');
  pill.textContent = `Score: ${score} / ${total} (${pct}%)`;
  pill.className = `chip ${pct >= 70 ? 'matched' : 'mid'}`;

  document.getElementById('submit-quiz-btn').classList.add('hidden');
  document.getElementById('retake-quiz-btn').classList.remove('hidden');
  showToast(`Quiz graded: ${score}/${total} (${pct}%)`);
}

async function loadInterviewQuestions(track = 'fullstack') {
  const data = await apiRequest(`/api/interview-prep?track=${encodeURIComponent(track)}`);
  const container = document.getElementById('interview-questions-list');
  container.innerHTML = data.questions
    .map(
      (item, idx) => `
      <div class="interview-card">
        <h4>Q${idx + 1}. ${escapeHtml(item.question)}</h4>
        <p class="muted" style="margin-bottom:8px"><strong>Key Focus:</strong> ${escapeHtml(item.focus)}</p>
        <div class="ai-note">💡 <strong>AI Answer Tip:</strong> ${escapeHtml(item.sampleTip)}</div>
      </div>`
    )
    .join('');

  renderQuizList(data.quiz || []);
}

/* -------------------- ADMIN PANEL (ADMIN ONLY) -------------------- */
async function loadAdminOverview() {
  if (state.currentUser?.role !== 'admin') return;
  const data = await apiRequest('/api/admin/overview');

  document.getElementById('admin-stat-students').textContent = data.stats.totalStudents;
  document.getElementById('admin-stat-opps').textContent = data.stats.totalOpportunities;
  document.getElementById('admin-stat-apps').textContent = data.stats.totalApplications;
  document.getElementById('admin-stat-offers').textContent = data.stats.totalOffers;

  const oppsTbody = document.getElementById('admin-opps-tbody');
  oppsTbody.innerHTML = data.opportunities.length
    ? data.opportunities
        .map(
          (opp) => `
          <tr>
            <td><strong>${escapeHtml(opp.title)}</strong></td>
            <td>${escapeHtml(opp.company)}</td>
            <td>${escapeHtml(opp.type)}</td>
            <td>${escapeHtml(opp.deadline)}</td>
            <td><button class="btn btn-danger admin-del-opp-btn" data-id="${escapeHtml(opp.id)}">Remove</button></td>
          </tr>`
        )
        .join('')
    : '<tr><td colspan="5" class="empty-state">No opportunities published.</td></tr>';

  const studentsTbody = document.getElementById('admin-students-tbody');
  studentsTbody.innerHTML = data.students.length
    ? data.students
        .map(
          (stu) => `
          <tr>
            <td><strong>${escapeHtml(stu.name)}</strong></td>
            <td>${escapeHtml(stu.email)}</td>
            <td>${escapeHtml(stu.branch)} • ${escapeHtml(stu.year)}</td>
            <td>${stu.applicationCount}</td>
            <td>
              <button
                class="btn btn-sm ${stu.active ? 'btn-outline' : 'btn-danger'} admin-toggle-student-btn"
                data-id="${escapeHtml(stu.id)}"
                data-active="${stu.active}"
              >
                ${stu.active ? 'Active' : 'Suspended'}
              </button>
            </td>
          </tr>`
        )
        .join('')
    : '<tr><td colspan="5" class="empty-state">No students registered yet.</td></tr>';
}

/* -------------------- EVENT LISTENERS & INIT -------------------- */
function bindEvents() {
  // Auth Tabs & Password Toggles
  document.querySelectorAll('[data-auth-tab]').forEach((tab) => {
    tab.addEventListener('click', () => switchAuthTab(tab.dataset.authTab));
  });

  document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.togglePw);
      input.type = input.type === 'password' ? 'text' : 'password';
    });
  });

  document.getElementById('demo-student-btn').addEventListener('click', () => {
    switchAuthTab('login');
    document.getElementById('login-email').value = 'student@interntrack.ai';
    document.getElementById('login-password').value = 'Student@123';
  });

  document.getElementById('demo-admin-btn').addEventListener('click', () => {
    switchAuthTab('login');
    document.getElementById('login-email').value = 'admin@interntrack.ai';
    document.getElementById('login-password').value = 'Admin@123';
  });

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('login-error');
    errBox.classList.add('hidden');
    const emailVal = document.getElementById('login-email').value;
    const rememberCb = document.getElementById('remember-email-cb');
    if (rememberCb && rememberCb.checked) {
      localStorage.setItem('it_remember_email', emailVal);
    } else {
      localStorage.removeItem('it_remember_email');
    }
    try {
      const { user } = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: emailVal,
          password: document.getElementById('login-password').value
        })
      });
      await enterWorkspace(user);
      showToast(`Welcome back, ${user.name}!`);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('register-error');
    errBox.classList.add('hidden');
    const first = document.getElementById('reg-first-name').value.trim();
    const last = document.getElementById('reg-last-name').value.trim();
    const fullName = [first, last].filter(Boolean).join(' ');
    try {
      const { user } = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: fullName,
          email: document.getElementById('reg-email').value,
          branch: document.getElementById('reg-branch').value,
          year: document.getElementById('reg-year').value,
          password: document.getElementById('reg-password').value
        })
      });
      e.target.reset();
      await enterWorkspace(user);
      showToast(`Account created! Welcome, ${user.name}!`);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  // Auth Visual Carousel Dots
  const slides = [
    'Tracking Careers,<br />Building Futures',
    'Smart ATS Scoring,<br />Zero Guesswork',
    'Private Vaults,<br />Admin-Verified Drives'
  ];
  document.querySelectorAll('.amu-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      const idx = Number(dot.dataset.slide);
      document.getElementById('amu-slide-text').innerHTML = slides[idx] || slides[0];
      document.querySelectorAll('.amu-dot').forEach((d) => d.classList.toggle('active', d === dot));
    });
  });

  document.getElementById('logout-btn').addEventListener('click', async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    handleSessionExpired();
    showToast('Signed out securely.');
  });

  // Theme Switcher
  const savedTheme = localStorage.getItem('it_theme') || 'emerald';
  if (savedTheme !== 'emerald') document.documentElement.setAttribute('data-theme', savedTheme);
  document.querySelectorAll('.theme-dot').forEach((dot) => {
    dot.classList.toggle('active', dot.dataset.theme === savedTheme);
    dot.addEventListener('click', () => {
      const theme = dot.dataset.theme;
      if (theme === 'emerald') document.documentElement.removeAttribute('data-theme');
      else document.documentElement.setAttribute('data-theme', theme);
      localStorage.setItem('it_theme', theme);
      document.querySelectorAll('.theme-dot').forEach((d) => d.classList.toggle('active', d === dot));
    });
  });

  // Navigation
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.jump));
  });

  document.getElementById('quick-add-btn').addEventListener('click', () => {
    switchView('tracker');
    document.getElementById('app-company').focus();
  });

  // Matcher
  document.querySelectorAll('.tag-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById('skills-input');
      const current = input.value.split(',').map((s) => s.trim()).filter(Boolean);
      if (!current.some((s) => s.toLowerCase() === btn.dataset.skill.toLowerCase())) {
        current.push(btn.dataset.skill);
        input.value = current.join(', ');
      }
      runAIMatch();
    });
  });

  document.getElementById('run-match-btn').addEventListener('click', runAIMatch);
  document.getElementById('filter-type').addEventListener('change', renderOpportunities);
  document.getElementById('filter-mode').addEventListener('change', renderOpportunities);

  document.getElementById('opportunities-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('.apply-track-btn');
    if (!btn) return;
    const opp = state.matchedOpportunities.find((o) => o.id === btn.dataset.oppId);
    if (!opp) return;

    await apiRequest('/api/applications', {
      method: 'POST',
      body: JSON.stringify({
        company: opp.company,
        role: opp.title,
        type: opp.type,
        status: 'Applied',
        deadline: opp.deadline,
        matchScore: opp.matchScore,
        notes: `Matched via InternTrack AI (${opp.matchScore}%)`
      })
    });
    await loadApplications();
    showToast(`Added ${opp.title} at ${opp.company} to your private tracker!`);
  });

  // Resume ATS
  document.getElementById('load-sample-resume').addEventListener('click', () => {
    document.getElementById('resume-textarea').value =
`EDUCATION
B.Tech in Computer Science (2023 - 2027) | CGPA: 8.7/10

SKILLS
JavaScript, HTML, CSS, React, Node.js, SQL, Git, Python

PROJECTS
InternTrack AI Web App
- Built a full-stack student internship portal using HTML, CSS, JavaScript, and Node.js.
- Implemented an ATS resume scoring engine that improved keyword match rates by 40%.
- Designed REST APIs for tracking 50+ student applications with JSON persistence.

EXPERIENCE
Web Development Club Lead
- Led 12 students to build 3 responsive campus websites and reduced page load time by 30%.`;
  });

  document.getElementById('analyze-resume-btn').addEventListener('click', handleAnalyzeResume);

  // Tracker CRUD
  document.getElementById('add-app-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await apiRequest('/api/applications', {
      method: 'POST',
      body: JSON.stringify({
        company: document.getElementById('app-company').value,
        role: document.getElementById('app-role').value,
        type: document.getElementById('app-type').value,
        status: document.getElementById('app-status').value,
        deadline: document.getElementById('app-deadline').value,
        notes: document.getElementById('app-notes').value,
        matchScore: 80
      })
    });
    e.target.reset();
    await loadApplications();
    showToast('Application saved privately!');
  });

  document.getElementById('tracker-filter-status').addEventListener('change', renderApplicationsTable);

  document.getElementById('applications-tbody').addEventListener('change', async (e) => {
    if (!e.target.classList.contains('status-select')) return;
    await apiRequest(`/api/applications/${e.target.dataset.id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: e.target.value })
    });
    await loadApplications();
    showToast('Status updated!');
  });

  document.getElementById('applications-tbody').addEventListener('click', async (e) => {
    if (!e.target.classList.contains('delete-app-btn')) return;
    await apiRequest(`/api/applications/${e.target.dataset.id}`, { method: 'DELETE' });
    await loadApplications();
    showToast('Application removed.');
  });

  // Interview Prep & Quiz
  document.getElementById('interview-track-select').addEventListener('change', (e) => {
    loadInterviewQuestions(e.target.value);
  });

  document.querySelectorAll('[data-prep-mode]').forEach((tab) => {
    tab.addEventListener('click', () => switchPrepMode(tab.dataset.prepMode));
  });

  document.getElementById('submit-quiz-btn').addEventListener('click', gradeQuiz);
  document.getElementById('retake-quiz-btn').addEventListener('click', () => {
    renderQuizList(state.currentQuiz);
  });

  document.getElementById('ai-coach-ask-btn').addEventListener('click', async () => {
    const question = document.getElementById('ai-coach-input').value.trim();
    if (!question) return showToast('Enter a question or draft answer first.');
    const btn = document.getElementById('ai-coach-ask-btn');
    const replyBox = document.getElementById('ai-coach-reply');
    btn.disabled = true;
    btn.textContent = 'Thinking...';
    try {
      const data = await apiRequest('/api/ai-coach', {
        method: 'POST',
        body: JSON.stringify({ question })
      });
      replyBox.textContent = data.reply;
      replyBox.classList.remove('hidden');
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Get AI Coaching Feedback';
    }
  });

  // Resume & CV Builder Events
  bindBuilderEvents();
  bindAssistantEvents();

  // Admin Panel Events
  document.getElementById('admin-add-opp-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/opportunities', {
        method: 'POST',
        body: JSON.stringify({
          title: document.getElementById('adm-opp-title').value,
          company: document.getElementById('adm-opp-company').value,
          type: document.getElementById('adm-opp-type').value,
          mode: document.getElementById('adm-opp-mode').value,
          location: document.getElementById('adm-opp-location').value,
          stipend: document.getElementById('adm-opp-stipend').value,
          deadline: document.getElementById('adm-opp-deadline').value,
          skills: document.getElementById('adm-opp-skills').value,
          description: document.getElementById('adm-opp-desc').value
        })
      });
      e.target.reset();
      await Promise.all([loadAdminOverview(), loadWorkspaceData()]);
      showToast('New opportunity published to all students!');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('admin-opps-tbody').addEventListener('click', async (e) => {
    const btn = e.target.closest('.admin-del-opp-btn');
    if (!btn) return;
    try {
      await apiRequest(`/api/admin/opportunities/${btn.dataset.id}`, { method: 'DELETE' });
      await Promise.all([loadAdminOverview(), loadWorkspaceData()]);
      showToast('Opportunity removed.');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('admin-students-tbody').addEventListener('click', async (e) => {
    const btn = e.target.closest('.admin-toggle-student-btn');
    if (!btn) return;
    const nextActive = btn.dataset.active !== 'true';
    try {
      await apiRequest(`/api/admin/students/${btn.dataset.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: nextActive })
      });
      await loadAdminOverview();
      showToast(`Student account ${nextActive ? 'activated' : 'suspended'}.`);
    } catch (err) {
      showToast(err.message);
    }
  });
}

/* -------------------- RESUME & CV BUILDER -------------------- */
const builderState = {
  docMode: 'resume',
  projects: [],
  experiences: []
};

function getBuilderStorageKey() {
  return `it_resume_${state.currentUser?.id || 'guest'}`;
}

function getBuilderFormValues() {
  return {
    docMode: builderState.docMode,
    name: document.getElementById('cv-name').value,
    headline: document.getElementById('cv-headline').value,
    email: document.getElementById('cv-email').value,
    phone: document.getElementById('cv-phone').value,
    location: document.getElementById('cv-location').value,
    links: document.getElementById('cv-links').value,
    summary: document.getElementById('cv-summary').value,
    degree: document.getElementById('cv-degree').value,
    college: document.getElementById('cv-college').value,
    gradYear: document.getElementById('cv-grad-year').value,
    cgpa: document.getElementById('cv-cgpa').value,
    skills: document.getElementById('cv-skills').value,
    certs: document.getElementById('cv-certs').value,
    projects: builderState.projects,
    experiences: builderState.experiences
  };
}

function setBuilderFormValues(data) {
  document.getElementById('cv-name').value = data.name || '';
  document.getElementById('cv-headline').value = data.headline || '';
  document.getElementById('cv-email').value = data.email || '';
  document.getElementById('cv-phone').value = data.phone || '';
  document.getElementById('cv-location').value = data.location || '';
  document.getElementById('cv-links').value = data.links || '';
  document.getElementById('cv-summary').value = data.summary || '';
  document.getElementById('cv-degree').value = data.degree || '';
  document.getElementById('cv-college').value = data.college || '';
  document.getElementById('cv-grad-year').value = data.gradYear || '';
  document.getElementById('cv-cgpa').value = data.cgpa || '';
  document.getElementById('cv-skills').value = data.skills || '';
  document.getElementById('cv-certs').value = data.certs || '';
  builderState.projects = Array.isArray(data.projects) ? data.projects : [];
  builderState.experiences = Array.isArray(data.experiences) ? data.experiences : [];
  switchDocMode(data.docMode || 'resume', false);
  renderBuilderDynamicLists();
  updateBuilderPreview();
}

function saveBuilderDraft() {
  if (!state.currentUser) return;
  localStorage.setItem(getBuilderStorageKey(), JSON.stringify(getBuilderFormValues()));
}

function initBuilderForUser(user) {
  const saved = localStorage.getItem(getBuilderStorageKey());
  if (saved) {
    try {
      setBuilderFormValues(JSON.parse(saved));
      return;
    } catch {
      // Fallback to fresh user defaults
    }
  }
  setBuilderFormValues({
    docMode: 'resume',
    name: user?.name || '',
    headline: 'Software Engineering Intern / Final Year Student',
    email: user?.email || '',
    phone: '',
    location: '',
    links: '',
    summary: '',
    degree: user?.branch ? `B.Tech in ${user.branch}` : '',
    college: '',
    gradYear: '2023 – 2027',
    cgpa: '',
    skills: 'JavaScript, HTML, CSS, React, Node.js, SQL, Git',
    certs: '',
    projects: [{ title: '', stack: '', bullets: '' }],
    experiences: []
  });
}

function switchDocMode(mode, shouldSave = true) {
  builderState.docMode = mode === 'cv' ? 'cv' : 'resume';
  const isCv = builderState.docMode === 'cv';
  document.getElementById('doc-mode-resume').classList.toggle('active', !isCv);
  document.getElementById('doc-mode-cv').classList.toggle('active', isCv);
  document.getElementById('cv-certs-group').classList.toggle('hidden', !isCv);
  document.getElementById('prev-certs-sec').classList.toggle('hidden', !isCv);
  if (shouldSave) {
    saveBuilderDraft();
    updateBuilderPreview();
  }
}

function renderBuilderDynamicLists() {
  const projContainer = document.getElementById('builder-projects-list');
  projContainer.innerHTML = builderState.projects
    .map(
      (p, idx) => `
      <div class="builder-item-box" data-proj-idx="${idx}">
        <div class="builder-item-top">
          <strong>Project ${idx + 1}</strong>
          <button type="button" class="btn btn-danger remove-proj-btn" data-idx="${idx}">Remove</button>
        </div>
        <div class="form-grid compact-grid">
          <input type="text" class="proj-title-inp" data-idx="${idx}" value="${escapeHtml(p.title)}" placeholder="Project Title" />
          <input type="text" class="proj-stack-inp" data-idx="${idx}" value="${escapeHtml(p.stack)}" placeholder="Tech Stack (e.g. React, Node.js)" />
        </div>
        <textarea class="proj-bullets-inp" data-idx="${idx}" rows="2" placeholder="One achievement per line (e.g. Built REST APIs reducing latency by 35%)">${escapeHtml(p.bullets)}</textarea>
      </div>`
    )
    .join('');

  const expContainer = document.getElementById('builder-exp-list');
  expContainer.innerHTML = builderState.experiences
    .map(
      (exp, idx) => `
      <div class="builder-item-box" data-exp-idx="${idx}">
        <div class="builder-item-top">
          <strong>Experience ${idx + 1}</strong>
          <button type="button" class="btn btn-danger remove-exp-btn" data-idx="${idx}">Remove</button>
        </div>
        <div class="form-grid compact-grid">
          <input type="text" class="exp-role-inp" data-idx="${idx}" value="${escapeHtml(exp.role)}" placeholder="Role (e.g. Web Dev Intern)" />
          <input type="text" class="exp-org-inp" data-idx="${idx}" value="${escapeHtml(exp.org)}" placeholder="Company / Club" />
        </div>
        <input type="text" class="exp-dur-inp" data-idx="${idx}" value="${escapeHtml(exp.duration)}" placeholder="Duration (e.g. May 2026 – Jul 2026)" />
        <textarea class="exp-bullets-inp" data-idx="${idx}" rows="2" placeholder="One bullet per line">${escapeHtml(exp.bullets)}</textarea>
      </div>`
    )
    .join('');
}

function updateBuilderPreview() {
  const d = getBuilderFormValues();
  document.getElementById('prev-name').textContent = d.name || 'Your Full Name';
  document.getElementById('prev-headline').textContent = d.headline || 'Target Role';
  const contactParts = [d.email, d.phone, d.location, d.links].filter(Boolean);
  document.getElementById('prev-contact').textContent = contactParts.join(' • ') || 'email@college.edu • Phone • Location';

  const summarySec = document.getElementById('prev-summary-sec');
  summarySec.classList.toggle('hidden', !d.summary.trim());
  document.getElementById('prev-summary').textContent = d.summary;

  document.getElementById('prev-degree').textContent = d.degree || 'Degree & Branch';
  document.getElementById('prev-grad-year').textContent = d.gradYear || '';
  document.getElementById('prev-college').textContent = d.college || 'Institution';
  document.getElementById('prev-cgpa').textContent = d.cgpa ? `CGPA / Score: ${d.cgpa}` : '';
  document.getElementById('prev-skills').textContent = d.skills || 'Add your technical skills';

  const activeExp = d.experiences.filter((e) => e.role || e.org);
  document.getElementById('prev-exp-sec').classList.toggle('hidden', activeExp.length === 0);
  document.getElementById('prev-exp-list').innerHTML = activeExp
    .map((e) => {
      const bullets = String(e.bullets || '').split('\n').map((b) => b.trim()).filter(Boolean);
      return `
        <div class="cv-entry">
          <div class="cv-row-between">
            <strong>${escapeHtml(e.role)} ${e.org ? `— ${escapeHtml(e.org)}` : ''}</strong>
            <span class="muted-line">${escapeHtml(e.duration)}</span>
          </div>
          ${bullets.length ? `<ul>${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
        </div>`;
    })
    .join('');

  const activeProj = d.projects.filter((p) => p.title || p.bullets);
  document.getElementById('prev-proj-sec').classList.toggle('hidden', activeProj.length === 0);
  document.getElementById('prev-proj-list').innerHTML = activeProj
    .map((p) => {
      const bullets = String(p.bullets || '').split('\n').map((b) => b.trim()).filter(Boolean);
      return `
        <div class="cv-entry">
          <div class="cv-row-between">
            <strong>${escapeHtml(p.title || 'Project')}</strong>
            <span class="muted-line">${escapeHtml(p.stack)}</span>
          </div>
          ${bullets.length ? `<ul>${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
        </div>`;
    })
    .join('');

  if (builderState.docMode === 'cv') {
    const certs = String(d.certs || '').split('\n').map((c) => c.trim()).filter(Boolean);
    document.getElementById('prev-certs-sec').classList.toggle('hidden', certs.length === 0);
    document.getElementById('prev-certs-list').innerHTML = certs.map((c) => `<li>${escapeHtml(c)}</li>`).join('');
  }
}

function buildPlainTextResume() {
  const d = getBuilderFormValues();
  const lines = [
    d.name,
    d.headline,
    [d.email, d.phone, d.location, d.links].filter(Boolean).join(' | '),
    ''
  ];
  if (d.summary.trim()) lines.push('SUMMARY', d.summary.trim(), '');
  lines.push('EDUCATION', `${d.degree} | ${d.college} (${d.gradYear}) ${d.cgpa ? '| ' + d.cgpa : ''}`, '');
  lines.push('SKILLS', d.skills, '');
  if (d.experiences.some((e) => e.role || e.org)) {
    lines.push('EXPERIENCE');
    d.experiences.forEach((e) => {
      if (!e.role && !e.org) return;
      lines.push(`${e.role} - ${e.org} (${e.duration})`);
      String(e.bullets || '').split('\n').filter(Boolean).forEach((b) => lines.push(`- ${b.trim()}`));
    });
    lines.push('');
  }
  if (d.projects.some((p) => p.title || p.bullets)) {
    lines.push('PROJECTS');
    d.projects.forEach((p) => {
      if (!p.title && !p.bullets) return;
      lines.push(`${p.title} (${p.stack})`);
      String(p.bullets || '').split('\n').filter(Boolean).forEach((b) => lines.push(`- ${b.trim()}`));
    });
    lines.push('');
  }
  if (d.docMode === 'cv' && d.certs.trim()) {
    lines.push('CERTIFICATIONS & ACHIEVEMENTS');
    d.certs.split('\n').filter(Boolean).forEach((c) => lines.push(`- ${c.trim()}`));
  }
  return lines.join('\n');
}

function bindBuilderEvents() {
  const staticIds = [
    'cv-name', 'cv-headline', 'cv-email', 'cv-phone', 'cv-location', 'cv-links',
    'cv-summary', 'cv-degree', 'cv-college', 'cv-grad-year', 'cv-cgpa', 'cv-skills', 'cv-certs'
  ];
  staticIds.forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      saveBuilderDraft();
      updateBuilderPreview();
    });
  });

  document.querySelectorAll('[data-doc-mode]').forEach((btn) => {
    btn.addEventListener('click', () => switchDocMode(btn.dataset.docMode));
  });

  document.getElementById('add-project-btn').addEventListener('click', () => {
    builderState.projects.push({ title: '', stack: '', bullets: '' });
    renderBuilderDynamicLists();
    saveBuilderDraft();
    updateBuilderPreview();
  });

  document.getElementById('add-exp-btn').addEventListener('click', () => {
    builderState.experiences.push({ role: '', org: '', duration: '', bullets: '' });
    renderBuilderDynamicLists();
    saveBuilderDraft();
    updateBuilderPreview();
  });

  document.getElementById('builder-projects-list').addEventListener('input', (e) => {
    const idx = Number(e.target.dataset.idx);
    if (Number.isNaN(idx) || !builderState.projects[idx]) return;
    if (e.target.classList.contains('proj-title-inp')) builderState.projects[idx].title = e.target.value;
    if (e.target.classList.contains('proj-stack-inp')) builderState.projects[idx].stack = e.target.value;
    if (e.target.classList.contains('proj-bullets-inp')) builderState.projects[idx].bullets = e.target.value;
    saveBuilderDraft();
    updateBuilderPreview();
  });

  document.getElementById('builder-projects-list').addEventListener('click', (e) => {
    const btn = e.target.closest('.remove-proj-btn');
    if (!btn) return;
    builderState.projects.splice(Number(btn.dataset.idx), 1);
    renderBuilderDynamicLists();
    saveBuilderDraft();
    updateBuilderPreview();
  });

  document.getElementById('builder-exp-list').addEventListener('input', (e) => {
    const idx = Number(e.target.dataset.idx);
    if (Number.isNaN(idx) || !builderState.experiences[idx]) return;
    if (e.target.classList.contains('exp-role-inp')) builderState.experiences[idx].role = e.target.value;
    if (e.target.classList.contains('exp-org-inp')) builderState.experiences[idx].org = e.target.value;
    if (e.target.classList.contains('exp-dur-inp')) builderState.experiences[idx].duration = e.target.value;
    if (e.target.classList.contains('exp-bullets-inp')) builderState.experiences[idx].bullets = e.target.value;
    saveBuilderDraft();
    updateBuilderPreview();
  });

  document.getElementById('builder-exp-list').addEventListener('click', (e) => {
    const btn = e.target.closest('.remove-exp-btn');
    if (!btn) return;
    builderState.experiences.splice(Number(btn.dataset.idx), 1);
    renderBuilderDynamicLists();
    saveBuilderDraft();
    updateBuilderPreview();
  });

  document.getElementById('builder-sample-btn').addEventListener('click', () => {
    setBuilderFormValues({
      docMode: builderState.docMode,
      name: state.currentUser?.name || 'Aarav Sharma',
      headline: 'Software Engineering Intern',
      email: state.currentUser?.email || 'student@interntrack.ai',
      phone: '+91 98765 43210',
      location: 'Bengaluru, India',
      links: 'github.com/aarav | linkedin.com/in/aarav',
      summary: 'Pre-final year Computer Science student experienced in building full-stack web apps, REST APIs, and AI-assisted student tools.',
      degree: 'B.Tech in Computer Science & Engineering',
      college: 'National Institute of Technology',
      gradYear: '2023 – 2027',
      cgpa: '8.8 / 10',
      skills: 'JavaScript, HTML, CSS, React, Node.js, Python, SQL, Git',
      certs: 'AWS Certified Cloud Practitioner (2026)\nFinalist, Smart India Hackathon (2025)',
      projects: [
        {
          title: 'InternTrack AI — Internship & Placement Portal',
          stack: 'HTML, CSS, JavaScript, Node.js',
          bullets: 'Built a full-stack application tracker with role-based authentication and private student vaults.\nImplemented an ATS resume analyzer and AI skill-matching engine improving readiness scores by 40%.'
        }
      ],
      experiences: [
        {
          role: 'Web Development Lead',
          org: 'Campus Tech Club',
          duration: 'Aug 2025 – Present',
          bullets: 'Led 12 students to launch 3 campus portals and reduced page load latency by 30%.'
        }
      ]
    });
    saveBuilderDraft();
    showToast('Sample Resume / CV loaded!');
  });

  document.getElementById('builder-copy-btn').addEventListener('click', async () => {
    const text = buildPlainTextResume();
    await navigator.clipboard.writeText(text);
    showToast('Resume text copied to clipboard!');
  });

  document.getElementById('builder-ats-btn').addEventListener('click', () => {
    document.getElementById('resume-textarea').value = buildPlainTextResume();
    switchView('resume');
    handleAnalyzeResume();
  });

  document.getElementById('builder-print-btn').addEventListener('click', () => {
    window.print();
  });
}

function bindAssistantEvents() {
  const fab = document.getElementById('ai-fab');
  const drawer = document.getElementById('ai-drawer');
  const closeBtn = document.getElementById('ai-drawer-close');
  const form = document.getElementById('ai-chat-form');
  const input = document.getElementById('ai-chat-input');
  const messages = document.getElementById('ai-chat-messages');

  const appendMsg = (text, sender) => {
    const div = document.createElement('div');
    div.className = `ai-msg ${sender}`;
    div.textContent = text;
    messages.appendChild(div);
    messages.scrollTop = messages.scrollHeight;
    return div;
  };

  const askAssistant = async (text) => {
    appendMsg(text, 'user');
    const typing = appendMsg('Thinking...', 'bot');
    try {
      const data = await apiRequest('/api/assistant', {
        method: 'POST',
        body: JSON.stringify({ message: text })
      });
      typing.textContent = data.reply;
    } catch (err) {
      typing.textContent = `Error: ${err.message}`;
    }
  };

  fab.addEventListener('click', () => {
    drawer.classList.toggle('hidden');
    if (!drawer.classList.contains('hidden')) input.focus();
  });

  closeBtn.addEventListener('click', () => drawer.classList.add('hidden'));

  document.querySelectorAll('.ai-quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => askAssistant(chip.dataset.q));
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = input.value.trim();
    if (!msg) return;
    input.value = '';
    await askAssistant(msg);
  });
}

async function init() {
  bindEvents();
  const savedEmail = localStorage.getItem('it_remember_email');
  if (savedEmail) {
    document.getElementById('login-email').value = savedEmail;
  }
  try {
    const { user } = await apiRequest('/api/auth/me');
    await enterWorkspace(user);
  } catch {
    handleSessionExpired();
  }
}

init();
