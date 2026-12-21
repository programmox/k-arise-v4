// Tests objectif corps (trajectoire, tendance, calories, sauvegarde). Lancer : npm test
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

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

const body = await import("../js/body.js");
const store = await import("../js/store.js");
const DAY = 86400000;

beforeEach(() => { mem.clear(); store.resetAll(); });

test("trajectoire : prise de muscle puis seche, masse maigre visee atteinte", () => {
  const p = body.planToGoal({ weightKg: 78, fatPct: 14, goal: { weightKg: 80, fatPct: 10 }, experience: "intermediaire" });
  assert.ok(p.reached);
  assert.equal(p.phases[0].type, "prise");
  assert.equal(p.phases[p.phases.length - 1].type, "seche");
  const end = p.months[p.months.length - 1];
  assert.ok(Math.abs(end.leanKg - p.leanGoal) < 0.1);
  assert.ok(Math.abs(end.fatPct - 10) < 0.2);
});

test("trajectoire : mini-seche quand le gras depasse le plafond", () => {
  const p = body.planToGoal({ weightKg: 78, fatPct: 14, goal: { weightKg: 86, fatPct: 10 }, experience: "intermediaire" });
  const types = p.phases.map(x => x.type);
  assert.ok(types.length >= 3, types.join(","));
  for (const m of p.months) assert.ok(m.fatPct < 15.6, `gras ${m.fatPct.toFixed(1)} au mois ${m.month}`);
});

test("trajectoire : objectif deja assez muscle = seche seule ; donnees manquantes = null", () => {
  const p = body.planToGoal({ weightKg: 80, fatPct: 18, goal: { weightKg: 74, fatPct: 12 } });
  assert.deepEqual(p.phases.map(x => x.type), ["seche"]);
  assert.equal(body.planToGoal({ weightKg: 78, fatPct: null, goal: { weightKg: 80, fatPct: 10 } }), null);
});

test("un debutant progresse plus vite qu'un avance", () => {
  const goal = { weightKg: 82, fatPct: 12 };
  const a = body.planToGoal({ weightKg: 78, fatPct: 14, goal, experience: "debutant" });
  const b = body.planToGoal({ weightKg: 78, fatPct: 14, goal, experience: "avance" });
  assert.ok(a.totalMonths < b.totalMonths);
});

test("tendance : pente en kg/mois, rien sans assez de pesees", () => {
  const now = Date.parse("2027-03-01T08:00:00Z");
  const e = [0, 7, 14, 21].map(d => ({ date: new Date(now - d * DAY).toISOString(), weightKg: 78 + (21 - d) * 0.02 }));
  const t = body.weightTrend(e, now);
  assert.ok(Math.abs(t.perMonth - 0.02 * 30.44) < 0.01);
  assert.equal(body.weightTrend(e.slice(0, 2), now), null);
});

test("conseil calories : prise trop lente = +150, seche trop rapide = +150, dans la cible = 0", () => {
  assert.equal(body.kcalAdvice({ perMonth: 0 }, "prise", 78, "intermediaire").kcal, 150);
  assert.equal(body.kcalAdvice({ perMonth: 2.5 }, "prise", 78, "intermediaire").kcal, -150);
  assert.equal(body.kcalAdvice({ perMonth: 0.7 }, "prise", 78, "intermediaire").kcal, 0);
  assert.equal(body.kcalAdvice({ perMonth: -4 }, "seche", 78, "intermediaire").kcal, 150);
  assert.equal(body.kcalAdvice({ perMonth: 0 }, "seche", 78, "intermediaire").kcal, -150);
  assert.equal(body.kcalAdvice(null, "prise", 78).kcal, 0);
});

test("sauvegarde : une mesure par jour, le poids du profil suit la derniere pesee", () => {
  store.addBodyEntry({ date: "2027-01-10T08:00:00Z", weightKg: 78, fatPct: 14 });
  store.addBodyEntry({ date: "2027-01-10T19:00:00Z", weightKg: 78.4, fatPct: 14.2 });
  store.addBodyEntry({ date: "2027-01-03T08:00:00Z", weightKg: 77.5 });
  const s = store.getState();
  assert.equal(s.body.entries.length, 2);
  assert.equal(s.body.entries[0].weightKg, 78.4);
  assert.equal(s.profile.weightKg, 78.4);
  assert.equal(store.addBodyEntry({ weightKg: 5 }), false);
});

