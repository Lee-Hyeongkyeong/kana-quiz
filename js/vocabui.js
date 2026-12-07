// =========================================================
//  단어장 화면: 폴더 목록 · 폴더 안 · 단어 추가/보기 · 플래시카드
// =========================================================
import { vocab, normalizeWord, readingFromRomaji, FOLDER_COLORS, FOLDER_ICONS } from './vocab.js';
import { kanaToRomaji, kanaToHangul, isKanaOnly } from './romaji.js';
import { speak } from './tts.js';

let C = null; // app.js 가 넘겨주는 공용 도구 { view, $, $$, esc, toast, modal, speakBtn, onCleanup, markSmall }
export function setupVocab(ctx) { C = ctx; }

const STATUS = { known: { label: '외움', cls: 'known' }, unknown: { label: '모름', cls: 'unknown' } };

// ---------- 공통 조각 ----------
function folderCard(f) {
  const st = vocab.stats(f.id);
  const subs = vocab.children(f.id).length;
  const pct = st.total ? Math.round((st.known / st.total) * 100) : 0;
  return `<a class="vfolder" href="#/vocab/f/${f.id}" style="--fc:${f.color}">
    <span class="vf-ico">${f.icon}</span>
    <span class="vf-name">${C.esc(f.name)}</span>
    <span class="vf-meta">단어 ${st.total}${subs ? ` · 폴더 ${subs}` : ''}</span>
    <span class="vf-bar"><i style="width:${pct}%"></i></span>
  </a>`;
}
function wordRow(w) {
  const s = STATUS[w.status];
  return `<button class="vword" data-wid="${w.id}">
    <span class="vw-main"><b lang="ja">${C.markSmall(C.esc(w.word))}</b>${w.kana !== w.word ? `<small lang="ja">${C.esc(w.kana)}</small>` : ''}</span>
    <span class="vw-mean">${C.esc(w.meaning)}</span>
    ${s ? `<span class="vw-st ${s.cls}">${s.label}</span>` : '<span class="vw-st new">NEW</span>'}
  </button>`;
}

// ---------- 루트 ----------
export function renderVocabRoot() {
  const folders = vocab.children(null);
  C.view.innerHTML = `
  <header class="page-head"><h1>단어장</h1>
    <div class="head-btns">
      <button class="icon-btn" id="vMenu" aria-label="백업 메뉴">⋯</button>
      <button class="icon-btn primary" id="vAdd" aria-label="새 폴더">＋</button>
    </div>
  </header>
  ${folders.length ? `
    <p class="muted small vsum">폴더 ${vocab.flat().length}개 · 단어 ${vocab.totalWords()}개</p>
    <section class="vfolders">${folders.map(folderCard).join('')}</section>`
    : `<section class="card empty-vocab">
      <div class="ev-ico">📒</div>
      <h2>나만의 단어장을 만들어 보세요</h2>
      <p class="muted">오른쪽 위 <b>＋</b>로 폴더를 만들고, 폴더 안에서 단어를 추가해요.<br>폴더 안에 폴더를 또 만들 수도 있어요.</p>
      <button class="btn primary" id="vFirst">＋ 첫 폴더 만들기</button>
      <button class="btn ghost" id="vSample">🌸 예시 단어장 넣어보기</button>
    </section>`}
  <p class="muted tiny center vnote">단어장은 이 기기에만 저장돼요. ⋯ 메뉴에서 백업 파일로 내보낼 수 있어요.</p>`;
  C.$('#vAdd').addEventListener('click', () => folderForm({ parent: null }));
  C.$('#vFirst')?.addEventListener('click', () => folderForm({ parent: null }));
  C.$('#vSample')?.addEventListener('click', () => { const f = vocab.addSample(); C.toast('예시 단어장을 만들었어요'); location.hash = `#/vocab/f/${f.id}`; });
  C.$('#vMenu').addEventListener('click', backupMenu);
}

