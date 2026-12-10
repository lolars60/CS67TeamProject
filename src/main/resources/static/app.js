// STRIDE//OPS — Multi-Account & Multi-Week Training Logbook
// Thin UI controller: DOM rendering and REST fetch() calls only.
// All math, shoe totals, and weekly aggregations live in Java (TrainingLogService).

let CURRENT_ATHLETE = 'Carter';
const SEASON_START = '2026-11-30';
const TOTAL_WEEKS = 14;
let DEFAULT_WEEK_GOAL = 55;

const AUTH_STORAGE_KEY = 'strideops_signed_in_athlete';
let currentAccount = null;
let authMode = 'login';
let authModalForced = false;

let currentWeekNumber = 1;
let weeklyGoalsByWeek = {};
let cachedRuns = [];
let dailyLogsByDate = {};
let currentInjuryDateIso = SEASON_START;

const commentDebounceTimers = {};
let calcDebounceTimer = null;

// Computes timezone-safe week bounds and 7 ISO dates (YYYY-MM-DD) for week 1..TOTAL_WEEKS
function getWeekRange(weekNumber) {
  const wk = Math.min(TOTAL_WEEKS, Math.max(1, Number(weekNumber) || 1));
  const [y, m, d] = SEASON_START.split('-').map(Number);
  const startMs = Date.UTC(y, m - 1, d + (wk - 1) * 7);
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(startMs + i * 86400000);
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    dates.push(`${yy}-${mm}-${dd}`);
  }
  return {
    weekNumber: wk,
    startDate: dates[0],
    endDate: dates[6],
    dates
  };
}

function getGoalForWeek(weekNumber = currentWeekNumber) {
  return weeklyGoalsByWeek[weekNumber] !== undefined
    ? weeklyGoalsByWeek[weekNumber]
    : DEFAULT_WEEK_GOAL;
}

async function loadWeeklyGoals() {
  if (!CURRENT_ATHLETE) return;
  const response = await fetch(`/api/weekly-goals?athleteName=${encodeURIComponent(CURRENT_ATHLETE)}`);
  if (!response.ok) {
    throw new Error(`GET /api/weekly-goals failed: ${response.status}`);
  }
  const goals = await response.json();
  weeklyGoalsByWeek = goals && typeof goals === 'object' ? goals : {};
  syncWeeklyGoalDisplay();
}

function syncWeeklyGoalDisplay(weekNumber = currentWeekNumber) {
  const goal = getGoalForWeek(weekNumber);
  const input = document.getElementById('weekly-goal-input');
  if (input) input.value = goal;

  const subtitle = document.getElementById('chart-goal-subtitle');
  if (subtitle) subtitle.textContent = `Daily mileage vs ${goal} mi target baseline`;

  const badge = document.getElementById('table-goal-badge');
  if (badge) badge.textContent = `Mileage Goal: ${Number(goal).toFixed(2)} mi`;
}

window.saveWeeklyGoal = async function(rawValue) {
  const goal = parseFloat(rawValue);
  if (!Number.isFinite(goal) || goal < 0) {
    syncWeeklyGoalDisplay(currentWeekNumber);
    return;
  }

  const weekNumber = currentWeekNumber;
  const hadPreviousGoal = Object.prototype.hasOwnProperty.call(weeklyGoalsByWeek, weekNumber);
  const previousGoal = weeklyGoalsByWeek[weekNumber];
  weeklyGoalsByWeek[weekNumber] = goal;
  syncWeeklyGoalDisplay(weekNumber);

  try {
    const response = await fetch('/api/weekly-goals', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        athleteName: CURRENT_ATHLETE,
        weekNumber,
        mileageGoal: goal
      })
    });
    if (!response.ok) {
      const message = await response.text();
      throw new Error(`PUT /api/weekly-goals failed: ${response.status} ${message}`);
    }

    const savedGoal = await response.json();
    weeklyGoalsByWeek[weekNumber] = savedGoal.mileageGoal;
    if (weekNumber === currentWeekNumber) {
      syncWeeklyGoalDisplay(weekNumber);
    }
    await refreshSummary();
    if (teamState.athletes.length > 0) {
      await fetchAndRenderTeamLogbook();
    }
  } catch (error) {
    if (hadPreviousGoal) {
      weeklyGoalsByWeek[weekNumber] = previousGoal;
    } else {
      delete weeklyGoalsByWeek[weekNumber];
    }
    if (weekNumber === currentWeekNumber) {
      syncWeeklyGoalDisplay(weekNumber);
    }
    console.error('Failed to save weekly goal:', error);
    alert(`Failed to save this weekly mileage goal: ${error.message}`);
  }
};

function getTodayIso() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getCurrentSeasonWeek(dateIso = getTodayIso()) {
  const [year, month, day] = dateIso.split('-').map(Number);
  const targetUtcMs = Date.UTC(year, month - 1, day);
  const [seasonYear, seasonMonth, seasonDay] = SEASON_START.split('-').map(Number);
  const seasonStartUtcMs = Date.UTC(seasonYear, seasonMonth - 1, seasonDay);
  const weekNumber = Math.floor((targetUtcMs - seasonStartUtcMs) / (7 * 86400000)) + 1;
  return Math.min(TOTAL_WEEKS, Math.max(1, weekNumber));
}

// ==========================================
// 1. GLOBAL WINDOW-ATTACHED MODAL & WEEK HANDLERS
// ==========================================

// Opens the Add Run modal and pre-fills date/slot/athlete
window.openAddRunModal = function(arg1, arg2, athleteOverride) {
  const activeWeek = getWeekRange(currentWeekNumber);
  const todayIso = getTodayIso();
  let defaultDate = activeWeek.dates.includes(todayIso) ? todayIso : activeWeek.startDate;
  let defaultSlot = 'Run 1';
  const targetAthlete = (typeof athleteOverride === 'string' && athleteOverride.trim())
    ? athleteOverride.trim()
    : CURRENT_ATHLETE;

  if (typeof arg1 === 'string' && arg1) {
    defaultDate = arg1;
    if (typeof arg2 === 'string' && arg2) {
      defaultSlot = arg2;
    }
  } else if (arg1 && typeof arg1 === 'object' && arg1.getAttribute) {
    defaultDate = arg1.getAttribute('data-date') || defaultDate;
    defaultSlot = arg1.getAttribute('data-run-type') || arg1.getAttribute('data-slot') || defaultSlot;
  }

  const form = document.getElementById('run-modal-form');
  if (form) form.reset();

  const idEl = document.getElementById('modal-run-id');
  if (idEl) idEl.value = '';

  const athleteEl = document.getElementById('modal-athlete-name');
  if (athleteEl) athleteEl.value = targetAthlete;

  const titleEl = document.getElementById('modal-title');
  if (titleEl) titleEl.textContent = targetAthlete === CURRENT_ATHLETE ? 'Log Training Run' : `Log Run — ${targetAthlete}`;

  const isoDate = normalizeDateToIso(defaultDate);
  const dateEl = document.getElementById('modal-date');
  if (dateEl) dateEl.value = isoDate;

  const slotEl = document.getElementById('modal-run-type');
  if (slotEl) slotEl.value = defaultSlot || 'Run 1';

  const typeEl = document.getElementById('modal-workout-type');
  if (typeEl) typeEl.value = 'Normal Run';

  const milesEl = document.getElementById('modal-miles');
  if (milesEl) milesEl.value = '';

  const timeEl = document.getElementById('modal-time');
  if (timeEl) timeEl.value = '';

  const paceEl = document.getElementById('modal-pace');
  if (paceEl) paceEl.value = '';

  const shoeEl = document.getElementById('modal-shoe');
  if (shoeEl) shoeEl.value = '';

  const pubEl = document.getElementById('modal-public-comment');
  if (pubEl) pubEl.value = '';

  const privEl = document.getElementById('modal-private-comment');
  if (privEl) privEl.value = '';

  const calcStatus = document.getElementById('modal-calc-status');
  if (calcStatus) calcStatus.textContent = 'Fill any 2 to auto-solve 3rd';

  const badgeEl = document.getElementById('modal-run-badge');
  if (badgeEl) badgeEl.textContent = `${formatIsoToShort(isoDate)} — ${defaultSlot}`;

  const deleteBtn = document.getElementById('modal-delete-btn');
  if (deleteBtn) deleteBtn.classList.add('hidden');

  showModalDialog();
};

// Closes the Add/Edit Run modal
window.closeAddRunModal = function() {
  const modalWrapper = document.getElementById('run-edit-modal-wrapper');
  const modalDialog = document.getElementById('run-edit-dialog');

  if (modalWrapper) {
    modalWrapper.classList.add('opacity-0', 'pointer-events-none');
  }
  if (modalDialog) {
    modalDialog.classList.remove('scale-100');
    modalDialog.classList.add('scale-95');
  }
};

// Opens the Edit Run modal populated with the selected run's saved data
window.openEditRunModal = function(runId) {
  const run = cachedRuns.find(r => String(r.id) === String(runId));
  if (!run) return;

  const idEl = document.getElementById('modal-run-id');
  if (idEl) idEl.value = run.id;

  const titleEl = document.getElementById('modal-title');
  if (titleEl) titleEl.textContent = 'Edit Training Run';

  const dateEl = document.getElementById('modal-date');
  if (dateEl) dateEl.value = run.runDate || getWeekRange(currentWeekNumber).startDate;

  const slotEl = document.getElementById('modal-run-type');
  if (slotEl) slotEl.value = run.sessionSlot || 'Run 1';

  const typeEl = document.getElementById('modal-workout-type');
  if (typeEl) typeEl.value = run.workoutType || 'Normal Run';

  const milesEl = document.getElementById('modal-miles');
  if (milesEl) milesEl.value = run.mileage != null ? run.mileage : '';

  const timeEl = document.getElementById('modal-time');
  if (timeEl) timeEl.value = run.totalTime || '';

  const paceEl = document.getElementById('modal-pace');
  if (paceEl) paceEl.value = run.pace || '';

  const athleteEl = document.getElementById('modal-athlete-name');
  if (athleteEl) athleteEl.value = run.athleteName || CURRENT_ATHLETE;

  const shoeEl = document.getElementById('modal-shoe');
  if (shoeEl) shoeEl.value = run.shoe || '';

  const pubEl = document.getElementById('modal-public-comment');
  if (pubEl) pubEl.value = run.publicComment || '';

  const privEl = document.getElementById('modal-private-comment');
  if (privEl) privEl.value = run.privateComment || '';

  const calcStatus = document.getElementById('modal-calc-status');
  if (calcStatus) calcStatus.textContent = 'Fill any 2 to auto-solve 3rd';

  const badgeEl = document.getElementById('modal-run-badge');
  if (badgeEl) badgeEl.textContent = `${formatIsoToShort(run.runDate)} — ${run.sessionSlot || 'Run 1'}`;

  const deleteBtn = document.getElementById('modal-delete-btn');
  if (deleteBtn) deleteBtn.classList.remove('hidden');

  showModalDialog();
};

// Debounces 3-way calculator inputs before calling Java POST /api/calculator/solve
window.onCalcInput = function(changedField) {
  clearTimeout(calcDebounceTimer);
  calcDebounceTimer = setTimeout(() => {
    requestBackendCalculation(changedField);
  }, 300);
};

