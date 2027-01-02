// K-Arise - moteur de generation de seance (100% local, deterministe, hors-ligne)

let DB = null;

export const MUSCLE_LABELS = {
  abdos: "Abdos", obliques: "Obliques", dos: "Dos", lombaires: "Bas du dos",
  epaules: "Epaules", pectoraux: "Pectoraux", bras: "Bras", jambes: "Jambes",
  fessiers: "Fessiers", mollets: "Mollets", "mobilite-genou": "Mobilite genou",
  "mobilite-hanche": "Mobilite hanche", cardio: "Cardio", core: "Core"
};

// where : ou ce materiel se trouve d'habitude (maison, salle, les deux) — sert a l'affichage
export const EQUIPMENT_LABELS = {
  kettlebell: { label: "Kettlebell", en: "Kettlebell", icon: "ti-weight", where: "both" },
  elastique: { label: "Elastiques", en: "Resistance Bands", icon: "ti-rotate", where: "both" },
  poignees: { label: "Poignees / parallettes", en: "Push-up Handles", icon: "ti-grip-horizontal", where: "maison" },
  "barre-traction": { label: "Barre de traction", en: "Pull-up Bar", icon: "ti-minus", where: "both" },
  banc: { label: "Banc de musculation", en: "Bench", icon: "ti-armchair", where: "both" },
  gilet: { label: "Gilet leste", en: "Weighted Vest", icon: "ti-shirt", where: "maison" },
  halteres: { label: "Halteres", en: "Dumbbells", icon: "ti-barbell", where: "salle" },
  barre: { label: "Barre et disques", en: "Barbell & Plates", icon: "ti-barbell", where: "salle" },
  rack: { label: "Cage a squat", en: "Squat Rack", icon: "ti-box", where: "salle" },
  "presse-cuisses": { label: "Presse a cuisses", en: "Leg Press", icon: "ti-weight", where: "salle" },
  "leg-curl": { label: "Leg curl assis", en: "Seated Leg Curl", icon: "ti-weight", where: "salle" },
  "leg-extension": { label: "Leg extension", en: "Leg Extension", icon: "ti-weight", where: "salle" },
  "chest-press": { label: "Presse pectoraux", en: "Chest Press", icon: "ti-weight", where: "salle" },
  "tirage-vertical": { label: "Tirage vertical", en: "Lat Pulldown", icon: "ti-weight", where: "salle" },
  poulie: { label: "Poulies (vis-a-vis)", en: "Cable Crossover", icon: "ti-arrows-vertical", where: "salle" },
  trx: { label: "TRX / sangles", en: "TRX", icon: "ti-link", where: "salle" },
  "machine-hip-thrust": { label: "Machine hip thrust", en: "Hip Thrust", icon: "ti-weight", where: "salle" },
  "rowing-machine": { label: "Rowing machine (poitrine appuyee)", en: "Chest-Supported Row", icon: "ti-weight", where: "salle" },
  "machine-epaules": { label: "Machine elevations laterales", en: "Lateral Raise", icon: "ti-weight", where: "salle" },
  "pec-deck": { label: "Pec deck (ecarte / oiseau)", en: "Pectoral Fly / Rear Delt", icon: "ti-weight", where: "salle" },
  "traction-assistee": { label: "Traction assistee", en: "Assisted Chin / Dip", icon: "ti-weight", where: "salle" },
  "banc-lombaires": { label: "Banc a lombaires 45 degres", en: "45° Hyperextension", icon: "ti-armchair", where: "salle" },
  traineau: { label: "Traineau a pousser", en: "Sled", icon: "ti-weight", where: "salle" },
  "mollets-machine": { label: "Machine a mollets (assise)", en: "Seated Calf", icon: "ti-weight", where: "salle" },
  "hack-squat": { label: "Hack squat", en: "Hack Squat", icon: "ti-weight", where: "salle" },
  "leg-curl-allonge": { label: "Leg curl allonge", en: "Lying Leg Curl", icon: "ti-weight", where: "salle" },
  "kickback-machine": { label: "Machine kick-back fessiers", en: "Glute Kickback", icon: "ti-weight", where: "salle" },
  escalier: { label: "Escalier (stair climber)", en: "Stair Climber", icon: "ti-stairs-up", where: "salle" }
};

