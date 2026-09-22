// Tests chrono : le temps restant suit une echeance absolue, pas un compteur decremente.
// C'est ce qui evite le chrono fige quand l'ecran s'eteint (Android bride setInterval).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PhaseTimer, setTimerConfig, fmt } from "../js/timer.js";

setTimerConfig({ sound: false, vibration: false });

function withClock(fn) {
  const real = Date.now;
  let now = real();
  Date.now = () => now;
  try { fn(ms => { now += ms; }); } finally { Date.now = real; }
}

test("un tick en retard rattrape le temps reellement ecoule", () => {
  withClock(advance => {
    const phases = [{ kind: "work", name: "A", seconds: 30 }, { kind: "rest", name: "Repos", seconds: 20 }];
    const timer = new PhaseTimer(phases, {});
    timer.start();
    advance(10000);
    timer._step();
    assert.equal(timer.remaining, 20); // 10 s ecoulees, pas 1 seul decrement
    advance(25000);                    // depasse la fin de la phase
    timer._step();
    assert.equal(timer.index, 1);      // phase suivante enclenchee
    assert.equal(timer.remaining, 20);
    timer.stop();
  });
});

test("la pause fige le temps restant et la reprise repart du meme point", () => {
  withClock(advance => {
    const timer = new PhaseTimer([{ kind: "work", name: "A", seconds: 60 }], {});
    timer.start();
    advance(15000);
    timer.pause();
    assert.equal(timer.remaining, 45);
    advance(600000); // 10 min en pause
    assert.equal(timer.remaining, 45);
    timer.resume();
    advance(5000);
    timer._step();
    assert.equal(timer.remaining, 40);
    timer.stop();
  });
});

test("fmt", () => {
  assert.equal(fmt(65), "1:05");
  assert.equal(fmt(0), "0:00");
});