// Calls Java backend to calculate whichever of mileage, pace, or totalTime is missing
async function requestBackendCalculation(changedField) {
  const milesInput = document.getElementById('modal-miles');
  const timeInput = document.getElementById('modal-time');
  const paceInput = document.getElementById('modal-pace');
  const statusEl = document.getElementById('modal-calc-status');

  if (!milesInput || !timeInput || !paceInput) return;

  const milesVal = parseFloat(milesInput.value);
  const timeVal = timeInput.value.trim();
  const paceVal = paceInput.value.trim();

  const hasMiles = !isNaN(milesVal) && milesVal > 0;
  const hasTime = timeVal.length > 0 && timeVal !== '—' && timeVal !== '-';
  const hasPace = paceVal.length > 0 && paceVal !== '—' && paceVal !== '-';

  const count = (hasMiles ? 1 : 0) + (hasTime ? 1 : 0) + (hasPace ? 1 : 0);

  if (count !== 2) {
    if (statusEl && count < 2) {
      statusEl.textContent = 'Fill any 2 to auto-solve 3rd';
    }
    return;
  }

  try {
    const res = await fetch('/api/calculator/solve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mileage: hasMiles ? milesVal : null,
        pace: hasPace ? paceVal : null,
        totalTime: hasTime ? timeVal : null
      })
    });

    if (res.ok) {
      const data = await res.json();
      if (data.calculatedField === 'totalTime' && !hasTime) {
        timeInput.value = data.totalTime;
        if (statusEl) statusEl.textContent = `Auto-calculated Duration: ${data.totalTime}`;
      } else if (data.calculatedField === 'pace' && !hasPace) {
        paceInput.value = data.pace;
        if (statusEl) statusEl.textContent = `Auto-calculated Pace: ${data.pace}/mi`;
      } else if (data.calculatedField === 'mileage' && !hasMiles) {
        milesInput.value = Number(data.mileage).toFixed(2);
        if (statusEl) statusEl.textContent = `Auto-calculated Distance: ${milesInput.value} mi`;
      }
    }
  } catch (err) {
    console.warn('Backend calculation request failed:', err);
  }
}

// Saves a run using POST /api/runs (new) or PUT /api/runs/{id} (in-place edit)
window.saveRun = async function(event) {
  if (event) event.preventDefault();

  const idEl = document.getElementById('modal-run-id');
  const runId = idEl ? idEl.value : '';

  const dateInput = document.getElementById('modal-date');
  const slotInput = document.getElementById('modal-run-type');
  const workoutTypeInput = document.getElementById('modal-workout-type');
  const milesInput = document.getElementById('modal-miles');
  const timeInput = document.getElementById('modal-time');
  const paceInput = document.getElementById('modal-pace');
  const shoeInput = document.getElementById('modal-shoe');
  const athleteInput = document.getElementById('modal-athlete-name');
  const pubInput = document.getElementById('modal-public-comment');
  const privInput = document.getElementById('modal-private-comment');

  const miles = parseFloat(milesInput ? milesInput.value : '0') || null;
  const timeStr = timeInput ? timeInput.value.trim() : '';
  const paceStr = paceInput ? paceInput.value.trim() : '';
  const shoeStr = shoeInput ? shoeInput.value.trim() : '';
  const targetAthlete = (athleteInput && athleteInput.value.trim()) ? athleteInput.value.trim() : CURRENT_ATHLETE;
  const publicComment = pubInput ? pubInput.value.trim() : '';
  const privateComment = privInput ? privInput.value.trim() : '';

  const payload = {
    athleteName: targetAthlete,
    runDate: normalizeDateToIso(dateInput ? dateInput.value : getWeekRange(currentWeekNumber).startDate),
    sessionSlot: slotInput ? slotInput.value : 'Run 1',
    mileage: miles,
    pace: paceStr || null,
    totalTime: timeStr || null,
    workoutType: workoutTypeInput ? workoutTypeInput.value : 'Normal Run',
    shoe: shoeStr || null,
    publicComment: publicComment || null,
    privateComment: privateComment || null
  };

  const filledMetrics = [milesInput && milesInput.value.trim(), paceStr, timeStr].filter(Boolean).length;
  if ((!Number.isFinite(payload.mileage) || payload.mileage <= 0) && filledMetrics < 2) {
    alert('Enter a positive mileage or fill in at least two of mileage, pace, and total time.');
    return;
  }

  try {
    const url = runId ? `/api/runs/${runId}` : '/api/runs';
    const method = runId ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      const errorMessage = await res.text();
      throw new Error(`Failed to save run (HTTP ${res.status}): ${errorMessage || 'No response message.'}`);
    }

    window.closeAddRunModal();

    let targetWeek = null;
    for (let weekNumber = 1; weekNumber <= TOTAL_WEEKS; weekNumber++) {
      const week = getWeekRange(weekNumber);
      if (payload.runDate >= week.startDate && payload.runDate <= week.endDate) {
        targetWeek = week;
        break;
      }
    }

    if (targetWeek && targetWeek.weekNumber !== currentWeekNumber) {
      currentWeekNumber = targetWeek.weekNumber;
      updateWeekChrome(targetWeek);
      renderWeekTableSkeleton(targetWeek.dates);
      renderWeeklyChartSkeleton(targetWeek.dates);
    } else if (!targetWeek) {
      alert(`Run saved for ${payload.runDate}, outside the displayed season range (${SEASON_START} to ${getWeekRange(TOTAL_WEEKS).endDate}).`);
    }

    await fetchAndRenderAll();
    if (teamState.currentView === 'team-logbook' || teamState.athletes.length > 0) {
      teamState.expandedAthlete = targetAthlete;
      await fetchAndRenderTeamLogbook();
    }
  } catch (err) {
    console.error('Save run failed:', err);
    alert(`Failed to save run to backend database. ${err.message || 'Please check console.'}`);
  }
};