function backupMenu() {
  const close = C.modal(`
    <h2>단어장 백업</h2>
    <p class="muted small">기기를 바꾸거나 브라우저 데이터를 지우면 단어장이 사라질 수 있어요. 가끔 백업해 두세요.</p>
    <button class="btn ghost full" id="bkExport">📤 백업 파일 내보내기 (.json)</button>
    <label class="btn ghost full file-btn">📥 백업 파일 가져오기<input type="file" id="bkImport" accept="application/json,.json"></label>
    <button class="btn ghost full" id="bkSample">🌸 예시 단어장 추가</button>`, { cls: 'sheet' });
  C.$('#bkExport').addEventListener('click', async () => {
    const blob = new Blob([JSON.stringify(vocab.exportData(), null, 2)], { type: 'application/json' });
    const name = `kana-dojo-vocab-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([blob], name, { type: 'application/json' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    C.toast('백업 파일을 저장했어요');
  });
  C.$('#bkImport').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const r = vocab.importData(JSON.parse(await f.text()));
      C.toast(`폴더 ${r.folders}개, 단어 ${r.words}개를 가져왔어요`); close(); renderVocabRoot();
    } catch (err) { C.toast(err.message || '가져오지 못했어요'); }
  });
  C.$('#bkSample').addEventListener('click', () => { vocab.addSample(); close(); C.toast('예시 단어장을 추가했어요'); renderVocabRoot(); });
}

// ---------- 폴더 안 ----------
export function renderVocabFolder(id) {
  const f = vocab.folder(id);
  if (!f) { location.replace('#/vocab'); return; }
  const path = vocab.path(id);
  const subs = vocab.children(id);
  const words = vocab.wordsIn(id);
  const deepCount = vocab.wordsIn(id, true).length;
  let filter = 'all';
  const back = f.parent ? `#/vocab/f/${f.parent}` : '#/vocab';
  C.view.innerHTML = `
  <header class="page-head vf-head" style="--fc:${f.color}">
    <a class="icon-btn" href="${back}" aria-label="뒤로">‹</a>
    <div class="vf-title">
      <nav class="crumbs"><a href="#/vocab">단어장</a>${path.slice(0, -1).map((p) => ` › <a href="#/vocab/f/${p.id}">${C.esc(p.name)}</a>`).join('')}</nav>
      <h1><span class="vf-ico sm">${f.icon}</span>${C.esc(f.name)}</h1>
    </div>
    <div class="head-btns">
      <button class="icon-btn" id="fMenu" aria-label="폴더 메뉴">⋯</button>
      <button class="icon-btn primary" id="fAdd" aria-label="추가">＋</button>
    </div>
  </header>
  ${subs.length ? `<h2 class="v-sec">폴더</h2><section class="vfolders">${subs.map(folderCard).join('')}</section>` : ''}
  <div class="v-sec-row">
    <h2 class="v-sec">단어 <span class="muted">${words.length}</span></h2>
    ${words.length ? `<div class="seg small-seg" id="wFilter"><button data-f="all" class="on">전체</button><button data-f="unknown">모름</button><button data-f="known">외움</button><button data-f="new">NEW</button></div>` : ''}
  </div>
  <section class="vwords" id="vWords"></section>
  ${!words.length && !subs.length ? `<section class="card empty-vocab small-empty"><p>아직 비어 있어요. 오른쪽 위 <b>＋</b>로 단어나 폴더를 추가해 보세요.</p><button class="btn primary" id="emptyAdd">＋ 단어 추가</button></section>` : ''}
  <div class="vfab-wrap">
    <a class="vfab play ${deepCount ? '' : 'disabled'}" href="${deepCount ? `#/vocab/cards/${id}` : '#'}" id="fabPlay" aria-label="플래시카드">▶<span>카드</span></a>
    <a class="vfab quiz ${deepCount ? '' : 'disabled'}" href="${deepCount ? `#/quiz/vocab/${id}` : '#'}" id="fabQuiz" aria-label="퀴즈">🎯<span>퀴즈</span></a>
  </div>`;

  const drawWords = () => {
    const list = words.filter((w) => filter === 'all' || (filter === 'new' ? !w.status : w.status === filter));
    C.$('#vWords').innerHTML = list.length ? list.map(wordRow).join('') : (words.length ? '<p class="muted center small">해당하는 단어가 없어요.</p>' : '');
  };
  drawWords();
  C.$('#wFilter')?.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    filter = b.dataset.f; C.$$('#wFilter button').forEach((x) => x.classList.toggle('on', x === b)); drawWords();
  });
  C.$('#vWords').addEventListener('click', (e) => { const b = e.target.closest('[data-wid]'); if (b) wordDetail(b.dataset.wid); });
  ['#fabPlay', '#fabQuiz'].forEach((s) => C.$(s).addEventListener('click', (e) => { if (!deepCount) { e.preventDefault(); C.toast('먼저 단어를 추가해 주세요'); } }));
  C.$('#emptyAdd')?.addEventListener('click', () => wordForm({ folder: id }));
  C.$('#fAdd').addEventListener('click', () => {
    const close = C.modal(`
      <h2>무엇을 추가할까요?</h2>
      <div class="add-choice">
        <button id="chWord"><span>🔤</span><b>단어</b><small>단어 · 뜻 · 읽기 · 예문</small></button>
        <button id="chFolder"><span>📁</span><b>폴더</b><small>이 폴더 안에 새 폴더</small></button>
      </div>`, { cls: 'sheet' });
    C.$('#chWord').addEventListener('click', () => { close(); setTimeout(() => wordForm({ folder: id }), 260); });
    C.$('#chFolder').addEventListener('click', () => { close(); setTimeout(() => folderForm({ parent: id }), 260); });
  });
  C.$('#fMenu').addEventListener('click', () => {
    const close = C.modal(`
      <h2>${f.icon} ${C.esc(f.name)}</h2>
      <button class="btn ghost full" id="fmEdit">✏️ 이름 · 색 · 기호 바꾸기</button>
      <button class="btn danger full" id="fmDel">🗑 폴더 삭제</button>`, { cls: 'sheet' });
    C.$('#fmEdit').addEventListener('click', () => { close(); setTimeout(() => folderForm({ folder: f }), 260); });
    C.$('#fmDel').addEventListener('click', () => {
      const inner = vocab.descendantIds(id).length - 1;
      if (!confirm(`'${f.name}' 폴더를 삭제할까요?\n안에 있는 단어 ${deepCount}개${inner ? `와 하위 폴더 ${inner}개` : ''}도 함께 지워져요.`)) return;
      vocab.deleteFolder(id); close(); C.toast('폴더를 삭제했어요'); location.hash = back;
    });
  });
}

// ---------- 폴더 만들기 / 고치기 ----------
function folderForm({ parent = null, folder = null }) {
  let color = folder ? folder.color : FOLDER_COLORS[(vocab.flat().length) % FOLDER_COLORS.length];
  let icon = folder ? folder.icon : '📁';
  const close = C.modal(`
    <h2>${folder ? '폴더 고치기' : '새 폴더'}</h2>
    ${parent ? `<p class="muted small">위치: ${vocab.path(parent).map((p) => C.esc(p.name)).join(' › ')}</p>` : ''}
    <div class="ff-preview" id="ffPrev"></div>
    <label class="field"><span>폴더 이름</span><input id="ffName" maxlength="30" placeholder="예) JLPT N5, 여행 회화" value="${C.esc(folder ? folder.name : '')}"></label>
    <div class="field"><span>색</span><div class="swatches" id="ffColors">${FOLDER_COLORS.map((c) => `<button type="button" data-c="${c}" style="--sw:${c}" aria-label="색 ${c}"></button>`).join('')}</div></div>
    <div class="field"><span>기호</span><div class="icons" id="ffIcons">${FOLDER_ICONS.map((i) => `<button type="button" data-i="${i}">${i}</button>`).join('')}</div></div>
    <button class="btn primary big" id="ffSave">${folder ? '저장' : '만들기'}</button>`, { cls: 'sheet' });
  const nameEl = C.$('#ffName');
  const draw = () => {
    C.$('#ffPrev').innerHTML = `<div class="vfolder preview" style="--fc:${color}"><span class="vf-ico">${icon}</span><span class="vf-name">${C.esc(nameEl.value || '폴더 이름')}</span></div>`;
    C.$$('#ffColors button').forEach((b) => b.classList.toggle('on', b.dataset.c === color));
    C.$$('#ffIcons button').forEach((b) => b.classList.toggle('on', b.dataset.i === icon));
  };
  draw();
  nameEl.addEventListener('input', draw);
  C.$('#ffColors').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { color = b.dataset.c; draw(); } });
  C.$('#ffIcons').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { icon = b.dataset.i; draw(); } });
  C.$('#ffSave').addEventListener('click', () => {
    const name = nameEl.value.trim();
    if (!name) { C.toast('폴더 이름을 입력해 주세요'); nameEl.focus(); return; }
    if (folder) { vocab.updateFolder(folder.id, { name, color, icon }); close(); C.toast('저장했어요'); rerender(); return; }
    const f = vocab.addFolder({ name, color, icon, parent });
    close(); C.toast('폴더를 만들었어요');
    location.hash = `#/vocab/f/${f.id}`;
  });
  setTimeout(() => nameEl.focus(), 300);
}

