// Tests repas : recette composee avec le frigo, cible d'un repas, journal du jour. Lancer : npm test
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

const nu = await import("../js/nutrition.js");
const store = await import("../js/store.js");
const needs = { daily: { kcal: 2800, protein: 140 } };

beforeEach(() => { mem.clear(); store.resetAll(); });

test("frigo : repas compose proche de la cible, avec seulement ce qu'on a", () => {
  const pantry = ["poulet", "riz", "brocoli"];
  const target = nu.mealTarget(needs, "repas");
  assert.deepEqual(target, { protein: 35, kcal: 700 });
  const [m] = nu.composeFridgeMeals({ pantry, target });
  for (const [k] of m.items) assert.ok(pantry.includes(k) || k === "huile-olive" || k === "miel", k);
  assert.ok(Math.abs(m.protein - 35) <= 7, `prot ${m.protein}`);
  assert.ok(Math.abs(m.kcal - 700) <= 70, `kcal ${m.kcal}`);
  assert.equal(m.name, "Bol poulet, riz et brocoli");
  assert.ok(m.steps.length >= 3);
});

test("frigo : la vraie source de proteines porte au moins 80 % de la cible", () => {
  // legumineuses plafonnees a 250 g (volume, fibres) : elles ne portent pas un repas a 40 g seules
  const [lent] = nu.composeFridgeMeals({ pantry: ["lentilles", "riz"], target: { protein: 40, kcal: 750 }, style: "sale" });
  assert.equal(lent.items.find(([k]) => k === "lentilles")[1], 250);
  for (const prot of ["poulet", "thon", "oeufs", "saumon", "cabillaud", "jambon"]) {
    const [m] = nu.composeFridgeMeals({ pantry: [prot, "riz"], target: { protein: 40, kcal: 750 }, style: "sale" });
    const g = m.items.find(([k]) => k === prot)[1];
    const p = nu.FOOD[prot].p * g / 100;
    assert.ok(p >= 40 * 0.8 - 3, `${prot} : ${p.toFixed(1)} g`);
  }
});

test("frigo : portions realistes (oeufs entiers, bornes min/max)", () => {
  const all = nu.composeFridgeMeals({ pantry: Object.keys(nu.FOOD), target: { protein: 60, kcal: 1200 } });
  assert.ok(all.length > 20);
  for (const m of all) for (const [k, g] of m.items) {
    const f = nu.FOOD[k];
    if (f.unit) assert.equal(g % f.unit.g, 0, `${k} ${g}`);
    if (f.max) assert.ok(g <= f.max, `${k} ${g}`);
    assert.ok(g > 0, `${k} ${g}`);
  }
  assert.equal(nu.portionLabel("oeufs", 180), "3 oeufs");
  assert.equal(nu.portionLabel("riz", 85), "85 g");
});

test("frigo : sucre / sale respectes, rien sans source de proteines", () => {
  const sweet = nu.composeFridgeMeals({ pantry: ["fromage-blanc", "flocons-avoine", "banane", "poulet", "riz"], target: { protein: 35, kcal: 700 }, style: "sucre" });
  assert.ok(sweet.length && sweet.every(m => m.style === "sucre" && !m.items.some(([k]) => k === "poulet" || k === "riz")));
  assert.deepEqual(nu.composeFridgeMeals({ pantry: ["riz", "brocoli"], target: { protein: 35, kcal: 700 } }), []);
});

test("cible : collation = 1/8 ; 'ce qu'il me manque' borne entre collation et 60 g / 1200 kcal", () => {
  assert.deepEqual(nu.mealTarget(needs, "collation"), { protein: 18, kcal: 350 });
  assert.deepEqual(nu.mealTarget(needs, "reste", { protein: 100, kcal: 2000 }), { protein: 40, kcal: 800 });
  assert.deepEqual(nu.mealTarget(needs, "reste", { protein: 0, kcal: 0 }), { protein: 60, kcal: 1200 });
  assert.deepEqual(nu.mealTarget(needs, "reste", { protein: 200, kcal: 4000 }), { protein: 18, kcal: 350 });
});

test("journal : ajout, totaux du jour, suppression, repas recents sans doublon", () => {
  const a = store.addMeal({ name: "Omelette", kcal: 520, protein: 34, carbs: 30, fat: 28, source: "recette" });
  store.addMeal({ name: "Shake", kcal: 300, protein: 40 });
  store.addMeal({ name: "Omelette", kcal: 520, protein: 34 });
  const t = store.dayTotals();
  assert.equal(t.count, 3);
  assert.equal(t.protein, 108);
  assert.equal(t.kcal, 1340);
  assert.deepEqual(store.recentMeals().map(m => m.name).sort(), ["Omelette", "Shake"]);
  store.deleteMeal(a.id);
  assert.equal(store.dayTotals().count, 2);
});

