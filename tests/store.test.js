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

test("KB : deja au poids max -> garde le poids et continue en reps (plus de reset a 8)", () => {
  const r = store.recordSession(kbSession(16, 16, "facile"));
  const st = store.getExoState("kb-goblet-squat");
  assert.equal(st.weight, 16);
  assert.equal(st.reps, 18); // 16 + 2, au lieu d'un retour a 8 qui annulait la progression
  assert.match(r.changes[0].note, /charge max atteinte/);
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

test("Strava : la fusion adopte duree ET distance Strava (allure coherente)", () => {
  const start = new Date(Date.now() - DAY);
  store.recordRun({ date: start.toISOString(), distanceKm: 10, durationSec: 3029, source: "manual" });
  store.insertRuns([{ date: start.toISOString(), source: "strava", stravaId: 11, distanceKm: 10.42, durationSec: 3029 }]);
  const run = store.getRuns()[0].run;
  assert.equal(run.distanceKm, 10.42);
  assert.equal(run.durationSec, 3029);
  assert.equal(run.paceMinKm, Math.round((3029 / 60 / 10.42) * 100) / 100); // 4.84, plus 4.80
});

// ---------- Etape 0 : sauvegarde assainie ----------
test("sauvegarde : historique remis dans l'ordre au chargement", () => {
  const mk = (daysAgo, km) => ({ date: new Date(Date.now() - daysAgo * DAY).toISOString(), type: "run", durationMin: 30, exercises: [], run: { distanceKm: km, paceMinKm: 6 } });
  mem.set("karise_save_v4", JSON.stringify({ history: [mk(30, 1), mk(1, 2), mk(10, 3)] }));
  const s = store.loadState();
  const dates = s.history.map(h => new Date(h.date).getTime());
  assert.deepEqual(dates, [...dates].sort((a, b) => b - a)); // recent -> ancien
});

test("sauvegarde : entrees malformees ecartees au lieu de casser l'app", () => {
  mem.set("karise_save_v4", JSON.stringify({
    history: [
      { date: "hier", type: "express", durationMin: 20, exercises: [] },                   // date illisible
      { date: new Date().toISOString(), type: "express", durationMin: 20, exercises: [null, { id: "push-up", sets: 3, type: "reps", actualReps: 10, rpe: "correct" }] },
      null
    ],
    goals: "dos",          // chaine au lieu d'un tableau
    equipment: null,
    profile: { benchmarks: { pushups: 99999 } }
  }));
  const s = store.loadState();
  assert.equal(s.history.length, 1);
  assert.equal(s.history[0].exercises.length, 1);
  assert.deepEqual(s.goals, []);
  assert.deepEqual(s.equipment, []);
  assert.equal(s.profile.benchmarks.pushups, 300); // borne de plausibilite
  store.recomputeDerived(); // ne doit plus jeter
  assert.deepEqual(store.muscleDebt(), []);
});

test("sauvegarde : cle __proto__ ignoree", () => {
  mem.set("karise_save_v4", JSON.stringify(JSON.parse('{"__proto__":{"pollue":true},"xp":10}')));
  store.loadState();
  assert.equal({}.pollue, undefined);
  assert.equal(Object.getPrototypeOf(store.getState()), Object.prototype);
});

test("migration : l'ancienne cle V1 est reprise sans etre detruite", () => {
  mem.clear();
  const legacy = { onboarded: true, xp: 500, history: [], profile: { name: "Karim" } };
  mem.set("karise_save_v1", JSON.stringify(legacy));
  const s = store.loadState();
  assert.equal(s.profile.name, "Karim");
  assert.ok(mem.has("karise_save_v4"));                       // copie V4 ecrite
  assert.equal(JSON.parse(mem.get("karise_save_v1")).xp, 500); // V1 intacte pour les anciennes versions
});

// ---------- Etape 1 : le coach ne ment plus ----------
test("XP non finie : plus de gel de l'app", () => {
  assert.deepEqual(store.levelFromXp(Infinity), { level: 1, intoLevel: 0, forNext: 100 });
  assert.deepEqual(store.levelFromXp(NaN), { level: 1, intoLevel: 0, forNext: 100 });
  const r = store.recordSession({ type: "libre", durationMin: Number("1e400"), exercises: [{ id: "push-up", name: "Pompes", primaryMuscle: "pectoraux", sets: 3, type: "reps", actualReps: 10, rpe: "correct" }] });
  assert.ok(Number.isFinite(r.gained));
  assert.ok(store.getState().history[0].durationMin <= 600); // borne a la source
});

test("titres : acquis une fois, jamais repris (cliquet)", () => {
  const s = store.getState();
  const day = i => new Date(Date.now() - i * DAY).toISOString();
  for (let i = 0; i < 8; i++) {
    s.history.push({ date: day(i), type: "express", durationMin: 20, exercises: [{ id: "push-up", name: "Pompes", primaryMuscle: "pectoraux", sets: 3, type: "reps", actualReps: 10, rpe: "correct" }] });
  }
  store.recomputeDerived();
  assert.ok(store.getState().titles.includes("discipline"));
  const xpAvecSerie = store.getState().xp;
  // la serie est cassee : on supprime les 2 jours les plus recents
  s.history = s.history.filter(h => new Date(h.date).getTime() < Date.now() - 2 * DAY);
  store.recomputeDerived();
  assert.ok(store.getState().titles.includes("discipline"), "le titre ne doit pas etre revoque");
  assert.ok(store.getState().xp < xpAvecSerie); // moins de seances, mais le bonus du titre reste
});

test("rang : une seule valeur saisie ne donne plus le rang S", () => {
  const s = store.getState();
  s.profile.benchmarks = { plank: 300 };
  assert.equal(store.performanceRank().rank, "D");
  s.profile.benchmarks = { plank: 300, pushups: 75, pullups: 32, squat: 120 };
  assert.equal(store.performanceRank().rank, "S"); // le rang reste atteignable, sur les 4 mouvements
});

test("kettlebell au palier max : plus de dent de scie, on progresse en reps", () => {
  const s = store.getState();
  s.settings.kbWeights = [8, 12, 16];
  const kb = (reps) => ({ type: "express", durationMin: 20, exercises: [{ id: "kb-goblet-squat", name: "Goblet squat", primaryMuscle: "jambes", sets: 3, type: "reps", actualReps: reps, weight: 16, rpe: "facile" }] });
  let reps = 16;
  for (let i = 0; i < 6; i++) {
    store.recordSession(kb(reps));
    const st = store.getExoState("kb-goblet-squat");
    assert.equal(st.weight, 16);
    assert.ok(st.reps > reps, `les reps doivent monter (etait ${reps}, devient ${st.reps})`);
    reps = st.reps;
  }
  assert.ok(reps >= 28, `progression reelle attendue, obtenu ${reps}`);
});

test("charge d'entrainement : pas d'alerte avant 3 semaines d'historique", () => {
  const s = store.getState();
  for (let i = 0; i < 3; i++) {
    s.history.push({ date: new Date(Date.now() - i * DAY).toISOString(), type: "express", durationMin: 40, exercises: [{ id: "push-up", name: "Pompes", primaryMuscle: "pectoraux", sets: 3, type: "reps", actualReps: 10, rpe: "dur" }] });
  }
  store.recomputeDerived();
  const load = store.trainingLoad();
  assert.equal(load.ratio, null);
  assert.equal(load.level, "info");
});

test("course aberrante marquee suspecte (saut GPS)", () => {
  const r = store.recordRun({ distanceKm: 42.2, durationMin: 1 });
  assert.equal(r.entry.run.suspect, true);
  const ok = store.recordRun({ distanceKm: 10, durationSec: 3000 });
  assert.equal(ok.entry.run.suspect, false);
});

test("KB : charge max atteinte sur un exo de jambes + gilet possede -> conseille le gilet", () => {
  const s = store.loadState();
  s.equipment = ["kettlebell", "gilet"]; s.settings.kbWeights = [8, 12, 20]; store.saveState();
  const r = store.recordSession(kbSession(20, 16, "facile"));
  assert.match(r.changes[0].note, /gilet/);
  assert.equal(store.getExoState("kb-goblet-squat").weight, 20);
});

// ---------- Salle : double progression, lest, lieu ----------
const gymSession = (id, weight, reps, rpe, load = "gym") => ({
  type: "libre", durationMin: 60,
  exercises: [{ id, name: id, primaryMuscle: "jambes", sets: 3, type: "reps", actualReps: reps, weight, load, rpe }]
});

test("salle : 12 reps avec de la marge -> charge +1 cran, retour a 8 reps", () => {
  const r = store.recordSession(gymSession("leg-press", 80, 12, "correct"));
  const st = store.getExoState("leg-press");
  assert.equal(st.weight, 85);
  assert.equal(st.reps, 8);
  assert.match(r.changes[0].note, /85 kg/);
  store.recordSession(gymSession("db-curl", 12, 10, "facile"));
  assert.equal(store.getExoState("db-curl").weight, 14);
});

test("salle : sous le haut de la fourchette -> meme charge, +1 rep, jamais au-dela de 12", () => {
  store.recordSession(gymSession("lat-pulldown", 50, 9, "correct"));
  let st = store.getExoState("lat-pulldown");
  assert.equal(st.weight, 50);
  assert.equal(st.reps, 10);
  store.recordSession(gymSession("lat-pulldown", 50, 11, "dur"));
  st = store.getExoState("lat-pulldown");
  assert.equal(st.weight, 50);
  assert.ok(st.reps <= 12);
});

test("salle : les paliers kettlebell ne s'appliquent pas aux machines", () => {
  const s = store.getState();
  s.settings.kbWeights = [8, 12, 16]; store.saveState();
  const r = store.recordSession(gymSession("db-rdl", 12, 16, "dur"));
  assert.equal(store.getExoState("db-rdl").weight, 12);
  assert.ok(!r.changes.some(c => /16 kg|kettlebell/.test(c.note || "")));
});

test("lest sur un exo au poids du corps : note, sans palier kettlebell ni cran de salle", () => {
  const s = store.getState();
  s.settings.kbWeights = [8, 12, 16]; store.saveState();
  const r = store.recordSession(gymSession("push-up", 8, 20, "facile", "lest"));
  const st = store.getExoState("push-up");
  assert.equal(st.weight, 8);
  assert.equal(st.reps, 22);
  assert.ok(!r.changes.some(c => /kg/.test(c.note || "")));
});

test("gymStep : 2 kg sous 40 kg, ~5 % au-dessus", () => {
  assert.equal(store.gymStep(10), 2);
  assert.equal(store.gymStep(80), 5);
  assert.equal(store.gymStep(50), 2.5);
});

test("lieu : salle utilise le materiel de salle, valeurs fausses corrigees au chargement", () => {
  const s = store.getState();
  s.equipment = ["kettlebell"]; s.gymEquipment = ["halteres", "poulie"];
  assert.deepEqual(store.activeEquipment(), ["kettlebell"]);
  s.settings.place = "salle";
  assert.deepEqual(store.activeEquipment(), ["halteres", "poulie"]);
  store.saveState();
  const raw = JSON.parse(localStorage.getItem("karise_save_v4"));
  raw.settings.place = "ailleurs"; raw.settings.gymName = "x".repeat(99); raw.gymEquipment = ["halteres", 3];
  raw.history = [{ date: new Date().toISOString(), type: "libre", exercises: [{ id: "leg-press", load: "bizarre", weight: 50 }, { id: "db-row", load: "gym", weight: 20 }] }];
  localStorage.setItem("karise_save_v4", JSON.stringify(raw));
  store.loadState();
  const t = store.getState();
  assert.equal(t.settings.place, "maison");
  assert.equal(t.settings.gymName.length, 40);
  assert.deepEqual(t.gymEquipment, ["halteres"]);
  assert.equal(t.history[0].exercises[0].load, null);
  assert.equal(t.history[0].exercises[1].load, "gym");
});

test("lest retire : champ vide -> plus de lest propose", () => {
  store.recordSession(gymSession("push-up", 8, 15, "correct", "lest"));
  assert.equal(store.getExoState("push-up").weight, 8);
  store.recordSession(gymSession("push-up", 0, 15, "correct", "lest"));
  assert.equal(store.getExoState("push-up").weight, undefined);
});

// ---------- Seance notee apres coup ----------
test("seance libre datee dans le passe : rangee a sa date, la progression part de la plus recente", () => {
  store.recordSession(kbSession(16, 10, "correct"));
  const past = new Date(Date.now() - 3 * DAY).toISOString();
  store.recordSession({ ...kbSession(12, 12, "correct"), type: "libre", date: past });
  const h = store.getState().history;
  assert.equal(h.length, 2);
  assert.equal(h[1].type, "libre");
  assert.equal(h[1].date, past);
  assert.equal(store.getState().exoState["kb-goblet-squat"].weight, 16);
  const future = new Date(Date.now() + 5 * DAY).toISOString();
  store.recordSession({ ...kbSession(16, 10, "correct"), date: future });
  assert.ok(new Date(store.getState().history[0].date).getTime() <= Date.now());
});

// ---------- Records et stats avec plusieurs lignes de charge ----------
test("exo charge : record = charge la plus lourde (un seul par exo), stats comptees une fois par exo", () => {
  const line = (w, reps, rpe = "correct") => ({ id: "pec-deck-fly", name: "Pec fly", primaryMuscle: "pectoraux", sets: 2, type: "reps", actualReps: reps, weight: w, load: "gym", rpe });
  const force0 = store.getState().stats.force;
  const r = store.recordSession({ type: "libre", durationMin: 30, exercises: [
    { ...line(26, 30), rpe: null }, line(40, 11), line(47, 10), line(54, 10)] });
  assert.equal(r.prs.length, 1);
  assert.equal(r.prs[0].label, "54 kg x 10");
  assert.equal(store.getState().stats.force, force0 + 0.5); // 1 exo distinct = demi-point, pas +1
  const r2 = store.recordSession({ type: "libre", durationMin: 30, exercises: [line(50, 14)] });
  assert.equal(r2.prs.length, 0); // plus de reps mais plus leger : pas un record
});

test("cardio machine : la duree faite est gardee (pas plafonnee a 2 min)", () => {
  store.recordSession({ type: "libre", durationMin: 20, exercises: [{ id: "stair-climber", name: "Escalier", primaryMuscle: "cardio", sets: 1, type: "interval", actualWork: 840, rpe: "correct" }] });
  assert.equal(store.getState().exoState["stair-climber"].work, 840);
});
