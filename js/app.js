// =========================================================
//  가나도장 — 메인 앱 (해시 라우터 + 화면들)
// =========================================================
import { KANA, KANA_BY_CHAR, GROUP_LABEL, CONFUSABLES } from './data.js';
import { kanaToRomaji, kanaToHangul, romajiToKana, hiraToKata, kataToHira } from './romaji.js';
import { store } from './storage.js';
import { initTTS, speak, ttsSupported, hasJapaneseVoice } from './tts.js';
import { strokeSvg, animateStrokes, hasStrokes, strokeCount, WritePad, scoreStrokes } from './writing.js';
import {
  LEVELS, CAT_LABEL, SCRIPT_LABEL, COUNTS, generateQuiz, grade, userAnswerText, splitCounts, wordNotes, makeRng, parseHw, GEN, modelSvg,
} from './quiz.js';
import { generateAny, packWords, unpackWords } from './vocabquiz.js';
import {
  setupVocab, renderVocabRoot, renderVocabFolder, renderFlashcards, folderPickerHtml, folderWordsForQuiz, vocab,
} from './vocabui.js';
import {
  encodeState, decodeState, drawResult, canvasToBlob, shareFile, shareLink, canShareFiles, downloadBlob, copyText,
  kakaoEnabled, kakaoShare,
} from './share.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view');
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

let cleanups = [];
const onCleanup = (f) => cleanups.push(f);

// ---------- 공통 UI ----------
function toast(msg, ms = 2200) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

function modal(html, { onOpen, cls = '' } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal-backdrop" data-close></div><div class="modal ${cls}" role="dialog" aria-modal="true"><button class="modal-x icon-btn" data-close aria-label="닫기">✕</button>${html}</div>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  const close = () => { wrap.classList.remove('open'); setTimeout(() => wrap.remove(), 250); };
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  onOpen && onOpen(wrap, close);
  return close;
}

// 효과음 (WebAudio)
let actx = null;
function sfx(ok) {
  if (!store.setting('sfx')) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const now = actx.currentTime;
    const notes = ok ? [880, 1318.5] : [311, 233];
    notes.forEach((f, i) => {
      const o = actx.createOscillator(); const g = actx.createGain();
      o.type = ok ? 'sine' : 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.18, now + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 0.22);
      o.connect(g).connect(actx.destination); o.start(now + i * 0.09); o.stop(now + i * 0.09 + 0.25);
    });
  } catch (e) { /* noop */ }
}

