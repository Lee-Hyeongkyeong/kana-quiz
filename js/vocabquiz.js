// =========================================================
//  내 단어장 퀴즈 — 기존 퀴즈 엔진과 같은 문제 형식으로 생성
//  config = { source:'vocab', words:[{word,kana,romaji,meaning,example,exampleMeaning,id}], count, seed, idx? }
// =========================================================
import { KANA_BY_CHAR, VOCAB_N5N4, VOCAB_N5N4_K, parseVocab } from './data.js';
import { makeRng, splitCounts, checkReading, splitMorae, generateQuiz } from './quiz.js';
import { kanaToRomaji, kanaToHangul, kataToHira, normReading, normKanaStrict } from './romaji.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ja = (s) => `<span lang="ja">${esc(s)}</span>`;
const hasKanji = (s) => /[㐀-鿿]/.test(s);
const FILLER = [...parseVocab(VOCAB_N5N4), ...parseVocab(VOCAB_N5N4_K)].map((x) => ({ word: x.w, kana: x.w, romaji: kanaToRomaji(x.w), meaning: x.m }));

function charsOf(kana) {
  return [...new Set(splitMorae(kana).map((m) => (KANA_BY_CHAR.has(m) ? m : m[0])).filter((m) => KANA_BY_CHAR.has(m)))];
}
function wordLine(w) {
  const reading = w.kana !== w.word ? ` <span class="rd">(${esc(w.kana)})</span>` : '';
  return `${ja(w.word)}${reading} <span class="rd">[${esc(w.romaji)}]</span> <span class="ko">「${esc(kanaToHangul(w.kana))}」</span> — ${esc(w.meaning)}`;
}
function exampleHtml(w) {
  if (!w.example) return '';
  return `<p class="tip">📝 ${ja(w.example)}${w.exampleMeaning ? `<br><small class="ex-mean">${esc(w.exampleMeaning)}</small>` : ''}</p>`;
}
const explainOf = (w) => () => `<p>${wordLine(w)}</p>${exampleHtml(w)}`;

/** 읽기를 가나로 쓴 답 채점 (히라가나/가타카나 구분 없이, 공백 무시) */
function checkKanaReading(input, w) {
  const u = normKanaStrict(input);
  if (!u) return { ok: false };
  if (u === normKanaStrict(w.kana) || u === normKanaStrict(w.word)) return { ok: true };
  if (normReading(u) === normReading(w.kana)) {
    return { ok: true, note: kataToHira(u) !== kataToHira(normKanaStrict(w.kana)) ? '장음 표기는 조금 달랐지만 정답으로 인정했어요.' : '' };
  }
  return { ok: false };
}

function pickOthers(rng, pool, w, key, n) {
  const seen = new Set([w[key]]);
  const out = [];
  for (const x of [...rng.shuffle(pool), ...rng.shuffle(FILLER)]) {
    if (out.length >= n) break;
    if (!x[key] || seen.has(x[key])) continue;
    seen.add(x[key]); out.push(x);
  }
  return out;
}
function mc(rng, correct, wrongs) {
  const opts = rng.shuffle([{ ...correct, correct: true }, ...wrongs.map((o) => ({ ...o, correct: false }))]);
  return { options: opts, answerIndex: opts.findIndex((o) => o.correct) };
}
const base = (w) => ({ chars: charsOf(w.kana), wordId: w.id || null });

