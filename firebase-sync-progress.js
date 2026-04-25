import { auth, db, appId, resolveUserId, fbUser, setFbUser, getAllKnownIds } from './firebase-core.js';
import { collection, doc, setDoc, getDoc, getDocs, addDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy, limit, runTransaction } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

        // ─── Умное глубокое слияние нескольких fullStateJson ────────────────────
        function deepMergeStates(jsonStrings) {
            const states = jsonStrings.map(j => {
                try { const p = JSON.parse(j); return p.stats ? p : { stats: p }; }
                catch(e) { return null; }
            }).filter(Boolean);
            if (!states.length) return null;
            if (states.length === 1) return states[0];

            const merged = { stats: {}, mistakesPool: [] };
            const st = merged.stats;

            ['totalSolvedEver','streak','bestSpeedrunScore','flashcardsSolved','totalTimeSpent'].forEach(k => {
                st[k] = Math.max(...states.map(s => s.stats?.[k] || 0));
            });
            st.solvedByTask = { task3: 0, task4: 0, task5: 0, task7: 0 };
            states.forEach(s => {
                const sbt = s.stats?.solvedByTask || {};
                ['task3','task4','task5','task7'].forEach(k => { st.solvedByTask[k] = Math.max(st.solvedByTask[k], sbt[k] || 0); });
            });
            st.factStreaks = {};
            states.forEach(s => {
                Object.entries(s.stats?.factStreaks || {}).forEach(([k, v]) => {
                    const cur = st.factStreaks[k];
                    if (!cur || (v.level||0) > (cur.level||0) || ((v.level||0)===(cur.level||0) && (v.streak||0)>(cur.streak||0)))
                        st.factStreaks[k] = v;
                });
            });
            st.eraStats = {};
            states.forEach(s => {
                Object.entries(s.stats?.eraStats || {}).forEach(([task, eras]) => {
                    if (!st.eraStats[task]) st.eraStats[task] = {};
                    Object.entries(eras).forEach(([era, val]) => {
                        if (!st.eraStats[task][era]) st.eraStats[task][era] = { correct:0, total:0 };
                        st.eraStats[task][era].correct = Math.max(st.eraStats[task][era].correct, val.correct||0);
                        st.eraStats[task][era].total   = Math.max(st.eraStats[task][era].total,   val.total||0);
                    });
                });
            });
            st.dailyStats = {};
            states.forEach(s => {
                Object.entries(s.stats?.dailyStats || {}).forEach(([date, val]) => {
                    if (!st.dailyStats[date] || (val.solved||0) > (st.dailyStats[date].solved||0))
                        st.dailyStats[date] = val;
                });
            });
            const achSet = new Set();
            states.forEach(s => (s.stats?.achievements || []).forEach(a => achSet.add(a)));
            st.achievements = [...achSet];
            st.achievementsData = states.reduce((best, s) => {
                const a = s.stats?.achievementsData || {};
                return { nightOwls: Math.max(best.nightOwls||0,a.nightOwls||0), earlyBirds: Math.max(best.earlyBirds||0,a.earlyBirds||0), hwDone: Math.max(best.hwDone||0,a.hwDone||0), hwPerfect: Math.max(best.hwPerfect||0,a.hwPerfect||0), maxMistakes: Math.max(best.maxMistakes||0,a.maxMistakes||0) };
            }, {});
            const mistakeKeys = new Set();
            states.forEach(s => {
                (s.mistakesPool || s.stats?.mistakesPool || []).forEach(m => {
                    const key = JSON.stringify(m.fact);
                    if (!mistakeKeys.has(key)) { mistakeKeys.add(key); merged.mistakesPool.push(m); }
                });
            });
            return merged;
        }

        window.loadProgressFromCloud = async function() {
            if (!fbUser || !db) return;
            try {
                const studentsCol = collection(db, 'artifacts', appId, 'public', 'data', 'students');
                const canonicalId = resolveUserId(fbUser);
                const allFound = new Map(); // docId → data

                // 1а. По прямым известным ID
                const knownIds = new Set([canonicalId]);
                const knownTg = localStorage.getItem('known_tg_id');
                const googleUid = localStorage.getItem('google_uid');
                if (knownTg) knownIds.add(knownTg);
                if (googleUid) knownIds.add('google_' + googleUid);
                for (const id of knownIds) {
                    try {
                        const snap = await getDoc(doc(studentsCol, id));
                        if (snap.exists() && !snap.data()._mergedInto) {
                            allFound.set(id, snap.data());
                            console.log(`[Sync] ID ${id}: ${snap.data().totalSolved||0} задач`);
                        }
                    } catch(e) { console.warn(`[Sync] Ошибка чтения ${id}:`, e); }
                }

                // 1б. По email — ВСЕГДА (ловит ТГ-документ из браузерной сессии)
                const gEmail = localStorage.getItem('google_email') || fbUser.email || '';
                if (gEmail) {
                    try {
                        const emailSnap = await getDocs(query(studentsCol, where('googleEmail', '==', gEmail), limit(5)));
                        emailSnap.forEach(docSnap => {
                            if (!allFound.has(docSnap.id) && !docSnap.data()._mergedInto) {
                                allFound.set(docSnap.id, docSnap.data());
                                console.log(`[Sync] Email ${gEmail}: doc ${docSnap.id} (${docSnap.data().totalSolved||0} задач)`);
                            }
                        });
                    } catch(e) { console.warn('[Sync] Email search error:', e); }
                }

                // 1в. По имени — ОТКЛЮЧЕНО: слишком рискованно (все "Ученик" сольются)
                // Имя используется только в ручной дедупликации с дополнительными проверками

                if (allFound.size === 0) return;

                // 2. Несколько документов → сливаем, помечаем дубли
                let bestData = null, bestSolved = 0, bestDocId = null;
                allFound.forEach((data, id) => {
                    if ((data.totalSolved||0) >= bestSolved) { bestSolved = data.totalSolved||0; bestData = data; bestDocId = id; }
                });

                if (allFound.size > 1) {
                    console.log(`[Sync] 🔀 Найдено ${allFound.size} документов — слияние`);
                    // ── Защита: не сливаем если нет жёсткого общего идентификатора
                    //    (email или tgId). Без него возможно случайное слияние чужих аккаунтов.
                    const sharedEmail = [...allFound.values()].every(d => d.googleEmail && d.googleEmail === gEmail);
                    const sharedTg    = [...allFound.values()].every(d => d.tgId && d.tgId === localStorage.getItem('known_tg_id'));
                    const hasCrossRef  = [...allFound.keys()].some(id => id === canonicalId);
                    if (!sharedEmail && !sharedTg && !hasCrossRef) {
                        console.warn('[Sync] Пропускаем авто-слияние: нет жёсткого общего ID');
                        // Загружаем только лучший документ без слияния
                        allFound.forEach((data, id) => {
                            if ((data.totalSolved||0) >= bestSolved) { bestSolved = data.totalSolved||0; bestData = data; bestDocId = id; }
                        });
                    } else {
                    const merged = deepMergeStates([...allFound.values()].map(d => d.fullStateJson).filter(j => j && j.length > 10));
                    if (merged) {
                        const st = merged.stats;
                        ['streak','totalSolvedEver','solvedByTask','flashcardsSolved','eraStats','factStreaks',
                         'hwFlashcardsToSolve','totalTimeSpent','bestSpeedrunScore','dailyStats','achievements','achievementsData']
                            .forEach(k => { if (st[k] !== undefined) window.state.stats[k] = st[k]; });
                        if (merged.mistakesPool) window.state.mistakesPool = merged.mistakesPool;
                        const mergedJson = JSON.stringify(merged);
                        localStorage.setItem('ege_final_storage_v4', mergedJson);
                        try {
                            await setDoc(doc(studentsCol, canonicalId), {
                                fullStateJson: mergedJson,
                                totalSolved: window.state.stats.totalSolvedEver || 0,
                                _mergedFrom: [...allFound.keys()].filter(id => id !== canonicalId),
                                _mergedAt: Date.now()
                            }, { merge: true });
                        } catch(e) { console.error('[Sync] Merge write error:', e); }
                        for (const [id] of allFound) {
                            if (id === canonicalId) continue;
                            try { await setDoc(doc(studentsCol, id), { _mergedInto: canonicalId, _mergedAt: Date.now() }, { merge: true }); }
                            catch(e) {}
                        }
                        if (window.updateGlobalUI) window.updateGlobalUI();
                        if (window.updateProgressBars) window.updateProgressBars();
                        if (typeof showToast === 'function') showToast('🔀', 'Аккаунты объединены!', 'bg-emerald-500', 'border-emerald-700');
                        return;
                    }
                    } // end else (merge branch)
                } // end if (allFound.size > 1)

                // 3. Один документ — стандартная загрузка
                if (bestData?.name && bestData.name !== 'Ученик' && !localStorage.getItem('student_manual_name')) {
                    localStorage.setItem('student_manual_name', bestData.name);
                    const nameEl = document.getElementById('profile-name-input');
                    if (nameEl) nameEl.value = bestData.name;
                }
                if (bestData?.classCode && !localStorage.getItem('student_class_code')) {
                    localStorage.setItem('student_class_code', bestData.classCode);
                    const classEl = document.getElementById('profile-class-code');
                    if (classEl) classEl.value = bestData.classCode;
                }
                if (bestData?.tgId && /^\d+$/.test(String(bestData.tgId))) localStorage.setItem('known_tg_id', String(bestData.tgId));
                if (bestData?.knownTgId && /^\d+$/.test(String(bestData.knownTgId))) localStorage.setItem('known_tg_id', String(bestData.knownTgId));
                if (bestData?.googleEmail && !localStorage.getItem('google_email')) localStorage.setItem('google_email', bestData.googleEmail);

                const shouldLoad = bestData?.fullStateJson && (bestSolved > (window.state.stats.totalSolvedEver||0) || (window.state.stats.totalSolvedEver||0) === 0);
                if (shouldLoad) {
                    try {
                        const cS = JSON.parse(bestData.fullStateJson);
                        const inner = cS.stats ? cS : { stats: cS };
                        ['streak','totalSolvedEver','solvedByTask','flashcardsSolved','eraStats','factStreaks',
                         'hwFlashcardsToSolve','totalTimeSpent','bestSpeedrunScore','dailyStats','achievements','achievementsData']
                            .forEach(k => { if (inner.stats[k] !== undefined) window.state.stats[k] = inner.stats[k]; });
                        if (inner.mistakesPool || inner.stats?.mistakesPool)
                            window.state.mistakesPool = inner.mistakesPool || inner.stats.mistakesPool;
                        if (!window.state.stats.dailyStats) window.state.stats.dailyStats = {};
                        if (!window.state.stats.solvedByTask) window.state.stats.solvedByTask = { task3:0, task4:0, task5:0, task7:0 };
                        if (!window.state.stats.achievements) window.state.stats.achievements = [];
                        if (!window.state.stats.achievementsData) window.state.stats.achievementsData = {};
                        localStorage.setItem('ege_final_storage_v4', bestData.fullStateJson);
                        console.log(`[Sync] Загружено ${bestSolved} задач из ${bestDocId}`);
                    } catch(parseErr) { console.error('[Sync] Parse error:', parseErr); }
                }
                if (window.updateGlobalUI) window.updateGlobalUI();
                if (window.updateProgressBars) window.updateProgressBars();

                // ── FIX: после восстановления known_tg_id / google_uid из облака
                // пересчитываем canonical ID — он мог измениться
                const newCanonical = resolveUserId(fbUser);
                if (newCanonical !== canonicalId && bestDocId && bestDocId !== newCanonical) {
                    // Канонический ID изменился — копируем данные в новый документ
                    // и помечаем старый как merged
                    try {
                        const bestPayload = allFound.get(bestDocId) || bestData;
                        if (bestPayload) {
                            await setDoc(doc(studentsCol, newCanonical), { ...bestPayload, tgId: newCanonical }, { merge: true });
                            if (bestDocId !== newCanonical) {
                                await setDoc(doc(studentsCol, bestDocId), { _mergedInto: newCanonical, _mergedAt: Date.now() }, { merge: true });
                            }
                            console.log(`[Sync] Canonical ID changed ${canonicalId} → ${newCanonical}, migrated`);
                        }
                    } catch(e) { console.warn('[Sync] Canonical migration error:', e); }
                }
            } catch(e) { console.error('[Sync] loadProgressFromCloud error:', e); }
        };

        window.syncProgressToCloud = async function() {
            if (!fbUser || !db) return;
            const s = window.state.stats;
            if (!s) return;
            
            const nw = Date.now();
            const gEmail = localStorage.getItem('google_email') || '';
            const knownTg = localStorage.getItem('known_tg_id') || '';
            const googleUid = localStorage.getItem('google_uid');
            const googleId = googleUid ? 'google_' + googleUid : '';
            
            // ✅ FIX: Вычисляем weeklyScore здесь и храним как отдельное поле,
            // чтобы индексировать в Firestore для серверной сортировки лидерборда
            const dStat = s.dailyStats || {};
            const now2 = new Date();
            const day2 = now2.getDay() || 7;
            const monday2 = new Date(now2.getFullYear(), now2.getMonth(), now2.getDate() - day2 + 1);
            const monStr2 = monday2.getFullYear() + '-' + String(monday2.getMonth()+1).padStart(2,'0') + '-' + String(monday2.getDate()).padStart(2,'0');
            let weeklyScore = 0;
            let weeklyEgePoints = 0; // баллы по критериям ЕГЭ за неделю
            for (const d in dStat) {
                if (d >= monStr2) {
                    const perTask = (dStat[d].solvedTask4 || 0)
                                  + (dStat[d].solvedTask3 || 0)
                                  + (dStat[d].solvedTask5 || 0)
                                  + (dStat[d].solvedTask7 || 0);
                    weeklyScore += perTask > 0 ? perTask : (dStat[d].solved || 0);
                    weeklyEgePoints += (dStat[d].egePoints || 0);
                }
            }
            
            const payload = {
                name: localStorage.getItem('student_manual_name') || 'Ученик',
                classCode: localStorage.getItem('student_class_code') || '',
                googleEmail: gEmail,
                knownTgId: knownTg,
                knownGoogleId: googleId,
                totalSolved: s.totalSolvedEver || 0,
                egePoints: s.egePoints || 0,         // накопленные ЕГЭ-баллы
                weeklyScore: weeklyScore,
                weeklyEgePoints: weeklyEgePoints,     // ЕГЭ-баллы за неделю
                weekStartStr: monStr2,
                fullStateJson: localStorage.getItem('ege_final_storage_v4') || '{}',
                lastActive: nw
            };
            
            // ✅ FIX: Пишем ТОЛЬКО в один канонический документ — никаких Race Conditions
            const canonicalId = resolveUserId(fbUser);
            const studentsCol = collection(db, 'artifacts', appId, 'public', 'data', 'students');
            
            try {
                await setDoc(doc(studentsCol, canonicalId), { ...payload, tgId: canonicalId }, { merge: true });
                console.log(`[Sync] Записано в документ: ${canonicalId}`);
            } catch(e) {
                console.error('[Sync] write error', e);
                return; // Не обновляем кэш если основная запись упала
            }

            // ── Кэш лидерборда ────────────────────────────────────────────────
            // ✅ Клиентская стратегия: тот, кто синхронизируется, попутно обновляет
            // кэш-документ leaderboards/global. Это даёт свежий кэш без Cloud Functions.
            // Защита: не чаще 1 раза в 10 минут на устройство (localStorage throttle).
            // При 1000 активных игроков — максимум 6 обновлений кэша в минуту,
            // что стоит 6 записей × 20 чтений = 126 операций/мин (безопасно).
            const CACHE_TTL = 10 * 60 * 1000; // 10 минут
            const lastCacheUpdate = parseInt(localStorage.getItem('_lbCacheUpdatedAt') || '0');
            if (nw - lastCacheUpdate > CACHE_TTL) {
                try {
                    const topQuery = query(
                        studentsCol,
                        orderBy('totalSolved', 'desc'),
                        limit(20)
                    );
                    const topSnap = await getDocs(topQuery);
                    const topData = [];
                    topSnap.forEach(d => {
                        const sd = d.data();
                        // Храним только нужные поля — не весь документ
                        topData.push({
                            name:        sd.name        || 'Аноним',
                            username:    sd.username    || '',
                            totalSolved: sd.totalSolved || 0
                        });
                    });
                    const lbCacheRef = doc(db, 'artifacts', appId, 'public', 'data', 'leaderboards', 'global');
                    await setDoc(lbCacheRef, { top: topData, updatedAt: nw });
                    localStorage.setItem('_lbCacheUpdatedAt', String(nw));
                    console.log(`[Cache] Лидерборд обновлён: ${topData.length} игроков`);
                } catch(cacheErr) {
                    // Не критично — кэш обновится при следующей синхронизации
                    console.warn('[Cache] Ошибка обновления кэша лидерборда:', cacheErr);
                }
            }
        };

        // ─── Инструмент дедупликации для учителя ────────────────────────────────
        // Сканирует всех студентов, находит дубли (по email/tgId/имени), сливает их.
        // Вызывается из кабинета учителя кнопкой "🔀 Устранить дубли"
        window.runDeduplication = async function() {
            if (!db) return showToast('❌', 'Нет подключения', 'bg-rose-500', 'border-rose-700');
            const btn = document.getElementById('dedup-btn');
            const logEl = document.getElementById('dedup-log');
            if (btn) btn.disabled = true;
            if (logEl) { logEl.innerHTML = '<div style="color:#6b7280;font-size:11px">⏳ Загрузка всех студентов...</div>'; logEl.classList.remove('hidden'); }

            // ── Список стандартных/анонимных имён, которые НЕЛЬЗЯ использовать
            //    как идентификатор — слишком распространены
            const ANON_NAMES = new Set([
                'ученик', 'без имени', 'аноним', 'anonymous', 'student', 'noname',
                'новый ученик', 'ученик без имени', 'учеников', 'имя'
            ]);
            function isAnonName(name) {
                if (!name || name.trim().length < 2) return true;
                const nm = name.trim().toLowerCase().replace(/\s+/g,' ');
                if (ANON_NAMES.has(nm)) return true;
                // "ученик 1", "ученик123", "student5" и т.п.
                if (/^(ученик|аноним|anonymous|student)\s*\d*$/.test(nm)) return true;
                return false;
            }

            try {
                const studentsCol = collection(db, 'artifacts', appId, 'public', 'data', 'students');
                const allSnap = await getDocs(query(studentsCol, orderBy('totalSolved', 'desc'), limit(500)));
                const all = [];
                allSnap.forEach(docSnap => {
                    const d = docSnap.data();
                    if (!d._mergedInto) all.push({ id: docSnap.id, ...d });
                });

                if (logEl) logEl.innerHTML += `<div style="color:#6b7280;font-size:11px">📋 Загружено ${all.length} документов</div>`;

                const groups = [];
                const assigned = new Set();

                all.forEach(docA => {
                    if (assigned.has(docA.id)) return;
                    const myGroup = new Set([docA.id]);
                    assigned.add(docA.id);

                    all.forEach(docB => {
                        if (docB.id === docA.id || assigned.has(docB.id)) return;
                        let linked = false;

                        // ✅ ЖЁСТКИЕ связи — однозначная идентификация
                        // 1. Одинаковый email (оба непустые)
                        if (docA.googleEmail && docB.googleEmail &&
                            docA.googleEmail === docB.googleEmail) linked = true;

                        // 2. Одинаковый числовой tgId (оба непустые)
                        if (!linked && docA.tgId && docB.tgId &&
                            /^\d+$/.test(String(docA.tgId)) &&
                            String(docA.tgId) === String(docB.tgId)) linked = true;

                        // 3. Перекрёстные ссылки knownTgId / knownGoogleId
                        if (!linked && docA.knownTgId && docB.id === String(docA.knownTgId)) linked = true;
                        if (!linked && docB.knownTgId && docA.id === String(docB.knownTgId)) linked = true;
                        if (!linked && docA.knownGoogleId && docB.id === docA.knownGoogleId) linked = true;
                        if (!linked && docB.knownGoogleId && docA.id === docB.knownGoogleId) linked = true;

                        // ⚠️ МЯГКАЯ связь — ФИО — ТОЛЬКО если:
                        //   а) оба имени не анонимные
                        //   б) совпадает ещё хотя бы один фактор (classCode, или один ID известен другому)
                        if (!linked && !isAnonName(docA.name) && !isAnonName(docB.name)) {
                            const nmA = normalizeName(docA.name);
                            const nmB = normalizeName(docB.name);
                            const nameSim = nameSimilarity(nmA, nmB);
                            if (nameSim > 0.92) {
                                // Требуем подтверждающий фактор
                                const sameClass = docA.classCode && docB.classCode &&
                                    docA.classCode === docB.classCode;
                                const crossRef = (docA._mergedFrom || []).includes(docB.id) ||
                                    (docB._mergedFrom || []).includes(docA.id);
                                if (sameClass || crossRef) linked = true;
                                // Если сходство почти идеальное (0.99+) — только тогда без доп. фактора
                                if (!linked && nameSim > 0.99 && nmA.length > 8) linked = true;
                            }
                        }

                        if (linked) { myGroup.add(docB.id); assigned.add(docB.id); }
                    });

                    groups.push(myGroup);
                });

                const dupeGroups = groups.filter(g => g.size > 1);
                if (logEl) logEl.innerHTML += `<div style="color:#f59e0b;font-size:11px;margin-top:4px">🔍 Найдено ${dupeGroups.length} групп дублей</div>`;

                if (!dupeGroups.length) {
                    if (logEl) logEl.innerHTML += '<div style="color:#10b981;font-size:11px;margin-top:4px">✅ Дублей не найдено!</div>';
                    if (btn) btn.disabled = false;
                    return;
                }

                let merged = 0, skipped = 0;
                for (const group of dupeGroups) {
                    const ids = [...group];
                    const docs = all.filter(d => ids.includes(d.id));

                    // Дополнительная проверка: не сливаем если ВСЕ имена анонимные
                    // (значит группа образована только по _mergedFrom — ок, сливаем;
                    //  но если только по имени — пропускаем)
                    const nonAnonCount = docs.filter(d => !isAnonName(d.name)).length;
                    if (nonAnonCount === 0 && docs.every(d => {
                        // Проверяем: есть ли жёсткая связь?
                        return !d.googleEmail && !d.tgId && !d.knownTgId && !d.knownGoogleId;
                    })) {
                        if (logEl) logEl.innerHTML += `<div style="color:#9ca3af;font-size:10px;margin-top:2px">⏭ Пропущено: группа анонимных без жёстких ID (${docs.map(d=>d.id.slice(0,12)).join(', ')})</div>`;
                        skipped++;
                        continue;
                    }

                    // Канонический: не anon_ → больше totalSolved
                    docs.sort((a,b) => {
                        const aAnon = a.id.startsWith('anon_');
                        const bAnon = b.id.startsWith('anon_');
                        if (aAnon !== bAnon) return aAnon ? 1 : -1;
                        return (b.totalSolved||0) - (a.totalSolved||0);
                    });
                    const canonical = docs[0];
                    const dupes = docs.slice(1);
                    const names = docs.map(d => `${d.name||'?'}(${d.totalSolved||0})`).join(' + ');

                    try {
                        const jsonStrings = docs.map(d => d.fullStateJson).filter(j => j && j.length > 10);
                        const mergedState = deepMergeStates(jsonStrings);
                        const mergedJson = mergedState ? JSON.stringify(mergedState) : canonical.fullStateJson;
                        const mergedTotal = mergedState ? (mergedState.stats?.totalSolvedEver || canonical.totalSolved || 0) : (canonical.totalSolved || 0);

                        await setDoc(doc(studentsCol, canonical.id), {
                            fullStateJson: mergedJson,
                            totalSolved: mergedTotal,
                            _mergedFrom: dupes.map(d => d.id),
                            _mergedAt: Date.now()
                        }, { merge: true });

                        for (const dupe of dupes) {
                            await setDoc(doc(studentsCol, dupe.id), {
                                _mergedInto: canonical.id,
                                _mergedAt: Date.now()
                            }, { merge: true });
                        }

                        if (logEl) logEl.innerHTML += `<div style="color:#10b981;font-size:11px;margin-top:2px">✅ ${names} → <b>${canonical.id.slice(0,16)}…</b></div>`;
                        merged++;
                    } catch(e) {
                        if (logEl) logEl.innerHTML += `<div style="color:#ef4444;font-size:11px;margin-top:2px">❌ ${names}: ${e.message}</div>`;
                        skipped++;
                    }
                }

                if (logEl) logEl.innerHTML += `<div style="color:#3b82f6;font-size:11px;font-weight:700;margin-top:6px;border-top:1px solid #e5e7eb;padding-top:6px">🎉 Объединено: ${merged} групп · Пропущено: ${skipped}</div>`;
                showToast('🔀', `Объединено ${merged} дублей`, 'bg-emerald-500', 'border-emerald-700');
                if (window.loadClassProgress) window.loadClassProgress();
            } catch(e) {
                console.error('[Dedup] error:', e);
                if (logEl) logEl.innerHTML += `<div style="color:#ef4444;font-size:11px">❌ Ошибка: ${e.message}</div>`;
            }
            if (btn) btn.disabled = false;
        };

        // ═══════════════════════════════════════════════════════════════════
        // ── РУЧНОЕ СЛИЯНИЕ АККАУНТОВ (кабинет учителя) ──────────────────
        // ═══════════════════════════════════════════════════════════════════
        // Состояние: первый выбранный ученик
        window._mergeSelectionA = null;

        window.selectStudentForMerge = function(uid, name) {
            if (!window._mergeSelectionA) {
                // Первый выбор
                window._mergeSelectionA = { uid, name };
                showToast('🔀', `Выбран: ${name}. Теперь выбери второй аккаунт`, 'bg-blue-500', 'border-blue-700');
                // Подсветить карточку
                document.querySelectorAll('[data-student-uid]').forEach(el => {
                    el.style.outline = el.dataset.studentUid === uid ? '3px solid #3b82f6' : '';
                });
            } else if (window._mergeSelectionA.uid === uid) {
                // Отмена выбора
                window._mergeSelectionA = null;
                showToast('❌', 'Выбор отменён', 'bg-gray-500', 'border-gray-700');
                document.querySelectorAll('[data-student-uid]').forEach(el => el.style.outline = '');
            } else {
                // Второй выбор → показываем диалог подтверждения
                const A = window._mergeSelectionA;
                const B = { uid, name };
                window._mergeSelectionA = null;
                document.querySelectorAll('[data-student-uid]').forEach(el => el.style.outline = '');

                const overlayId = 'merge-confirm-overlay';
                let ov = document.getElementById(overlayId);
                if (!ov) { ov = document.createElement('div'); ov.id = overlayId; document.body.appendChild(ov); }
                ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;padding:16px';
                ov.innerHTML = `
                <div style="background:#fff;border-radius:20px;padding:24px;max-width:380px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,0.3)" class="dark:bg-[#1e1e1e]">
                  <h3 style="font-size:16px;font-weight:900;margin-bottom:4px;color:#111" class="dark:text-white">🔀 Объединить аккаунты?</h3>
                  <p style="font-size:11px;color:#9ca3af;margin-bottom:16px">Данные будут объединены. Это действие необратимо.</p>
                  <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px">
                    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:10px 12px">
                      <div style="font-size:9px;color:#6b7280;font-weight:700;text-transform:uppercase;margin-bottom:2px">Аккаунт A (главный)</div>
                      <div style="font-size:13px;font-weight:900;color:#1d4ed8">${A.name}</div>
                      <div style="font-size:9px;color:#9ca3af;margin-top:1px;word-break:break-all">${A.uid}</div>
                    </div>
                    <div style="text-align:center;font-size:18px">+</div>
                    <div style="background:#fef9c3;border:1px solid #fde047;border-radius:10px;padding:10px 12px">
                      <div style="font-size:9px;color:#6b7280;font-weight:700;text-transform:uppercase;margin-bottom:2px">Аккаунт B (поглощается)</div>
                      <div style="font-size:13px;font-weight:900;color:#854d0e">${B.name}</div>
                      <div style="font-size:9px;color:#9ca3af;margin-top:1px;word-break:break-all">${B.uid}</div>
                    </div>
                  </div>
                  <div style="font-size:10px;color:#9ca3af;margin-bottom:14px;line-height:1.5">
                    Данные объединятся (максимумы). Аккаунт B получит пометку "_mergedInto" и перестанет отображаться.
                  </div>
                  <div style="display:flex;gap:8px">
                    <button onclick="document.getElementById('${overlayId}').remove()" 
                      style="flex:1;background:#f3f4f6;color:#374151;border:none;border-radius:12px;padding:12px;font-size:13px;font-weight:700;cursor:pointer">Отмена</button>
                    <button onclick="window._doManualMerge('${A.uid}','${B.uid}');document.getElementById('${overlayId}').remove()"
                      style="flex:1;background:#3b82f6;color:#fff;border:none;border-radius:12px;padding:12px;font-size:13px;font-weight:700;cursor:pointer">✅ Объединить</button>
                  </div>
                </div>`;
            }
        };

        window._doManualMerge = async function(uidA, uidB) {
            if (!db) return showToast('❌', 'Нет подключения', 'bg-rose-500', 'border-rose-700');
            try {
                const studentsCol = collection(db, 'artifacts', appId, 'public', 'data', 'students');
                const [snapA, snapB] = await Promise.all([getDoc(doc(studentsCol, uidA)), getDoc(doc(studentsCol, uidB))]);
                const dataA = snapA.exists() ? snapA.data() : {};
                const dataB = snapB.exists() ? snapB.data() : {};
                const merged = deepMergeStates([dataA.fullStateJson, dataB.fullStateJson].filter(j => j && j.length > 10));
                const mergedJson = merged ? JSON.stringify(merged) : dataA.fullStateJson;
                const mergedTotal = merged ? (merged.stats?.totalSolvedEver || dataA.totalSolved || 0) : (dataA.totalSolved || 0);
                await setDoc(doc(studentsCol, uidA), {
                    fullStateJson: mergedJson, totalSolved: mergedTotal,
                    _mergedFrom: [...(dataA._mergedFrom || []), uidB], _mergedAt: Date.now()
                }, { merge: true });
                await setDoc(doc(studentsCol, uidB), { _mergedInto: uidA, _mergedAt: Date.now() }, { merge: true });
                showToast('✅', 'Аккаунты объединены!', 'bg-emerald-500', 'border-emerald-700');
                if (window.loadClassProgress) window.loadClassProgress();
            } catch(e) {
                console.error('[ManualMerge]', e);
                showToast('❌', 'Ошибка слияния: ' + e.message, 'bg-rose-500', 'border-rose-700');
            }
        };

        // ═══════════════════════════════════════════════════════════════════
        // ── ПИН-КОД ДЛЯ ПРИВЯЗКИ АККАУНТА ──────────────────────────────
        // ═══════════════════════════════════════════════════════════════════
        // Генерирует/возвращает 8-значный PIN для текущего аккаунта.
        // PIN хранится в Firestore и позволяет связать два устройства.
        window.getOrCreateSyncPin = async function() {
            // Ждём fbUser максимум 5 секунд
            if (!fbUser) {
                await new Promise(resolve => {
                    let attempts = 0;
                    const check = setInterval(() => {
                        attempts++;
                        if (fbUser || attempts >= 50) { clearInterval(check); resolve(); }
                    }, 100);
                });
            }
            if (!fbUser || !db) {
                showToast('❌', 'Нет соединения с сервером', 'bg-rose-500', 'border-rose-700');
                return null;
            }
            const studentsCol = collection(db, 'artifacts', appId, 'public', 'data', 'students');
            const canonicalId = resolveUserId(fbUser);
            try {
                const snap = await getDoc(doc(studentsCol, canonicalId));
                if (snap.exists() && snap.data().syncPin) return snap.data().syncPin;
                const pin = String(Math.floor(10000000 + Math.random() * 90000000));
                await setDoc(doc(studentsCol, canonicalId), { syncPin: pin, syncPinCreated: Date.now() }, { merge: true });
                return pin;
            } catch(e) {
                console.error('[PIN]', e);
                showToast('❌', 'Ошибка: ' + (e.message || e.code || 'нет доступа'), 'bg-rose-500', 'border-rose-700');
                return null;
            }
        };

        window.showSyncPin = async function() {
            const btn = document.getElementById('sync-pin-btn');
            const display = document.getElementById('sync-pin-display');
            if (btn) { btn.disabled = true; btn.textContent = '⏳'; }
            if (display) { display.textContent = 'Загрузка...'; display.style.color = '#9ca3af'; display.style.fontSize = '12px'; display.style.letterSpacing = 'normal'; }
            const pin = await window.getOrCreateSyncPin();
            if (btn) { btn.disabled = false; btn.textContent = '📋 Мой PIN'; }
            if (!pin) {
                if (display) { display.textContent = '— ошибка —'; display.style.color = '#ef4444'; }
                return;
            }
            if (display) {
                // Форматируем PIN как XXXX-XXXX для читаемости
                display.textContent = pin.slice(0, 4) + '-' + pin.slice(4);
                display.style.letterSpacing = '3px';
                display.style.fontSize = '20px';
                display.style.fontWeight = '900';
                display.style.color = '#3b82f6';
            }
            try {
                await navigator.clipboard.writeText(pin);
                showToast('📋', 'PIN скопирован: ' + pin, 'bg-blue-500', 'border-blue-700');
            } catch(e) {
                showToast('🔑', 'Ваш PIN: ' + pin, 'bg-blue-500', 'border-blue-700');
            }
        };

        // Привязать к аккаунту по чужому PIN
        window.linkByPin = async function() {
            if (!fbUser || !db) return showToast('❌', 'Нет соединения', 'bg-rose-500', 'border-rose-700');
            const input = document.getElementById('sync-pin-input');
            const pin = input ? input.value.trim() : '';
            if (!/^\d{8}$/.test(pin)) return showToast('⚠️', 'Введите 8-значный PIN', 'bg-amber-500', 'border-amber-700');

            try {
                const studentsCol = collection(db, 'artifacts', appId, 'public', 'data', 'students');
                // Ищем документ с этим PIN
                const pinQuery = query(studentsCol, where('syncPin', '==', pin), limit(2));
                const pinSnap = await getDocs(pinQuery);
                if (pinSnap.empty) return showToast('❌', 'PIN не найден', 'bg-rose-500', 'border-rose-700');

                let targetDoc = null;
                const canonicalId = resolveUserId(fbUser);
                pinSnap.forEach(docSnap => {
                    if (docSnap.id !== canonicalId) targetDoc = docSnap;
                });
                if (!targetDoc) return showToast('⚠️', 'Это ваш собственный PIN', 'bg-amber-500', 'border-amber-700');

                const targetData = targetDoc.data();
                // Объединяем данные: берём лучшее из двух
                const mySnap = await getDoc(doc(studentsCol, canonicalId));
                const myData = mySnap.exists() ? mySnap.data() : {};

                const mySolved = myData.totalSolved || 0;
                const theirSolved = targetData.totalSolved || 0;

                // Канонический = тот у кого больше прогресса
                const keepId   = theirSolved > mySolved ? targetDoc.id : canonicalId;
                const absorbId = theirSolved > mySolved ? canonicalId   : targetDoc.id;
                const keepData = theirSolved > mySolved ? targetData : myData;
                const absData  = theirSolved > mySolved ? myData : targetData;

                const merged = deepMergeStates([keepData.fullStateJson, absData.fullStateJson].filter(j => j && j.length > 10));
                const mergedJson = merged ? JSON.stringify(merged) : keepData.fullStateJson;
                const mergedTotal = merged ? (merged.stats?.totalSolvedEver || Math.max(mySolved, theirSolved)) : Math.max(mySolved, theirSolved);

                await setDoc(doc(studentsCol, keepId), {
                    fullStateJson: mergedJson, totalSolved: mergedTotal,
                    _mergedFrom: [...(keepData._mergedFrom || []), absorbId],
                    _mergedAt: Date.now(), syncPin: keepData.syncPin || targetData.syncPin || ''
                }, { merge: true });
                await setDoc(doc(studentsCol, absorbId), { _mergedInto: keepId, _mergedAt: Date.now() }, { merge: true });

                // Если наш аккаунт поглощён — обновляем stable_student_id
                if (absorbId === canonicalId) {
                    localStorage.setItem('stable_student_id', keepId);
                    if (/^\d+$/.test(keepId)) localStorage.setItem('known_tg_id', keepId);
                }

                // Загружаем объединённые данные
                if (merged) {
                    const st = merged.stats;
                    ['streak','totalSolvedEver','solvedByTask','flashcardsSolved','eraStats','factStreaks',
                     'totalTimeSpent','bestSpeedrunScore','dailyStats','achievements','achievementsData','egePoints']
                        .forEach(k => { if (st[k] !== undefined) window.state.stats[k] = st[k]; });
                    if (merged.mistakesPool) window.state.mistakesPool = merged.mistakesPool;
                    localStorage.setItem('ege_final_storage_v4', mergedJson);
                }

                showToast('✅', 'Аккаунты успешно привязаны!', 'bg-emerald-500', 'border-emerald-700');
                if (input) input.value = '';
                if (window.updateGlobalUI) window.updateGlobalUI();
                if (window.updateProgressBars) window.updateProgressBars();
            } catch(e) {
                console.error('[PIN link]', e);
                showToast('❌', 'Ошибка: ' + e.message, 'bg-rose-500', 'border-rose-700');
            }
        };