function speakBtn(text, label = '발음 듣기', cls = '') {
  return `<button class="speak-btn ${cls}" data-speak="${esc(text)}" aria-label="${esc(label)}">🔊<span>${esc(label)}</span></button>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-speak]');
  if (b) {
    e.preventDefault();
    const ok = speak(b.dataset.speak, { rate: b.dataset.slow ? 0.55 : undefined });
    if (!ok) toast('이 기기에서는 음성 재생을 지원하지 않아요');
    else if (!hasJapaneseVoice()) toast('일본어 음성이 없어 다른 목소리로 읽을 수 있어요 (설정 참고)');
    b.classList.add('pulse'); setTimeout(() => b.classList.remove('pulse'), 600);
  }
});

const BASIC = KANA.filter((e) => e.group === 'basic');
const learnedCount = (key) => BASIC.filter((e) => store.get('learned')[e[key]]).length;

function weakChars(limit = 12) {
  const st = store.get('stats');
  return Object.entries(st).filter(([, v]) => v.ng > 0 && v.ng >= v.ok * 0.5)
    .sort((a, b) => (b[1].ng - b[1].ok) - (a[1].ng - a[1].ok)).slice(0, limit).map(([c]) => c);
}


// =========================================================
//  글자 종류 설명 모달 ( ? 버튼 )
// =========================================================
const KIND_TABS = [
  ['basic', '청음'], ['dakuten', '탁음·반탁음'], ['yoon', '요음'], ['small', '작은 글자'], ['long', '장음·촉음'], ['extended', '확장 가타카나'],
];
const KIND_INFO = {
  basic: `
    <h3>청음 (清音) — ‘맑은 소리’, 기본 46자</h3>
    <p>점이나 동그라미가 <b>붙지 않은</b> 가장 기본 글자예요. 일본어의 출발점!</p>
    <ul>
      <li>모음은 <b lang="ja">あ い う え お</b> (a i u e o) 딱 5개</li>
      <li>자음(k, s, t, n, h, m, y, r, w) + 모음 → <b lang="ja">か</b>(ka), <b lang="ja">さ</b>(sa)…</li>
      <li>받침 소리 <b lang="ja">ん</b>(n) 하나가 따로 있어요</li>
    </ul>
    <p class="ex-line">표에서 가로줄을 <b>행</b>(か행 = かきくけこ), 세로줄을 <b>단</b>(あ단 = あかさたな…)이라고 불러요.</p>`,
  dakuten: `
    <h3>탁음 (濁音) — ‘탁한 소리’</h3>
    <p>청음 오른쪽 위에 <b>점 두 개 ゛</b>(텐텐)을 찍으면 소리가 탁해져요. 20자.</p>
    <div class="kind-ex" lang="ja"><span>か <i>ka</i></span>→<span>が <i>ga</i></span><span>さ <i>sa</i></span>→<span>ざ <i>za</i></span><span>た <i>ta</i></span>→<span>だ <i>da</i></span><span>は <i>ha</i></span>→<span>ば <i>ba</i></span></div>
    <h3>반탁음 (半濁音) — ‘반만 탁한 소리’</h3>
    <p><b>작은 동그라미 ゜</b>(마루)는 <b>は행에만</b> 붙어서 p 소리가 돼요. 5자.</p>
    <div class="kind-ex" lang="ja"><span>は <i>ha</i></span>→<span>ぱ <i>pa</i></span><span>ひ <i>hi</i></span>→<span>ぴ <i>pi</i></span></div>
    <p class="ex-line">💡 새 글자를 외우는 게 아니라 <b>점·동그라미 규칙</b>만 알면 돼요!</p>
    <p class="ex-line">❓ ぢ·づ는 じ·ず와 소리가 같아요. <button type="button" class="link-btn" data-info="jizu">차이 자세히 보기 ›</button></p>`,
  yoon: `
    <h3>요음 (拗音) — 두 글자를 합쳐 한 박자</h3>
    <p>い단 글자(<span lang="ja">き し ち に ひ み り ぎ じ び ぴ</span>) 뒤에 <b>작은 ゃ ゅ ょ</b>를 붙여 한 소리로 읽어요.</p>
    <div class="kind-ex" lang="ja"><span>き + ゃ</span>→<span>きゃ <i>kya 캬</i></span><span>し + ょ</span>→<span>しょ <i>sho 쇼</i></span></div>
    <p><b>크기가 아주 중요해요!</b> 크게 쓰면 두 박자로 읽혀서 다른 말이 돼요.</p>
    <div class="kind-ex" lang="ja"><span>びょういん <i>병원</i></span><span>びよういん <i>미용실</i></span></div>`,
  small: `
    <h3>작은 글자 총정리</h3>
    <p>모양은 같고 <b>크기만 작은</b> 글자들이에요. 글자 칸의 <b>아래쪽 절반</b>에 작게 써요. 보통 글자와 같이 있지 않으면 구별이 어려워서, 퀴즈에서는 <span class="sk-tag">작은 글자</span> 표시를 붙여 알려줘요.</p>
    <table class="kind-table">
      <tr><th>종류</th><th>글자</th><th>역할</th></tr>
      <tr><td>요음</td><td lang="ja">ゃ ゅ ょ</td><td>앞 글자와 합쳐 한 박자 (きゃ = kya)</td></tr>
      <tr><td>촉음</td><td lang="ja">っ ッ</td><td>다음 자음 앞에서 한 박자 쉬기 (きって = kitte, 킷테)</td></tr>
      <tr><td>작은 모음</td><td lang="ja">ァ ィ ゥ ェ ォ</td><td>외래어 소리 만들기 (ティ = ti, ファ = fa)</td></tr>
    </table>
    <p class="ex-line">💡 퀴즈에서 직접 쓸 때: <b>글자 고르기</b>에 작은 글자도 섞여 있어요. 로마자로는 <code>xya</code>→ゃ, <code>xtu</code>→っ</p>`,
  long: `
    <h3>장음 · 촉음 — 새 글자가 아니라 ‘박자’ 규칙</h3>
    <p>일본어는 글자 하나가 한 박자예요. <b>길게 끄는 소리(장음)</b>와 <b>한 박자 쉬는 소리(촉음)</b>도 한 박자로 세요. 박자가 하나 늘거나 줄면 <b>뜻이 바뀌어요</b>.</p>
    <h3>장음 (長音) — 길게 끌기</h3>
    <ul>
      <li><b>히라가나</b>: 모음 글자를 하나 더 써요.
        <table class="kind-table">
          <tr><td>あ단 + あ</td><td lang="ja">おか<b>あ</b>さん</td><td>okaasan (엄마)</td></tr>
          <tr><td>い단 + い</td><td lang="ja">おに<b>い</b>さん</td><td>oniisan (형·오빠)</td></tr>
          <tr><td>う단 + う</td><td lang="ja">く<b>う</b>き</td><td>kuuki (공기)</td></tr>
          <tr><td>え단 + <b>い</b> (가끔 え)</td><td lang="ja">せんせ<b>い</b></td><td>sensei (선생님) — ‘센세-’로 읽어요</td></tr>
          <tr><td>お단 + <b>う</b> (가끔 お)</td><td lang="ja">ありがと<b>う</b></td><td>arigatou — ‘아리가토-’로 읽어요</td></tr>
        </table></li>
      <li><b>가타카나</b>: 막대 <b lang="ja">ー</b>를 써요. <span lang="ja">コ<b>ー</b>ヒ<b>ー</b></span> (커피), <span lang="ja">ケ<b>ー</b>キ</span> (케이크)</li>
    </ul>
    <h3>촉음 (促音) — 한 박자 쉬기</h3>
    <p><b>작은 <span lang="ja">っ</span> (가타카나 <span lang="ja">ッ</span>)</b>를 다음 글자 앞에 써요. 소리는 안 내고 한 박자 멈췄다가 다음 자음을 세게 내요. 한국어 받침 ‘ㅅ’처럼 들려요.</p>
    <div class="kind-ex" lang="ja"><span>き<b>っ</b>て <i>kitte</i></span><span>が<b>っ</b>こう <i>gakkou</i></span><span>ロケ<b>ッ</b>ト <i>roketto</i></span></div>
    <p class="ex-line">💡 로마자로는 다음 자음을 두 번 써요 (kitte). 큰 <span lang="ja">つ</span>로 쓰면 ‘츠’ 소리가 나는 다른 말이 돼요!</p>`,
  extended: `
    <h3>확장 가타카나 — 외래어 전용 조합</h3>
    <p>일본어에 원래 없는 외국어 소리를 적으려고, 가타카나에 <b>작은 ァ ィ ゥ ェ ォ</b>를 붙여 만든 조합이에요.</p>
    <div class="kind-ex" lang="ja"><span>テ + ィ</span>→<span>ティ <i>ti</i></span><span>フ + ァ</span>→<span>ファ <i>fa</i></span><span>ウ + ェ</span>→<span>ウェ <i>we</i></span></div>
    <p>예) <span lang="ja">パーティー</span>(파티), <span lang="ja">カフェ</span>(카페), <span lang="ja">ウェブ</span>(웹). 기본을 다 익힌 뒤 고수 단계에서 배워도 충분해요.</p>`,
};
function infoBtn(kind) {
  return `<button type="button" class="info-btn" data-info="${kind}" aria-label="이게 뭔가요?">?</button>`;
}
function showKindInfo(kind) {
  modal(`<h2>글자 종류 알아보기</h2><div class="kind-tabs">${KIND_TABS.map(([k, lb]) => `<button type="button" data-kt="${k}">${lb}</button>`).join('')}</div><div class="kind-body" id="kindBody"></div>`, {
    cls: 'sheet',
    onOpen: (wrap) => {
      const show = (k) => {
        wrap.querySelectorAll('[data-kt]').forEach((b) => b.classList.toggle('on', b.dataset.kt === k));
        wrap.querySelector('#kindBody').innerHTML = KIND_INFO[k];
      };
      wrap.querySelector('.kind-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-kt]'); if (b) show(b.dataset.kt); });
      show(KIND_INFO[kind] ? kind : 'basic');
    },
  });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-info]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  if (b.dataset.info === 'font') showFontInfo(b.dataset.ch);
  else if (b.dataset.info === 'jizu') showJizuInfo();
  else showKindInfo(b.dataset.info);
}, true);

// 안내 버튼은 해당하는 글자에서만 보여줘요 (모든 글자에 있으면 '이 글자에 뭔가 있나?' 하고 헷갈려서)
const FONT_DIFF_SET = new Set('きぎさざりふぶぷそぞ');
const JIZU_SET = new Set('じぢずづジヂズヅ');
const hasFontDiff = (c) => [...c].some((x) => FONT_DIFF_SET.has(x));
const hasJizu = (c) => [...c].some((x) => JIZU_SET.has(x));
function noteBtns(c) {
  return `${hasFontDiff(c) ? '<button type="button" class="font-note" data-info="font" data-ch="' + c + '">❓ 위 글자와 획순 모양이 왜 달라 보여요?</button>' : ''}${hasJizu(c) ? '<button type="button" class="font-note" data-info="jizu">❓ じ와 ぢ, ず와 づ는 뭐가 달라요?</button>' : ''}`;
}

// じ/ぢ, ず/づ
function showJizuInfo() {
  modal(`
    <h2>じ와 ぢ, ず와 づ는 뭐가 달라요?</h2>
    <p>"지"로 읽는 글자가 <b lang="ja">じ · ぢ</b> 두 개, "즈"로 읽는 글자가 <b lang="ja">ず · づ</b> 두 개 있어요.</p>
    <table class="kind-table">
      <tr><th>글자</th><th>만든 방법</th><th>로마자</th></tr>
      <tr><td lang="ja">じ</td><td lang="ja">し + ゛</td><td>ji</td></tr>
      <tr><td lang="ja">ぢ</td><td lang="ja">ち + ゛</td><td>ji (입력은 di)</td></tr>
      <tr><td lang="ja">ず</td><td lang="ja">す + ゛</td><td>zu</td></tr>
      <tr><td lang="ja">づ</td><td lang="ja">つ + ゛</td><td>zu (입력은 du)</td></tr>
    </table>
    <p><b>소리는 똑같아요.</b> 옛날에는 달랐는데 지금 표준 일본어에서는 합쳐졌고 표기만 남았어요.</p>
    <h3 class="font-h3">언제 어느 걸 쓰나요?</h3>
    <p><b>기본은 <span lang="ja">じ · ず</span></b>예요. <span lang="ja">じかん</span>(시간), <span lang="ja">みず</span>(물)처럼 거의 다 じ · ず로 써요.</p>
    <p><b lang="ja">ぢ · づ</b>는 이럴 때만 써요.</p>
    <ul class="font-why">
      <li><b>원래 ち · つ였던 글자가 단어가 합쳐지며 탁해질 때</b><br><span lang="ja">はな + ち → はな<b>ぢ</b></span> (코피), <span lang="ja">みか + つき → みか<b>づ</b>き</span> (초승달)</li>
      <li><b>같은 소리가 이어질 때</b><br><span lang="ja">ち<b>ぢ</b>む</span> (줄어들다), <span lang="ja">つ<b>づ</b>く</span> (계속되다)</li>
    </ul>
    <p class="tip-box">💡 처음에는 <b lang="ja">じ · ず</b>를 기본으로 외우고, <span lang="ja">ぢ · づ</span>는 나올 때마다 단어째로 외우면 돼요. 가타카나 <span lang="ja">ヂ · ヅ</span>는 거의 안 써요.</p>`, { cls: 'sheet' });
}

// 글꼴(인쇄체)과 획순(손글씨) 모양이 다른 이유
const FONT_DIFF = [
  ['き', '3·4획이 이어져 보여요', '4획(아래 ⌒)을 떼어서 따로 써요'],
  ['さ', '2·3획이 이어져 보여요', '3획(아래 ㄴ 모양)을 따로 써요'],
  ['り', '한 획처럼 이어져 보여요', '왼쪽 짧은 획 + 오른쪽 긴 획, 2획'],
  ['ふ', '획이 이어진 모양도 있어요', '점·획을 4번에 나눠 써요'],
  ['そ', '글꼴마다 위쪽 모양이 달라요', '교과서는 한 획으로 이어 써요'],
];
function showFontInfo(ch) {
  const rows = FONT_DIFF.slice();
  const own = ch ? [...ch].filter((x) => FONT_DIFF_SET.has(x)) : [];
  own.reverse().forEach((x) => { const i = rows.findIndex((r) => r[0] === x); const row = i >= 0 ? rows.splice(i, 1)[0] : [x, '탁점이 붙어도 본래 글자와 같아요', '아래 획순대로 써요']; rows.unshift(row); });
  modal(`
    <h2>위 글자와 획순 모양이 달라요?</h2>
    <p><b>오류가 아니에요.</b> 같은 글자를 <b>두 가지 모양</b>으로 보고 있는 거예요.</p>
    <ul class="font-why">
      <li><b>위의 큰 글자 = 인쇄용 글꼴</b><br><span class="muted">휴대폰에 들어 있는 글꼴이에요. 간판·메뉴·책처럼 화면에서 보기 좋게 디자인돼서 획이 이어져 보이기도 해요.</span></li>
      <li><b>획순 칸 = 손으로 쓰는 모양 (교과서체)</b><br><span class="muted">일본 초등학교에서 배우는 손글씨 기준이에요. 펜을 떼는 곳까지 정해져 있어요.</span></li>
    </ul>
    <p class="ex-line">한국어로 치면 인쇄체 <b>ㅎ</b>과 손글씨 ㅎ이 조금 다른 것과 같아요.</p>
    <h3 class="font-h3">자주 헷갈리는 글자</h3>
    <div class="font-table">${rows.map(([c, a, b]) => `
      <div class="ft-row"><span class="ft-font" lang="ja">${c}</span><span class="ft-arrow">→</span>${modelSvg(c)}
        <div class="ft-txt"><small>글꼴</small> ${a}<br><small>손글씨</small> ${b}</div></div>`).join('')}</div>
    <p class="tip-box">✍️ <b>쓸 때는 획순대로</b>, <b>읽을 때는 두 모양 다 같은 글자</b>로 알아보면 돼요. 손으로 쓴 메뉴판도 획순 모양이 기본이지만, 빨리 쓰면 이어지기도 해요.</p>`, { cls: 'sheet' });
}

// =========================================================
//  작은 글자 표시 (ぃ/い 처럼 크기만 다른 글자 구별)
// =========================================================
const SMALL_KIND = {};
'ゃゅょャュョ'.split('').forEach((c) => { SMALL_KIND[c] = '요음'; });
'っッ'.split('').forEach((c) => { SMALL_KIND[c] = '촉음'; });
'ぁぃぅぇぉァィゥェォゎヮ'.split('').forEach((c) => { SMALL_KIND[c] = '작은 모음'; });
const SMALL_RE = /[ゃゅょャュョっッぁぃぅぇぉァィゥェォゎヮ]/g;
function smallList(str) {
  return [...new Set((String(str || '').match(SMALL_RE) || []))];
}
/** 문자열 속 작은 글자를 강조 (HTML에 사용, 이미 이스케이프된 문자열/HTML에도 안전) */
function markSmall(html) {
  return String(html).replace(SMALL_RE, (c) => `<span class="sk" title="작은 글자">${c}</span>`);
}
/** "작은 ゃ · 요음" 꼬리표 */
function smallTags(str, { compact = false } = {}) {
  const l = smallList(str);
  if (!l.length) return '';
  return `<span class="sk-tags">${l.map((c) => `<button type="button" class="sk-tag" data-info="${SMALL_KIND[c] === '요음' ? 'yoon' : 'small'}">작은 <b lang="ja">${c}</b>${compact ? '' : ` · ${SMALL_KIND[c]}`}</button>`).join('')}</span>`;
}
function smallText(str) {
  const l = smallList(str);
  return l.length ? ` [작은 글자 ${l.join(' ')}]` : '';
}

// =========================================================
//  홈
// =========================================================
function renderHome() {
  const h = learnedCount('h'), k = learnedCount('k');
  const nextH = BASIC.find((e) => !store.get('learned')[e.h]);
  const nextK = BASIC.find((e) => !store.get('learned')[e.k]);
  const next = nextH ? nextH.h : nextK ? nextK.k : null;
  const hist = store.get('history').slice(0, 5);
  const weak = weakChars(10);
  const ring = (n, total, label, color) => {
    const p = total ? n / total : 0;
    const C = 2 * Math.PI * 34;
    return `<div class="ring"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" class="ring-bg"/><circle cx="40" cy="40" r="34" class="ring-fg" style="stroke:${color};stroke-dasharray:${C};stroke-dashoffset:${C * (1 - p)}"/></svg><div class="ring-txt"><b>${n}</b><small>/${total}</small></div><div class="ring-lb">${label}</div></div>`;
  };
  view.innerHTML = `
  <header class="page-head home-head">
    <div>
      <p class="eyebrow">ひらがな · カタカナ</p>
      <h1>가나도장 <span lang="ja" class="jp-sub">かな道場</span></h1>
    </div>
    <a class="icon-btn" href="#/settings" aria-label="설정">⚙️</a>
  </header>
  ${!isStandalone() ? `<button class="install-banner" id="installBtn"><span class="ib-ico">📲</span><span><b>홈 화면에 추가하기</b><small>${isIOS ? 'Safari 공유 버튼 → 홈 화면에 추가' : '앱처럼 설치해서 오프라인으로도 쓰기'}</small></span><span class="chev">›</span></button>` : ''}
  <section class="card progress-card">
    <h2 class="card-title">외운 글자</h2>
    <div class="rings">
      ${ring(h, 46, '히라가나', 'var(--primary)')}
      ${ring(k, 46, '가타카나', 'var(--accent)')}
    </div>
    ${next ? `<a class="next-up" href="#/char/${encodeURIComponent(next)}">
      <span class="nu-char" lang="ja">${next}</span>
      <span class="nu-txt"><small>다음에 배울 글자</small><b>'${esc(KANA_BY_CHAR.get(next).r)}' 배우러 가기</b></span><span class="chev">›</span></a>`
      : '<p class="muted center">기본 92자를 모두 외웠어요! 🎉 퀴즈로 실력을 확인해 보세요.</p>'}
  </section>
  <section class="tiles">
    <a class="tile t1" href="#/chart"><span class="t-ico" lang="ja">あ</span><b>글자표</b><small>오십음도 한눈에</small></a>
    <a class="tile t2" href="#/char/${encodeURIComponent(next || 'あ')}"><span class="t-ico">📖</span><b>글자 학습</b><small>발음·예시 단어</small></a>
    <a class="tile t3" href="#/write"><span class="t-ico">✍️</span><b>쓰기 연습</b><small>획순 따라 쓰기</small></a>
    <a class="tile t4" href="#/quiz"><span class="t-ico">🎯</span><b>퀴즈</b><small>초수·중수·고수</small></a>
  </section>
  ${weak.length ? `<section class="card"><h2 class="card-title">자주 틀리는 글자</h2><div class="chip-row">${weak.map((c) => `<a class="kchip" lang="ja" href="#/char/${encodeURIComponent(c)}">${c}</a>`).join('')}</div></section>` : ''}
  <section class="card">
    <h2 class="card-title">최근 퀴즈</h2>
    ${hist.length ? `<ul class="hist">${hist.map((x) => `<li><span class="lv-badge lv-${x.level}">${lvInfo(x.level).label}</span><span class="hist-mid">${esc(scLabel(x.script, x.fn))} · ${x.total}문제<small>${new Date(x.date).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small></span><b class="hist-score">${x.score}/${x.total}</b></li>`).join('')}</ul>` : '<p class="muted">아직 푼 퀴즈가 없어요. 첫 퀴즈에 도전해 볼까요?</p>'}
  </section>`;
  const ib = $('#installBtn');
  if (ib) ib.addEventListener('click', showInstallGuide);
}

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; });

function showInstallGuide() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt.userChoice.finally(() => { deferredPrompt = null; });
    return;
  }
  modal(`
    <h2>홈 화면에 추가하기</h2>
    ${isIOS ? `
    <ol class="steps">
      <li><b>Safari</b>로 이 페이지를 열어요. <small>(iOS 16.4 이상은 Chrome 등에서도 가능)</small></li>
      <li>아래쪽(또는 위쪽) 툴바의 <b>공유 버튼</b> <span class="share-ico">⬆︎</span> 을 눌러요.</li>
      <li>목록을 내려서 <b>‘홈 화면에 추가’</b>를 눌러요.</li>
      <li>오른쪽 위 <b>‘추가’</b>를 누르면 끝! 홈 화면의 <b>가나도장</b> 아이콘으로 실행해요.</li>
    </ol>
    <p class="muted small">한 번 열어두면 비행기 모드에서도 사용할 수 있어요. 발음 듣기는 iPhone에 내장된 일본어 음성(Kyoko 등)을 사용해요.</p>`
    : `<ol class="steps">
      <li>브라우저 메뉴(⋮)를 열어요.</li>
      <li><b>‘앱 설치’</b> 또는 <b>‘홈 화면에 추가’</b>를 눌러요.</li>
    </ol>`}
  `);
}

