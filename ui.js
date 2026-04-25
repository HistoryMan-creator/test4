// ui.js — UI: модалки, тосты, тема, онбординг, настройки, статистика
// Загружается первым (нет зависимостей от app.js)
'use strict';

// ── Минимальный CSS для шапки (без скрытия элементов) ──
(function() {
    const s = document.createElement('style');
    s.id = '_topbar_css';
    s.textContent =
        '#top-stats-bar [data-card]{transition:opacity .15s,transform .15s;cursor:pointer}' +
        '#top-stats-bar [data-card]:active{opacity:.75;transform:scale(.95)}';
    (document.head || document.documentElement).appendChild(s);
})();

// ── Скрыть чекбокс "скрывать выученное" — он больше не нужен ──
function patchHeaderDOM() {
    const hll = document.getElementById('pg-hide-learned-container');
    if (hll) hll.style.display = 'none';
}

// Запускаем максимально рано
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', patchHeaderDOM, { once: true });
} else {
    patchHeaderDOM();
}

window.showModal = function(id) {
    const m = document.getElementById(id); if(!m) return;
    m.classList.remove('hidden'); m.classList.add('flex');
    setTimeout(() => m.classList.remove('opacity-0'), 10);
};
window.hideModal = function(id) {
    const m = document.getElementById(id); if(!m) return;
    m.classList.add('opacity-0');
    setTimeout(() => { m.classList.add('hidden'); m.classList.remove('flex'); }, 300);
};

window._currentHwStudentId = null;
window._currentHwTask = 'task4';

window.promptAssignHw = function(studentId, name) {
    window._currentHwStudentId = studentId;
    window._currentHwTask = 'task4';
    document.getElementById('assign-hw-student-name').textContent = name || 'Ученик';
    document.getElementById('assign-hw-rows').value = '';
    document.getElementById('assign-hw-deadline').value = '';
    // Сбросить кнопки
    document.querySelectorAll('.hw-task-btn').forEach(b => b.className = b.className.replace(/bg-blue-50 border-blue-500 text-blue-700 dark:bg-blue-900\/30 dark:text-blue-300/g, 'bg-white border-gray-200 text-gray-600 dark:bg-[#2c2c2c] dark:border-[#3f3f46] dark:text-gray-400'));
    const def = document.getElementById('hw-task-btn-task4');
    if (def) def.className = def.className.replace('bg-white border-gray-200 text-gray-600 dark:bg-[#2c2c2c] dark:border-[#3f3f46] dark:text-gray-400', 'bg-blue-50 border-blue-500 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300');
    document.querySelectorAll('.hw-rows-btn').forEach(b => b.className = b.className.replace('border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300', 'border-gray-200 bg-white text-gray-600 dark:bg-[#2c2c2c] dark:border-[#3f3f46] dark:text-gray-400'));
    document.querySelectorAll('.hw-deadline-btn').forEach(b => b.className = b.className.replace('border-purple-500 bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300', 'border-gray-200 bg-white text-gray-600 dark:bg-[#2c2c2c] dark:border-[#3f3f46] dark:text-gray-400'));
    showModal('assign-hw-modal');
};

window.selectHwTask = function(task) {
    window._currentHwTask = task;
    ['task3','task4','task5','task7'].forEach(t => {
        const btn = document.getElementById('hw-task-btn-' + t);
        if (!btn) return;
        const active = t === task;
        btn.style.cssText = active
            ? 'border-color:#3b82f6;background:#eff6ff;color:#1d4ed8'
            : '';
    });
};

window.setHwRows = function(n) {
    document.getElementById('assign-hw-rows').value = n;
    document.querySelectorAll('.hw-rows-btn').forEach(b => {
        const active = Number(b.dataset.rows) === n;
        b.style.cssText = active ? 'border-color:#3b82f6;background:#eff6ff;color:#1d4ed8' : '';
    });
};

window.setHwDeadline = function(days) {
    const d = new Date(); d.setDate(d.getDate() + days);
    document.getElementById('assign-hw-deadline').value = d.toISOString().split('T')[0];
    document.querySelectorAll('.hw-deadline-btn').forEach(b => {
        const active = Number(b.dataset.days) === days;
        b.style.cssText = active ? 'border-color:#7c3aed;background:#f5f3ff;color:#6d28d9' : '';
    });
};

window.submitAssignHw = function() {
    const num = parseInt(document.getElementById('assign-hw-rows').value);
    if (isNaN(num) || num <= 0) return showToast('⚠️', 'Введите количество строк', 'bg-rose-500', 'border-rose-700');
    const task = window._currentHwTask || 'task4';
    const deadline = document.getElementById('assign-hw-deadline').value || null;
    hideModal('assign-hw-modal');
    if (window._assignHwDb) window._assignHwDb(window._currentHwStudentId, num, task, deadline);
};

function checkOnboarding() {
    if (!localStorage.getItem('ege_onboarding_done')) {
        $('onboarding-overlay').classList.remove('hidden');
        $('onboarding-overlay').classList.add('flex');
    }
}
window.nextOnbStep = function(step) {
    haptic('light');
    for (let i = 1; i <= 6; i++) {
        const s = $('onb-step-' + i); if (s) s.classList.toggle('hidden', i !== step);
        const d = $('onb-dot-' + i); if (d) { 
            d.classList.toggle('bg-blue-500', i === step); 
            d.classList.toggle('bg-gray-300', i !== step && i > step); 
            d.classList.toggle('bg-blue-200', i < step);
            d.classList.toggle('dark:bg-gray-600', i !== step);
        }
    }
};
window.finishOnboarding = function() {
    haptic('medium');
    // Save name/class from onboarding slide 6 if provided
    const onbName = $('onb-name-input') ? $('onb-name-input').value.trim() : '';
    const onbClass = $('onb-class-input') ? $('onb-class-input').value.trim() : '';
    if (onbName) localStorage.setItem('student_manual_name', onbName);
    if (onbClass) localStorage.setItem('student_class_code', onbClass);
    localStorage.setItem('ege_onboarding_done', '1');
    $('onboarding-overlay').classList.add('hidden');
    $('onboarding-overlay').classList.remove('flex');
    if (onbName || onbClass) {
        if (window.syncProgressToCloud) window.syncProgressToCloud();
        showToast('✅', 'Профиль сохранён! Удачи на ЕГЭ!', 'bg-emerald-500', 'border-emerald-700');
    }
};

