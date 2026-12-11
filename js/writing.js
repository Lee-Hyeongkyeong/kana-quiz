// =========================================================
//  획순 애니메이션 & 손글씨 연습 캔버스
// =========================================================
import { STROKES } from './strokes.js';

const NS = 'http://www.w3.org/2000/svg';
const VB = 109;

export function hasStrokes(ch) { return !!STROKES[ch]; }
export function strokeCount(ch) {
  if (STROKES[ch]) return STROKES[ch].length;
  // 요음 등 두 글자: 합산
  return [...ch].reduce((s, c) => s + (STROKES[c] ? STROKES[c].length : 0), 0) || null;
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

/** 획순 SVG (guide = 연한 배경 글자, anim = 애니메이션용) */
export function strokeSvg(ch, { numbers = false, cls = '' } = {}) {
  const svg = svgEl('svg', { viewBox: `0 0 ${VB} ${VB}`, class: `stroke-svg ${cls}`, 'aria-hidden': 'true' });
  const paths = STROKES[ch] || [];
  const gGuide = svgEl('g', { class: 'sv-guide' });
  const gAnim = svgEl('g', { class: 'sv-anim' });
  const gNum = svgEl('g', { class: 'sv-num' });
  paths.forEach((d, i) => {
    gGuide.appendChild(svgEl('path', { d }));
    gAnim.appendChild(svgEl('path', { d, 'data-i': i }));
  });
  svg.append(gGuide, gAnim, gNum);
  if (numbers) {
    // 그린 뒤 시작점에 번호 붙이기
    requestAnimationFrame(() => {
      [...gAnim.children].forEach((p, i) => {
        try {
          const pt = p.getPointAtLength(0);
          const c = svgEl('circle', { cx: pt.x, cy: pt.y, r: 5.2 });
          const t = svgEl('text', { x: pt.x, y: pt.y + 0.2, 'text-anchor': 'middle', 'dominant-baseline': 'central' });
          t.textContent = String(i + 1);
          gNum.append(c, t);
        } catch (e) { /* noop */ }
      });
    });
  }
  return svg;
}

/** 획순 애니메이션 재생. 반환값: 중단 함수 */
export function animateStrokes(svg, { speed = 1, onDone } = {}) {
  const paths = [...svg.querySelectorAll('.sv-anim path')];
  let cancelled = false;
  let raf = 0;
  paths.forEach((p) => {
    const len = p.getTotalLength();
    p.style.strokeDasharray = `${len} ${len}`;
    p.style.strokeDashoffset = `${len}`;
    p.style.opacity = '1';
  });
  svg.classList.add('animating');
  let idx = 0;
  const step = () => {
    if (cancelled) return;
    if (idx >= paths.length) { svg.classList.remove('animating'); onDone && onDone(); return; }
    const p = paths[idx];
    const len = p.getTotalLength();
    const dur = Math.max(350, len * 9) / speed;
    const t0 = performance.now();
    const tick = (now) => {
      if (cancelled) return;
      const k = Math.min(1, (now - t0) / dur);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      p.style.strokeDashoffset = `${len * (1 - e)}`;
      if (k < 1) raf = requestAnimationFrame(tick);
      else { idx++; setTimeout(step, 160 / speed); }
    };
    raf = requestAnimationFrame(tick);
  };
  step();
  return () => { cancelled = true; cancelAnimationFrame(raf); svg.classList.remove('animating'); };
}

export function showAllStrokes(svg) {
  svg.querySelectorAll('.sv-anim path').forEach((p) => { p.style.strokeDasharray = 'none'; p.style.strokeDashoffset = '0'; });
}

// ---------- 손글씨 캔버스 ----------
export class WritePad {
  constructor(host, ch, opts = {}) {
    this.host = host;
    this.ch = ch;
    this.strokes = [];
    this.cur = null;
    this.opts = opts;
    this.stopAnim = null;
    host.innerHTML = '';
    host.classList.add('pad');
    this.grid = svgEl('svg', { viewBox: `0 0 ${VB} ${VB}`, class: 'pad-grid', 'aria-hidden': 'true' });
    this.grid.innerHTML = `<line x1="54.5" y1="0" x2="54.5" y2="109"/><line x1="0" y1="54.5" x2="109" y2="54.5"/>`;
    this.guide = strokeSvg(ch, { numbers: true, cls: 'pad-guide' });
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'pad-canvas';
    this.canvas.setAttribute('aria-label', `${ch} 따라 쓰기 칸`);
    host.append(this.grid, this.guide, this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.resize = this.resize.bind(this);
    this.resize();
    this.ro = 'ResizeObserver' in window ? new ResizeObserver(this.resize) : null;
    if (this.ro) this.ro.observe(host); else window.addEventListener('resize', this.resize);
    this.bind();
    this.setGuide(opts.guide !== false);
  }

  setGuide(on) { this.guideOn = on; this.guide.style.visibility = on ? 'visible' : 'hidden'; }

  resize() {
    const r = this.host.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.size = r.width;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.width * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.redraw();
  }

  toUnit(e) {
    const r = this.canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * VB, ((e.clientY - r.top) / r.height) * VB];
  }

  bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      c.setPointerCapture(e.pointerId);
      if (this.stopAnim) { this.stopAnim(); this.stopAnim = null; showAllStrokes(this.guide); }
      this.cur = [this.toUnit(e)];
      this.strokes.push(this.cur);
      this.redraw();
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.cur) return;
      e.preventDefault();
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      evs.forEach((ev) => this.cur.push(this.toUnit(ev)));
      this.redraw();
    });
    const end = () => {
      if (!this.cur) return;
      if (this.cur.length === 1) this.cur.push([this.cur[0][0] + 0.3, this.cur[0][1] + 0.3]);
      this.cur = null;
      this.opts.onChange && this.opts.onChange(this.strokes.length);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', end);
    // iOS 스크롤/확대 방지
    c.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    c.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  }

  redraw() {
    const { ctx } = this;
    const s = this.size / VB;
    ctx.clearRect(0, 0, this.size, this.size);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = getComputedStyle(this.host).getPropertyValue('--ink-pen').trim() || '#1f2430';
    ctx.lineWidth = 5.2 * s;
    this.strokes.forEach((pts) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0] * s, pts[0][1] * s);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0] * s, pts[i][1] * s, mx * s, my * s);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last[0] * s, last[1] * s);
      ctx.stroke();
    });
  }

  clear() { this.strokes = []; this.redraw(); this.opts.onChange && this.opts.onChange(0); }
  undo() { this.strokes.pop(); this.redraw(); this.opts.onChange && this.opts.onChange(this.strokes.length); }

  play(speed = 1) {
    if (this.stopAnim) this.stopAnim();
    this.guide.style.visibility = 'visible';
    this.stopAnim = animateStrokes(this.guide, {
      speed,
      onDone: () => { this.stopAnim = null; this.setGuide(this.guideOn); },
    });
  }

  /** 모범 글자와 비교해 점수 매기기 (0~100) */
  score() { return scoreStrokes(this.strokes, this.ch); }

  destroy() {
    if (this.stopAnim) this.stopAnim();
    if (this.ro) this.ro.disconnect(); else window.removeEventListener('resize', this.resize);
  }
}