// Salle complete type (charges libres + machines guidees + poulies) : point de depart, a corriger sur place
export const GYM_PRESET = ["halteres", "barre", "rack", "banc", "kettlebell", "barre-traction", "trx",
  "presse-cuisses", "leg-curl", "leg-extension", "chest-press", "tirage-vertical", "poulie"];

// Materiel qui porte une charge reglable au kilo pres (machines, halteres, barre, poulies)
// (la traction assistee n'y est pas : son contrepoids rend l'exercice plus facile, pas plus dur)
const GYM_LOAD = new Set(["halteres", "barre", "presse-cuisses", "leg-curl", "leg-extension", "chest-press", "tirage-vertical", "poulie",
  "machine-hip-thrust", "rowing-machine", "machine-epaules", "pec-deck", "traineau", "mollets-machine", "hack-squat", "leg-curl-allonge", "kickback-machine"]);

// ---------- Zones sensibles ----------
export const ZONES = { epaule: "Epaule", genou: "Genou / jambes" };
const REHAB = {
  epaule: ["er-isometric", "scap-push-up", "band-external-rotation"],
  genou: ["glute-bridge", "wall-sit", "terminal-knee-extension"]
};

// Zones dont la DERNIERE douleur notee depasse 3/10 (history : recent -> ancien)
export function painStrict(history, zones) {
  return (zones || []).filter(z => {
    const last = (history || []).find(h => h && h.pain && h.pain[z] != null);
    return !!last && last.pain[z] > 3;
  });
}

export function isSafe(exo, zones, strict) {
  return (zones || []).every(z => ((exo.stress && exo.stress[z]) || 0) < ((strict || []).includes(z) ? 1 : 2));
}

function rehabExos(zones, strict, equipment, perZone, variant) {
  const out = [];
  for (const z of zones) {
    const list = (REHAB[z] || []).map(id => allExercises().find(e => e.id === id))
      .filter(e => e && equipmentOk(e, equipment) && isSafe(e, zones, strict) && !out.includes(e));
    for (let i = 0; i < Math.min(perZone, list.length); i++) out.push(list[(variant + i) % list.length]);
  }
  return out;
}

