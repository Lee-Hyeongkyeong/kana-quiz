// =========================================================
//  단어장 데이터 (폴더 · 단어) — 기기 localStorage 에 저장
// =========================================================
import { store } from './storage.js';
import { romajiToKana, kanaToRomaji, isKanaOnly } from './romaji.js';

export const FOLDER_COLORS = ['#3451B2', '#E8553D', '#2F9E44', '#F08C00', '#7048E8', '#D6336C', '#0C8599', '#5C677D'];
export const FOLDER_ICONS = ['📁', '📒', '📘', '📗', '📕', '⭐', '❤️', '🔥', '🌸', '🍣', '🍜', '🍙', '🗾', '✈️', '🏫', '💼', '🎮', '🎵', '🐱', '🍀', '🚃', '🛒', '💬', '📺'];

function db() {
  let v = store.get('vocab');
  if (!v || !v.folders || !v.words) { v = { folders: {}, words: {} }; store.set('vocab', v); }
  return v;
}
const save = () => store.flush();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const byCreated = (a, b) => (a.created || 0) - (b.created || 0);

/** 입력값 정리: 한자 단어는 로마자로 읽기(가나)를 만들어요 */
export function normalizeWord(input) {
  const word = (input.word || '').trim();
  const meaning = (input.meaning || '').trim();
  const rawR = (input.romaji || '').trim();
  if (!word) return { error: '단어를 입력해 주세요.' };
  if (!meaning) return { error: '뜻을 입력해 주세요.' };
  let kana, romaji;
  if (isKanaOnly(word)) {
    kana = word.replace(/\s+/g, '');
    romaji = rawR || kanaToRomaji(kana);
  } else {
    if (!rawR) return { error: '한자가 들어간 단어는 읽는 법(로마자)을 입력해 주세요. 예) 食べる → taberu' };
    kana = readingFromRomaji(rawR);
    if (!kana || /[a-z]/i.test(kana)) return { error: `로마자를 가나로 바꾸지 못했어요: "${kana}". 철자를 확인해 주세요.` };
    romaji = /[ぁ-ー]/.test(rawR) ? kanaToRomaji(kana) : rawR.toLowerCase();
  }
  return {
    word, kana, romaji, meaning,
    example: (input.example || '').trim(),
    exampleMeaning: (input.exampleMeaning || '').trim(),
  };
}
export function readingFromRomaji(r) {
  return romajiToKana(String(r).trim().toLowerCase().replace(/[\s'’-]+(?=[a-z])/g, (m) => (m.includes("'") ? "'" : '')), { finalize: true }).replace(/\s+/g, '');
}

export const vocab = {
  folder: (id) => db().folders[id] || null,
  word: (id) => db().words[id] || null,
  children: (parent = null) => Object.values(db().folders).filter((f) => (f.parent || null) === parent).sort(byCreated),
  wordsIn(folderId, deep = false) {
    const ids = deep ? this.descendantIds(folderId) : [folderId];
    const set = new Set(ids);
    return Object.values(db().words).filter((w) => set.has(w.folder)).sort(byCreated);
  },
  descendantIds(id) {
    const out = [id];
    this.children(id).forEach((c) => out.push(...this.descendantIds(c.id)));
    return out;
  },
  path(id) {
    const out = [];
    let f = this.folder(id);
    while (f) { out.unshift(f); f = f.parent ? this.folder(f.parent) : null; }
    return out;
  },
  /** 셀렉트용: 깊이 포함 평탄화 */
  flat(parent = null, depth = 0) {
    return this.children(parent).flatMap((f) => [{ ...f, depth }, ...this.flat(f.id, depth + 1)]);
  },
  stats(id) {
    const ws = this.wordsIn(id, true);
    return { total: ws.length, known: ws.filter((w) => w.status === 'known').length, unknown: ws.filter((w) => w.status === 'unknown').length };
  },
  addFolder({ name, color, icon, parent = null }) {
    const f = { id: uid(), name: name.trim(), color, icon, parent, created: Date.now() };
    db().folders[f.id] = f; save(); return f;
  },
  updateFolder(id, patch) { Object.assign(db().folders[id], patch); save(); },
  deleteFolder(id) {
    const ids = new Set(this.descendantIds(id));
    const d = db();
    Object.values(d.words).forEach((w) => { if (ids.has(w.folder)) delete d.words[w.id]; });
    ids.forEach((fid) => delete d.folders[fid]);
    save();
  },
  addWord(folder, data) {
    const w = { id: uid(), folder, ...data, status: null, created: Date.now() };
    db().words[w.id] = w; save(); return w;
  },
  updateWord(id, patch) { Object.assign(db().words[id], patch); save(); },
  deleteWord(id) { delete db().words[id]; save(); },
  setStatus(id, status) { const w = db().words[id]; if (w) { w.status = status; w.seen = Date.now(); save(); } },
  totalWords: () => Object.keys(db().words).length,
  exportData: () => ({ app: 'kana-dojo', type: 'vocab', version: 1, exported: new Date().toISOString(), ...db() }),
  importData(obj) {
    if (!obj || !obj.folders || !obj.words) throw new Error('단어장 백업 파일이 아니에요.');
    const d = db();
    let nf = 0, nw = 0;
    Object.values(obj.folders).forEach((f) => { if (f && f.id && f.name) { d.folders[f.id] = f; nf++; } });
    Object.values(obj.words).forEach((w) => { if (w && w.id && w.word && d.folders[w.folder]) { d.words[w.id] = w; nw++; } });
    save();
    return { folders: nf, words: nw };
  },
  addSample() {
    const f = this.addFolder({ name: 'N5 기초 단어 (예시)', color: FOLDER_COLORS[0], icon: '🌸' });
    const sub = this.addFolder({ name: '동사', color: FOLDER_COLORS[2], icon: '🔥', parent: f.id });
    const W = [
      [f.id, '水', 'mizu', '물', '水をください。', '물 주세요.'],
      [f.id, '学校', 'gakkou', '학교', '学校へ行きます。', '학교에 갑니다.'],
      [f.id, '先生', 'sensei', '선생님', '山田先生は優しいです。', '야마다 선생님은 상냥해요.'],
      [f.id, '友達', 'tomodachi', '친구', '友達と映画を見ました。', '친구와 영화를 봤어요.'],
      [f.id, '猫', 'neko', '고양이', '猫が好きです。', '고양이를 좋아해요.'],
      [f.id, '本', 'hon', '책', 'この本は面白いです。', '이 책은 재미있어요.'],
      [f.id, '今日', 'kyou', '오늘', '今日は暑いです。', '오늘은 덥습니다.'],
      [f.id, '大きい', 'ookii', '크다', '大きい犬がいます。', '큰 개가 있어요.'],
      [f.id, 'コーヒー', '', '커피', 'コーヒーを飲みます。', '커피를 마십니다.'],
      [f.id, 'ありがとう', '', '고마워', '', ''],
      [sub.id, '食べる', 'taberu', '먹다', '毎朝パンを食べます。', '매일 아침 빵을 먹어요.'],
      [sub.id, '飲む', 'nomu', '마시다', '水を飲む。', '물을 마시다.'],
      [sub.id, '見る', 'miru', '보다', 'テレビを見る。', '텔레비전을 보다.'],
      [sub.id, '行く', 'iku', '가다', '学校へ行く。', '학교에 가다.'],
    ];
    W.forEach(([fid, word, romaji, meaning, example, exampleMeaning]) => {
      const n = normalizeWord({ word, romaji, meaning, example, exampleMeaning });
      if (!n.error) this.addWord(fid, n);
    });
    return f;
  },
};
