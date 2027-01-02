// Tests de la SEANCE LIBRE : tri par type de seance, recherche FR/EN, plusieurs charges par exo. Lancer : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

globalThis.fetch = async () => ({
  ok: true,
  json: async () => JSON.parse(await readFile(new URL("../data/exercises.json", import.meta.url), "utf8"))
});

const { loadExercises, allExercises } = await import("../js/engine.js");
const { exoMode, matchExo, groupExercises, libreEntries, lineText, exoProgress, exoMemo, groupSession, LIBRE_TEMPLATES, sensitiveZones } = await import("../js/libre-logic.js");
await loadExercises();
const byId = id => allExercises().find(e => e.id === id);

test("chaque exercice a un nom anglais", () => {
  for (const e of allExercises()) assert.ok(e.en && typeof e.en === "string", `en manquant : ${e.id}`);
});

test("types de seance separes : kettlebell jamais melange avec la salle", () => {
  assert.equal(exoMode(byId("leg-curl")), "salle");
  assert.equal(exoMode(byId("trx-row")), "salle");
  assert.equal(exoMode(byId("kb-swing")), "kb");
  assert.equal(exoMode(byId("push-up")), "pdc");
  const salle = allExercises().filter(e => exoMode(e) === "salle");
  assert.ok(salle.every(e => !(e.equipment || []).includes("kettlebell")));
});

test("recherche par le nom ecrit sur la machine (anglais) ou en francais, sans accents", () => {
  const find = q => allExercises().filter(e => matchExo(e, q)).map(e => e.id);
  assert.ok(find("pectoral fly").includes("pec-deck-fly"));
  assert.ok(find("Iso-Lateral Decline Press").includes("decline-press-machine"));
  assert.ok(find("leg extension").includes("leg-extension"));
  assert.ok(find("mollets").includes("machine-calf-raise"));
  assert.ok(find("lat machine").includes("lat-pulldown"));
  assert.ok(find("presse a cuisses").includes("leg-press"));
  assert.ok(find("développé décliné").includes("decline-press-machine"));
});

test("groupes : machines de salle rangees comme l'onglet SALLE, aucun exo perdu", () => {
  for (const mode of ["salle", "kb", "pdc"]) {
    const list = allExercises().filter(e => exoMode(e) === mode);
    const groups = groupExercises(list, mode);
    assert.equal(groups.reduce((n, g) => n + g.items.length, 0), list.length, mode);
  }
  const salle = groupExercises(allExercises().filter(e => exoMode(e) === "salle"), "salle");
  const jambes = salle.find(g => g.id === "jambes").items.map(e => e.id);
  assert.ok(jambes.includes("leg-extension") && jambes.includes("machine-calf-raise"));
});

test("pyramide : une entree par charge, echauffement sans ressenti, la plus lourde en dernier", () => {
  const fly = byId("pec-deck-fly");
  const ext = byId("leg-extension");
  const out = libreEntries([
    { exo: fly, rpe: "dur", blocks: [
      { sets: 3, reps: 30, weight: "26", warm: true },
      { sets: 2, reps: 11, weight: "40" },
      { sets: 2, reps: 10, weight: "54" },
      { sets: 2, reps: 10, weight: "47" }
    ] },
    { exo: ext, rpe: "correct", blocks: [{ sets: 3, reps: 25, weight: "25", warm: true }, { sets: 3, reps: 20, weight: "30" }] }
  ]);
  const flyOut = out.filter(e => e.id === "pec-deck-fly");
  assert.deepEqual(flyOut.map(e => e.weight), [26, 40, 47, 54]);
  assert.equal(flyOut[0].rpe, null);
  assert.ok(flyOut.slice(1).every(e => e.rpe === "dur" && e.load === "gym"));
  assert.equal(flyOut.reduce((n, e) => n + e.sets, 0), 9);
  const extOut = out.filter(e => e.id === "leg-extension");
  assert.equal(extOut[1].actualReps, 20);
  assert.equal(extOut[1].weight, 30);
});