test("journal : saisie invalide refusee, valeurs bornees, survit au rechargement", () => {
  assert.equal(store.addMeal({ name: "", kcal: 300 }), null);
  assert.equal(store.addMeal({ name: "Rien", kcal: "abc" }), null);
  const m = store.addMeal({ name: "x".repeat(200), kcal: 99999, protein: -5, carbs: null, source: "pirate" });
  assert.equal(m.name.length, 80);
  assert.equal(m.kcal, 5000);
  assert.equal(m.protein, 0);
  assert.equal(m.carbs, null);
  assert.equal(m.source, "libre");
  const s = store.loadState();
  assert.equal(s.meals.length, 1);
});

test("journal : jour local et semaine de 7 jours", () => {
  const now = new Date(2026, 11, 25, 23, 30); // 25/12 23h30 heure locale
  store.addMeal({ name: "Tard", kcal: 400, protein: 30, date: now.toISOString() });
  const y = new Date(2026, 11, 24, 12, 0);
  store.addMeal({ name: "Hier", kcal: 600, protein: 50, date: y.toISOString() });
  assert.equal(store.dayTotals(store.dayKey(now)).protein, 30);
  const w = store.weekMeals(now.getTime());
  assert.equal(w.length, 7);
  assert.equal(w[6].key, "2026-12-25");
  assert.equal(w[5].protein, 50);
});

// ---------- Menu du jour + courses ----------
const fullNeeds = nu.computeNeeds({ weightKg: 75, heightCm: 180, age: 35, sex: "h" }, null, { goal: "prise-muscle", kcalDelta: 250, label: "x" });
const dayKeys = Array.from({ length: 28 }, (_, i) => new Date(Date.UTC(2027, 0, 4 + i)).toISOString().slice(0, 10));

test("menu : 4 repas, cibles du jour tenues sur 4 semaines (kcal +-10 %, proteines, fibres)", () => {
  for (const d of dayKeys) {
    const p = nu.dayPlan({ needs: fullNeeds, pantry: ["oeufs", "poulet", "riz"], dayKey: d });
    assert.equal(p.meals.length, 4, d);
    assert.ok(Math.abs(p.totals.kcal - fullNeeds.daily.kcal) <= fullNeeds.daily.kcal * 0.1, `${d} kcal ${p.totals.kcal}`);
    assert.ok(p.totals.protein >= fullNeeds.daily.protein * 0.95, `${d} prot ${p.totals.protein}`);
    assert.ok(p.totals.fiber >= 20 && p.totals.fiber <= 48, `${d} fibres ${p.totals.fiber}`);
    for (const m of p.meals) assert.ok(m.protein >= fullNeeds.perMealProtein * 0.85, `${d} ${m.label} ${m.protein} g`);
    for (const m of p.meals.filter(x => x.slot === "midi" || x.slot === "soir")) assert.ok(m.items.some(([k]) => nu.FOOD[k].role === "leg"), `${d} ${m.name} sans legume`);
  }
});

test("menu : poisson 2 jours par semaine dont un gras ; meme jour = meme menu, autre variante = autre menu", () => {
  const fish = new Set(["saumon", "sardines", "cabillaud", "crevettes", "thon"]);
  for (let w = 0; w < 4; w++) {
    const week = dayKeys.slice(w * 7, w * 7 + 7).map(d => nu.dayPlan({ needs: fullNeeds, pantry: [], dayKey: d }));
    const days = week.filter(p => p.meals.some(m => fish.has(m.items[0][0])));
    assert.equal(days.length, 2, `semaine ${w}`);
    assert.ok(week.some(p => p.meals.some(m => ["saumon", "sardines"].includes(m.items[0][0]))));
  }
  const a = nu.dayPlan({ needs: fullNeeds, pantry: [], dayKey: dayKeys[0] });
  const b = nu.dayPlan({ needs: fullNeeds, pantry: [], dayKey: dayKeys[0] });
  assert.deepEqual(a.meals.map(m => m.name), b.meals.map(m => m.name));
  const names = new Set([0, 1, 2, 3, 4].map(v => nu.dayPlan({ needs: fullNeeds, pantry: [], dayKey: dayKeys[0], variant: v }).meals.map(m => m.name).join("|")));
  assert.ok(names.size >= 3, `variantes : ${names.size}`);
});