// Deletes a run via DELETE /api/runs/{id}
window.handleModalDelete = async function() {
  const idEl = document.getElementById('modal-run-id');
  const runId = idEl ? idEl.value : '';
  if (!runId) return;

  if (!confirm('Are you sure you want to delete this run?')) {
    return;
  }

  try {
    const res = await fetch(`/api/runs/${runId}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) {
      throw new Error(`Delete failed: ${res.status}`);
    }

    window.closeAddRunModal();
    await fetchAndRenderAll();
    if (teamState.currentView === 'team-logbook' || teamState.athletes.length > 0) {
      await fetchAndRenderTeamLogbook();
    }
  } catch (err) {
    console.error('Delete run failed:', err);
    alert('Failed to delete run from backend database.');
  }
};

// ==========================================
// 2. INJURY TELEMETRY MODAL HANDLERS
// ==========================================

// Opens the injury modal for a date ("YYYY-MM-DD") and loads values from dailyLogsByDate
window.openInjuryModal = function(dateIso) {
  const iso = normalizeDateToIso(dateIso);
  currentInjuryDateIso = iso;

  const modalWrapper = document.getElementById('injury-modal-wrapper');
  if (!modalWrapper) return;

  const log = getOrInitDailyLog(iso);

  const dateBadge = document.getElementById('injury-modal-date-badge');
  if (dateBadge) dateBadge.textContent = `${formatIsoToShort(iso)} — Health Status`;

  const areaEl = document.getElementById('injury-problem-area');
  if (areaEl) areaEl.value = log.injuryArea || 'None';

  const sideEl = document.getElementById('injury-side-location');
  if (sideEl) sideEl.value = log.injurySide || 'Bilateral';

  const painSlider = document.getElementById('injury-pain-slider');
  if (painSlider) {
    painSlider.value = log.injuryPainLevel != null ? log.injuryPainLevel : 0;
    window.updatePainScoreDisplay(painSlider.value);
  }

  const actionEl = document.getElementById('injury-action-status');
  if (actionEl) actionEl.value = log.injuryAction || 'Cleared';

  const notesEl = document.getElementById('injury-symptom-notes');
  if (notesEl) notesEl.value = log.injuryNotes || '';

  modalWrapper.classList.remove('hidden');
};

// Closes the injury telemetry modal
window.closeInjuryModal = function() {
  const modalWrapper = document.getElementById('injury-modal-wrapper');
  if (modalWrapper) modalWrapper.classList.add('hidden');
};

window.toggleNoIssuesState = function() {
  window.markAsNoIssues();
};

// Resets injury modal inputs to healthy/cleared defaults
window.markAsNoIssues = function() {
  const areaEl = document.getElementById('injury-problem-area');
  if (areaEl) areaEl.value = 'None';
  const sideEl = document.getElementById('injury-side-location');
  if (sideEl) sideEl.value = 'Bilateral';
  const painSlider = document.getElementById('injury-pain-slider');
  if (painSlider) {
    painSlider.value = 0;
    window.updatePainScoreDisplay(0);
  }
  const actionEl = document.getElementById('injury-action-status');
  if (actionEl) actionEl.value = 'Cleared';
  const notesEl = document.getElementById('injury-symptom-notes');
  if (notesEl) notesEl.value = '';
};

// Updates the live pain score label in the injury modal
window.updatePainScoreDisplay = function(val) {
  const display = document.getElementById('pain-score-display');
  if (!display) return;
  const num = parseInt(val, 10) || 0;
  let label = 'None';
  if (num === 0) label = 'None';
  else if (num <= 3) label = 'Mild';
  else if (num <= 6) label = 'Moderate';
  else label = 'Severe';
  display.textContent = `${num} / 10 — ${label}`;
};

// Persists injury fields via PUT /api/daily-logs and re-renders that day's badge
window.saveInjuryReport = async function() {
  const areaEl = document.getElementById('injury-problem-area');
  const sideEl = document.getElementById('injury-side-location');
  const painSlider = document.getElementById('injury-pain-slider');
  const actionEl = document.getElementById('injury-action-status');
  const notesEl = document.getElementById('injury-symptom-notes');

  const updates = {
    injuryArea: areaEl ? areaEl.value : 'None',
    injurySide: sideEl ? sideEl.value : 'Bilateral',
    injuryPainLevel: painSlider ? parseInt(painSlider.value, 10) || 0 : 0,
    injuryAction: actionEl ? actionEl.value : 'Cleared',
    injuryNotes: notesEl ? notesEl.value.trim() : ''
  };

  await updateDailyLogField(currentInjuryDateIso, updates);
  renderInjuryCell(currentInjuryDateIso);
  window.closeInjuryModal();
};

// Flushes pending debounced or unsaved inline comments before switching weeks or saving
async function flushPendingComments(skipSummaryRefresh) {
  const pendingSaves = [];
  const processedDates = new Set();

  Object.keys(commentDebounceTimers).forEach(dateIso => {
    clearTimeout(commentDebounceTimers[dateIso]);
    delete commentDebounceTimers[dateIso];
    processedDates.add(dateIso);
    const textarea = document.querySelector(`textarea[data-date="${dateIso}"][data-field="dailyComment"]`);
    if (textarea) {
      pendingSaves.push(updateDailyLogField(dateIso, { dailyComment: textarea.value }, { skipSummaryRefresh }));
    }
  });

  // Also capture active textarea edits not yet flushed via focusout
  document.querySelectorAll('textarea[data-field="dailyComment"]').forEach(textarea => {
    const dateIso = textarea.dataset ? textarea.dataset.date : null;
    if (!dateIso || processedDates.has(dateIso)) return;
    const savedVal = dailyLogsByDate[dateIso] && dailyLogsByDate[dateIso].dailyComment
      ? dailyLogsByDate[dateIso].dailyComment
      : '';
    if (textarea.value !== savedVal) {
      pendingSaves.push(updateDailyLogField(dateIso, { dailyComment: textarea.value }, { skipSummaryRefresh }));
    }
  });

  if (pendingSaves.length > 0) {
    await Promise.all(pendingSaves);
  }
}

// Flushes any pending debounced comments and refreshes summary totals
window.saveWeekLog = async function() {
  await flushPendingComments(true);
  await refreshSummary();

  const statusEl = document.getElementById('week-save-status');
  if (statusEl) {
    statusEl.textContent = 'All changes saved to database';
    setTimeout(() => {
      if (statusEl.textContent === 'All changes saved to database') {
        statusEl.textContent = '';
      }
    }, 2500);
  }
};

// Switches the personal logbook to week 1..TOTAL_WEEKS while preserving pending comment edits
window.selectWeek = async function(weekNumber) {
  const targetWeek = Math.min(TOTAL_WEEKS, Math.max(1, Number(weekNumber) || 1));
  await flushPendingComments(true);

  currentWeekNumber = targetWeek;
  const activeWeek = getWeekRange(currentWeekNumber);
  updateWeekChrome(activeWeek);
  renderWeekTableSkeleton(activeWeek.dates);
  renderWeeklyChartSkeleton(activeWeek.dates);
  await fetchAndRenderAll();
};

// Steps through the season
window.stepWeek = function(delta) {
  const targetWeek = Math.min(TOTAL_WEEKS, Math.max(1, currentWeekNumber + (Number(delta) || 0)));
  return window.selectWeek(targetWeek);
};

window.goToCurrentWeek = function() {
  return window.selectWeek(getCurrentSeasonWeek());
};

function renderWeekTabsBanner() {
  const banner = document.getElementById('week-tabs-banner');
  if (!banner) return;

  const currentSeasonWeek = getCurrentSeasonWeek();
  banner.innerHTML = Array.from({ length: TOTAL_WEEKS }, (_, index) => {
    const weekNumber = index + 1;
    const isActive = weekNumber === currentWeekNumber;
    const buttonClass = isActive
      ? 'px-3 py-1 rounded text-[11px] font-mono font-bold bg-[#154ECD] text-white shadow-sm cursor-pointer'
      : 'px-3 py-1 rounded text-[11px] font-mono font-medium bg-[#FAFAF8] text-[#575757] hover:text-[#080808] hover:bg-[#F2F2EE] hairline-border transition-colors cursor-pointer';
    const currentMarker = weekNumber === currentSeasonWeek
      ? `<span class="ml-1 text-[9px] ${isActive ? 'text-white/80' : 'text-[#154ECD]'}" title="Current week">•</span>`
      : '';
    return `<button type="button" data-week="${weekNumber}" onclick="selectWeek(${weekNumber})" class="${buttonClass}">Week ${weekNumber}${currentMarker}</button>`;
  }).join('');
}

// Syncs active tab highlights, prev/next buttons, and week headings
function updateWeekChrome(activeWeek) {
  const wk = activeWeek || getWeekRange(currentWeekNumber);

  renderWeekTabsBanner();

  const rangeEl = document.getElementById('table-week-range');
  if (rangeEl) {
    rangeEl.textContent = `Week ${wk.weekNumber} (${formatIsoToShort(wk.startDate)} – ${formatIsoToShort(wk.endDate)})`;
  }

  const prevBtn = document.getElementById('week-prev-btn');
  if (prevBtn) prevBtn.disabled = wk.weekNumber <= 1;

  const nextBtn = document.getElementById('week-next-btn');
  if (nextBtn) nextBtn.disabled = wk.weekNumber >= TOTAL_WEEKS;

  const chartTitleEl = document.getElementById('chart-week-title');
  if (chartTitleEl) chartTitleEl.textContent = `Week ${wk.weekNumber} Mileage Distribution`;

  const tableTitleEl = document.getElementById('table-week-title');
  if (tableTitleEl) tableTitleEl.textContent = `${CURRENT_ATHLETE}'s Daily Training Logbook — Week ${wk.weekNumber}`;

  const footerTitleEl = document.getElementById('footer-week-title');
  if (footerTitleEl) footerTitleEl.textContent = `Weekly Totals (Week ${wk.weekNumber})`;

  const saveBtnEl = document.getElementById('save-week-btn');
  if (saveBtnEl) saveBtnEl.textContent = `Save Week ${wk.weekNumber} Log`;
  syncWeeklyGoalDisplay(wk.weekNumber);
}

// ==========================================
// 3. CORE DATA SYNC: RUNS & DAILY LOGS
// ==========================================

// Fetches runs, daily logs, and summary totals from the Java backend for active week
async function fetchAndRenderAll() {
  if (!CURRENT_ATHLETE) return;
  const activeWeek = getWeekRange(currentWeekNumber);
  try {
    const query = `athleteName=${encodeURIComponent(CURRENT_ATHLETE)}&startDate=${activeWeek.startDate}&endDate=${activeWeek.endDate}`;
    const [runsRes, logsRes] = await Promise.all([
      fetch(`/api/runs?${query}`),
      fetch(`/api/daily-logs?${query}`)
    ]);

    if (!runsRes.ok) {
      throw new Error(`GET /api/runs failed: ${runsRes.status}`);
    }
    if (!logsRes.ok) {
      throw new Error(`GET /api/daily-logs failed: ${logsRes.status}`);
    }

    const runs = await runsRes.json();
    const logs = await logsRes.json();

    cachedRuns = runs || [];
    dailyLogsByDate = {};
    (logs || []).forEach(log => {
      if (log.logDate) {
        dailyLogsByDate[log.logDate] = log;
      }
    });

    renderRuns(cachedRuns, activeWeek.dates);
    renderDailyLogs(activeWeek.dates);
    await refreshSummary();
  } catch (err) {
    console.error('Error syncing week data:', err);
  }
}

// Fetches computed active week summary and season-wide cumulative totals from Java
async function refreshSummary() {
  if (!CURRENT_ATHLETE) return;
  const activeWeek = getWeekRange(currentWeekNumber);
  const seasonEnd = getWeekRange(TOTAL_WEEKS).endDate;
  const weeklyGoal = getGoalForWeek(currentWeekNumber);
  try {
    const weekUrl = `/api/runs/summary?athleteName=${encodeURIComponent(CURRENT_ATHLETE)}&startDate=${activeWeek.startDate}&endDate=${activeWeek.endDate}&goal=${weeklyGoal}`;
    const seasonUrl = `/api/runs/summary?athleteName=${encodeURIComponent(CURRENT_ATHLETE)}&startDate=${SEASON_START}&endDate=${seasonEnd}&goal=${weeklyGoal}`;
    const [weekRes, seasonRes] = await Promise.all([
      fetch(weekUrl),
      fetch(seasonUrl)
    ]);

    if (weekRes.ok) {
      const summary = await weekRes.json();
      renderWeeklySummary(summary, activeWeek.dates);
    }
    if (seasonRes.ok) {
      const seasonSummary = await seasonRes.json();
      renderSeasonCumulativeBanner(seasonSummary);
    }
  } catch (err) {
    console.error('Error refreshing weekly summary:', err);
  }
}

// ==========================================
// 4. DAILY LOG MERGE & PERSISTENCE
// ==========================================

// Returns existing cached DailyLog for dateIso or a clean default object
function getOrInitDailyLog(dateIso) {
  if (dailyLogsByDate[dateIso]) {
    return { ...dailyLogsByDate[dateIso] };
  }
  return {
    athleteName: CURRENT_ATHLETE,
    logDate: dateIso,
    dailyComment: '',
    sleepHours: null,
    ptDone: false,
    coreDone: false,
    liftDone: false,
    crossTrainType: 'None',
    crossTrainMinutes: 0.0,
    crossTrain2Type: 'None',
    crossTrain2Minutes: 0.0,
    injuryArea: 'None',
    injurySide: 'Bilateral',
    injuryPainLevel: 0,
    injuryAction: 'Cleared',
    injuryNotes: ''
  };
}

// Merges updates into that date's DailyLog before sending PUT /api/daily-logs
async function updateDailyLogField(dateIso, updates, options) {
  const skipSummaryRefresh = Boolean(options && options.skipSummaryRefresh);
  const merged = {
    ...getOrInitDailyLog(dateIso),
    ...updates,
    athleteName: CURRENT_ATHLETE,
    logDate: dateIso
  };
  dailyLogsByDate[dateIso] = merged;

  try {
    const res = await fetch('/api/daily-logs', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(merged)
    });
    if (!res.ok) {
      throw new Error(`PUT /api/daily-logs failed: ${res.status}`);
    }
    const saved = await res.json();
    dailyLogsByDate[dateIso] = { ...dailyLogsByDate[dateIso], id: saved.id };
    if (!skipSummaryRefresh) {
      await refreshSummary();
    }
    return saved;
  } catch (err) {
    console.error('Failed to save daily log:', err);
  }
}

// ==========================================
// 5. DOM RENDERING: TABLE SKELETON, RUNS, DAILY LOGS & CHARTS
// ==========================================

// Dynamically builds the 7-day (14-row) table body for the given week dates
function renderWeekTableSkeleton(dates) {
  const tbody = document.getElementById('logbook-tbody');
  if (!tbody) return;

  const weekDates = dates || getWeekRange(currentWeekNumber).dates;
  const todayIso = getTodayIso();
  const xtOptions = ['None', 'Bike', 'Swim', 'Elliptical', 'Arc Trainer', 'Other']
    .map(opt => `<option value="${opt}">${opt}</option>`)
    .join('');

  tbody.innerHTML = weekDates.map((dateStr, idx) => {
    const shortDate = formatIsoToShort(dateStr);
    const slotKey = shortDate.replace('/', '-');
    const row2Border = idx === weekDates.length - 1
      ? 'border-b-2 border-[#080808]'
      : 'border-b-2 border-[#080808]/20';
    const isSunday = idx === 6;
    const isToday = dateStr === todayIso;
    const label1Class = isSunday
      ? 'py-1.5 px-2 text-center font-geist text-[10px] text-[#70706B] bg-[#FAFAF8] border-r border-[#DCDCD6]'
      : 'py-1.5 px-2 text-center font-geist text-[10px] text-[#154ECD] font-semibold bg-[#EEF3FD]/40 border-r border-[#DCDCD6]';

    return `
      <tr class="hover:bg-[#FAFAF8] transition-colors">
        <td class="py-2.5 px-3 text-center font-mono font-bold border-r border-[#DCDCD6] ${isToday ? 'bg-[#EEF3FD]/70 text-[#154ECD]' : 'text-[#080808]'}" rowspan="2">${shortDate}${isToday ? '<span class="block mt-0.5 text-[8px] font-geist font-semibold tracking-wide">TODAY</span>' : ''}</td>
        <td class="py-1.5 px-2 border-r border-[#DCDCD6] align-top" rowspan="2"><textarea class="w-full bg-transparent text-[11px] text-[#575757] border border-transparent hover:border-[#DCDCD6] focus:border-[#154ECD] focus:bg-white rounded p-1 resize-none outline-none transition-colors" rows="2" placeholder="Add daily reflection..." data-date="${dateStr}" data-field="dailyComment"></textarea></td>
        <td class="py-2.5 px-2 text-center border-r border-[#DCDCD6]" rowspan="2">
          <div class="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-[#FAFAF8] text-[#70706B] border border-[#DCDCD6] transition-colors" data-date="${dateStr}" data-field="sleepPill">
            <input class="w-9 bg-transparent border-0 p-0 text-center font-mono text-[11px] font-bold focus:ring-0 focus:outline-none text-current placeholder:text-current/70 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" type="number" step="any" min="0" max="24" placeholder="—" data-date="${dateStr}" data-field="sleepHours"><span class="font-mono text-[11px] font-bold">h</span>
          </div>
        </td>
        <td class="py-2.5 px-2 text-center border-r border-[#DCDCD6]" rowspan="2"><input class="rounded border-[#DCDCD6] text-[#154ECD] focus:ring-[#154ECD] h-4 w-4 cursor-pointer" type="checkbox" data-date="${dateStr}" data-field="ptDone"></td>
        <td class="py-2.5 px-2 text-center border-r border-[#DCDCD6]" rowspan="2"><input class="rounded border-[#DCDCD6] text-[#154ECD] focus:ring-[#154ECD] h-4 w-4 cursor-pointer" type="checkbox" data-date="${dateStr}" data-field="coreDone"></td>
        <td class="py-2.5 px-2 text-center border-r border-[#DCDCD6]" rowspan="2"><input class="rounded border-[#DCDCD6] text-[#154ECD] focus:ring-[#154ECD] h-4 w-4 cursor-pointer" type="checkbox" data-date="${dateStr}" data-field="liftDone"></td>
        <td class="${label1Class}">Run 1</td>
        <td class="py-1.5 px-3 border-r border-[#DCDCD6] cursor-pointer" id="slot-${slotKey}-1" data-date="${dateStr}" data-slot="Run 1" data-field="runDetails">${createEmptySlotHtml(dateStr, 'Run 1')}</td>
        <td class="py-1.5 px-3 border-r border-[#DCDCD6] text-[11px] font-medium text-[#080808]" data-date="${dateStr}" data-slot="Run 1" data-field="shoe">—</td>
        <td class="${label1Class}">Session 1</td>
        <td class="py-1.5 px-1.5 border-r border-[#DCDCD6]">
          <select class="w-full bg-transparent text-[10px] font-geist text-[#080808] border border-transparent hover:border-[#DCDCD6] focus:border-[#154ECD] focus:bg-white rounded py-0.5 px-1 outline-none cursor-pointer" data-date="${dateStr}" data-field="crossTrainType">${xtOptions}</select>
        </td>
        <td class="py-1.5 px-1.5 border-r border-[#DCDCD6]"><input class="w-full bg-transparent text-right font-mono text-[11px] text-[#080808] border border-transparent hover:border-[#DCDCD6] focus:border-[#154ECD] focus:bg-white rounded py-0.5 px-1 outline-none tabular-numbers [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" type="number" min="0" step="1" value="0" data-date="${dateStr}" data-field="crossTrainMinutes"></td>
        <td class="py-2 px-2.5 text-center align-middle" rowspan="2" data-date="${dateStr}" data-field="injuryReport">
          <div class="flex flex-col items-center justify-center gap-1.5">
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-geist font-medium text-[#16A34A] bg-[#FEFEFD] border border-[#DCDCD6] shadow-sm cursor-pointer" onclick="openInjuryModal('${dateStr}')">
              <span class="material-symbols-outlined text-[13px] text-[#16A34A]">check_circle</span> No Issues
            </span>
            <button type="button" onclick="openInjuryModal('${dateStr}')" class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-geist font-medium text-[#154ECD] bg-[#EEF3FD] hover:bg-[#EEF3FD]/80 border border-[#D7E3FC] transition-colors cursor-pointer">
              <span class="material-symbols-outlined text-[12px]">edit_note</span> + Details
            </button>
          </div>
        </td>
      </tr>
      <tr class="hover:bg-[#FAFAF8] transition-colors ${row2Border}">
        <td class="py-1.5 px-2 text-center font-geist text-[10px] text-[#70706B] bg-[#FAFAF8] border-r border-[#DCDCD6]">Run 2</td>
        <td class="py-1.5 px-3 border-r border-[#DCDCD6] cursor-pointer" id="slot-${slotKey}-2" data-date="${dateStr}" data-slot="Run 2" data-field="runDetails">${createEmptySlotHtml(dateStr, 'Run 2')}</td>
        <td class="py-1.5 px-3 text-[#8A8A85] text-[10px] font-geist border-r border-[#DCDCD6]" data-date="${dateStr}" data-slot="Run 2" data-field="shoe">—</td>
        <td class="py-1.5 px-2 text-center font-geist text-[10px] text-[#70706B] bg-[#FAFAF8] border-r border-[#DCDCD6]">Session 2</td>
        <td class="py-1.5 px-1.5 border-r border-[#DCDCD6]">
          <select class="w-full bg-transparent text-[10px] font-geist text-[#080808] border border-transparent hover:border-[#DCDCD6] focus:border-[#154ECD] focus:bg-white rounded py-0.5 px-1 outline-none cursor-pointer" data-date="${dateStr}" data-field="crossTrain2Type">${xtOptions}</select>
        </td>
        <td class="py-1.5 px-1.5 border-r border-[#DCDCD6]"><input class="w-full bg-transparent text-right font-mono text-[11px] text-[#080808] border border-transparent hover:border-[#DCDCD6] focus:border-[#154ECD] focus:bg-white rounded py-0.5 px-1 outline-none tabular-numbers [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" type="number" min="0" step="1" value="0" data-date="${dateStr}" data-field="crossTrain2Minutes"></td>
      </tr>
    `;
  }).join('');
}

// Builds the 7 daily bar placeholders for the active week chart
function renderWeeklyChartSkeleton(dates) {
  const chartEl = document.getElementById('weekly-mileage-chart');
  if (!chartEl) return;

  const weekDates = dates || getWeekRange(currentWeekNumber).dates;
  const highlightToday = currentWeekNumber === getCurrentSeasonWeek();
  const todayIso = getTodayIso();
  chartEl.innerHTML = weekDates.map(dateStr => {
    const isToday = highlightToday && dateStr === todayIso;
    return `
      <div class="flex-1 flex flex-col items-center gap-1 h-full justify-end">
        <span class="text-[9px] text-[#8A8A85]" data-chart-val="${dateStr}">0.00</span>
        <div class="w-full max-w-[24px] rounded-t bg-[#F0F0EC] border border-dashed border-[#DCDCD6]" style="height: 8px;" data-chart-bar="${dateStr}"></div>
        <span class="text-[10px] ${isToday ? 'text-[#154ECD] underline underline-offset-2' : 'text-[#70706B]'} font-geist ${isToday ? 'font-bold' : 'font-medium'}" data-chart-label="${dateStr}">${formatIsoToShort(dateStr)}${isToday ? ' •' : ''}</span>
      </div>
    `;
  }).join('');
}

// Renders run details and shoe names into Run 1 and Run 2 cells without touching Daily Comments
function renderRuns(runs, dates) {
  const weekDates = dates || getWeekRange(currentWeekNumber).dates;
  weekDates.forEach(dateStr => {
    const slot1El = document.querySelector(`[data-date="${dateStr}"][data-slot="Run 1"][data-field="runDetails"]`);
    const slot2El = document.querySelector(`[data-date="${dateStr}"][data-slot="Run 2"][data-field="runDetails"]`);
    const shoe1El = document.querySelector(`[data-date="${dateStr}"][data-slot="Run 1"][data-field="shoe"]`);
    const shoe2El = document.querySelector(`[data-date="${dateStr}"][data-slot="Run 2"][data-field="shoe"]`);

    const dayRuns = runs.filter(r => r.runDate === dateStr);
    const slot1Runs = dayRuns.filter(r => isSlot1(r.sessionSlot));
    const slot2Runs = dayRuns.filter(r => isSlot2(r.sessionSlot));

    dayRuns.forEach(r => {
      if (!isSlot1(r.sessionSlot) && !isSlot2(r.sessionSlot)) {
        if (slot1Runs.length === 0) slot1Runs.push(r);
        else slot2Runs.push(r);
      }
    });

    if (slot1El) {
      slot1El.innerHTML = slot1Runs.length > 0
        ? slot1Runs.map(run => createRunCardHtml(run)).join('')
        : createEmptySlotHtml(dateStr, 'Run 1');
    }

    if (slot2El) {
      slot2El.innerHTML = slot2Runs.length > 0
        ? slot2Runs.map(run => createRunCardHtml(run)).join('')
        : createEmptySlotHtml(dateStr, 'Run 2');
    }

    if (shoe1El) {
      const shoes = slot1Runs.map(r => r.shoe).filter(s => s && s.trim());
      shoe1El.textContent = shoes.length > 0 ? shoes.join(' / ') : '—';
      shoe1El.className = shoes.length > 0
        ? 'py-1.5 px-3 border-r border-[#DCDCD6] text-[11px] font-medium text-[#080808]'
        : 'py-1.5 px-3 border-r border-[#DCDCD6] text-[10px] font-geist text-[#8A8A85]';
    }

    if (shoe2El) {
      const shoes = slot2Runs.map(r => r.shoe).filter(s => s && s.trim());
      shoe2El.textContent = shoes.length > 0 ? shoes.join(' / ') : '—';
      shoe2El.className = shoes.length > 0
        ? 'py-1.5 px-3 border-r border-[#DCDCD6] text-[11px] font-medium text-[#080808]'
        : 'py-1.5 px-3 border-r border-[#DCDCD6] text-[10px] font-geist text-[#8A8A85]';
    }
  });
}

// Populates all daily log fields strictly from GET /api/daily-logs
function renderDailyLogs(dates) {
  const weekDates = dates || getWeekRange(currentWeekNumber).dates;
  weekDates.forEach(dateStr => {
    const log = getOrInitDailyLog(dateStr);

    const commentEl = document.querySelector(`[data-date="${dateStr}"][data-field="dailyComment"]`);
    if (commentEl && document.activeElement !== commentEl) {
      commentEl.value = log.dailyComment || '';
    }

    const sleepEl = document.querySelector(`[data-date="${dateStr}"][data-field="sleepHours"]`);
    if (sleepEl && document.activeElement !== sleepEl) {
      sleepEl.value = log.sleepHours != null ? log.sleepHours : '';
    }
    applySleepPillStyle(dateStr, log.sleepHours);

    const ptEl = document.querySelector(`[data-date="${dateStr}"][data-field="ptDone"]`);
    if (ptEl) ptEl.checked = Boolean(log.ptDone);

    const coreEl = document.querySelector(`[data-date="${dateStr}"][data-field="coreDone"]`);
    if (coreEl) coreEl.checked = Boolean(log.coreDone);

    const liftEl = document.querySelector(`[data-date="${dateStr}"][data-field="liftDone"]`);
    if (liftEl) liftEl.checked = Boolean(log.liftDone);

    const xt1TypeEl = document.querySelector(`[data-date="${dateStr}"][data-field="crossTrainType"]`);
    if (xt1TypeEl) xt1TypeEl.value = log.crossTrainType || 'None';

    const xt1MinEl = document.querySelector(`[data-date="${dateStr}"][data-field="crossTrainMinutes"]`);
    if (xt1MinEl && document.activeElement !== xt1MinEl) {
      xt1MinEl.value = log.crossTrainMinutes != null ? log.crossTrainMinutes : 0;
    }

    const xt2TypeEl = document.querySelector(`[data-date="${dateStr}"][data-field="crossTrain2Type"]`);
    if (xt2TypeEl) xt2TypeEl.value = log.crossTrain2Type || 'None';

    const xt2MinEl = document.querySelector(`[data-date="${dateStr}"][data-field="crossTrain2Minutes"]`);
    if (xt2MinEl && document.activeElement !== xt2MinEl) {
      xt2MinEl.value = log.crossTrain2Minutes != null ? log.crossTrain2Minutes : 0;
    }

    renderInjuryCell(dateStr);
  });
}

// Renders a day's Injury Report badge and + Details button
function renderInjuryCell(dateIso) {
  const cellEl = document.querySelector(`[data-date="${dateIso}"][data-field="injuryReport"]`);
  if (!cellEl) return;

  const log = getOrInitDailyLog(dateIso);
  const pain = log.injuryPainLevel != null ? Number(log.injuryPainLevel) : 0;
  const area = (log.injuryArea || 'None').trim();
  const hasIssue = pain > 0 || (area !== '' && area.toLowerCase() !== 'none');

  if (!hasIssue) {
    cellEl.innerHTML = `
      <div class="flex flex-col items-center justify-center gap-1.5">
        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-geist font-medium text-[#16A34A] bg-[#FEFEFD] border border-[#DCDCD6] shadow-sm cursor-pointer"
              onclick="openInjuryModal('${dateIso}')">
          <span class="material-symbols-outlined text-[13px] text-[#16A34A]">check_circle</span> No Issues
        </span>
        <button type="button" onclick="openInjuryModal('${dateIso}')"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-geist font-medium text-[#154ECD] bg-[#EEF3FD] hover:bg-[#EEF3FD]/80 border border-[#D7E3FC] transition-colors cursor-pointer">
          <span class="material-symbols-outlined text-[12px]">edit_note</span> + Details
        </button>
      </div>
    `;
    return;
  }

  const label = pain >= 7 ? 'Severe' : pain >= 4 ? 'Moderate' : 'Mild';
  const safeArea = escapeHtml(area && area.toLowerCase() !== 'none' ? area : 'Discomfort');
  cellEl.innerHTML = `
    <div class="flex flex-col items-center justify-center gap-1.5">
      <div class="inline-flex flex-col items-center gap-0.5 cursor-pointer" onclick="openInjuryModal('${dateIso}')">
        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-geist font-semibold text-[#BA1A1A] bg-[#FEE2E2] border border-[#FCA5A5]">
          <span class="material-symbols-outlined text-[12px] text-[#BA1A1A]">warning</span> ${safeArea}
        </span>
        <span class="text-[9px] font-mono text-[#70706B]">${label} (${pain}/10)</span>
      </div>
      <button type="button" onclick="openInjuryModal('${dateIso}')"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-geist font-medium text-[#154ECD] bg-[#EEF3FD] hover:bg-[#EEF3FD]/80 border border-[#D7E3FC] transition-colors cursor-pointer">
        <span class="material-symbols-outlined text-[12px]">edit_note</span> + Details
      </button>
    </div>
  `;
}

// Updates banner, chart bars, and all weekly footer totals from WeeklySummary JSON
function renderWeeklySummary(summary, dates) {
  if (!summary) return;

  const weekDates = dates || getWeekRange(currentWeekNumber).dates;
  const weeklyGoal = getGoalForWeek(currentWeekNumber);
  const totalMiles = Number(summary.totalMileage || 0);
  const avgPaceStr = summary.averagePace || '--:--';

  const bannerEl = document.getElementById('weekly-total-banner');
  if (bannerEl) bannerEl.textContent = `${totalMiles.toFixed(2)} mi`;

  const goalDiffEl = document.getElementById('weekly-goal-diff');
  if (goalDiffEl) {
    const diff = totalMiles - weeklyGoal;
    if (diff >= 0) {
      goalDiffEl.textContent = `+${diff.toFixed(2)} mi over goal`;
      goalDiffEl.className = 'px-1.5 py-0.2 rounded text-[10px] font-mono font-semibold bg-[#EEF3FD] text-[#154ECD] border border-[#D7E3FC]';
    } else {
      goalDiffEl.textContent = `${Math.abs(diff).toFixed(2)} mi to goal`;
      goalDiffEl.className = 'px-1.5 py-0.2 rounded text-[10px] font-mono font-semibold bg-[#FAFAF8] text-[#70706B] border border-[#DCDCD6]';
    }
  }

  const telemetryTotalEl = document.getElementById('weekly-total-telemetry');
  if (telemetryTotalEl) telemetryTotalEl.textContent = `${totalMiles.toFixed(2)} mi Total`;

  const telemetryPaceEl = document.getElementById('weekly-avg-pace-telemetry');
  if (telemetryPaceEl) telemetryPaceEl.textContent = `${avgPaceStr}/mi`;

  // Footer cells
  const sleepFooter = document.getElementById('weekly-sleep-footer');
  if (sleepFooter) sleepFooter.textContent = `${Number(summary.totalSleepHours || 0).toFixed(1)}h Tot`;

  const ptFooter = document.getElementById('weekly-pt-footer');
  if (ptFooter) ptFooter.textContent = `${summary.ptCount || 0}/7`;

  const coreFooter = document.getElementById('weekly-core-footer');
  if (coreFooter) coreFooter.textContent = `${summary.coreCount || 0}/7`;

  const liftFooter = document.getElementById('weekly-lift-footer');
  if (liftFooter) liftFooter.textContent = `${summary.liftCount || 0}/7`;

  const footerValEl = document.getElementById('weekly-total-footer-val');
  if (footerValEl) footerValEl.textContent = `${totalMiles.toFixed(2)} mi`;

  const footerPaceEl = document.getElementById('weekly-avg-pace-footer');
  if (footerPaceEl) footerPaceEl.textContent = `avg ${avgPaceStr}/mi`;

  const shoeFooter = document.getElementById('weekly-shoe-footer');
  if (shoeFooter) {
    const entries = Object.entries(summary.shoeMileageTotals || {});
    shoeFooter.textContent = entries.length > 0
      ? entries.map(([name, mi]) => `${name}: ${Number(mi).toFixed(1)}`).join(', ')
      : '—';
  }

  const xtMins = Number(summary.totalCrossTrainMinutes || 0);
  const xtTypeFooter = document.getElementById('weekly-xt-type-footer');
  if (xtTypeFooter) xtTypeFooter.textContent = xtMins > 0 ? 'Active' : 'None';

  const xtMinFooter = document.getElementById('weekly-xt-minutes-footer');
  if (xtMinFooter) xtMinFooter.textContent = `${xtMins.toFixed(1)} min`;

  const clearedFooter = document.getElementById('weekly-cleared-footer');
  if (clearedFooter) {
    const cleared = summary.clearedDaysCount != null ? summary.clearedDaysCount : 7;
    clearedFooter.innerHTML = `<span class="inline-flex items-center gap-1"><span class="material-symbols-outlined text-[12px] text-[#16A34A]">verified</span> ${cleared}/7 Clr</span>`;
  }

  // Bar chart
  const dailyTotals = summary.dailyTotals || {};
  const dailyValues = Object.values(dailyTotals);
  const maxDayMiles = dailyValues.length > 0 ? Math.max(...dailyValues, 12.0) : 12.0;
  const todayIso = getTodayIso();
  const highlightToday = currentWeekNumber === getCurrentSeasonWeek();

  weekDates.forEach(dateStr => {
    const valEl = document.querySelector(`[data-chart-val="${dateStr}"]`);
    const barEl = document.querySelector(`[data-chart-bar="${dateStr}"]`);
    const labelEl = document.querySelector(`[data-chart-label="${dateStr}"]`);

    const dayMiles = Number(dailyTotals[dateStr] || 0);
    const isPeak = dayMiles >= 11;

    if (valEl) {
      valEl.textContent = dayMiles.toFixed(2);
      valEl.className = isPeak
        ? 'text-[9px] text-[#154ECD] font-bold'
        : dayMiles > 0
          ? 'text-[9px] text-[#70706B]'
          : 'text-[9px] text-[#8A8A85]';
    }

    if (labelEl) {
      const isToday = highlightToday && dateStr === todayIso;
      labelEl.className = isToday
        ? 'text-[10px] text-[#154ECD] font-geist font-bold underline underline-offset-2'
        : isPeak
        ? 'text-[10px] text-[#154ECD] font-geist font-bold'
        : 'text-[10px] text-[#70706B] font-geist font-medium';
      labelEl.textContent = `${formatIsoToShort(dateStr)}${isToday ? ' •' : ''}`;
    }

    if (barEl) {
      if (dayMiles > 0) {
        const heightPx = Math.max(12, Math.round((dayMiles / maxDayMiles) * 96));
        barEl.style.height = `${heightPx}px`;
        barEl.className = 'w-full max-w-[24px] rounded-t bg-[#154ECD]';
      } else {
        barEl.style.height = '8px';
        barEl.className = 'w-full max-w-[24px] rounded-t bg-[#F0F0EC] border border-dashed border-[#DCDCD6]';
      }
    }
  });
}

// Updates season Cumulative Miles and Cumulative XT banner cards from Java summary
function renderSeasonCumulativeBanner(seasonSummary) {
  if (!seasonSummary) return;

  const milesEl = document.getElementById('cumulative-miles-val');
  if (milesEl) {
    const totalMiles = Number(seasonSummary.totalMileage || 0).toFixed(2);
    milesEl.innerHTML = `${totalMiles} <span class="text-[11px] font-normal text-[#70706B]">mi</span>`;
  }

  const xtEl = document.getElementById('cumulative-xt-val');
  const xtSubEl = document.getElementById('cumulative-xt-subtext');
  const totalXt = Number(seasonSummary.totalCrossTrainMinutes || 0);
  if (xtEl) {
    xtEl.innerHTML = `${totalXt.toFixed(1)} <span class="text-[11px] font-normal text-[#70706B]">min</span>`;
  }
  if (xtSubEl) {
    xtSubEl.textContent = totalXt > 0 ? 'Season-to-date cross-train' : 'Zero injury cross-train';
  }
}

function applySleepPillStyle(dateIso, sleepHours) {
  const pill = document.querySelector(`[data-date="${dateIso}"][data-field="sleepPill"]`);
  if (!pill) return;

  const base = 'inline-flex items-center justify-center px-2 py-0.5 rounded-full transition-colors';

  if (sleepHours == null || isNaN(sleepHours)) {
    pill.className = `${base} bg-[#FAFAF8] text-[#70706B] border border-[#DCDCD6]`;
  } else if (sleepHours >= 10) {
    pill.className = `${base} bg-[#E6AE00] text-[#080808]`;
  } else if (sleepHours >= 9) {
    pill.className = `${base} bg-[#FF00AE] text-[#080808]`;
  } else if (sleepHours >= 8.5) {
    pill.className = `${base} bg-[#11B30B] text-[#080808]`;
  } else if (sleepHours >= 8) {
    pill.className = `${base} bg-[#C5DF3E] text-[#080808]`;
  } else if (sleepHours >= 7) {
    pill.className = `${base} bg-[#FF7A00] text-[#080808]`;
  } else if (sleepHours >= 6) {
    pill.className = `${base} bg-[#E62525] text-[#080808]`;
  } else {
    pill.className = `${base} bg-[#8B0000] text-white`;
  }
}

function isSlot1(slot) {
  if (!slot) return true;
  const s = slot.trim().toUpperCase();
  return s === 'RUN 1' || s === 'AM' || s === 'SESSION 1' || s === '1';
}

function isSlot2(slot) {
  if (!slot) return false;
  const s = slot.trim().toUpperCase();
  return s === 'RUN 2' || s === 'PM' || s === 'SESSION 2' || s === '2';
}

function createRunCardHtml(run) {
  const milesDisplay = Number(run.mileage || 0).toFixed(2);
  const paceDisplay = run.pace ? `${escapeHtml(run.pace)}/mi` : '—';
  const timeDisplay = run.totalTime ? `• ${escapeHtml(run.totalTime)}` : '';

  return `
    <div class="group flex items-center justify-between p-1.5 -m-1.5 rounded hover:bg-[#EEF3FD]/70 cursor-pointer transition-colors border border-transparent hover:border-[#D7E3FC] mb-1"
         onclick="openEditRunModal(${run.id})" title="Click to edit or delete run">
      <div>
        <div class="font-mono font-bold text-[12px] text-[#080808]">
          ${milesDisplay} <span class="text-[10px] font-normal text-[#70706B]">mi</span>
        </div>
        <div class="text-[10px] font-mono text-[#154ECD] font-medium leading-tight">
          ${paceDisplay} <span class="text-[#70706B] font-normal">${timeDisplay}</span>
        </div>
      </div>
      <span class="material-symbols-outlined text-[14px] text-[#A0A09A] group-hover:text-[#154ECD] transition-colors shrink-0">edit</span>
    </div>
  `;
}

function createEmptySlotHtml(dateStr, slotName) {
  return `
    <div class="group flex items-center justify-between p-1.5 -m-1.5 rounded hover:bg-[#FAFAF8] cursor-pointer transition-colors border border-transparent hover:border-[#DCDCD6]"
         onclick="openAddRunModal('${dateStr}', '${slotName}')" title="Click to log run for ${slotName}">
      <span class="text-[11px] font-mono text-[#8A8A85]">—</span>
      <span class="material-symbols-outlined text-[13px] text-transparent group-hover:text-[#A0A09A] transition-colors">add</span>
    </div>
  `;
}

// ==========================================
// 6. EVENT WIRING & HELPER UTILITIES
// ==========================================

// Wires delegated listeners for inline comments, sleep, checkboxes, and cross-training controls
function initTableEventListeners() {
  document.addEventListener('click', event => {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;

    const cell = target.closest('td[data-field="runDetails"]');
    if (!cell ||
      target.closest('[onclick^="openEditRunModal"]') ||
      target.closest('[onclick^="openAddRunModal"]')) return;

    window.openAddRunModal(cell.dataset.date, cell.dataset.slot);
  });

  document.addEventListener('input', event => {
    const target = event.target;
    if (!target || !target.dataset) return;
    const { date, field } = target.dataset;
    if (!date || field !== 'dailyComment') return;

    clearTimeout(commentDebounceTimers[date]);
    commentDebounceTimers[date] = setTimeout(() => {
      delete commentDebounceTimers[date];
      updateDailyLogField(date, { dailyComment: target.value });
    }, 600);
  });

  document.addEventListener('focusout', event => {
    const target = event.target;
    if (!target || !target.dataset) return;
    const { date, field } = target.dataset;
    if (!date || field !== 'dailyComment') return;

    const hadPending = Boolean(commentDebounceTimers[date]);
    if (hadPending) {
      clearTimeout(commentDebounceTimers[date]);
      delete commentDebounceTimers[date];
    }

    const savedVal = dailyLogsByDate[date] && dailyLogsByDate[date].dailyComment
      ? dailyLogsByDate[date].dailyComment
      : '';
    if (hadPending || target.value !== savedVal) {
      updateDailyLogField(date, { dailyComment: target.value });
    }
  });

  document.addEventListener('change', event => {
    const target = event.target;
    if (!target || !target.dataset) return;
    const { date, field } = target.dataset;
    if (!date || !field) return;

    if (field === 'sleepHours') {
      const raw = target.value.trim();
      const val = raw === '' ? null : parseFloat(raw);
      const hours = val != null && !isNaN(val) ? val : null;
      applySleepPillStyle(date, hours);
      updateDailyLogField(date, { sleepHours: hours });
    } else if (
      field === 'ptDone' ||
      field === 'coreDone' ||
      field === 'liftDone'
    ) {
      updateDailyLogField(date, { [field]: target.checked });
    } else if (field === 'crossTrainType' || field === 'crossTrain2Type') {
      updateDailyLogField(date, { [field]: target.value });
    } else if (field === 'crossTrainMinutes' || field === 'crossTrain2Minutes') {
      const parsed = parseFloat(target.value);
      const mins = !isNaN(parsed) && parsed >= 0 ? parsed : 0.0;
      target.value = mins;
      updateDailyLogField(date, { [field]: mins });
    }
  });
}

function showModalDialog() {
  const modalWrapper = document.getElementById('run-edit-modal-wrapper');
  const modalDialog = document.getElementById('run-edit-dialog');

  if (modalWrapper && modalDialog) {
    modalWrapper.classList.remove('opacity-0', 'pointer-events-none');
    modalDialog.classList.remove('scale-95');
    modalDialog.classList.add('scale-100');
  }
}

function normalizeDateToIso(dateStr) {
  const fallback = getWeekRange(currentWeekNumber).startDate;
  if (!dateStr) return fallback;
  const str = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  const parts = str.split('/');
  if (parts.length === 2) {
    const m = parts[0].padStart(2, '0');
    const d = parts[1].padStart(2, '0');
    const year = Number(parts[0]) >= 11 ? 2026 : 2027;
    return `${year}-${m}-${d}`;
  } else if (parts.length === 3) {
    const m = parts[0].padStart(2, '0');
    const d = parts[1].padStart(2, '0');
    const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
    return `${y}-${m}-${d}`;
  }
  return fallback;
}

function formatIsoToShort(isoStr) {
  if (!isoStr) return '11/30';
  const parts = isoStr.split('-');
  if (parts.length === 3) {
    const m = parseInt(parts[1], 10);
    const d = parseInt(parts[2], 10);
    return `${m}/${d}`;
  }
  return isoStr;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function initDrawerObserver() {
  const drawer = document.getElementById('quick-log-drawer');
  const backdrop = document.getElementById('drawer-backdrop');
  if (!drawer || !backdrop) return;

  const observer = new MutationObserver(mutations => {
    mutations.forEach(mutation => {
      if (mutation.attributeName === 'class') {
        if (!drawer.classList.contains('translate-x-full')) {
          backdrop.classList.remove('hidden');
        } else {
          backdrop.classList.add('hidden');
        }
      }
    });
  });

  observer.observe(drawer, { attributes: true });
}

function initKeyboardEscape() {
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      window.closeAddRunModal();
      window.closeInjuryModal();
      window.closeEditGoalsModal();
      if (!authModalForced) {
        window.closeAuthModal();
      }
      const drawer = document.getElementById('quick-log-drawer');
      if (drawer) drawer.classList.add('translate-x-full');
    }
  });
}

