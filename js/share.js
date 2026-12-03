// =========================================================
//  결과 이미지 만들기 & 공유 (카카오톡 / 공유 시트 / 이미지 저장)
// =========================================================

// ---------- 결과 상태를 URL에 담기 ----------
export function encodeState(obj) {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeState(str) {
  try {
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    return null;
  }
}

// ---------- 캔버스 그리기 ----------
const FONT = '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans JP", "Malgun Gothic", sans-serif';
const C = {
  bg: '#F6F4EF', card: '#FFFFFF', ink: '#1F2430', sub: '#6B7280', line: '#E7E3DA',
  primary: '#3451B2', accent: '#E8553D', ok: '#2F9E44', ng: '#E03131', okBg: '#EBFBEE', ngBg: '#FFF0F0',
};

function wrap(ctx, text, maxW) {
  const lines = [];
  String(text).split('\n').forEach((para) => {
    let line = '';
    for (const ch of [...para]) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = ch; } else line = test;
    }
    lines.push(line);
  });
  return lines;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/**
 * data = { title, subtitle, score, total, percent, cats:[{label, ok, total}], items:[{no, ok, cat, type, prompt, show, user, answer, note}], filterLabel, dateText }
 */
export function drawResult(data) {
  const W = 1080, PAD = 56, IW = W - PAD * 2;
  const measure = document.createElement('canvas').getContext('2d');
  const font = (w, s) => `${w} ${s}px ${FONT}`;

  // 높이 계산
  const itemLayouts = data.items.map((it) => {
    measure.font = font(600, 34);
    const pLines = wrap(measure, it.prompt, IW - 140).slice(0, 3);
    measure.font = font(500, 30);
    const showLines = it.show ? wrap(measure, it.show, IW - 140).slice(0, 2) : [];
    const uLines = wrap(measure, `내 답  ${it.user}`, IW - 140).slice(0, 2);
    const aLines = it.ok ? [] : wrap(measure, `정답  ${it.answer}`, IW - 140).slice(0, 2);
    measure.font = font(400, 26);
    const nLines = it.note ? wrap(measure, it.note, IW - 140).slice(0, 2) : [];
    const h = 40 + 34 + pLines.length * 46 + showLines.length * 42 + 10 + uLines.length * 42 + aLines.length * 42 + nLines.length * 36 + 36;
    return { pLines, showLines, uLines, aLines, nLines, h };
  });
  const headerH = 520;
  const emptyH = data.items.length ? 0 : 200;
  const listH = itemLayouts.reduce((s, l) => s + l.h + 24, 0) + emptyH;
  const H = headerH + 70 + listH + 150;

  // iOS 캔버스 최대 크기 보호
  const maxPixels = 16000000;
  const scale = Math.min(1, Math.sqrt(maxPixels / (W * H)));
  const cv = document.createElement('canvas');
  cv.width = Math.floor(W * scale); cv.height = Math.floor(H * scale);
  const ctx = cv.getContext('2d');
  ctx.scale(scale, scale);
  ctx.textBaseline = 'top';

  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);

  // 헤더
  const grd = ctx.createLinearGradient(0, 0, W, headerH);
  grd.addColorStop(0, '#2E4AA8'); grd.addColorStop(1, '#4C6FD6');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, W, headerH);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.font = font(800, 420); ctx.fillText('あ', W - 380, 40);

  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = font(600, 32);
  ctx.fillText('가나도장 · かな道場', PAD, 56);
  ctx.fillStyle = '#fff'; ctx.font = font(800, 54);
  ctx.fillText(data.title, PAD, 108);
  ctx.font = font(500, 30); ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(data.subtitle, PAD, 180);

  ctx.font = font(800, 150); ctx.fillStyle = '#fff';
  const sTxt = `${data.score}`;
  ctx.fillText(sTxt, PAD, 236);
  const sw = ctx.measureText(sTxt).width;
  ctx.font = font(700, 64); ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText(` / ${data.total}`, PAD + sw, 306);
  ctx.font = font(700, 40); ctx.fillStyle = '#FFE8A3';
  ctx.fillText(`${data.percent}점`, PAD, 410);

  // 카테고리 칩
  let cx = PAD + 200;
  ctx.font = font(600, 28);
  data.cats.forEach((c) => {
    const t = `${c.label} ${c.ok}/${c.total}`;
    const w = ctx.measureText(t).width + 40;
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; roundRect(ctx, cx, 408, w, 50, 25); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(t, cx + 20, 419);
    cx += w + 14;
  });

  // 목록 제목
  let y = headerH + 30;
  ctx.fillStyle = C.ink; ctx.font = font(700, 34);
  ctx.fillText(`문제별 해설 · ${data.filterLabel}`, PAD, y);
  y += 60;

  if (!data.items.length) {
    ctx.fillStyle = C.card; roundRect(ctx, PAD, y, IW, 160, 28); ctx.fill();
    ctx.fillStyle = C.ok; ctx.font = font(700, 38);
    ctx.fillText('🎉 틀린 문제가 없어요! 만점!', PAD + 40, y + 60);
    y += 200;
  }

  data.items.forEach((it, i) => {
    const L = itemLayouts[i];
    ctx.fillStyle = C.card; roundRect(ctx, PAD, y, IW, L.h, 28); ctx.fill();
    ctx.fillStyle = it.ok ? C.ok : C.ng; roundRect(ctx, PAD, y, 12, L.h, 6); ctx.fill();
    // 마크
    ctx.fillStyle = it.ok ? C.okBg : C.ngBg;
    ctx.beginPath(); ctx.arc(PAD + 70, y + 72, 36, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = it.ok ? C.ok : C.ng; ctx.font = font(800, 40);
    ctx.textAlign = 'center'; ctx.fillText(it.ok ? '○' : '✕', PAD + 70, y + 50); ctx.textAlign = 'left';

    const tx = PAD + 130;
    let ty = y + 34;
    ctx.fillStyle = C.sub; ctx.font = font(600, 26);
    ctx.fillText(`Q${it.no} · ${it.cat} · ${it.type}`, tx, ty); ty += 40;
    ctx.fillStyle = C.ink; ctx.font = font(600, 34);
    L.pLines.forEach((l) => { ctx.fillText(l, tx, ty); ty += 46; });
    ctx.font = font(500, 30); ctx.fillStyle = C.primary;
    L.showLines.forEach((l) => { ctx.fillText(l, tx, ty); ty += 42; });
    ty += 10;
    ctx.font = font(600, 30); ctx.fillStyle = it.ok ? C.ok : C.ng;
    L.uLines.forEach((l) => { ctx.fillText(l, tx, ty); ty += 42; });
    ctx.fillStyle = C.ink;
    L.aLines.forEach((l) => { ctx.fillText(l, tx, ty); ty += 42; });
    ctx.font = font(400, 26); ctx.fillStyle = C.sub;
    L.nLines.forEach((l) => { ctx.fillText(l, tx, ty); ty += 36; });
    y += L.h + 24;
  });

  // 푸터
  ctx.fillStyle = C.sub; ctx.font = font(500, 28); ctx.textAlign = 'center';
  ctx.fillText(`히라가나·가타카나 공부 중 ✍️  ${data.dateText}`, W / 2, H - 100);
  ctx.textAlign = 'left';
  return cv;
}

