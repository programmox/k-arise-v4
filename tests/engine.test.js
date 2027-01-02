// Tests moteur de seance (generation, budget, variantes, filet de securite). Lancer : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// engine.js charge le catalogue par fetch : on le sert depuis le disque
globalThis.fetch = async () => ({
  ok: true,
  json: async () => JSON.parse(await readFile(new URL("../data/exercises.json", import.meta.url), "utf8"))
});

const { loadExercises, buildSession, allExercises, buildProgramSession, programStatus, painStrict, isSafe, PROGRAM, stretchesForMuscles, EQUIPMENT_LABELS } = await import("../js/engine.js");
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

const gear = ["kettlebell", "elastique", "poignees", "barre-traction", "banc", "gilet"];
const zones = ["epaule", "genou"];
const all = s => s.warmup.concat(s.main);

test("zones sensibles : aucun exo a risque, generateur et programme", () => {
  const sessions = [build({ targets: ["epaules", "dos", "jambes", "abdos"], equipment: gear, zones, minutes: 45 })]
    .concat(["A", "B", "C"].map(l => buildProgramSession(l, { equipment: gear, profile, zones })));
  for (const s of sessions) {
    assert.ok(s.main.length > 0);
    all(s).forEach(b => assert.ok(isSafe(b.exo, zones, []), b.exo.id));
    assert.ok(s.warmup.some(b => b.exo.id === "er-isometric" || b.exo.id === "scap-push-up" || b.exo.id === "band-external-rotation"));
  }
});

test("douleur > 3 : filtre durci, puis relache quand elle redescend", () => {
  assert.deepEqual(painStrict([{ pain: { epaule: 5 } }], zones), ["epaule"]);
  assert.deepEqual(painStrict([{ pain: { epaule: 2 } }, { pain: { epaule: 5 } }], zones), []);
  const s = buildProgramSession("A", { equipment: gear, profile, zones, history: [{ pain: { epaule: 5 } }] });
  assert.ok(!all(s).some(b => b.exo.id === "push-up"));
  assert.ok(s.skipped.length > 0);
});

test("programme : ids connus, aucun doublon, fonctionne sans materiel", () => {
  const ids = new Set(allExercises().map(e => e.id));
  Object.values(PROGRAM).flat().forEach(slot => slot.ids.forEach(id => assert.ok(ids.has(id), id)));
  for (const l of ["A", "B", "C"]) {
    const s = buildProgramSession(l, { equipment: [], profile, zones });
    assert.ok(s.main.length > 0);
    all(s).forEach(b => assert.equal((b.exo.equipment || []).length, 0, b.exo.id));
    const seen = all(s).map(b => b.exo.id);
    assert.equal(new Set(seen).size, seen.length);
  }
});

test("programme : rotation, semaines, charges par palier", () => {
  const now = Date.parse("2027-02-01T10:00:00Z");
  const at = (w, program) => ({ program, date: new Date(now - w * 7 * 86400000).toISOString() });
  assert.equal(programStatus([], now).next, "A");
  assert.equal(programStatus([at(0, "C"), at(4, "A")], now).next, "A");
  assert.equal(programStatus([at(0, "A"), at(4, "A")], now).week, 5);
  const c = buildProgramSession("C", { equipment: gear, profile, now, kbWeights: [8, 12, 20] });
  assert.ok(!c.main.some(b => b.exo.id === "nordic-assisted"));
  assert.equal(c.main.find(b => b.exo.id === "kb-row").weight, 20);
  assert.equal(c.main.find(b => b.exo.id === "kb-swing").weight, 12);
});

test("etirement epaule retire quand l'epaule est sensible", () => {
  assert.equal(stretchesForMuscles(["epaules"], ["epaule"]).length, 0);
  assert.equal(stretchesForMuscles(["epaules"]).length, 1);
});