// ==========================================
// 7. TEAM LOGBOOK VIEW CONTROLLER
// ==========================================

const teamState = {
  currentView: 'logbook',
  viewer: CURRENT_ATHLETE,
  sort: 'recentlyUpdated',
  teamGoal: 'Win Conference Championship',
  athletes: [],
  expandedAthlete: null,
  selectedWeeks: {},
  currentWeek: getCurrentSeasonWeek()
};

window.switchMainView = function(viewName) {
  const target = viewName === 'team-logbook' ? 'team-logbook' : 'logbook';
  teamState.currentView = target;

  const logbookEl = document.getElementById('view-logbook');
  const teamEl = document.getElementById('view-team-logbook');
  const navLogbook = document.getElementById('nav-logbook');
  const navTeam = document.getElementById('nav-team-logbook');

  if (logbookEl) logbookEl.classList.toggle('hidden', target !== 'logbook');
  if (teamEl) teamEl.classList.toggle('hidden', target !== 'team-logbook');

  setNavActiveState(navLogbook, target === 'logbook');
  setNavActiveState(navTeam, target === 'team-logbook');

  if (window.location.hash !== `#${target}`) {
    history.replaceState(null, '', `#${target}`);
  }

  if (target === 'team-logbook') {
    fetchAndRenderTeamLogbook();
  }
};