test("courses : paquets entiers, deja chez soi exclu, prix corriges pris en compte", () => {
  const p = { meals: [{ items: [["poulet", 300], ["riz", 150], ["huile-olive", 10], ["brocoli", 150]] }] };
  const sl = nu.shoppingList([p, p, p, p], ["riz"]); // 1,2 kg de poulet -> 2 paquets de 1 kg
  const poulet = sl.lines.find(l => l.key === "poulet");
  assert.equal(poulet.needG, 1200);
  assert.equal(poulet.packs, 2);
  assert.equal(poulet.cost, 2 * nu.SHOP.poulet.price);
  assert.equal(sl.lines.find(l => l.key === "riz").packs, 0);          // dans le frigo
  assert.equal(sl.lines.find(l => l.key === "huile-olive").packs, 0);  // supposee toujours la
  assert.equal(poulet.store, "Leclerc");
  assert.equal(sl.lines.find(l => l.key === "brocoli").store, "Picard");
  const cheap = nu.shoppingList([p], [], { poulet: 5 });
  assert.equal(cheap.lines.find(l => l.key === "poulet").cost, 5);
  assert.ok(cheap.costEaten < sl.costEaten);
});

test("catalogue : chaque aliment a un prix, un magasin et des valeurs plausibles", () => {
  for (const [k, f] of Object.entries(nu.FOOD)) {
    assert.ok(nu.SHOP[k], `prix manquant : ${k}`);
    assert.ok(["Picard", "Leclerc"].includes(nu.SHOP[k].store), k);
    const kcalFromMacros = f.p * 4 + f.c * 4 + f.f * 9;
    assert.ok(Math.abs(kcalFromMacros - f.kcal) <= Math.max(25, f.kcal * 0.2), `${k} : ${f.kcal} kcal vs ${kcalFromMacros.toFixed(0)} calcule`);
    assert.ok(nu.INGREDIENTS.some(i => i.key === k), `pas dans l'inventaire : ${k}`);
  }
});

test("prix : corriges, bornes, et remis a l'estimation", () => {
  store.setPrice("poulet", "13.456");
  assert.equal(store.getState().settings.prices.poulet, 13.46);
  store.setPrice("poulet", null);
  assert.equal(store.getState().settings.prices.poulet, undefined);
  store.setPrice("__proto__", 3);
  store.setPrice("riz", 99999);
  assert.equal(store.getState().settings.prices.riz, 500);
  assert.equal(Object.prototype.hasOwnProperty.call(store.getState().settings.prices, "__proto__"), false);
});

// ---------- Recettes de la base (grammes recales) ----------
import fs from "node:fs";
const recipeData = JSON.parse(fs.readFileSync(new URL("../data/recipes.json", import.meta.url), "utf8"));
const recipes = recipeData.recipes.map(nu.prepareRecipe);

test("recettes : grammes connus, sources 750g reelles, etapes et astuce presentes", () => {
  assert.ok(recipes.length >= 25);
  const ids = new Set();
  for (const r of recipes) {
    assert.ok(!ids.has(r.id), "id en double " + r.id); ids.add(r.id);
    assert.ok(["matin", "plat", "collation"].includes(r.slot), r.id);
    assert.ok(r.base.length >= 2, r.id);
    for (const [k, g] of r.base) { assert.ok(nu.FOOD[k], `${r.id} : ${k}`); assert.ok(g > 0); }
    assert.deepEqual(r.ingredients, r.base.map(([k]) => k));
    assert.ok(r.steps.length >= 1 && r.tip, r.id);
    if (r.source) {
      assert.match(r.source.url, /^https:\/\/www\.750g\.com\/[a-z0-9-]+-r\d+\.htm$/, r.id);
      assert.ok(r.source.rating && r.source.adapted && r.source.title, r.id);
    }
  }
  assert.ok(recipes.filter(r => r.source).length >= 12);
});