// Volume hebdo (3 seances A/B/C) avec le materiel kettlebell + banc + gilet (+ elastiques)
for (const gear of [["kettlebell", "banc", "gilet"], ["kettlebell", "banc", "gilet", "elastique"]]) {
  test(`programme : >= 10 series/semaine pour les gros muscles (${gear.join("+")})`, () => {
    const vol = {};
    for (const l of ["A", "B", "C"]) {
      const s = buildProgramSession(l, { equipment: gear, profile, kbWeights: [8, 12, 20] });
      for (const b of s.main) for (const m of b.exo.muscles) vol[m] = (vol[m] || 0) + b.sets * (m === b.exo.primaryMuscle ? 1 : 0.5);
    }
    for (const m of ["jambes", "fessiers", "pectoraux", "dos"]) assert.ok(vol[m] >= 10, `${m} : ${vol[m]}`);
    for (const m of ["epaules", "bras"]) assert.ok(vol[m] >= 6, `${m} : ${vol[m]}`);
  });
}

test("programme : ~80 % des series lestees (kettlebell ou gilet possible) et seances < 60 min", () => {
  const gear = ["kettlebell", "banc", "gilet"];
  let kb = 0, all = 0;
  for (const l of ["A", "B", "C"]) {
    const s = buildProgramSession(l, { equipment: gear, profile, kbWeights: [8, 12, 20] });
    assert.ok(s.totalMin <= 60, `${l} : ${s.totalMin} min`);
    for (const b of s.main) { all += b.sets; if (needsKb(b) || ["push-up", "close-grip-push-up", "step-up", "split-squat"].includes(b.exo.id)) kb += b.sets; }
  }
  assert.ok(kb / all >= 0.7, `${kb}/${all}`);
});

test("programme : nouveaux exos references et sans doublon dans une seance", () => {
  const ids = new Set(allExercises().map(e => e.id));
  for (const l of Object.keys(PROGRAM)) for (const slot of PROGRAM[l]) for (const id of slot.ids) assert.ok(ids.has(id), id);
  for (const l of ["A", "B", "C"]) {
    const s = buildProgramSession(l, { equipment: ["kettlebell", "banc", "gilet", "elastique"], profile });
    const got = s.main.map(b => b.exo.id);
    assert.equal(new Set(got).size, got.length, got.join(","));
  }
});

// ---------- Salle ----------
const { GYM_PRESET, loadKind, isWeighted } = await import("../js/engine.js");

test("salle : variantes machines/halteres choisies, creneau leg curl seulement a la salle", () => {
  const a = buildProgramSession("A", { equipment: GYM_PRESET, profile, kbWeights: [8, 12, 20] });
  const ids = a.main.map(b => b.exo.id);
  for (const id of ["leg-press", "db-rdl", "db-bench-press", "lat-pulldown"]) assert.ok(ids.includes(id), id);
  const bGym = buildProgramSession("B", { equipment: GYM_PRESET, profile });
  assert.ok(bGym.main.some(b => b.exo.id === "leg-curl"));
  const bHome = buildProgramSession("B", { equipment: ["kettlebell", "banc", "gilet"], profile });
  assert.ok(!bHome.main.some(b => b.exo.id === "leg-curl"));
  assert.ok(!bHome.skipped.includes("Leg curl assis (machine)"));
});

test("salle : pas de palier kettlebell sur une machine, charge connue reprise", () => {
  const a = buildProgramSession("A", { equipment: GYM_PRESET, profile, kbWeights: [8, 12, 20], exoState: { "lat-pulldown": { reps: 9, weight: 45 } } });
  assert.equal(a.main.find(b => b.exo.id === "leg-press").weight, null);
  const lat = a.main.find(b => b.exo.id === "lat-pulldown");
  assert.equal(lat.weight, 45);
  assert.equal(lat.doseText, "5 x 9 reps @ 45kg".replace("5", String(lat.sets)));
});

