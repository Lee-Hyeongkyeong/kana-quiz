// =========================================================
//  발음 듣기 (Web Speech API, iOS Safari 지원)
// =========================================================
import { store } from './storage.js';

let voice = null;
let ready = false;

function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const voices = window.speechSynthesis.getVoices();
  const ja = voices.filter((v) => /^ja(-|_|$)/i.test(v.lang));
  // iOS: Kyoko / O-ren / Hattori, Android: Google 日本語
  voice = ja.find((v) => /kyoko|o-ren|google|nanami/i.test(v.name)) || ja[0] || null;
  ready = true;
}

export function initTTS() {
  if (!('speechSynthesis' in window)) return;
  pickVoice();
  window.speechSynthesis.onvoiceschanged = pickVoice;
}

export function ttsSupported() {
  return 'speechSynthesis' in window;
}

export function hasJapaneseVoice() {
  if (!ready) pickVoice();
  return !!voice;
}

/** 반드시 사용자 탭(클릭) 핸들러 안에서 호출해야 iOS에서 소리가 나요 */
export function speak(text, { rate } = {}) {
  if (!('speechSynthesis' in window) || !text) return false;
  const synth = window.speechSynthesis;
  try {
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP';
    if (voice) u.voice = voice;
    u.rate = rate || store.get('settings').rate || 0.85;
    u.pitch = 1;
    synth.speak(u);
    // iOS에서 가끔 일시정지 상태로 멈추는 문제 대응
    if (synth.paused) synth.resume();
    return true;
  } catch (e) {
    return false;
  }
}
