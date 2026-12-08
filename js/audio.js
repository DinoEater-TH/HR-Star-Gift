/* ============================================================
   HR DRAGON BALL — audio.js
   เสียงประกอบที่สร้างขึ้นเองด้วย Web Audio API (ไม่มีไฟล์เสียงลิขสิทธิ์)
   ต้องได้รับการคลิกจากผู้ใช้ก่อนเสมอ (ตามข้อกำหนดของ Browser)
   ============================================================ */

import { readPref, writePref } from './ui.js';

const PREF_KEY = 'hrdb.sound.enabled';

class SoundManager {
  constructor() {
    this.ctx = null;
    this.enabled = readPref(PREF_KEY, true) !== false;
    this._lastClick = 0;
  }

  get available() {
    return typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
  }

  setEnabled(value) {
    this.enabled = !!value;
    writePref(PREF_KEY, this.enabled);
    return this.enabled;
  }

  toggle() {
    return this.setEnabled(!this.enabled);
  }

  _ensure() {
    if (!this.available || !this.enabled) return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  _tone({ freq = 440, type = 'sine', dur = 0.2, delay = 0, gain = 0.12, glideTo = null, attack = 0.01 }) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  _noise(dur = 0.5, delay = 0, gain = 0.08) {
    const ctx = this._ensure();
    if (!ctx) return;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(400, ctx.currentTime + delay);
    filter.frequency.exponentialRampToValueAtTime(3200, ctx.currentTime + delay + dur);
    filter.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(ctx.currentTime + delay);
  }

  click() {
    const now = performance.now();
    if (now - this._lastClick < 55) return;
    this._lastClick = now;
    this._tone({ freq: 620, type: 'triangle', dur: 0.1, gain: 0.06 });
  }

  charge() {
    this._noise(1.1, 0, 0.05);
    this._tone({ freq: 120, type: 'sawtooth', dur: 1.1, gain: 0.045, glideTo: 520, attack: 0.2 });
    this._tone({ freq: 240, type: 'sine', dur: 1.1, gain: 0.03, glideTo: 880, attack: 0.2 });
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => this._tone({ freq: f, type: 'triangle', dur: 0.42, delay: i * 0.09, gain: 0.1 }));
    this._tone({ freq: 1568, type: 'sine', dur: 1.1, delay: 0.48, gain: 0.06 });
    this._noise(0.5, 0.02, 0.03);
  }

  lose() {
    this._tone({ freq: 392, type: 'sine', dur: 0.28, gain: 0.08 });
    this._tone({ freq: 311.13, type: 'sine', dur: 0.32, delay: 0.18, gain: 0.08 });
    this._tone({ freq: 233.08, type: 'sine', dur: 0.5, delay: 0.38, gain: 0.07 });
  }

  start() {
    this._tone({ freq: 180, type: 'sawtooth', dur: 0.7, gain: 0.05, glideTo: 720 });
    this._noise(0.7, 0.05, 0.04);
    [523.25, 783.99, 1046.5].forEach((f, i) => this._tone({ freq: f, type: 'triangle', dur: 0.35, delay: 0.35 + i * 0.08, gain: 0.07 }));
  }

  fanfare() {
    const seq = [523.25, 659.25, 783.99, 1046.5];
    seq.forEach((f, i) => this._tone({ freq: f, type: 'square', dur: 0.2, delay: i * 0.12, gain: 0.035 }));
    this._tone({ freq: 1318.5, type: 'triangle', dur: 0.9, delay: 0.5, gain: 0.075 });
  }
}

export const sound = new SoundManager();