test("salle : zones sensibles respectees, volume >= 10 series, seances < 60 min", () => {
  const vol = {};
  for (const l of ["A", "B", "C"]) {
    const s = buildProgramSession(l, { equipment: GYM_PRESET, profile, zones });
    all(s).forEach(b => assert.ok(isSafe(b.exo, zones, []), b.exo.id));
    assert.ok(s.totalMin <= 60, `${l} : ${s.totalMin} min`);
    const seen = all(s).map(b => b.exo.id);
    assert.equal(new Set(seen).size, seen.length);
    for (const b of s.main) for (const m of b.exo.muscles) vol[m] = (vol[m] || 0) + b.sets * (m === b.exo.primaryMuscle ? 1 : 0.5);
  }
  for (const m of ["jambes", "fessiers", "pectoraux", "dos"]) assert.ok(vol[m] >= 10, `${m} : ${vol[m]}`);
});

test("type de charge : salle, kettlebell, poids du corps", () => {
  const by = id => allExercises().find(e => e.id === id);
  assert.equal(loadKind(by("leg-press")), "gym");
  assert.equal(loadKind(by("kb-row")), "kb");
  assert.equal(loadKind(by("push-up")), null);
  assert.equal(isWeighted(by("trx-row")), false);
  for (const e of allExercises()) for (const q of e.equipment || []) assert.ok(q in EQUIPMENT_LABELS, `${e.id} : ${q}`);
});

test("salle reelle : machines dediees choisies, leg curl en panne remplace, seances < 60 min", () => {
  // inventaire type : machines guidees + hip thrust, rowing poitrine appuyee, traineau... leg curl decoche (en panne)
  const eq = GYM_PRESET.filter(k => k !== "leg-curl" && k !== "trx")
    .concat(["machine-hip-thrust", "rowing-machine", "machine-epaules", "pec-deck", "traction-assistee", "banc-lombaires", "traineau"]);
  const ids = l => buildProgramSession(l, { equipment: eq, profile, zones }).main.map(b => b.exo.id);
  assert.ok(ids("A").includes("machine-lateral-raise"));
  for (const id of ["machine-hip-thrust", "back-extension-45", "chest-supported-row"]) assert.ok(ids("B").includes(id), id);
  for (const id of ["sled-push", "reverse-fly-machine"]) assert.ok(ids("C").includes(id), id);
  for (const l of ["A", "B", "C"]) {
    const s = buildProgramSession(l, { equipment: eq, profile, zones });
    assert.ok(s.totalMin <= 60, `${l} : ${s.totalMin} min`);
    all(s).forEach(b => assert.ok(isSafe(b.exo, zones, []), b.exo.id));
  }
  const by = id => allExercises().find(e => e.id === id);
  assert.equal(loadKind(by("sled-push")), "gym");
  assert.equal(loadKind(by("assisted-pull-up")), null);
  // sans ce materiel (maison), aucun creneau salle ne s'ajoute
  const home = buildProgramSession("C", { equipment: ["kettlebell", "banc", "gilet"], profile });
  assert.ok(!home.main.some(b => b.exo.id === "sled-push"));
});

test("leg curl assis en panne + leg curl allonge coche : la seance B reprend un leg curl (version allongee)", () => {
  const eq = GYM_PRESET.filter(k => k !== "leg-curl").concat(["machine-hip-thrust", "banc-lombaires", "leg-curl-allonge"]);
  const s = buildProgramSession("B", { equipment: eq, profile, zones });
  const ids = s.main.map(b => b.exo.id);
  assert.ok(ids.includes("lying-leg-curl"));
  assert.ok(s.totalMin <= 60, `${s.totalMin} min`);
  // les deux leg curl coches : l'assis reste prefere (ischios en position etiree)
  const both = buildProgramSession("B", { equipment: eq.concat(["leg-curl"]), profile, zones }).main.map(b => b.exo.id);
  assert.ok(both.includes("leg-curl"));
});

test("chaque machine de salle a son nom anglais (celui ecrit sur la machine)", () => {
  for (const [key, lab] of Object.entries(EQUIPMENT_LABELS)) {
    if (lab.where !== "salle") continue;
    assert.ok(lab.en && lab.en.trim(), `${key} sans nom anglais`);
  }
  assert.equal(EQUIPMENT_LABELS["chest-press"].en, "Chest Press");
});