const T = {
  // ---- 객관식 ----
  v_meaning(rng, w, pool) {
    const o = pickOthers(rng, pool, w, 'meaning', 3);
    const { options, answerIndex } = mc(rng, { label: w.meaning }, o.map((x) => ({ label: x.meaning, src: x })));
    return {
      ...base(w), cat: 'mc', type: 'v_meaning', typeLabel: '단어 뜻 고르기', prompt: '이 단어의 뜻은?', display: w.word,
      options, answerIndex, answerText: w.meaning, speakAfter: w.kana,
      explain: (u) => { const p = options[u]; return explainOf(w)() + (p && !p.correct && p.src ? `<p class="wrong-note">'${esc(p.label)}'는 ${ja(p.src.word)} 예요.</p>` : ''); },
    };
  },
  v_word(rng, w, pool) {
    const o = pickOthers(rng, pool, w, 'word', 3);
    const { options, answerIndex } = mc(rng, { label: w.word, ja: true }, o.map((x) => ({ label: x.word, ja: true, src: x })));
    return {
      ...base(w), cat: 'mc', type: 'v_word', typeLabel: '뜻 보고 단어 고르기', prompt: `'${w.meaning}'에 해당하는 단어는?`, display: null,
      options, answerIndex, answerText: w.word, speakAfter: w.kana,
      explain: (u) => { const p = options[u]; return explainOf(w)() + (p && !p.correct && p.src ? `<p class="wrong-note">고른 ${ja(p.src.word)}는 '${esc(p.src.meaning)}'예요.</p>` : ''); },
    };
  },
  v_listen(rng, w, pool) {
    const o = pickOthers(rng, pool, w, 'word', 3);
    const { options, answerIndex } = mc(rng, { label: w.word, ja: true }, o.map((x) => ({ label: x.word, ja: true })));
    return {
      ...base(w), cat: 'mc', type: 'v_listen', typeLabel: '듣고 단어 고르기', prompt: '🔊 들리는 단어를 고르세요', audio: w.kana, autoPlay: true,
      options, answerIndex, answerText: w.word, explain: explainOf(w),
    };
  },
  v_reading(rng, w, pool) {
    if (w.kana === w.word) return null; // 가나 단어는 읽기 문제가 의미 없어요
    const o = pickOthers(rng, pool, w, 'romaji', 3);
    const { options, answerIndex } = mc(rng, { label: w.romaji }, o.map((x) => ({ label: x.romaji })));
    return {
      ...base(w), cat: 'mc', type: 'v_reading', typeLabel: '한자 단어 읽는 법 고르기', prompt: `이 단어는 어떻게 읽을까요? (뜻: ${w.meaning})`, display: w.word,
      options, answerIndex, answerText: `${w.romaji} (${w.kana})`, speakAfter: w.kana, explain: explainOf(w),
    };
  },
  // ---- 주관식 ----
  v_romaji(rng, w) {
    return {
      ...base(w), cat: 'sa', type: 'v_romaji', typeLabel: '단어 읽기 쓰기', prompt: `이 단어를 로마자로 읽어 쓰세요 (뜻: ${w.meaning})`, display: w.word,
      input: { mode: 'text', placeholder: '예) taberu' },
      check: (a) => checkReading(a, w.kana, 'intermediate'), answerText: w.romaji, speakAfter: w.kana,
      hint: `첫 부분: ${w.romaji.slice(0, 2)}…`, explain: explainOf(w),
    };
  },
  v_meaning2kana(rng, w) {
    return {
      ...base(w), cat: 'sa', type: 'v_meaning2kana', typeLabel: '뜻 보고 읽기를 가나로 쓰기', prompt: `'${w.meaning}'을(를) 일본어 가나로 쓰세요`, display: null,
      input: { mode: 'kana', kata: /^[゠-ヿ]+$/.test(w.kana), placeholder: '로마자로 입력하면 가나로 바뀌어요' },
      check: (a) => checkKanaReading(a, w), answerText: w.kana === w.word ? w.word : `${w.kana} (${w.word})`, speakAfter: w.kana,
      hint: `첫 글자는 「${[...w.kana][0]}」, 총 ${[...w.kana].length}글자예요.`, explain: explainOf(w),
    };
  },
  v_listen2kana(rng, w) {
    return {
      ...base(w), cat: 'sa', type: 'v_listen2kana', typeLabel: '단어 받아쓰기', prompt: `🔊 들리는 단어를 가나로 쓰세요 (뜻: ${w.meaning})`, audio: w.kana, autoPlay: true,
      input: { mode: 'kana', kata: /^[゠-ヿ]+$/.test(w.kana), placeholder: '로마자로 입력하면 가나로 바뀌어요' },
      check: (a) => checkKanaReading(a, w), answerText: w.kana, hint: `첫 글자는 「${[...w.kana][0]}」, 총 ${[...w.kana].length}글자예요.`, explain: explainOf(w),
    };
  },
  // ---- 서술형 ----
  v_blank(rng, w) {
    if (!w.example || !w.example.includes(w.word)) return null;
    const blanked = w.example.split(w.word).join('＿＿＿');
    return {
      ...base(w), cat: 'es', type: 'v_blank', typeLabel: '예문 빈칸 채우기',
      prompt: `빈칸에 들어갈 단어의 읽기를 가나로 쓰세요 (힌트: ${w.meaning})${w.exampleMeaning ? ` · 해석: ${w.exampleMeaning}` : ''}`,
      displayHtml: `<span lang="ja" class="sentence">${esc(blanked)}</span>`,
      input: { mode: 'kana', kata: /^[゠-ヿ]+$/.test(w.kana), placeholder: '로마자로 입력하면 가나로 바뀌어요', long: true },
      check: (a) => checkKanaReading(a, w), answerText: w.kana === w.word ? w.word : `${w.kana} (${w.word})`, speakAfter: w.example,
      hint: `첫 글자는 「${[...w.kana][0]}」, 총 ${[...w.kana].length}글자예요.`, explain: explainOf(w),
    };
  },
  v_exampleListen(rng, w) {
    if (!w.example || hasKanji(w.example.replace(w.word, ''))) return null; // 예문의 다른 한자 읽기는 알 수 없어요
    const target = w.example.split(w.word).join(w.kana);
    return {
      ...base(w), cat: 'es', type: 'v_exampleListen', typeLabel: '예문 받아쓰기',
      prompt: `🔊 예문을 듣고 가나로 받아쓰세요${w.exampleMeaning ? ` (뜻: ${w.exampleMeaning})` : ''}`, audio: w.example, autoPlay: true,
      input: { mode: 'kana', kata: false, placeholder: '대문자로 치면 가타카나 · 띄어쓰기·마침표는 채점 안 해요', long: true },
      check: (a) => {
        const u = normKanaStrict(a);
        if (!u) return { ok: false };
        if (u === normKanaStrict(target) || u === normKanaStrict(w.example)) return { ok: true };
        if (normReading(u) === normReading(target)) return { ok: true, note: '읽기는 맞아요! 히라가나/가타카나 표기는 조금 달랐어요.' };
        return { ok: false };
      },
      answerText: target, explain: explainOf(w),
    };
  },
  v_recall(rng, w) {
    return {
      ...base(w), cat: 'es', type: 'v_recall', typeLabel: '뜻 보고 단어 떠올리기',
      prompt: `'${w.meaning}'을(를) 일본어로 어떻게 말할까요? 로마자로 쓰세요`, display: null,
      input: { mode: 'text', placeholder: '예) taberu', long: true },
      check: (a) => checkReading(a, w.kana, 'intermediate'), answerText: `${w.romaji} (${w.word})`, speakAfter: w.kana,
      hint: `첫 부분: ${w.romaji.slice(0, 2)}…, ${[...w.kana].length}글자`, explain: explainOf(w),
    };
  },
};