// =========================================================
//  글자표
// =========================================================
const BASIC_LAYOUT = [
  [0, 1, 2, 3, 4], [5, 6, 7, 8, 9], [10, 11, 12, 13, 14], [15, 16, 17, 18, 19], [20, 21, 22, 23, 24],
  [25, 26, 27, 28, 29], [30, 31, 32, 33, 34], [35, null, 36, null, 37], [38, 39, 40, 41, 42], [43, null, null, null, 44], [45, null, null, null, null],
];

// 장음·촉음 비교 (박자 하나 차이)
const BEAT_PAIRS_H = [
  ['おばさん', '아줌마', 'おばあさん', '할머니', '장음'],
  ['ゆき', '눈', 'ゆうき', '용기', '장음'],
  ['とり', '새', 'とおり', '길, 거리', '장음'],
  ['きて', '와(오다)', 'きって', '우표', '촉음'],
  ['おと', '소리', 'おっと', '남편', '촉음'],
];
const BEAT_PAIRS_K = [
  ['ビル', '빌딩', 'ビール', '맥주', '장음'],
  ['バグ', '버그', 'バッグ', '가방', '촉음'],
];
// 비교 단어에서 늘어난 글자를 강조
function markBeat(long, short) {
  const L = [...long], S = [...short];
  let i = 0; while (i < S.length && L[i] === S[i]) i++;
  const extra = L.length - S.length;
  return L.map((c, k) => (k >= i && k < i + extra ? `<em>${c}</em>` : c)).join('');
}
function renderChart(script = 'hira') {
  const s = store.get('settings');
  const showMode = s.chartShow || 'both';
  const tapMode = s.chartTap || 'detail';
  const key = script === 'kata' ? 'k' : 'h';
  const learned = store.get('learned');
  const stats = store.get('stats');
  const cell = (e, small = false) => {
    if (!e || !e[key]) return '<div class="cell empty"></div>';
    const c = e[key];
    const st = stats[c];
    const weak = st && st.ng > st.ok;
    const sub = showMode === 'hide' ? '' : showMode === 'romaji' ? e.r : showMode === 'hangul' ? e.ko : `${e.r} <i>${e.ko}</i>`;
    return `<a class="cell ${small ? 'small' : ''} ${learned[c] ? 'learned' : ''} ${showMode === 'hide' ? 'hidden-sub' : ''}" href="#/char/${encodeURIComponent(c)}" data-c="${c}" data-r="${esc(e.r)}">
      <span class="c" lang="ja">${c}</span><span class="r">${sub}</span>${weak ? '<span class="weak-dot" title="자주 틀림"></span>' : ''}</a>`;
  };
  const basic = KANA.filter((e) => e.group === 'basic');
  const daku = KANA.filter((e) => e.group === 'dakuten' || e.group === 'handakuten');
  const yoon = KANA.filter((e) => e.group === 'yoon');
  const ext = KANA.filter((e) => e.group === 'extended');
  const grid5 = (list) => `<div class="kgrid">${list.map((e) => cell(e)).join('')}</div>`;
  view.innerHTML = `
  <header class="page-head"><h1>글자표</h1>
    <div class="seg" role="tablist">
      <a role="tab" class="${script === 'hira' ? 'on' : ''}" href="#/chart/hira">히라가나</a>
      <a role="tab" class="${script === 'kata' ? 'on' : ''}" href="#/chart/kata">가타카나</a>
    </div>
  </header>
  <div class="chart-tools">
    <label class="mini-select">표시
      <select id="showMode">
        <option value="both">로마자+한글</option><option value="romaji">로마자</option><option value="hangul">한글</option><option value="hide">가리기(셀프 테스트)</option>
      </select></label>
    <label class="mini-select">탭하면
      <select id="tapMode"><option value="detail">상세 보기</option><option value="sound">소리 듣기</option></select></label>
  </div>
  ${showMode === 'hide' ? '<p class="muted small pad-x">발음을 가렸어요. 글자를 길게 누르거나 소리 모드로 바꿔 확인해 보세요.</p>' : ''}
  <section class="chart-sec">
    <div class="sec-head"><h2>기본 (청음) ${infoBtn('basic')}</h2><span class="muted small">${script === 'hira' ? learnedCount('h') : learnedCount('k')}/46 외움</span></div>
    <div class="vowel-head"><span>a</span><span>i</span><span>u</span><span>e</span><span>o</span></div>
    <div class="kgrid">${BASIC_LAYOUT.map((row) => row.map((i) => cell(i === null ? null : basic[i])).join('')).join('')}</div>
  </section>
  <section class="chart-sec">
    <div class="sec-head"><h2>탁음 · 반탁음 ${infoBtn('dakuten')}</h2><span class="muted small">゛ 탁점 / ゜ 반탁점</span></div>
    ${grid5(daku)}
  </section>
  <section class="chart-sec">
    <div class="sec-head"><h2>요음 ${infoBtn('yoon')}</h2><span class="muted small">작은 ゃゅょ를 붙여 한 박자</span></div>
    <div class="kgrid g3">${yoon.map((e) => cell(e, true)).join('')}</div>
  </section>
  <section class="chart-sec">
    <div class="sec-head"><h2>장음 · 촉음 ${infoBtn('long')}</h2><span class="muted small">새 글자 없이 박자만 바뀌어요</span></div>
    <div class="beat-rules">
      <div class="beat-rule"><b>장음</b><span>${script === 'kata' ? '막대 <b lang="ja">ー</b> 를 붙여 길게' : '모음 글자(<b lang="ja">あいうえお</b>)를 하나 더 써서 길게'}</span></div>
      <div class="beat-rule"><b>촉음</b><span>작은 <b lang="ja">${script === 'kata' ? 'ッ' : 'っ'}</b> 로 한 박자 쉬기</span></div>
    </div>
    <p class="muted small beat-lead">🔊 두 단어를 눌러 들어 보세요. 박자 하나로 뜻이 달라져요.</p>
    <div class="beat-pairs">${(script === 'kata' ? BEAT_PAIRS_K : BEAT_PAIRS_H).map(([a, am, b2, bm, kind]) => `
      <div class="beat-pair"><span class="bp-kind ${kind === '촉음' ? 'sok' : ''}">${kind}</span>
        <button type="button" class="bp-w" data-speak="${a}"><b lang="ja">${a}</b><small>${am}</small></button>
        <span class="bp-vs">vs</span>
        <button type="button" class="bp-w" data-speak="${b2}"><b lang="ja">${markBeat(b2, a)}</b><small>${bm}</small></button></div>`).join('')}</div>
  </section>
  ${script === 'kata' ? `<section class="chart-sec">
    <div class="sec-head"><h2>확장 가타카나 ${infoBtn('extended')}</h2><span class="muted small">외래어 표기용 · 고수</span></div>
    <div class="kgrid g3">${ext.map((e) => cell(e, true)).join('')}</div>
  </section>` : ''}
  <section class="card tip-card">
    <h3>💡 처음이라면 이렇게!</h3>
    <ol>
      <li>하루에 <b>한두 행</b>씩 (예: あ행 → か행) 외워요.</li>
      <li>글자를 눌러 <b>발음·예시 단어</b>를 듣고, <b>쓰기 연습</b>으로 손에 익혀요.</li>
      <li>‘가리기’ 모드로 셀프 테스트 → <b>초수 퀴즈</b>로 복습!</li>
      <li>히라가나를 다 외우면 가타카나는 훨씬 빨라요.</li>
    </ol>
  </section>`;
  $('#showMode').value = showMode;
  $('#tapMode').value = tapMode;
  $('#showMode').addEventListener('change', (e) => { store.setting('chartShow', e.target.value); renderChart(script); });
  $('#tapMode').addEventListener('change', (e) => { store.setting('chartTap', e.target.value); renderChart(script); });
  $$('.cell[data-c]').forEach((a) => {
    a.addEventListener('click', (e) => {
      if (store.setting('chartTap') === 'sound') { e.preventDefault(); speak(a.dataset.c); a.classList.add('pulse'); setTimeout(() => a.classList.remove('pulse'), 500); }
    });
    // 길게 누르면 발음 살짝 보기 (가리기 모드)
    let t;
    a.addEventListener('pointerdown', () => { t = setTimeout(() => { toast(`${a.dataset.c} = ${a.dataset.r}`); }, 450); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => a.addEventListener(ev, () => clearTimeout(t)));
    a.addEventListener('contextmenu', (e) => e.preventDefault());
  });
}

// =========================================================
//  글자 상세
// =========================================================
function siblings(entry, isK) {
  const list = KANA.filter((e) => e.group === entry.group || (['dakuten', 'handakuten'].includes(entry.group) && ['dakuten', 'handakuten'].includes(e.group)))
    .filter((e) => (isK ? e.k : e.h));
  return list.map((e) => (isK ? e.k : e.h));
}

function renderChar(ch) {
  const e = KANA_BY_CHAR.get(ch);
  if (!e) { view.innerHTML = '<p class="pad">글자를 찾을 수 없어요.</p>'; return; }
  const isK = ch === e.k;
  const other = isK ? e.h : e.k;
  const list = siblings(e, isK);
  const idx = list.indexOf(ch);
  const prev = list[idx - 1], next = list[idx + 1];
  const examples = isK ? e.exK : e.exH;
  const tip = isK ? e.tipK : e.tipH;
  const origin = isK ? e.ok : e.oh;
  const sc = strokeCount(ch);
  const conf = CONFUSABLES.filter((g) => g.set.includes(ch));
  const learned = !!store.get('learned')[ch];
  const single = hasStrokes(ch);
  view.innerHTML = `
  <header class="page-head slim">
    <a class="icon-btn" href="#/chart/${isK ? 'kata' : 'hira'}" aria-label="글자표로">‹</a>
    <span class="crumb">${isK ? '가타카나' : '히라가나'} · ${esc(GROUP_LABEL[e.group])} · ${esc(e.rowName)}</span>
    <span></span>
  </header>
  <section class="char-hero card">
    <div class="hero-glyph ${single ? '' : 'text-only'}" id="heroGlyph">${single ? '' : `<span lang="ja">${markSmall(ch)}</span>`}</div>
    <div class="hero-side">
      <div class="hero-r">${esc(e.r)}</div>
      <div class="hero-ko">[${esc(e.ko)}]</div>${smallTags(ch) ? `<div class="hero-tags">${smallTags(ch)}</div>` : ''}
      <div class="hero-btns">
        ${speakBtn(ch, '듣기', 'primary')}
        <button class="speak-btn" data-speak="${esc(ch)}" data-slow="1" aria-label="천천히 듣기">🐢<span>천천히</span></button>
        ${single ? '<button class="speak-btn" id="replay" aria-label="획순 다시 보기">▶<span>획순</span></button>' : ''}
      </div>
    </div>
  </section>
  ${noteBtns(ch) ? `<div class="char-notes">${noteBtns(ch)}</div>` : ''}
  <section class="facts">
    ${sc ? `<div class="fact"><small>획수</small><b>${sc}획</b></div>` : ''}
    ${other ? `<a class="fact link" href="#/char/${encodeURIComponent(other)}"><small>${isK ? '히라가나' : '가타카나'}</small><b lang="ja">${other}</b></a>` : ''}
    ${origin ? `<div class="fact"><small>유래 한자</small><b lang="ja">${origin}</b></div>` : ''}
    <div class="fact"><small>분류 ${infoBtn(e.group === 'handakuten' ? 'dakuten' : e.group)}</small><b>${esc(GROUP_LABEL[e.group])}</b></div>
  </section>
  ${tip ? `<section class="card tip-card"><p>💡 ${esc(tip)}</p></section>` : ''}
  ${conf.length ? `<section class="card warn-card"><h3>⚠️ 헷갈리는 글자</h3>${conf.map((g) => `<div class="conf"><div class="conf-set">${g.set.map((c) => `<a lang="ja" href="#/char/${encodeURIComponent(c)}" class="${c === ch ? 'me' : ''}">${c}<small>${esc(KANA_BY_CHAR.get(c).r)}</small></a>`).join('')}</div><p>${esc(g.note)}</p></div>`).join('')}</section>` : ''}
  <section class="card">
    <h3 class="card-title">예시 단어</h3>
    ${examples.length ? `<ul class="ex-list">${examples.map((x) => `
      <li>
        <div class="ex-main"><span class="ex-w" lang="ja">${highlight(x.w, ch)}</span>
          <span class="ex-r">${esc(kanaToRomaji(x.w))} · ${esc(kanaToHangul(x.w))}</span>
          <span class="ex-m">${esc(x.m)}</span></div>
        ${speakBtn(x.w, '듣기', 'round')}
      </li>`).join('')}</ul>` : `<p class="muted">${ch === 'ヲ' ? 'ヲ는 현대 일본어에서 거의 쓰이지 않아요. 조사 を는 히라가나로 써요.' : '이 글자는 쓰이는 단어가 드물어요.'}</p>`}
  </section>
  <section class="char-actions">
    ${[...ch].every((x) => hasStrokes(x)) ? `<a class="btn ghost" href="#/write/${encodeURIComponent(ch)}">✍️ 써보기</a>` : ''}
    <button class="btn ${learned ? 'done' : 'primary'}" id="learnBtn">${learned ? '✓ 외웠어요' : '외웠어요 표시'}</button>
  </section>
  <nav class="prevnext">
    ${prev ? `<a href="#/char/${encodeURIComponent(prev)}" class="pn"><span>‹</span><b lang="ja">${prev}</b></a>` : '<span></span>'}
    ${next ? `<a href="#/char/${encodeURIComponent(next)}" class="pn right"><b lang="ja">${next}</b><span>›</span></a>` : '<span></span>'}
  </nav>`;
  if (single) {
    const svg = strokeSvg(ch, { numbers: true, cls: 'hero-svg' });
    $('#heroGlyph').appendChild(svg);
    let stop = null;
    const play = () => { if (stop) stop(); stop = animateStrokes(svg, { speed: 1 }); };
    setTimeout(play, 250);
    $('#replay').addEventListener('click', play);
    onCleanup(() => stop && stop());
  }
  $('#learnBtn').addEventListener('click', (ev) => {
    const on = store.toggleLearned(ch);
    ev.currentTarget.className = `btn ${on ? 'done' : 'primary'}`;
    ev.currentTarget.textContent = on ? '✓ 외웠어요' : '외웠어요 표시';
    if (on) toast(`${ch} 외웠어요! 👏`);
  });
  // 좌우 스와이프로 이동
  let sx = null;
  view.addEventListener('touchstart', (e2) => { sx = e2.touches[0].clientX; }, { passive: true, once: false });
  const onEnd = (e2) => {
    if (sx === null) return;
    const dx = e2.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) > 70) {
      if (dx < 0 && next) location.hash = `#/char/${encodeURIComponent(next)}`;
      if (dx > 0 && prev) location.hash = `#/char/${encodeURIComponent(prev)}`;
    }
  };
  view.addEventListener('touchend', onEnd, { passive: true });
  onCleanup(() => view.removeEventListener('touchend', onEnd));
}
function highlight(w, ch) {
  return esc(w).split(ch).join(`<mark>${esc(ch)}</mark>`);
}

