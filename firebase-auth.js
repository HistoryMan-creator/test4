import { auth, db, appId, resolveUserId, fbUser, setFbUser, getAllKnownIds } from './firebase-core.js';
import { collection, doc, setDoc, getDoc, getDocs, addDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy, limit, runTransaction } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { signInAnonymously, onAuthStateChanged, signInWithCustomToken, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signInWithCredential } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";

        const initAuth = async () => {
            if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
                try {
                    await signInWithCustomToken(auth, __initial_auth_token);
                } catch(e) {
                    console.warn("Ошибка токена (custom-token-mismatch), используем анонимный вход:", e.message);
                    try {
                        await signInAnonymously(auth);
                    } catch(err) {
                        console.error("Auth init error:", err);
                    }
                }
            } else {
                try {
                    await signInAnonymously(auth);
                } catch(e) {
                    console.error("Auth init error:", e);
                }
            }
        };
        // ─── Google auth helper ──────────────────────────────────────────────────
        function _applyGoogleUser(user) {
            const gName  = user.displayName || '';
            const gEmail = user.email       || '';
            // Set Google name as fallback only if no manual name is set
            if (gName && !localStorage.getItem('student_manual_name'))
                localStorage.setItem('student_manual_name', gName);
            // Сохраняем google_uid — resolveUserId() сам выберет канонический ID
            localStorage.setItem('google_uid',   user.uid);
            localStorage.setItem('google_email', gEmail);
            // Пересчитываем канонический ID (учтёт и ТГ, и Google)
            resolveUserId(user);
            const statusEl = $('profile-google-status');
            if (statusEl) {
                statusEl.textContent  = '✅ ' + (gEmail || gName);
                statusEl.className    = 'text-[11px] font-bold text-emerald-600 mt-1';
            }
            const nameEl = $('profile-name-input');
            if (nameEl) {
                // Show the stored name (could be from TG/cloud), or Google name as fallback
                const storedName = localStorage.getItem('student_manual_name') || gName;
                if (storedName && !nameEl.value) nameEl.value = storedName;
            }
            const classEl = $('profile-class-code');
            if (classEl) {
                const storedClass = localStorage.getItem('student_class_code') || '';
                if (storedClass && !classEl.value) classEl.value = storedClass;
            }
        }

        // ─── Main auth bootstrap ─────────────────────────────────────────────────
        // ВАЖНО: getRedirectResult нужно вызывать ДО signInAnonymously,
        // иначе анонимный вход перебивает сессию редиректа.
        const _bootAuth = async () => {
            let googleSignedIn = false;
            try {
                const result = await getRedirectResult(auth);
                if (result && result.user) {
                    googleSignedIn = true;
                    _applyGoogleUser(result.user);
                    // Тост и синхронизация — в onAuthStateChanged (когда fbUser уже установлен)
                    window._pendingGoogleToast = result.user.email || result.user.displayName || '';
                }
            } catch (e) {
                console.error('getRedirectResult error:', e);

                // ── Аккаунт Google уже привязан к другой анонимной сессии Firebase.
                //    Решение — войти под этим аккаунтом напрямую через credential из ошибки.
                if (e.code === 'auth/credential-already-in-use' ||
                    e.code === 'auth/email-already-in-use') {
                    try {
                        const credential = GoogleAuthProvider.credentialFromError(e);
                        if (credential) {
                            const fallbackResult = await signInWithCredential(auth, credential);
                            googleSignedIn = true;
                            _applyGoogleUser(fallbackResult.user);
                            window._pendingGoogleToast = fallbackResult.user.email || fallbackResult.user.displayName || '';
                        }
                    } catch (fallbackErr) {
                        console.error('signInWithCredential fallback error:', fallbackErr);
                        setTimeout(() => showToast('❌', 'Не удалось войти через Google. Попробуйте ещё раз.', 'bg-rose-500', 'border-rose-700'), 800);
                    }
                } else if (e.code && e.code !== 'auth/redirect-cancelled-by-user'
                                   && e.code !== 'auth/user-cancelled') {
                    setTimeout(() => showToast('❌', 'Ошибка Google: ' + (e.code || e.message), 'bg-rose-500', 'border-rose-700'), 800);
                }
            }

            // Если Google-аккаунт не найден — запускаем стандартный анонимный вход
            if (!googleSignedIn) {
                await initAuth();
            }
        };
        _bootAuth();

        // ─── Google Sign-In (popup with redirect fallback) ─────────────────────
        // signInWithPopup works in most environments including WebViews.
        // If popup is blocked, falls back to signInWithRedirect.
        window.signInWithGoogle = async function() {
            const provider = new GoogleAuthProvider();
            provider.setCustomParameters({ prompt: 'select_account' });
            // Remember old ID and local data before switching
            const oldStudentId = localStorage.getItem('stable_student_id') || '';
            const localStateJson = localStorage.getItem('ege_final_storage_v4') || '{}';
            const localSolved = window.state.stats.totalSolvedEver || 0;
            
            async function _handleGoogleResult(user) {
                _applyGoogleUser(user);
                const newId = resolveUserId(user); // now google_<uid>
                
                // loadProgressFromCloud will search by google_<uid>, then by email, then by name
                // This handles the case where data is under TG ID
                await window.loadProgressFromCloud();
                
                const cloudLoaded = window.state.stats.totalSolvedEver || 0;
                
                // If cloud had no data but local had some (from anon session), push to cloud
                if (cloudLoaded === 0 && localSolved > 0) {
                    // Restore local state that might have been overwritten
                    try {
                        const parsed = JSON.parse(localStateJson);
                        const statsFields = ['streak','totalSolvedEver','solvedByTask','flashcardsSolved','eraStats','factStreaks','hwFlashcardsToSolve','totalTimeSpent','bestSpeedrunScore','dailyStats','achievements','achievementsData'];
                        statsFields.forEach(k => { if (parsed[k] !== undefined) window.state.stats[k] = parsed[k]; });
                        if (parsed.mistakesPool) window.state.mistakesPool = parsed.mistakesPool;
                        localStorage.setItem('ege_final_storage_v4', localStateJson);
                    } catch(e) {}
                    await window.syncProgressToCloud();
                } else if (cloudLoaded > 0) {
                    // Cloud was loaded — also sync back to ensure data is under google_<uid>
                    await window.syncProgressToCloud();
                }
                
                // Also migrate old TG document to include googleEmail so future lookups work
                if (oldStudentId && oldStudentId !== newId) {
                    try {
                        const studentsCol = collection(db, 'artifacts', appId, 'public', 'data', 'students');
                        const oldDoc = await getDoc(doc(studentsCol, oldStudentId));
                        if (oldDoc.exists() && (oldDoc.data().totalSolved || 0) > 0) {
                            await setDoc(doc(studentsCol, oldStudentId), { googleEmail: user.email || '' }, { merge: true });
                        }
                    } catch(e) {}
                }
                
                updateGlobalUI();
                if (window.updateProgressBars) updateProgressBars();
            }
            
            try {
                const result = await signInWithPopup(auth, provider);
                if (result && result.user) {
                    await _handleGoogleResult(result.user);
                    showToast('✅', 'Вход через Google: ' + (result.user.email || result.user.displayName || ''), 'bg-emerald-500', 'border-emerald-700');
                }
            } catch (e) {
                if (e.code === 'auth/popup-blocked' || e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') {
                    try {
                        await signInWithRedirect(auth, provider);
                    } catch (redirectErr) {
                        console.error('signInWithRedirect fallback error:', redirectErr);
                        showToast('❌', 'Не удалось войти: ' + (redirectErr.code || redirectErr.message), 'bg-rose-500', 'border-rose-700');
                    }
                } else if (e.code === 'auth/credential-already-in-use' || e.code === 'auth/email-already-in-use') {
                    try {
                        const credential = GoogleAuthProvider.credentialFromError(e);
                        if (credential) {
                            const fallbackResult = await signInWithCredential(auth, credential);
                            await _handleGoogleResult(fallbackResult.user);
                            showToast('✅', 'Вход через Google: ' + (fallbackResult.user.email || ''), 'bg-emerald-500', 'border-emerald-700');
                        }
                    } catch (credErr) {
                        console.error('signInWithCredential error:', credErr);
                        showToast('❌', 'Не удалось войти через Google', 'bg-rose-500', 'border-rose-700');
                    }
                } else {
                    console.error('signInWithGoogle error:', e);
                    showToast('❌', 'Ошибка Google: ' + (e.code || e.message), 'bg-rose-500', 'border-rose-700');
                }
            }
        };

        // Хранилище для отписок от HW-слушателей
        let _hwUnsubscribers = [];
        
        onAuthStateChanged(auth, async (u) => { 
            setFbUser(u); 
            if (u) {
                // ── Сохраняем Google-данные если вход через Google
                const googleProvider = (u.providerData || []).find(p => p.providerId === 'google.com');
                if (googleProvider) {
                    const gEmail = googleProvider.email || u.email || '';
                    const gName  = googleProvider.displayName || u.displayName || '';
                    localStorage.setItem('google_email', gEmail);
                    localStorage.setItem('google_uid',   u.uid);
                    // НЕ перезаписываем stable_student_id напрямую — resolveUserId разберётся
                    if (gName && !localStorage.getItem('student_manual_name'))
                        localStorage.setItem('student_manual_name', gName);
                    _applyGoogleUser(u);
                }

                // Загружаем прогресс из облака (ПЕРЕД синхронизацией — иначе затрём облако нулями)
                // Это также подтягивает known_tg_id из найденного документа
                await window.loadProgressFromCloud();
                
                // Update UI with loaded name/class
                const nameEl = $('profile-name-input');
                const classEl = $('profile-class-code');
                if (nameEl && localStorage.getItem('student_manual_name')) nameEl.value = localStorage.getItem('student_manual_name');
                if (classEl && localStorage.getItem('student_class_code')) classEl.value = localStorage.getItem('student_class_code');
                // Update Google status UI
                if (googleProvider) {
                    const statusEl = $('profile-google-status');
                    const gEmail = localStorage.getItem('google_email') || '';
                    if (statusEl && gEmail) {
                        statusEl.textContent = '✅ ' + gEmail;
                        statusEl.className = 'text-[11px] font-bold text-emerald-600 mt-1';
                    }
                }

                // Тост о входе через Google (если был редирект)
                if (window._pendingGoogleToast) {
                    showToast('✅', 'Вход через Google: ' + window._pendingGoogleToast, 'bg-emerald-500', 'border-emerald-700');
                    window._pendingGoogleToast = null;
                }

                // Теперь синхронизируем актуальный (возможно только что загруженный) прогресс в облако
                window.syncProgressToCloud(); 
                
                // ── Receiver for Homework — слушаем ВСЕ известные документы ──
                // Сначала отписываемся от старых слушателей
                _hwUnsubscribers.forEach(unsub => { try { unsub(); } catch(e) {} });
                _hwUnsubscribers = [];
                
                const hwIds = getAllKnownIds();
                const canonicalId = resolveUserId(u);
                if (!hwIds.includes(canonicalId)) hwIds.push(canonicalId);
                
                function _handleHwSnapshot(docSnap) {
                    if (!docSnap.exists()) return;
                    const data = docSnap.data();
                    const t3 = data.hwAssignTask3 || 0;
                    const t4 = data.hwAssignTask4 || 0;
                    const t5 = data.hwAssignTask5 || 0;
                    const t7 = data.hwAssignTask7 || 0;
                    const totalHw = t3 + t4 + t5 + t7;
                    if (totalHw > 0) {
                        window.state.stats.hwTask3 = t3;
                        window.state.stats.hwTask4 = t4;
                        window.state.stats.hwTask5 = t5;
                        window.state.stats.hwTask7 = t7;
                        window.state.stats.hwFlashcardsToSolve = totalHw;
                        window.state.isHomeworkMode = true;
                        if (data.assignedTeacherHwDeadline) {
                            localStorage.setItem('teacher_hw_deadline', data.assignedTeacherHwDeadline);
                        }
                        setDoc(docSnap.ref, { hwAssignTask3: 0, hwAssignTask4: 0, hwAssignTask5: 0, hwAssignTask7: 0, assignedTeacherHw: 0 }, { merge: true }).catch(console.error);
                        const parts = [];
                        if (t3 > 0) parts.push(`🔗№3: ${t3}`);
                        if (t4 > 0) parts.push(`📍№4: ${t4}`);
                        if (t5 > 0) parts.push(`👤№5: ${t5}`);
                        if (t7 > 0) parts.push(`🎨№7: ${t7}`);
                        const dlStr = data.assignedTeacherHwDeadline ? ` · до ${new Date(data.assignedTeacherHwDeadline + 'T00:00:00').toLocaleDateString('ru-RU')}` : '';
                        showToast('🔥', `ДЗ: ${parts.join(', ')}${dlStr}`, 'bg-rose-500', 'border-rose-700');
                        saveProgress();
                        if(window.updateGlobalUI) window.updateGlobalUI();
                    } else if (data.assignedTeacherHw && data.assignedTeacherHw > 0) {
                        window.state.stats.hwFlashcardsToSolve = data.assignedTeacherHw;
                        window.state.isHomeworkMode = true;
                        if (data.assignedTeacherHwTask) localStorage.setItem('teacher_hw_task', data.assignedTeacherHwTask);
                        setDoc(docSnap.ref, { assignedTeacherHw: 0 }, { merge: true }).catch(console.error);
                        showToast('🔥', `ДЗ: ${data.assignedTeacherHw} строк`, 'bg-rose-500', 'border-rose-700');
                        saveProgress();
                        if(window.updateGlobalUI) window.updateGlobalUI();
                    }
                }
                
                const studentsCol = collection(db, 'artifacts', appId, 'public', 'data', 'students');
                for (const hwId of hwIds) {
                    const unsub = onSnapshot(doc(studentsCol, hwId), _handleHwSnapshot, (error) => console.error("HW snapshot error for " + hwId + ":", error));
                    _hwUnsubscribers.push(unsub);
                }
                console.log(`[Sync] HW-слушатели подключены к: [${hwIds.join(', ')}]`);
            }
        });

window.addEventListener('beforeunload', () => { if (typeof _hwUnsubscribers !== 'undefined') { _hwUnsubscribers.forEach(unsub => { try { unsub(); } catch(e) {} }); _hwUnsubscribers = []; } });