test("objectif : statut, calories de phase et ajustement cumule par phase", () => {
  store.getState().profile.experience = "intermediaire";
  store.addBodyEntry({ date: new Date().toISOString(), weightKg: 78, fatPct: 14 });
  store.setBodyGoal({ label: "Test", weightKg: 80, fatPct: 10 });
  let st = store.bodyStatus();
  assert.equal(st.phase, "prise");
  assert.equal(st.kcalDelta, 250);
  store.applyKcalAdjust("prise", 150);
  store.applyKcalAdjust("prise", 150);
  st = store.bodyStatus();
  assert.equal(st.kcalDelta, 550);
  assert.equal(store.bodyNutritionPlan().goal, "prise-muscle");
  store.setBodyGoal(null);
  assert.equal(store.bodyNutritionPlan(), null);
});

test("sauvegarde : objectif et mesures abimes ecartes au chargement", () => {
  localStorage.setItem("karise_save_v4", JSON.stringify({ onboarded: true, body: {
    entries: [{ date: "pas une date", weightKg: 70 }, { date: "2027-01-01", weightKg: "abc" }, { date: "2027-01-02", weightKg: 79, fatPct: 99 }],
    goal: { weightKg: 80, fatPct: 1 }, adjust: { phase: "x", kcal: 9999 } } }));
  const s = store.loadState();
  assert.equal(s.body.entries.length, 1);
  assert.equal(s.body.entries[0].fatPct, null); // 99 % ecarte, pas borne
  assert.equal(s.body.goal, null);
  assert.equal(s.body.adjust, null);
});

test("trajectoire : jamais bloquee en seche (arrondis flottants)", () => {
  for (const w of [76, 77.2, 78, 78.6, 79.1, 81]) for (const f of [12, 13.4, 14, 14.3, 16.5]) {
    const p = body.planToGoal({ weightKg: w, fatPct: f, goal: { weightKg: 82, fatPct: 10 }, experience: "intermediaire" });
    assert.ok(p.reached && p.totalMonths < 120, `${w} kg ${f} % : ${p.totalMonths} mois`);
    assert.equal(p.phases[p.phases.length - 1].type, "seche");
  }
});

test("prise de muscle : le rythme baisse avec les annees, jamais sous le plancher", () => {
  assert.ok(body.leanRateAt("debutant", 0) > body.leanRateAt("debutant", 12));
  assert.ok(Math.abs(body.leanRateAt("debutant", 12) - 0.35) < 1e-9); // moitie apres 12 mois
  assert.equal(body.leanRateAt("debutant", 120), 0.15);
  assert.equal(body.leanRateAt("avance", 120), 0.15);
  const fresh = body.planToGoal({ weightKg: 78, fatPct: 14, goal: { weightKg: 84, fatPct: 12 }, experience: "debutant" });
  const veteran = body.planToGoal({ weightKg: 78, fatPct: 14, goal: { weightKg: 84, fatPct: 12 }, experience: "debutant", trainedMonths: 24 });
  assert.ok(veteran.totalMonths > fresh.totalMonths);
});

test("FFMI : niveau deduit de la taille, objectif 79 kg / 10 % a 1,80 m realiste", () => {
  assert.equal(body.levelFromFfmi(19), "debutant");
  assert.equal(body.levelFromFfmi(21), "intermediaire");
  assert.equal(body.levelFromFfmi(23), "avance");
  const p = body.planToGoal({ weightKg: 71, fatPct: 15, goal: { weightKg: 79, fatPct: 10 }, experience: "avance", heightM: 1.80 });
  assert.equal(p.level, "debutant"); // la taille prime sur l'auto-declaration
  assert.ok(p.ffmiGoal > 21.5 && p.ffmiGoal < 22.2, String(p.ffmiGoal));
  assert.ok(p.ffmiGoal < body.FFMI_NATURAL_CAP);
  assert.ok(p.reached && p.totalMonths >= 24 && p.totalMonths <= 60, `${p.totalMonths} mois`);
  // meme objectif a 1,68 m : au-dela de la limite naturelle
  const q = body.planToGoal({ weightKg: 71, fatPct: 15, goal: { weightKg: 79, fatPct: 10 }, heightM: 1.68 });
  assert.ok(q.ffmiGoal > body.FFMI_NATURAL_CAP);
});

test("bodyStatus : taille du profil et anciennete du suivi pris en compte", () => {
  const s = store.loadState();
  s.profile.heightCm = 180; store.saveState();
  const t0 = Date.parse("2026-01-10T08:00:00Z");
  store.addBodyEntry({ weightKg: 71, fatPct: 15, date: new Date(t0).toISOString() });
  store.setBodyGoal({ weightKg: 79, fatPct: 10 });
  const early = store.bodyStatus(t0 + DAY);
  const late = store.bodyStatus(t0 + 400 * DAY);
  assert.equal(early.heightM, 1.8);
  assert.equal(early.plan.level, "debutant");
  assert.ok(late.plan.totalMonths > early.plan.totalMonths);
});