// =========================================================
//  쓰기 연습
// =========================================================
const WRITE_ROWS = [
  ['あ', 'あいうえお'], ['か', 'かきくけこ'], ['さ', 'さしすせそ'], ['た', 'たちつてと'], ['な', 'なにぬねの'],
  ['は', 'はひふへほ'], ['ま', 'まみむめも'], ['や', 'やゆよ'], ['ら', 'らりるれろ'], ['わ', 'わをん'],
  ['が', 'がぎぐげご'], ['ざ', 'ざじずぜぞ'], ['だ', 'だぢづでど'], ['ば', 'ばびぶべぼ'], ['ぱ', 'ぱぴぷぺぽ'],
  // 요음: 큰 글자 + 작은 ゃゅょ 를 차례로 써요
  ...['き', 'し', 'ち', 'に', 'ひ', 'み', 'り', 'ぎ', 'じ', 'び', 'ぴ'].map((c) => [`${c}ゃ`, `${c}ゃ ${c}ゅ ${c}ょ`, 'yoon']),
  ['っ', 'っ ー', 'beat'], // 촉음(작은 っ) · 장음 막대(ー)
];
// 글자표 정보가 없는 쓰기 글자
const WRITE_EXTRA = {
  っ: { r: '(한 박자 쉼)', ko: '촉음', tip: '작은 つ예요. 칸의 왼쪽 아래에 작게 써요. 다음 글자 앞에서 한 박자 쉬어요 → きって(킷테, 우표)', say: 'きって' },
  ッ: { r: '(한 박자 쉼)', ko: '촉음', tip: '작은 ツ예요. 칸의 왼쪽 아래에 작게 써요. → ネット(넷토, 인터넷)', say: 'ネット' },
  ー: { r: '(길게)', ko: '장음', tip: '앞 글자의 모음을 한 박자 길게 끌어요. 가로쓰기에서는 가로로 한 획 → コーヒー(코-히-)', say: 'コーヒー' },
};
const rowChars = (str) => (str.includes(' ') ? str.split(' ') : [...str]);
const canWrite = (c) => !!c && [...c].every((x) => hasStrokes(x));
function renderWrite(ch) {
  let cur = canWrite(ch) ? ch : (store.setting('lastWrite') || 'あ');
  let step = 0; // 요음: 0 = 큰 글자, 1 = 작은 글자
  const isK = (c) => /[゠-ヿ]/.test(c);
  let script = isK(cur) ? 'kata' : 'hira';
  let pad = null;
  const conv = (s) => (script === 'kata' ? hiraToKata(s) : s);
  const rowOf = (c) => WRITE_ROWS.findIndex((r) => rowChars(conv(r[1])).includes(c));

  view.innerHTML = `
  <header class="page-head"><h1>쓰기 연습</h1>
    <div class="seg" id="wScript"><button data-s="hira">히라가나</button><button data-s="kata">가타카나</button></div>
  </header>
  <div class="row-chips" id="rowChips"></div>
  <div class="char-chips" id="charChips"></div>
  <section class="write-stage">
    <div class="write-info"><span class="wi-c" lang="ja" id="wiC"></span><span class="wi-r" id="wiR"></span><span class="wi-n" id="wiN"></span>
      <button class="speak-btn round" id="wiSpeak" aria-label="발음 듣기">🔊</button></div>
    <div class="yoon-steps" id="ySteps" hidden></div>
    <div class="pad-host" id="padHost"></div>
    <div class="write-status" id="wStatus">회색 글자를 따라 써 보세요. 숫자는 획 순서예요.</div>
    <div class="write-notes" id="wNotes"></div>
    <div class="write-tools">
      <button class="tool" id="wPlay">▶<span>획순</span></button>
      <button class="tool" id="wGuide">👁<span>가이드</span></button>
      <button class="tool" id="wUndo">↶<span>한 획 취소</span></button>
      <button class="tool" id="wClear">🗑<span>지우기</span></button>
      <button class="tool primary" id="wCheck">✓<span>채점</span></button>
    </div>
    <div class="write-nav"><button class="btn ghost" id="wPrev">‹ 이전 글자</button><button class="btn ghost" id="wNext">다음 글자 ›</button></div>
  </section>`;

  const setScript = (s) => {
    script = s;
    $$('#wScript button').forEach((b) => b.classList.toggle('on', b.dataset.s === s));
    const conv2 = s === 'kata' ? hiraToKata : (x) => x.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
    cur = conv2(cur);
    drawChips(); select(cur);
  };
  const drawChips = () => {
    const ri = Math.max(0, rowOf(cur));
    $('#rowChips').innerHTML = WRITE_ROWS.map((r, i) => `<button class="${i === ri ? 'on' : ''} ${r[2] ? 'yoon' : ''}" data-i="${i}" lang="ja">${r[2] === 'beat' ? `${conv('っ')}·ー` : conv(r[0])}<small>${r[2] === 'beat' ? '촉음·장음' : r[2] ? '요음' : '행'}</small></button>`).join('');
    $('#charChips').innerHTML = rowChars(conv(WRITE_ROWS[ri][1])).filter(canWrite).map((c) => `<button class="${c === cur ? 'on' : ''}" data-c="${c}" lang="ja">${c}${store.get('learned')[c] ? '<i>✓</i>' : ''}</button>`).join('');
    const onChip = $('#rowChips .on'); if (onChip) onChip.scrollIntoView({ inline: 'center', block: 'nearest' });
  };
  const allChars = () => WRITE_ROWS.flatMap((r) => rowChars(conv(r[1]))).filter(canWrite);
  const parts = () => [...cur];
  const isCombo = () => parts().length > 1;
  const drawSteps = () => {
    const ys = $('#ySteps');
    ys.hidden = !isCombo();
    if (!isCombo()) return;
    const [a, b] = parts();
    ys.innerHTML = `<button class="${step === 0 ? 'on' : ''}" data-st="0"><b>1</b> <span lang="ja">${a}</span> 쓰기</button><span class="ys-plus">+</span><button class="${step === 1 ? 'on' : ''}" data-st="1"><b>2</b> 작은 <span lang="ja">${b}</span> 쓰기</button>`;
  };
  const loadPad = () => {
    const c = parts()[step];
    if (pad) pad.destroy();
    pad = new WritePad($('#padHost'), c, { guide: store.setting('writeGuide') !== false, onChange: (n) => { $('#wStatus').textContent = `${n} / ${strokeCount(c)}획 썼어요`; $('#wStatus').className = 'write-status'; } });
    $('#padHost').classList.toggle('small-step', (isCombo() && step === 1) || /[っッ]/.test(c));
    $('#wStatus').textContent = isCombo()
      ? (step === 0 ? `먼저 큰 「${c}」를 써요.` : `이번엔 작은 「${c}」예요. 칸 왼쪽 아래에 작게 써요.`)
      : '회색 글자를 따라 써 보세요. 숫자는 획 순서예요.';
    $('#wStatus').className = 'write-status';
    $$('#wiC .part').forEach((x, i) => x.classList.toggle('now', i === step));
    drawSteps();
    setTimeout(() => pad && pad.play(1.2), 200);
  };
  const select = (c) => {
    cur = c; step = 0; store.setting('lastWrite', c);
    const ex = WRITE_EXTRA[c];
    const e = KANA_BY_CHAR.get(c) || ex;
    $('#wiC').innerHTML = isCombo() ? parts().map((x, i) => `<span class="part ${i ? 'sm' : ''}">${x}</span>`).join('') : c;
    $('#wiR').textContent = e ? `${e.r} [${e.ko}]` : '';
    $('#wiN').textContent = parts().map((x) => strokeCount(x)).join('+') + '획';
    $('#wiSpeak').dataset.speak = ex ? ex.say : c;
    const tip = ex ? ex.tip : isCombo() && e ? (isK(c) ? e.tipK : e.tipH) : '';
    $('#wNotes').innerHTML = `${tip ? `<p class="yoon-tip">💡 ${esc(tip)}</p>` : ''}${noteBtns(c)}`;
    $$('#charChips button').forEach((b) => b.classList.toggle('on', b.dataset.c === c));
    loadPad();
  };
  $('#ySteps').addEventListener('click', (e) => { const b = e.target.closest('[data-st]'); if (b) { step = +b.dataset.st; loadPad(); } });
  $('#wScript').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setScript(b.dataset.s); });
  $('#rowChips').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const first = rowChars(conv(WRITE_ROWS[+b.dataset.i][1])).find(canWrite);
    cur = first; drawChips(); select(first);
  });
  $('#charChips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) select(b.dataset.c); });
  $('#wPlay').addEventListener('click', () => pad.play(1));
  $('#wGuide').addEventListener('click', (e) => {
    const on = !(store.setting('writeGuide') !== false);
    store.setting('writeGuide', on); pad.setGuide(on);
    e.currentTarget.classList.toggle('off', !on);
    toast(on ? '가이드를 켰어요' : '가이드를 껐어요 — 기억으로 써 보세요!');
  });
  $('#wGuide').classList.toggle('off', store.setting('writeGuide') === false);
  $('#wUndo').addEventListener('click', () => pad.undo());
  $('#wClear').addEventListener('click', () => pad.clear());
  $('#wCheck').addEventListener('click', () => {
    const r = pad.score();
    const st = $('#wStatus');
    if (!r) { st.textContent = '먼저 글자를 써 주세요!'; return; }
    const stars = r.score >= 80 ? '⭐⭐⭐' : r.score >= 62 ? '⭐⭐' : '⭐';
    const msg = r.score >= 80 ? '훌륭해요!' : r.score >= 62 ? '좋아요! 조금만 더 비슷하게.' : '모양을 다시 확인해 봐요.';
    const cnt = r.got === r.expected ? `획수 정확 (${r.expected}획)` : `획수: ${r.got}획 (정답 ${r.expected}획)`;
    st.innerHTML = `<b>${stars} ${r.score}점</b> · ${msg}<br><small>${cnt}</small>`;
    st.className = `write-status ${r.score >= 62 ? 'good' : 'bad'}`;
    sfx(r.score >= 62);
    // 요음: 큰 글자를 잘 쓰면 작은 글자로, 작은 글자까지 쓰면 합쳐서 읽어 보기
    if (isCombo() && r.score >= 62) {
      if (step === 0) { st.innerHTML += '<br><small>잠시 후 작은 글자로 넘어가요 ›</small>'; const c0 = cur; setTimeout(() => { if (cur === c0 && step === 0) { step = 1; loadPad(); } }, 1300); }
      else {
        const e = KANA_BY_CHAR.get(cur);
        st.innerHTML += `<br><b class="yoon-done">🎉 <span lang="ja">${cur}</span> 완성! ${e ? `${esc(e.r)} [${esc(e.ko)}]` : ''} — 소리 내어 따라 읽어 보세요</b>`;
        setTimeout(() => speak(cur), 400);
      }
    }
  });
  const move = (d) => { const a = allChars(); const i = a.indexOf(cur); const n = a[(i + d + a.length) % a.length]; cur = n; drawChips(); select(n); };
  $('#wPrev').addEventListener('click', () => move(-1));
  $('#wNext').addEventListener('click', () => move(1));
  setScript(script);
  onCleanup(() => pad && pad.destroy());
}