// === PULL-TO-REFRESH ===
document.addEventListener('app:ready', function initPullToRefresh() {
    let startY = 0, pulling = false;
    const lobby = document.getElementById('lobby-area');
    if (!lobby) return;
    lobby.addEventListener('touchstart', function(e) {
        if (window.scrollY === 0 && !document.body.classList.contains('in-game')) {
            startY = e.touches[0].clientY;
            pulling = true;
        }
    }, { passive: true });
    lobby.addEventListener('touchmove', function(e) {
        if (!pulling) return;
        const diff = e.touches[0].clientY - startY;
        if (diff > 80) {
            pulling = false;
            if (typeof haptic === 'function') haptic('medium');
            if (window.loadProgressFromCloud) window.loadProgressFromCloud();
            if (typeof updateProgressBars === 'function') updateProgressBars();
            if (typeof updateGlobalUI === 'function') updateGlobalUI();
            showToast('🔄', 'Обновлено!', 'bg-blue-500', 'border-blue-700');
        }
    }, { passive: true });
    lobby.addEventListener('touchend', function() { pulling = false; }, { passive: true });
}, { once: true });

document.addEventListener('app:ready', function() {
    patchHeaderDOM();
    if (typeof updateGlobalUI === 'function') updateGlobalUI();
    // data.js уже загружен — можно корректно посчитать дела
    if (typeof window.refreshDetectiveCaseOptions === 'function') window.refreshDetectiveCaseOptions();
}, { once: true });

// Обновляет лейблы опций в #pg-filter-case, добавляя счётчик «N дел».
// Категории с числом дел < MIN_CASES_TO_SHOW скрываются, остальные получают пометку «· N дел».
// Чтобы вернуть одиночные категории — изменить MIN_CASES_TO_SHOW на 1.
window.refreshDetectiveCaseOptions = function() {
    const MIN_CASES_TO_SHOW = 2;
    const select = $('pg-filter-case');
    if (!select || typeof detectiveCases === 'undefined') return;
    Array.from(select.options).forEach(opt => {
        // Сохраняем исходный текст один раз
        if (!opt.dataset.baseLabel) opt.dataset.baseLabel = opt.textContent.replace(/\s·\s.*$/, '').trim();
        const key = opt.value;
        const arr = detectiveCases[key];
        const count = Array.isArray(arr) ? arr.length : 0;
        if (count < MIN_CASES_TO_SHOW) {
            opt.hidden = true;
            opt.disabled = true;
            opt.textContent = opt.dataset.baseLabel + (count === 0 ? ' · пусто' : ' · 1 дело');
        } else {
            opt.hidden = false;
            opt.disabled = false;
            opt.textContent = opt.dataset.baseLabel + ` · ${count} дел`;
        }
    });
    // Если текущий выбранный пункт оказался скрыт — переключимся на первый видимый
    if (select.selectedOptions[0] && select.selectedOptions[0].hidden) {
        const firstVisible = Array.from(select.options).find(o => !o.hidden);
        if (firstVisible) {
            select.value = firstVisible.value;
            // Синхронизируем системный #filter-case, чтобы игра стартовала с валидной категорией
            const sysSelect = $('filter-case');
            if (sysSelect) sysSelect.value = firstVisible.value;
        }
    }
};

window.openGlobalSettings = function() {
    $('pre-game-title').innerText = 'Глобальные настройки';
    window.refreshDetectiveCaseOptions();
    
    $('pg-period-container').classList.remove('hidden');
    $('pg-rows-container').classList.remove('hidden');
    $('pg-case-container').classList.add('hidden'); 
    $('pg-database-container').classList.remove('hidden'); 
    if ($('pg-hide-learned-container')) $('pg-hide-learned-container').classList.add('hidden');
    
    if (window.state.currentMode === 'detective') {
        $('pg-period-container').classList.add('hidden');
        $('pg-rows-container').classList.add('hidden');
        $('pg-database-container').classList.add('hidden');
        if ($('pg-hide-learned-container')) $('pg-hide-learned-container').classList.add('hidden');
        $('pg-case-container').classList.remove('hidden');
    }
    if (window.state.currentMode === 'redpencil') {
        $('pg-rows-container').classList.add('hidden');
        $('pg-database-container').classList.add('hidden');
    }
    
    if ($('filter-period')) $('pg-filter-period').value = $('filter-period').value || 'all';
    if ($('filter-case')) $('pg-filter-case').value = $('filter-case').value || 'rtw';
    if ($('filter-database')) $('pg-filter-database').value = $('filter-database').value || 'top100';
    if ($('filter-rows')) window.setPgRows($('filter-rows').value || '4');
    
    if ($('pg-filter-period').value === 'custom') {
        if (!$('pg-custom-year-start').value || $('pg-custom-year-start').value === '0') $('pg-custom-year-start').value = '862';
        if (!$('pg-custom-year-end').value || $('pg-custom-year-end').value === '0') $('pg-custom-year-end').value = '2026';
    }
    checkCustomPeriod(); 
    showModal('pre-game-modal'); 
    setTimeout(() => $('pg-sheet').classList.remove('translate-y-full'), 10);
};