function setNavActiveState(linkEl, isActive) {
  if (!linkEl) return;
  const dot = linkEl.querySelector('.nav-dot');
  if (isActive) {
    linkEl.className = 'text-[#154ECD] font-semibold flex items-center gap-1.5 px-3 py-2 border-b-2 border-[#154ECD] cursor-pointer';
    if (dot) dot.classList.remove('hidden');
  } else {
    linkEl.className = 'hover:text-[#080808] flex items-center gap-1.5 px-3 py-2 border-b-2 border-transparent transition-colors cursor-pointer';
    if (dot) dot.classList.add('hidden');
  }
}

window.setTeamSort = function(sortKey) {
  teamState.sort = sortKey;
  document.querySelectorAll('#team-sort-pills .team-sort-btn').forEach(btn => {
    const active = btn.dataset.sort === sortKey;
    btn.className = active
      ? 'team-sort-btn px-3 py-1 rounded text-[11px] font-mono font-bold bg-[#154ECD] text-white shadow-sm cursor-pointer'
      : 'team-sort-btn px-3 py-1 rounded text-[11px] font-mono font-medium bg-[#FAFAF8] text-[#575757] hover:text-[#080808] hover:bg-[#F2F2EE] hairline-border transition-colors cursor-pointer';
  });
  fetchAndRenderTeamLogbook();
};

