// Tests logique course (plan, recalage, coach d'allure). Lancer : npm test (ou node --test tests/*.test.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mondayOf, generatePlan, currentWeek, estimateFitness, adaptPlan, intensifyPlan, recalibratePlan,
  planStart, markDoneDays, paceZone, paceCoachStep, coachMessage, paceSpeech, DAY_NAMES
} from "../js/running.js";

const NOW = new Date(2026, 8, 16, 12).getTime(); // mercredi 16 sept 2026, 12h
const DAY = 86400000;
const fitness = { level: "intermediaire", weeklyKm: 20, basePace: 5.8, longestKm: 10, testPace: null, source: "runs" };
const run = (daysAgo, km, pace = 6, extra = {}) => ({
  date: new Date(NOW - daysAgo * DAY).toISOString(), type: "run", exercises: [],
  durationMin: Math.round(km * pace), run: Object.assign({ distanceKm: km, paceMinKm: pace }, extra)
});

// ---------- Plan : ancrage lundi + date de course ----------
test("mondayOf : lundi 00:00 local", () => {
  const m = mondayOf(NOW);
  assert.equal(m.getDay(), 1);
  assert.equal(m.getDate(), 14);
  assert.equal(m.getHours(), 0);
  assert.equal(mondayOf(new Date(2026, 8, 20, 23)).getDate(), 14); // dimanche soir = meme semaine
});

test("plan sans date de course : duree standard, ancre lundi, jours nommes", () => {
  const p = generatePlan({ goal: "10k", fitness, now: NOW });
  assert.equal(p.weeks.length, 8);
  assert.equal(new Date(p.startDate).getDate(), 14);
  assert.deepEqual(p.weeks[0].days.map(d => d.dayName), ["Mardi", "Jeudi", "Samedi", "Dimanche"]);
  assert.equal(p.weeks[7].days.at(-1).kind, "course");
});

test("course dans 10 semaines : plan finit la semaine de course, jour J au vrai jour", () => {
  const p = generatePlan({ goal: "10k", raceDate: "2026-11-22", fitness, now: NOW }); // dimanche
  assert.equal(p.weeks.length, 10);
  assert.equal(p.weeks.at(-1).days.at(-1).kind, "course");
  assert.equal(p.weeks.at(-1).days.at(-1).dayName, "Dimanche");
  assert.equal(p.short, false);
});

test("course dans 20 semaines : le plan ne s'arrete plus 12 semaines avant", () => {
  const p = generatePlan({ goal: "10k", raceDate: "2027-01-31", fitness, now: NOW });
  assert.equal(p.weeks.length, 20);
  assert.equal(p.weeks.at(-1).days.at(-1).kind, "course");
});

test("course dans 2 semaines : plan court signale (plus de plan de 6 semaines qui depasse la course)", () => {
  const p = generatePlan({ goal: "10k", raceDate: "2026-09-27", fitness, now: NOW });
  assert.equal(p.weeks.length, 2);
  assert.equal(p.short, true);
});

test("course un samedi : affutage avant, veille au repos, jours distincts", () => {
  const p = generatePlan({ goal: "10k", raceDate: "2026-11-21", fitness, now: NOW });
  const names = p.weeks.at(-1).days.map(d => d.dayName);
  assert.equal(names.at(-1), "Samedi");
  assert.ok(!names.includes("Vendredi"));
  assert.equal(new Set(names).size, names.length);
  names.slice(0, -1).forEach(n => assert.ok(DAY_NAMES.indexOf(n) < 4));
});

test("course un lundi : seule la course reste cette semaine-la", () => {
  const p = generatePlan({ goal: "5k", raceDate: "2026-11-16", fitness, now: NOW });
  assert.equal(p.weeks.at(-1).days.length, 1);
  assert.equal(p.weeks.at(-1).days[0].dayName, "Lundi");
});

test("currentWeek : semaines lundi-dimanche", () => {
  const p = generatePlan({ goal: "10k", fitness, now: new Date(2026, 8, 18, 12).getTime() }); // cree un vendredi
  assert.equal(currentWeek(p, new Date(2026, 8, 20, 22).getTime()), 1); // dimanche soir
  assert.equal(currentWeek(p, new Date(2026, 8, 21, 8).getTime()), 2);  // lundi matin
});

test("compat : ancien plan sans startDate reste ancre sur generatedAt", () => {
  const p = generatePlan({ goal: "10k", fitness, now: NOW });
  delete p.startDate;
  assert.equal(planStart(p), NOW);
  assert.equal(currentWeek(p, NOW + 8 * DAY), 2);
});

test("markDoneDays : tag exact planWeek/planDay (non-regression)", () => {
  const plan = generatePlan({ goal: "10k", fitness, now: NOW });
  markDoneDays(plan, [run(0, 3, 6, { planWeek: 1, planDay: 2 })]);
  assert.ok(plan.weeks[0].days[2].done);
  assert.ok(!plan.weeks[0].days[0].done);
});

// ---------- Volume hebdo ----------
test("volume hebdo : semaines sans course comptees (plus de surestimation)", () => {
  const f = estimateFitness([run(1, 8), run(2, 7), run(3, 5), run(26, 4)], null, NOW);
  assert.equal(f.weeklyKm, 6); // 24 km / 4 semaines (ancien calcul : 12)
});

