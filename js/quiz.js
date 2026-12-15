// =========================================================
//  퀴즈 생성 & 채점
//  - 같은 seed 로 생성하면 항상 같은 문제 → 공유 링크로 결과 재현
// =========================================================
import {
  KANA, KANA_BY_CHAR, CONFUSABLES, VOCAB_N5N4, VOCAB_N5N4_K, VOCAB_N3N2, VOCAB_N3N2_K, parseVocab,
  SPELLING, MINIMAL_PAIRS, PARTICLES, PHRASES_BEGINNER, SENTENCES_MID, SENTENCES_ADV, ROWS_FOR_WRITE,
} from './data.js';
import {
  hiraToKata, kataToHira, kanaToRomaji, kanaToHangul, normReading, looseReading,
  romajiAnswerToKana, normKanaStrict,
} from './romaji.js';
import { hasStrokes, strokeCount } from './writing.js';
import { STROKES } from './strokes.js';

export const LEVELS = {
  beginner: { label: '초수', emoji: '🌱', desc: '일본어를 처음 시작해요. 기본 46자 위주', detail: '청음 46자 · 글자↔발음 · 간단한 단어 · 인사말' },
  intermediate: { label: '중수', emoji: '🌿', desc: 'JLPT N5~N4 수준', detail: '탁음·요음·촉음·장음 · N5~N4 단어 · 짧은 문장' },
  advanced: { label: '고수', emoji: '🌳', desc: 'JLPT N3~N2 수준', detail: '헷갈리는 글자·표기 · 확장 가타카나 · 긴 문장 받아쓰기' },
};
export const CAT_LABEL = { mc: '객관식', sa: '주관식', es: '서술형' };
export const SCRIPT_LABEL = { hira: '히라가나', kata: '가타카나', both: '히라가나+가타카나' };
export const COUNTS = [10, 15, 20, 25, 30];

// ---------- 난수 ----------
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng = {
    next,
    int: (n) => Math.floor(next() * n),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    shuffle: (arr) => {
      const a2 = arr.slice();
      for (let i = a2.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a2[i], a2[j]] = [a2[j], a2[i]]; }
      return a2;
    },
  };
  return rng;
}

// ---------- 유틸 ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ja = (s) => `<span lang="ja">${esc(s)}</span>`;
const isKataWord = (w) => /[ァ-ヺ]/.test(w);
const dedupeBy = (arr, f) => { const seen = new Set(); return arr.filter((x) => { const k = f(x); if (seen.has(k)) return false; seen.add(k); return true; }); };
const uniq = (arr) => [...new Set(arr)];

export function splitMorae(w) {
  const out = [];
  for (const c of w) {
    if (/[ゃゅょぁぃぅぇぉャュョァィゥェォ]/.test(c) && out.length) out[out.length - 1] += c;
    else out.push(c);
  }
  return out;
}

/** 단어에 들어있는 글자 (통계용) */
function charsOf(w) {
  return uniq(splitMorae(w).map((m) => (KANA_BY_CHAR.has(m) ? m : m[0])).filter((m) => KANA_BY_CHAR.has(m)));
}

export function readingLine(w, m) {
  const r = kanaToRomaji(w);
  return `${ja(w)} <span class="rd">[${esc(r)}]</span> <span class="ko">「${esc(kanaToHangul(w))}」</span>${m ? ` — ${esc(m)}` : ''}`;
}