// =========================================================
//  퀴즈 설정
// =========================================================
let session = null; // 진행 중인 퀴즈

function renderQuizSetup({ source: src0, folder: f0 } = {}) {
  const s = store.get('settings');
  let level = s.level, script = s.script, count = s.count, instant = s.instant;
  let source = src0 || s.quizSource || 'kana';
  let folder = f0 || s.vocabFolder;
  if (!vocab.folder(folder)) folder = (vocab.flat().find((f) => vocab.wordsIn(f.id, true).length) || {}).id;
  const draw = () => {
    const c = splitCounts(count);
    const srcSeg = `
      <div class="seg wide src-seg" id="srcSeg">
        <button data-src="kana" class="${source === 'kana' ? 'on' : ''}">あ 가나 퀴즈</button>
        <button data-src="vocab" class="${source === 'vocab' ? 'on' : ''}">📒 내 단어장</button>
      </div>`;
    const tail = `
      <h2 class="setup-label">문제 수</h2>
      <div class="seg wide" id="countSeg">
        ${COUNTS.map((n) => `<button data-n="${n}" class="${count === n ? 'on' : ''}">${n}</button>`).join('')}
      </div>
      <p class="mix">객관식 <b>${c.mc}</b> · 주관식 <b>${c.sa}</b> · 서술형 <b>${c.es}</b></p>
      <label class="switch-row">
        <span><b>바로 채점</b><small>${instant ? '한 문제 풀 때마다 정답과 해설을 바로 보여줘요' : '시험처럼 끝까지 푼 뒤 한꺼번에 채점해요'}</small></span>
        <input type="checkbox" id="instantSw" ${instant ? 'checked' : ''}><i class="switch"></i>
      </label>`;
    const bind = () => {
      $$('#srcSeg button').forEach((b) => b.addEventListener('click', () => { source = b.dataset.src; store.setting('quizSource', source); draw(); }));
      $$('#countSeg button').forEach((b) => b.addEventListener('click', () => { count = +b.dataset.n; store.setting('count', count); draw(); }));
      $('#instantSw')?.addEventListener('change', (e) => { instant = e.target.checked; store.setting('instant', instant); draw(); });
    };
    if (source === 'vocab') {
      const n = folder ? vocab.wordsIn(folder, true).length : 0;
      view.innerHTML = `
      <header class="page-head"><h1>퀴즈</h1></header>
      <section class="setup">
        ${srcSeg}
        <h2 class="setup-label">단어장 폴더 <small class="muted">(하위 폴더 포함)</small></h2>
        ${folderPickerHtml(folder)}
        ${vocab.flat().length ? `
        ${tail}
        ${n && n < 4 ? '<p class="warn small">⚠️ 단어가 4개보다 적으면 보기 일부를 기본 단어로 채워요. 단어를 더 넣으면 퀴즈가 더 좋아져요.</p>' : ''}
        ${n && n < count ? `<p class="muted small">이 폴더에는 단어가 ${n}개라서 같은 단어가 다른 유형으로 여러 번 나올 수 있어요.</p>` : ''}
        <button class="btn primary big" id="startBtn" ${n ? '' : 'disabled'}>시작하기</button>` : ''}
      </section>`;
      bind();
      $$('.vpick-item').forEach((b) => b.addEventListener('click', () => { folder = b.dataset.fid; store.setting('vocabFolder', folder); draw(); }));
      $('#startBtn')?.addEventListener('click', () => {
        const cfg = vocabQuizConfig(folder, count);
        if (!cfg) { toast('단어가 있는 폴더를 골라 주세요'); return; }
        startQuiz(cfg);
      });
      return;
    }
    view.innerHTML = `
    <header class="page-head"><h1>퀴즈</h1></header>
    <section class="setup">
      ${srcSeg}
      <h2 class="setup-label">레벨</h2>
      <div class="levels">
        ${Object.entries(LEVELS).map(([k, v]) => `
          <button class="level-card ${level === k ? 'on' : ''}" data-level="${k}">
            <span class="lv-emoji">${v.emoji}</span>
            <span class="lv-body"><b>${v.label}</b><small>${esc(v.desc)}</small><em>${esc(v.detail)}</em></span>
            <span class="lv-check">✓</span>
          </button>`).join('')}
      </div>
      <h2 class="setup-label">글자 종류</h2>
      <div class="seg wide" id="scriptSeg">
        ${Object.entries(SCRIPT_LABEL).map(([k, v]) => `<button data-s="${k}" class="${script === k ? 'on' : ''}">${k === 'both' ? '둘 다' : v}</button>`).join('')}
      </div>
      <h2 class="setup-label">문제 수</h2>
      <div class="seg wide" id="countSeg">
        ${COUNTS.map((n) => `<button data-n="${n}" class="${count === n ? 'on' : ''}">${n}</button>`).join('')}
      </div>
      <p class="mix">객관식 <b>${c.mc}</b> · 주관식 <b>${c.sa}</b> · 서술형 <b>${c.es}</b></p>
      <label class="switch-row">
        <span><b>바로 채점</b><small>${instant ? '한 문제 풀 때마다 정답과 해설을 바로 보여줘요' : '시험처럼 끝까지 푼 뒤 한꺼번에 채점해요'}</small></span>
        <input type="checkbox" id="instantSw" ${instant ? 'checked' : ''}><i class="switch"></i>
      </label>
      ${!hasJapaneseVoice() && ttsSupported() ? '<p class="warn small">⚠️ 일본어 음성이 감지되지 않았어요. 듣기 문제는 설정 > 음성에서 확인해 보세요.</p>' : ''}
      <button class="btn primary big" id="startBtn">시작하기</button>
      <details class="howto">
        <summary>입력 방법 안내</summary>
        <ul>
          <li><b>가나로 답하는 문제</b>: 아래에 섞여 나오는 글자를 눌러서 입력해요. 로마자로 치면 자동으로 바뀌는 기능은 없어요. (글자를 알아야 풀 수 있게!)</li>
          <li>작은 글자(ゃ·っ 등)와 비슷하게 생긴 글자도 섞여 있으니 모양을 잘 보고 골라요. <b>⌫</b>로 한 글자, <b>🗑</b>로 전부 지울 수 있어요.</li>
          <li><b>✍️ 손글씨 문제</b>: 칸 안에 직접 써서 제출해요. 획수까지 맞아야 정답이에요.</li>
          <li><b>읽기(로마자) 입력칸</b>: 헵번식(shi, chi, tsu)이 기본이지만 si, ti, tu도 정답 처리돼요. 한 글자 발음은 한글(카, 시)로 써도 돼요.</li>
        </ul>
      </details>
    </section>`;
    bind();
    $$('.level-card').forEach((b) => b.addEventListener('click', () => { level = b.dataset.level; store.setting('level', level); draw(); }));
    $$('#scriptSeg button').forEach((b) => b.addEventListener('click', () => { script = b.dataset.s; store.setting('script', script); draw(); }));
    $('#startBtn').addEventListener('click', () => startQuiz({ level, script, count, seed: newSeed() }));
  };
  draw();
}

const newSeed = () => (Math.floor(Math.random() * 2 ** 31) ^ Date.now()) >>> 0;

// 레벨/글자 라벨 (단어장 퀴즈 포함)
const VOCAB_LV = { label: '단어장', emoji: '📒', desc: '', detail: '' };
const lvInfo = (l) => LEVELS[l] || VOCAB_LV;
const scLabel = (sc, fn) => (sc === 'vocab' ? (fn || '내 단어장') : SCRIPT_LABEL[sc] || '');

// 결과 데이터 → 퀴즈 설정 (다시 풀기/도전하기에 사용)
function configFromPayload(p, extra = {}) {
  const base = { level: p.l, script: p.sc, count: p.n, seed: p.s, gen: p.g || 1 };
  if (p.w) Object.assign(base, { words: unpackWords(p.w), folderName: p.fn, folderId: p.fid });
  return { ...base, ...extra };
}

// 단어장 폴더로 퀴즈 설정 만들기
function vocabQuizConfig(folderId, count) {
  const fw = folderWordsForQuiz(folderId);
  if (!fw || !fw.words.length) return null;
  const seed = newSeed();
  const words = makeRng(seed ^ 0x5bd1e995).shuffle(fw.words).slice(0, Math.max(count, 4))
    .map((w) => ({ word: w.word, kana: w.kana, romaji: w.romaji, meaning: w.meaning, example: w.example || '', exampleMeaning: w.exampleMeaning || '', id: w.id }));
  return { level: 'vocab', script: 'vocab', count, seed, words, folderName: fw.folder.name, folderId };
}

function startQuiz(config, { instant } = {}) {
  const questions = generateAny(config);
  session = {
    config, questions, instant: instant ?? store.setting('instant'),
    answers: Array(questions.length).fill(null), results: Array(questions.length).fill(null),
    hints: Array(questions.length).fill(false), i: 0, start: Date.now(), combo: 0, maxCombo: 0, done: false,
  };
  // iOS: 사용자 탭 안에서 첫 소리를 재생해야 해요
  const q0 = questions[0];
  if (q0 && q0.audio && q0.autoPlay) speak(q0.audio);
  location.hash = '#/quiz/play';
}


// ---------- 가나 패드 (화면 키보드) ----------
// 예전에는 입력칸 아래에 '작은 글자(ぁぃぅ…)'만 있는 보조 키가 있어서,
// 초보자가 ぃ를 い로 착각해 누르면 오답 처리되는 문제가 있었어요. → 보통 크기 50음 패드로 교체
const PAD_ROWS = ['あいうえお', 'かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの', 'はひふへほ', 'まみむめも', 'や ゆ よ', 'らりるれろ', 'わ を ん'];
const DAKU_NEXT = {};
'かがきぎくぐけげこごさざしじすずせぜそぞただちぢつづてでとどはばひびふぶへべほぼ'.match(/../g).forEach((p) => { DAKU_NEXT[p[0]] = p[1]; DAKU_NEXT[p[1]] = p[0]; });
'ぱばぴびぷぶぺべぽぼ'.match(/../g).forEach((p) => { DAKU_NEXT[p[0]] = p[1]; });
const HANDAKU_NEXT = {};
['はばぱ', 'ひびぴ', 'ふぶぷ', 'へべぺ', 'ほぼぽ'].forEach(([a, b, c]) => { HANDAKU_NEXT[a] = c; HANDAKU_NEXT[b] = c; HANDAKU_NEXT[c] = a; });
const SMALL_NEXT = {};
'あぁいぃうぅえぇおぉやゃゆゅよょつっわゎ'.match(/../g).forEach((p) => { SMALL_NEXT[p[0]] = p[1]; SMALL_NEXT[p[1]] = p[0]; });