// ---------- Programme prise de muscle A / B / C (bloc de 8 semaines, ~80 % kettlebell + gilet) ----------
// ids : premier exo faisable et sans risque, dans l'ordre (les variantes salle en tete : sans
// ce materiel elles sont ignorees et la version maison prend le relais).
// load : palier kettlebell (0 leger, 1 moyen, 2 lourd) ; gymOnly : creneau ajoute seulement a la salle.
// Volume vise par semaine (3 seances, chaque muscle 3 fois) : environ 12 series dures pour
// cuisses, fessiers/ischios, pectoraux et dos ; 6 pour epaules (deltoides) et triceps ; 3+ pour
// biceps (plus les rowings). Repere : au moins 10 series par muscle et par semaine, gains
// croissants jusqu'a ~20 (ACSM 2026, meta-regression Pelland 2024). Series a 1-3 reps de l'echec :
// avec des charges legeres, c'est la proximite de l'echec qui fait grossir le muscle (Lopez 2021).
const P = (ids, sets, load, fromWeek, gymOnly) => ({ ids, sets, load, fromWeek, gymOnly });
export const PROGRAM = {
  A: [P(["leg-press", "box-squat", "kb-goblet-squat", "split-squat"], 4, 2), P(["db-rdl", "kb-rdl", "glute-bridge"], 3, 2),
      P(["db-bench-press", "push-up"], 3), P(["lat-pulldown", "kb-row", "band-row"], 4, 2),
      P(["machine-lateral-raise", "db-lateral-raise", "kb-lateral-raise", "band-face-pull"], 3, 0),
      P(["cable-pushdown", "kb-skull-crusher", "close-grip-push-up"], 2, 0), P(["leg-press-calf", "calf-raise"], 3), P(["dead-bug"], 2)],
  B: [P(["bulgarian-split-squat", "split-squat", "wall-sit"], 3, 0), P(["machine-hip-thrust", "barbell-hip-thrust", "hip-thrust", "glute-bridge"], 3, 2),
      P(["leg-curl", "lying-leg-curl", "back-extension-45"], 2, null, null, true),
      P(["chest-press-machine", "kb-floor-press", "push-up"], 3, 1), P(["chest-supported-row", "db-row", "kb-row", "band-row"], 3, 2), P(["db-curl", "kb-curl"], 3, 1),
      P(["close-grip-push-up", "kb-skull-crusher"], 2, 0), P(["leg-press-calf", "calf-raise"], 2), P(["pallof-press", "side-plank", "dead-bug"], 2),
      P(["cable-external-rotation", "band-external-rotation", "er-isometric"], 2)],
  C: [P(["step-up", "split-squat", "wall-sit"], 3), P(["db-goblet-squat", "kb-goblet-squat", "box-squat"], 2, 2),
      P(["kb-sl-rdl", "kb-rdl", "glute-bridge"], 3, 1), P(["kb-swing", "glute-bridge"], 3, 1), P(["sled-push"], 3, null, null, true),
      P(["nordic-assisted"], 2, null, 5), P(["incline-db-press", "push-up"], 3), P(["seated-cable-row", "kb-row", "band-row"], 3, 2),
      P(["cable-lateral-raise", "db-lateral-raise", "kb-lateral-raise", "band-face-pull"], 3, 0), P(["suitcase-carry"], 2, 2),
      P(["reverse-fly-machine", "cable-face-pull", "band-face-pull", "scap-push-up"], 2)]
};

const WEEK_MS = 7 * 86400000;
export function programStatus(history, now = Date.now()) {
  const done = (history || []).filter(h => h && PROGRAM[h.program]); // recent -> ancien
  const next = done.length ? { A: "B", B: "C", C: "A" }[done[0].program] : "A";
  const first = done.length ? new Date(done[done.length - 1].date).getTime() : now;
  const total = Math.floor(Math.max(0, now - first) / WEEK_MS) + 1;
  return { next, total, week: ((total - 1) % 8) + 1 };
}

export function buildProgramSession(letter, { equipment = [], profile, exoState = {}, zones = [], history = [], kbWeights = [], now = Date.now() } = {}) {
  const bm = (profile && profile.benchmarks) || {};
  const strict = painStrict(history, zones);
  const { week, total } = programStatus(history, now);
  const warmup = rehabExos(zones, strict, equipment, 2, 0).map(e => makeBlock(e, 2, bm, exoState));
  const used = new Set(warmup.map(b => b.exo.id));
  const main = [], skipped = [];
  PROGRAM[letter].forEach((slot, i) => {
    if (slot.fromWeek && total < slot.fromWeek) return;
    const known = slot.ids.map(id => allExercises().find(e => e.id === id)).filter(Boolean);
    const exo = known.find(e => equipmentOk(e, equipment) && isSafe(e, zones, strict) && !main.some(b => b.exo === e));
    if (!exo && slot.gymOnly) return; // creneau bonus de salle : rien a signaler a la maison
    if (!exo) { skipped.push(known[0] ? known[0].name : slot.ids[0]); return; }
    if (used.has(exo.id)) return; // deja fait a l'echauffement
    let sets = slot.sets;
    if (week >= 5 && week <= 7 && i < 2) sets++;
    if (week === 8) sets = Math.ceil(sets / 2);
    const b = makeBlock(exo, sets, bm, exoState);
    // Palier kettlebell seulement pour la kettlebell : une machine ou des halteres a "16 kg" n'a aucun sens
    if (loadKind(exo) === "kb" && b.weight == null && slot.load != null && kbWeights.length) {
      const tiers = kbWeights.slice().sort((a, c) => a - c);
      b.weight = tiers[Math.round(slot.load / 2 * (tiers.length - 1))];
      b.doseText = doseText(exo, sets, b.reps, b.work, b.weight);
    }
    main.push(b);
  });
  const totalSec = warmup.concat(main).reduce((t, b) => t + blockSeconds(b.exo, b.reps, b.work) * b.sets, 0);
  const targets = [...new Set(main.map(b => b.exo.primaryMuscle))];
  return { program: letter, week, zones: zones.slice(), strict, skipped, warmup, main, targets,
           totalMin: Math.round(totalSec / 60), limited: false };
}