window.openTeamLogRunModal = function() {
  const selectedWk = teamState.selectedWeeks[teamState.viewer] || teamState.currentWeek;
  const athlete = teamState.athletes.find(a => a.name === teamState.viewer);
  const weekObj = athlete && athlete.weeks ? athlete.weeks.find(w => w.weekNumber === selectedWk) : null;
  const defaultDate = weekObj ? weekObj.startDate : SEASON_START;
  window.openAddRunModal(defaultDate, 'Run 1', teamState.viewer);
};

window.toggleTeamAthleteCard = function(athleteName) {
  teamState.expandedAthlete = teamState.expandedAthlete === athleteName ? null : athleteName;
  if (teamState.expandedAthlete && !teamState.selectedWeeks[athleteName]) {
    teamState.selectedWeeks[athleteName] = teamState.currentWeek;
  }
  renderTeamAthleteList();
};

window.selectTeamAthleteWeek = function(event, athleteName, weekNum) {
  if (event) event.stopPropagation();
  teamState.selectedWeeks[athleteName] = weekNum;
  renderTeamAthleteList();
};

async function fetchAndRenderTeamLogbook() {
  try {
    const url = `/api/team-logbook?viewer=${encodeURIComponent(teamState.viewer)}&sort=${encodeURIComponent(teamState.sort)}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`GET /api/team-logbook failed: ${res.status}`);
    }
    const data = await res.json();
    teamState.teamGoal = data.teamGoal || 'Win Conference Championship';
    teamState.athletes = data.athletes || [];
    teamState.currentWeek = data.currentWeek || getCurrentSeasonWeek();
    teamState.athletes.forEach(athlete => {
      if (!teamState.selectedWeeks[athlete.name]) {
        teamState.selectedWeeks[athlete.name] = teamState.currentWeek;
      }
    });

    const goalEl = document.getElementById('team-banner-goal');
    if (goalEl) goalEl.textContent = teamState.teamGoal;

    const count = data.athleteCount != null ? data.athleteCount : teamState.athletes.length;
    const countEl = document.getElementById('team-active-count');
    if (countEl) countEl.textContent = `${count} Active Athlete${count === 1 ? '' : 's'}`;

    renderTeamAthleteList();
  } catch (err) {
    console.error('Failed to load Team Logbook:', err);
  }
}

window.renderTeamAthleteList = function() {
  const container = document.getElementById('team-athlete-list');
  if (!container) return;

  const searchEl = document.getElementById('team-search-input');
  const query = searchEl ? searchEl.value.trim().toLowerCase() : '';
  const visible = teamState.athletes.filter(a => a.name.toLowerCase().includes(query));

  if (visible.length === 0) {
    container.innerHTML = `
      <div class="rounded-lg bg-[#FFFFFF] hairline-border p-8 text-center text-xs font-geist text-[#70706B]">
        No athletes match "${escapeHtml(query)}".
      </div>
    `;
    return;
  }

  container.innerHTML = visible.map(athlete => {
    const isExpanded = teamState.expandedAthlete === athlete.name;
    const selectedWkNum = teamState.selectedWeeks[athlete.name] || teamState.currentWeek;
    const weeks = athlete.weeks || [];
    const activeWeek = weeks.find(w => w.weekNumber === selectedWkNum) || weeks[0] || {
      weekNumber: teamState.currentWeek,
      totalMileage: 0,
      averagePace: '--:--',
      dailyTotals: {},
      runs: []
    };

    const initials = athlete.name.slice(0, 2).toUpperCase();
    const relativeUpdated = formatRelativeTimestamp(athlete.lastUpdated);
    const exactUpdated = athlete.lastUpdated ? new Date(athlete.lastUpdated).toLocaleString() : '—';

    return `
      <article class="rounded-lg bg-[#FFFFFF] hairline-border shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden transition-all ${isExpanded ? 'border-[#154ECD] ring-1 ring-[#154ECD]/20' : 'hover:border-[#D1D1CB]'}">
        <div onclick="toggleTeamAthleteCard('${escapeHtml(athlete.name)}')" class="p-4 sm:p-5 grid grid-cols-2 lg:grid-cols-12 items-center gap-4 cursor-pointer select-none hover:bg-[#FAFAF8]/60 transition-colors">
          <div class="col-span-2 lg:col-span-4 flex items-center gap-3">
            <div class="w-10 h-10 rounded-md bg-[#EEF3FD] border border-[#D7E3FC] text-[#154ECD] font-mono font-bold text-xs flex items-center justify-center shrink-0">
              ${escapeHtml(initials)}
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="font-bold text-base tracking-tight text-[#080808] truncate">${escapeHtml(athlete.name)}</span>
                ${athlete.isCurrentViewer ? '<span class="px-1.5 py-0.5 rounded text-[9px] font-geist font-semibold uppercase tracking-wider bg-[#EEF3FD] text-[#154ECD] border border-[#D7E3FC]">You</span>' : ''}
              </div>
              <span class="text-[11px] font-geist text-[#70706B] block truncate">${escapeHtml(athlete.eventGroup || 'Varsity XC & Track')}</span>
            </div>
          </div>

          <div class="lg:col-span-3">
            <span class="text-[9px] font-geist font-semibold uppercase tracking-wide text-[#70706B] block">Cumulative Mileage</span>
            <div class="font-mono text-lg font-bold text-[#154ECD] tabular-numbers leading-tight mt-0.5">
              ${Number(athlete.cumulativeMileage || 0).toFixed(2)} <span class="text-[10px] font-normal text-[#70706B]">mi</span>
            </div>
          </div>

          <div class="lg:col-span-2">
            <span class="text-[9px] font-geist font-semibold uppercase tracking-wide text-[#70706B] block">Weekly Mileage (Wk ${activeWeek.weekNumber})</span>
            <div class="font-mono text-lg font-bold text-[#080808] tabular-numbers leading-tight mt-0.5">
              ${Number(activeWeek.totalMileage || 0).toFixed(2)} <span class="text-[10px] font-normal text-[#70706B]">mi</span>
            </div>
          </div>

          <div class="col-span-2 lg:col-span-3 flex items-center justify-between gap-2">
            <div title="${escapeHtml(exactUpdated)}">
              <span class="text-[9px] font-geist font-semibold uppercase tracking-wide text-[#70706B] block">Last Updated</span>
              <span class="font-mono text-xs font-semibold text-[#575757] mt-0.5 block">${escapeHtml(relativeUpdated)}</span>
            </div>
            <div class="w-8 h-8 rounded bg-[#FAFAF8] hairline-border flex items-center justify-center text-[#575757] transition-transform ${isExpanded ? 'rotate-180 bg-[#EEF3FD] text-[#154ECD] border-[#D7E3FC]' : ''}">
              <span class="material-symbols-outlined text-[18px]">expand_more</span>
            </div>
          </div>
        </div>

        ${isExpanded ? renderExpandedAthletePanel(athlete, activeWeek) : ''}
      </article>
    `;
  }).join('');
};

function renderExpandedAthletePanel(athlete, activeWeek) {
  const weeks = athlete.weeks || [];
  const dailyTotals = activeWeek.dailyTotals || {};
  const dateKeys = Object.keys(dailyTotals);
  const vals = dateKeys.map(k => Number(dailyTotals[k] || 0));
  const maxDayMiles = vals.length > 0 ? Math.max(...vals, 12.0) : 12.0;

  const weekRuns = activeWeek.runs || [];
  const publicComments = weekRuns.filter(r => r.publicComment && r.publicComment.trim());
  const privateComments = weekRuns.filter(r => r.privateComment && r.privateComment.trim());

  return `
    <div class="border-t border-[#ECECE9] bg-[#FAFAF8]/60 p-5 space-y-5">
      <!-- Personal & Team Goals -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div class="bg-[#FFFFFF] p-3.5 rounded hairline-border">
          <span class="text-[9px] font-geist font-semibold uppercase text-[#70706B] tracking-wide block">Personal Goal</span>
          <p class="text-xs text-[#080808] font-medium leading-snug mt-1">${escapeHtml(athlete.personalGoal || '')}</p>
        </div>
        <div class="bg-[#FFFFFF] p-3.5 rounded hairline-border">
          <span class="text-[9px] font-geist font-semibold uppercase text-[#70706B] tracking-wide block">Team Goal</span>
          <p class="text-xs text-[#154ECD] font-semibold leading-snug mt-1">${escapeHtml(athlete.teamGoal || '')}</p>
        </div>
      </div>

      <!-- Clickable Individual Weeks -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5">
          ${weeks.map(w => {
            const isWkActive = w.weekNumber === activeWeek.weekNumber;
            const isCurrentWeek = w.weekNumber === teamState.currentWeek;
            const buttonStyle = isWkActive
              ? 'font-bold bg-[#154ECD] text-white shadow-sm'
              : isCurrentWeek
                ? 'font-semibold bg-[#EEF3FD] text-[#154ECD] border border-[#D7E3FC]'
                : 'font-medium bg-[#FFFFFF] text-[#575757] hover:text-[#080808] hover:bg-[#F2F2EE] hairline-border';
            return `
              <button type="button" onclick="selectTeamAthleteWeek(event, '${escapeHtml(athlete.name)}', ${w.weekNumber})"
                      class="px-3 py-1 rounded text-[11px] font-mono cursor-pointer transition-colors ${buttonStyle}">
                Week ${w.weekNumber}${isCurrentWeek ? ' <span class="ml-1 text-[9px] opacity-80">Now</span>' : ''} <span class="opacity-80 ml-1">${Number(w.totalMileage || 0).toFixed(1)}m</span>
              </button>
            `;
          }).join('')}
        </div>
        <span class="text-[11px] font-mono text-[#70706B]">${formatIsoToShort(activeWeek.startDate)} – ${formatIsoToShort(activeWeek.endDate)}</span>
      </div>

      <!-- Week Mileage Distribution Graph (Matching Your Logbook Style) -->
      <div class="rounded-lg bg-[#FFFFFF] hairline-border p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
        <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <div class="flex items-center gap-2">
              <h3 class="font-semibold text-base text-[#080808] tracking-tight">Week ${activeWeek.weekNumber} Mileage Distribution</h3>
              <span class="px-1.5 py-0.5 rounded text-[9px] font-geist font-medium bg-[#EEF3FD] text-[#154ECD] border border-[#D7E3FC]">${Number(activeWeek.totalMileage || 0).toFixed(2)} mi Total</span>
            </div>
            <p class="text-[11px] text-[#70706B] font-geist">Daily mileage vs ${Number(activeWeek.weeklyGoal ?? athlete.weeklyGoal ?? 55).toFixed(0)} mi target baseline</p>
          </div>
          <div class="flex items-center gap-2 bg-[#FAFAF8] px-2.5 py-1 rounded hairline-border">
            <div class="text-right">
              <div class="text-[9px] font-geist uppercase text-[#70706B]">Pace Avg</div>
              <div class="font-mono text-xs font-bold text-[#154ECD]">${escapeHtml(activeWeek.averagePace || '--:--')}/mi</div>
            </div>
            <span class="w-1.5 h-6 rounded-full bg-[#154ECD]"></span>
          </div>
        </div>
        <div class="h-32 w-full flex items-end justify-between gap-2.5 pt-3 pb-2 border-b border-[#ECECE9] font-mono">
          ${dateKeys.map(dateKey => {
            const dayMiles = Number(dailyTotals[dateKey] || 0);
            const shortDate = formatIsoToShort(dateKey);
            const isPeak = dayMiles >= 11;
            const valClass = isPeak ? 'text-[9px] text-[#154ECD] font-bold' : dayMiles > 0 ? 'text-[9px] text-[#70706B]' : 'text-[9px] text-[#8A8A85]';
            const dayClass = isPeak ? 'text-[10px] text-[#154ECD] font-geist font-bold' : 'text-[10px] text-[#70706B] font-geist font-medium';
            const barStyle = dayMiles > 0
              ? `height: ${Math.max(12, Math.round((dayMiles / maxDayMiles) * 96))}px;`
              : 'height: 8px;';
            const barClass = dayMiles > 0
              ? 'w-full max-w-[24px] rounded-t bg-[#154ECD]'
              : 'w-full max-w-[24px] rounded-t bg-[#F0F0EC] border border-dashed border-[#DCDCD6]';
            return `
              <div class="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                <span class="${valClass}">${dayMiles.toFixed(2)}</span>
                <div class="${barClass}" style="${barStyle}"></div>
                <span class="${dayClass}">${shortDate}</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Public & Private Comments -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="rounded-lg bg-[#FFFFFF] hairline-border p-4 space-y-2.5">
          <div class="flex items-center justify-between">
            <h4 class="font-semibold text-xs text-[#080808] tracking-tight">Public Comments — Week ${activeWeek.weekNumber}</h4>
            <span class="px-1.5 py-0.5 rounded text-[9px] font-geist font-semibold bg-[#EEF3FD] text-[#154ECD] border border-[#D7E3FC]">Visible to Team</span>
          </div>
          ${publicComments.length > 0 ? publicComments.map(r => `
            <div class="p-2.5 rounded bg-[#FAFAF8] hairline-border space-y-1">
              <div class="flex items-center justify-between text-[10px] font-mono text-[#70706B]">
                <span class="font-bold text-[#080808]">${formatIsoToShort(r.runDate)} • ${Number(r.mileage || 0).toFixed(2)} mi</span>
                <span>${escapeHtml(r.workoutType || 'Run')}</span>
              </div>
              <p class="text-xs text-[#080808] leading-snug">${escapeHtml(r.publicComment)}</p>
            </div>
          `).join('') : `<p class="text-[11px] font-geist text-[#70706B] italic">No public comments logged for Week ${activeWeek.weekNumber}.</p>`}
        </div>

        <div class="rounded-lg bg-[#FFFFFF] hairline-border p-4 space-y-2.5">
          <div class="flex items-center justify-between">
            <h4 class="font-semibold text-xs text-[#080808] tracking-tight flex items-center gap-1">
              <span class="material-symbols-outlined text-[14px] text-[#575757]">lock</span> Private Comments — Week ${activeWeek.weekNumber}
            </h4>
            <span class="px-1.5 py-0.5 rounded text-[9px] font-geist font-semibold bg-[#F4F4F2] text-[#575757] border border-[#DCDCD6]">Only You</span>
          </div>
          ${athlete.isCurrentViewer ? (
            privateComments.length > 0 ? privateComments.map(r => `
              <div class="p-2.5 rounded bg-[#FAFAF8] hairline-border space-y-1">
                <div class="flex items-center justify-between text-[10px] font-mono text-[#70706B]">
                  <span class="font-bold text-[#080808]">${formatIsoToShort(r.runDate)} • ${Number(r.mileage || 0).toFixed(2)} mi</span>
                  <span>${escapeHtml(r.workoutType || 'Run')}</span>
                </div>
                <p class="text-xs text-[#080808] leading-snug">${escapeHtml(r.privateComment)}</p>
              </div>
            `).join('') : `<p class="text-[11px] font-geist text-[#70706B] italic">No private comments logged for Week ${activeWeek.weekNumber}.</p>`
          ) : `
            <div class="p-3 rounded bg-[#FAFAF8] border border-dashed border-[#D1D1CB] flex items-start gap-2 text-[11px] font-geist text-[#70706B]">
              <span class="material-symbols-outlined text-[15px] text-[#70706B] mt-0.5">lock</span>
              <span>Private comments are hidden and visible only to <strong class="text-[#080808]">${escapeHtml(athlete.name)}</strong>. Sign in as ${escapeHtml(athlete.name)} to view their private notes.</span>
            </div>
          `}
        </div>
      </div>
    </div>
  `;
}

function formatRelativeTimestamp(isoStr) {
  if (!isoStr) return '—';
  const date = new Date(isoStr);
  if (isNaN(date.getTime())) return '—';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  return `${days}d ago`;
}

// ==========================================
// 8. ACCOUNT AUTH & EDITABLE GOALS CONTROLLER
// ==========================================

function applyAccountToUI(account) {
  if (!account || !account.name) return;

  currentAccount = account;
  CURRENT_ATHLETE = account.name;
  DEFAULT_WEEK_GOAL = Number(account.weeklyGoal || 55);
  teamState.viewer = account.name;

  const initials = account.name.slice(0, 2).toUpperCase();
  const headerInitials = document.getElementById('header-account-initials');
  if (headerInitials) headerInitials.textContent = initials;

  const headerName = document.getElementById('header-account-name');
  if (headerName) headerName.textContent = account.name;

  const eventGroupEl = document.getElementById('logbook-event-group');
  if (eventGroupEl) eventGroupEl.textContent = account.eventGroup || 'Varsity XC & Track';

  const breadcrumbEl = document.getElementById('logbook-breadcrumb-name');
  if (breadcrumbEl) breadcrumbEl.textContent = `${account.name}'s Logbook`;

  const mainHeadingEl = document.getElementById('logbook-main-heading');
  if (mainHeadingEl) mainHeadingEl.textContent = `${account.name}'s Training & Mileage Log`;

  const personalGoalEl = document.getElementById('logbook-personal-goal');
  if (personalGoalEl) personalGoalEl.textContent = account.personalGoal || 'Set a personal goal for the season';

  const teamSignedInEl = document.getElementById('team-signed-in-name');
  if (teamSignedInEl) teamSignedInEl.textContent = account.name;

  updateWeekChrome(getWeekRange(currentWeekNumber));
}

window.openAuthModal = function(mode, forceRequired) {
  authModalForced = Boolean(forceRequired);
  window.setAuthMode(mode === 'register' ? 'register' : 'login');

  const form = document.getElementById('auth-form');
  if (form) form.reset();

  const weeklyGoalInput = document.getElementById('auth-weekly-goal');
  if (weeklyGoalInput) weeklyGoalInput.value = '50';

  const errEl = document.getElementById('auth-error-msg');
  if (errEl) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  }

  const closeBtn = document.getElementById('auth-modal-close-btn');
  if (closeBtn) closeBtn.classList.toggle('hidden', authModalForced);

  const wrapper = document.getElementById('auth-modal-wrapper');
  if (wrapper) wrapper.classList.remove('hidden');

  const nameInput = document.getElementById('auth-name');
  if (nameInput) setTimeout(() => nameInput.focus(), 50);
};

window.closeAuthModal = function() {
  if (authModalForced && !currentAccount) return;
  const wrapper = document.getElementById('auth-modal-wrapper');
  if (wrapper) wrapper.classList.add('hidden');
};

window.handleAuthBackdropClick = function() {
  if (!authModalForced) {
    window.closeAuthModal();
  }
};

window.setAuthMode = function(mode) {
  authMode = mode === 'register' ? 'register' : 'login';
  const isRegister = authMode === 'register';

  const loginTab = document.getElementById('auth-tab-login');
  const regTab = document.getElementById('auth-tab-register');
  const regFields = document.getElementById('auth-register-fields');
  const submitBtn = document.getElementById('auth-submit-btn');
  const starterHint = document.getElementById('auth-starter-hint');
  const errEl = document.getElementById('auth-error-msg');

  if (loginTab) {
    loginTab.className = !isRegister
      ? 'flex-1 py-1.5 rounded text-xs font-geist font-semibold bg-[#154ECD] text-white shadow-sm cursor-pointer'
      : 'flex-1 py-1.5 rounded text-xs font-geist font-semibold bg-[#FAFAF8] text-[#575757] hover:text-[#080808] hairline-border cursor-pointer';
  }
  if (regTab) {
    regTab.className = isRegister
      ? 'flex-1 py-1.5 rounded text-xs font-geist font-semibold bg-[#154ECD] text-white shadow-sm cursor-pointer'
      : 'flex-1 py-1.5 rounded text-xs font-geist font-semibold bg-[#FAFAF8] text-[#575757] hover:text-[#080808] hairline-border cursor-pointer';
  }
  if (regFields) regFields.classList.toggle('hidden', !isRegister);
  if (submitBtn) submitBtn.textContent = isRegister ? 'Create Account & Sign In' : 'Sign In';
  if (starterHint) starterHint.classList.toggle('hidden', isRegister);
  if (errEl) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  }
};

window.submitAuthForm = async function(event) {
  if (event) event.preventDefault();

  const nameEl = document.getElementById('auth-name');
  const passEl = document.getElementById('auth-password');
  const errEl = document.getElementById('auth-error-msg');
  const submitBtn = document.getElementById('auth-submit-btn');

  const name = nameEl ? nameEl.value.trim() : '';
  const password = passEl ? passEl.value : '';

  if (errEl) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  }

  const isRegister = authMode === 'register';
  const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
  const payload = isRegister
    ? {
        name,
        password,
        eventGroup: (document.getElementById('auth-event-group')?.value || '').trim(),
        personalGoal: (document.getElementById('auth-personal-goal')?.value || '').trim(),
        weeklyGoal: parseFloat(document.getElementById('auth-weekly-goal')?.value || '50') || 50
      }
    : { name, password };

  if (submitBtn) submitBtn.disabled = true;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = data.error || 'Authentication failed. Please check your credentials.';
        errEl.classList.remove('hidden');
      }
      return;
    }

    localStorage.setItem(AUTH_STORAGE_KEY, data.name);
    authModalForced = false;
    weeklyGoalsByWeek = {};
    applyAccountToUI(data);
    window.closeAuthModal();

    teamState.expandedAthlete = null;
    try {
      await loadWeeklyGoals();
    } catch (error) {
      console.error('Failed to load weekly goals:', error);
    }

    const activeWeek = getWeekRange(currentWeekNumber);
    updateWeekChrome(activeWeek);
    renderWeekTableSkeleton(activeWeek.dates);
    renderWeeklyChartSkeleton(activeWeek.dates);
    await fetchAndRenderAll();

    if (teamState.currentView === 'team-logbook' || teamState.athletes.length > 0) {
      await fetchAndRenderTeamLogbook();
    }
  } catch (err) {
    console.error('Auth request failed:', err);
    if (errEl) {
      errEl.textContent = 'Could not reach server. Make sure Spring Boot is running.';
      errEl.classList.remove('hidden');
    }
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
};

