'use strict';

const STORAGE_KEYS = {
    numbers: 'mekshaf_numbers',
    lang: 'mekshaf_lang',
    history: 'mekshaf_history',
    theme: 'mekshaf_theme',
    quizBest: 'mekshaf_quiz_best'
};

const store = {
    read(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw === null ? fallback : JSON.parse(raw);
        } catch (e) { return fallback; }
    },
    write(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    }
};

function loadBlacklist() {
    const saved = store.read(STORAGE_KEYS.numbers, []);
    return [...new Set((Array.isArray(saved) ? saved : []).map(String).filter((n) => /^\d{9,12}$/.test(n)))];
}

let BLACKLIST = loadBlacklist();
const saveBlacklist = () => store.write(STORAGE_KEYS.numbers, BLACKLIST);

function loadHistory() {
    const h = store.read(STORAGE_KEYS.history, []);
    return Array.isArray(h) ? h.filter((x) => x && typeof x.text === 'string' && typeof x.score === 'number') : [];
}