export function canvasToBlob(cv) {
  return new Promise((resolve) => {
    if (cv.toBlob) cv.toBlob((b) => resolve(b), 'image/png');
    else {
      const d = cv.toDataURL('image/png');
      fetch(d).then((r) => r.blob()).then(resolve);
    }
  });
}

// ---------- 공유 수단들 ----------
export function canShareFiles(file) {
  try { return !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch (e) { return false; }
}

export async function shareFile(file, text) {
  if (canShareFiles(file)) {
    await navigator.share({ files: [file], text });
    return true;
  }
  return false;
}

export async function shareLink(url, text) {
  if (navigator.share) {
    await navigator.share({ title: '가나도장 퀴즈 결과', text, url });
    return true;
  }
  return false;
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) {
    const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { /* noop */ }
    ta.remove(); return ok;
  }
}

// ---------- 카카오 ----------
let kakaoLoading = null;
export function kakaoEnabled() {
  return !!(window.KANA_CONFIG && window.KANA_CONFIG.KAKAO_JS_KEY);
}
function loadKakao() {
  if (window.Kakao && window.Kakao.isInitialized && window.Kakao.isInitialized()) return Promise.resolve(window.Kakao);
  if (kakaoLoading) return kakaoLoading;
  kakaoLoading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://t1.kakaocdn.net/kakao_js_sdk/${window.KANA_CONFIG.KAKAO_SDK_VERSION || '2.7.4'}/kakao.min.js`;
    s.crossOrigin = 'anonymous';
    s.onload = () => {
      try {
        if (!window.Kakao.isInitialized()) window.Kakao.init(window.KANA_CONFIG.KAKAO_JS_KEY);
        resolve(window.Kakao);
      } catch (e) { reject(e); }
    };
    s.onerror = () => { kakaoLoading = null; reject(new Error('카카오 SDK를 불러오지 못했어요')); };
    document.head.appendChild(s);
  });
  return kakaoLoading;
}

/** 결과 이미지를 카카오 서버에 올리고 피드 메시지로 공유 */
export async function kakaoShare({ file, title, description, url }) {
  const Kakao = await loadKakao();
  let imageUrl = new URL('icons/icon-512.png', location.href).href;
  try {
    const res = await Kakao.Share.uploadImage({ file: [file] });
    imageUrl = res.infos.original.url;
  } catch (e) { /* 업로드 실패 시 앱 아이콘 사용 */ }
  Kakao.Share.sendDefault({
    objectType: 'feed',
    content: { title, description, imageUrl, link: { mobileWebUrl: url, webUrl: url } },
    buttons: [{ title: '결과 자세히 보기', link: { mobileWebUrl: url, webUrl: url } }],
  });
}
