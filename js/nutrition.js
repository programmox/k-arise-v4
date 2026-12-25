// K-Arise - module nutrition (100% local, base sur le consensus ISSN)
// Calcule les besoins de recuperation et selectionne des recettes selon ce que l'utilisateur a chez lui.

let RECIPES = null;

// Inventaire cuisine : cle -> label, regroupe par categorie pour la checklist
export const INGREDIENTS = [
  { key: "oeufs", label: "Oeufs", cat: "Proteines" },
  { key: "poulet", label: "Poulet (blanc)", cat: "Proteines" },
  { key: "boeuf-hache", label: "Steak hache 5 %", cat: "Proteines" },
  { key: "jambon", label: "Jambon blanc", cat: "Proteines" },
  { key: "thon", label: "Thon au naturel", cat: "Proteines" },
  { key: "sardines", label: "Sardines", cat: "Proteines" },
  { key: "saumon", label: "Saumon", cat: "Proteines" },
  { key: "cabillaud", label: "Cabillaud", cat: "Proteines" },
  { key: "crevettes", label: "Crevettes cuites", cat: "Proteines" },
  { key: "whey", label: "Whey (proteine)", cat: "Proteines" },
  { key: "lentilles", label: "Lentilles", cat: "Proteines" },
  { key: "pois-chiches", label: "Pois chiches", cat: "Proteines" },
  { key: "haricots-rouges", label: "Haricots rouges", cat: "Proteines" },
  { key: "fromage-blanc", label: "Fromage blanc", cat: "Laitiers" },
  { key: "skyr", label: "Skyr", cat: "Laitiers" },
  { key: "yaourt-grec", label: "Yaourt grec", cat: "Laitiers" },
  { key: "lait", label: "Lait", cat: "Laitiers" },
  { key: "fromage", label: "Emmental", cat: "Laitiers" },
  { key: "riz", label: "Riz", cat: "Feculents" },
  { key: "pates", label: "Pates", cat: "Feculents" },
  { key: "quinoa", label: "Quinoa", cat: "Feculents" },
  { key: "pommes-de-terre", label: "Pommes de terre", cat: "Feculents" },
  { key: "patate-douce", label: "Patate douce", cat: "Feculents" },
  { key: "flocons-avoine", label: "Flocons d'avoine", cat: "Feculents" },
  { key: "pain-complet", label: "Pain complet", cat: "Feculents" },
  { key: "brocoli", label: "Brocoli", cat: "Legumes/Fruits" },
  { key: "haricots-verts", label: "Haricots verts", cat: "Legumes/Fruits" },
  { key: "petits-pois", label: "Petits pois", cat: "Legumes/Fruits" },
  { key: "epinards", label: "Epinards", cat: "Legumes/Fruits" },
  { key: "poelee-legumes", label: "Poelee de legumes", cat: "Legumes/Fruits" },
  { key: "tomate", label: "Tomate", cat: "Legumes/Fruits" },
  { key: "avocat", label: "Avocat", cat: "Legumes/Fruits" },
  { key: "banane", label: "Banane", cat: "Legumes/Fruits" },
  { key: "pomme", label: "Pomme", cat: "Legumes/Fruits" },
  { key: "fruits-rouges", label: "Fruits rouges", cat: "Legumes/Fruits" },
  { key: "huile-olive", label: "Huile d'olive", cat: "Extras" },
  { key: "beurre-cacahuete", label: "Beurre de cacahuete", cat: "Extras" },
  { key: "miel", label: "Miel", cat: "Extras" },
  { key: "noix", label: "Noix", cat: "Extras" },
  { key: "lait-coco", label: "Lait de coco", cat: "Extras" }
];

const ING_LABEL = Object.fromEntries(INGREDIENTS.map(i => [i.key, i.label]));
export const ingredientLabel = k => ING_LABEL[k] || k;

// Substitutions plausibles (meme role nutritionnel) pour proposer une alternative
const SUBS = {
  riz: ["pates", "quinoa", "patate-douce"],
  pates: ["riz", "quinoa", "patate-douce"],
  quinoa: ["riz", "pates", "lentilles"],
  "patate-douce": ["riz", "pates", "pain-complet"],
  poulet: ["boeuf-hache", "thon", "oeufs", "saumon"],
  "boeuf-hache": ["poulet", "thon", "oeufs"],
  thon: ["saumon", "poulet", "oeufs"],
  saumon: ["thon", "poulet", "oeufs"],
  oeufs: ["poulet", "thon", "fromage-blanc"],
  "fromage-blanc": ["yaourt-grec", "fromage"],
  "yaourt-grec": ["fromage-blanc"],
  lait: ["yaourt-grec", "fromage-blanc"],
  whey: ["fromage-blanc", "yaourt-grec", "oeufs"],
  brocoli: ["epinards", "tomate"],
  epinards: ["brocoli", "tomate"],
  "haricots-rouges": ["pois-chiches", "lentilles"],
  "pois-chiches": ["haricots-rouges", "lentilles"],
  noix: ["beurre-cacahuete"],
  "beurre-cacahuete": ["noix"]
};

export async function loadRecipes() {
  if (RECIPES) return RECIPES;
  const res = await fetch("data/recipes.json");
  if (!res.ok) throw new Error("Impossible de charger les recettes.");
  const data = await res.json();
  data.recipes = (data.recipes || []).map(prepareRecipe);
  RECIPES = data;
  return RECIPES;
}

export function allRecipes() { return RECIPES ? RECIPES.recipes : []; }

