import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signInWithCredential } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { initializeFirestore, collection, doc, setDoc, getDoc, getDocs, addDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy, limit, runTransaction } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";


export const appId = typeof __app_id !== 'undefined' ? __app_id : "ege-history-bot";
export let firebaseConfig;
if (typeof __firebase_config !== 'undefined') {
    firebaseConfig = JSON.parse(__firebase_config);
} else {
    firebaseConfig = { apiKey: "AIzaSyDdxtpuznCSK5a6CvcJdbt9pzKMXbUVl08", authDomain: "ege-history-bot.firebaseapp.com", projectId: "ege-history-bot", storageBucket: "ege-history-bot.firebasestorage.app", messagingSenderId: "489223236202", appId: "1:489223236202:web:48110779742d40d748f813" };
}
export const app = initializeApp(firebaseConfig); 
export const auth = getAuth(app); 
export const db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });

export let fbUser = null;
export function setFbUser(u) { fbUser = u; window.fbUser = u; }

export function resolveUserId(userObj) {
    const tgU = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initDataUnsafe ? window.Telegram.WebApp.initDataUnsafe.user : null;
    if (tgU && tgU.id) localStorage.setItem('known_tg_id', String(tgU.id));
    const knownTg = localStorage.getItem('known_tg_id');
    const googleUid = localStorage.getItem('google_uid');
    const oldStable = localStorage.getItem('stable_student_id');
    let canonical;
    if (knownTg) canonical = knownTg;
    else if (googleUid) canonical = 'google_' + googleUid;
    else if (oldStable) canonical = oldStable;
    else canonical = userObj ? userObj.uid : 'anon_' + Date.now();
    localStorage.setItem('stable_student_id', canonical);
    return canonical;
}

export function getAllKnownIds() {
    const ids = new Set();
    const knownTg = localStorage.getItem('known_tg_id');
    const googleUid = localStorage.getItem('google_uid');
    const oldStable = localStorage.getItem('stable_student_id');
    if (knownTg) ids.add(knownTg);
    if (googleUid) ids.add('google_' + googleUid);
    if (oldStable && !oldStable.startsWith('anon_')) ids.add(oldStable);
    return [...ids].filter(id => id && id.length > 0);
}

export function normalizeName(n) { return (n || '').trim().toLowerCase().replace(/[^а-яёa-z0-9\s]/gi, '').replace(/\s+/g,' '); }
export function nameSimilarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const trigrams = s => { const t = new Set(); for(let i=0;i<s.length-2;i++) t.add(s.slice(i,i+3)); return t; };
    const ta = trigrams(a), tb = trigrams(b);
    let inter = 0; ta.forEach(t => { if(tb.has(t)) inter++; });
    return inter / (ta.size + tb.size - inter || 1);
}
export function mergeTwo(base, extra) {
    if ((extra.totalSolved || 0) > (base.totalSolved || 0)) {
        base.totalSolved = extra.totalSolved;
        if (extra.fullStateJson && extra.fullStateJson.length > 20) base.fullStateJson = extra.fullStateJson;
    } else if (extra.fullStateJson && extra.fullStateJson.length > 20 && (!base.fullStateJson || base.fullStateJson.length <= 20)) {
        base.fullStateJson = extra.fullStateJson;
    }
    base.timeSpent = Math.max(base.timeSpent || 0, extra.timeSpent || 0);
    base.lastActive = Math.max(base.lastActive || 0, extra.lastActive || 0);
    if ((extra.name || '').length > (base.name || '').length && !/(аноним|без имени)/i.test(extra.name)) {
        base.name = extra.name;
    }
}
export function mergeDuplicateStudents(students) {
    let active = students.filter(s => (s.totalSolved || 0) > 0);
    const exactMap = {}; const result = [];
    active.forEach(st => {
        const nm = normalizeName(st.name);
        const isAnon = !nm || nm === 'аноним' || nm.includes('без имени') || nm.includes('ученик');
        if (isAnon) { result.push({ ...st, _nm: nm, _anon: true }); return; }
        const k = nm + '|' + (st.username || '').trim().toLowerCase();
        if (!exactMap[k]) { exactMap[k] = { ...st, _nm: nm, _anon: false }; result.push(exactMap[k]); }
        else { mergeTwo(exactMap[k], st); }
    });
    const namedResult = result.filter(s => !s._anon);
    const anonEntries = result.filter(s => s._anon);
    anonEntries.forEach(anon => {
        const anonUid = (anon.tgId || anon.uid || '').toString();
        let matched = null;
        if (anonUid) {
            matched = namedResult.find(n => {
                const nUid = (n.tgId || n.uid || '').toString();
                return nUid && (nUid === anonUid || nUid.includes(anonUid) || anonUid.includes(nUid));
            });
        }
        if (matched) { mergeTwo(matched, anon); } else { namedResult.push(anon); }
    });
    const finalResult = []; const used = new Set();
    namedResult.forEach((st, i) => {
        if (used.has(i)) return;
        finalResult.push(st);
        namedResult.forEach((other, j) => {
            if (j <= i || used.has(j)) return;
            if (nameSimilarity(st._nm, other._nm) > 0.82) { mergeTwo(st, other); used.add(j); }
        });
    });
    finalResult.forEach(s => { delete s._nm; delete s._anon; });
    return finalResult;
}

window.db = db;
window.auth = auth;
window.appId = appId;
window.resolveUserId = resolveUserId;
window.fbUser = fbUser;