window.signOutAccount = function() {
  localStorage.removeItem(AUTH_STORAGE_KEY);
  currentAccount = null;
  window.openAuthModal('login', true);
};

window.openEditGoalsModal = function() {
  if (!currentAccount) {
    window.openAuthModal('login', true);
    return;
  }

  const eventEl = document.getElementById('edit-event-group');
  const weeklyEl = document.getElementById('edit-weekly-goal');
  const personalEl = document.getElementById('edit-personal-goal');
  const errEl = document.getElementById('edit-goals-error');

  if (eventEl) eventEl.value = currentAccount.eventGroup || '';
  if (weeklyEl) weeklyEl.value = currentAccount.weeklyGoal != null ? currentAccount.weeklyGoal : 55;
  if (personalEl) personalEl.value = currentAccount.personalGoal || '';
  if (errEl) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  }

  const wrapper = document.getElementById('edit-goals-modal-wrapper');
  if (wrapper) wrapper.classList.remove('hidden');
};

window.closeEditGoalsModal = function() {
  const wrapper = document.getElementById('edit-goals-modal-wrapper');
  if (wrapper) wrapper.classList.add('hidden');
};

window.saveAthleteGoals = async function(event) {
  if (event) event.preventDefault();

  const eventEl = document.getElementById('edit-event-group');
  const weeklyEl = document.getElementById('edit-weekly-goal');
  const personalEl = document.getElementById('edit-personal-goal');
  const errEl = document.getElementById('edit-goals-error');

  const payload = {
    name: CURRENT_ATHLETE,
    eventGroup: eventEl ? eventEl.value.trim() : '',
    personalGoal: personalEl ? personalEl.value.trim() : '',
    weeklyGoal: parseFloat(weeklyEl ? weeklyEl.value : '55') || 55
  };

  try {
    const res = await fetch('/api/auth/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = data.error || 'Failed to save goals.';
        errEl.classList.remove('hidden');
      }
      return;
    }

    applyAccountToUI(data);
    window.closeEditGoalsModal();
    syncWeeklyGoalDisplay(currentWeekNumber);
    await refreshSummary();
    if (teamState.currentView === 'team-logbook' || teamState.athletes.length > 0) {
      await fetchAndRenderTeamLogbook();
    }
  } catch (err) {
    console.error('Failed to update profile goals:', err);
    if (errEl) {
      errEl.textContent = 'Network error while saving goals.';
      errEl.classList.remove('hidden');
    }
  }
};