// 50음 순서 표는 위치만 보고도 답을 짐작할 수 있어서(ta → た행 첫 칸),
// 정답 글자 + 헷갈리는 글자 + 아무 글자를 섞은 '글자 고르기'로 바꿨어요. (모양을 알아봐야 고를 수 있게)
const isKataCh = (c) => /[ァ-ヺ]/.test(c);
// 손글씨 비교 대상: 같은 종류(히라/가타)의 기본·탁음 글자 한 글자씩
function hwCandidates(ch) {
  const k = isKataCh(ch);
  return KANA.filter((e) => e.group === 'basic' || e.group === 'dakuten' || e.group === 'handakuten')
    .map((e) => (k ? e.k : e.h)).filter((c) => c && [...c].length === 1 && hasStrokes(c));
}
const sameScript = (c, like) => (isKataCh(like) ? hiraToKata(c) : kataToHira(c));
function strHash(str) { let h = 2166136261; for (const ch of str) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
// 모양이 비슷한 히라가나 (가타카나는 CONFUSABLES 사용)
const HIRA_LOOKALIKE = ['らちろる', 'るろ', 'ぬめ', 'ねれわ', 'はほけ', 'さちき', 'いこりに', 'あおめ', 'しつ', 'くへ', 'たなに', 'まよほ', 'うつ', 'そろ', 'すむ', 'こに', 'ゆは'];
function kanaBankChars(q) {
  const ans = [...new Set([...String(q.answerText)].filter((c) => /[ぁ-ゖァ-ヺー]/.test(c)))];
  const rng = makeRng(strHash(`${q.type}|${q.answerText}`));
  const near = [];
  const add = (c, like) => { if (!c) return; const x = sameScript(c, like); if (!ans.includes(x) && !near.includes(x)) near.push(x); };
  ans.forEach((c) => {
    if (c === 'ー') return;
    const h = kataToHira(c);
    add(SMALL_NEXT[h], c); add(DAKU_NEXT[h], c); add(HANDAKU_NEXT[h], c);
    CONFUSABLES.forEach((g) => { if (g.set.some((x) => kataToHira(x) === h)) g.set.forEach((x) => add(x, c)); });
    HIRA_LOOKALIKE.forEach((g) => { if (g.includes(h)) [...g].forEach((x) => add(x, c)); });
  });
  const total = Math.max(12, Math.min(24, ans.length + 8));
  const decoys = rng.shuffle(near).slice(0, Math.max(0, Math.min(near.length, total - ans.length - 2)));
  const scripts = ans.filter((c) => c !== 'ー');
  let guard = 0;
  while (ans.length + decoys.length < total && guard++ < 200) {
    const like = scripts.length ? rng.pick(scripts) : 'あ';
    const e = rng.pick(BASIC);
    const x = isKataCh(like) ? e.k : e.h;
    if (x && !ans.includes(x) && !decoys.includes(x)) decoys.push(x);
  }
  return rng.shuffle([...ans, ...decoys]);
}
function kanaPadHtml(q) {
  const keys = kanaBankChars(q).map((k) => `<button type="button" data-k="${k}" lang="ja">${k}</button>`).join('');
  return `<div class="pad-tools2">
      <button type="button" class="tool-key" data-k="⌫" aria-label="한 글자 지우기"><b>⌫</b><small>한 글자 지우기</small></button>
      <button type="button" class="tool-key" data-k="CLR" aria-label="모두 지우기"><b>🗑</b><small>모두 지우기</small></button>
    </div>
    <div class="pad-keys bank">${keys}</div>
    <p class="pad-help">순서를 섞어 두었어요. 글자 모양을 보고 골라 주세요.</p>`;
}

function applyPadKey(value, k) {
  const chars = [...value];
  const last = chars[chars.length - 1];
  const swap = (map) => {
    if (!last) return value;
    const n = map[kataToHira(last)];
    if (!n) { toast('바로 앞 글자에는 쓸 수 없어요'); return value; }
    chars[chars.length - 1] = /[゠-ヿ]/.test(last) ? hiraToKata(n) : n;
    return chars.join('');
  };
  if (k === '⌫') return chars.slice(0, -1).join('');
  if (k === '゛') return swap(DAKU_NEXT);
  if (k === '゜') return swap(HANDAKU_NEXT);
  if (k === '小') return swap(SMALL_NEXT);
  return value + k;
}

// =========================================================
//  퀴즈 풀기
// =========================================================
function renderPlay({ autoplay = false } = {}) {
  if (!session || session.done) { location.replace('#/quiz'); return; }
  const S = session;
  const q = S.questions[S.i];
  const n = S.questions.length;
  const answered = S.results[S.i] !== null && S.instant;
  const prevCat = S.i > 0 ? S.questions[S.i - 1].cat : null;
  const catStart = prevCat !== q.cat;
  const elapsed = () => { const s = Math.floor((Date.now() - S.start) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  view.innerHTML = `
  <header class="quiz-top">
    <button class="icon-btn" id="quitBtn" aria-label="그만두기">✕</button>
    <div class="qbar"><i style="width:${((S.i + (answered ? 1 : 0)) / n) * 100}%"></i></div>
    <span class="qcount">${S.i + 1}/${n}</span>
  </header>
  <div class="quiz-meta">
    <span class="cat-badge cat-${q.cat}">${CAT_LABEL[q.cat]}</span>
    <span class="type-lb">${esc(q.typeLabel)}</span>
    <span class="spacer"></span>
    ${S.instant && S.combo >= 2 ? `<span class="combo">🔥 ${S.combo}연속</span>` : ''}
    <span class="timer" id="timer">⏱ ${elapsed()}</span>
  </div>
  ${catStart ? `<div class="sec-intro">${q.cat === 'mc' ? '📝 객관식 — 알맞은 답을 고르세요' : q.cat === 'sa' ? '✏️ 주관식 — 답을 직접 입력하세요' : '📄 서술형 — 문장·표현 단위로 길게 써 보세요'}</div>` : ''}
  <section class="qcard">
    <p class="q-prompt">${esc(q.prompt)}</p>
    ${q.display ? `<div class="q-display ${[...q.display].length > 4 ? 'long' : ''}" lang="ja">${markSmall(esc(q.display))}</div>${smallTags(q.display) ? `<div class="q-tags">${smallTags(q.display)}</div>` : ''}` : ''}
    ${q.displayHtml ? `<div class="q-display html">${markSmall(q.displayHtml)}</div>` : ''}
    ${q.audio ? `<div class="q-audio">
      <button class="audio-big" data-speak="${esc(q.audio)}" aria-label="다시 듣기">🔊</button>
      <button class="audio-slow" data-speak="${esc(q.audio)}" data-slow="1">🐢 천천히</button></div>` : ''}
    <div id="answerArea"></div>
    <div id="hintArea"></div>
  </section>
  <div id="feedback"></div>
  <footer class="quiz-actions" id="actions"></footer>`;

  const timer = setInterval(() => { const t = $('#timer'); if (t) t.textContent = `⏱ ${elapsed()}`; }, 1000);
  onCleanup(() => clearInterval(timer));
  $('#quitBtn').addEventListener('click', () => {
    if (confirm('퀴즈를 그만둘까요? 지금까지 푼 내용은 저장되지 않아요.')) { session = null; location.hash = '#/quiz'; }
  });

  const area = $('#answerArea');
  if (q.cat === 'mc') {
    area.innerHTML = `<div class="options ${q.options.some((o) => o.ja) ? 'ja-opts' : ''}">${q.options.map((o, i) => `
      <button class="opt" data-i="${i}" ${o.ja ? 'lang="ja"' : ''}><span class="opt-no">${'ABCD'[i]}</span><span class="opt-l">${o.ja ? markSmall(esc(o.label)) : esc(o.label)}</span>${o.sub ? `<span class="opt-sub">${esc(o.sub)}</span>` : ''}${o.ja && smallList(o.label).length ? `<span class="opt-tag">${smallList(o.label).map((c) => `작은 ${c}`).join(' · ')}</span>` : ''}</button>`).join('')}</div>`;
    const opts = $$('.opt', area);
    const sel = S.answers[S.i];
    if (sel !== null) opts[sel]?.classList.add('selected');
    if (S.hints[S.i]) applyFiftyFifty(q, opts);
    opts.forEach((b) => b.addEventListener('click', () => {
      if (S.instant && S.results[S.i] !== null) return;
      const i = +b.dataset.i;
      S.answers[S.i] = i;
      opts.forEach((x) => x.classList.toggle('selected', x === b));
      if (S.instant) submitCurrent();
      else drawActions();
    }));
  } else if (q.input.mode === 'draw') {
    const locked = S.instant && S.results[S.i] !== null;
    area.innerHTML = `
      <div class="hw-box">
        <div class="hw-pad ${locked ? 'locked' : ''}" id="hwPad"></div>
        <div class="hw-tools">
          <button type="button" class="btn ghost" id="hwUndo" ${locked ? 'disabled' : ''}>↶ 한 획 취소</button>
          <button type="button" class="btn ghost" id="hwClear" ${locked ? 'disabled' : ''}>🗑 지우기</button>
        </div>
        <p class="hw-status" id="hwStatus">칸 안에 손가락으로 크게 써 주세요</p>
      </div>`;
    let hp = null;
    const save = () => {
      if (!hp.strokes.length) { S.answers[S.i] = null; $('#hwStatus').textContent = '칸 안에 손가락으로 크게 써 주세요'; drawActions(); return; }
      const r = hp.score() || { score: 0 };
      // 가장 비슷한 글자 찾기 (다른 글자를 써도 점수가 나오던 문제 → 정답 글자가 제일 비슷해야 정답)
      const cands = hwCandidates(q.input.char);
      let best = q.input.char, bestSc = r.score;
      // 다른 글자가 '획수도 같고 6점 이상 확실히 더 비슷할 때'만 그 글자로 판단 (조금 삐뚤게 쓴 정답이 오답 처리되지 않게)
      cands.forEach((c) => {
        if (c === q.input.char || strokeCount(c) !== hp.strokes.length) return;
        const sc = scoreStrokes(hp.strokes, c);
        if (sc && sc.score >= r.score + 6 && sc.score > bestSc) { bestSc = sc.score; best = c; }
      });
      const path = hp.strokes.map((st) => st.filter((_, j) => j % 2 === 0 || j === st.length - 1).map((p) => `${Math.round(p[0])},${Math.round(p[1])}`).join(' ')).join(';');
      S.answers[S.i] = `hw:${r.score}:${hp.strokes.length}:${best}:${path}`;
      $('#hwStatus').textContent = `${hp.strokes.length}획 썼어요`;
      drawActions();
    };
    hp = new WritePad($('#hwPad'), q.input.char, { guide: false, onChange: () => save() });
    hp.guide.remove(); // 정답 모양이 화면(HTML)에 남지 않게
    hp.canvas.setAttribute('aria-label', '손글씨 입력 칸');
    onCleanup(() => hp.destroy());
    const prev = parseHw(S.answers[S.i]);
    if (prev && prev.strokes.length) { hp.strokes = prev.strokes; hp.redraw(); $('#hwStatus').textContent = `${prev.strokes.length}획 썼어요`; }
    $('#hwUndo').addEventListener('click', () => hp.undo());
    $('#hwClear').addEventListener('click', () => hp.clear());
  } else {
    const inp = q.input;
    const isKana = inp.mode === 'kana';
    area.innerHTML = `
      <div class="answer-box ${inp.long ? 'long' : ''}">
        <input id="ans" class="ans-input ${isKana ? 'kana-only' : ''}" type="text" inputmode="${isKana ? 'none' : 'text'}" ${isKana ? 'readonly' : ''} autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"
          placeholder="${isKana ? '아래에서 글자를 골라 입력하세요' : esc(inp.placeholder)}" ${isKana ? 'lang="ja"' : ''} value="${esc(S.answers[S.i] ?? '')}">
      </div>
      ${isKana ? '<div class="kana-pad" id="kanaPad"></div>' : ''}<div class="small-notice" id="smallNotice" aria-live="polite"></div>`;
    const el = $('#ans');
    const locked = () => S.instant && S.results[S.i] !== null;
    if (isKana) {
      // 가나로 답하는 문제는 로마자 자동 변환 없이 글자를 직접 골라야 해요 ('sa'를 치면 さ가 되면 문제가 아니니까)
      const pad = $('#kanaPad');
      if (locked()) pad.hidden = true; else pad.innerHTML = kanaPadHtml(q);
      // pointerdown 으로 입력하면 화면을 스크롤하려고 패드를 짚기만 해도 글자가 들어갔어요 → 탭(click)으로만 입력
      pad.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-k]');
        if (!btn || locked()) return;
        const k = btn.dataset.k;
        el.value = k === 'CLR' ? '' : applyPadKey(el.value, k);
        S.answers[S.i] = el.value; drawActions();
      });
    } else {
      el.addEventListener('input', () => { S.answers[S.i] = el.value; drawActions(); });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          if (locked()) { goNext(); return; }
          if (el.value.trim()) { if (S.instant) submitCurrent(); else goNext(); }
        }
      });
      if (!locked()) setTimeout(() => { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }, 50);
    }
    if (S.hints[S.i]) $('#hintArea').innerHTML = `<p class="hint">💡 ${esc(q.hint)}</p>`;
  }

  function applyFiftyFifty(qq, opts) {
    const wrong = opts.filter((o) => +o.dataset.i !== qq.answerIndex);
    // 결정적으로 두 개 제거 (문제 번호 기준)
    [wrong[qq.no % wrong.length], wrong[(qq.no + 1) % wrong.length]].forEach((o) => { o.disabled = true; o.classList.add('removed'); });
  }

  function useHint() {
    S.hints[S.i] = true;
    if (q.cat === 'mc') applyFiftyFifty(q, $$('.opt'));
    else $('#hintArea').innerHTML = `<p class="hint">💡 ${esc(q.hint)}</p>`;
    drawActions();
  }

  function submitCurrent() {
    const ans = q.cat === 'mc' ? S.answers[S.i] : (S.answers[S.i] ?? '').trim();
    const r = grade(q, S.answers[S.i]);
    S.results[S.i] = r;
    if (r.ok) { S.combo++; S.maxCombo = Math.max(S.maxCombo, S.combo); } else S.combo = 0;
    sfx(r.ok);
    showFeedback(r);
    drawActions();
    const bar = $('.qbar i'); if (bar) bar.style.width = `${((S.i + 1) / n) * 100}%`;
    const c = $('.combo'); if (c) c.remove();
    if (r.ok && S.combo >= 2) $('.quiz-meta .spacer').insertAdjacentHTML('afterend', `<span class="combo pop">🔥 ${S.combo}연속</span>`);
  }

  function showFeedback(r) {
    if (q.cat === 'mc') {
      $$('.opt').forEach((b) => {
        const i = +b.dataset.i;
        b.disabled = true;
        if (i === q.answerIndex) b.classList.add('correct');
        else if (i === S.answers[S.i]) b.classList.add('wrong');
      });
    } else if (q.input.mode === 'draw') {
      const hpEl = $('#hwPad'); if (hpEl) hpEl.classList.add('locked', r.ok ? 'correct' : 'wrong');
      $$('#hwUndo, #hwClear').forEach((b) => { b.disabled = true; });
    } else {
      const el = $('#ans'); el.readOnly = true; el.classList.add(r.ok ? 'correct' : 'wrong');
      const kp = $('#kanaPad'); if (kp) kp.hidden = true;
    }
    $('#feedback').innerHTML = `
      <section class="fb ${r.ok ? 'ok' : 'ng'}">
        <h3>${r.ok ? '⭕ 정답!' : '❌ 아쉬워요'}</h3>
        ${!r.ok ? `<p class="fb-ans">정답: <b lang="ja">${markSmall(esc(q.answerText))}</b> ${smallTags(q.answerText)}</p>` : ''}
        ${r.note ? `<p class="fb-note">${esc(r.note)}</p>` : ''}
        <div class="explain">${q.explain(S.answers[S.i])}</div>
        ${q.speakAfter || q.audio ? speakBtn(q.speakAfter || q.audio, '발음 듣기', 'small') : ''}
      </section>`;
    setTimeout(() => $('#feedback').scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
  }

  function goNext() {
    if (S.i < n - 1) {
      S.i++;
      renderPlay({ autoplay: true });
      window.scrollTo(0, 0);
    } else finishQuiz();
  }
  function goPrev() { if (S.i > 0) { S.i--; renderPlay(); window.scrollTo(0, 0); } }

  function drawActions() {
    const sn = $('#smallNotice');
    if (sn) {
      const l = smallList(S.answers[S.i]);
      sn.innerHTML = l.length ? `입력한 답에 <b>작은 글자</b>가 있어요: ${l.map((c) => `<span class="sk" lang="ja">${c}</span>`).join(' ')} <small>(${[...new Set(l.map((c) => SMALL_KIND[c]))].join(', ')})</small>` : '';
    }
    const act = $('#actions');
    const has = S.answers[S.i] !== null && S.answers[S.i] !== '';
    const graded = S.results[S.i] !== null;
    const last = S.i === n - 1;
    if (S.instant) {
      if (graded) act.innerHTML = `<button class="btn primary big" id="nextBtn">${last ? '결과 보기' : '다음 문제'}</button>`;
      else act.innerHTML = `
        <button class="btn ghost" id="hintBtn" ${S.hints[S.i] ? 'disabled' : ''}>💡 힌트${q.cat === 'mc' ? ' (50:50)' : ''}</button>
        <button class="btn ghost" id="skipBtn">모르겠어요</button>
        ${q.cat !== 'mc' ? `<button class="btn primary" id="checkBtn" ${has ? '' : 'disabled'}>확인</button>` : ''}`;
    } else {
      act.innerHTML = `
        <button class="btn ghost" id="prevBtn" ${S.i === 0 ? 'disabled' : ''}>‹ 이전</button>
        <button class="btn ghost" id="hintBtn" ${S.hints[S.i] ? 'disabled' : ''}>💡 힌트</button>
        <button class="btn primary" id="nextBtn">${last ? '제출하기' : '다음 ›'}</button>`;
    }
    $('#nextBtn')?.addEventListener('click', () => {
      if (!S.instant && last) {
        const empty = S.answers.filter((a) => a === null || a === '').length;
        if (empty && !confirm(`아직 안 푼 문제가 ${empty}개 있어요. 제출할까요?`)) return;
      }
      goNext();
    });
    $('#prevBtn')?.addEventListener('click', goPrev);
    $('#hintBtn')?.addEventListener('click', useHint);
    $('#checkBtn')?.addEventListener('click', submitCurrent);
    $('#skipBtn')?.addEventListener('click', () => { S.answers[S.i] = S.answers[S.i] || null; if (q.cat !== 'mc') S.answers[S.i] = ''; submitCurrent(); });
  }

  drawActions();
  if (answered) showFeedback(S.results[S.i]);
  if (autoplay && q.audio && q.autoPlay) speak(q.audio);
}