test("volume hebdo : nouvel utilisateur (1 semaine d'historique) pas penalise", () => {
  assert.equal(estimateFitness([run(1, 5), run(3, 5), run(5, 5)], null, NOW).weeklyKm, 15);
});

// ---------- Recalage ----------
test("adaptPlan decrochage : garde ancrage, fin, semaines passees ; cooldown 7 j", () => {
  const plan = generatePlan({ goal: "10k", raceDate: "2026-11-22", fitness, now: NOW - 22 * DAY });
  const a = adaptPlan(plan, [], null, NOW);
  assert.ok(a);
  assert.equal(a.lastAdaptation.reason, "decrochage");
  assert.equal(a.startDate, plan.startDate);
  assert.equal(a.weeks.length, plan.weeks.length);
  assert.equal(currentWeek(a, NOW), currentWeek(plan, NOW));
  assert.deepEqual(a.weeks[0], plan.weeks[0]);
  assert.equal(a.weeks.at(-1).days.at(-1).dayName, "Dimanche");
  assert.equal(adaptPlan(a, [], null, NOW + 2 * DAY), null);
});

test("adaptPlan progression : vraies courses plus rapides -> plan recale vers le haut", () => {
  const plan = generatePlan({ goal: "10k", fitness: { ...fitness, basePace: 6.3 }, now: NOW - 22 * DAY });
  const runs = [];
  for (let d = 1; d <= 20; d += 2) runs.push(run(d, 8, 5.5));
  const a = adaptPlan(plan, runs, null, NOW);
  assert.ok(a);
  assert.equal(a.lastAdaptation.reason, "progression");
  assert.ok(a.zones.tempo < plan.zones.tempo);
});

test("adaptPlan : pas de fausse progression sans assez de vraies courses", () => {
  const plan = generatePlan({ goal: "10k", fitness: { level: "debutant", weeklyKm: 5, basePace: 7, source: "questionnaire" }, now: NOW - 22 * DAY });
  assert.equal(adaptPlan(plan, [run(12, 15, 6.5), run(5, 15, 6.5)], null, NOW), null);
});

test("intensifyPlan / recalibratePlan : ancrage et fin conserves", () => {
  const plan = generatePlan({ goal: "10k", raceDate: "2026-11-22", fitness, now: NOW - 10 * DAY });
  const i = intensifyPlan(plan, "2026-11-22");
  assert.equal(i.startDate, plan.startDate);
  assert.equal(i.weeks.length, plan.weeks.length);
  assert.ok(i.zones.tempo < plan.zones.tempo);
  const r = recalibratePlan(plan, [run(1, 8, 5.9), run(3, 8, 5.9), run(5, 8, 5.9)], "2026-11-22");
  assert.equal(r.plan.startDate, plan.startDate);
  assert.equal(r.plan.weeks.length, plan.weeks.length);
});

// ---------- Coach vocal d'allure ----------
test("paceZone : marge 9 s/km", () => {
  assert.equal(paceZone(5.2, 5.0), "slow");
  assert.equal(paceZone(4.8, 5.0), "fast");
  assert.equal(paceZone(5.1, 5.0), "ok");
  assert.equal(paceZone(5.1, null), null);
});

// samples = [[tSec, pace]] -> [[tSec, say]] (cible 5:00 /km)
function drive(samples) {
  let st = null;
  const out = [];
  for (const [t, pace] of samples) {
    const r = paceCoachStep(st, pace, 5.0, t * 1000);
    st = r.st;
    if (r.say) out.push([t, r.say]);
  }
  return out;
}
const range = (from, to, pace) => Array.from({ length: to - from + 1 }, (_, i) => [from + i, pace]);

test("coach : silence pendant la mise en route (60 s)", () => {
  assert.deepEqual(drive(range(0, 59, 6.0)), []);
});

test("coach : alerte apres 20 s hors cible, rappel toutes les 45 s", () => {
  const says = drive([...range(0, 70, 5.0), ...range(71, 200, 5.5)]);
  assert.deepEqual(says, [[91, "slow"], [136, "slow"], [181, "slow"]]);
});

test("coach : yo-yo GPS de quelques secondes ignore", () => {
  const s = range(0, 70, 5.0);
  for (let t = 71; t < 200; t++) s.push([t, t % 20 < 10 ? 5.5 : 5.0]);
  assert.deepEqual(drive(s), []);
});

test("coach : retour dans la cible annonce une fois", () => {
  const says = drive([...range(0, 70, 5.0), ...range(71, 100, 5.5), ...range(101, 160, 5.0)]);
  assert.deepEqual(says, [[91, "slow"], [111, "back"]]);
});

test("coach : bascule lent -> rapide = nouvelle alerte sans attendre le rappel", () => {
  const says = drive([...range(0, 70, 5.0), ...range(71, 95, 5.5), ...range(96, 130, 4.5)]);
  assert.deepEqual(says, [[91, "slow"], [116, "fast"]]);
});

test("coach : phrases lisibles par la synthese vocale", () => {
  assert.equal(paceSpeech(5 + 40 / 60), "5 minutes 40");
  assert.equal(paceSpeech(6), "6 minutes");
  assert.equal(paceSpeech(4.999), "5 minutes");
  const m = coachMessage("slow", 5.5, 5.0);
  assert.match(m, /Trop lent/);
  assert.match(m, /5 minutes 30 au kilo/);
  assert.match(coachMessage("fast", 4.5, 5.0, 1), /trop vite/);
});
