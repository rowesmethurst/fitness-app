// Simple offline fitness PWA using localStorage
const $ = (q, el=document) => el.querySelector(q);
const $$ = (q, el=document) => Array.from(el.querySelectorAll(q));
const state = {
  workouts: JSON.parse(localStorage.getItem('workouts') || '[]'),
  logs: JSON.parse(localStorage.getItem('logs') || '{}'), // date -> entries
  habits: JSON.parse(localStorage.getItem('habits') || '[]'),
  dark: JSON.parse(localStorage.getItem('dark') || 'true')
};

document.addEventListener('DOMContentLoaded', () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('service-worker.js');
  document.body.classList.toggle('light', !state.dark);
  initTabs();
  renderToday();
  renderWorkouts();
  renderHabits();
  bindForms();
});

function initTabs(){
  $$('.tab').forEach(btn => btn.addEventListener('click', () => {
    $$('.tab').forEach(b => b.classList.remove('active'));
    $$('.tabpanel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    $('#' + btn.dataset.tab).classList.add('active');
  }));
}

function todayKey(){ return new Date().toISOString().slice(0,10); }

function renderToday(){
  const key = todayKey();
  const entries = state.logs[key] || [];
  $('#todaySummary').innerHTML = entries.length ? 
    `<strong>${entries.length}</strong> sets logged today.` :
    `No logs yet. Use Quick Log below.`;
  $('#todayLog').innerHTML = entries.length ? entries.map(e => `
    <div class="row" style="justify-content:space-between">
      <div><strong>${e.name}</strong> — ${e.sets} x ${e.reps}</div>
      <div class="muted">${e.notes || ''}</div>
    </div>
  `).join('') : '<em class="muted">Nothing logged.</em>';
}

function renderWorkouts(){
  const ul = $('#workoutList');
  if (!state.workouts.length){
    ul.innerHTML = '<li class="muted">No workouts yet. Add one below.</li>';
    return;
  }
  ul.innerHTML = state.workouts.map((w,i) => `
    <li class="card">
      <div class="row" style="justify-content:space-between">
        <strong>${w.title}</strong>
        <div class="row">
          <button data-run="${i}">Start</button>
          <button class="ghost" data-del="${i}">Delete</button>
        </div>
      </div>
      <ol style="margin-top:6px">
        ${w.exercises.map(x => `<li>${x}</li>`).join('')}
      </ol>
    </li>
  `).join('');
  // Attach handlers
  $$('#workoutList [data-del]').forEach(b => b.addEventListener('click', () => {
    const i = +b.dataset.del;
    state.workouts.splice(i,1);
    save();
    renderWorkouts();
  }));
  $$('#workoutList [data-run]').forEach(b => b.addEventListener('click', () => {
    const i = +b.dataset.run;
    startWorkout(state.workouts[i]);
  }));
}

function renderHabits(){
  const ul = $('#habitList');
  if (!state.habits.length){
    ul.innerHTML = '<li class="muted">No habits yet. Add one above.</li>';
    return;
  }
  const key = todayKey();
  ul.innerHTML = state.habits.map((h,i) => {
    const done = (h.history || {})[key];
    return `<li class="row" style="justify-content:space-between">
      <div>${h.name}</div>
      <button data-toggle="${i}" class="${done?'ghost':''}">${done?'Done':'Mark Done'}</button>
    </li>`;
  }).join('');
  $$('#habitList [data-toggle]').forEach(b => b.addEventListener('click', () => {
    const i = +b.dataset.toggle;
    state.habits[i].history = state.habits[i].history || {};
    state.habits[i].history[todayKey()] = !state.habits[i].history[todayKey()];
    save();
    renderHabits();
  }));
}

function bindForms(){
  $('#quickLog').addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const entry = {
      name: fd.get('name').trim(),
      sets: +fd.get('sets'),
      reps: +fd.get('reps'),
      notes: fd.get('notes').trim()
    };
    const key = todayKey();
    state.logs[key] = state.logs[key] || [];
    state.logs[key].push(entry);
    save();
    e.target.reset();
    renderToday();
    playBeep();
  });

  $('#addWorkoutForm').addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const title = fd.get('title').trim();
    const raw = fd.get('exercises').split('\n').map(s => s.trim()).filter(Boolean);
    state.workouts.push({ title, exercises: raw });
    save();
    e.target.reset();
    renderWorkouts();
  });

  $('#habitForm').addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    state.habits.push({ name: fd.get('habitName').trim(), history: {} });
    save();
    e.target.reset();
    renderHabits();
  });

  $('#startTimer').addEventListener('click', startTimer);
  $('#pauseTimer').addEventListener('click', pauseTimer);
  $('#resetTimer').addEventListener('click', resetTimer);
  $('#restSeconds').addEventListener('change', updateTimerDisplay);
  $('#exportData').addEventListener('click', exportData);
  $('#importData').addEventListener('change', importData);
  $('#clearData').addEventListener('click', () => { if(confirm('Erase all data?')){ localStorage.clear(); location.reload(); } });
  $('#darkMode').checked = state.dark;
  $('#darkMode').addEventListener('change', e => {
    state.dark = e.target.checked;
    document.body.classList.toggle('light', !state.dark);
    save();
  });
  $('#addSample').addEventListener('click', () => {
    if (!confirm('Load sample data? This adds example workouts/habits.')) return;
    if (!state.workouts.length){
      state.workouts = [
        { title:'Full Body A', exercises:['Squat | 3x5','Bench | 3x5','Row | 3x8'] },
        { title:'Push Day', exercises:['OHP | 4x6','Incline DB Press | 3x10','Triceps Pushdown | 3x12'] }
      ];
    }
    if (!state.habits.length){
      state.habits = [{name:'Hydrate 8 cups', history:{}},{name:'Sleep 8h', history:{}},{name:'10k steps', history:{}}];
    }
    save();
    renderWorkouts();
    renderHabits();
  });
}