function finishQuiz() {
  const S = session;
  // 시험 모드: 마지막에 일괄 채점
  S.questions.forEach((q, i) => {
    if (S.results[i] === null) S.results[i] = grade(q, S.answers[i]);
  });
  const score = S.results.filter((r) => r.ok).length;
  S.questions.forEach((q, i) => store.record(q.chars || [], S.results[i].ok));
  store.addHistory({ date: Date.now(), level: S.config.level, script: S.config.script, fn: S.config.folderName, score, total: S.questions.length });
  const payload = {
    v: 1, g: S.config.words ? undefined : (S.config.gen ?? GEN), l: S.config.level, sc: S.config.script, n: S.config.count, s: S.config.seed, idx: S.config.idx || null,
    a: S.answers, t: Math.round((Date.now() - S.start) / 1000), h: S.hints.map((x) => (x ? 1 : 0)).join(''), c: S.maxCombo, d: Date.now(),
  };
  if (S.config.words) {
    Object.assign(payload, { w: packWords(S.config.words), fn: S.config.folderName, fid: S.config.folderId });
    // 틀린 단어는 단어장에서 '모름'으로 표시
    S.questions.forEach((q, i) => { if (!S.results[i].ok && q.wordId && vocab.word(q.wordId)) vocab.setStatus(q.wordId, 'unknown'); });
  }
  store.set('lastResult', payload);
  S.done = true;
  session = null;
  location.hash = '#/result';
}

// =========================================================
//  결과
// =========================================================
function buildResult(p) {
  const config = configFromPayload(p, { idx: p.idx || undefined });
  const qs = generateAny(config);
  const rows = qs.map((q, i) => {
    const a = p.a[i] ?? null;
    const r = grade(q, a);
    return { q, a, r, hint: p.h ? p.h[i] === '1' : false };
  });
  return { config, rows, score: rows.filter((x) => x.r.ok).length, total: rows.length };
}

function renderResult(p, { shared = false } = {}) {
  if (!p) { view.innerHTML = '<section class="pad center"><p>결과가 없어요.</p><a class="btn primary" href="#/quiz">퀴즈 풀러 가기</a></section>'; return; }
  const R = buildResult(p);
  let filter = p.f === 'wrong' ? 'wrong' : 'all';
  const pct = Math.round((R.score / Math.max(1, R.total)) * 100);
  const lv = lvInfo(p.l);
  const msg = pct === 100 ? '완벽해요! 🎉' : pct >= 80 ? '아주 잘했어요! 👏' : pct >= 60 ? '좋아요, 조금만 더! 💪' : pct >= 40 ? '복습하면 금방 늘어요 🙂' : '천천히 다시 해봐요 🌱';
  const cats = ['mc', 'sa', 'es'].map((c) => {
    const rs = R.rows.filter((x) => x.q.cat === c);
    return { key: c, label: CAT_LABEL[c], ok: rs.filter((x) => x.r.ok).length, total: rs.length };
  }).filter((c) => c.total);
  const wrongIdx = R.rows.map((x, i) => (x.r.ok ? -1 : i)).filter((i) => i >= 0);
  const isVocab = !!p.w;
  const wrongWords = isVocab ? [...new Map(R.rows.filter((x) => !x.r.ok && x.q.wordId !== undefined).map((x) => {
    const w = R.config.words.find((y) => y.id === x.q.wordId) || {}; return [w.word, w];
  })).values()].filter((w) => w.word) : [];
  const weak = isVocab ? [] : [...new Set(R.rows.filter((x) => !x.r.ok).flatMap((x) => x.q.chars || []))].filter((c) => KANA_BY_CHAR.has(c)).slice(0, 14);
  const t = p.t || 0;

  view.innerHTML = `
  <header class="result-top">
    <a class="icon-btn" href="#/quiz" aria-label="퀴즈로">‹</a>
    <h1>${shared ? '공유된 결과' : '퀴즈 결과'}</h1>
    <div class="seg small-seg" id="filterSeg" role="tablist" aria-label="보기 설정">
      <button data-f="all">전체</button><button data-f="wrong">틀린 문제</button>
    </div>
  </header>
  ${shared ? '<div class="shared-banner">친구가 공유한 퀴즈 결과예요. 같은 문제로 도전해 볼까요? 👇</div>' : ''}
  <section class="score-card">
    <div class="sc-top"><span class="lv-badge lv-${p.l} inv">${lv.emoji} ${lv.label}</span><span>${esc(scLabel(p.sc, p.fn))}</span></div>
    <div class="sc-main"><b>${R.score}</b><span>/ ${R.total}</span></div>
    <div class="sc-pct">${pct}점 · ${msg}</div>
    <div class="sc-cats">${cats.map((c) => `<div class="sc-cat"><small>${c.label}</small><div class="bar"><i style="width:${(c.ok / c.total) * 100}%"></i></div><b>${c.ok}/${c.total}</b></div>`).join('')}</div>
    <div class="sc-foot">⏱ ${Math.floor(t / 60)}분 ${t % 60}초${p.c >= 3 ? ` · 🔥 최대 ${p.c}연속` : ''}${p.h && p.h.includes('1') ? ` · 💡 힌트 ${p.h.split('').filter((x) => x === '1').length}회` : ''}</div>
  </section>
  ${wrongWords.length ? `<section class="card"><h3 class="card-title">다시 볼 단어 <small class="muted">${shared ? '' : '· 단어장에 \'모름\'으로 표시했어요'}</small></h3><div class="chip-row">${wrongWords.map((w) => `<span class="wchip"><b lang="ja">${esc(w.word)}</b><small>${esc(w.meaning)}</small></span>`).join('')}</div></section>` : ''}
  ${weak.length ? `<section class="card"><h3 class="card-title">복습할 글자</h3><div class="chip-row">${weak.map((c) => `<a class="kchip" lang="ja" href="#/char/${encodeURIComponent(c)}">${c}</a>`).join('')}</div></section>` : ''}
  <section class="result-actions">
    ${shared ? '<button class="btn primary" id="challengeBtn">같은 문제로 도전하기</button>' : `
    ${wrongIdx.length ? `<button class="btn primary" id="retryBtn">틀린 ${wrongIdx.length}문제 다시 풀기</button>` : ''}
    <button class="btn ghost" id="againBtn">같은 설정으로 새 퀴즈</button>`}
  </section>
  <h2 class="list-title" id="listTitle"></h2>
  <section id="qlist" class="qlist"></section>
  <div class="share-fab-wrap"><button class="share-fab" id="shareBtn">📤 공유하기</button></div>`;

  const drawList = () => {
    $$('#filterSeg button').forEach((b) => b.classList.toggle('on', b.dataset.f === filter));
    const rows = R.rows.map((x, i) => ({ ...x, i })).filter((x) => filter === 'all' || !x.r.ok);
    $('#listTitle').textContent = filter === 'all' ? `전체 문제 해설 (${R.total})` : `틀린 문제 해설 (${rows.length})`;
    $('#qlist').innerHTML = rows.length ? rows.map(({ q, a, r, hint, i }) => `
      <article class="qitem ${r.ok ? 'ok' : 'ng'}">
        <div class="qi-head">
          <span class="qi-mark">${r.ok ? '○' : '✕'}</span>
          <span class="qi-no">Q${i + 1}</span>
          <span class="cat-badge cat-${q.cat}">${CAT_LABEL[q.cat]}</span>
          <span class="qi-type">${esc(q.typeLabel)}</span>
          ${hint ? '<span class="qi-hint">💡</span>' : ''}
        </div>
        <p class="qi-prompt">${esc(q.prompt)}</p>
        ${q.display ? `<div class="qi-display" lang="ja">${markSmall(esc(q.display))} ${smallTags(q.display, { compact: true })}</div>` : ''}
        ${q.displayHtml ? `<div class="qi-display html">${markSmall(q.displayHtml)}</div>` : ''}
        ${q.audio ? `<div class="qi-audio">${speakBtn(q.audio, '문제 다시 듣기', 'small')}</div>` : ''}
        <dl class="qi-ans">
          <div class="${r.ok ? 'ok' : 'ng'}"><dt>내 답</dt><dd lang="ja">${markSmall(esc(userAnswerText(q, a)))}</dd></div>
          ${!r.ok ? `<div class="right"><dt>정답</dt><dd lang="ja">${markSmall(esc(q.answerText))} ${smallTags(q.answerText, { compact: true })}</dd></div>` : ''}
        </dl>
        ${r.note ? `<p class="fb-note">${esc(r.note)}</p>` : ''}
        <div class="explain">${q.explain(a)}</div>
      </article>`).join('') : '<div class="empty-state">🎉 틀린 문제가 없어요! 만점이에요.</div>';
  };
  drawList();
  $('#filterSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    filter = b.dataset.f;
    if (!shared) { const lr = store.get('lastResult'); if (lr) store.set('lastResult', { ...lr, f: filter }); }
    drawList();
  });

  $('#retryBtn')?.addEventListener('click', () => {
    const base = R.config.idx ? R.config.idx : null;
    const idx = wrongIdx.map((i) => (base ? base[i] : i));
    startQuiz(configFromPayload(p, { idx }));
  });
  $('#againBtn')?.addEventListener('click', () => {
    if (isVocab) {
      const cfg = p.fid && vocabQuizConfig(p.fid, p.n);
      startQuiz(cfg || configFromPayload(p, { seed: newSeed(), gen: GEN }));
    } else startQuiz(configFromPayload(p, { seed: newSeed(), gen: GEN }));
  });
  $('#challengeBtn')?.addEventListener('click', () => startQuiz(configFromPayload(p, { idx: p.idx || undefined })));
  $('#shareBtn').addEventListener('click', () => openShare(p, R, () => filter, { pct, msg, cats }));
}