test("recettes : recalees sur la cible du repas (proteines, calories, 80 % par la vraie source)", () => {
  const n = nu.computeNeeds({ weightKg: 75, heightCm: 180, age: 35, sex: "m", nutritionGoal: "prise-muscle" }, null);
  for (const r of recipes) {
    const t = nu.recipeTarget(r, n);
    const sc = nu.scaleRecipe(r, t);
    if (!sc.scaled) { assert.equal(r.id, "banane-cacahuete"); continue; } // pas de source de proteines : dose fixe
    assert.ok(sc.protein >= t.protein * 0.9 && sc.protein <= t.protein * 1.6, `${r.id} prot ${sc.protein}/${t.protein}`);
    assert.ok(Math.abs(sc.kcal - t.kcal) <= t.kcal * 0.25, `${r.id} kcal ${sc.kcal}/${t.kcal}`);
    const protOf = role => sc.items.filter(([k]) => role(nu.FOOD[k].role)).reduce((p, [k, g]) => p + nu.FOOD[k].p * g / 100, 0);
    const fromProt = protOf(x => x === "prot"), fixedProt = protOf(x => x !== "prot" && x !== "fec");
    assert.ok(fromProt >= 0.8 * (t.protein - fixedProt) - 2, `${r.id} source ${fromProt.toFixed(0)}`);
    for (const [k, g] of sc.items) {
      const f = nu.FOOD[k];
      if (f.max) assert.ok(g <= f.max, `${r.id} ${k} ${g}`);
    }
  }
  // Plus gros besoin = plus grosses portions
  const big = { daily: { kcal: 3400, protein: 170 } };
  const r = recipes.find(x => x.id === "bol-poulet-riz-brocoli");
  const small = nu.scaleRecipe(r, nu.recipeTarget(r, n)), large = nu.scaleRecipe(r, nu.recipeTarget(r, big));
  assert.ok(large.items[0][1] > small.items[0][1] && large.kcal > small.kcal);
});

// ---------- Sport en plus du programme ----------
test("sport : depense nette = (MET - 1) x kg x heures, ajoutee en glucides", () => {
  assert.equal(nu.activityNetKcal("futsal", 60, 75), 510);       // (7,8 - 1) x 75
  assert.equal(nu.activityNetKcal("marche", 30, 80), 100);       // (3,5 - 1) x 80 x 0,5
  assert.equal(nu.activityNetKcal("inconnu", 60, 75), 0);
  assert.equal(nu.activityNetKcal("futsal", 0, 75), 0);
  const n = nu.computeNeeds({ weightKg: 75, heightCm: 180, age: 35, sex: "m" }, null);
  const w = nu.withActivity(n, 500);
  assert.equal(w.daily.kcal, n.daily.kcal + 500);
  assert.equal(w.daily.carbs, n.daily.carbs + 125);
  assert.equal(w.daily.protein, n.daily.protein);
  assert.equal(nu.withActivity(n, 0), n);
  for (const a of nu.ACTIVITIES) assert.ok(a.met >= 2 && a.met <= 12, a.key);
});

test("sport : journal du jour, bornes, survit au rechargement", () => {
  const a = store.addActivity({ type: "futsal", label: "Futsal", min: 60, kcal: 510 });
  store.addActivity({ type: "marche", label: "Marche", min: 30, kcal: 100 });
  assert.equal(store.activitiesOn().length, 2);
  assert.equal(store.activityKcalOn(), 610);
  assert.equal(store.addActivity({ type: "Futsal!", min: 60, kcal: 10 }), null);
  assert.equal(store.addActivity({ type: "futsal", min: 0, kcal: 10 }), null);
  const big = store.addActivity({ type: "futsal", label: "x".repeat(200), min: 9999, kcal: 99999 });
  assert.equal(big.min, 600); assert.equal(big.kcal, 3000); assert.equal(big.label.length, 60);
  store.deleteActivity(big.id);
  store.deleteActivity(a.id);
  assert.equal(store.activityKcalOn(), 100);
  const saved = JSON.parse(localStorage.getItem("karise_save_v4"));
  assert.equal(saved.activities.length, 1);
  saved.activities.push({ type: "<b>", min: 10, date: "nope" });
  localStorage.setItem("karise_save_v4", JSON.stringify(saved));
  store.loadState();
  assert.equal(store.getState().activities.length, 1);
});

test("analyse collee : nom, kcal et macros lus, virgules francaises", () => {
  assert.deepEqual(nu.parseMealText("Poulet curry, riz | 720 kcal | 45 g P | 70 g G | 22,5 g L"),
    { name: "Poulet curry, riz", kcal: 720, protein: 45, carbs: 70, fat: 23 });
  assert.deepEqual(nu.parseMealText("Pizza : 950 kcal, 38 g de proteines"),
    { name: "Pizza", kcal: 950, protein: 38, carbs: null, fat: null });
  assert.equal(nu.parseMealText("").name, null);
});