window.closePreGameModal = function() { hideModal('pre-game-modal'); $('pg-sheet').classList.add('translate-y-full'); };
window.checkCustomPeriod = function() { $('pg-custom-period-container').classList.toggle('hidden', $('pg-filter-period').value !== 'custom'); };
window.setPgRows = function(rows) { $$('.pg-row-btn').forEach(btn => btn.className = "pg-row-btn bg-white border-gray-200 text-gray-600 dark:bg-[#2c2c2c] dark:border-[#3f3f46] dark:text-gray-400 border-2 rounded-xl py-3 font-black text-sm transition-colors"); const active = $(`btn-row-${rows}`); if (active) active.className = "pg-row-btn bg-blue-50 border-blue-500 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border-2 rounded-xl py-3 font-black text-sm transition-colors"; $('filter-rows').value = rows; };

window.applyGlobalSettings = function() {
    haptic('medium'); 
    $('filter-period').value = $('pg-filter-period').value; 
    $('custom-year-start').value = $('pg-custom-year-start').value; 
    $('custom-year-end').value = $('pg-custom-year-end').value;
    $('filter-case').value = $('pg-filter-case').value;
    if ($('filter-database')) $('filter-database').value = $('pg-filter-database').value;
    
    saveProgress();
    closePreGameModal();
    
    if (document.body.classList.contains('in-game')) {
        window.handleSettingsChange();
    } else {
        showToast('⚙️', 'Настройки сохранены', 'bg-blue-500', 'border-blue-700');
    }
};

function toggleTheme() { localStorage.setItem('ege_theme', document.documentElement.classList.toggle('dark') ? 'dark' : 'light'); }

/* ──────────────────────────────────────────────────────────
   SKIN SYSTEM — 7 лобби-тем
   ────────────────────────────────────────────────────────── */
const SKINS = ['aurora','classic','constructivism','vaporwave','sakura','terminal','midnight','scholar'];

window.applySkin = function(skin) {
    if (!SKINS.includes(skin)) skin = 'aurora';
    // Remove all previous skin classes
    SKINS.forEach(s => document.body.classList.remove('skin-' + s));
    // Aurora is the default (no extra class needed)
    if (skin !== 'aurora') document.body.classList.add('skin-' + skin);
    localStorage.setItem('ege_skin', skin);
    updateSkinPicker(skin);
};

function updateSkinPicker(activeSkin) {
    const picker = document.getElementById('skin-picker');
    if (!picker) return;
    picker.querySelectorAll('.skin-btn').forEach(btn => {
        const s = btn.dataset.skin;
        const isActive = s === activeSkin || (activeSkin === 'aurora' && s === 'aurora');
        // Style the button border to show active state
        btn.style.borderColor = isActive ? '#60a5fa' : 'transparent';
        btn.style.background  = isActive ? 'rgba(59,130,246,.12)' : '';
        btn.style.borderRadius = '12px';
    });
}

// Apply skin on page load
(function() {
    const saved = localStorage.getItem('ege_skin') || 'aurora';
    SKINS.forEach(s => document.body.classList.remove('skin-' + s));
    if (saved !== 'aurora') document.body.classList.add('skin-' + saved);
})();

// Delegate click on skin-picker
document.addEventListener('click', function(e) {
    const btn = e.target.closest('.skin-btn[data-skin]');
    if (btn) {
        if (typeof haptic === 'function') haptic('light');
        window.applySkin(btn.dataset.skin);
    }
});


window.toggleFocusMode = function() {
    window.state.focusMode = !window.state.focusMode; 
    const header = $('main-header'), bottomNav = $('bottom-nav'), body = document.body;
    
    if (window.state.focusMode) { 
        body.classList.add('zen-mode-active'); 
        header.classList.add('hidden'); 
        bottomNav.classList.add('hide-nav'); 
        if (!body.classList.contains('in-game')) body.classList.add('in-game'); 
        showToast('🧘', 'Режим Дзен активирован', 'bg-teal-500', 'border-teal-700'); 
    } else { 
        body.classList.remove('zen-mode-active'); 
        header.classList.remove('hidden'); 
        if (!$('lobby-area').classList.contains('hidden')) { 
            bottomNav.classList.remove('hide-nav'); 
            body.classList.remove('in-game'); 
        }
        showToast('🧘', 'Дзен отключен', 'bg-gray-500', 'border-gray-700'); 
    }
    window.updateZenButton();
};

function toggleHideLearned() { window.state.hideLearned = $('toggle-hide-learned').checked; saveProgress(); handleSettingsChange(); }

window.startHwFromBanner = function() {
    haptic('light');
    const s = window.state.stats;
    const tasks = [
        { key: 'task3', cnt: s.hwTask3||0 },
        { key: 'task4', cnt: s.hwTask4||0 },
        { key: 'task5', cnt: s.hwTask5||0 },
        { key: 'task7', cnt: s.hwTask7||0 },
    ];
    const best = tasks.reduce((a,b) => b.cnt > a.cnt ? b : a, tasks[0]);
    quickStartGame(best.cnt > 0 ? best.key : 'task4', 'normal');
};