/** 쓴 획(strokes)을 글자 ch 의 모범 글씨와 비교한 점수 (0~100) */
export function scoreStrokes(strokes, ch) {
  const paths = STROKES[ch];
  if (!paths || !strokes.length) return null;
  const N = 64, k = N / VB;
  const raster = (draw, width) => {
    const cv = document.createElement('canvas'); cv.width = N; cv.height = N;
    const c = cv.getContext('2d');
    c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = width; c.strokeStyle = '#000';
    draw(c);
    const d = c.getImageData(0, 0, N, N).data;
    const a = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) a[i] = d[i * 4 + 3] > 40 ? 1 : 0;
    return a;
  };
  const drawT = (w) => raster((c) => {
    c.scale(k, k);
    paths.forEach((d) => c.stroke(new Path2D(d)));
  }, w / k);
  const drawU = (w) => raster((c) => {
    strokes.forEach((pts) => {
      c.beginPath(); c.moveTo(pts[0][0] * k, pts[0][1] * k);
      pts.forEach((p) => c.lineTo(p[0] * k, p[1] * k)); c.stroke();
    });
  }, w);
  const T = drawT(3.5), Td = drawT(12);
  const U = drawU(3.5), Ud = drawU(12);
  let u = 0, uin = 0, t = 0, tin = 0;
  for (let i = 0; i < N * N; i++) {
    if (U[i]) { u++; if (Td[i]) uin++; }
    if (T[i]) { t++; if (Ud[i]) tin++; }
  }
  const P = u ? uin / u : 0, R = t ? tin / t : 0;
  const f = P + R ? (2 * P * R) / (P + R) : 0;
  const expected = paths.length;
  const got = strokes.length;
  let sc = Math.round(f * 100);
  if (got !== expected) sc = Math.max(0, sc - Math.min(30, Math.abs(got - expected) * 12));
  return { score: sc, expected, got, precision: Math.round(P * 100), recall: Math.round(R * 100) };
}
