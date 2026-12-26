// Tests de la SEANCE LIBRE : tri par type de seance, recherche FR/EN, plusieurs charges par exo. Lancer : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

globalThis.fetch = async () => ({
  ok: true,
  json: async () => JSON.parse(await readFile(new URL("../data/exercises.json", import.meta.url), "utf8"))
});

const { loadExercises, allExercises } = await import("../js/engine.js");
const { exoMode, matchExo, groupExercises, libreEntries } = await import("../js/libre-logic.js");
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