window.showHwTasksSequential = function() {
    haptic('light');
    const s = window.state.stats;
    const tasks = [];
    TASK_LIST.forEach(key => {
        const hwKey = 'hw' + key.charAt(0).toUpperCase() + key.slice(1);
        const cnt = s[hwKey] || 0;
        if (cnt > 0) {
            const cfg = TASK_CONFIG[key];
            tasks.push({ key, emoji: cfg.emoji, name: cfg.label, cnt });
        }
    });
    if (!tasks.length) return;

    const total = tasks.reduce((a, t) => a + t.cnt, 0);
    const dlRaw = localStorage.getItem('teacher_hw_deadline');
    const dlStr = dlRaw ? ' · срок: ' + new Date(dlRaw + 'T00:00:00').toLocaleDateString('ru-RU', {day:'numeric',month:'long'}) : '';

    const overlayId = 'hw-seq-overlay';
    let overlay = document.getElementById(overlayId);
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = overlayId;
        overlay.className = 'hw-overlay';
        overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
        document.body.appendChild(overlay);
    }

    let idx = 0;
    function renderStep() {
        const t = tasks[idx];
        const isLast = idx === tasks.length - 1;
        overlay.innerHTML = `
        <div class="hw-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
            <div>
              <div class="ege-sheet__section-label">Домашнее задание</div>
              <div style="font-size:13px;font-weight:900;color:#111;margin-top:2px" class="dark:text-white">${t.emoji} ${t.name}</div>
            </div>
            <button onclick="document.getElementById('${overlayId}').remove()" class="ege-sheet__close">✕</button>
          </div>

          <div style="background:rgba(239,68,68,0.06);border:1px solid rgba(239,68,68,0.2);border-radius:14px;padding:14px 16px;margin-bottom:14px">
            <div style="font-size:28px;font-weight:900;color:#ef4444;line-height:1">${t.cnt} <span style="font-size:14px;font-weight:600;color:#9ca3af">строк</span></div>
            <div style="font-size:11px;color:#9ca3af;margin-top:4px">Задание ${idx+1} из ${tasks.length} · всего ${total} строк${dlStr}</div>
            <div style="display:flex;gap:4px;margin-top:10px">
              ${tasks.map((tt, i) => `<div style="flex:1;height:4px;border-radius:2px;background:${i < idx ? '#10b981' : i === idx ? '#ef4444' : 'rgba(0,0,0,0.1)'}"></div>`).join('')}
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:8px">
            <button onclick="(function(){document.getElementById('${overlayId}').remove();quickStartGame('${t.key}','normal');})()"
              style="width:100%;background:#ef4444;color:#fff;border:none;border-radius:14px;padding:14px;font-size:14px;font-weight:900;cursor:pointer;letter-spacing:.02em">
              ▶ Начать ${t.emoji} ${t.name}
            </button>
            ${!isLast ? `<button onclick="(function(){window._hwSeqIdx=(window._hwSeqIdx||0)+1;document.getElementById('${overlayId}')._nextStep&&document.getElementById('${overlayId}')._nextStep();})()"
              style="width:100%;background:rgba(0,0,0,0.05);color:#374151;border:none;border-radius:14px;padding:12px;font-size:13px;font-weight:700;cursor:pointer" class="dark:bg-white/10 dark:text-gray-300">
              Следующее задание →
            </button>` : ''}
          </div>
        </div>`;
        overlay._nextStep = () => { idx = Math.min(idx + 1, tasks.length - 1); renderStep(); };
    }
    renderStep();
};

window.openEGEModal = function() {
    haptic('light');
    const r = estimateEGEScore(window.state.stats);
    const score = r.score;
    const color = score >= 85 ? '#0F6E56' : score >= 70 ? '#185FA5' : score >= 55 ? '#BA7517' : '#A32D2D';
    const grade = score >= 85 ? 'Отлично' : score >= 70 ? 'Хорошо' : score >= 55 ? 'Средне' : 'Слабо';

    const rows = [
        { label:'База', val:'+20', pct:29, color:'#888' },
        { label:'Задание №4 (факты)', val:'+'+Math.round(r.s4), pct:Math.round((r.s4/20)*100), color:'#185FA5' },
        { label:'Задание №3 (процессы)', val:'+'+Math.round(r.s3), pct:Math.round((r.s3/17)*100), color:'#1D9E75' },
        { label:'Задание №5 (даты)', val:'+'+Math.round(r.s5), pct:Math.round((r.s5/16)*100), color:'#8b5cf6' },
        { label:'Задание №7 (культура)', val:'+'+Math.round(r.s7), pct:Math.round((r.s7/12)*100), color:'#d97706' },
        { label:'Штраф за эпохи', val:'−'+r.pen, pct:Math.round((r.pen/25)*100), color:'#E24B4A', neg:true },
        { label:'Точность'+(r.accuracy?` (${r.accuracy}%)`:''), val:(r.accAdj>=0?'+':'')+r.accAdj, pct:Math.round((Math.abs(r.accAdj)/15)*100), color: r.accAdj >= 0 ? '#1D9E75' : '#E24B4A', neg: r.accAdj < 0 },
    ];

    const rowsHtml = rows.map(row => `
      <div class="ege-row">
        <span class="ege-row__label">${row.label}</span>
        <div class="ege-row__bar">
          <div class="ege-row__bar-fill" style="width:${row.pct}%;background:${row.color}"></div>
        </div>
        <span class="ege-row__val" style="color:${row.neg?'#E24B4A':row.color}">${row.val}</span>
      </div>`).join('');

    const potentialRow = r.ceiling < 100 && r.weakEra ? `
      <div class="ege-potential-warn">
        ⚠ Слабое место: <b>${r.weakEra}</b>. Потолок = ${r.ceiling}. Прокачай эту эпоху — выйдешь на ${Math.min(100, r.score + (100 - r.ceiling))}+.
      </div>` : '';

    const ceilRow = r.ceiling < 100 ? `<div class="ege-row" style="opacity:.7">
        <span class="ege-row__label">Потолок (слаб. эпоха)</span>
        <div class="ege-row__bar"><div class="ege-row__bar-fill" style="width:${r.ceiling}%;background:#888"></div></div>
        <span class="ege-row__val" style="color:#888">≤${r.ceiling}</span></div>` : '';

    const factsRow = `<div class="ege-sheet__section-label" style="margin:12px 0 8px">Выучено фактов</div>
      <div class="ege-facts-grid">
        ${(function(){
          const mx4 = typeof bigData !== 'undefined' ? bigData.length : 500;
          const mx5 = typeof task5Data !== 'undefined' ? task5Data.length : 250;
          const mx3 = typeof task3Data !== 'undefined' ? task3Data.length : 150;
          const mx7 = typeof window.task7Data !== 'undefined' ? window.task7Data.length : (typeof task7Top100Data !== 'undefined' ? task7Top100Data.length : 180);
          return [['📍 №4',r.d4,mx4,'#185FA5'],['👤 №5',r.d5,mx5,'#8b5cf6'],['🔗 №3',r.d3,mx3,'#1D9E75'],['🎨 №7',r.d7,mx7,'#d97706']].map(([lbl,cnt,mx,clr])=>`
          <div class="ege-fact-card">
            <div class="ege-fact-card__label">${lbl}</div>
            <div class="ege-fact-card__count" style="color:${clr}">${cnt}<span class="ege-fact-card__max"> / ${mx}</span></div>
            <div class="ege-fact-card__bar"><div class="ege-fact-card__bar-fill" style="width:${Math.min(100,Math.round(cnt/mx*100))}%;background:${clr}"></div></div>
          </div>`).join('');
        })()}
      </div>`;

    const overlayId = 'ege-score-overlay';
    let overlay = document.getElementById(overlayId);
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = overlayId;
        overlay.className = 'ege-overlay';
        overlay.onclick = e => { if(e.target===overlay) overlay.remove(); };
        document.body.appendChild(overlay);
    }
    overlay.innerHTML = `<div class="ege-sheet">
      <div class="ege-sheet__header">
        <div>
          <div class="ege-sheet__section-label">Прогноз ЕГЭ по истории</div>
          <div style="display:flex;align-items:baseline;gap:8px;margin-top:2px">
            <span class="ege-sheet__score" style="color:${color}">${score}</span>
            <span class="ege-sheet__grade" style="color:${color}">${grade}</span>
          </div>
        </div>
        <button onclick="document.getElementById('${overlayId}').remove()" class="ege-sheet__close">✕</button>
      </div>
      <div class="ege-sheet__section-label" style="margin-bottom:8px">Из чего складывается</div>
      ${rowsHtml}${ceilRow}${potentialRow}${factsRow}
      <div class="ege-sheet__footer">Факты — основной сигнал (65 оч.), точность — до ±15 оч., база — 20. Не учитывает задания 18–24.</div>
    </div>`;
};

