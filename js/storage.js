// =========================================================
//  로컬 저장소 (기기 안에만 저장)
// =========================================================
const KEY = 'kana-dojo-v1';

const DEFAULTS = {
  settings: { rate: 0.85, showRomaji: true, showHangul: true, instant: true, script: 'hira', level: 'beginner', count: 10 },
  learned: {},      // { 'あ': true }
  stats: {},        // { 'あ': { ok: 3, ng: 1 } }
  history: [],      // [{ date, level, score, total, script }]
  lastResult: null, // 마지막 퀴즈 결과 (새로고침 대비)
  vocab: { folders: {}, words: {} }, // 단어장
};

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredCloneSafe(DEFAULTS);
    const parsed = JSON.parse(raw);
    return {
      ...structuredCloneSafe(DEFAULTS),
      ...parsed,
      settings: { ...DEFAULTS.settings, ...(parsed.settings || {}) },
    };
  } catch (e) {
    return structuredCloneSafe(DEFAULTS);
  }
}

function structuredCloneSafe(o) {
  return JSON.parse(JSON.stringify(o));
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 불가(사생활 보호 모드 등) */ }
}

export const store = {
  get(k) { return state[k]; },
  set(k, v) { state[k] = v; save(); },
  setting(k, v) {
    if (v === undefined) return state.settings[k];
    state.settings[k] = v; save(); return v;
  },
  toggleLearned(ch) {
    if (state.learned[ch]) delete state.learned[ch]; else state.learned[ch] = true;
    save();
    return !!state.learned[ch];
  },
  record(chars, ok) {
    chars.forEach((c) => {
      const s = state.stats[c] || (state.stats[c] = { ok: 0, ng: 0 });
      if (ok) s.ok++; else s.ng++;
    });
  },
  addHistory(h) {
    state.history.unshift(h);
    state.history = state.history.slice(0, 50);
    save();
  },
  flush: save,
  // 학습 기록만 지우고 단어장은 남겨요
  reset() { const keep = state.vocab; state = structuredCloneSafe(DEFAULTS); if (keep) state.vocab = keep; save(); },
};