// ---------- 공유 시트 ----------
function shareUrl(p, filter) {
  const payload = { ...p, f: filter };
  return `${location.origin}${location.pathname}#/r/${encodeState(payload)}`;
}

function openShare(p, R, getFilter, { pct, msg, cats }) {
  const filter = getFilter();
  const lv = lvInfo(p.l);
  const rows = R.rows.map((x, i) => ({ ...x, i })).filter((x) => filter === 'all' || !x.r.ok);
  const data = {
    title: `${lv.emoji} ${lv.label} 퀴즈 결과`,
    subtitle: `${scLabel(p.sc, p.fn)} · ${R.total}문제 · ${msg}`,
    score: R.score, total: R.total, percent: pct,
    cats: cats.map((c) => ({ label: c.label, ok: c.ok, total: c.total })),
    filterLabel: filter === 'all' ? '전체' : '틀린 문제만',
    dateText: new Date(p.d || Date.now()).toLocaleDateString('ko-KR'),
    items: rows.map(({ q, a, r, i }) => ({
      no: i + 1, ok: r.ok, cat: CAT_LABEL[q.cat], type: q.typeLabel, prompt: q.prompt,
      show: q.display ? q.display + smallText(q.display) : (q.displayHtml ? q.displayHtml.replace(/<[^>]+>/g, '') : q.audio ? '🔊 (듣기 문제)' : ''),
      user: userAnswerText(q, a), answer: q.answerText + smallText(q.answerText), note: r.note,
    })),
  };
  const url = shareUrl(p, filter);
  const text = `[가나도장] ${lv.label} 퀴즈 ${R.score}/${R.total} (${pct}점)! ${filter === 'wrong' ? '틀린 문제 해설' : '전체 해설'} 보기 👉`;
  let blob = null, file = null, objUrl = null;

  const close = modal(`
    <h2>결과 공유하기</h2>
    <p class="muted small">지금 보고 있는 <b>${filter === 'all' ? '전체 문제' : '틀린 문제만'}</b> 화면으로 공유돼요.</p>
    <div class="share-preview" id="sharePrev"><div class="spinner"></div></div>
    <div class="share-grid">
      <button class="share-opt kakao" id="sKakao"><span class="so-ico">💬</span>카카오톡</button>
      <button class="share-opt" id="sSave"><span class="so-ico">🖼️</span>이미지 저장</button>
      <button class="share-opt" id="sMore"><span class="so-ico">📤</span>다른 앱</button>
      <button class="share-opt" id="sLink"><span class="so-ico">🔗</span>링크 복사</button>
    </div>
    <p class="muted tiny center" id="shareTip">${isIOS ? '미리보기 이미지를 길게 눌러 ‘사진 앱에 저장’할 수도 있어요.' : ''}</p>
  `, { cls: 'sheet' });

  // 이미지 생성
  setTimeout(async () => {
    try {
      const cv = drawResult(data);
      blob = await canvasToBlob(cv);
      file = new File([blob], `kana-quiz-${Date.now()}.png`, { type: 'image/png' });
      objUrl = URL.createObjectURL(blob);
      const prev = $('#sharePrev');
      if (prev) prev.innerHTML = `<img src="${objUrl}" alt="퀴즈 결과 이미지">`;
    } catch (e) {
      const prev = $('#sharePrev'); if (prev) prev.innerHTML = '<p class="muted">이미지를 만들지 못했어요.</p>';
    }
  }, 30);
  const ready = () => { if (!file) { toast('이미지를 만드는 중이에요. 잠시만요!'); return false; } return true; };

  $('#sKakao').addEventListener('click', async () => {
    if (!ready()) return;
    try {
      if (kakaoEnabled()) { await kakaoShare({ file, title: data.title, description: `${R.score}/${R.total} (${pct}점) · ${data.filterLabel} 해설`, url }); return; }
      if (await shareFile(file, `${text} ${url}`)) return; // iOS 공유 시트 → 카카오톡 선택
      if (await shareLink(url, text)) return;
      await copyText(`${text} ${url}`); toast('링크를 복사했어요. 카카오톡에 붙여넣어 주세요!');
    } catch (e) { if (e && e.name !== 'AbortError') toast('공유를 완료하지 못했어요'); }
  });
  $('#sSave').addEventListener('click', async () => {
    if (!ready()) return;
    try {
      if (isIOS && canShareFiles(file)) { await shareFile(file); toast('공유 시트에서 ‘이미지 저장’을 누르세요'); return; }
      downloadBlob(blob, file.name); toast('이미지를 저장했어요');
    } catch (e) { if (e && e.name !== 'AbortError') downloadBlob(blob, file.name); }
  });
  $('#sMore').addEventListener('click', async () => {
    try {
      if (file && await shareFile(file, `${text} ${url}`)) return;
      if (await shareLink(url, text)) return;
      await copyText(url); toast('이 브라우저는 공유를 지원하지 않아 링크를 복사했어요');
    } catch (e) { /* 취소 */ }
  });
  $('#sLink').addEventListener('click', async () => {
    const ok = await copyText(url);
    toast(ok ? '링크를 복사했어요!' : '복사하지 못했어요');
  });
  onCleanup(() => { if (objUrl) URL.revokeObjectURL(objUrl); });
  return close;
}

// =========================================================
//  설정
// =========================================================
function renderSettings() {
  const s = store.get('settings');
  view.innerHTML = `
  <header class="page-head slim"><a class="icon-btn" href="#/" aria-label="홈으로">‹</a><h1>설정</h1><span></span></header>
  <section class="card">
    <h3 class="card-title">음성</h3>
    <label class="range-row">발음 속도 <b id="rateV">${s.rate.toFixed(2)}x</b>
      <input type="range" min="0.5" max="1.2" step="0.05" value="${s.rate}" id="rate"></label>
    <div class="row-btns">${speakBtn('こんにちは、ひらがなを べんきょうしましょう。', '음성 테스트', 'primary')}</div>
    <p class="muted small">${!ttsSupported() ? '⚠️ 이 브라우저는 음성 합성을 지원하지 않아요.' : hasJapaneseVoice() ? '✅ 일본어 음성을 찾았어요.' : '⚠️ 일본어 음성을 찾지 못했어요. iPhone: 설정 > 손쉬운 사용 > 읽기 및 말하기 > 음성 > 일본어에서 음성을 내려받을 수 있어요.'}</p>
  </section>
  <section class="card">
    <h3 class="card-title">퀴즈</h3>
    <label class="switch-row"><span><b>효과음</b><small>정답/오답 소리</small></span><input type="checkbox" id="sfxSw" ${s.sfx !== false ? 'checked' : ''}><i class="switch"></i></label>
    <label class="switch-row"><span><b>바로 채점</b><small>한 문제마다 정답·해설 보기</small></span><input type="checkbox" id="instSw" ${s.instant ? 'checked' : ''}><i class="switch"></i></label>
  </section>
  <section class="card">
    <h3 class="card-title">앱</h3>
    <button class="btn ghost full" id="installGuide">📲 홈 화면에 추가하는 방법</button>
    <button class="btn danger full" id="resetBtn">학습 기록 모두 지우기</button>
    <p class="muted small">학습 기록은 이 기기의 브라우저에만 저장돼요. (서버로 전송되지 않아요)</p>
  </section>
  <section class="card about">
    <h3 class="card-title">정보</h3>
    <p class="small">획순 데이터: <a href="https://kanjivg.tagaini.net" target="_blank" rel="noopener">KanjiVG</a> (Ulrich Apel, CC BY-SA 3.0)</p>
    <p class="small muted">발음은 기기에 내장된 음성 합성(Web Speech API)을 사용해요.</p>
  </section>`;
  $('#rate').addEventListener('input', (e) => { const v = +e.target.value; store.setting('rate', v); $('#rateV').textContent = `${v.toFixed(2)}x`; });
  $('#sfxSw').addEventListener('change', (e) => store.setting('sfx', e.target.checked));
  $('#instSw').addEventListener('change', (e) => store.setting('instant', e.target.checked));
  $('#installGuide').addEventListener('click', showInstallGuide);
  $('#resetBtn').addEventListener('click', () => {
    if (confirm('외운 글자, 퀴즈 기록, 통계가 모두 지워져요. (단어장은 그대로 남아요) 계속할까요?')) { store.reset(); toast('초기화했어요'); renderSettings(); }
  });
}

// =========================================================
//  라우터
// =========================================================
let ignoreNextHash = false;
function router() {
  if (ignoreNextHash) { ignoreNextHash = false; return; }
  const hash = location.hash.slice(1) || '/';
  const parts = hash.split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch (e) { return x; } });

  // 퀴즈 도중 이탈 확인
  if (session && !session.done && !(parts[0] === 'quiz' && parts[1] === 'play')) {
    const anyAnswered = session.answers.some((a) => a !== null && a !== '');
    if (anyAnswered && !confirm('퀴즈를 그만둘까요? 지금까지 푼 내용은 저장되지 않아요.')) {
      ignoreNextHash = true; location.hash = '#/quiz/play'; return;
    }
    session = null;
  }

  cleanups.forEach((f) => { try { f(); } catch (e) { /* noop */ } });
  cleanups = [];
  $$('.modal-wrap').forEach((m) => m.remove());

  const tab = parts[0] || 'home';
  const focus = (parts[0] === 'quiz' && parts[1] === 'play') || (parts[0] === 'vocab' && parts[1] === 'cards');
  document.body.classList.toggle('focus-mode', focus);
  $$('.tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === (tab === 'char' ? 'chart' : tab === 'result' || tab === 'r' ? 'quiz' : tab)));

  switch (parts[0]) {
    case undefined: renderHome(); break;
    case 'chart': renderChart(parts[1] === 'kata' ? 'kata' : 'hira'); break;
    case 'char': renderChar(parts[1]); break;
    case 'write': renderWrite(parts[1]); break;
    case 'quiz':
      if (parts[1] === 'play') renderPlay();
      else if (parts[1] === 'vocab') renderQuizSetup({ source: 'vocab', folder: parts[2] });
      else renderQuizSetup();
      break;
    case 'vocab':
      if (parts[1] === 'f' && parts[2]) renderVocabFolder(parts[2]);
      else if (parts[1] === 'cards' && parts[2]) renderFlashcards(parts[2]);
      else renderVocabRoot();
      break;
    case 'result': renderResult(store.get('lastResult')); break;
    case 'r': renderResult(decodeState(parts[1] || ''), { shared: true }); break;
    case 'settings': renderSettings(); break;
    default: renderHome();
  }
  window.scrollTo(0, 0);
}

// ---------- 시작 ----------
setupVocab({ view, $, $$, esc, toast, modal, speakBtn, onCleanup, markSmall, store });
if (store.setting('sfx') === undefined) store.setting('sfx', true);
initTTS();
window.addEventListener('hashchange', router);
router();

// iOS: 키보드가 올라올 때 하단 버튼 위치 보정
if (window.visualViewport) {
  const vv = window.visualViewport;
  const onVV = () => { document.documentElement.style.setProperty('--kb', `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`); };
  vv.addEventListener('resize', onVV); vv.addEventListener('scroll', onVV);
}

// 서비스 워커 (오프라인 지원)
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}

// 디버그/테스트용
window.__kana = { generateQuiz, generateAny, wordNotes, vocab };