function rerender() {
  const h = location.hash;
  const m = h.match(/^#\/vocab\/f\/([^/]+)/);
  if (m) renderVocabFolder(decodeURIComponent(m[1])); else renderVocabRoot();
}

// ---------- 단어 만들기 / 고치기 ----------
function wordForm({ folder, word = null }) {
  const w = word || {};
  const folders = vocab.flat();
  const close = C.modal(`
    <h2>${word ? '단어 고치기' : '새 단어'}</h2>
    <label class="field"><span>단어 <em>필수</em></span><input id="wfWord" lang="ja" placeholder="예) 食べる, ねこ, コーヒー" value="${C.esc(w.word || '')}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"></label>
    <label class="field"><span>읽기 (로마자) <em id="wfRreq">필수</em></span><input id="wfRomaji" placeholder="예) taberu" value="${C.esc(w.romaji || '')}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"><small class="wf-prev" id="wfPrev"></small></label>
    <label class="field"><span>뜻 <em>필수</em></span><input id="wfMean" placeholder="예) 먹다" value="${C.esc(w.meaning || '')}"></label>
    <label class="field"><span>예문 <em class="opt">선택</em></span><input id="wfEx" lang="ja" placeholder="예) 毎朝パンを食べます。" value="${C.esc(w.example || '')}"></label>
    <label class="field"><span>예문 뜻 <em class="opt">선택</em></span><input id="wfExM" placeholder="예) 매일 아침 빵을 먹어요." value="${C.esc(w.exampleMeaning || '')}"></label>
    <label class="field"><span>폴더</span><select id="wfFolder">${folders.map((f) => `<option value="${f.id}" ${f.id === (w.folder || folder) ? 'selected' : ''}>${'　'.repeat(f.depth)}${f.icon} ${C.esc(f.name)}</option>`).join('')}</select></label>
    <p class="wf-err" id="wfErr"></p>
    <div class="wf-btns">
      ${word ? '' : '<button class="btn ghost" id="wfMore">저장하고 계속 추가</button>'}
      <button class="btn primary" id="wfSave">저장</button>
    </div>`, { cls: 'sheet' });
  const el = (s) => C.$(s);
  const preview = () => {
    const word2 = el('#wfWord').value.trim();
    const r = el('#wfRomaji').value.trim();
    const kanaOnly = word2 && isKanaOnly(word2);
    el('#wfRreq').textContent = kanaOnly ? '자동' : '필수';
    el('#wfRreq').className = kanaOnly ? 'opt' : '';
    el('#wfRomaji').placeholder = kanaOnly ? `비워두면 ${kanaToRomaji(word2)}` : '예) taberu';
    let html = '';
    if (kanaOnly) html = `읽기: <b lang="ja">${C.esc(word2)}</b> · ${C.esc(kanaToHangul(word2))}`;
    else if (r) { const k = readingFromRomaji(r); html = /[a-z]/i.test(k) ? `⚠️ 변환 중: <b lang="ja">${C.esc(k)}</b>` : `읽기: <b lang="ja">${C.esc(k)}</b> · ${C.esc(kanaToHangul(k))}`; }
    el('#wfPrev').innerHTML = html;
  };
  ['#wfWord', '#wfRomaji'].forEach((s) => el(s).addEventListener('input', preview));
  preview();
  const submit = (more) => {
    const n = normalizeWord({ word: el('#wfWord').value, romaji: el('#wfRomaji').value, meaning: el('#wfMean').value, example: el('#wfEx').value, exampleMeaning: el('#wfExM').value });
    if (n.error) { el('#wfErr').textContent = n.error; return; }
    const target = el('#wfFolder').value || folder;
    if (word) { vocab.updateWord(word.id, { ...n, folder: target }); close(); C.toast('저장했어요'); rerender(); return; }
    vocab.addWord(target, n);
    C.toast(`'${n.word}' 추가!`);
    if (more) {
      ['#wfWord', '#wfRomaji', '#wfMean', '#wfEx', '#wfExM'].forEach((s) => { el(s).value = ''; });
      el('#wfErr').textContent = ''; preview(); el('#wfWord').focus();
      rerenderBehind();
    } else { close(); rerender(); }
  };
  el('#wfSave').addEventListener('click', () => submit(false));
  el('#wfMore')?.addEventListener('click', () => submit(true));
  setTimeout(() => el('#wfWord').focus(), 300);
}
// 모달 뒤의 목록만 새로 그리기 (모달은 그대로)
function rerenderBehind() {
  const modals = [...document.querySelectorAll('.modal-wrap')];
  modals.forEach((m) => m.remove());
  rerender();
  modals.forEach((m) => document.body.appendChild(m));
}

// ---------- 단어 상세 ----------
function wordDetail(id) {
  const w = vocab.word(id);
  if (!w) return;
  const close = C.modal(`
    <div class="wd">
      <div class="wd-word" lang="ja">${C.markSmall(C.esc(w.word))}</div>
      ${w.kana !== w.word ? `<div class="wd-kana" lang="ja">${C.markSmall(C.esc(w.kana))}</div>` : ''}
      <div class="wd-read">${C.esc(w.romaji)} · ${C.esc(kanaToHangul(w.kana))}</div>
      <div class="wd-btns">${C.speakBtn(w.kana, '듣기', 'primary')}<button class="speak-btn" data-speak="${C.esc(w.kana)}" data-slow="1">🐢<span>천천히</span></button></div>
      <div class="wd-mean">${C.esc(w.meaning)}</div>
      ${w.example ? `<div class="wd-ex"><div><span lang="ja">${C.esc(w.example)}</span>${w.exampleMeaning ? `<small>${C.esc(w.exampleMeaning)}</small>` : ''}</div>${C.speakBtn(w.example, '예문 듣기', 'round')}</div>` : ''}
      <div class="wd-status" id="wdSt">
        <button data-s="unknown" class="${w.status === 'unknown' ? 'on' : ''}">✕ 모름</button>
        <button data-s="known" class="${w.status === 'known' ? 'on' : ''}">○ 외움</button>
      </div>
      <div class="wd-actions"><button class="btn ghost" id="wdEdit">✏️ 고치기</button><button class="btn danger" id="wdDel">🗑 삭제</button></div>
    </div>`, { cls: 'sheet' });
  C.$('#wdSt').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const s = w.status === b.dataset.s ? null : b.dataset.s;
    vocab.setStatus(id, s); w.status = s;
    C.$$('#wdSt button').forEach((x) => x.classList.toggle('on', x.dataset.s === s));
    rerenderBehind();
  });
  C.$('#wdEdit').addEventListener('click', () => { close(); setTimeout(() => wordForm({ folder: w.folder, word: w }), 260); });
  C.$('#wdDel').addEventListener('click', () => {
    if (!confirm(`'${w.word}'를 삭제할까요?`)) return;
    vocab.deleteWord(id); close(); C.toast('삭제했어요'); rerender();
  });
}