function updateGlobalUI() {
    const now = Date.now();
    let totalL = 0, freshL = 0;
    Object.values(window.state.stats.factStreaks || {}).forEach(d => {
        if (window.isFactLearned(d)) { totalL++; if (d.nextReview > now) freshL++; }
    });

    const EGE_DATE = new Date('2026-06-01T07:00:00Z');
    const daysLeft = Math.max(0, Math.ceil((EGE_DATE - now) / 86400000));

    let totalCorrect = 0, totalAttempts = 0;
    const es = window.state.stats.eraStats || {};
    ['task3','task4','task5','task7'].forEach(tk => {
        ['early','18th','19th','20th'].forEach(era => {
            const e = (es[tk] || {})[era] || {};
            totalCorrect += e.correct || 0;
            totalAttempts += e.total || 0;
        });
    });
    const accuracy = totalAttempts >= 10 ? Math.round(totalCorrect / totalAttempts * 100) : null;

    const egePoints = window.state.stats.egePoints || 0;
    const egeResult = estimateEGEScore(window.state.stats);
    const sc = egeResult.score;

    const hwTotal = window.state.stats.hwFlashcardsToSolve || 0;
    const hwMode = hwTotal > 0 ? {
        total: hwTotal,
        t3: window.state.stats.hwTask3 || 0,
        t4: window.state.stats.hwTask4 || 0,
        t5: window.state.stats.hwTask5 || 0,
        t7: window.state.stats.hwTask7 || 0,
    } : null;
    renderTopBar({ daysLeft, sc, egePoints, totalL, totalSolved: window.state.stats.totalSolvedEver || 0, hwMode });

    const egeEl = $('stat-ege');
    if (egeEl) {
        egeEl.textContent = sc;
        egeEl.className = 'text-[14px] sm:text-[16px] font-black text-[#fbbf24] leading-none group-hover:scale-110 transition-transform';
    }
    const egeRing = $('ege-ring');
    if (egeRing) {
        const circumference = 97.4;
        const pct = Math.min(sc / 100, 1);
        egeRing.style.strokeDashoffset = circumference * (1 - pct);
        egeRing.style.stroke = '#fbbf24';
    }
    if ($('stat-days')) updateText($('stat-days'), daysLeft);

    updateText($('stat-streak'), window.state.stats.streak);
    updateText($('stat-solved'), window.state.stats.egePoints || 0);
    if ($('zen-stat-solved')) updateText($('zen-stat-solved'), window.state.stats.egePoints || 0);
    updateText($('stat-learned'), totalL);
    updateText($('modal-stat-solved'), window.state.stats.totalSolvedEver);
    updateText($('modal-stat-mistakes'), window.state.mistakesPool.length);

    const sbt = window.state.stats.solvedByTask || {};
    if ($('modal-stat-task3')) $('modal-stat-task3').textContent = sbt.task3 || 0;
    if ($('modal-stat-task4')) updateText($('modal-stat-task4'), sbt.task4 || 0);
    if ($('modal-stat-task5')) updateText($('modal-stat-task5'), sbt.task5 || 0);
    if ($('modal-stat-task7')) updateText($('modal-stat-task7'), sbt.task7 || 0);

    if (window.state.isHomeworkMode && window.state.hwTargetIndices && window.state.hwTargetIndices.length > 0 && $('hw-remaining'))
        updateText($('hw-remaining'), window.state.hwCurrentPool.length);

    if (window.state.stats.hwFlashcardsToSolve > 0) {
        if ($('lobby-hw-banner')) $('lobby-hw-banner').classList.remove('hidden');
        if ($('lobby-hw-remaining')) updateText($('lobby-hw-remaining'), window.state.stats.hwFlashcardsToSolve);
        const dlRawL = localStorage.getItem('teacher_hw_deadline');
        if ($('lobby-hw-deadline')) $('lobby-hw-deadline').textContent = dlRawL
            ? ('Срок: ' + new Date(dlRawL + 'T00:00:00').toLocaleDateString('ru-RU', {day:'numeric',month:'long'})) : '';
        if ($('personal-hw-breakdown')) {
            const parts = [];
            if ((window.state.stats.hwTask3||0) > 0) parts.push('🔗№3:' + window.state.stats.hwTask3);
            if ((window.state.stats.hwTask4||0) > 0) parts.push('📍№4:' + window.state.stats.hwTask4);
            if ((window.state.stats.hwTask5||0) > 0) parts.push('👤№5:' + window.state.stats.hwTask5);
            if ((window.state.stats.hwTask7||0) > 0) parts.push('🎨№7:' + window.state.stats.hwTask7);
            $('personal-hw-breakdown').textContent = parts.join(' ');
        }
    } else {
        if ($('lobby-hw-banner')) $('lobby-hw-banner').classList.add('hidden');
    }

    let h = totalL === 0 ? 100 : Math.round((freshL / totalL) * 100);
    if ($('stat-memory')) {
        const mem = $('stat-memory');
        mem.classList.remove('text-emerald-400','text-rose-400','text-yellow-400');
        if (h < 50) mem.classList.add('text-rose-400');
        else if (h < 80) mem.classList.add('text-yellow-400');
        else mem.classList.add('text-emerald-400');
        updateText(mem, h + '%');
    }
}

