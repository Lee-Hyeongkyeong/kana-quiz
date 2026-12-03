// =========================================================
//  로마자 ↔ 가나 변환, 한글 발음, 정답 비교용 정규화
// =========================================================

const R2K = {
  a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お',
  ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ',
  sa: 'さ', si: 'し', shi: 'し', su: 'す', se: 'せ', so: 'そ',
  ta: 'た', ti: 'ち', chi: 'ち', tu: 'つ', tsu: 'つ', te: 'て', to: 'と',
  na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の',
  ha: 'は', hi: 'ひ', hu: 'ふ', fu: 'ふ', he: 'へ', ho: 'ほ',
  ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も',
  ya: 'や', yi: 'い', yu: 'ゆ', ye: 'いぇ', yo: 'よ',
  ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ',
  wa: 'わ', wi: 'うぃ', we: 'うぇ', wo: 'を',
  ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
  za: 'ざ', zi: 'じ', ji: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
  da: 'だ', di: 'ぢ', du: 'づ', dzu: 'づ', de: 'で', do: 'ど',
  ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ',
  pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ',
  va: 'ゔぁ', vi: 'ゔぃ', vu: 'ゔ', ve: 'ゔぇ', vo: 'ゔぉ',
  fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ', fyu: 'ふゅ',
  ja: 'じゃ', ju: 'じゅ', je: 'じぇ', jo: 'じょ',
  jya: 'じゃ', jyu: 'じゅ', jye: 'じぇ', jyo: 'じょ',
  zya: 'じゃ', zyu: 'じゅ', zyo: 'じょ',
  cha: 'ちゃ', chu: 'ちゅ', che: 'ちぇ', cho: 'ちょ',
  tya: 'ちゃ', tyu: 'ちゅ', tyo: 'ちょ', cya: 'ちゃ', cyu: 'ちゅ', cyo: 'ちょ',
  sha: 'しゃ', shu: 'しゅ', she: 'しぇ', sho: 'しょ',
  sya: 'しゃ', syu: 'しゅ', syo: 'しょ',
  tsa: 'つぁ', tsi: 'つぃ', tse: 'つぇ', tso: 'つぉ',
  thi: 'てぃ', thu: 'てゅ', dhi: 'でぃ', dhu: 'でゅ', dyu: 'でゅ',
  twu: 'とぅ', dwu: 'どぅ',
  kya: 'きゃ', kyu: 'きゅ', kyo: 'きょ',
  nya: 'にゃ', nyu: 'にゅ', nyo: 'にょ',
  hya: 'ひゃ', hyu: 'ひゅ', hyo: 'ひょ',
  mya: 'みゃ', myu: 'みゅ', myo: 'みょ',
  rya: 'りゃ', ryu: 'りゅ', ryo: 'りょ',
  gya: 'ぎゃ', gyu: 'ぎゅ', gyo: 'ぎょ',
  bya: 'びゃ', byu: 'びゅ', byo: 'びょ',
  pya: 'ぴゃ', pyu: 'ぴゅ', pyo: 'ぴょ',
  dya: 'ぢゃ', dyo: 'ぢょ',
  xa: 'ぁ', xi: 'ぃ', xu: 'ぅ', xe: 'ぇ', xo: 'ぉ',
  la: 'ぁ', li: 'ぃ', lu: 'ぅ', le: 'ぇ', lo: 'ぉ',
  xya: 'ゃ', xyu: 'ゅ', xyo: 'ょ', lya: 'ゃ', lyu: 'ゅ', lyo: 'ょ',
  xtu: 'っ', xtsu: 'っ', ltu: 'っ', ltsu: 'っ', xwa: 'ゎ', lwa: 'ゎ',
  "n'": 'ん', nn: 'ん', xn: 'ん',
  '-': 'ー', '~': 'ー',
  ',': '、', '.': '。', '?': '？', '!': '！',
};
const MAX_KEY = 4;
const VOWELS = 'aeiou';

export function hiraToKata(s) {
  return s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}