test("materiel de salle sans charge (escalier, traction assistee, banc lombaires) range en SALLE", () => {
  for (const id of ["stair-climber", "assisted-pull-up", "back-extension-45", "hack-squat-machine", "reverse-barbell-curl", "lying-leg-curl", "glute-kickback-machine", "db-bulgarian-split-squat"]) assert.equal(exoMode(byId(id)), "salle", id);
  const find = q => allExercises().filter(e => matchExo(e, q)).map(e => e.id);
  assert.ok(find("squat axe").includes("hack-squat-machine"));
  assert.ok(find("avant-bras").includes("reverse-barbell-curl"));
  assert.ok(find("chaise romaine").includes("back-extension-45"));
  assert.ok(find("kick back").includes("glute-kickback-machine"));
  assert.ok(find("presse inclinee").includes("leg-press"));
  assert.equal(exoMode(byId("bulgarian-split-squat")), "kb");
  assert.ok(find("stepmill").includes("stair-climber"));
});

test("cardio machine saisi en minutes, enregistre en secondes, relu en minutes", () => {
  const [e] = libreEntries([{ exo: byId("stair-climber"), rpe: "correct", blocks: [{ sets: 1, work: 14 }] }]);
  assert.equal(e.actualWork, 840);
  assert.equal(lineText(e), "1 x 14 min");
});

test("relecture : lignes par charge, courbe sur la charge la plus lourde hors echauffement", () => {
  const rear = byId("reverse-fly-machine");
  const day1 = libreEntries([{ exo: rear, rpe: "correct", blocks: [
    { sets: 3, reps: 10, weight: "10", warm: true }, { sets: 2, reps: 10, weight: "33" }, { sets: 1, reps: 6, weight: "40" }] }]);
  const day2 = libreEntries([{ exo: rear, rpe: "correct", blocks: [{ sets: 3, reps: 10, weight: "42.5" }] }]);
  const history = [{ date: "2026-12-30T10:00:00Z", exercises: day2 }, { date: "2026-12-27T10:00:00Z", exercises: day1 }];
  const g = groupSession(day1);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].lines.map(lineText), ["3 x 10 @ 10 kg (echauff.)", "2 x 10 @ 33 kg", "1 x 6 @ 40 kg"]);
  const prog = exoProgress(history, "reverse-fly-machine");
  assert.deepEqual(prog.map(p => p.value), [40, 42.5]);
  assert.equal(prog[0].unit, "kg");
  assert.equal(prog[1].top, "3 x 10 @ 42,5 kg");
});

test("modeles : 4 combos, tous les exercices existent", () => {
  assert.deepEqual(LIBRE_TEMPLATES.map(t => t.id), ["ischios", "quadriceps", "dos", "fessiers"]);
  for (const t of LIBRE_TEMPLATES) for (const id of t.ids) assert.ok(byId(id), `${t.id} : ${id}`);
});

test("consigne de securite affichee si l'exo sollicite une zone sensible", () => {
  assert.deepEqual(sensitiveZones(byId("sissy-squat"), ["genou", "epaule"]), ["genou"]);
  assert.deepEqual(sensitiveZones(byId("front-squat"), ["epaule"]), ["epaule"]);
  assert.deepEqual(sensitiveZones(byId("lat-pulldown"), ["genou"]), []);
});

test("rappel derniere seance : charge max hors echauffement, record et progression depuis le debut", () => {
  const fly = byId("pec-deck-fly");
  const s1 = libreEntries([{ exo: fly, rpe: "correct", blocks: [{ sets: 3, reps: 30, weight: "26", warm: true }, { sets: 2, reps: 10, weight: "54" }] }]);
  const s2 = libreEntries([{ exo: fly, rpe: "dur", blocks: [{ sets: 3, reps: 10, weight: "47" }] }]);
  const s3 = libreEntries([{ exo: fly, rpe: "correct", blocks: [{ sets: 2, reps: 8, weight: "57.5" }] }]);
  const h = [{ date: "2027-01-02T10:00:00Z", exercises: s2 }, { date: "2026-12-27T10:00:00Z", exercises: s1 }];
  const m = exoMemo(h, "pec-deck-fly");
  assert.equal(m.last.top, "3 x 10 @ 47 kg");
  assert.equal(m.best.top, "2 x 10 @ 54 kg");
  assert.equal(m.lastIsBest, false);
  assert.equal(m.gain, -7);
  const m2 = exoMemo([{ date: "2027-01-05T10:00:00Z", exercises: s3 }, ...h], "pec-deck-fly");
  assert.equal(m2.lastIsBest, true);
  assert.equal(m2.gain, 3.5);
  assert.equal(m2.sessions, 3);
  assert.equal(exoMemo(h, "leg-press"), null);
});