export const GOAL_CHOICES = [
  "dos", "lombaires", "abdos", "obliques", "mobilite-genou",
  "jambes", "fessiers", "pectoraux", "epaules", "bras", "cardio"
];

// Benchmarks demandes a l'onboarding : patterns moteurs majeurs
// max : borne de plausibilite. Sans elle, une saisie fantaisiste a l'onboarding donnait
// directement le rang S, sans une seule seance — le rang perdait tout sens.
export const BENCHMARKS = [
  { key: "pushups", label: "Pompes max (reps d'affilee)", placeholder: "20", unit: "reps", max: 300 },
  { key: "pullups", label: "Tractions strictes max (0 si aucune)", placeholder: "5", unit: "reps", max: 100 },
  { key: "plank", label: "Gainage planche max", placeholder: "60", unit: "sec", max: 1800 },
  { key: "squat", label: "Squats poids du corps max (reps)", placeholder: "30", unit: "reps", max: 1000 },
  { key: "kbSwing", label: "Kettlebell swing d'affilee (reps)", placeholder: "20", unit: "reps", max: 500 },
  { key: "deadHang", label: "Suspension a la barre (dead hang)", placeholder: "30", unit: "sec", max: 900 }
];

// Quel benchmark calibre quel exercice
const BENCH_PATTERN = {
  "push-up": "pushups", "pike-push-up": "pushups",
  "pull-up": "pullups", "band-assisted-pullup": "pullups",
  "plank": "plank", "side-plank": "plank", "hollow-hold": "plank",
  "kb-goblet-squat": "squat", "wall-sit": "squat",
  "kb-swing": "kbSwing"
};

export async function loadExercises() {
  if (DB) return DB;
  const res = await fetch("data/exercises.json");
  if (!res.ok) throw new Error("Impossible de charger la base d'exercices.");
  DB = await res.json();
  return DB;
}

export function allExercises() {
  return DB ? DB.exercises : [];
}

// Lien YouTube robuste (recherche, jamais de lien mort). THENX priorise pour le poids du corps.
export function videoUrl(exo) {
  const q = encodeURIComponent(exo.videoQuery || (exo.name + " exercise form"));
  return "https://www.youtube.com/results?search_query=" + q;
}