export function kataToHira(s) {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/**
 * 로마자 → 가나
 * opts.kata: 전부 가타카나로
 * opts.finalize: 끝의 n 을 ん 으로 확정 (false면 IME처럼 대기)
 * 대문자로 친 음절은 가타카나로 변환
 */
export function romajiToKana(input, { kata = false, finalize = true } = {}) {
  let out = '';
  let i = 0;
  const s = input;
  while (i < s.length) {
    const ch = s[i];
    const lower = s.toLowerCase();
    const c = lower[i];
    const isUpper = ch !== c;
    const toK = (k) => (kata || isUpper ? hiraToKata(k) : k);

    if (!/[a-z'\-~,.?!]/.test(c)) { out += ch; i++; continue; }

    // 촉음: 같은 자음 두 번 (n 제외) 또는 tch
    const next = lower[i + 1];
    if (c !== 'n' && !VOWELS.includes(c) && /[a-z]/.test(c) && (next === c || (c === 't' && next === 'c' && lower[i + 2] === 'h'))) {
      out += toK('っ'); i++; continue;
    }
    // n 처리
    if (c === 'n') {
      if (next === undefined) { out += finalize ? toK('ん') : ch; i++; continue; }
      if (next === 'n') {
        const n2 = lower[i + 2];
        if (n2 === undefined && !finalize) { out += s.substr(i, 2); i += 2; continue; }
        // nn + 모음/y → ん + な행 (konnichiwa), 그 외 nn → ん
        if (n2 !== undefined && (VOWELS.includes(n2) || n2 === 'y')) { out += toK('ん'); i += 1; continue; }
        out += toK('ん'); i += 2; continue;
      }
      if (next === "'") { out += toK('ん'); i += 2; continue; }
      if (!VOWELS.includes(next) && next !== 'y') { out += toK('ん'); i++; continue; }
    }
    let matched = false;
    for (let len = MAX_KEY; len >= 1; len--) {
      const key = lower.substr(i, len);
      if (key.length === len && R2K[key] !== undefined) {
        const v = R2K[key];
        out += /[ー、。？！]/.test(v) ? v : toK(v);
        i += len; matched = true; break;
      }
    }
    if (!matched) {
      // 아직 완성되지 않은 로마자: 그대로 둔다
      out += ch; i++;
    }
  }
  return out;
}

// 가나 → 로마자 (헵번식, 장음은 모음 반복)
const K2R = {};
Object.entries(R2K).forEach(([r, k]) => {
  if (!/^[a-z]+$/.test(r) || K2R[k]) return;
  K2R[k] = r;
});
Object.assign(K2R, {
  'し': 'shi', 'ち': 'chi', 'つ': 'tsu', 'ふ': 'fu', 'じ': 'ji', 'ぢ': 'ji', 'づ': 'zu', 'を': 'o', 'ず': 'zu',
  'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho', 'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho',
  'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo', 'ぢゃ': 'ja', 'ぢゅ': 'ju', 'ぢょ': 'jo', 'ん': 'n',
  'てぃ': 'ti', 'でぃ': 'di', 'とぅ': 'tu', 'どぅ': 'du', 'でゅ': 'dyu', 'うぃ': 'wi', 'うぇ': 'we', 'うぉ': 'wo',
  'ゔ': 'vu', 'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o', 'ゃ': 'ya', 'ゅ': 'yu', 'ょ': 'yo', 'ゎ': 'wa',
  'しぇ': 'she', 'じぇ': 'je', 'ちぇ': 'che', 'つぁ': 'tsa', 'いぇ': 'ye',
});

export function kanaToRomaji(str) {
  const s = kataToHira(str);
  let out = '';
  let sokuon = false;
  for (let i = 0; i < s.length; i++) {
    const two = s.substr(i, 2);
    let r, adv = 1;
    if (two.length === 2 && K2R[two] && /[ぁぃぅぇぉゃゅょ]/.test(two[1])) { r = K2R[two]; adv = 2; }
    else if (s[i] === 'っ') { sokuon = true; continue; }
    else if (s[i] === 'ー') {
      const m = out.match(/[aeiou]$/); r = m ? m[0] : '-';
    } else if (s[i] === 'ん') {
      const nx = s[i + 1];
      r = 'n';
      if (nx && /[あいうえおやゆよ]/.test(nx)) r = "n'";
    } else if (K2R[s[i]]) { r = K2R[s[i]]; }
    else { r = s[i] === ' ' || s[i] === '　' ? ' ' : s[i].replace(/[。]/, '.').replace(/[、]/, ',').replace(/[？]/, '?').replace(/[！]/, '!'); }
    if (sokuon) {
      if (r.startsWith('ch')) r = 't' + r; else if (/^[a-z]/.test(r) && !VOWELS.includes(r[0])) r = r[0] + r;
      sokuon = false;
    }
    out += r;
    i += adv - 1;
  }
  return out;
}

// ---- 한글 발음 ----
const HANGUL_ONE = {};
const H_BASIC = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわを';
const K_BASIC = '아이우에오카키쿠케코사시스세소타치츠테토나니누네노하히후헤호마미무메모야유요라리루레로와오';
[...H_BASIC].forEach((c, i) => { HANGUL_ONE[c] = K_BASIC[i]; });
const H_D = 'がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ';
const K_D = '가기구게고자지즈제조다지즈데도바비부베보파피푸페포';
[...H_D].forEach((c, i) => { HANGUL_ONE[c] = K_D[i]; });
const YB = 'きしちにひみりぎじびぴ';
const YK = ['캬큐쿄', '샤슈쇼', '차추초', '냐뉴뇨', '햐휴효', '먀뮤묘', '랴류료', '갸규교', '자주조', '뱌뷰뵤', '퍄퓨표'];
[...YB].forEach((b, i) => { ['ゃ', 'ゅ', 'ょ'].forEach((s, j) => { HANGUL_ONE[b + s] = YK[i][j]; }); });
Object.assign(HANGUL_ONE, {
  'ふぁ': '화', 'ふぃ': '휘', 'ふぇ': '훼', 'ふぉ': '훠', 'てぃ': '티', 'でぃ': '디', 'とぅ': '투', 'どぅ': '두',
  'うぃ': '위', 'うぇ': '웨', 'うぉ': '워', 'ゔぁ': '바', 'ゔぃ': '비', 'ゔ': '부', 'ゔぇ': '베', 'ゔぉ': '보',
  'しぇ': '셰', 'じぇ': '제', 'ちぇ': '체', 'でゅ': '듀', 'つぁ': '차', 'いぇ': '예',
  'ぁ': '아', 'ぃ': '이', 'ぅ': '우', 'ぇ': '에', 'ぉ': '오', 'ゃ': '야', 'ゅ': '유', 'ょ': '요',
});

function addFinal(syl, finalIdx) {
  const code = syl.charCodeAt(0) - 0xAC00;
  if (code < 0 || code > 11171 || code % 28 !== 0) return null;
  return String.fromCharCode(syl.charCodeAt(0) + finalIdx);
}

export function kanaToHangul(str) {
  const s = kataToHira(str);
  const parts = [];
  for (let i = 0; i < s.length; i++) {
    const two = s.substr(i, 2);
    if (two.length === 2 && HANGUL_ONE[two] && /[ぁぃぅぇぉゃゅょ]/.test(two[1])) { parts.push(HANGUL_ONE[two]); i++; continue; }
    const c = s[i];
    if (c === 'っ') { parts.push('#T'); continue; }
    if (c === 'ん') { parts.push('#N'); continue; }
    if (c === 'ー') { parts.push('-'); continue; }
    if (HANGUL_ONE[c]) { parts.push(HANGUL_ONE[c]); continue; }
    parts.push(c === '。' ? '.' : c === '、' ? ',' : c);
  }
  // 받침 처리
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p === '#T' || p === '#N') {
      const prev = out.slice(-1);
      let fin = 19; // ㅅ
      if (p === '#N') {
        const nx = parts[i + 1] || '';
        const nxRom = nx;
        fin = 4; // ㄴ
        if (/^[마미무메모뮤묘먀바비부베보뱌뷰뵤파피푸페포퍄퓨표]/.test(nxRom)) fin = 16; // ㅁ
        else if (/^[카키쿠케코캬큐쿄가기구게고갸규교]/.test(nxRom)) fin = 21; // ㅇ
      }
      const merged = prev ? addFinal(prev, fin) : null;
      if (merged) out = out.slice(0, -1) + merged;
      else out += p === '#T' ? 'ㅅ' : 'ㄴ';
      continue;
    }
    out += p;
  }
  return out;
}

// ---- 정답 비교 ----
const PUNCT = /[\s　。、，．,.!?！？「」『』・~〜'"]/g;

// 장음 부호 ー 를 앞 글자의 모음 가나로 풀기 (히라가나 기준)
const VOWEL_KANA = { a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お' };
function expandChoon(h) {
  let out = '';
  for (const c of h) {
    if (c === 'ー') {
      const r = kanaToRomaji(out.slice(-2));
      const m = r.match(/([aeiou])$/);
      out += m ? VOWEL_KANA[m[1]] : '';
    } else out += c;
  }
  return out;
}

/** 읽기 비교용: 히라가나로 통일, 공백/구두점 제거, ー 풀기 */
export function normReading(s) {
  return expandChoon(kataToHira((s || '').replace(PUNCT, '')));
}

/** 장음을 무시한 느슨한 비교용 */
export function looseReading(s) {
  const h = normReading(s);
  const r = kanaToRomaji(h).replace(/[^a-z]/g, '');
  return r.replace(/ou/g, 'o').replace(/ei/g, 'e').replace(/([aeiou])\1+/g, '$1');
}

/** 사용자가 친 로마자를 읽기(히라가나)로 */
export function romajiAnswerToKana(input) {
  let s = (input || '').trim().toLowerCase()
    .replace(/[āâ]/g, 'aa').replace(/[īî]/g, 'ii').replace(/[ūû]/g, 'uu').replace(/[ēê]/g, 'ee').replace(/[ōô]/g, 'ou')
    .replace(/\s+/g, ' ');
  // 공백 뒤 n 끝 처리를 위해 단어별 변환
  return s.split(' ').map((w) => romajiToKana(w, { finalize: true })).join('');
}

/** 가나 표기 비교용: 공백/구두점 제거 (문자 종류는 유지) */
export function normKanaStrict(s) {
  return (s || '').replace(PUNCT, '');
}

export function isKanaOnly(s) {
  return /^[ぁ-ゖァ-ーー\s。、？！]+$/.test(s);
}