let _headerCenterBackup = null;
function renderTopBar({ daysLeft, sc, egePoints, totalL, totalSolved, hwMode }) {
    const center = document.getElementById('header-center');
    if (!center) return;

    if (hwMode && hwMode.total > 0) {
        if (!_headerCenterBackup) _headerCenterBackup = center.innerHTML;
        const parts = [];
        if (hwMode.t3 > 0) parts.push('🔗' + hwMode.t3);
        if (hwMode.t4 > 0) parts.push('📍' + hwMode.t4);
        if (hwMode.t5 > 0) parts.push('👤' + hwMode.t5);
        if (hwMode.t7 > 0) parts.push('🎨' + hwMode.t7);
        const dlRaw = localStorage.getItem('teacher_hw_deadline');
        const dlStr = dlRaw ? ' · до ' + new Date(dlRaw + 'T00:00:00').toLocaleDateString('ru-RU', {day:'numeric',month:'short'}) : '';
        center.innerHTML = `
        <div id="top-stats-bar" data-card onclick="window.showHwTasksSequential&&window.showHwTasksSequential()"
             style="display:flex;align-items:center;gap:5px;background:rgba(239,68,68,0.82);border:1px solid rgba(255,255,255,0.22);border-radius:14px;padding:6px 12px;cursor:pointer;max-width:100%;overflow:hidden;animation:hwPulse 2s ease-in-out infinite;width:100%">
          <span style="font-size:12px;flex-shrink:0">🔥</span>
          <span style="font-size:11px;font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1">
            ДЗ: ${hwMode.total} строк${parts.length ? ' · ' + parts.join(' ') : ''}${dlStr}
          </span>
          <span style="font-size:9px;color:rgba(255,255,255,0.65);white-space:nowrap;flex-shrink:0">▶</span>
        </div>
        <style>@keyframes hwPulse{0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,0.5)}50%{box-shadow:0 0 0 4px rgba(239,68,68,0)}}</style>`;
    } else if (_headerCenterBackup) {
        center.innerHTML = _headerCenterBackup;
        _headerCenterBackup = null;
    }
}

let toastTimeout = null;
function showToast(emoji, text, bg, border) { const t = $('joke-toast'), c = $('toast-content'); c.innerHTML = `<span>${emoji}</span><span>${text}</span>`; c.className = `${bg} ${border} text-slate-50 font-bold text-xs sm:text-sm px-4 py-2 rounded-l-lg shadow-lg flex items-center gap-2 border-y-2 border-l-2`; t.classList.remove('translate-x-full'); if (toastTimeout) clearTimeout(toastTimeout); toastTimeout = setTimeout(() => t.classList.add('translate-x-full'), 2000); }

function endGame() {
    clearInterval(window.state.timerInterval); $('modal-score').innerText = window.state.stats.streak;
    if (window.state.currentMode === 'speedrun') { if (window.state.stats.streak > (window.state.stats.bestSpeedrunScore || 0)) { window.state.stats.bestSpeedrunScore = window.state.stats.streak; checkAchievements(); } }
    saveLocal(); 
    syncNow();   
    showModal('game-over-modal'); $('board-overlay').classList.remove('hidden');
}

window.closeGameOverModal = function() { 
    if (window.state.isHomeworkMode) window.location.href = window.location.pathname; 
    else { hideModal('game-over-modal'); $('board-overlay').classList.add('hidden'); backToLobby(); } 
};

function shareTelegram() { const text = `🔥 Мой стрик в тренажере ЕГЭ по истории — ${window.state.stats.streak}! Попробуй побить: `; window.open(`https://t.me/share/url?url=${encodeURIComponent(window.location.href)}&text=${encodeURIComponent(text)}`); }

