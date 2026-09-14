// Tests etat / persistance (muscu, energie, historique, recalage auto). Lancer : npm test
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// localStorage en memoire (store.js ne le lit qu'a l'appel, pas a l'import)
const mem = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true, writable: true,
  value: {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
    clear: () => mem.clear()
  }
});

const store = await import("../js/store.js");
const { generatePlan } = await import("../js/running.js");
const DAY = 86400000;

beforeEach(() => { mem.clear(); store.resetAll(); });

const kbSession = (weight, reps, rpe) => ({
  type: "express", durationMin: 20,
  exercises: [{ id: "kb-goblet-squat", name: "Goblet squat", primaryMuscle: "jambes", sets: 3, type: "reps", actualReps: reps, weight, rpe }]
});

// ---------- Muscu : paliers kettlebell ----------
test("KB : passage au palier superieur applique le NOUVEAU poids", () => {
  const r = store.recordSession(kbSession(12, 16, "facile"));
  const st = store.getExoState("kb-goblet-squat");
  assert.equal(st.weight, 16);
  assert.equal(st.reps, 8);
  assert.equal(r.changes[0].note, "passe au 16 kg");
});

test("KB : deja au poids max -> garde le poids, message generique", () => {
  const r = store.recordSession(kbSession(16, 16, "facile"));
  assert.equal(store.getExoState("kb-goblet-squat").weight, 16);
  assert.equal(r.changes[0].note, "passe au cran de kettlebell superieur");
});

test("KB : progression normale en reps (non-regression)", () => {
  store.recordSession(kbSession(12, 10, "correct"));
  const st = store.getExoState("kb-goblet-squat");
  assert.equal(st.reps, 11);
  assert.equal(st.weight, 12);
});

// ---------- Energie ----------
test("energie : 100 au repos, baisse apres seance, remonte avec le temps", () => {
  assert.equal(store.currentEnergy(), 100);
  store.recordSession(kbSession(12, 10, "correct")); // 20 min
  const now = Date.now();
  assert.equal(store.currentEnergy(now), 80);
  assert.equal(store.currentEnergy(now + 36 * 3600000), 95); // 2 demi-vies
  assert.equal(store.currentEnergy(now + 8 * DAY), 100);
});

// ---------- Historique ----------
test("historique : plus de troncature a 500 entrees", () => {
  const s = store.getState();
  for (let i = 0; i < 520; i++) {
    s.history.push({ date: new Date(Date.now() - (i + 1) * DAY).toISOString(), type: "run", source: "manual",
      durationMin: 30, exercises: [], run: { distanceKm: 5, paceMinKm: 6 } });
  }
  store.recordRun({ distanceKm: 5, durationMin: 30 });
  assert.equal(store.getState().history.length, 521);
});

// ---------- Course : recalage auto + fusion Strava ----------
test("recalage auto du plan apres une course saisie (plus seulement apres Strava)", () => {
  const s = store.getState();
  s.running.plan = generatePlan({ goal: "10k", fitness: { level: "intermediaire", weeklyKm: 20, basePace: 5.8, source: "runs" }, now: Date.now() - 22 * DAY });
  const start = s.running.plan.startDate;
  const r = store.recordRun({ distanceKm: 5, durationMin: 30 });
  assert.ok(r.planAdapted);
  assert.equal(s.running.plan.startDate, start);
  assert.equal(s.running.plan.lastAdaptation.reason, "decrochage");
});

test("Strava : fusion avec une course locale identique (non-regression)", () => {
  const local = store.recordRun({ distanceKm: 10, durationMin: 55 }).entry;
  const startIso = new Date(new Date(local.date).getTime() - 55 * 60000).toISOString();
  const r = store.insertRuns([{ date: startIso, source: "strava", stravaId: 42, distanceKm: 10.2, durationMin: 54, avgHr: 150 }]);
  assert.equal(r.merged, 1);
  assert.equal(r.added, 0);
  assert.equal(store.getRuns().length, 1);
  assert.equal(store.getRuns()[0].stravaId, 42);
});

// ---------- Saisie manuelle ----------
test("saisie manuelle : course passee inseree a sa place, allure exacte a la seconde", () => {
  store.recordRun({ distanceKm: 5, durationMin: 30 });
  const r = store.recordRun({ date: new Date(Date.now() - 3 * DAY).toISOString(), distanceKm: 10, durationSec: 3150, source: "manual", app: "autre-appli" });
  assert.equal(store.getState().history[1], r.entry);
  assert.equal(r.entry.run.paceMinKm, 5.25);
  assert.equal(r.entry.durationMin, 53);
  assert.equal(r.entry.run.app, "autre-appli");
});

test("saisie manuelle : course similaire deja presente detectee", () => {
  const start = new Date(Date.now() - 2 * DAY);
  store.insertRuns([{ date: start.toISOString(), source: "strava", stravaId: 7, distanceKm: 10.1, durationMin: 52 }]);
  assert.ok(store.findSimilarRun({ date: new Date(start.getTime() + 10 * 60000).toISOString(), distanceKm: 10 }));
  assert.equal(store.findSimilarRun({ date: new Date(start.getTime() - DAY).toISOString(), distanceKm: 10 }), null);
});

test("Strava : fusionne une course saisie a la main datee a l'heure de depart", () => {
  const start = new Date(Date.now() - DAY);
  store.recordRun({ date: start.toISOString(), distanceKm: 10, durationSec: 3120, source: "manual" });
  const r = store.insertRuns([{ date: new Date(start.getTime() + 5 * 60000).toISOString(), source: "strava", stravaId: 9, distanceKm: 10.1, durationMin: 52 }]);
  assert.equal(r.merged, 1);
});