// Timer logic
let timer = { remain: 60, id: null };
function updateTimerDisplay(){
  const s = Math.max(5, parseInt($('#restSeconds').value||'60',10));
  if (!timer.id) timer.remain = s;
  $('#timerDisplay').textContent = fmt(timer.remain);
}
function startTimer(){
  if (timer.id) return;
  timer.remain = isNaN(timer.remain) ? 60 : timer.remain;
  timer.id = setInterval(() => {
    timer.remain--;
    $('#timerDisplay').textContent = fmt(timer.remain);
    if (timer.remain <= 0){
      playBeep();
      clearInterval(timer.id);
      timer.id = null;
      timer.remain = parseInt($('#restSeconds').value||'60',10);
      $('#timerDisplay').textContent = fmt(timer.remain);
      alert('Rest complete!');
    }
  }, 1000);
}
function pauseTimer(){ if (timer.id){ clearInterval(timer.id); timer.id = null; } }
function resetTimer(){ pauseTimer(); timer.remain = parseInt($('#restSeconds').value||'60',10); $('#timerDisplay').textContent = fmt(timer.remain); }
function fmt(s){ s=Math.max(0,s|0); const m=(s/60)|0; const r=(s%60)|0; return String(m).padStart(2,'0')+':'+String(r).padStart(2,'0'); }
function playBeep(){ const a=$('#beep'); a.currentTime=0; a.play().catch(()=>{}); }

function save(){
  localStorage.setItem('workouts', JSON.stringify(state.workouts));
  localStorage.setItem('logs', JSON.stringify(state.logs));
  localStorage.setItem('habits', JSON.stringify(state.habits));
  localStorage.setItem('dark', JSON.stringify(state.dark));
}

// Workout "runner" – very simple
function startWorkout(w){
  alert('Starting ' + w.title + '. Use Quick Log to record sets.');
}

// Export / Import
function exportData(){
  const data = {
    workouts: state.workouts,
    logs: state.logs,
    habits: state.habits,
    exportedAt: new Date().toISOString()
  };
  const blob = new Blob([JSON.stringify(data,null,2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'fitbuddy-data.json';
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

async function importData(e){
  const file = e.target.files[0];
  if (!file) return;
  const text = await file.text();
  try{
    const data = JSON.parse(text);
    if (confirm('Replace current data with imported file?')){
      state.workouts = data.workouts || [];
      state.logs = data.logs || {};
      state.habits = data.habits || [];
      save();
      renderWorkouts(); renderToday(); renderHabits();
    }
  }catch(err){ alert('Invalid file'); }
}