// Visuel local de posture (image fixe ou animation). Convention : assets/exo/<id>.webp,
// surchargeable par exo.anim (gif/webp anime) ou exo.image dans exercises.json.
// Local-first : aucun appel reseau ; si le fichier manque, onerror masque l'element cote rendu.
export function exoImageUrl(exo) {
  return exo.anim || exo.image || `assets/exo/${exo.id}.webp`;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Niveau effectif : le max entre l'experience declaree et ce que revelent les benchmarks
export function effectiveMaxLevel(profile) {
  const bm = profile.benchmarks || {};
  let lvl = profile.experience === "avance" ? 3 : profile.experience === "intermediaire" ? 2 : 1;
  if ((bm.pullups || 0) >= 12 || (bm.pushups || 0) >= 40) lvl = Math.max(lvl, 3);
  else if ((bm.pullups || 0) >= 5 || (bm.pushups || 0) >= 25) lvl = Math.max(lvl, 2);
  else lvl = Math.max(lvl, 2); // on autorise au moins le niveau 2 par defaut
  return lvl;
}

// "gym" : charge reglable (machine, halteres, barre, poulie) ; "kb" : kettlebell ; null : poids du corps
export function loadKind(exo) {
  const eq = (exo && exo.equipment) || [];
  if (eq.some(q => GYM_LOAD.has(q))) return "gym";
  return eq.includes("kettlebell") ? "kb" : null;
}

export function isWeighted(exo) {
  return loadKind(exo) != null;
}

// Dose effective : benchmarks d'abord, puis surcharge progressive reelle (prioritaire)
function effectiveDose(exo, bm, exoState) {
  let reps = exo.defaultReps, work = exo.defaultWork;
  const pat = BENCH_PATTERN[exo.id];
  const v = bm && pat ? bm[pat] : null;
  if (v && v > 0) {
    if (exo.type === "isometric") work = clamp(Math.round(v * 0.6), 15, 120);
    else if (exo.type === "reps") reps = clamp(Math.round(v * 0.5), 5, 30);
  }
  const st = exoState && exoState[exo.id];
  let weight = null;
  if (st) {
    if (st.reps != null) reps = st.reps;
    if (st.work != null) work = st.work;
    if (st.weight != null) weight = st.weight;
  }
  return { reps, work, weight };
}

function blockSeconds(exo, reps, work) {
  let w;
  if (exo.type === "isometric" || exo.type === "interval") w = work || exo.defaultWork || 30;
  else w = (reps || exo.defaultReps || 10) * 3;
  return w + (exo.rest || 30);
}

function equipmentOk(exo, available) {
  if (!exo.equipment || exo.equipment.length === 0) return true;
  return exo.equipment.every(req => available.includes(req));
}

function matchesTargets(exo, targets) {
  return exo.muscles.some(m => targets.includes(m)) || targets.includes(exo.primaryMuscle);
}

function scoreFor(exo, targets, bm) {
  let s = exo.efficacy || 5;
  if (targets.includes(exo.primaryMuscle)) s += 3;
  if (bm) {
    const pu = bm.pullups || 0;
    if (exo.id === "pull-up" && pu < 5) s -= 5;            // pas assez fort, on evite la traction stricte
    if (exo.id === "band-assisted-pullup" && pu < 8) s += 3; // on privilegie l'assistee
    if (exo.id === "hanging-knee-raise" && pu < 2) s -= 3;   // grip insuffisant
  }
  return s;
}

export function doseText(exo, sets, reps, work, weight) {
  if (exo.type === "isometric" || exo.type === "interval") return `${sets} x ${work}s`;
  const w = weight != null ? ` @ ${weight}kg` : "";
  return `${sets} x ${reps} reps${w}`;
}

function makeBlock(exo, sets, bm, exoState) {
  const d = effectiveDose(exo, bm, exoState);
  return {
    exo, sets, reps: d.reps, work: d.work, weight: d.weight, weighted: isWeighted(exo),
    doseText: doseText(exo, sets, d.reps, d.work, d.weight)
  };
}

/*
 buildSession({ targets, minutes, equipment, profile, kettlebellOnly, variant })
 kettlebellOnly : ne retient dans le CORPS de seance que les exos necessitant une kettlebell
 (l'echauffement reste mobilite/poids du corps, pas d'equivalent kettlebell pertinent).
 variant : entier incremente par le bouton "Regenerer" — la generation est deterministe, donc
 sans lui le bouton renvoyait exactement la meme seance et semblait casse.
 Retour : { warmup:[block], main:[block], totalMin, targets, limited }
*/
export function buildSession({ targets, minutes, equipment, profile, exoState, kettlebellOnly, variant = 0, zones = [], history = [] }) {
  const strict = painStrict(history, zones);
  const ex = allExercises().filter(e => isSafe(e, zones, strict));
  const bm = (profile && profile.benchmarks) || {};
  const xs = exoState || {};
  const maxLevel = profile ? effectiveMaxLevel(profile) : 2;
  const budget = Math.max(5, minutes) * 60;

  // 1) Echauffement : 1 exo mobilite/leger pertinent
  const warmCandidates = ex.filter(e =>
    e.level <= maxLevel && equipmentOk(e, equipment) &&
    (e.category === "mobilite" || e.primaryMuscle === "cardio" ||
     ["glute-bridge", "bird-dog", "dead-bug", "band-pull-apart"].includes(e.id))
  );
  warmCandidates.sort((a, b) => (matchesTargets(b, targets) - matchesTargets(a, targets)));
  const rehab = rehabExos(zones, strict, equipment, 1, variant);
  const general = warmCandidates.filter(e => !rehab.includes(e));
  const warmup = (general.length ? rehab.concat(general[variant % general.length]) : rehab)
    .map(e => makeBlock(e, 1, bm, xs));

  let used = warmup.reduce((t, w) => t + blockSeconds(w.exo, w.reps, w.work) * w.sets, 0);

  // 2) Corps de seance
  const isKb = e => e.equipment && e.equipment.includes("kettlebell");
  let pool = ex
    .filter(e => e.level <= maxLevel && equipmentOk(e, equipment) && matchesTargets(e, targets))
    .filter(e => !warmup.some(w => w.exo.id === e.id))
    .filter(e => !kettlebellOnly || isKb(e))
    .sort((a, b) => scoreFor(b, targets, bm) - scoreFor(a, targets, bm));

  // Rotation du pool a chaque "Regenerer" : meme classement par efficacite, point de depart
  // different, donc une vraie autre seance plutot que la meme liste a l'identique.
  if (variant && pool.length > 1) {
    const k = variant % pool.length;
    pool = pool.slice(k).concat(pool.slice(0, k));
  }

  if (pool.length === 0) {
    pool = ex.filter(e => e.level <= maxLevel && matchesTargets(e, targets) &&
               (kettlebellOnly ? isKb(e) : (!e.equipment || e.equipment.length === 0)))
             .sort((a, b) => scoreFor(b, targets, bm) - scoreFor(a, targets, bm));
  }

  const sets = minutes <= 12 ? 2 : 3;
  const main = [];
  const usedMuscles = {};

  const addBlock = (exo, n) => {
    const b = makeBlock(exo, n, bm, xs);
    main.push(b);
    usedMuscles[exo.primaryMuscle] = (usedMuscles[exo.primaryMuscle] || 0) + 1;
    used += blockSeconds(exo, b.reps, b.work) * n;
  };

  for (const exo of pool) {
    if (main.length >= 6) break;
    const d = effectiveDose(exo, bm, xs);
    const cost = blockSeconds(exo, d.reps, d.work) * sets;
    if (used + cost > budget && main.length >= 2) continue;
    if ((usedMuscles[exo.primaryMuscle] || 0) >= 2) continue;
    addBlock(exo, sets);
    if (used >= budget) break;
  }

  // Remplissage du budget : le pool s'epuise souvent AVANT le temps demande (peu de materiel,
  // cible etroite) et la seance tombait a 5 min pour 20 demandees, sans explication. On ajoute
  // d'abord un 3e exo par muscle, puis des series (max 5) tant que le temps le permet.
  if (main.length) {
    for (const exo of pool) {
      if (main.length >= 6 || used >= budget * 0.9) break;
      if (main.some(b => b.exo.id === exo.id)) continue;
      if ((usedMuscles[exo.primaryMuscle] || 0) >= 3) continue;
      const d = effectiveDose(exo, bm, xs);
      if (used + blockSeconds(exo, d.reps, d.work) * sets > budget) continue;
      addBlock(exo, sets);
    }
    for (let guard = 0; guard < 60 && used < budget * 0.9; guard++) {
      const b = main.reduce((lo, x) => (x.sets < lo.sets ? x : lo), main[0]);
      const cost = blockSeconds(b.exo, b.reps, b.work);
      if (b.sets >= 5 || used + cost > budget) break;
      b.sets++;
      b.doseText = doseText(b.exo, b.sets, b.reps, b.work, b.weight);
      used += cost;
    }
  }

  if (main.length === 0) {
    // Filet de securite : jamais de seance vide — mais il doit RESPECTER la cible et le materiel.
    // Avant, une cible "mollets" pouvait rendre des abdos, et le mode 100 % kettlebell sortait
    // une seance kettlebell alors que la kettlebell n'etait pas cochee dans l'inventaire.
    const top3 = list => list.slice().sort((a, b) => (b.efficacy || 0) - (a.efficacy || 0)).slice(0, 3);
    const base = ex.filter(e => e.level <= maxLevel && equipmentOk(e, equipment));
    let fb = top3(base.filter(e => matchesTargets(e, targets) && (!kettlebellOnly || isKb(e))));
    if (!fb.length) fb = top3(base.filter(e => matchesTargets(e, targets)));
    if (!fb.length) fb = top3(base.filter(e => !e.equipment || e.equipment.length === 0));
    fb.forEach(exo => addBlock(exo, sets));
  }

  const totalSec = warmup.concat(main).reduce((t, b) => t + blockSeconds(b.exo, b.reps, b.work) * b.sets, 0);
  const totalMin = Math.round(totalSec / 60);
  // limited : materiel/cible trop etroits pour remplir le temps demande — l'ecran l'explique
  return { warmup, main, targets, totalMin, limited: totalMin < minutes * 0.8, zones: zones.slice(), strict };
}

// Reconstruit une seance a partir d'exercices deja realises (refaire la meme seance),
// en appliquant la difficulte courante (exoState). entries = [{ id, sets }]
export function rebuildSession(entries, profile, exoState, zones = [], history = []) {
  const strict = painStrict(history, zones);
  const bm = (profile && profile.benchmarks) || {};
  const xs = exoState || {};
  const main = [];
  for (const en of entries) {
    const exo = allExercises().find(e => e.id === en.id);
    if (exo && isSafe(exo, zones, strict)) main.push(makeBlock(exo, en.sets || 3, bm, xs));
  }
  const totalSec = main.reduce((t, b) => t + blockSeconds(b.exo, b.reps, b.work) * b.sets, 0);
  const targets = [...new Set(main.map(b => b.exo.primaryMuscle))];
  return { warmup: [], main, targets, totalMin: Math.round(totalSec / 60), zones: zones.slice(), strict };
}

// ---------- Etirements post-seance (adaptes aux muscles REELLEMENT travailles) ----------
// Meme logique que la recuperation course a pied : la recup fait partie de l'entrainement.
// img reutilise les assets existants (assets/exo/st-*.webp, couch-stretch.webp) quand pertinent ;
// sinon chemin plausible non garanti -> l'figure se masque proprement (onerror), jamais d'erreur visible.
export const MUSCU_STRETCHES = {
  jambes: { name: "Etirement quadriceps", cue: "Talon vers la fesse, genoux serres, bassin neutre. 30s par jambe.", sec: 30, img: "assets/exo/st-quadriceps.webp" },
  fessiers: { name: "Etirement fessiers (chiffre 4)", cue: "Allonge, cheville sur le genou oppose, tire la cuisse vers toi.", sec: 30, img: "assets/exo/st-fessiers.webp" },
  mollets: { name: "Etirement mollets", cue: "Jambe arriere tendue, talon au sol, pousse le mur. 30s par jambe.", sec: 30, img: "assets/exo/st-mollets.webp" },
  "mobilite-genou": { name: "Etirement quadriceps", cue: "Talon vers la fesse, genoux serres, bassin neutre. 30s par jambe.", sec: 30, img: "assets/exo/st-quadriceps.webp" },
  "mobilite-hanche": { name: "Etirement flechisseur de hanche (couch stretch)", cue: "Un genou au sol, tibia contre un mur derriere, bascule le bassin.", sec: 30, img: "assets/exo/couch-stretch.webp" },
  dos: { name: "Etirement dos (chat-vache)", cue: "A quatre pattes, alterne dos rond et dos creux, lentement, 8-10 cycles.", sec: 30, img: "assets/exo/st-dos.webp" },
  lombaires: { name: "Etirement lombaires (genoux vers la poitrine)", cue: "Allonge sur le dos, ramene les deux genoux vers la poitrine, bascule doucement.", sec: 30, img: "assets/exo/st-lombaires.webp" },
  epaules: { name: "Etirement epaules (bras croise)", cue: "Bras tendu devant, tire-le vers l'autre epaule avec l'avant-bras oppose. 20s par cote.", sec: 20, img: "assets/exo/st-epaules.webp" },
  pectoraux: { name: "Etirement pectoraux (encadrement de porte)", cue: "Avant-bras contre un mur ou une porte, tourne le buste a l'oppose. 20s par cote.", sec: 20, img: "assets/exo/st-pectoraux.webp" },
  bras: { name: "Etirement triceps", cue: "Bras leve, coude plie derriere la tete, pousse doucement avec l'autre main. 20s par bras.", sec: 20, img: "assets/exo/st-bras.webp" },
  abdos: { name: "Etirement abdos (cobra)", cue: "Allonge sur le ventre, pousse le buste vers le haut, bassin reste au sol.", sec: 25, img: "assets/exo/st-abdos.webp" },
  core: { name: "Etirement abdos (cobra)", cue: "Allonge sur le ventre, pousse le buste vers le haut, bassin reste au sol.", sec: 25, img: "assets/exo/st-abdos.webp" },
  obliques: { name: "Etirement obliques (flexion laterale)", cue: "Debout, bras leve, incline le buste sur le cote sans te pencher en avant. 20s par cote.", sec: 20, img: "assets/exo/st-obliques.webp" }
};

// primaryMuscles = liste des muscles principaux VRAIMENT travailles (echauffement exclu, c'est
// le corps de seance qui determine la fatigue reelle). Deduplique, retourne max 5 etirements.
export function stretchesForMuscles(primaryMuscles, zones = []) {
  const seen = new Set();
  const out = [];
  for (const m of [...new Set(primaryMuscles || [])]) {
    if (m === "epaules" && zones.includes("epaule")) continue; // bras croise : tire sur la coiffe
    const st = MUSCU_STRETCHES[m];
    if (st && !seen.has(st.name)) { seen.add(st.name); out.push(st); }
  }
  return out.slice(0, 5);
}

// Sequence de phases pour le chrono
export function toPhaseSequence(session) {
  const phases = [];
  const blocks = session.warmup.concat(session.main);
  blocks.forEach((b, bi) => {
    for (let s = 1; s <= b.sets; s++) {
      const work = (b.exo.type === "isometric" || b.exo.type === "interval")
        ? (b.work || b.exo.defaultWork || 30)
        : (b.reps || b.exo.defaultReps || 10) * 3;
      phases.push({
        kind: "work", name: b.exo.name, exo: b.exo,
        seconds: work, setNum: s, totalSets: b.sets,
        repsBased: b.exo.type === "reps", reps: b.reps, tempo: b.exo.tempo, weight: b.weight
      });
      const lastOfAll = bi === blocks.length - 1 && s === b.sets;
      if (!lastOfAll) phases.push({ kind: "rest", name: "Repos", seconds: b.exo.rest || 30, exo: b.exo });
    }
  });
  return phases;
}