// =========================================================
//  플래시카드
// =========================================================
export function renderFlashcards(id) {
  const f = vocab.folder(id);
  if (!f) { location.replace('#/vocab'); return; }
  const opt = { shuffle: true, deep: true, onlyUnknown: false, ...(C.store.get('settings').cardOpt || {}) };
  let deck = [], i = 0, flipped = false, results = {}, history = [];

  const build = () => {
    let ws = vocab.wordsIn(id, opt.deep);
    if (opt.onlyUnknown) ws = ws.filter((w) => w.status !== 'known');
    deck = opt.shuffle ? shuffle(ws) : ws;
    i = 0; flipped = false; results = {}; history = [];
  };
  const saveOpt = () => C.store.setting('cardOpt', { ...opt });

  C.view.innerHTML = `
  <header class="fc-top">
    <a class="icon-btn" href="#/vocab/f/${id}" aria-label="닫기">✕</a>
    <div class="fc-title"><b>${f.icon} ${C.esc(f.name)}</b><span id="fcProg"></span></div>
    <button class="icon-btn" id="fcUndo" aria-label="되돌리기">↶</button>
  </header>
  <div class="fc-opts">
    <button data-o="shuffle">🔀 섞기</button>
    <button data-o="deep">📂 하위 폴더 포함</button>
    <button data-o="onlyUnknown">✕ 모르는 단어만</button>
  </div>
  <div class="fc-bar"><i id="fcBar"></i></div>
  <section class="fc-stage" id="fcStage"></section>
  <p class="fc-hint">탭 = 뒤집기 · 💡 = 한자 · <b class="ng">← 모름</b> / <b class="ok">외움 →</b></p>
  <footer class="fc-actions" id="fcActions">
    <button class="fc-btn ng" id="fcNo" aria-label="모름">✕<span>모름</span></button>
    <button class="fc-btn hint" id="fcHint" aria-label="힌트: 한자 보기">💡<span>힌트</span></button>
    <button class="fc-btn ok" id="fcYes" aria-label="외움">○<span>외움</span></button>
  </footer>`;

  const drawOpts = () => C.$$('.fc-opts button').forEach((b) => b.classList.toggle('on', !!opt[b.dataset.o]));
  C.$('.fc-opts').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    opt[b.dataset.o] = !opt[b.dataset.o]; saveOpt(); drawOpts(); build(); draw();
  });

  const cardHtml = (w) => `
    <div class="fc-card" id="fcCard">
      <div class="fc-inner">
        <div class="fc-face front">
          <span class="fc-word ${[...w.kana].length > 5 ? 'long' : ''}" lang="ja">${C.markSmall(C.esc(w.kana))}</span>
          ${w.kana !== w.word ? `<span class="fc-kanji" lang="ja" id="fcKanji" hidden><small>한자</small>${C.esc(w.word)}</span>` : ''}
          <span class="fc-tap">탭해서 뒤집기</span>
        </div>
        <div class="fc-face back">
          <span class="fc-kana" lang="ja">${C.markSmall(C.esc(w.kana))}</span>
          ${w.kana !== w.word ? `<span class="fc-word sm" lang="ja">${C.esc(w.word)}</span>` : ''}
          <span class="fc-read">${C.esc(w.romaji)} · ${C.esc(kanaToHangul(w.kana))}</span>
          <span class="fc-mean">${C.esc(w.meaning)}</span>
          ${w.example ? `<span class="fc-ex"><span lang="ja">${C.esc(w.example)}</span>${w.exampleMeaning ? `<small>${C.esc(w.exampleMeaning)}</small>` : ''}</span>` : ''}
          <button class="speak-btn primary" data-speak="${C.esc(w.kana)}">🔊<span>듣기</span></button>
        </div>
      </div>
      <span class="fc-stamp ok">외움</span><span class="fc-stamp ng">모름</span>
    </div>`;

  const draw = () => {
    drawOpts();
    const stage = C.$('#fcStage');
    stage.classList.remove('end'); C.$('.fc-hint').hidden = false;
    C.$('#fcUndo').disabled = !history.length;
    C.$('#fcBar').style.width = `${deck.length ? (i / deck.length) * 100 : 0}%`;
    if (!deck.length) {
      C.$('#fcProg').textContent = '';
      stage.innerHTML = `<div class="fc-done"><div class="fcd-ico">${opt.onlyUnknown ? '🎉' : '📭'}</div><p>${opt.onlyUnknown ? '모르는 단어가 없어요! 전부 외웠어요.' : '카드로 볼 단어가 없어요.'}</p></div>`;
      C.$('#fcActions').hidden = true; return;
    }
    if (i >= deck.length) { C.$('#fcProg').textContent = `${deck.length} / ${deck.length}`; return drawEnd(); }
    C.$('#fcActions').hidden = false;
    C.$('#fcProg').textContent = `${i + 1} / ${deck.length}`;
    const nextW = deck[i + 1];
    stage.innerHTML = `${nextW ? `<div class="fc-card behind"><div class="fc-inner"><div class="fc-face front"><span class="fc-word" lang="ja">${C.esc(nextW.kana)}</span></div></div></div>` : ''}${cardHtml(deck[i])}`;
    flipped = false;
    const hasKanji = deck[i].kana !== deck[i].word;
    const hb = C.$('#fcHint');
    hb.disabled = !hasKanji; hb.classList.remove('on');
    hb.querySelector('span').textContent = hasKanji ? '힌트' : '한자 없음';
    bindCard(C.$('#fcCard'));
  };

  const drawEnd = () => {
    const known = deck.filter((w) => results[w.id] === 'known');
    const unknown = deck.filter((w) => results[w.id] === 'unknown');
    C.$('#fcActions').hidden = true;
    C.$('#fcBar').style.width = '100%';
    C.$('#fcStage').classList.add('end');
    C.$('.fc-hint').hidden = true;
    C.$('#fcStage').innerHTML = `
      <div class="fc-done">
        <div class="fcd-ico">${unknown.length ? '💪' : '🎉'}</div>
        <h2>한 바퀴 끝!</h2>
        <div class="fcd-score"><span class="ok">○ 외움 <b>${known.length}</b></span><span class="ng">✕ 모름 <b>${unknown.length}</b></span></div>
        ${unknown.length ? `<div class="fcd-list">${unknown.map((w) => `<span lang="ja">${C.esc(w.kana)}<small>${w.kana !== w.word ? `${C.esc(w.word)} · ` : ''}${C.esc(w.meaning)}</small></span>`).join('')}</div>` : ''}
        <div class="fcd-btns">
          ${unknown.length ? '<button class="btn primary" id="fcAgainNg">모르는 단어만 다시</button>' : ''}
          <button class="btn ghost" id="fcAgain">처음부터 다시</button>
          <a class="btn ghost" href="#/quiz/vocab/${id}">🎯 이 폴더로 퀴즈</a>
        </div>
      </div>`;
    C.$('#fcAgainNg')?.addEventListener('click', () => { deck = shuffle(unknown); i = 0; results = {}; history = []; draw(); });
    C.$('#fcAgain').addEventListener('click', () => { build(); draw(); });
  };

  const flip = () => {
    const card = C.$('#fcCard'); if (!card) return;
    flipped = !flipped; card.classList.toggle('flipped', flipped);
    if (flipped) speak(deck[i].kana);
  };
  // 힌트: 앞면 아래에 숨겨둔 한자를 보여주기/숨기기
  const hint = () => {
    const k = C.$('#fcKanji'); if (!k) return;
    if (flipped) flip();
    k.hidden = !k.hidden;
    const hb = C.$('#fcHint');
    hb.classList.toggle('on', !k.hidden);
    hb.querySelector('span').textContent = k.hidden ? '힌트' : '숨김';
  };
  const decide = (status, dir) => {
    const card = C.$('#fcCard'); if (!card || card.dataset.leaving) return;
    card.dataset.leaving = '1';
    const w = deck[i];
    history.push({ i, id: w.id, prev: w.status });
    results[w.id] = status;
    vocab.setStatus(w.id, status); w.status = status;
    card.style.transition = 'transform .3s ease, opacity .3s ease';
    card.style.transform = `translateX(${dir * 140}%) rotate(${dir * 18}deg)`;
    card.style.opacity = '0';
    setTimeout(() => { i++; draw(); }, 260);
  };
  const undo = () => {
    const h = history.pop(); if (!h) return;
    vocab.setStatus(h.id, h.prev);
    const w = deck.find((x) => x.id === h.id); if (w) w.status = h.prev;
    delete results[h.id];
    i = h.i; draw();
  };

  function bindCard(card) {
    let sx = 0, sy = 0, dx = 0, down = false, t0 = 0;
    card.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-speak]')) return;
      down = true; sx = e.clientX; sy = e.clientY; dx = 0; t0 = Date.now();
      card.setPointerCapture(e.pointerId); card.style.transition = 'none';
    });
    card.addEventListener('pointermove', (e) => {
      if (!down) return;
      dx = e.clientX - sx;
      card.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
      card.style.setProperty('--ok', Math.max(0, Math.min(1, dx / 100)));
      card.style.setProperty('--ng', Math.max(0, Math.min(1, -dx / 100)));
    });
    const up = (e) => {
      if (!down) return;
      down = false;
      const dy = Math.abs((e.clientY || sy) - sy);
      const fast = Math.abs(dx) > 40 && Date.now() - t0 < 250;
      if (dx > 90 || (fast && dx > 0)) return decide('known', 1);
      if (dx < -90 || (fast && dx < 0)) return decide('unknown', -1);
      card.style.transition = 'transform .25s ease';
      card.style.transform = '';
      card.style.setProperty('--ok', 0); card.style.setProperty('--ng', 0);
      if (Math.abs(dx) < 8 && dy < 8) flip();
    };
    card.addEventListener('pointerup', up);
    card.addEventListener('pointercancel', up);
    card.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  }

  C.$('#fcNo').addEventListener('click', () => decide('unknown', -1));
  C.$('#fcYes').addEventListener('click', () => decide('known', 1));
  C.$('#fcHint').addEventListener('click', hint);
  C.$('#fcUndo').addEventListener('click', undo);
  const onKey = (e) => {
    if (e.key === 'ArrowLeft') decide('unknown', -1);
    else if (e.key === 'ArrowRight') decide('known', 1);
    else if (e.key === 'h' || e.key === 'H') hint();
    else if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); flip(); }
  };
  document.addEventListener('keydown', onKey);
  C.onCleanup(() => document.removeEventListener('keydown', onKey));
  build(); draw();
}

function shuffle(a) {
  const b = a.slice();
  for (let k = b.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [b[k], b[j]] = [b[j], b[k]]; }
  return b;
}

// =========================================================
//  퀴즈 설정 화면에서 쓰는 폴더 고르기
// =========================================================
export function folderPickerHtml(selected) {
  const list = vocab.flat();
  if (!list.length) return `<div class="card empty-vocab small-empty"><p>아직 단어장이 없어요.</p><a class="btn primary" href="#/vocab">📒 단어장 만들러 가기</a></div>`;
  return `<div class="vpick">${list.map((f) => {
    const n = vocab.wordsIn(f.id, true).length;
    return `<button type="button" class="vpick-item ${f.id === selected ? 'on' : ''}" data-fid="${f.id}" ${n ? '' : 'disabled'} style="--fc:${f.color};--depth:${f.depth}">
      <span class="vf-ico sm">${f.icon}</span><span class="vp-name">${C.esc(f.name)}</span><span class="vp-n">${n}단어</span><span class="lv-check">✓</span></button>`;
  }).join('')}</div>`;
}
export function folderWordsForQuiz(id) {
  const f = vocab.folder(id);
  if (!f) return null;
  return { folder: f, words: vocab.wordsIn(id, true) };
}
export { vocab };
