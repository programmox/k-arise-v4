// Tests moteur de seance (generation, budget, variantes, filet de securite). Lancer : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// engine.js charge le catalogue par fetch : on le sert depuis le disque
globalThis.fetch = async () => ({
  ok: true,
  json: async () => JSON.parse(await readFile(new URL("../data/exercises.json", import.meta.url), "utf8"))
});

const { loadExercises, buildSession, allExercises } = await import("../js/engine.js");
await loadExercises();

const profile = { experience: "intermediaire", benchmarks: { pushups: 25, pullups: 5 } };
const build = (opts) => buildSession(Object.assign({ minutes: 20, equipment: [], profile, exoState: {} }, opts));
const needsKb = b => (b.exo.equipment || []).includes("kettlebell");

test("le budget de temps est rempli (plus de 20 min demandees qui rendent 5 min)", () => {
  const s = build({ targets: ["dos", "abdos", "jambes", "pectoraux"], minutes: 20 });
  assert.ok(s.totalMin >= 16, `attendu >= 16 min, obtenu ${s.totalMin}`);
  assert.equal(s.limited, false);
});

test("seance courte assumee et signalee quand la cible est trop etroite", () => {
  const s = build({ targets: ["mollets"], minutes: 30 });
  assert.equal(s.limited, true); // l'ecran affiche l'explication au lieu de laisser croire a un bug
});

test("regenerer change vraiment la seance", () => {
  const targets = ["dos", "abdos", "jambes"];
  const a = build({ targets, variant: 0 }).main.map(b => b.exo.id);
  const b = build({ targets, variant: 1 }).main.map(b => b.exo.id);
  assert.notDeepEqual(a, b);
});

test("filet de securite : jamais d'exo qui demande du materiel non possede", () => {
  const s = build({ targets: ["mollets"], equipment: [] });
  assert.ok(s.main.length > 0);
  s.main.concat(s.warmup).forEach(b => assert.equal((b.exo.equipment || []).length, 0));
});

test("filet de securite : mode 100% kettlebell sans kettlebell ne sort pas de kettlebell", () => {
  const s = build({ targets: ["mollets"], equipment: [], kettlebellOnly: true });
  assert.ok(s.main.length > 0);
  s.main.forEach(b => assert.equal(needsKb(b), false));
});

test("le materiel possede est respecte quand il existe", () => {
  const s = build({ targets: ["jambes"], equipment: ["kettlebell"], kettlebellOnly: true });
  s.main.forEach(b => assert.equal(needsKb(b), true));
});

test("catalogue : toutes les entrees ont les champs dont depend le moteur", () => {
  allExercises().forEach(e => {
    assert.ok(typeof e.id === "string" && e.id, "id manquant");
    assert.ok(Array.isArray(e.muscles) && e.muscles.length, `muscles manquants sur ${e.id}`);
    assert.ok(typeof e.primaryMuscle === "string", `primaryMuscle manquant sur ${e.id}`);
    assert.ok(["reps", "isometric", "interval", "mobility"].includes(e.type), `type invalide sur ${e.id}`);
  });
});