window.openStatsModal = function() {
    updateGlobalUI(); if (window.loadStudentLeaderboard) window.loadStudentLeaderboard();
    if ($('stats-era-container')) {
        const tasks = [
            { key: 'task3', label: '🔗 Задание №3', color: 'text-emerald-600 dark:text-emerald-400' },
            { key: 'task4', label: '📍 Задание №4', color: 'text-blue-600 dark:text-blue-400' },
            { key: 'task5', label: '👤 Задание №5', color: 'text-purple-600 dark:text-purple-400' },
            { key: 'task7', label: '🎨 Задание №7', color: 'text-amber-600 dark:text-amber-400' },
        ];
        let eH = '';
        tasks.forEach(({ key, label, color }) => {
            const taskEra = (window.state.stats.eraStats || {})[key] || {};
            const totalAttempts = Object.values(taskEra).reduce((s, e) => s + (e.total || 0), 0);
            if (!totalAttempts) return;
            eH += `<div class="mb-3"><div class="text-[10px] font-black ${color} uppercase tracking-widest mb-2 px-1">${label}</div>`;
            for (const [eKey, eName] of Object.entries(TASK_EPOCH_NAMES)) {
                const e = taskEra[eKey] || { correct: 0, total: 0 };
                if (!e.total) continue;
                const pc = Math.round((e.correct / e.total) * 100);
                const pcColor = pc > 80 ? 'text-emerald-500' : pc > 50 ? 'text-yellow-500' : 'text-rose-500';
                const barColor = pc > 80 ? '#10b981' : pc > 50 ? '#f59e0b' : '#f43f5e';
                eH += `<div class="flex items-center gap-3 bg-gray-50 dark:bg-[#181818] p-2.5 rounded-xl border border-gray-100 dark:border-[#2c2c2c] mb-1.5">
                    <span class="text-[10px] font-black text-gray-500 dark:text-gray-400 min-w-[90px]">${eName}</span>
                    <div class="flex-1 h-1.5 bg-gray-200 dark:bg-[#2c2c2c] rounded-full overflow-hidden">
                        <div style="width:${pc}%;background:${barColor}" class="h-full rounded-full"></div>
                    </div>
                    <span class="text-xs font-black ${pcColor} min-w-[42px] text-right">${pc}% <span class="text-gray-400 font-normal text-[10px]">(${e.correct}/${e.total})</span></span>
                </div>`;
            }
            eH += '</div>';
        });
        $('stats-era-container').innerHTML = eH || '<p class="text-[11px] font-bold text-gray-400 uppercase tracking-widest text-center py-4">Ещё нет данных</p>';
    }
    if ($('stats-daily-container')) { const dStat = window.state.stats.dailyStats || {}; const dts = Object.keys(dStat).sort((a,b) => new Date(b) - new Date(a)).slice(0, 7); if (dts.length > 0) { let dH = ''; dts.forEach(d => { const day = dStat[d]; const mins = Math.floor((day.timeSpent || 0) / 60); const t3 = day.solvedTask3 || 0; const t4 = day.solvedTask4 || 0; const t5 = day.solvedTask5 || 0; const t7 = day.solvedTask7 || 0; const total = day.solved || 0; const taskParts = []; if (t3) taskParts.push(`<span class="text-emerald-500">🔗${t3}</span>`); if (t4) taskParts.push(`<span class="text-blue-500">📍${t4}</span>`); if (t5) taskParts.push(`<span class="text-purple-500">👤${t5}</span>`); if (t7) taskParts.push(`<span class="text-amber-500">🎨${t7}</span>`); const taskStr = taskParts.length > 0 ? taskParts.join(' ') : `<span class="text-examBlue dark:text-blue-400">${total}</span>`; dH += `<div class="bg-gray-50 dark:bg-[#181818] p-3 rounded-xl border border-gray-100 dark:border-[#2c2c2c]"><div class="flex justify-between items-center"><span class="text-[11px] font-black text-gray-500 dark:text-gray-400 uppercase tracking-widest">${new Date(d).toLocaleDateString('ru-RU', {day:'2-digit', month:'2-digit'})}</span><span class="font-bold text-yellow-600 dark:text-yellow-500 text-[11px]">⏱ ${mins} мин</span></div><div class="flex gap-3 mt-1.5 text-[11px] font-black">${taskStr}<span class="text-gray-400 ml-auto">Всего: ${total}</span></div></div>`; }); $('stats-daily-container').innerHTML = dH; } else $('stats-daily-container').innerHTML = '<p class="text-[11px] font-bold text-gray-500 text-center py-4 uppercase tracking-widest">Пока нет данных.</p>'; }
    showModal('stats-modal');
};

window.openMistakesListModal = function() {
    const cont = $('mistakes-list-container'); const pool = window.state.mistakesPool || [];
    if (pool.length === 0) cont.innerHTML = '<div class="text-center p-8 text-gray-500 font-bold text-sm uppercase tracking-widest bg-white dark:bg-[#1e1e1e] rounded-2xl border border-gray-200 dark:border-[#2c2c2c]">Ошибок нет! Вы молодец 🎉</div>';
    else { 
        let ht = '<div class="flex flex-col gap-2">'; 
        pool.forEach((m, idx) => { 
            const cfg = TASK_CONFIG[m.task] || TASK_CONFIG.task4;
            ht += `<div class="mistake-item"><div class="mistake-item__num">${idx + 1}.</div><div class="mistake-item__body"><span class="mistake-item__title">${cfg.mistakeTitle}</span><span class="mistake-item__content">${cfg.mistakeHtml(m)}</span></div></div>`; 
        }); 
        ht += '</div>'; 
        cont.innerHTML = ht; 
    }
    showModal('mistakes-list-modal');
};