const PLAN = {
  mc: ['v_meaning', 'v_word', 'v_listen', 'v_reading'],
  sa: ['v_romaji', 'v_meaning2kana', 'v_listen2kana'],
  es: ['v_blank', 'v_exampleListen', 'v_recall'],
};

export function generateVocabQuiz(config) {
  const { count, seed } = config;
  const words = config.words || [];
  if (!words.length) return [];
  const rng = makeRng(seed);
  const counts = splitCounts(count);
  const out = [];
  const usage = new Map(); // 같은 단어·같은 유형 반복 방지
  let wi = 0;
  let order = rng.shuffle(words);
  const nextWord = () => { if (wi >= order.length) { order = rng.shuffle(words); wi = 0; } return order[wi++]; };
  ['mc', 'sa', 'es'].forEach((cat) => {
    let got = 0, guard = 0;
    while (got < counts[cat] && guard++ < counts[cat] * 20) {
      const w = nextWord();
      const types = rng.shuffle(PLAN[cat]);
      let q = null;
      for (const t of types) {
        const key = `${w.word}|${t}`;
        if (usage.has(key) && guard < counts[cat] * 10) continue;
        q = T[t](rng, w, words);
        if (q) { usage.set(key, 1); break; }
      }
      if (q) { out.push(q); got++; }
    }
  });
  out.forEach((q, i) => { q.no = i + 1; });
  if (config.idx && config.idx.length) return config.idx.map((i) => out[i]).filter(Boolean).map((q, i) => ({ ...q, no: i + 1 }));
  return out;
}

/** 가나 퀴즈 / 단어장 퀴즈 공통 진입점 */
export function generateAny(config) {
  return config.words ? generateVocabQuiz(config) : generateQuiz(config);
}

// 결과 공유 링크용 압축
export const packWords = (ws) => ws.map((w) => [w.word, w.kana, w.romaji, w.meaning, w.example || '', w.exampleMeaning || '', w.id || '']);
export const unpackWords = (arr) => (arr || []).map(([word, kana, romaji, meaning, example, exampleMeaning, id]) => ({ word, kana, romaji, meaning, example, exampleMeaning, id }));