// Liens robustes (recherche, jamais de lien mort)
export function recipeVideoUrl(r) {
  return "https://www.youtube.com/results?search_query=" + encodeURIComponent(r.name + " recette");
}
export function recipePhotoUrl(r) {
  return "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent(r.name + " plat recette");
}
// Visuel local du plat. Convention : assets/recipes/<id>.jpg, surchargeable par r.image.
// Local-first ; si le fichier manque, onerror masque l'element cote rendu.
export function recipeImageUrl(r) {
  return r.image || `assets/recipes/${r.id}.jpg`;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Parametres par objectif nutritionnel
const GOAL_PARAMS = {
  "prise-muscle": { kcalDelta: 300, proteinPerKg: 1.8, label: "Prise de muscle" },
  "recomposition": { kcalDelta: 0, proteinPerKg: 2.0, label: "Recomposition" },
  "seche": { kcalDelta: -300, proteinPerKg: 2.0, label: "Seche" },
  "maintien": { kcalDelta: 0, proteinPerKg: 1.6, label: "Maintien" }
};

export const GOAL_LABELS = Object.fromEntries(Object.entries(GOAL_PARAMS).map(([k, v]) => [k, v.label]));

/*
 computeNeeds(profile, lastSession)
 Retour : { daily:{kcal,protein,carbs,fat,water}, post:{protein,carbs,kcal}, goalLabel, basis }
 - daily : objectifs sur la journee
 - post  : dose a viser dans le repas qui suit la seance
*/
export function computeNeeds(profile, lastSession, plan) {
  const kg = profile.weightKg || 75;
  const cm = profile.heightCm || 175;
  const age = profile.age || 30;
  // plan (optionnel) : impose par l'objectif corps — phase et calories recalees sur la tendance
  const goal = plan ? plan.goal : (profile.nutritionGoal || "prise-muscle");
  const gp0 = GOAL_PARAMS[goal] || GOAL_PARAMS["prise-muscle"];
  const gp = plan ? Object.assign({}, gp0, { kcalDelta: plan.kcalDelta, label: plan.label }) : gp0;

  // BMR Mifflin-St Jeor
  const bmr = profile.sex === "f"
    ? 10 * kg + 6.25 * cm - 5 * age - 161
    : 10 * kg + 6.25 * cm - 5 * age + 5;

  const tdee = bmr * 1.5; // activite moderee (entrainement regulier)
  const kcal = Math.round((tdee + gp.kcalDelta) / 10) * 10;

  const protein = Math.round(kg * gp.proteinPerKg);
  const fat = Math.round(kg * 0.8);
  const carbsKcal = Math.max(0, kcal - protein * 4 - fat * 9);
  const carbs = Math.round(carbsKcal / 4);

  // Hydratation : 35 ml/kg + bonus seance
  const sessionMin = lastSession ? (lastSession.durationMin || 0) : 0;
  const water = Math.round((kg * 35 + sessionMin * 12) / 50) * 50; // ml, arrondi a 50

  // Dose post-effort : 0.3 g/kg de proteines, glucides selon duree de seance
  const postProtein = Math.round(kg * 0.3);
  const postCarbs = Math.round(kg * (0.5 + (sessionMin / 60) * 0.3));
  const postKcal = postProtein * 4 + postCarbs * 4;

  // Fibres : 30 g/jour (ANSES). Proteines par repas : ~0,4 g/kg sur au moins 4 repas (Schoenfeld et Aragon 2018).
  return {
    daily: { kcal, protein, carbs, fat, water, fiber: 30 },
    perMealProtein: Math.round(kg * 0.4),
    post: { protein: postProtein, carbs: postCarbs, kcal: postKcal },
    goal, goalLabel: gp.label,
    basis: "Calories : metabolisme de base (Mifflin-St Jeor) x 1,5 (activite moderee). Proteines " + gp.proteinPerKg.toString().replace(".", ",") + " g/kg (ISSN : 1,4 a 2,0 ; gain plafonne vers 1,6 selon Morton 2018), environ 0,4 g/kg par repas sur 4 repas. Lipides 0,8 g/kg (plus de 20 % des calories). Fibres 30 g et poisson 2 fois par semaine dont un gras (ANSES)."
  };
}

// Condiments de fond : presque tout le monde les a, ils ne doivent pas bloquer la realisabilite.
const STAPLES = new Set(["huile-olive", "miel"]);

// Makeability d'une recette selon l'inventaire dispo.
// On ne compte que les ingredients "coeur" (hors staples) pour decider si c'est realisable.
function evaluate(recipe, pantry) {
  const core = recipe.ingredients.filter(i => !STAPLES.has(i));
  if (!pantry || pantry.length === 0)
    return { missing: [], have: 0, total: core.length, ratio: 0, makeable: false, suggested: true };
  const missing = core.filter(i => !pantry.includes(i));
  const ratio = core.length ? (core.length - missing.length) / core.length : 1;
  return { missing, have: core.length - missing.length, total: core.length, ratio, makeable: missing.length === 0, suggested: false };
}

// Pour chaque ingredient manquant, propose une substitution presente dans l'inventaire
export function suggestSubs(missing, pantry) {
  const out = [];
  for (const m of missing) {
    const alt = (SUBS[m] || []).find(s => pantry.includes(s));
    if (alt) out.push({ missing: m, replaceWith: alt });
  }
  return out;
}

/*
 selectRecipes({ needs, pantry, excludeIds })
 Retour : liste triee de { recipe, missing, makeable, ratio, subs }
 - priorise les recettes realisables et dont les proteines collent a la dose post-effort
*/
export function selectRecipes({ needs, pantry, excludeIds = [] }) {
  const target = needs ? needs.post.protein : 25;
  const list = allRecipes()
    .filter(r => !excludeIds.includes(r.id))
    .map(r => {
      const ev = evaluate(r, pantry);
      const sc = r.base ? scaleRecipe(r, recipeTarget(r, needs)) : null;
      const prot = sc ? sc.protein : r.protein;
      const proteinScore = 1 - Math.min(1, Math.abs(prot - target * 1.6) / 40); // repas ~1.6x la dose mini
      // Realisables d'abord, puis le plus complet, puis l'adequation proteique.
      const score = (ev.makeable ? 5 : 0) + ev.ratio * 3 + proteinScore;
      return { recipe: r, scaled: sc, missing: ev.missing, makeable: ev.makeable, ratio: ev.ratio,
               total: ev.total, suggested: ev.suggested, score,
               subs: ev.missing.length ? suggestSubs(ev.missing, pantry || []) : [] };
    })
    .sort((a, b) => b.score - a.score);
  return list;
}

// ---------- Recette du frigo : composer un repas avec ce qu'on a ----------
/*
 Valeurs moyennes pour 100 g, arrondies (ordre de grandeur des tables Ciqual de l'Anses).
 Feculents en poids CRU (sec), viandes et poissons en poids cru, legumineuses deja cuites
 (conserve egouttee). Un repas compose est une estimation, pas une pesee de labo.
 role : prot (source de proteines), fec (feculent), leg (legume), fruit, gras.
 style : sale, sucre ou les deux. g : portion de base (legumes, fruits, gras) ;
 min/max : bornes de portion realistes ; unit : unite affichee (oeufs, dose de whey).
*/
export const FOOD = {
  "poulet":          { kcal: 110, p: 23,  c: 0,  f: 1.5, role: "prot", style: "sale", min: 80, max: 250, cook: "Coupe le poulet en des et fais-le dorer 8 a 10 min a la poele avec l'huile." },
  "boeuf-hache":     { kcal: 125, p: 21,  c: 0,  f: 5,   role: "prot", style: "sale", min: 80, max: 250, cook: "Fais revenir le boeuf hache 6 a 8 min a la poele en l'emiettant." },
  "thon":            { kcal: 110, p: 25,  c: 0,  f: 1,   role: "prot", style: "sale", min: 60, max: 200, cook: "Egoutte le thon et emiette-le." },
  "saumon":          { kcal: 200, p: 20,  c: 0,  f: 13,  role: "prot", style: "sale", min: 80, max: 200, cook: "Cuis le saumon 4 min par face a la poele, peau dessous d'abord." },
  "oeufs":           { kcal: 145, p: 12.5, c: 0.7, f: 10, role: "prot", style: "sale", min: 60, max: 300, unit: { g: 60, one: "oeuf", many: "oeufs" }, cook: "Bats les oeufs et cuis-les en omelette ou brouilles 3 a 4 min a feu moyen." },
  "lentilles":       { kcal: 115, p: 9,   c: 16, f: 0.5, role: "prot", style: "sale", min: 100, max: 250, cook: "Rince et rechauffe les lentilles cuites 3 min." },
  "pois-chiches":    { kcal: 140, p: 7.5, c: 18, f: 2.5, role: "prot", style: "sale", min: 100, max: 250, cook: "Rince les pois chiches et fais-les dorer 5 min a la poele avec un peu d'epices." },
  "haricots-rouges": { kcal: 110, p: 8,   c: 14, f: 0.5, role: "prot", style: "sale", min: 100, max: 250, cook: "Rince les haricots rouges et rechauffe-les 3 min." },
  "fromage-blanc":   { kcal: 60,  p: 8,   c: 4,  f: 1.5, role: "prot", style: "sucre", min: 100, max: 500 },
  "yaourt-grec":     { kcal: 73,  p: 10,  c: 3,  f: 2,   role: "prot", style: "sucre", min: 100, max: 500 },
  "whey":            { kcal: 380, p: 78,  c: 7,  f: 6,   role: "prot", style: "sucre", min: 15, max: 60, unit: { g: 30, one: "dose", many: "doses" } },
  "lait":            { kcal: 46,  p: 3.3, c: 4.8, f: 1.6, role: "liquide", style: "sucre", g: 250 },
  "fromage":         { kcal: 390, p: 28,  c: 0,  f: 30,  role: "extra", style: "sale", g: 30 },
  "riz":             { kcal: 350, p: 7,   c: 78, f: 0.6, role: "fec", style: "sale", min: 40, max: 150, cook: "Cuis le riz 10 a 12 min dans l'eau bouillante salee." },
  "pates":           { kcal: 355, p: 12.5, c: 71, f: 1.5, role: "fec", style: "sale", min: 40, max: 150, cook: "Cuis les pates dans l'eau bouillante salee (temps du paquet)." },
  "quinoa":          { kcal: 370, p: 14,  c: 64, f: 6,   role: "fec", style: "sale", min: 40, max: 130, cook: "Rince le quinoa et cuis-le 12 min dans 2 fois son volume d'eau." },
  "patate-douce":    { kcal: 86,  p: 1.6, c: 20, f: 0.1, role: "fec", style: "sale", min: 150, max: 400, cook: "Coupe la patate douce en cubes et cuis-la 12 min a la vapeur ou 20 min au four." },
  "pain-complet":    { kcal: 245, p: 9,   c: 41, f: 3.4, role: "fec", style: "both", min: 35, max: 180, unit: { g: 35, one: "tranche", many: "tranches" }, cook: "Toaste le pain." },
  "flocons-avoine":  { kcal: 370, p: 13.5, c: 59, f: 7,  role: "fec", style: "sucre", min: 30, max: 120 },
  "brocoli":         { kcal: 35,  p: 3,   c: 4,  f: 0.4, role: "leg", style: "sale", g: 150, cook: "Cuis le brocoli 6 a 8 min a la vapeur." },
  "epinards":        { kcal: 25,  p: 3,   c: 1.5, f: 0.5, role: "leg", style: "sale", g: 100, cook: "Fais tomber les epinards 2 min a la poele." },
  "tomate":          { kcal: 18,  p: 0.9, c: 3,  f: 0.2, role: "leg", style: "sale", g: 150, cook: "Coupe la tomate en des." },
  "avocat":          { kcal: 160, p: 2,   c: 2,  f: 15,  role: "leg", style: "sale", g: 70, cook: "Coupe un demi-avocat en tranches." },
  "banane":          { kcal: 90,  p: 1.2, c: 20, f: 0.3, role: "fruit", style: "sucre", g: 120 },
  "huile-olive":     { kcal: 900, p: 0,   c: 0,  f: 100, role: "gras", style: "sale", g: 10 },
  "beurre-cacahuete":{ kcal: 600, p: 25,  c: 15, f: 50,  role: "gras", style: "sucre", g: 15 },
  "noix":            { kcal: 680, p: 15,  c: 7,  f: 65,  role: "gras", style: "sucre", g: 20 },
  "miel":            { kcal: 320, p: 0.3, c: 80, f: 0,   role: "sucre", style: "sucre", g: 10 },
  "lait-coco":       { kcal: 180, p: 1.5, c: 3,  f: 18,  role: "gras", style: "sale", g: 50 },
  "jambon":          { kcal: 110, p: 20,  c: 1,  f: 3,   role: "prot", style: "sale", min: 40, max: 200, unit: { g: 40, one: "tranche", many: "tranches" } },
  "sardines":        { kcal: 210, p: 24,  c: 0,  f: 13,  role: "prot", style: "sale", min: 50, max: 200, cook: "Egoutte les sardines." },
  "cabillaud":       { kcal: 80,  p: 18,  c: 0,  f: 0.7, role: "prot", style: "sale", min: 100, max: 300, cook: "Cuis le cabillaud 10 a 12 min au four a 200 degres ou 4 min par face a la poele (sans le decongeler si c'est du Picard : ajoute 3 min)." },
  "crevettes":       { kcal: 95,  p: 21,  c: 0,  f: 1.2, role: "prot", style: "sale", min: 80, max: 250, cook: "Decongele les crevettes et rechauffe-les 2 min a la poele." },
  "skyr":            { kcal: 60,  p: 10.5, c: 4, f: 0.2, role: "prot", style: "sucre", min: 100, max: 500 },
  "pommes-de-terre": { kcal: 80,  p: 2,   c: 17, f: 0.1, role: "fec", style: "sale", min: 150, max: 450, cook: "Cuis les pommes de terre en morceaux 15 a 20 min a l'eau ou a la vapeur." },
  "haricots-verts":  { kcal: 30,  p: 2,   c: 4,  f: 0.2, role: "leg", style: "sale", g: 150, cook: "Cuis les haricots verts 8 a 10 min a la vapeur ou a la poele." },
  "petits-pois":     { kcal: 75,  p: 5.5, c: 10, f: 0.5, role: "leg", style: "sale", g: 120, cook: "Cuis les petits pois 6 a 8 min a l'eau ou a la poele." },
  "poelee-legumes":  { kcal: 40,  p: 1.5, c: 6,  f: 0.5, role: "leg", style: "sale", g: 200, cook: "Fais sauter la poelee de legumes 8 a 10 min, directement surgelee." },
  "pomme":           { kcal: 55,  p: 0.3, c: 12, f: 0.2, role: "fruit", style: "sucre", g: 150 },
  "fruits-rouges":   { kcal: 45,  p: 1,   c: 7,  f: 0.3, role: "fruit", style: "sucre", g: 100 }
};

// Fibres pour 100 g (memes conventions que FOOD). Repere ANSES : 30 g par jour.
export const FIBER = {
  "lentilles": 5, "pois-chiches": 6, "haricots-rouges": 6, "riz": 1.3, "pates": 3, "quinoa": 7,
  "patate-douce": 3, "pommes-de-terre": 1.8, "pain-complet": 6.5, "flocons-avoine": 10,
  "brocoli": 2.6, "epinards": 2.2, "tomate": 1.2, "avocat": 6.7, "haricots-verts": 3, "petits-pois": 5,
  "poelee-legumes": 2.5, "banane": 2, "pomme": 2.4, "fruits-rouges": 4, "beurre-cacahuete": 6, "noix": 6.5
};

/*
 Ou l'acheter et combien ca coute : un format courant par produit (g = poids utile : egoutte pour
 les conserves, sec pour les feculents). PRIX ESTIMES fin 2026, a corriger dans l'app (Repas >
 Modifier les prix) : seuls les petits pois (2,60 euros les 600 g) et les crevettes (~34 euros/kg)
 viennent d'un releve Picard ; le reste est un ordre de grandeur des prix courants.
*/
export const SHOP = {
  "oeufs":            { store: "Leclerc", pack: "12 oeufs", g: 720, price: 3.5 },
  "poulet":           { store: "Leclerc", pack: "1 kg de filets", g: 1000, price: 11.9 },
  "boeuf-hache":      { store: "Leclerc", pack: "10 steaks hache 5 % (1 kg)", g: 1000, price: 9.5 },
  "jambon":           { store: "Leclerc", pack: "4 tranches", g: 160, price: 2.2 },
  "thon":             { store: "Leclerc", pack: "3 boites (poids egoutte)", g: 312, price: 4.2 },
  "sardines":         { store: "Leclerc", pack: "1 boite (egouttee)", g: 100, price: 1.2 },
  "saumon":           { store: "Picard", pack: "4 paves (500 g)", g: 500, price: 11.99 },
  "cabillaud":        { store: "Picard", pack: "dos de cabillaud (400 g)", g: 400, price: 9.99 },
  "crevettes":        { store: "Picard", pack: "crevettes cuites decortiquees (250 g)", g: 250, price: 8.5 },
  "whey":             { store: "Leclerc", pack: "1 kg (ou en ligne)", g: 1000, price: 25 },
  "lentilles":        { store: "Leclerc", pack: "conserve 400 g (265 g egoutte)", g: 265, price: 1.1 },
  "pois-chiches":     { store: "Leclerc", pack: "conserve 400 g (265 g egoutte)", g: 265, price: 0.85 },
  "haricots-rouges":  { store: "Leclerc", pack: "conserve 400 g (250 g egoutte)", g: 250, price: 0.8 },
  "fromage-blanc":    { store: "Leclerc", pack: "1 kg 0-3 %", g: 1000, price: 2.1 },
  "skyr":             { store: "Leclerc", pack: "1 kg", g: 1000, price: 3.5 },
  "yaourt-grec":      { store: "Leclerc", pack: "500 g nature 2 %", g: 500, price: 1.9 },
  "lait":             { store: "Leclerc", pack: "1 L demi-ecreme", g: 1000, price: 0.95 },
  "fromage":          { store: "Leclerc", pack: "emmental rape 200 g", g: 200, price: 1.8 },
  "riz":              { store: "Leclerc", pack: "1 kg basmati", g: 1000, price: 2.4 },
  "pates":            { store: "Leclerc", pack: "1 kg", g: 1000, price: 1.3 },
  "quinoa":           { store: "Leclerc", pack: "500 g", g: 500, price: 2.6 },
  "pommes-de-terre":  { store: "Leclerc", pack: "2,5 kg", g: 2500, price: 3 },
  "patate-douce":     { store: "Leclerc", pack: "1 kg", g: 1000, price: 2.5 },
  "flocons-avoine":   { store: "Leclerc", pack: "1 kg", g: 1000, price: 1.6 },
  "pain-complet":     { store: "Leclerc", pack: "pain de mie complet 500 g", g: 500, price: 1.6 },
  "brocoli":          { store: "Picard", pack: "fleurettes de brocoli 1 kg", g: 1000, price: 3.2 },
  "haricots-verts":   { store: "Picard", pack: "haricots verts extra-fins 1 kg", g: 1000, price: 3.4 },
  "petits-pois":      { store: "Picard", pack: "petits pois 600 g", g: 600, price: 2.6 },
  "epinards":         { store: "Picard", pack: "epinards en branches 1 kg", g: 1000, price: 2.15 },
  "poelee-legumes":   { store: "Picard", pack: "poelee de legumes nature 600 g", g: 600, price: 3.5 },
  "tomate":           { store: "Leclerc", pack: "1 kg", g: 1000, price: 2.9 },
  "avocat":           { store: "Leclerc", pack: "2 avocats (chair)", g: 280, price: 2 },
  "banane":           { store: "Leclerc", pack: "1 kg", g: 1000, price: 1.9 },
  "pomme":            { store: "Leclerc", pack: "1,5 kg", g: 1500, price: 2.9 },
  "fruits-rouges":    { store: "Picard", pack: "fruits rouges 500 g", g: 500, price: 4.5 },
  "huile-olive":      { store: "Leclerc", pack: "1 L (920 g)", g: 920, price: 8.5 },
  "beurre-cacahuete": { store: "Leclerc", pack: "350 g", g: 350, price: 2.6 },
  "noix":             { store: "Leclerc", pack: "cerneaux 200 g", g: 200, price: 3.2 },
  "miel":             { store: "Leclerc", pack: "500 g", g: 500, price: 4.5 },
  "lait-coco":        { store: "Leclerc", pack: "brique 20 cl", g: 200, price: 1.3 }
};

const macrosOf = (key, g) => {
  const f = FOOD[key];
  return { kcal: f.kcal * g / 100, protein: f.p * g / 100, carbs: f.c * g / 100, fat: f.f * g / 100, fiber: (FIBER[key] || 0) * g / 100 };
};
const addM = (a, b) => ({ kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat, fiber: a.fiber + b.fiber });
const ZERO = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
const fits = (key, style) => FOOD[key] && (FOOD[key].style === style || FOOD[key].style === "both");

// Arrondi a une portion realiste : unites entieres (oeufs, tranches, doses) sinon 5 g
function roundPortion(key, g) {
  const f = FOOD[key];
  const lo = f.min ?? 0, hi = f.max ?? g;
  let v = Math.max(lo, Math.min(hi, g));
  if (f.unit) return Math.max(1, Math.round(v / f.unit.g)) * f.unit.g;
  return Math.max(5, Math.round(v / 5) * 5);
}

export function portionLabel(key, g) {
  const f = FOOD[key];
  if (f && f.unit) { const n = Math.round(g / f.unit.g); return `${n} ${n > 1 ? f.unit.many : f.unit.one}`; }
  return `${g} g`;
}

// Une combinaison -> grammes. Resout 2 equations (proteines, kcal) pour la source de proteines
// et le feculent, le reste (legume, fruit, gras) etant fixe.
function sizeCombo(prot, fec, fixed, target) {
  const base = fixed.reduce((m, [k, g]) => addM(m, macrosOf(k, g)), ZERO);
  const P = target.protein - base.protein, K = target.kcal - base.kcal;
  const a = FOOD[prot];
  let x, y = 0;
  if (fec) {
    const b = FOOD[fec];
    const det = a.p * b.kcal - b.p * a.kcal; // par 100 g
    x = det ? (P * b.kcal - b.p * K) / det * 100 : P / a.p * 100;
    y = det ? (a.p * K - P * a.kcal) / det * 100 : 0;
    // La vraie source de proteines doit porter au moins 80 % de la cible : les proteines du riz
    // ou des pates comptent, mais elles sont moins riches en leucine (moins efficaces pour le muscle).
    x = roundPortion(prot, Math.max(x, 0.8 * P / a.p * 100));
    y = roundPortion(fec, Math.max(0, (K - macrosOf(prot, x).kcal) / b.kcal * 100));
  } else {
    x = roundPortion(prot, P / a.p * 100);
  }
  const items = [[prot, x]].concat(fec ? [[fec, y]] : [], fixed);
  const tot = items.reduce((m, [k, g]) => addM(m, macrosOf(k, g)), ZERO);
  return { items, ...roundTotals(tot) };
}

const roundTotals = t => ({ kcal: Math.round(t.kcal / 10) * 10, protein: Math.round(t.protein), carbs: Math.round(t.carbs), fat: Math.round(t.fat), fiber: Math.round(t.fiber) });

// ---------- Recettes de la base : grammes recales sur la cible du repas ----------
// Une recette porte des grammes pour une portion de base (items). Les sources de proteines
// sont multipliees ensemble pour atteindre la cible de proteines (au moins 80 % venant d'elles),
// les feculents ensemble pour completer les calories ; legumes, fruits et matieres grasses
// restent a leur dose de base. Meme logique que les repas du frigo.
const sumItems = list => list.reduce((m, [k, g]) => addM(m, macrosOf(k, g)), ZERO);

export function prepareRecipe(r) {
  if (!Array.isArray(r.items) || !r.items.length) return r;
  const items = r.items.filter(it => it && FOOD[it.k] && it.g > 0).map(it => [it.k, it.g]);
  const t = roundTotals(sumItems(items));
  return Object.assign({}, r, { base: items, ingredients: items.map(([k]) => k),
    kcal: t.kcal, protein: t.protein, carbs: t.carbs, fat: t.fat, fiber: t.fiber });
}

export function recipeTarget(r, needs) {
  return needs ? mealTarget(needs, r.slot === "collation" ? "collation" : "repas") : null;
}

export function scaleRecipe(r, target) {
  const base = r.base || [];
  const total = items => Object.assign({ items }, roundTotals(sumItems(items)));
  const prot = base.filter(([k]) => FOOD[k].role === "prot");
  if (!target || !prot.length) return Object.assign(total(base), { scaled: false });
  const fec = base.filter(([k]) => FOOD[k].role === "fec");
  const F = sumItems(base.filter(([k]) => !["prot", "fec"].includes(FOOD[k].role)));
  const A = sumItems(prot), B = sumItems(fec);
  const P = Math.max(1, target.protein - F.protein), K = target.kcal - F.kcal;
  let fp, ff = 1;
  if (fec.length) {
    const det = A.protein * B.kcal - B.protein * A.kcal;
    fp = det ? (P * B.kcal - B.protein * K) / det : P / A.protein;
    fp = clamp(Math.max(fp, 0.8 * P / A.protein), 0.5, 2.5);
    ff = clamp((K - fp * A.kcal) / B.kcal, 0.4, 1.8); // au-dela, la portion de feculent devient irrealiste
  } else {
    fp = clamp(P / A.protein, 0.5, 2.5);
  }
  const items = base.map(([k, g]) => {
    const role = FOOD[k].role;
    const m = role === "prot" ? fp : role === "fec" ? ff : 1;
    return [k, m === 1 ? g : roundPortion(k, g * m)];
  });
  return Object.assign(total(items), { scaled: true });
}

// ---------- Sport en plus du programme ----------
// MET : Compendium of Physical Activities (Ainsworth 2011, mis a jour en 2024 par Herrmann et al. ;
// futsal et calisthenics verifies dans la version 2024). Depense nette ajoutee a la
// journee = (MET - 1) x kg x heures : le "1" est la depense de repos, deja comptee dans le
// metabolisme de base. Les seances K-Arise sont deja dans le facteur d'activite 1,5 : on n'ajoute
// que le sport en plus (futsal, velo...).
export const ACTIVITIES = [
  { key: "futsal", label: "Futsal", met: 7.8 },
  { key: "foot-loisir", label: "Foot entre amis", met: 7.0 },
  { key: "foot-match", label: "Foot en match", met: 10.0 },
  { key: "basket", label: "Basket", met: 6.5 },
  { key: "tennis-padel", label: "Tennis / padel", met: 7.3 },
  { key: "footing", label: "Footing (8 km/h)", met: 8.3 },
  { key: "velo", label: "Velo (15-19 km/h)", met: 6.8 },
  { key: "natation", label: "Natation (tranquille)", met: 6.0 },
  { key: "marche", label: "Marche", met: 3.5 },
  { key: "marche-rapide", label: "Marche rapide", met: 4.3 },
  { key: "calisthenics", label: "Pompes, squats... (tranquille)", met: 3.8 },
  { key: "circuit", label: "Circuit intense (burpees, pompes...)", met: 7.5 },
  { key: "muscu-salle", label: "Muscu en salle", met: 3.5 },
  { key: "yoga", label: "Yoga / etirements", met: 2.5 }
];
export function activityLabel(key) { const a = ACTIVITIES.find(x => x.key === key); return a ? a.label : key; }
export function activityNetKcal(key, minutes, kg) {
  const a = ACTIVITIES.find(x => x.key === key);
  if (!a || !(minutes > 0)) return 0;
  return Math.round((a.met - 1) * (kg || 75) * minutes / 60 / 10) * 10;
}
// Ajoute le sport du jour aux besoins : calories en plus (en glucides, le carburant de l'effort),
// proteines inchangees (elles dependent du poids, pas de la depense).
export function withActivity(needs, extraKcal) {
  if (!needs || !(extraKcal > 0)) return needs;
  const daily = Object.assign({}, needs.daily, {
    kcal: needs.daily.kcal + extraKcal,
    carbs: Math.round((needs.daily.carbs || 0) + extraKcal / 4)
  });
  return Object.assign({}, needs, { daily, extraKcal });
}

const capWord = s => s.charAt(0).toUpperCase() + s.slice(1);
function mealName(items, style) {
  const names = items.filter(([k]) => ["prot", "fec", "leg", "fruit"].includes(FOOD[k].role))
    .map(([k]) => ingredientLabel(k).replace(/\s*\(.*\)/, "").toLowerCase());
  const head = style === "sucre" ? "Bol " : (items[0][0] === "oeufs" ? "Assiette " : "Bol ");
  return capWord(head + names.slice(0, -1).join(", ") + (names.length > 1 ? " et " : "") + names[names.length - 1]);
}

function mealSteps(items, style) {
  if (style === "sucre") {
    const keys = items.map(([k]) => k);
    const steps = [];
    if (keys.includes("flocons-avoine")) steps.push(keys.includes("lait")
      ? "Fais gonfler les flocons dans le lait (2 min au micro-ondes ou une nuit au frigo)."
      : "Fais gonfler les flocons 2 min dans un peu d'eau chaude.");
    if (keys.includes("whey")) steps.push("Melange la whey avec un peu d'eau ou de lait, sans grumeaux.");
    if (keys.includes("pain-complet")) steps.push("Toaste le pain.");
    steps.push("Assemble le tout dans un bol" + (keys.includes("banane") ? ", banane en rondelles" : "") + ".");
    return steps;
  }
  const steps = items.map(([k]) => FOOD[k].cook).filter(Boolean);
  steps.push("Assemble, sale, poivre, ajoute des epices ou une sauce legere a ton gout.");
  return steps;
}

/*
 composeFridgeMeals({ pantry, target:{protein, kcal}, style })
 Toutes les combinaisons faisables avec le frigo, du plus proche de la cible au moins proche.
 style : "sale" | "sucre" | null (les deux). Huile d'olive et miel comptent comme toujours la.
 Retour : [{ name, style, items:[[key, grammes]], kcal, protein, carbs, fat, steps, gap }]
*/
export function composeFridgeMeals({ pantry = [], target, style = null } = {}) {
  const has = k => pantry.includes(k) || STAPLES.has(k);
  const out = [];
  for (const st of style ? [style] : ["sale", "sucre"]) {
    const prots = Object.keys(FOOD).filter(k => FOOD[k].role === "prot" && fits(k, st) && has(k));
    const fecs = [null].concat(Object.keys(FOOD).filter(k => FOOD[k].role === "fec" && fits(k, st) && has(k)));
    const sides = [null].concat(Object.keys(FOOD).filter(k => (FOOD[k].role === (st === "sale" ? "leg" : "fruit")) && has(k)));
    for (const prot of prots) for (const fec of fecs) for (const side of sides) {
      if (fec === prot) continue;
      const fixed = [];
      if (side) fixed.push([side, FOOD[side].g]);
      if (st === "sale") {
        if (prot !== "thon" || fec || side) fixed.push(["huile-olive", FOOD["huile-olive"].g]);
        if (has("fromage") && (prot === "oeufs" || fec === "pates")) fixed.push(["fromage", FOOD.fromage.g]);
      } else {
        if (has("lait") && fec === "flocons-avoine") fixed.push(["lait", FOOD.lait.g]);
        const fat = ["beurre-cacahuete", "noix"].find(has);
        if (fat) fixed.push([fat, FOOD[fat].g]);
        else if (has("miel")) fixed.push(["miel", FOOD.miel.g]);
      }
      const m = sizeCombo(prot, fec, fixed, target);
      let gap = Math.abs(m.protein - target.protein) / Math.max(1, target.protein)
              + 0.6 * Math.abs(m.kcal - target.kcal) / Math.max(1, target.kcal);
      if (!side) gap += st === "sale" ? 0.15 : 0.05;   // un legume dans l'assiette, c'est mieux
      if (!fec) gap += 0.1;
      out.push({ name: mealName(m.items, st), style: st, items: m.items, kcal: m.kcal, protein: m.protein,
                 carbs: m.carbs, fat: m.fat, fiber: m.fiber, steps: mealSteps(m.items, st), gap });
    }
  }
  return out.sort((a, b) => a.gap - b.gap);
}

/*
 mealTarget(needs, mode, eaten) : cible d'un repas.
 mode "repas" = un quart de la journee ; "collation" = un huitieme ;
 "reste" = ce qu'il manque aujourd'hui (borne entre une collation et ~1200 kcal / 60 g).
*/
export function mealTarget(needs, mode = "repas", eaten = { kcal: 0, protein: 0 }) {
  const d = needs.daily;
  if (mode === "collation") return { protein: Math.round(d.protein / 8), kcal: Math.round(d.kcal / 8) };
  if (mode === "reste") {
    const p = Math.round(Math.min(60, Math.max(d.protein / 8, d.protein - eaten.protein)));
    const k = Math.round(Math.min(1200, Math.max(d.kcal / 8, d.kcal - eaten.kcal)));
    return { protein: p, kcal: k };
  }
  return { protein: Math.round(d.protein / 4), kcal: Math.round(d.kcal / 4) };
}

// ---------- Menu du jour + liste de courses ----------
// Repartition de la journee : au moins 4 prises de proteines d'environ 0,4 g/kg (Schoenfeld et
// Aragon 2018) ; calories reparties 25 / 30 / 15 / 30 %.
export const DAY_SLOTS = [
  { id: "matin", label: "Petit-dejeuner", style: "sucre", k: 0.25, p: 0.25 },
  { id: "midi", label: "Dejeuner", style: "sale", k: 0.30, p: 0.27 },
  { id: "collation", label: "Collation", style: "sucre", k: 0.15, p: 0.21 },
  { id: "soir", label: "Diner", style: "sale", k: 0.30, p: 0.27 }
];
const FISH = new Set(["saumon", "sardines", "cabillaud", "crevettes", "thon"]);
const FATTY_FISH = new Set(["saumon", "sardines"]);
const LEAN_FISH = new Set(["cabillaud", "crevettes", "thon"]);

// Generateur pseudo-aleatoire deterministe (meme jour = meme menu, "Autre menu" = autre graine)
function rng(seedStr) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const dayNumber = key => Math.floor(Date.parse(key + "T12:00:00Z") / 86400000);

/*
 dayPlan({ needs, pantry, dayKey, variant })
 4 repas qui visent les cibles du jour, avec les produits du catalogue (Picard / Leclerc) et une
 preference pour ce qui est deja chez soi. Poisson 2 jours par semaine au diner, dont un gras (ANSES).
 Retour : { meals:[{slot, label, ...repas}], totals:{kcal, protein, carbs, fat, fiber}, fishDay }
*/
export function dayPlan({ needs, pantry = [], dayKey, variant = 0 }) {
  const rand = rng(`${dayKey}#${variant}`);
  const all = Object.keys(FOOD);
  const n = dayNumber(dayKey);
  const fishDay = n % 7 === 1 ? "gras" : n % 7 === 4 ? "maigre" : null;
  const usedProt = new Set(), usedFec = new Set(), usedSide = new Set();
  const meals = [];
  for (const slot of DAY_SLOTS) {
    const target = { protein: Math.round(needs.daily.protein * slot.p), kcal: Math.round(needs.daily.kcal * slot.k) };
    let cands = composeFridgeMeals({ pantry: all, target, style: slot.style });
    if (slot.style === "sale") cands = cands.filter(m => m.items.some(([k]) => FOOD[k].role === "leg"));
    const scored = cands.map(m => {
      const prot = m.items[0][0], fec = m.items.find(([k]) => FOOD[k].role === "fec");
      const missing = m.items.filter(([k]) => !pantry.includes(k) && !STAPLES.has(k)).length;
      let score = m.gap + 0.06 * missing + (usedProt.has(prot) ? 0.5 : 0) + (fec && usedFec.has(fec[0]) ? 0.15 : 0);
      // Fibres : 30 g/jour vises ; au-dela de 45-50 g, ballonnements (ANSES) -> pas plus de ~13 g par repas
      score += Math.max(0, (m.fiber || 0) - 13) * 0.04;
      // L'avocat apporte surtout du gras : un vrai legume (brocoli, haricots verts...) passe avant
      if (m.items.some(([k]) => k === "avocat")) score += 0.2;
      const side = m.items.find(([k]) => FOOD[k].role === "leg" || FOOD[k].role === "fruit");
      if (side && usedSide.has(side[0])) score += 0.2;
      score += Math.max(0, (target.kcal - m.kcal) / target.kcal - 0.08) * 1.5; // repas trop leger : energie manquante
      score += rand() * 0.15; // variete d'un jour a l'autre
      if (slot.id === "soir" && fishDay) score += (fishDay === "gras" ? FATTY_FISH : LEAN_FISH).has(prot) ? -0.6 : 0.2;
      // ANSES : 2 portions de poisson par semaine en variant les especes (contaminants) -> hors des
      // 2 jours prevus, le poisson n'arrive que s'il n'y a vraiment rien d'autre
      if (FISH.has(prot) && (!fishDay || slot.id !== "soir")) score += 0.6;
      return { m, score };
    }).sort((a, b) => a.score - b.score);
    if (!scored.length) continue;
    const pick = scored[Math.min(scored.length - 1, Math.floor(rand() * rand() * Math.min(6, scored.length)))].m;
    usedProt.add(pick.items[0][0]);
    const fec = pick.items.find(([k]) => FOOD[k].role === "fec");
    if (fec) usedFec.add(fec[0]);
    const side = pick.items.find(([k]) => FOOD[k].role === "leg" || FOOD[k].role === "fruit");
    if (side) usedSide.add(side[0]);
    meals.push(Object.assign({ slot: slot.id, label: slot.label, target }, pick));
  }
  const totals = meals.reduce((t, m) => ({ kcal: t.kcal + m.kcal, protein: t.protein + m.protein, carbs: t.carbs + m.carbs,
    fat: t.fat + m.fat, fiber: t.fiber + (m.fiber || 0) }), { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });
  return { meals, totals, fishDay };
}

export function priceOf(key, overrides = {}) {
  const o = overrides && overrides[key];
  return Number.isFinite(o) && o >= 0 ? o : (SHOP[key] ? SHOP[key].price : 0);
}

/*
 shoppingList(plans, pantry, prices)
 plans : un ou plusieurs menus (dayPlan). Additionne les grammes, convertit en paquets.
 costEaten = ce que coute ce qu'on mange (au prorata du paquet) ; costToBuy = paquets entiers
 a acheter pour ce qui n'est pas deja chez soi (huile et miel supposes toujours la).
*/
export function shoppingList(plans, pantry = [], prices = {}) {
  const need = {};
  for (const p of plans) for (const m of p.meals) for (const [k, g] of m.items) need[k] = (need[k] || 0) + g;
  let costEaten = 0, costToBuy = 0;
  const lines = Object.entries(need).map(([key, g]) => {
    const sh = SHOP[key] || { store: "Leclerc", pack: "", g: 1000, price: 0 };
    const price = priceOf(key, prices);
    const home = pantry.includes(key) || STAPLES.has(key);
    const packs = home ? 0 : Math.ceil(g / sh.g);
    costEaten += g / sh.g * price;
    costToBuy += packs * price;
    return { key, label: ingredientLabel(key), store: sh.store, pack: sh.pack, needG: Math.round(g), home, packs, price, cost: packs * price };
  }).sort((a, b) => a.store.localeCompare(b.store) || a.label.localeCompare(b.label));
  return { lines, costEaten: Math.round(costEaten * 100) / 100, costToBuy: Math.round(costToBuy * 100) / 100 };
}

// Lit une analyse collee depuis le chat (ex. "Poulet curry riz | 720 kcal | 45 g P | 70 g G | 22 g L").
// Retourne les champs trouves ; ceux qui manquent restent vides.
export function parseMealText(txt) {
  const raw = String(txt || "");
  const t = raw.replace(/(\d),(\d)/g, "$1.$2"); // 12,5 g -> 12.5 g
  const num = re => { const m = t.match(re); return m ? Math.round(Number(m[1])) : null; };
  const name = raw.split(/[|:\n]/)[0].replace(/\d+(\.\d+)?\s*kcal.*/i, "").trim().slice(0, 80);
  // "45 g P" ou "45 g de proteines" : la lettre seule doit suivre le "g" (sinon "45 g" serait lu comme G)
  const macro = (letter, word) => num(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:g\\s*(?:de\\s*)?(?:${letter}\\b|${word})|${word})`, "i"));
  return {
    name: name || null,
    kcal: num(/(\d+(?:\.\d+)?)\s*kcal/i),
    protein: macro("P", "prot"),
    carbs: macro("G", "gluc"),
    fat: macro("L", "lip")
  };
}