window.openProfileModal = function() {
    $('profile-name-input').value = localStorage.getItem('student_manual_name') || '';
    $('profile-class-code').value = localStorage.getItem('student_class_code') || '';
    const gEmail = localStorage.getItem('google_email');
    if ($('profile-google-status')) {
        $('profile-google-status').textContent = gEmail ? '✅ ' + gEmail : 'Не привязан';
        $('profile-google-status').className = gEmail ? 'text-[11px] font-bold text-emerald-600 mt-1' : 'text-[11px] font-bold text-gray-400 mt-1';
    }
    // Refresh skin picker active state
    const currentSkin = localStorage.getItem('ege_skin') || 'aurora';
    updateSkinPicker(currentSkin);
    showModal('profile-modal');
};
window.saveProfileName = function() { const nm = $('profile-name-input').value.trim(), cd = $('profile-class-code').value.trim(); if (nm) localStorage.setItem('student_manual_name', nm); if (cd !== undefined) localStorage.setItem('student_class_code', cd); showToast('✅', 'Профиль сохранен!', 'bg-emerald-500', 'border-emerald-700'); hideModal('profile-modal'); if (window.syncProgressToCloud) window.syncProgressToCloud(); };

window.openAchievementsModal = function() {
    const gr = $('achievements-grid'); if (gr && typeof achievementsList !== 'undefined') { let ht = ''; achievementsList.forEach(a => { const isU = window.state.stats.achievements.includes(a.id); ht += `<div class="achievement-card bg-white dark:bg-[#1e1e1e] border ${isU ? 'border-yellow-400 shadow-[0_4px_15px_rgba(250,204,21,0.2)]' : 'border-gray-100 dark:border-[#2c2c2c]'} rounded-2xl p-4 flex flex-col items-center text-center relative ${isU ? '' : 'achievement-locked'}"><div class="text-4xl mb-3 drop-shadow-sm">${a.icon}</div><h4 class="font-black text-[10px] sm:text-xs text-gray-800 dark:text-gray-300 mb-1 leading-tight uppercase tracking-wide">${a.name}</h4><p class="text-[9px] font-bold text-gray-400 leading-tight mt-1">${a.desc}</p></div>`; }); gr.innerHTML = ht; }
    showModal('achievements-modal');
};

window.openTeacherModal = function() {
    let tc = localStorage.getItem('teacher_class_code'); if(!tc) { tc = Math.floor(1000 + Math.random() * 9000).toString(); localStorage.setItem('teacher_class_code', tc); } $('teacher-class-code-input').value = tc;
    switchTeacherTab('stats'); showModal('teacher-modal');
};

window.saveTeacherClassCode = function() { const cd = $('teacher-class-code-input').value.trim(); if(cd) localStorage.setItem('teacher_class_code', cd); if (window.loadClassProgress) window.loadClassProgress(); };
window.switchTeacherTab = function(tab) { ['stats', 'weekly'].forEach(t => { $(`teacher-tab-${t}`).classList.add('hidden'); $(`teacher-tab-${t}`).classList.remove('flex'); $(`tab-btn-${t}`).className = "py-3 text-[9px] sm:text-xs font-black border-b-2 border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 transition-colors uppercase tracking-wide leading-none truncate"; }); $(`teacher-tab-${tab}`).classList.remove('hidden'); $(`teacher-tab-${tab}`).classList.add('flex'); $(`tab-btn-${tab}`).className = "py-3 text-[9px] sm:text-xs font-black border-b-2 border-examBlue text-examBlue dark:text-blue-400 transition-colors uppercase tracking-wide leading-none truncate"; if (window.loadClassProgress) window.loadClassProgress(); };

window.openGlobalTopModal = function() {
    showModal('global-top-modal');
    if (window.loadGlobalLeaderboard) window.loadGlobalLeaderboard();
};

window.copyTextReport = function() {
    const s = window.state.stats;
    let t = `🏛 Тренажер ЕГЭ: История\n\n`;
    t += `📊 Всего решено: ${s.totalSolvedEver || 0}\n`;
    t += `🔥 Текущий стрик: ${s.streak || 0}\n`;
    
    if (typeof estimateEGEScore === 'function') {
        const egeResult = estimateEGEScore(s);
        t += `🎓 Прогноз ЕГЭ: ${egeResult.score} баллов\n\n`;
    }

    t += `📈 Точность по эпохам:\n`;
    const tasks = ['task3', 'task4', 'task5', 'task7'];
    const eMap = { 'early': 'Древность', '18th': 'XVIII в.', '19th': 'XIX в.', '20th': 'XX в.' };
    const combinedEra = { 'early': {c:0,t:0}, '18th': {c:0,t:0}, '19th': {c:0,t:0}, '20th': {c:0,t:0} };
    
    tasks.forEach(tk => {
        if (!s.eraStats || !s.eraStats[tk]) return;
        Object.keys(eMap).forEach(eKey => {
            if (s.eraStats[tk][eKey]) {
                combinedEra[eKey].c += s.eraStats[tk][eKey].correct || 0;
                combinedEra[eKey].t += s.eraStats[tk][eKey].total || 0;
            }
        });
    });
    
    Object.keys(eMap).forEach(eKey => {
        const correct = combinedEra[eKey].c;
        const total = combinedEra[eKey].t;
        if (total === 0) return;
        const pct = Math.round((correct / total) * 100);
        t += `- ${eMap[eKey]}: ${pct}% (${correct} из ${total})\n`;
    });

    if (window.state.mistakesPool && window.state.mistakesPool.length > 0) { 
        t += `\n⚠️ Ошибки:\n`; 
        window.state.mistakesPool.forEach((m, i) => { 
            const cfg = TASK_CONFIG[m.task] || TASK_CONFIG.task4;
            t += `${i + 1}. ${cfg.mistakeText(m)}\n`;
        }); 
    } else t += `\n🎉 Ошибок нет!\n`; 
    
    const copyFn = () => { const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); showToast('📋', 'Скопировано!', 'bg-emerald-500', 'border-emerald-700'); }; 
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(() => showToast('📋', 'Скопировано!', 'bg-emerald-500', 'border-emerald-700')).catch(copyFn); else copyFn();
};

window.handleLogoClick = function() {
    if (typeof haptic === 'function') haptic('light');
    showToast('🏛️', 'Тренажер ЕГЭ: История (ULTIMATE)', 'bg-blue-500', 'border-blue-700');
};