async function initApp() {
  initDrawerObserver();
  initKeyboardEscape();
  initTableEventListeners();

  const todayIso = getTodayIso();
  currentWeekNumber = getCurrentSeasonWeek();
  const todayBadge = document.getElementById('today-date-badge');
  if (todayBadge) {
    const [year, month, day] = todayIso.split('-').map(Number);
    const todayLabel = new Date(year, month - 1, day).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });
    todayBadge.textContent = `Today: ${todayLabel} • Week ${currentWeekNumber}`;
  }

  const activeWeek = getWeekRange(currentWeekNumber);
  updateWeekChrome(activeWeek);
  renderWeekTableSkeleton(activeWeek.dates);
  renderWeeklyChartSkeleton(activeWeek.dates);

  const savedName = localStorage.getItem(AUTH_STORAGE_KEY);
  if (savedName) {
    try {
      const res = await fetch(`/api/auth/account?name=${encodeURIComponent(savedName)}`);
      if (res.ok) {
        const account = await res.json();
        applyAccountToUI(account);
        try {
          await loadWeeklyGoals();
        } catch (error) {
          console.error('Failed to load weekly goals:', error);
        }
        updateWeekChrome(activeWeek);
        await fetchAndRenderAll();
        if (window.location.hash === '#team-logbook') {
          window.switchMainView('team-logbook');
        }
        return;
      }
    } catch (err) {
      console.warn('Could not restore saved session:', err);
    }
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }

  if (window.location.hash === '#team-logbook') {
    window.switchMainView('team-logbook');
  }
  window.openAuthModal('login', true);
}

// Auto-run when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
