// 9STRIDE//OPS — Carter's Training Logbook
// Thin UI controller: DOM rendering and REST fetch() calls only.
// All math, shoe totals, and weekly aggregations live in Java (TrainingLogService).

const CURRENT_ATHLETE = 'Carter';
const WEEK_START = '2026-08-24';
const WEEK_END = '2026-08-30';
const WEEK_GOAL = 55;

const WEEK_DATES = [
  '2026-08-24',
  '2026-08-25',
  '2026-08-26',
  '2026-08-27',
  '2026-08-28',
  '2026-08-29',
  '2026-08-30'
];

let cachedRuns = [];
let dailyLogsByDate = {};
let currentInjuryDateIso = WEEK_START;
let hasAttemptedInitialSeed = false;

const commentDebounceTimers = {};
let calcDebounceTimer = null;

// ==========================================
// 1. GLOBAL WINDOW-ATTACHED MODAL HANDLERS
// ==========================================

// Opens the Add Run modal and pre-fills date/slot
window.openAddRunModal = function(arg1, arg2) {
  let defaultDate = WEEK_START;
  let defaultSlot = 'Run 1';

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

  const titleEl = document.getElementById('modal-title');
  if (titleEl) titleEl.textContent = 'Log Training Run';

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
  if (dateEl) dateEl.value = run.runDate || WEEK_START;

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

  const shoeEl = document.getElementById('modal-shoe');
  if (shoeEl) shoeEl.value = run.shoe || '';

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

  const miles = parseFloat(milesInput ? milesInput.value : '0') || null;
  const timeStr = timeInput ? timeInput.value.trim() : '';
  const paceStr = paceInput ? paceInput.value.trim() : '';
  const shoeStr = shoeInput ? shoeInput.value.trim() : '';

  const payload = {
    athleteName: CURRENT_ATHLETE,
    runDate: normalizeDateToIso(dateInput ? dateInput.value : WEEK_START),
    sessionSlot: slotInput ? slotInput.value : 'Run 1',
    mileage: miles,
    pace: paceStr || null,
    totalTime: timeStr || null,
    workoutType: workoutTypeInput ? workoutTypeInput.value : 'Normal Run',
    shoe: shoeStr || null
  };

  try {
    const url = runId ? `/api/runs/${runId}` : '/api/runs';
    const method = runId ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      throw new Error(`Failed to save run: ${res.status}`);
    }

    window.closeAddRunModal();
    await fetchAndRenderAll();
  } catch (err) {
    console.error('Save run failed:', err);
    alert('Failed to save run to backend database. Please check console.');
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

// Flushes any pending debounced comments and refreshes summary totals
window.saveWeekLog = async function() {
  const pendingSaves = [];
  Object.keys(commentDebounceTimers).forEach(dateIso => {
    clearTimeout(commentDebounceTimers[dateIso]);
    delete commentDebounceTimers[dateIso];
    const textarea = document.querySelector(`textarea[data-date="${dateIso}"][data-field="dailyComment"]`);
    if (textarea) {
      pendingSaves.push(updateDailyLogField(dateIso, { dailyComment: textarea.value }));
    }
  });

  if (pendingSaves.length > 0) {
    await Promise.all(pendingSaves);
  }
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

// ==========================================
// 3. CORE DATA SYNC: RUNS & DAILY LOGS
// ==========================================

// Fetches runs, daily logs, and summary totals from the Java backend
async function fetchAndRenderAll() {
  try {
    const query = `athleteName=${encodeURIComponent(CURRENT_ATHLETE)}&startDate=${WEEK_START}&endDate=${WEEK_END}`;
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

    if ((!runs || runs.length === 0) && (!logs || logs.length === 0) && !hasAttemptedInitialSeed) {
      hasAttemptedInitialSeed = true;
      await seedInitialWeekData();
      return;
    }

    cachedRuns = runs || [];
    dailyLogsByDate = {};
    (logs || []).forEach(log => {
      if (log.logDate) {
        dailyLogsByDate[log.logDate] = log;
      }
    });

    renderRuns(cachedRuns);
    renderDailyLogs();
    await refreshSummary();
  } catch (err) {
    console.error('Error syncing week data:', err);
  }
}

// Fetches computed weekly stats and footer totals from Java
async function refreshSummary() {
  try {
    const summaryUrl = `/api/runs/summary?athleteName=${encodeURIComponent(CURRENT_ATHLETE)}&startDate=${WEEK_START}&endDate=${WEEK_END}&goal=${WEEK_GOAL}`;
    const res = await fetch(summaryUrl);
    if (res.ok) {
      const summary = await res.json();
      renderWeeklySummary(summary);
    }
  } catch (err) {
    console.error('Error refreshing weekly summary:', err);
  }
}

// Seeds initial Week 1 runs once when database has no entries
async function seedInitialWeekData() {
  const initialRuns = [
    {
      athleteName: CURRENT_ATHLETE,
      runDate: '2026-08-24',
      sessionSlot: 'Run 1',
      mileage: 8.14,
      pace: '6:45',
      totalTime: '54:56',
      workoutType: 'Normal Run',
      shoe: 'Nike Vomero'
    },
    {
      athleteName: CURRENT_ATHLETE,
      runDate: '2026-08-25',
      sessionSlot: 'Run 1',
      mileage: 12.00,
      pace: '6:40',
      totalTime: '1:20:00',
      workoutType: 'Long Run',
      shoe: 'Nike Vomero'
    },
    {
      athleteName: CURRENT_ATHLETE,
      runDate: '2026-08-26',
      sessionSlot: 'Run 1',
      mileage: 9.33,
      pace: '6:50',
      totalTime: '1:03:52',
      workoutType: 'Normal Run',
      shoe: 'Adidas Adistar'
    },
    {
      athleteName: CURRENT_ATHLETE,
      runDate: '2026-08-27',
      sessionSlot: 'Run 1',
      mileage: 7.00,
      pace: '6:42',
      totalTime: '46:54',
      workoutType: 'Normal Run',
      shoe: 'Adidas Adistar'
    },
    {
      athleteName: CURRENT_ATHLETE,
      runDate: '2026-08-28',
      sessionSlot: 'Run 1',
      mileage: 7.84,
      pace: '6:38',
      totalTime: '52:00',
      workoutType: 'Normal Run',
      shoe: 'Nike Vomero'
    },
    {
      athleteName: CURRENT_ATHLETE,
      runDate: '2026-08-29',
      sessionSlot: 'Run 1',
      mileage: 11.51,
      pace: '6:44',
      totalTime: '1:17:30',
      workoutType: 'Workout',
      shoe: 'Adidas Adistar'
    }
  ];

  try {
    for (const run of initialRuns) {
      await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(run)
      });
    }
    await fetchAndRenderAll();
  } catch (err) {
    console.error('Failed to seed initial week runs:', err);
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
    crossTrainDone: false,
    crossTrainType: 'None',
    crossTrainMinutes: 0.0,
    crossTrain2Done: false,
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
async function updateDailyLogField(dateIso, updates) {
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
    await refreshSummary();
    return saved;
  } catch (err) {
    console.error('Failed to save daily log:', err);
  }
}

// ==========================================
// 5. DOM RENDERING: RUNS, DAILY LOGS & FOOTER
// ==========================================

// Renders run details and shoe names into Run 1 and Run 2 cells without touching Daily Comments
function renderRuns(runs) {
  WEEK_DATES.forEach(dateStr => {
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
function renderDailyLogs() {
  WEEK_DATES.forEach(dateStr => {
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

    const xt1DoneEl = document.querySelector(`[data-date="${dateStr}"][data-field="crossTrainDone"]`);
    if (xt1DoneEl) xt1DoneEl.checked = Boolean(log.crossTrainDone);

    const xt1TypeEl = document.querySelector(`[data-date="${dateStr}"][data-field="crossTrainType"]`);
    if (xt1TypeEl) xt1TypeEl.value = log.crossTrainType || 'None';

    const xt1MinEl = document.querySelector(`[data-date="${dateStr}"][data-field="crossTrainMinutes"]`);
    if (xt1MinEl && document.activeElement !== xt1MinEl) {
      xt1MinEl.value = log.crossTrainMinutes != null ? log.crossTrainMinutes : 0;
    }

    const xt2DoneEl = document.querySelector(`[data-date="${dateStr}"][data-field="crossTrain2Done"]`);
    if (xt2DoneEl) xt2DoneEl.checked = Boolean(log.crossTrain2Done);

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

// Updates banner, chart bars, and all Week 1 footer totals from WeeklySummary JSON
function renderWeeklySummary(summary) {
  if (!summary) return;

  const totalMiles = Number(summary.totalMileage || 0);
  const avgPaceStr = summary.averagePace || '--:--';

  const bannerEl = document.getElementById('weekly-total-banner');
  if (bannerEl) bannerEl.textContent = `${totalMiles.toFixed(2)} mi`;

  const goalDiffEl = document.getElementById('weekly-goal-diff');
  if (goalDiffEl) {
    const diff = totalMiles - WEEK_GOAL;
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

  WEEK_DATES.forEach(dateStr => {
    const short = formatIsoToShort(dateStr);
    const [m, d] = short.split('/');
    const valEl = document.getElementById(`chart-val-${m}-${d}`);
    const barEl = document.getElementById(`chart-bar-${m}-${d}`);

    const dayMiles = Number(dailyTotals[dateStr] || 0);

    if (valEl) {
      valEl.textContent = dayMiles.toFixed(2);
      if (dayMiles >= 11) {
        valEl.className = 'text-[9px] text-[#154ECD] font-bold';
      } else if (dayMiles > 0) {
        valEl.className = 'text-[9px] text-[#70706B]';
      } else {
        valEl.className = 'text-[9px] text-[#8A8A85]';
      }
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

function applySleepPillStyle(dateIso, sleepHours) {
  const pill = document.querySelector(`[data-date="${dateIso}"][data-field="sleepPill"]`);
  if (!pill) return;

  const base = 'inline-flex items-center justify-center px-2 py-0.5 rounded-full transition-colors';
  if (sleepHours != null && !isNaN(sleepHours) && sleepHours >= 8) {
    pill.className = `${base} bg-[#16A34A] text-white`;
  } else if (sleepHours != null && !isNaN(sleepHours) && sleepHours > 0 && sleepHours < 6.5) {
    pill.className = `${base} bg-[#DC2626] text-white`;
  } else if (sleepHours != null && !isNaN(sleepHours) && sleepHours > 0) {
    pill.className = `${base} bg-[#154ECD] text-white`;
  } else {
    pill.className = `${base} bg-[#FAFAF8] text-[#70706B] border border-[#DCDCD6]`;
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
      field === 'liftDone' ||
      field === 'crossTrainDone' ||
      field === 'crossTrain2Done'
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
  if (!dateStr) return WEEK_START;
  const str = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  const parts = str.split('/');
  if (parts.length === 2) {
    const m = parts[0].padStart(2, '0');
    const d = parts[1].padStart(2, '0');
    return `2026-${m}-${d}`;
  } else if (parts.length === 3) {
    const m = parts[0].padStart(2, '0');
    const d = parts[1].padStart(2, '0');
    const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
    return `${y}-${m}-${d}`;
  }
  return WEEK_START;
}

function formatIsoToShort(isoStr) {
  if (!isoStr) return '8/24';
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
      const drawer = document.getElementById('quick-log-drawer');
      if (drawer) drawer.classList.add('translate-x-full');
    }
  });
}

function initApp() {
  initDrawerObserver();
  initKeyboardEscape();
  initTableEventListeners();
  fetchAndRenderAll();
}

// Auto-run when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
