// Tests du guide visuel SALLE : chaque machine de salle a sa fiche, ses visuels existent. Lancer : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";

globalThis.fetch = async () => ({
  ok: true,
  json: async () => JSON.parse(await readFile(new URL("../data/exercises.json", import.meta.url), "utf8"))
});

const { loadExercises, allExercises, EQUIPMENT_LABELS, exoImageUrl } = await import("../js/engine.js");
const { GYM_GUIDE, GYM_GROUPS, GYM_AVOID } = await import("../js/gym-guide.js");
await loadExercises();

const root = new URL("../", import.meta.url);

test("chaque materiel de salle a une fiche dans le guide", () => {
  const salle = Object.entries(EQUIPMENT_LABELS).filter(([, v]) => v.where === "salle").map(([k]) => k);
  for (const k of salle) assert.ok(GYM_GUIDE[k], `fiche manquante : ${k}`);
});

test("fiches completes : groupe connu, exo de demo existant, reglages", () => {
  const groups = new Set(GYM_GROUPS.map(g => g.id));
  for (const [k, g] of Object.entries(GYM_GUIDE)) {
    assert.ok(EQUIPMENT_LABELS[k], `cle inconnue : ${k}`);
    assert.ok(groups.has(g.group), `groupe inconnu pour ${k}`);
    assert.ok(g.look && g.works && g.setup.length >= 1, `fiche incomplete : ${k}`);
    const exo = allExercises().find(e => e.id === g.demo);
    assert.ok(exo, `exo de demo absent pour ${k} : ${g.demo}`);
    assert.ok((exo.equipment || []).includes(k), `${g.demo} n'utilise pas ${k}`);
  }
});

test("les animations de demonstration existent sur le disque", () => {
  for (const [k, g] of Object.entries(GYM_GUIDE)) {
    if (g.noDemo) continue;
    const exo = allExercises().find(e => e.id === g.demo);
    assert.ok(existsSync(new URL(exoImageUrl(exo), root)), `visuel manquant pour ${k} : ${exoImageUrl(exo)}`);
  }
  for (const a of GYM_AVOID) assert.ok(existsSync(new URL(`assets/gym/${a.img}.webp`, root)), `visuel manquant : ${a.img}`);
});
