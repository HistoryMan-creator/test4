import { auth, db, appId, resolveUserId, fbUser, setFbUser, getAllKnownIds } from './firebase-core.js';
import { collection, doc, setDoc, getDoc, getDocs, addDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy, limit, runTransaction } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

        // PvP FIREBASE DUEL LOGIC
        // ✅ FIX: Используем runTransaction для атомарного захвата слота player2
        // Это исключает Race Condition когда двое одновременно присоединяются к одному матчу
        let duelUnsubscribe = null;
        window.startDuelSearchDb = async function() {
            if (!fbUser || !db) return showToast('❌', 'Подключитесь к сети', 'bg-rose-500', 'border-rose-700');
            window.state.duel = { active: false, searching: true, matchId: null, isPlayer1: false, oppName: '', myScore: 0, oppScore: 0, myCombo: 0, oppCombo: 0 };
            
            const myUid = resolveUserId(fbUser);
            let myName = localStorage.getItem('student_manual_name') || 'Игрок';
            if (myName.length > 12) myName = myName.substring(0, 10) + '..';

            const matchesRef = collection(db, 'artifacts', appId, 'public', 'data', 'matches');
            
            try {
                // ✅ FIX: Ищем матчи со статусом 'waiting' точечным запросом (не getDocs всей коллекции)
                const waitingQuery = query(matchesRef, where('status', '==', 'waiting'), limit(10));
                const snapshot = await getDocs(waitingQuery);
                
                const now = Date.now();
                let candidateIds = [];
                snapshot.forEach(docSnap => {
                    const data = docSnap.data();
                    if (data.player1 && data.player1.uid !== myUid && (now - data.createdAt < 30000)) {
                        candidateIds.push(docSnap.id);
                    }
                });

                let joinedMatchId = null;

                // ✅ FIX: runTransaction — атомарно проверяем что player2 ещё свободен перед записью
                for (const candidateId of candidateIds) {
                    try {
                        await runTransaction(db, async (transaction) => {
                            const matchDocRef = doc(matchesRef, candidateId);
                            const matchSnap = await transaction.get(matchDocRef);
                            if (!matchSnap.exists()) throw new Error('match_gone');
                            const matchData = matchSnap.data();
                            // Проверяем внутри транзакции: слот ещё свободен?
                            if (matchData.status !== 'waiting' || matchData.player2 !== null) {
                                throw new Error('slot_taken');
                            }
                            // Атомарно занимаем слот
                            transaction.update(matchDocRef, {
                                status: 'playing',
                                player2: { uid: myUid, name: myName, score: 0, combo: 0 },
                                startTime: Date.now() + 4000
                            });
                        });
                        joinedMatchId = candidateId;
                        break; // Успешно присоединились
                    } catch (txErr) {
                        if (txErr.message === 'slot_taken' || txErr.message === 'match_gone') {
                            continue; // Слот занят — пробуем следующий
                        }
                        throw txErr; // Другая ошибка — пробрасываем
                    }
                }

                if (joinedMatchId) {
                    window.state.duel.isPlayer1 = false;
                    window.state.duel.matchId = joinedMatchId;
                    listenToDuel(joinedMatchId, myUid);
                } else {
                    // Не нашли свободный матч — создаём свой
                    window.state.duel.isPlayer1 = true;
                    const newMatch = await addDoc(matchesRef, {
                        status: 'waiting',
                        createdAt: Date.now(),
                        player1: { uid: myUid, name: myName, score: 0, combo: 0 },
                        player2: null,
                        startTime: 0
                    });
                    window.state.duel.matchId = newMatch.id;
                    listenToDuel(newMatch.id, myUid);
                }
            } catch(e) {
                console.error("Ошибка поиска дуэли:", e);
                showToast('❌', 'Сервер недоступен (Офлайн)', 'bg-rose-500', 'border-rose-700');
                window.cancelDuelSearch();
            }
        };

        function listenToDuel(matchId, myUid) {
            // ✅ FIX: Всегда отписываемся от предыдущего слушателя перед созданием нового
            if (duelUnsubscribe) {
                try { duelUnsubscribe(); } catch(e) {}
                duelUnsubscribe = null;
            }
            const matchesRef = collection(db, 'artifacts', appId, 'public', 'data', 'matches');
            duelUnsubscribe = onSnapshot(doc(matchesRef, matchId), (docSnap) => {
                if (!docSnap.exists()) {
                    window.cancelDuelSearch('Соперник вышел');
                    return;
                }
                const data = docSnap.data();
                
                if (data.status === 'playing' && window.state.duel.searching) {
                    window.state.duel.searching = false;
                    const opp = window.state.duel.isPlayer1 ? data.player2 : data.player1;
                    window.state.duel.oppName = opp ? opp.name : 'Соперник';
                    window.initDuelStart(data.startTime);
                }
                
                if (data.status === 'playing' && !window.state.duel.searching) {
                    const opp = window.state.duel.isPlayer1 ? data.player2 : data.player1;
                    if (opp) {
                        window.state.duel.oppScore = opp.score || 0;
                        window.state.duel.oppCombo = opp.combo || 0;
                        window.updateDuelUI();
                    }
                }
                
                // ✅ FIX: Автоматически отписываемся когда матч завершён
                if (data.status === 'finished') {
                    if (duelUnsubscribe) { try { duelUnsubscribe(); } catch(e) {} duelUnsubscribe = null; }
                }
            }, (error) => {
                console.error(error);
                window.cancelDuelSearch('Ошибка связи');
            });
        }

        // ✅ FIX: Функция теперь async с правильным await — без молчаливых падений
        window.updateDuelScoreDb = async function(score, combo) {
            if (!db || !window.state.duel.matchId || !fbUser) return;
            const matchesRef = collection(db, 'artifacts', appId, 'public', 'data', 'matches');
            try {
                await updateDoc(doc(matchesRef, window.state.duel.matchId), {
                    [window.state.duel.isPlayer1 ? 'player1' : 'player2']: { 
                        uid: resolveUserId(fbUser), 
                        name: localStorage.getItem('student_manual_name') || 'Игрок', 
                        score: score, 
                        combo: combo 
                    }
                });
            } catch(e) { console.error('[Duel] updateDuelScoreDb error:', e); }
        };

        window.cancelDuelDb = async function() {
            // ✅ FIX: Всегда чистим слушатель первым делом, вне зависимости от состояния
            if (duelUnsubscribe) { try { duelUnsubscribe(); } catch(e) {} duelUnsubscribe = null; }
            if (!db || !window.state.duel.matchId) return;
            
            try {
                const matchesRef = collection(db, 'artifacts', appId, 'public', 'data', 'matches');
                if (window.state.duel.searching && window.state.duel.isPlayer1) {
                    await deleteDoc(doc(matchesRef, window.state.duel.matchId));
                } else if (window.state.duel.active) {
                    await updateDoc(doc(matchesRef, window.state.duel.matchId), { status: 'finished' });
                }
            } catch(e) { console.error(e); }
            window.state.duel = { active: false, searching: false, matchId: null, isPlayer1: false, oppName: '', myScore: 0, oppScore: 0, myCombo: 0, oppCombo: 0 };
        };
        
        // ✅ FIX: Очистка слушателей при уходе со страницы (кнопка «Назад», закрытие вкладки)
        window.addEventListener('beforeunload', () => {
            if (duelUnsubscribe) { try { duelUnsubscribe(); } catch(e) {} duelUnsubscribe = null; }
        });
        