/** 단어의 특징을 찾아 해설로 */
export function wordNotes(w) {
  const notes = [];
  const h = kataToHira(w);
  if (/[っ]/.test(h)) notes.push('작은 っ/ッ(촉음)는 다음 자음 앞에서 한 박자 멈췄다가 발음해요. 예) きって → 킷-테');
  if (/ー/.test(w)) notes.push('ー(장음 부호)는 앞 모음을 한 박자 길게 늘여요. 가타카나에서 주로 써요.');
  if (/(おう|こう|そう|とう|のう|ほう|もう|よう|ろう|ごう|ぞう|どう|ぼう|ぽう|ょう|ゅう|くう|すう|ふう|ぶう|ゆう|るう|ぐう|ずう|つう|ぬう|むう|うう|せい|けい|てい|ねい|へい|めい|れい|げい|ぜい|でい|べい|ぺい|えい)/.test(h)) {
    notes.push('う·い가 앞 모음을 길게 늘이는 장음으로 쓰였어요. 예) せんせい → 센세-, がっこう → 각코-');
  }
  if (/[ゃゅょ]/.test(h)) notes.push('작은 ゃ·ゅ·ょ(요음)는 앞 글자와 합쳐 한 박자로 읽어요. 예) きょう → 쿄-');
  if (/[ァィゥェォ]/.test(w)) notes.push('작은 ァ·ィ·ゥ·ェ·ォ는 외래어 소리를 표현해요. 예) ティ = ti, ファ = fa');
  if (/ん[まみむめもばびぶべぼぱぴぷぺぽ]/.test(h)) notes.push('ん 뒤에 ま·ば·ぱ행이 오면 ㅁ 받침처럼 소리 나요. 예) さんぽ → 삼포');
  else if (/ん[かきくけこがぎぐげご]/.test(h)) notes.push('ん 뒤에 か·が행이 오면 ㅇ 받침처럼 소리 나요. 예) てんき → 텡키');
  return notes;
}
const notesHtml = (w) => { const n = wordNotes(w); return n.length ? `<ul class="notes">${n.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''; };

function charLine(e, disp) {
  return `${ja(disp)} = <b>${esc(e.r)}</b> <span class="ko">[${esc(e.ko)}]</span>`;
}
function tipOf(e, disp) {
  const t = disp === e.k ? e.tipK : e.tipH;
  return t ? `<p class="tip">💡 ${esc(t)}</p>` : '';
}

// ---------- 풀 (레벨·글자 종류별 출제 범위) ----------
const BASIC = KANA.filter((e) => e.group === 'basic');
const DAKU = KANA.filter((e) => e.group === 'dakuten' || e.group === 'handakuten');
const YOON = KANA.filter((e) => e.group === 'yoon');
const EXTD = KANA.filter((e) => e.group === 'extended');
const BASIC_H_SET = new Set(BASIC.map((e) => e.h));
const BASIC_K_SET = new Set(BASIC.map((e) => e.k));
const isBasicOnly = (w) => [...w].every((c) => BASIC_H_SET.has(c) || BASIC_K_SET.has(c));
// v1.6: 초수는 아직 기본 글자만 배웠으니 탁음·요음·촉음·장음이 섞인 말은 보기(오답 보기 포함)에도 나오지 않게 해요
const strictBeginner = (ctx) => ctx.level === 'beginner' && (ctx.gen ?? GEN) >= 3;
// 기본 글자로 쓰지만 장음(おう)·조사 は(wa) 같은 읽기 규칙이 필요한 인사말도 초수에서는 빼요
const BEGINNER_PHRASE_SKIP = new Set(['おはよう', 'さようなら', 'こんにち{は}']);
function phrasePool(ctx) {
  const list = PHRASES_BEGINNER.filter((x) => !ctx.used.has(x.s));
  if (!strictBeginner(ctx)) return list;
  return list.filter((x) => !BEGINNER_PHRASE_SKIP.has(x.s) && isBasicOnly(sentenceInfo(x.s).orth));
}

const ROWS_H = ['あいうえお', 'かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの', 'はひふへほ', 'まみむめも', 'やゆよ', 'らりるれろ', 'わ', 'がぎぐげご', 'ざじずぜぞ', 'だぢづでど', 'ばびぶべぼ', 'ぱぴぷぺぽ'];
const DAKU_PAIRS = { か: 'が', き: 'ぎ', く: 'ぐ', け: 'げ', こ: 'ご', さ: 'ざ', し: 'じ', す: 'ず', せ: 'ぜ', そ: 'ぞ', た: 'だ', ち: 'ぢ', つ: 'づ', て: 'で', と: 'ど', は: 'ば', ひ: 'び', ふ: 'ぶ', へ: 'べ', ほ: 'ぼ' };
Object.entries({ ...DAKU_PAIRS }).forEach(([a, b]) => { DAKU_PAIRS[b] = a; });

const allEx = (list, key) => list.flatMap((e) => e[key]);
const onlyChars = (set) => (x) => [...x.w].every((c) => set.has(c));

let POOL_CACHE = {};
function wordPool(level) {
  if (POOL_CACHE[level]) return POOL_CACHE[level];
  let hira, kata;
  if (level === 'beginner') {
    hira = allEx(BASIC, 'exH').filter(onlyChars(BASIC_H_SET)).filter((x) => x.w.length >= 2 && x.w.length <= 4);
    kata = allEx(BASIC, 'exK').filter(onlyChars(BASIC_K_SET)).filter((x) => x.w.length >= 2);
  } else if (level === 'intermediate') {
    hira = [...parseVocab(VOCAB_N5N4), ...allEx(DAKU, 'exH'), ...allEx(YOON, 'exH')];
    kata = [...parseVocab(VOCAB_N5N4_K), ...allEx(BASIC, 'exK'), ...allEx(DAKU, 'exK')];
  } else {
    hira = parseVocab(VOCAB_N3N2);
    kata = [...parseVocab(VOCAB_N3N2_K), ...allEx(EXTD, 'exK')];
  }
  hira = dedupeBy(hira.filter((x) => !/[ァ-ヺ]/.test(x.w) && !x.w.includes('を')), (x) => x.w);
  kata = dedupeBy(kata.filter((x) => isKataWord(x.w)), (x) => x.w);
  POOL_CACHE[level] = { hira, kata };
  return POOL_CACHE[level];
}

function charPool(level) {
  if (level === 'beginner') return BASIC.filter((e) => e.h !== 'を');
  if (level === 'intermediate') return [...DAKU, ...DAKU, ...YOON, ...YOON, ...BASIC].filter((e) => e.h !== 'ぢ' && e.h !== 'づ');
  return [...YOON, ...DAKU, ...EXTD, ...EXTD];
}

function pickScript(rng, script, entry) {
  if (!entry.h) return entry.k;
  if (script === 'hira') return entry.h;
  if (script === 'kata') return entry.k;
  return rng.next() < 0.5 ? entry.h : entry.k;
}

function pickWord(ctx, filter = () => true) {
  const { rng, script, level, used } = ctx;
  const p = wordPool(level);
  let list;
  if (script === 'hira') list = p.hira;
  else if (script === 'kata') list = p.kata;
  else list = rng.next() < 0.5 ? p.hira : p.kata;
  list = list.filter((x) => !used.has(x.w) && filter(x));
  if (!list.length) return null;
  const x = rng.pick(list);
  used.add(x.w);
  return x;
}

// ---------- 오답 보기 만들기 ----------
function sameSoundGroup(e) { return e.r; }

function distractorEntries(rng, entry, pool, n, disp) {
  const isK = disp === entry.k;
  const confus = CONFUSABLES.filter((g) => g.set.includes(disp)).flatMap((g) => g.set).filter((c) => c !== disp).map((c) => KANA_BY_CHAR.get(c));
  const sameRow = pool.filter((e) => e.group === entry.group && e.row === entry.row && e !== entry);
  const cands = rng.shuffle([...confus, ...rng.shuffle(sameRow).slice(0, 2), ...rng.shuffle(pool).slice(0, 12)]);
  const out = [];
  const seenR = new Set([sameSoundGroup(entry)]);
  for (const c of cands) {
    if (!c || out.length >= n) continue;
    if (isK ? !c.k : !c.h) continue;
    if (seenR.has(c.r)) continue;
    if (c.h === 'ぢ' || c.h === 'づ' || c.h === 'を') continue;
    seenR.add(c.r); out.push(c);
  }
  return out;
}

/** 단어의 한 박자를 비슷한 글자로 바꿔 '그럴듯한 오답' 만들기 */
function mutateWord(rng, w) {
  const kata = isKataWord(w);
  const morae = splitMorae(kataToHira(w));
  const tries = [];
  for (let t = 0; t < 12; t++) {
    const m = morae.slice();
    const i = rng.int(m.length);
    const cur = m[i];
    const mode = rng.int(5);
    if (cur === 'っ' && mode < 3) { m.splice(i, 1); }
    else if (cur === 'ー' || (i > 0 && /^[あいうえお]$/.test(cur) && mode < 2)) { m.splice(i, 1); }
    else if (cur.length === 2) {
      // 요음: 작은 글자 바꾸기 / 크게 쓰기
      const big = { ゃ: 'や', ゅ: 'ゆ', ょ: 'よ' }[cur[1]];
      if (!big) continue;
      if (mode === 0) m[i] = cur[0] + big;
      else m[i] = cur[0] + rng.pick(['ゃ', 'ゅ', 'ょ'].filter((x) => x !== cur[1]));
    } else if (mode === 0 && DAKU_PAIRS[cur]) { m[i] = DAKU_PAIRS[cur]; }
    else if (mode === 1) {
      const g = CONFUSABLES.find((gr) => gr.set.includes(kata ? hiraToKata(cur) : cur));
      if (g) m[i] = kataToHira(rng.pick(g.set.filter((c) => c !== (kata ? hiraToKata(cur) : cur))));
      else continue;
    } else if (mode === 2 && i < m.length - 1 && /[かきくけこさしすせそたちつてとぱぴぷぺぽ]/.test(m[i + 1]?.[0] || '') && cur !== 'っ') {
      m.splice(i + 1, 0, 'っ');
    } else {
      const row = ROWS_H.find((r) => r.includes(cur));
      if (!row) continue;
      const others = [...row].filter((c) => c !== cur && c !== 'ぢ' && c !== 'づ');
      if (!others.length) continue;
      m[i] = rng.pick(others);
    }
    let res = m.join('');
    if (kata) res = hiraToKata(res);
    if (res !== w && res.length) tries.push(res);
    if (tries.length > 6) break;
  }
  return tries;
}

function wordDistractors(rng, w, n, mapper = (x) => x, allow = () => true) {
  const out = [];
  const seen = new Set([mapper(w)]);
  let guard = 0;
  while (out.length < n && guard++ < 10) {
    for (const v of mutateWord(rng, w)) {
      const k = mapper(v);
      if (!seen.has(k) && allow(v)) { seen.add(k); out.push(v); }
      if (out.length >= n) break;
    }
  }
  return out;
}

function mcOptions(rng, correct, wrongs) {
  const opts = rng.shuffle([{ ...correct, correct: true }, ...wrongs.map((w) => ({ ...w, correct: false }))]);
  return { options: opts, answerIndex: opts.findIndex((o) => o.correct) };
}

// ---------- 채점 ----------
const HANGUL_ALT = { つ: ['쓰', '쯔', '츠'], ツ: ['쓰', '쯔', '츠'], ち: ['찌'], チ: ['찌'], ん: ['은', 'ㄴ', 'ㅇ', 'ㅁ', '음', '응', '엔', '느'], ン: ['은', 'ㄴ', 'ㅇ', 'ㅁ', '음', '응', '엔', '느'], を: ['워'], づ: ['쯔'], ふ: ['푸'], フ: ['푸'] };

function checkCharSound(e, disp, input) {
  const a = (input || '').trim().toLowerCase().replace(/\s/g, '');
  if (!a) return { ok: false };
  const rs = [e.r, ...e.rAlt];
  if (e.r === 'n') rs.push('nn', "n'");
  if (e.r === 'shi') rs.push('si'); if (e.r === 'chi') rs.push('ti'); if (e.r === 'tsu') rs.push('tu'); if (e.r === 'fu') rs.push('hu');
  if (e.r === 'ji') rs.push('zi'); if (e.r === 'sha') rs.push('sya'); if (e.r === 'shu') rs.push('syu'); if (e.r === 'sho') rs.push('syo');
  if (e.r === 'cha') rs.push('tya'); if (e.r === 'chu') rs.push('tyu'); if (e.r === 'cho') rs.push('tyo');
  if (e.r === 'ja') rs.push('zya', 'jya'); if (e.r === 'ju') rs.push('zyu', 'jyu'); if (e.r === 'jo') rs.push('zyo', 'jyo');
  if (rs.includes(a)) {
    const note = a !== e.r && !e.rAlt.includes(a) ? `정답이에요! 보통은 헵번식 '${e.r}'로 많이 써요.` : '';
    return { ok: true, note };
  }
  const hs = [e.ko, ...(HANGUL_ALT[disp] || [])];
  if (hs.includes(a)) return { ok: true };
  if (/[가-힣]/.test(a)) return { ok: false, note: `한글로는 '${e.ko}'에 가까워요.` };
  return { ok: false };
}

/** 읽기(로마자) 채점. target = 발음대로의 가나, orth = 표기 (조사 실수 감지용) */
export function checkReading(input, target, level, orth) {
  const raw = (input || '').trim();
  if (!raw) return { ok: false };
  if (/[ぁ-ー]/.test(raw)) {
    if (normReading(raw) === normReading(target)) return { ok: true, note: '가나로 써도 정답으로 인정했어요. 다음엔 로마자로도 연습해 봐요!' };
    return { ok: false, note: '이 문제는 로마자로 읽는 법을 적는 문제예요.' };
  }
  const uk = romajiAnswerToKana(raw);
  if (normReading(uk) === normReading(target)) return { ok: true };
  // 로마자 그대로 비교 (ti/di 같은 외래어 표기)
  const rawR = raw.toLowerCase().replace(/[āâ]/g, 'aa').replace(/[īî]/g, 'ii').replace(/[ūû]/g, 'uu').replace(/[ēê]/g, 'ee').replace(/[ōô]/g, 'ou')
    .replace(/([aeiou])-/g, '$1$1').replace(/[^a-z]/g, '');
  const tR = kanaToRomaji(normReading(target)).replace(/[^a-z]/g, '');
  if (rawR === tR) return { ok: true };
  if (orth && normReading(uk) === normReading(orth) && orth !== target) {
    return { ok: false, note: '조사 は는 wa, へ는 e, を는 o로 읽어요!' };
  }
  if (looseReading(uk) === looseReading(target)) {
    if (level === 'advanced') return { ok: false, note: '장음(길게 읽는 소리)이나 짧은 소리 표기가 달라요. 고수 레벨은 정확한 장음까지 채점해요.' };
    return { ok: true, note: '장음(길게 읽는 소리) 표기는 조금 달랐지만 정답으로 인정했어요.' };
  }
  return { ok: false };
}

const SMALL_KANA = 'ぁぃぅぇぉゃゅょっゎァィゥェォャュョッヮ';
const LARGE_KANA = 'あいうえおやゆよつわアイウエオヤユヨツワ';
const toLargeKana = (str) => [...str].map((c) => { const i = SMALL_KANA.indexOf(c); return i >= 0 ? LARGE_KANA[i] : c; }).join('');
const hasSmallKana = (str) => [...str].some((c) => SMALL_KANA.includes(c));

/** 가나 쓰기 채점 */
export function checkKana(input, expected, { phonetic, allowPhonetic = false } = {}) {
  const u = normKanaStrict(input);
  const e = normKanaStrict(expected);
  if (!u) return { ok: false };
  if (u === e) return { ok: true };
  // 작은 글자(ぃ)와 보통 글자(い) 혼동
  if (toLargeKana(u) === toLargeKana(e)) {
    if (!hasSmallKana(e)) return { ok: true, note: `작은 글자(${[...u].filter((c) => SMALL_KANA.includes(c)).join('')})로 입력했지만 정답으로 인정했어요. 정확한 표기는 보통 크기 「${e}」예요.` };
    return { ok: false, note: '글자 크기가 달라요. ゃ·ゅ·ょ·っ 같은 작은 글자와 보통 크기 글자는 소리와 뜻이 달라져요.' };
  }
  if (phonetic && u === normKanaStrict(phonetic)) {
    return allowPhonetic
      ? { ok: true, note: '소리는 맞아요! 다만 조사는 は(wa)·へ(e)·を(o)로 써요.' }
      : { ok: false, note: '소리는 맞지만, 조사는 は(wa)·へ(e)·を(o)로 써야 해요.' };
  }
  if (kataToHira(u) === kataToHira(e)) return { ok: false, note: '읽기는 맞지만 글자 종류(히라가나/가타카나)가 달라요.' };
  if (normReading(u) === normReading(e)) return { ok: false, note: '가타카나 장음은 모음을 쓰지 않고 ー(장음 부호)로 표기해요.' };
  if (u.replace(/[っッ]/g, '') === e.replace(/[っッ]/g, '')) return { ok: false, note: '작은 っ/ッ(촉음)를 확인해 보세요.' };
  return { ok: false };
}

// ---------- 문장 처리 ----------
const PARTICLE_READ = { は: 'わ', へ: 'え', を: 'お' };
const PARTICLE_ROMA = { は: 'wa', へ: 'e', を: 'o' };
export function sentenceInfo(s) {
  const orth = s.replace(/[{}]/g, '');
  const phon = s.replace(/\{(.)\}/g, (_, p) => PARTICLE_READ[p] || p);
  // 로마자 (가타카나 부분은 대문자)
  const tokens = s.split(/(\{.\}|\s+|[。、？！])/).filter((t) => t !== '');
  const romaji = tokens.map((t) => {
    if (/^\{.\}$/.test(t)) return ` ${PARTICLE_ROMA[t[1]]}`;
    if (/^\s+$/.test(t)) return ' ';
    if (/^[。、？！]$/.test(t)) return t === '。' ? '.' : t === '、' ? ',' : t === '？' ? '?' : '!';
    return splitScriptRuns(t).map(([run, kata]) => (kata ? kanaToRomaji(run).toUpperCase() : kanaToRomaji(run))).join('');
  }).join('').replace(/\s+/g, ' ').replace(/ ([.,?!])/g, '$1').trim();
  return { orth, phon, romaji };
}
function splitScriptRuns(t) {
  const runs = [];
  for (const c of t) {
    const k = /[ァ-ヺ]/.test(c) || (c === 'ー' && runs.length && runs[runs.length - 1][1]);
    if (runs.length && runs[runs.length - 1][1] === !!k) runs[runs.length - 1][0] += c;
    else runs.push([c, !!k]);
  }
  return runs;
}
const prettySentence = (s) => s.replace(/\{(.)\}/g, '<u>$1</u>');

function hintOf(ans) {
  const s = normKanaStrict(ans);
  const first = [...s][0] || '';
  return `첫 글자는 「${first}」, 총 ${[...s].length}글자예요.`;
}
function romajiHint(r) {
  const words = r.split(' ');
  return `첫 부분: ${words[0].slice(0, 2)}… (${words.length}단어)`;
}

// =========================================================
//  문제 유형들
// =========================================================
const T = {};

// ---- 객관식 ----
T.char2sound = (ctx) => {
  const { rng, script, level, used } = ctx;
  const pool = charPool(level).filter((e) => (script === 'hira' ? e.h : true));
  const e = rng.pick(pool.filter((x) => !used.has(x.r)));
  if (!e) return null;
  used.add(e.r);
  const disp = pickScript(rng, script, e);
  const ds = distractorEntries(rng, e, pool, 3, disp);
  const { options, answerIndex } = mcOptions(rng, { label: e.r, sub: e.ko }, ds.map((d) => ({ label: d.r, sub: d.ko })));
  return {
    cat: 'mc', type: 'char2sound', typeLabel: '글자 보고 발음 고르기',
    prompt: '이 글자는 어떻게 읽을까요?', display: disp, audio: null, options, answerIndex,
    answerText: `${e.r} [${e.ko}]`, chars: [disp], speakAfter: disp,
    explain: (u) => {
      let h = `<p>${charLine(e, disp)}</p>${tipOf(e, disp)}`;
      const picked = options[u];
      if (picked && !picked.correct) {
        const pe = ds.find((d) => d.r === picked.label);
        if (pe) h += `<p class="wrong-note">고른 '${esc(picked.label)}'는 ${ja(pickSame(pe, disp))} 이에요.</p>`;
      }
      return h;
    },
  };
};
const pickSame = (entry, disp) => (KANA_BY_CHAR.get(disp)?.k === disp && entry.k ? entry.k : entry.h || entry.k);

T.sound2char = (ctx) => {
  const { rng, script, level, used } = ctx;
  const pool = charPool(level).filter((e) => (script === 'hira' ? e.h : true));
  const e = rng.pick(pool.filter((x) => !used.has(x.r)));
  if (!e) return null;
  used.add(e.r);
  const disp = pickScript(rng, script, e);
  const ds = distractorEntries(rng, e, pool, 3, disp);
  const same = (d) => (disp === e.k ? d.k : d.h);
  const { options, answerIndex } = mcOptions(rng, { label: disp, ja: true }, ds.map((d) => ({ label: same(d), ja: true })));
  return {
    cat: 'mc', type: 'sound2char', typeLabel: '발음 보고 글자 고르기',
    prompt: `'${e.r}' [${e.ko}] 로 읽는 ${disp === e.k ? '가타카나' : '히라가나'}는?`, display: null, options, answerIndex,
    answerText: disp, chars: [disp], speakAfter: disp,
    explain: (u) => {
      let h = `<p>${charLine(e, disp)}</p>${tipOf(e, disp)}`;
      const picked = options[u];
      if (picked && !picked.correct) {
        const pe = KANA_BY_CHAR.get(picked.label);
        if (pe) h += `<p class="wrong-note">고른 ${ja(picked.label)}는 '${esc(pe.r)}' [${esc(pe.ko)}] 예요.</p>`;
      }
      return h;
    },
  };
};

T.listen2char = (ctx) => {
  const q = T.sound2char(ctx);
  if (!q) return null;
  return {
    ...q, type: 'listen2char', typeLabel: '발음 듣고 글자 고르기',
    prompt: '🔊 들리는 글자를 고르세요', audio: q.answerText, autoPlay: true, speakAfter: null,
  };
};

T.hira2kata = (ctx) => {
  const { rng, level, used } = ctx;
  const pool = charPool(level).filter((e) => e.h);
  const e = rng.pick(pool.filter((x) => !used.has('hk' + x.r)));
  if (!e) return null;
  used.add('hk' + e.r);
  const toKata = rng.next() < 0.6;
  const disp = toKata ? e.h : e.k;
  const target = toKata ? e.k : e.h;
  const ds = distractorEntries(rng, e, pool, 3, target);
  const { options, answerIndex } = mcOptions(rng, { label: target, ja: true }, ds.map((d) => ({ label: toKata ? d.k : d.h, ja: true })));
  return {
    cat: 'mc', type: 'hira2kata', typeLabel: toKata ? '히라가나 → 가타카나 짝 찾기' : '가타카나 → 히라가나 짝 찾기',
    prompt: `같은 소리의 ${toKata ? '가타카나' : '히라가나'}를 고르세요`, display: disp, options, answerIndex,
    answerText: target, chars: [e.h, e.k], speakAfter: disp,
    explain: () => `<p>${ja(e.h)} 와 ${ja(e.k)} 는 둘 다 <b>${esc(e.r)}</b> <span class="ko">[${esc(e.ko)}]</span> 예요.</p>${e.ok ? `<p class="tip">📜 ${ja(e.h)}는 「${ja(e.oh)}」의 흘림체, ${ja(e.k)}는 「${ja(e.ok)}」의 일부에서 왔어요.</p>` : ''}`,
  };
};

T.word2reading = (ctx) => {
  const { rng } = ctx;
  const x = pickWord(ctx, (v) => splitMorae(v.w).length >= 2);
  if (!x) return null;
  const r = kanaToRomaji(x.w);
  const ws = wordDistractors(rng, x.w, 3, (v) => kanaToRomaji(v), strictBeginner(ctx) ? isBasicOnly : undefined);
  if (ws.length < 3) return null;
  const { options, answerIndex } = mcOptions(rng, { label: r }, ws.map((v) => ({ label: kanaToRomaji(v), src: v })));
  return {
    cat: 'mc', type: 'word2reading', typeLabel: '단어 읽는 법 고르기',
    prompt: '이 단어는 어떻게 읽을까요?', display: x.w, options, answerIndex,
    answerText: r, chars: charsOf(x.w), speakAfter: x.w,
    explain: (u) => {
      let h = `<p>${readingLine(x.w, x.m)}</p>${notesHtml(x.w)}`;
      const p = options[u];
      if (p && !p.correct && p.src) h += `<p class="wrong-note">고른 '${esc(p.label)}'는 ${ja(p.src)} 로 써야 해요.</p>`;
      return h;
    },
  };
};

T.listen2word = (ctx) => {
  const { rng } = ctx;
  const x = pickWord(ctx, (v) => splitMorae(v.w).length >= 2);
  if (!x) return null;
  const ws = wordDistractors(rng, x.w, 3, undefined, strictBeginner(ctx) ? isBasicOnly : undefined);
  if (ws.length < 3) return null;
  const { options, answerIndex } = mcOptions(rng, { label: x.w, ja: true }, ws.map((v) => ({ label: v, ja: true })));
  return {
    cat: 'mc', type: 'listen2word', typeLabel: '단어 듣고 표기 고르기',
    prompt: '🔊 들리는 단어를 바르게 쓴 것은?', audio: x.w, autoPlay: true, options, answerIndex,
    answerText: x.w, chars: charsOf(x.w),
    explain: () => `<p>${readingLine(x.w, x.m)}</p>${notesHtml(x.w)}`,
  };
};

T.wordMeaning = (ctx) => {
  const { rng, level, script } = ctx;
  const x = pickWord(ctx);
  if (!x) return null;
  const p = wordPool(level);
  const others = rng.shuffle([...p.hira, ...p.kata]).filter((v) => v.m !== x.m && v.w !== x.w);
  const wrong = dedupeBy(others, (v) => v.m).slice(0, 3);
  const { options, answerIndex } = mcOptions(rng, { label: x.m }, wrong.map((v) => ({ label: v.m, src: v.w })));
  return {
    cat: 'mc', type: 'wordMeaning', typeLabel: '단어 뜻 고르기',
    prompt: '이 단어의 뜻은?', display: x.w, options, answerIndex,
    answerText: x.m, chars: charsOf(x.w), speakAfter: x.w,
    explain: (u) => {
      let h = `<p>${readingLine(x.w, x.m)}</p>`;
      const o = options[u];
      if (o && !o.correct && o.src) h += `<p class="wrong-note">'${esc(o.label)}'는 ${readingLine(o.src)} 예요.</p>`;
      return h + notesHtml(x.w);
    },
    _script: script,
  };
};

T.spelling = (ctx) => {
  const { rng, used, level, script } = ctx;
  let pool = SPELLING.filter((s) => !used.has(s.w));
  if (level === 'intermediate') pool = pool.filter((s) => ['きって', 'がっこう', 'せんせい', 'えいが', 'いもうと', 'コーヒー', 'ベッド', 'びょういん', 'とけい', 'シャツ'].includes(s.w));
  if (script === 'hira') pool = pool.filter((s) => !isKataWord(s.w));
  if (script === 'kata') pool = pool.filter((s) => isKataWord(s.w)).concat(pool.filter((s) => !isKataWord(s.w)).slice(0, 2));
  const s = rng.pick(pool);
  if (!s) return null;
  used.add(s.w);
  const { options, answerIndex } = mcOptions(rng, { label: s.w, ja: true }, s.wrong.map((w) => ({ label: w, ja: true })));
  return {
    cat: 'mc', type: 'spelling', typeLabel: '올바른 표기 고르기',
    prompt: `'${s.m}'의 올바른 표기는?`, display: null, audio: s.w, options, answerIndex,
    answerText: s.w, chars: charsOf(s.w),
    explain: () => `<p>${readingLine(s.w, s.m)}</p><p class="tip">💡 ${esc(s.note)}</p>`,
  };
};

T.confusable = (ctx) => {
  const { rng, used, script } = ctx;
  let groups = CONFUSABLES;
  if (script === 'hira') groups = groups.filter((g) => !isKataWord(g.set[0]));
  if (script === 'kata') groups = groups.filter((g) => isKataWord(g.set[0]));
  const g = rng.pick(groups.filter((x) => !used.has(x.note)));
  if (!g) return null;
  used.add(g.note);
  const target = rng.pick(g.set);
  const e = KANA_BY_CHAR.get(target);
  const kata = isKataWord(target);
  const fillers = rng.shuffle(CONFUSABLES.filter((x) => x !== g && isKataWord(x.set[0]) === kata).flatMap((x) => x.set))
    .filter((c) => !g.set.includes(c) && KANA_BY_CHAR.get(c).r !== e.r);
  const wrongs = uniq([...g.set.filter((c) => c !== target), ...fillers]).slice(0, 3);
  const { options, answerIndex } = mcOptions(rng, { label: target, ja: true }, wrongs.map((w) => ({ label: w, ja: true })));
  return {
    cat: 'mc', type: 'confusable', typeLabel: '헷갈리는 글자 구별',
    prompt: `'${e.r}' [${e.ko}] 에 해당하는 글자는?`, display: null, options, answerIndex,
    answerText: target, chars: g.set,
    explain: () => `<p>${g.set.map((c) => `${ja(c)}=${esc(KANA_BY_CHAR.get(c).r)}`).join(' · ')}</p><p class="tip">💡 ${esc(g.note)}</p>`,
  };
};

T.minimal = (ctx) => {
  const { rng, used } = ctx;
  const pair = rng.pick(MINIMAL_PAIRS.filter((p) => !used.has(p[0])));
  if (!pair) return null;
  used.add(pair[0]);
  const [a, b] = pair.map((s) => { const [w, m] = s.split(':'); return { w, m }; });
  const [t, o] = rng.next() < 0.5 ? [a, b] : [b, a];
  const extra = wordDistractors(rng, t.w, 4).filter((v) => v !== o.w).slice(0, 2);
  const { options, answerIndex } = mcOptions(rng, { label: t.w, ja: true }, [{ label: o.w, ja: true }, ...extra.map((v) => ({ label: v, ja: true }))]);
  return {
    cat: 'mc', type: 'minimal', typeLabel: '비슷한 소리 구별 (듣기)',
    prompt: '🔊 잘 듣고 들리는 단어를 고르세요', audio: t.w, autoPlay: true, options, answerIndex,
    answerText: `${t.w} (${t.m})`, chars: charsOf(t.w),
    explain: () => `<p>${readingLine(t.w, t.m)}</p><p>${readingLine(o.w, o.m)}</p><p class="tip">💡 장음·촉음·요음 하나로 뜻이 완전히 달라져요. 박자(음절 수)를 세며 들어 보세요.</p>`,
  };
};

T.particle = (ctx) => {
  const { rng, used } = ctx;
  const p = rng.pick(PARTICLES.filter((x) => !used.has(x.s)));
  if (!p) return null;
  used.add(p.s);
  const wrongMap = { は: ['ha', 'ba', 'e'], へ: ['he', 'be', 'wa'], を: ['wo', 'wa', 'e'] };
  // を는 'wo'로 발음하는 사람도 있지만 표준 발음은 'o'
  const wrongs = p.p === 'を' ? ['wa', 'e', 'no'] : wrongMap[p.p];
  const { options, answerIndex } = mcOptions(rng, { label: p.read }, wrongs.map((w) => ({ label: w })));
  const info = sentenceInfo(p.s);
  return {
    cat: 'mc', type: 'particle', typeLabel: '조사 읽기',
    prompt: `밑줄 친 조사 「${p.p}」는 어떻게 읽을까요? (${p.m})`, displayHtml: `<span lang="ja">${prettySentence(p.s)}</span>`,
    options, answerIndex, answerText: p.read, chars: [p.p], speakAfter: info.orth,
    explain: () => `<p>${ja(info.orth)}<br><span class="rd">${esc(info.romaji)}</span></p><p class="tip">💡 조사로 쓰일 때 は→wa, へ→e, を→o 로 읽어요. 글자 자체의 소리(ha, he)와 달라요!</p>`,
  };
};

// ---- 주관식 ----
T.sa_char2sound = (ctx) => {
  const { rng, script, level, used } = ctx;
  const pool = charPool(level).filter((e) => (script === 'hira' ? e.h : true));
  const e = rng.pick(pool.filter((x) => !used.has(x.r)));
  if (!e) return null;
  used.add(e.r);
  const disp = pickScript(rng, script, e);
  return {
    cat: 'sa', type: 'sa_char2sound', typeLabel: '글자 발음 쓰기',
    prompt: '이 글자의 발음을 로마자 또는 한글로 쓰세요', display: disp,
    input: { mode: 'text', placeholder: '로마자 또는 한글로 입력하세요' },
    check: (a) => checkCharSound(e, disp, a), answerText: `${e.r} / ${e.ko}`, chars: [disp], speakAfter: disp,
    hint: `${e.r.length}글자 로마자예요. 첫 글자는 '${e.r[0]}'`,
    explain: () => `<p>${charLine(e, disp)}</p>${tipOf(e, disp)}`,
  };
};

T.sa_romaji2char = (ctx) => {
  const { rng, script, level, used } = ctx;
  const pool = charPool(level).filter((e) => (script === 'hira' ? e.h : true));
  const e = rng.pick(pool.filter((x) => !used.has(x.r)));
  if (!e) return null;
  used.add(e.r);
  const disp = pickScript(rng, script, e);
  const kata = disp === e.k;
  return {
    cat: 'sa', type: 'sa_romaji2char', typeLabel: '발음 보고 글자 쓰기',
    prompt: `'${e.r}' [${e.ko}] → ${kata ? '가타카나' : '히라가나'}로 쓰세요`, display: null,
    input: { mode: 'kana', kata, placeholder: `로마자로 치면 ${kata ? '가타카나' : '히라가나'}로 바뀌어요` },
    check: (a) => checkKana(a, disp), answerText: disp, chars: [disp], hint: hintOf(disp),
    explain: () => `<p>${charLine(e, disp)}</p>${tipOf(e, disp)}`,
  };
};

T.sa_listen2char = (ctx) => {
  const q = T.sa_romaji2char(ctx);
  if (!q) return null;
  const kata = q.input.kata;
  return { ...q, type: 'sa_listen2char', typeLabel: '듣고 글자 쓰기', prompt: `🔊 들리는 글자를 ${kata ? '가타카나' : '히라가나'}로 쓰세요`, audio: q.answerText, autoPlay: true };
};

T.sa_word2romaji = (ctx) => {
  const { level } = ctx;
  const x = pickWord(ctx, (v) => splitMorae(v.w).length >= 2);
  if (!x) return null;
  return {
    cat: 'sa', type: 'sa_word2romaji', typeLabel: '단어 읽기 쓰기',
    prompt: '이 단어를 로마자로 읽어 쓰세요', display: x.w,
    input: { mode: 'text', placeholder: '로마자로 입력하세요' },
    check: (a) => checkReading(a, x.w, level), answerText: kanaToRomaji(x.w), chars: charsOf(x.w), speakAfter: x.w,
    hint: romajiHint(kanaToRomaji(x.w)),
    explain: () => `<p>${readingLine(x.w, x.m)}</p>${notesHtml(x.w)}`,
  };
};

T.sa_listen2word = (ctx) => {
  const x = pickWord(ctx, (v) => splitMorae(v.w).length >= 2);
  if (!x) return null;
  const kata = isKataWord(x.w);
  return {
    cat: 'sa', type: 'sa_listen2word', typeLabel: '단어 받아쓰기',
    prompt: `🔊 들리는 단어를 ${kata ? '가타카나' : '히라가나'}로 쓰세요`, audio: x.w, autoPlay: true,
    input: { mode: 'kana', kata, placeholder: '로마자로 입력하면 가나로 바뀌어요' },
    check: (a) => checkKana(a, x.w), answerText: x.w, chars: charsOf(x.w), hint: hintOf(x.w),
    explain: () => `<p>${readingLine(x.w, x.m)}</p>${notesHtml(x.w)}`,
  };
};

T.sa_romaji2word = (ctx) => {
  const x = pickWord(ctx, (v) => splitMorae(v.w).length >= 2);
  if (!x) return null;
  const kata = isKataWord(x.w);
  const r = kanaToRomaji(x.w);
  return {
    cat: 'sa', type: 'sa_romaji2word', typeLabel: '로마자 보고 가나로 쓰기',
    prompt: `'${r}' → ${kata ? '가타카나' : '히라가나'}로 쓰세요`, display: null,
    input: { mode: 'kana', kata, placeholder: '로마자로 입력하면 가나로 바뀌어요' },
    check: (a) => checkKana(a, x.w), answerText: x.w, chars: charsOf(x.w), hint: hintOf(x.w), speakAfter: x.w,
    explain: () => `<p>${readingLine(x.w, x.m)}</p>${notesHtml(x.w)}`,
  };
};

T.sa_loanword = (ctx) => {
  const { rng, level, used } = ctx;
  const list = wordPool(level).kata.filter((v) => !used.has(v.w));
  if (!list.length) return null;
  const x = rng.pick(list);
  used.add(x.w);
  const r = kanaToRomaji(x.w);
  return {
    cat: 'sa', type: 'sa_loanword', typeLabel: '외래어 가타카나로 쓰기',
    prompt: `'${x.m}' → 가타카나로 쓰세요`, displayHtml: `<span class="rd big-rd">${esc(r)}</span>`,
    input: { mode: 'kana', kata: true, placeholder: '로마자로 입력 → 가타카나 (- 는 ー)' },
    check: (a) => checkKana(a, x.w), answerText: x.w, chars: charsOf(x.w), hint: hintOf(x.w), speakAfter: x.w,
    explain: () => `<p>${readingLine(x.w, x.m)}</p>${notesHtml(x.w)}<p class="tip">💡 가타카나의 장음(길게 끄는 소리)은 <b>ー</b>로 써요.</p>`,
  };
};

T.sa_convert = (ctx) => {
  const { rng, level, used } = ctx;
  const p = wordPool(level);
  const toKata = rng.next() < 0.5;
  const list = (toKata ? p.hira : p.kata.filter((v) => !v.w.includes('ー'))).filter((v) => !used.has(v.w));
  if (!list.length) return null;
  const x = rng.pick(list);
  used.add(x.w);
  const target = toKata ? hiraToKata(x.w) : kataToHira(x.w);
  return {
    cat: 'sa', type: 'sa_convert', typeLabel: toKata ? '히라가나 → 가타카나로 바꿔 쓰기' : '가타카나 → 히라가나로 바꿔 쓰기',
    prompt: `이 단어를 ${toKata ? '가타카나' : '히라가나'}로 바꿔 쓰세요`, display: x.w,
    input: { mode: 'kana', kata: toKata, placeholder: '로마자로 입력하면 가나로 바뀌어요' },
    check: (a) => checkKana(a, target), answerText: target, chars: charsOf(x.w), hint: hintOf(target), speakAfter: x.w,
    explain: () => `<p>${ja(x.w)} → ${ja(target)} <span class="rd">[${esc(kanaToRomaji(x.w))}]</span> — ${esc(x.m)}</p><p class="tip">💡 같은 소리라도 히라가나/가타카나 모양이 달라요. 한 글자씩 짝을 맞춰 보세요.</p>`,
  };
};

// ---- 서술형 ----
T.es_phraseRead = (ctx) => {
  const { rng, used, level } = ctx;
  const p = rng.pick(phrasePool(ctx));
  if (!p) return null;
  used.add(p.s);
  const info = sentenceInfo(p.s);
  return {
    cat: 'es', type: 'es_phraseRead', typeLabel: '인사말 읽기',
    prompt: '다음 표현을 로마자로 읽어 쓰세요', display: info.orth,
    input: { mode: 'text', placeholder: '로마자로 입력하세요 (띄어쓰기는 자유)', long: true },
    check: (a) => checkReading(a, info.phon, level, info.orth), answerText: info.romaji, chars: charsOf(info.orth), speakAfter: info.orth,
    hint: romajiHint(info.romaji),
    explain: () => `<p>${readingLine(info.phon, p.m).replace(ja(info.phon), ja(info.orth))}</p>${p.s.includes('{') ? '<p class="tip">💡 こんにちは의 마지막 は는 원래 조사라서 wa로 읽어요.</p>' : ''}${notesHtml(info.orth)}`,
  };
};

T.es_phraseWrite = (ctx) => {
  const { rng, used } = ctx;
  const p = rng.pick(phrasePool(ctx));
  if (!p) return null;
  used.add(p.s);
  const info = sentenceInfo(p.s);
  return {
    cat: 'es', type: 'es_phraseWrite', typeLabel: '인사말 히라가나로 쓰기',
    prompt: `'${info.romaji}' → 히라가나로 쓰세요`, display: null,
    input: { mode: 'kana', kata: false, placeholder: '로마자로 입력하면 히라가나로 바뀌어요', long: true },
    check: (a) => checkKana(a, info.orth, { phonetic: info.phon, allowPhonetic: true }), answerText: info.orth, chars: charsOf(info.orth),
    hint: hintOf(info.orth), speakAfter: info.orth,
    explain: () => `<p>${ja(info.orth)} <span class="rd">[${esc(info.romaji)}]</span> — ${esc(p.m)}</p>${p.s.includes('{') ? '<p class="tip">💡 こんにちは는 소리는 wa지만 は로 써요. (원래 \'오늘은\'이라는 뜻의 조사 は)</p>' : ''}`,
  };
};

T.es_rowWrite = (ctx) => {
  const { rng, used, script } = ctx;
  const row = rng.pick(ROWS_FOR_WRITE.filter((x) => !used.has(x.name)));
  if (!row) return null;
  used.add(row.name);
  const kata = script === 'kata' || (script === 'both' && rng.next() < 0.5);
  const ans = kata ? row.k : row.h;
  return {
    cat: 'es', type: 'es_rowWrite', typeLabel: '오십음도 한 행 쓰기',
    prompt: `${row.name}의 글자를 순서대로 모두 ${kata ? '가타카나' : '히라가나'}로 쓰세요`, displayHtml: `<span class="rd big-rd">${esc(row.r)}</span>`,
    input: { mode: 'kana', kata, placeholder: '로마자로 입력하면 가나로 바뀌어요', long: true },
    check: (a) => {
      const r = checkKana(a, ans);
      if (!r.ok && [...normKanaStrict(a)].filter((c, i) => c === ans[i]).length >= ans.length - 1 && normKanaStrict(a).length === ans.length) r.note = '한 글자만 틀렸어요! 아깝다.';
      return r;
    },
    answerText: ans, chars: [...ans], hint: hintOf(ans), speakAfter: [...ans].join('、'),
    explain: () => `<p>${[...ans].map((c) => `${ja(c)}<small>${esc(KANA_BY_CHAR.get(c).r)}</small>`).join(' ')}</p><p class="tip">💡 일본어 사전도 あいうえお 순서로 되어 있어요. 행 단위로 외우면 편해요.</p>`,
  };
};

T.es_kataDictation = (ctx) => {
  const { rng, used } = ctx;
  const list = wordPool(strictBeginner(ctx) ? 'beginner' : 'intermediate').kata.filter((v) => !used.has(v.w) && splitMorae(v.w).length >= 3 && splitMorae(v.w).length <= 5);
  const x = rng.pick(list);
  if (!x) return null;
  used.add(x.w);
  return {
    cat: 'es', type: 'es_kataDictation', typeLabel: '외래어 받아쓰기',
    prompt: '🔊 외래어를 듣고 가타카나로 쓰세요', audio: x.w, autoPlay: true,
    input: { mode: 'kana', kata: true, placeholder: '로마자 입력 → 가타카나 (- 는 ー)', long: true },
    check: (a) => checkKana(a, x.w), answerText: x.w, chars: charsOf(x.w), hint: hintOf(x.w),
    explain: () => `<p>${readingLine(x.w, x.m)}</p>${notesHtml(x.w)}`,
  };
};

function sentencePool(ctx) {
  let list = ctx.level === 'advanced' ? SENTENCES_ADV : SENTENCES_MID;
  if (ctx.script === 'hira') list = list.filter((s) => !isKataWord(s.s));
  return list.filter((s) => !ctx.used.has(s.s));
}

T.es_sentenceRead = (ctx) => {
  const { rng, used, level } = ctx;
  const p = rng.pick(sentencePool(ctx));
  if (!p) return null;
  used.add(p.s);
  const info = sentenceInfo(p.s);
  return {
    cat: 'es', type: 'es_sentenceRead', typeLabel: '문장 읽기',
    prompt: '다음 문장을 로마자로 읽어 쓰세요', displayHtml: `<span lang="ja" class="sentence">${esc(info.orth)}</span>`,
    input: { mode: 'text', placeholder: '띄어쓰기는 자유롭게', long: true },
    check: (a) => checkReading(a, info.phon, level, info.orth), answerText: info.romaji.toLowerCase(), chars: charsOf(info.orth), speakAfter: info.orth,
    hint: romajiHint(info.romaji.toLowerCase()),
    explain: () => `<p>${ja(info.orth)}<br><span class="rd">${esc(info.romaji.toLowerCase())}</span><br>${esc(p.m)}</p>${p.s.includes('{') ? '<p class="tip">💡 조사 は→wa, へ→e, を→o 로 읽어요.</p>' : ''}${notesHtml(info.orth)}`,
  };
};

T.es_dictation = (ctx) => {
  const { rng, used, level } = ctx;
  const p = rng.pick(sentencePool(ctx));
  if (!p) return null;
  used.add(p.s);
  const info = sentenceInfo(p.s);
  return {
    cat: 'es', type: 'es_dictation', typeLabel: '문장 받아쓰기',
    prompt: '🔊 문장을 듣고 가나로 받아쓰세요', audio: info.orth, autoPlay: true,
    input: { mode: 'kana', kata: false, placeholder: '대문자로 치면 가타카나, 띄어쓰기·마침표는 채점 안 해요', long: true, mixed: true },
    check: (a) => checkKana(a, info.orth, { phonetic: info.phon, allowPhonetic: level !== 'advanced' }), answerText: info.orth, chars: charsOf(info.orth),
    hint: hintOf(info.orth),
    explain: () => `<p>${ja(info.orth)}<br><span class="rd">${esc(info.romaji)}</span><br>${esc(p.m)}</p>${p.s.includes('{') ? '<p class="tip">💡 wa/e/o로 들려도 조사는 は/へ/を로 써요.</p>' : ''}${/[ァ-ヺ]/.test(info.orth) ? '<p class="tip">💡 외래어는 가타카나로 써요.</p>' : ''}`,
  };
};

T.es_sentenceWrite = (ctx) => {
  const { rng, used } = ctx;
  const p = rng.pick(sentencePool(ctx));
  if (!p) return null;
  used.add(p.s);
  const info = sentenceInfo(p.s);
  const hasK = /[ァ-ヺ]/.test(info.orth);
  return {
    cat: 'es', type: 'es_sentenceWrite', typeLabel: '로마자 문장을 가나로 쓰기',
    prompt: `다음 문장을 가나로 쓰세요${hasK ? ' (외래어는 가타카나)' : ''}`, displayHtml: `<span class="rd sentence">${esc(info.romaji)}</span>`,
    input: { mode: 'kana', kata: false, placeholder: '대문자로 치면 가타카나가 돼요', long: true, mixed: true },
    check: (a) => checkKana(a, info.orth, { phonetic: info.phon, allowPhonetic: false }), answerText: info.orth, chars: charsOf(info.orth),
    hint: hintOf(info.orth), speakAfter: info.orth,
    explain: () => `<p>${ja(info.orth)}<br><span class="rd">${esc(info.romaji)}</span><br>${esc(p.m)}</p>${p.s.includes('{') ? '<p class="tip">💡 소리는 wa/e/o 이지만 조사는 は/へ/を로 써요. 글자 고르기에서도 は / へ / を 를 골라요.</p>' : ''}`,
  };
};

// ---- 손글씨로 답하기 ----
// 답은 문자열 'hw:점수:획수:가장 비슷한 글자:경로' 로 저장해요
// (경로 = 획마다 'x,y x,y …' 을 ';' 로 이음, 좌표는 0~109 / v1.4 예전 형식은 '가장 비슷한 글자'가 없어요)
// v1.5: 55점만 넘으면 다른 글자를 써도 정답이 되던 문제 → 70점 이상 + 획수 일치 + 정답 글자가 가장 비슷할 때만 정답
export const HW_PASS = 70;
export function parseHw(a) {
  if (typeof a !== 'string' || !a.startsWith('hw:')) return null;
  const parts = a.split(':');
  const legacy = parts.length < 5;
  const [, sc, got] = parts;
  const best = legacy ? '' : parts[3];
  const path = (legacy ? parts[3] : parts[4]) || '';
  const strokes = path ? path.split(';').map((st) => st.split(' ').map((p) => p.split(',').map(Number))) : [];
  return { score: +sc || 0, got: +got || 0, best, legacy, strokes };
}
// 획순 그림 (HTML 문자열, 획 시작점에 번호)
export function modelSvg(ch) {
  const paths = STROKES[ch] || [];
  const nums = paths.map((d, i) => {
    const m = d.match(/^[Mm]\s*([\d.]+)[ ,]+([\d.]+)/);
    return m ? `<circle cx="${m[1]}" cy="${m[2]}" r="5.2"/><text x="${m[1]}" y="${+m[2] + 0.2}" text-anchor="middle" dominant-baseline="central">${i + 1}</text>` : '';
  }).join('');
  return `<svg class="hw-svg hw-model" viewBox="0 0 109 109" aria-label="${esc(ch)} 획순"><path d="M54.5 0V109M0 54.5H109" class="hw-grid"/>${paths.map((d) => `<path d="${d}" class="hw-ink"/>`).join('')}<g class="hw-num">${nums}</g></svg>`;
}
export function drawingSvg(a, cls = '') {
  const h = parseHw(a);
  if (!h || !h.strokes.length) return '<span class="hw-empty">(안 씀)</span>';
  const d = h.strokes.map((st) => `M${st.map((p) => p.join(' ')).join('L')}`).join('');
  return `<svg class="hw-svg ${cls}" viewBox="0 0 109 109" aria-label="내가 쓴 글자"><path d="M54.5 0V109M0 54.5H109" class="hw-grid"/><path d="${d}" class="hw-ink"/></svg>`;
}
T.es_handwrite = (ctx) => {
  const { rng, script, level, used } = ctx;
  const pool = charPool(level).filter((e) => (script === 'hira' ? e.h : true));
  const cands = pool.filter((x) => !used.has(`hw:${x.r}`)).filter((x) => {
    const d = script === 'kata' ? x.k : x.h || x.k;
    return d && [...d].length === 1;
  });
  const e = rng.pick(cands);
  if (!e) return null;
  used.add(`hw:${e.r}`);
  // v1.6.1 에 マ 획순이 추가됨 — 예전(gen<4) 퀴즈는 그때처럼 ま로 대신 내서 결과를 그대로 재현
  const drawable = (c) => hasStrokes(c) && !((ctx.gen || 1) < 4 && c === 'マ');
  let disp = pickScript(rng, script, e);
  if (!disp || [...disp].length !== 1 || !drawable(disp)) disp = [e.h, e.k].find((c) => c && [...c].length === 1 && drawable(c));
  if (!disp) return null;
  const kata = disp === e.k;
  const n = strokeCount(disp);
  return {
    cat: 'es', type: 'es_handwrite', typeLabel: '듣고 손글씨로 쓰기',
    prompt: `🔊 들리는 글자를 ${kata ? '가타카나' : '히라가나'}로 직접 써 보세요`, audio: disp, autoPlay: true,
    displayHtml: `<span class="rd big-rd">${esc(e.r)} <small>[${esc(e.ko)}]</small></span>`,
    input: { mode: 'draw', char: disp },
    check: (a) => {
      const h = parseHw(a);
      if (!h || !h.strokes.length) return { ok: false };
      if (h.legacy) { // v1.4 에 푼 기록은 그때 기준(55점)으로 채점
        const ok = h.score >= 55;
        return { ok, note: `모양 점수 ${h.score}점` };
      }
      const why = [];
      if (h.best && h.best !== disp) why.push(`쓴 모양이 「${h.best}」에 더 가까워요`);
      if (h.got !== n) why.push(`획수가 달라요 (${h.got}획 → 정답 ${n}획)`);
      if (h.score < HW_PASS) why.push(`모양 점수가 ${HW_PASS}점보다 낮아요`);
      const ok = !why.length;
      const note = `모양 점수 ${h.score}점${ok ? ' · 획수 정확' : ` · ${why.join(' · ')}`}`;
      return { ok, note };
    },
    answerText: disp, chars: [disp], hint: `${n}획짜리 글자예요`,
    explain: (a) => `<div class="hw-compare"><figure>${drawingSvg(a)}<figcaption>내가 쓴 글자</figcaption></figure><figure>${modelSvg(disp)}<figcaption>획순 (${n}획)</figcaption></figure></div><p>${charLine(e, disp)}</p>${tipOf(e, disp)}<p class="tip">✍️ 쓰기 탭에서 <b>${ja(disp)}</b>를 획순 가이드와 함께 연습할 수 있어요.</p>`,
  };
};

// ---------- 레벨별 출제 계획 ----------
// 문제 구성이 바뀌면 GEN 을 올려요. 예전 결과·공유 링크는 저장된 gen 으로 똑같이 다시 만들어요.
export const GEN = 4; // 3: 초수는 기본 46자로만 된 단어·인사말만 (v1.6) · 4: 손글씨 문제에 マ 포함 (v1.6.1)
function plan(level, script, gen = GEN) {
  const both = script === 'both';
  const hw = gen >= 2; // v1.4부터 손글씨 문제
  const P = {
    beginner: {
      mc: ['char2sound', 'sound2char', 'listen2char', 'word2reading', 'listen2word', ...(both ? ['hira2kata', 'hira2kata'] : [])],
      sa: ['sa_char2sound', 'sa_romaji2char', 'sa_listen2char', 'sa_word2romaji', 'sa_char2sound'],
      es: script === 'kata' ? ['es_rowWrite', 'es_kataDictation', ...(hw ? ['es_handwrite', 'es_handwrite'] : [])] : ['es_phraseRead', 'es_phraseWrite', 'es_rowWrite', ...(hw ? ['es_handwrite', 'es_handwrite'] : [])],
    },
    intermediate: {
      mc: ['char2sound', 'listen2char', 'word2reading', 'listen2word', 'wordMeaning', 'spelling', 'particle', ...(both ? ['hira2kata'] : [])],
      sa: ['sa_word2romaji', 'sa_listen2word', 'sa_romaji2word', ...(script !== 'hira' ? ['sa_loanword'] : []), ...(both ? ['sa_convert'] : []), 'sa_char2sound'],
      es: ['es_sentenceRead', 'es_dictation', 'es_sentenceWrite', ...(hw ? ['es_handwrite'] : [])],
    },
    advanced: {
      mc: ['confusable', 'spelling', 'minimal', 'particle', 'wordMeaning', 'word2reading', 'listen2word'],
      sa: ['sa_word2romaji', 'sa_listen2word', ...(script !== 'hira' ? ['sa_loanword', 'sa_loanword'] : ['sa_romaji2word']), ...(both ? ['sa_convert'] : []), 'sa_char2sound'],
      es: ['es_sentenceRead', 'es_dictation', 'es_sentenceWrite'],
    },
  };
  return P[level];
}

export function splitCounts(n) {
  const es = Math.max(1, Math.round(n * 0.2));
  const mc = Math.round(n * 0.4);
  return { mc, sa: n - mc - es, es };
}

/** config: { level, script, count, seed, idx? } */
export function generateQuiz(config) {
  const { level, script, count, seed } = config;
  const rng = makeRng(seed);
  const used = new Set();
  const ctx = { rng, level, script, used, gen: config.gen ?? GEN };
  const p = plan(level, script, config.gen ?? GEN);
  const counts = splitCounts(count);
  const out = [];
  ['mc', 'sa', 'es'].forEach((cat) => {
    let types = rng.shuffle(p[cat]);
    let k = 0;
    let guard = 0;
    const need = counts[cat];
    let got = 0;
    while (got < need && guard++ < need * 12) {
      if (k >= types.length) { types = rng.shuffle(p[cat]); k = 0; }
      const t = types[k++];
      const q = T[t](ctx);
      if (q) { out.push(q); got++; }
    }
  });
  out.forEach((q, i) => { q.no = i + 1; });
  if (config.idx && config.idx.length) {
    return config.idx.map((i) => out[i]).filter(Boolean).map((q, i) => ({ ...q, no: i + 1 }));
  }
  return out;
}

/** 답 채점. answer: 객관식=보기 index, 그 외=문자열 */
export function grade(q, answer) {
  if (answer === null || answer === undefined || answer === '') return { ok: false, note: '', skipped: true };
  if (q.cat === 'mc') return { ok: answer === q.answerIndex, note: '' };
  const r = q.check(String(answer));
  return { ok: !!r.ok, note: r.note || '' };
}

export function userAnswerText(q, answer) {
  if (answer === null || answer === undefined || answer === '') return '(무응답)';
  if (q.cat === 'mc') { const o = q.options[answer]; return o ? o.label : '(무응답)'; }
  const a = String(answer);
  const hw = parseHw(a);
  if (hw) return hw.strokes.length ? `✍️ 손글씨 (모양 점수 ${hw.score}점)` : '(무응답)';
  // 작은 글자는 눈으로 구별하기 어려워서 표시해 줘요
  if (hasSmallKana(a) && !hasSmallKana(q.answerText)) return `${a} [작은 글자 ${[...new Set([...a].filter((c) => SMALL_KANA.includes(c)))].join(' ')}]`;
  return a;
}
