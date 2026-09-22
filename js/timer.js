// K-Arise - chronometre reutilisable (compte a rebours par phases) + bips et vibration

let cfg = { sound: true, vibration: true };
export function setTimerConfig(c) { cfg = Object.assign(cfg, c || {}); }

let audioCtx = null;
function beep(freq = 880, dur = 0.12, vol = 0.2) {
  if (!cfg.sound) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.frequency.value = freq;
    o.type = "sine";
    g.gain.value = vol;
    o.connect(g); g.connect(audioCtx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    o.stop(audioCtx.currentTime + dur);
  } catch (e) { /* audio non dispo, on ignore */ }
}

function vibrate(pattern) {
  if (!cfg.vibration) return;
  if (navigator.vibrate) try { navigator.vibrate(pattern); } catch (e) {}
}

/*
 PhaseTimer : enchaine une liste de phases { kind, name, seconds, ... }
 callbacks : onTick(remaining, phase, index), onPhaseStart(phase, index), onDone()
*/
export class PhaseTimer {
  constructor(phases, callbacks = {}) {
    this.phases = phases;
    this.cb = callbacks;
    this.index = 0;
    this.remaining = phases.length ? phases[0].seconds : 0;
    this.running = false;
    this._int = null;
    this.paused = true;
  }

  // Le temps restant se deduit d'une ECHEANCE absolue, pas d'un compteur decremente a chaque tick :
  // un onglet en arriere-plan ou un ecran eteint fait ralentir setInterval (~1 fois/min sur Android),
  // et le chrono se figeait — on revenait a la seance avec 12 s affichees 3 minutes plus tard.
  _arm() {
    clearInterval(this._int);
    this._deadline = Date.now() + this.remaining * 1000;
    this._int = setInterval(() => this._step(), 200);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this._emitPhaseStart();
    this._arm();
  }

  pause() {
    this.paused = true;
    this.running = false;
    this._syncRemaining();
    clearInterval(this._int);
  }

  resume() {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this._arm();
  }

  toggle() { this.paused ? this.resume() : this.pause(); }

  skip() {
    clearInterval(this._int);
    this._next(true);
    if (!this.paused && this.running) this._arm();
  }

  stop() {
    clearInterval(this._int);
    this.running = false;
    this.paused = true;
  }

  _syncRemaining() {
    if (this._deadline) this.remaining = Math.max(0, Math.ceil((this._deadline - Date.now()) / 1000));
  }

  _step() {
    const left = Math.max(0, Math.ceil((this._deadline - Date.now()) / 1000));
    if (left === this.remaining && left > 0) return; // meme seconde : rien a annoncer
    const prev = this.remaining;
    this.remaining = left;
    if (left > 0) {
      if (left <= 3 && left < prev) beep(660, 0.08, 0.12);
      if (this.cb.onTick) this.cb.onTick(left, this.phases[this.index], this.index);
      return;
    }
    if (this.cb.onTick) this.cb.onTick(0, this.phases[this.index], this.index);
    beep(990, 0.18, 0.25);
    vibrate(120);
    clearInterval(this._int);
    this._next(false);
    if (!this.paused && this.running) this._arm();
  }

  _next(manual) {
    this.index++;
    if (this.index >= this.phases.length) {
      this.running = false;
      this.paused = true;
      clearInterval(this._int);
      beep(1200, 0.3, 0.3); vibrate([120, 80, 200]);
      if (this.cb.onDone) this.cb.onDone();
      return;
    }
    this.remaining = this.phases[this.index].seconds;
    this._emitPhaseStart();
  }

  _emitPhaseStart() {
    const p = this.phases[this.index];
    if (p.kind === "rest") beep(440, 0.12, 0.18); else beep(880, 0.12, 0.2);
    if (this.cb.onPhaseStart) this.cb.onPhaseStart(p, this.index);
    if (this.cb.onTick) this.cb.onTick(this.remaining, p, this.index);
  }
}

export function fmt(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
