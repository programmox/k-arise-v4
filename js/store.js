// K-Arise - gestion de l'etat et persistance (local-first, zero cloud)
// L'etat vit dans localStorage. Export/import JSON pour rendre le dossier portable (Mac -> Pixel).
import { adaptPlan } from "./running.js";
import { planToGoal, phaseKcalDelta, weightTrend, kcalAdvice } from "./body.js";

// Cle PROPRE a la V4. Les V1/V2/V3 partagent "karise_save_v1" et TRONQUENT l'historique a 500
// entrees : tant qu'on partageait la cle, ouvrir une vieille version detruisait le surplus.
// Migration : on lit l'ancienne cle une seule fois (elle reste intacte pour les anciennes versions).
const KEY = "karise_save_v4";
const LEGACY_KEY = "karise_save_v1";
const SCHEMA_VERSION = 4;

const RANKS = [
  { rank: "E", min: 1 },
  { rank: "D", min: 6 },
  { rank: "C", min: 12 },
  { rank: "B", min: 20 },
  { rank: "A", min: 30 },
  { rank: "S", min: 45 }
];

const DEFAULT_STATE = {
  schemaVersion: SCHEMA_VERSION,
  onboarded: false,
  profile: {
    name: "",
    sex: "",
    age: null,
    weightKg: null,
    heightCm: null,
    job: "",
    experience: "debutant",   // debutant | intermediaire | avance
    classe: "Hunter",
    benchmarks: {},           // perfs habituelles : pushups, pullups, plank, squat, kbSwing, deadHang
    nutritionGoal: "prise-muscle" // prise-muscle | recomposition | seche | maintien
  },
  goals: [],            // groupes musculaires cibles (ex: ["dos", "mobilite-genou"])
  equipment: [],        // cles materiel (kettlebell, elastique, poignees, barre-traction)
  gymEquipment: [],     // materiel de la salle (halteres, machines...) : utilise quand settings.place = "salle"
  pantry: [],           // inventaire cuisine (cles ingredients dispo)
  exoState: {},         // progression par exo : id -> {reps, work, weight, prReps, prWork, prWeight, lastRpe}
  titles: [],           // titres debloques (ids)
  activeSession: null,  // seance en cours (mise en pause) : { session, index, savedAt }
  settings: { sound: true, vibration: true, autoBackup: true, showImages: true, hiddenExo: {}, kettlebellOnly: false, kbWeights: [8, 12, 16], zones: [], prices: {}, place: "maison", gymName: "" }, // place : ou se fait la seance (maison | salle) ; gymName : nom libre de la salle // prices : prix des courses corriges (cle produit -> euros) ; chrono + backup + visuels + muscu (kettlebellOnly : ne generer que des exos kettlebell ; kbWeights : paliers de charge possedes)
  stats: { force: 5, mobilite: 5, endurance: 5, core: 5, discipline: 5 },
  xp: 0,
  energy: 100,          // 0-100, recuperation simulee
  history: [],          // seances faites (muscu ET runs, voir type)
  running: {            // course a pied : objectif + plan d'entrainement genere localement
    goal: null,         // "5k" | "10k" | "semi" | "marathon"
    raceDate: null,     // date cible ISO (optionnel)
    questionnaire: null,// { level, weeklyKm, longestKm } si pas assez de runs pour estimer
    plan: null,         // plan genere (running.js) - stocke pour rester dispo hors-ligne
    planGeneratedAt: null
  },
  strava: {             // connexion Strava (app API personnelle de l'utilisateur)
    clientId: "", clientSecret: "",           // saisis dans Profil ; stockes localement uniquement
    accessToken: null, refreshToken: null, expiresAt: 0, // epoch secondes (format Strava)
    athleteName: null,
    lastSyncAt: null, lastSyncError: null,
    autoSync: true
  },
  body: {               // objectif corps : pesees + objectif poids / % de gras (voir body.js)
    entries: [],        // [{date, weightKg, fatPct, muscleKg}] tri recent -> ancien
    goal: null,         // {label, weightKg, fatPct, date}
    adjust: null        // ajustement calories applique : {phase, kcal, at}
  },
  meals: [],            // journal des repas : [{id, date, name, kcal, protein, carbs, fat, source}] recent -> ancien
  activities: [],       // sport en plus du programme : [{id, date, type, label, min, kcal}] recent -> ancien (kcal = depense nette)
  photoDir: null,       // nom du dossier choisi (info seulement, photos hors localStorage)
  lastBackupAt: null,   // derniere date d'export JSON (pour le rappel de sauvegarde)
  createdAt: null,
  updatedAt: null
};

let state = null;

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY) || localStorage.getItem(LEGACY_KEY); // reprise V1/V2/V3
    if (raw) {
      state = mergeDefaults(JSON.parse(raw));
      if (!localStorage.getItem(KEY)) saveState(); // fige la copie V4 des le premier chargement
    } else {
      state = structuredClone(DEFAULT_STATE);
      state.createdAt = new Date().toISOString();
    }
  } catch (e) {
    console.error("Etat illisible, reinitialisation:", e);
    state = structuredClone(DEFAULT_STATE);
  }
  return state;
}

// ---------- Assainissement de la sauvegarde (import ET chargement normal) ----------
// Une seule porte d'entree : tout ce qui vient du disque passe par ici. Sans ca, une sauvegarde
// bricolee, ecrite par une ancienne version ou abimee produit soit un ECRAN BLANC (une entree
// d'historique malformee casse recomputeDerived), soit pire : un historique NON TRIE, qui eteint
// silencieusement trainingLoad (break a 28 j) et recoveryStatus (1re occurrence) — le coach dit
// alors l'inverse de la verite, sans aucune erreur visible.
const MAX = { durationMin: 600, distanceKm: 300, reps: 1000, work: 7200, weight: 500, sets: 30, elevation: 10000, hr: 250, rpeScore: 10, xp: 1e9 };
const BENCH_MAX = { pushups: 300, pullups: 100, plank: 1800, squat: 1000, kbSwing: 500, deadHang: 900 };
const RPE_WORDS = ["facile", "correct", "dur"];

function numOr(v, max, fallback = null, min = 0) {
  const n = Number(v);
  if (v == null || v === "" || !Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}
const strOr = (v, fallback = null) => (typeof v === "string" ? v : fallback);
const strArray = v => (Array.isArray(v) ? v.filter(x => typeof x === "string") : []);

// Date lisible -> ISO ; null si illisible (une date invalide empoisonne energie et recuperation)
function isoDate(v) {
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

function sanitizeRun(r) {
  const distanceKm = numOr(r.distanceKm, MAX.distanceKm, 0.1, 0.01);
  const durationSec = numOr(r.durationSec, MAX.durationMin * 60);
  const paceMinKm = numOr(r.paceMinKm, 120);
  return {
    distanceKm, durationSec, paceMinKm,
    avgHr: numOr(r.avgHr, MAX.hr),
    elevation: numOr(r.elevation, MAX.elevation),
    kind: strOr(r.kind),
    app: strOr(r.app),
    planWeek: numOr(r.planWeek, 100),
    planDay: numOr(r.planDay, 10),
    rpeScore: numOr(r.rpeScore, MAX.rpeScore),
    pain: r.pain === "legere" || r.pain === "forte" ? r.pain : null,
    // allure aberrante (saut GPS, saisie fausse) : conservee mais ecartee des estimations
    suspect: r.suspect === true || (!!paceMinKm && (paceMinKm < 2.5 || paceMinKm > 15)),
    splits: Array.isArray(r.splits)
      ? r.splits.filter(sp => sp && Number.isFinite(Number(sp.km)) && Number.isFinite(Number(sp.t)))
                .map(sp => ({ km: Number(sp.km), t: Number(sp.t) }))
      : null
  };
}

function sanitizeEntry(h) {
  if (!h || typeof h !== "object") return null;
  const date = isoDate(h.date);
  if (!date) return null;
  const isRun = h.type === "run" && h.run && typeof h.run === "object";
  if (!isRun && !Array.isArray(h.exercises)) return null;
  const entry = {
    date,
    type: strOr(h.type, "express"),
    source: strOr(h.source, isRun ? "manual" : null),
    stravaId: h.stravaId ?? null,
    durationMin: numOr(h.durationMin, MAX.durationMin, 0),
    // elements null/malformes ecartes : bumpStatsFromSession, recoveryStatus et muscleDebt
    // les lisent sans garde et faisaient planter toute l'app
    exercises: (Array.isArray(h.exercises) ? h.exercises : [])
      .filter(e => e && typeof e === "object" && typeof e.id === "string")
      .map(e => ({
        id: e.id,
        name: strOr(e.name, e.id),
        primaryMuscle: strOr(e.primaryMuscle),
        sets: numOr(e.sets, MAX.sets, 1, 1),
        type: strOr(e.type),
        actualReps: numOr(e.actualReps, MAX.reps),
        actualWork: numOr(e.actualWork, MAX.work),
        weight: numOr(e.weight, MAX.weight),
        // kb : kettlebell ; gym : machine/halteres/barre ; lest : poids ajoute au poids du corps
        load: ["kb", "gym", "lest"].includes(e.load) ? e.load : null,
        rpe: RPE_WORDS.includes(e.rpe) ? e.rpe : null
      }))
  };
  if (["A", "B", "C"].includes(h.program)) entry.program = h.program;
  if (h.pain && typeof h.pain === "object") {
    const pain = {};
    for (const z of ["epaule", "genou"]) {
      const v = numOr(h.pain[z], 10);
      if (v != null) pain[z] = v;
    }
    if (Object.keys(pain).length) entry.pain = pain;
  }
  if (isRun) entry.run = sanitizeRun(h.run);
  return entry;
}

function sanitizeBodyEntry(e) {
  if (!e || typeof e !== "object") return null;
  const date = isoDate(e.date);
  const weightKg = numOr(e.weightKg, 400);
  if (!date || !weightKg || weightKg < 20) return null;
  const fat = Number(e.fatPct); // hors 2-70 % = saisie fausse : on l'ecarte plutot que de la borner
  return { date, weightKg, fatPct: e.fatPct != null && fat >= 2 && fat <= 70 ? fat : null, muscleKg: numOr(e.muscleKg, 300) };
}

function sanitizeBodyGoal(g) {
  if (!g || typeof g !== "object") return null;
  const weightKg = numOr(g.weightKg, 400), fatPct = numOr(g.fatPct, 70);
  if (!weightKg || weightKg < 30 || !fatPct || fatPct < 3) return null;
  return { label: strOr(g.label, "").slice(0, 60), weightKg, fatPct, date: g.date ? isoDate(g.date) : null };
}

function sanitizeBody(b) {
  const out = { entries: [], goal: null, adjust: null };
  if (!b || typeof b !== "object") return out;
  out.entries = (Array.isArray(b.entries) ? b.entries : []).map(sanitizeBodyEntry).filter(Boolean)
    .sort((x, y) => y.date.localeCompare(x.date));
  out.goal = sanitizeBodyGoal(b.goal);
  const a = b.adjust;
  if (a && (a.phase === "prise" || a.phase === "seche")) {
    out.adjust = { phase: a.phase, kcal: numOr(a.kcal, 600, 0, -600), at: isoDate(a.at) };
  }
  return out;
}

const MEAL_SOURCES = ["recette", "frigo", "menu", "libre"];
const MEALS_MAX = 600; // ~90 jours a 6 entrees par jour
function sanitizeMeal(m) {
  if (!m || typeof m !== "object") return null;
  const date = isoDate(m.date);
  const name = strOr(m.name, "").trim().slice(0, 80);
  const kcal = numOr(m.kcal, 5000);
  if (!date || !name || kcal == null) return null;
  const carbs = numOr(m.carbs, 1000), fat = numOr(m.fat, 500);
  return {
    id: strOr(m.id, "").slice(0, 40) || date,
    date, name, kcal: Math.round(kcal),
    protein: Math.round(numOr(m.protein, 400, 0)),
    carbs: carbs == null ? null : Math.round(carbs),
    fat: fat == null ? null : Math.round(fat),
    source: MEAL_SOURCES.includes(m.source) ? m.source : "libre"
  };
}

const ACTIVITIES_MAX = 400;
function sanitizeActivity(a) {
  if (!a || typeof a !== "object") return null;
  const date = isoDate(a.date);
  const type = strOr(a.type, "");
  const min = numOr(a.min, 600);
  if (!date || !/^[a-z-]{2,30}$/.test(type) || min == null || min < 1) return null;
  return {
    id: strOr(a.id, "").slice(0, 40) || date,
    date, type,
    label: strOr(a.label, type).trim().slice(0, 60) || type,
    min: Math.round(min),
    kcal: Math.round(numOr(a.kcal, 3000, 0))
  };
}

function sanitizeExoState(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const id of Object.keys(raw)) {
    if (id === "__proto__" || id === "constructor") continue;
    const st = raw[id];
    if (!st || typeof st !== "object") continue;
    out[id] = {
      reps: numOr(st.reps, MAX.reps), work: numOr(st.work, MAX.work), weight: numOr(st.weight, MAX.weight),
      prReps: numOr(st.prReps, MAX.reps), prWork: numOr(st.prWork, MAX.work), prWeight: numOr(st.prWeight, MAX.weight),
      lastRpe: RPE_WORDS.includes(st.lastRpe) ? st.lastRpe : null
    };
  }
  return out;
}

// Copie par LISTE BLANCHE : un JSON hostile ("__proto__", cles inconnues) n'atteint jamais l'etat.
function mergeDefaults(saved) {
  const s = structuredClone(DEFAULT_STATE);
  if (!saved || typeof saved !== "object") return s;
  s.schemaVersion = SCHEMA_VERSION;
  s.onboarded = saved.onboarded === true;
  s.profile = Object.assign({}, DEFAULT_STATE.profile, saved.profile && typeof saved.profile === "object" ? saved.profile : {});
  s.profile.benchmarks = {};
  const bm = (saved.profile && saved.profile.benchmarks) || {};
  for (const k of Object.keys(BENCH_MAX)) {
    const v = numOr(bm[k], BENCH_MAX[k]);
    if (v != null) s.profile.benchmarks[k] = Math.round(v);
  }
  s.profile.age = numOr(s.profile.age, 120);
  s.profile.weightKg = numOr(s.profile.weightKg, 400);
  s.profile.heightCm = numOr(s.profile.heightCm, 260);
  s.goals = strArray(saved.goals);
  s.equipment = strArray(saved.equipment);
  s.gymEquipment = strArray(saved.gymEquipment);
  s.pantry = strArray(saved.pantry);
  s.titles = strArray(saved.titles);
  s.stats = Object.assign({}, DEFAULT_STATE.stats, saved.stats && typeof saved.stats === "object" ? saved.stats : {});
  for (const k of Object.keys(s.stats)) s.stats[k] = numOr(s.stats[k], 99, 5);
  s.exoState = sanitizeExoState(saved.exoState);
  s.settings = Object.assign({}, DEFAULT_STATE.settings, saved.settings && typeof saved.settings === "object" ? saved.settings : {});
  s.settings.hiddenExo = (s.settings.hiddenExo && typeof s.settings.hiddenExo === "object") ? s.settings.hiddenExo : {};
  s.settings.kbWeights = Array.isArray(s.settings.kbWeights)
    ? s.settings.kbWeights.map(w => numOr(w, MAX.weight)).filter(w => w > 0).sort((a, b) => a - b)
    : DEFAULT_STATE.settings.kbWeights.slice();
  s.settings.zones = strArray(s.settings.zones).filter(z => z === "epaule" || z === "genou");
  s.settings.place = s.settings.place === "salle" ? "salle" : "maison";
  s.settings.gymName = strOr(s.settings.gymName, "").trim().slice(0, 40);
  const rawPrices = s.settings.prices && typeof s.settings.prices === "object" ? s.settings.prices : {};
  s.settings.prices = {};
  for (const k of Object.keys(rawPrices)) {
    if (!/^[a-z-]{2,30}$/.test(k)) continue;
    const v = numOr(rawPrices[k], 500);
    if (v != null) s.settings.prices[k] = Math.round(v * 100) / 100;
  }
  s.running = Object.assign({}, DEFAULT_STATE.running, saved.running && typeof saved.running === "object" ? saved.running : {});
  s.strava = Object.assign({}, DEFAULT_STATE.strava, saved.strava && typeof saved.strava === "object" ? saved.strava : {});
  s.activeSession = saved.activeSession && typeof saved.activeSession === "object" ? saved.activeSession : null;
  s.body = sanitizeBody(saved.body);
  s.meals = (Array.isArray(saved.meals) ? saved.meals : []).map(sanitizeMeal).filter(Boolean)
    .sort((x, y) => y.date.localeCompare(x.date)).slice(0, MEALS_MAX);
  s.activities = (Array.isArray(saved.activities) ? saved.activities : []).map(sanitizeActivity).filter(Boolean)
    .sort((x, y) => y.date.localeCompare(x.date)).slice(0, ACTIVITIES_MAX);
  s.photoDir = strOr(saved.photoDir);
  s.lastBackupAt = isoDate(saved.lastBackupAt);
  s.createdAt = isoDate(saved.createdAt) || new Date().toISOString();
  s.updatedAt = isoDate(saved.updatedAt);
  s.xp = numOr(saved.xp, MAX.xp, 0);
  s.energy = numOr(saved.energy, 100, 100);
  // Historique : entrees assainies puis TRIEES du plus recent au plus ancien (invariant dont
  // dependent trainingLoad, recoveryStatus, painStatus, adaptPlan et bestKnownPace)
  s.history = (Array.isArray(saved.history) ? saved.history : [])
    .map(sanitizeEntry)
    .filter(Boolean)
    .sort((a, b) => new Date(b.date) - new Date(a.date));
  return s;
}

export function getSettings() { return getState().settings; }

// Materiel disponible pour la seance du jour : celui de la salle ou celui de la maison
export function activeEquipment() {
  const s = getState();
  return s.settings.place === "salle" ? s.gymEquipment : s.equipment;
}

// Cran de charge suivant a la salle : ~5 % arrondi au cran usuel (2 kg sous 40 kg, sinon 2,5 kg)
export function gymStep(weight) {
  if (!(weight > 0)) return 2;
  if (weight < 40) return 2;
  return Math.max(2.5, Math.round(weight * 0.05 / 2.5) * 2.5);
}
export function setSetting(key, value) { const s = getState(); s.settings[key] = value; saveState(); }

export function getExoState(id) {
  const s = getState();
  return s.exoState[id] || null;
}

// ---------- Seance en cours (pause / reprise) ----------
export function setActiveSession(data) { const s = getState(); s.activeSession = data; saveState(); }
export function getActiveSession() { return getState().activeSession; }
export function clearActiveSession() { const s = getState(); s.activeSession = null; saveState(); }

// Heures de recuperation de base par groupe (gros polyarticulaires recuperent plus lentement)
const RECOVERY_BASE = {
  dos: 48, lombaires: 48, jambes: 48, fessiers: 48, pectoraux: 48,
  epaules: 36, bras: 36, obliques: 30,
  abdos: 24, core: 24,
  "mobilite-genou": 12, "mobilite-hanche": 12, cardio: 18
};

export function getState() {
  if (!state) loadState();
  return state;
}

// Handler appele si l'ecriture localStorage echoue (stockage plein / indisponible).
// Branche par l'UI (screens.js) pour alerter l'utilisateur sans coupler store -> screens.
let onSaveError = null;
export function setSaveErrorHandler(fn) { onSaveError = fn; }

export function saveState() {
  state.updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    // QuotaExceededError (mobile, navigation privee) ou stockage desactive :
    // la seance reste en memoire mais n'est pas persistee. On previent l'utilisateur.
    console.error("Echec de sauvegarde (stockage plein ou indisponible) :", e);
    if (onSaveError) onSaveError(e);
    return false;
  }
}

// ---------- Niveau / rang ----------
export function levelFromXp(xp) {
  // courbe simple : niveau n demande 100 * n XP cumule croissant.
  // Fonction TOTALE : une XP non finie (saisie 1e400 -> Infinity) faisait tourner la boucle
  // a l'infini et gelait l'app entiere, sans message.
  if (!Number.isFinite(xp) || xp <= 0) return { level: 1, intoLevel: 0, forNext: 100 };
  let lvl = 1, need = 100, acc = 0;
  while (xp >= acc + need && lvl < 1000) { acc += need; lvl++; need = 100 + (lvl - 1) * 60; }
  return { level: lvl, intoLevel: xp - acc, forNext: need };
}

export function rankFromLevel(level) {
  let r = "E";
  for (const t of RANKS) if (level >= t.min) r = t.rank;
  return r;
}

export function progress() {
  const s = getState();
  const lv = levelFromXp(s.xp);
  return {
    xp: s.xp,
    level: lv.level,
    intoLevel: lv.intoLevel,
    forNext: lv.forNext,
    rank: rankFromLevel(lv.level)
  };
}

// ---------- Rang base sur la PERFORMANCE REELLE (standards de force reconnus) ----------
export const RANK_LETTERS = ["E", "D", "C", "B", "A", "S"];

// Seuils par mouvement (homme, references Strength Level / Legion). Index = palier 0..5.
const RANK_THRESHOLDS = {
  pullups: [0, 2, 6, 13, 23, 32],   // tractions strictes
  pushups: [0, 10, 20, 40, 55, 75],
  plank: [0, 30, 60, 120, 180, 300], // secondes
  squat: [0, 25, 40, 60, 90, 120]    // squats poids du corps
};

function tierFor(metric, value) {
  const t = RANK_THRESHOLDS[metric];
  let tier = 0;
  for (let i = 0; i < t.length; i++) if (value >= t[i]) tier = i;
  return tier;
}

// Meilleure valeur connue d'un mouvement : max du benchmark d'onboarding et du record reel
function bestMetrics() {
  const s = getState();
  const bm = s.profile.benchmarks || {};
  const xs = s.exoState || {};
  const pr = (id, field) => (xs[id] && xs[id][field]) || 0;
  return {
    pullups: Math.max(bm.pullups || 0, pr("pull-up", "prReps")),          // strictes uniquement (assistee exclue)
    pushups: Math.max(bm.pushups || 0, pr("push-up", "prReps")),
    plank: Math.max(bm.plank || 0, pr("plank", "prWork"), pr("hollow-hold", "prWork")),
    // squats au POIDS DU CORPS : le goblet squat est leste, ses reps ne se comparent pas
    // a ce bareme (elles dependent de la kettlebell utilisee)
    squat: bm.squat || 0
  };
}

// Rang global = moyenne des paliers sur les QUATRE mouvements du bareme. Un mouvement non
// renseigne compte comme palier 0 : sinon une seule valeur saisie (ex. gainage 300 s) suffisait
// a decrocher le rang S, ce qui vidait le rang de son sens.
export function performanceRank() {
  const m = bestMetrics();
  const keys = Object.keys(RANK_THRESHOLDS);
  const tiers = {};
  let sum = 0;
  for (const k of keys) { tiers[k] = tierFor(k, m[k] || 0); sum += tiers[k]; }
  const index = Math.max(0, Math.min(RANK_LETTERS.length - 1, Math.round(sum / keys.length)));
  return { rank: RANK_LETTERS[index], index, detail: m, tiers };
}

// ---------- Serie (streak) de jours consecutifs ----------
export function currentStreak() {
  const s = getState();
  if (!s.history.length) return 0;
  const days = new Set(s.history.map(h => new Date(h.date).toDateString()));
  let streak = 0;
  const d = new Date();
  // tolere : si pas d'entrainement aujourd'hui, on part d'hier
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
  while (days.has(d.toDateString())) { streak++; d.setDate(d.getDate() - 1); }
  return streak;
}

// ---------- Titres meritables ----------
// condition(ctx) ou ctx = { metrics, rankIndex, totalSessions, streak }
export const TITLES = [
  { id: "dos-acier", label: "Dos d'Acier", xp: 150, cond: c => c.metrics.pullups >= 10, hint: "10 tractions strictes" },
  { id: "noyau-fer", label: "Noyau de Fer", xp: 120, cond: c => c.metrics.plank >= 120, hint: "2 min de gainage" },
  { id: "forge-pecto", label: "Forge Pectorale", xp: 120, cond: c => c.metrics.pushups >= 40, hint: "40 pompes" },
  { id: "jambes-titan", label: "Jambes de Titan", xp: 120, cond: c => c.metrics.squat >= 60, hint: "60 squats" },
  { id: "discipline", label: "Discipline", xp: 100, cond: c => c.streak >= 7, hint: "7 jours de serie" },
  { id: "inarretable", label: "Inarretable", xp: 250, cond: c => c.streak >= 30, hint: "30 jours de serie" },
  { id: "acharne", label: "Le Travailleur Acharne", xp: 200, cond: c => c.totalSessions >= 50, hint: "50 quetes" },
  { id: "chasseur", label: "Chasseur Confirme", xp: 180, cond: c => c.rankIndex >= 2, hint: "Rang C atteint" },
  { id: "coureur-ombre", label: "Coureur de l'Ombre", xp: 150, cond: c => c.longestRun >= 10, hint: "10 km en une sortie" },
  { id: "marathonien", label: "Marathonien", xp: 400, cond: c => c.longestRun >= 42.1, hint: "42.2 km en une sortie" },
  { id: "explorateur", label: "Explorateur", xp: 200, cond: c => c.totalRunKm >= 100, hint: "100 km courus au total" }
];

function titleContext() {
  const s = getState();
  let totalRunKm = 0, longestRun = 0;
  for (const h of s.history) {
    if (h.type === "run" && h.run) {
      totalRunKm += h.run.distanceKm || 0;
      longestRun = Math.max(longestRun, h.run.distanceKm || 0);
    }
  }
  return {
    metrics: bestMetrics(),
    rankIndex: performanceRank().index,
    totalSessions: s.history.length,
    streak: currentStreak(),
    totalRunKm, longestRun
  };
}

export function earnedTitleIds() {
  const ctx = titleContext();
  return TITLES.filter(t => t.cond(ctx)).map(t => t.id);
}

export function titleById(id) { return TITLES.find(t => t.id === id); }

// Titre "actif" affiche sur le statut : le dernier debloque, par ordre du catalogue
export function activeTitle() {
  const s = getState();
  const earned = TITLES.filter(t => s.titles.includes(t.id));
  return earned.length ? earned[earned.length - 1] : null;
}

// Instantane de l'etat de jeu pour detecter les evenements (rang up, titres, niveau, streak)
function deriveSnapshot() {
  const p = progress();
  // titres = ceux REELLEMENT acquis (etat, cliquet) et non recalcules : sinon perdre une serie
  // revoquait le titre et son XP, puis la pop-up "NOUVEAU TITRE" revenait a chaque re-franchissement
  return {
    xp: p.xp, level: p.level,
    rankIndex: performanceRank().index, rank: performanceRank().rank,
    titles: getState().titles.slice(), streak: currentStreak()
  };
}

// ---------- Enregistrer une seance ----------
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));

// Exos kettlebell ou le gilet leste ajoute une vraie charge (bas du corps, debout)
const VEST_OK = new Set(["kb-goblet-squat", "box-squat", "bulgarian-split-squat", "kb-lunge",
  "kb-rdl", "kb-sl-rdl", "kb-deadlift", "kb-swing"]);

// Applique la surcharge progressive d'une seance a un etat exoState (mute exoState).
// Fonction pure et partagee : utilisee a l'enregistrement ET au recalcul depuis l'historique.
// Retour : { prs, changes, xp } pour cette seance.
function progressEntry(exoState, entry) {
  const prs = [];
  const changes = [];
  const exercises = Array.isArray(entry.exercises) ? entry.exercises : [];
  for (const e of exercises) {
    if (!e || !e.id || !e.rpe) continue; // exo invalide ou non logge (echauffement)
    const st = Object.assign({}, exoState[e.id] || {});

    // Exercice charge (machine, halteres, barre, kettlebell) : le record est la charge la plus lourde,
    // avec les reps faites. Les reps a vide restent suivies (benchmarks) mais ne font pas un record.
    const loaded = e.weight > 0 && (e.load === "gym" || e.load === "kb");
    if (loaded && e.weight > (st.prWeight || 0)) {
      prs.push({ name: e.name, label: `${e.weight} kg x ${e.actualReps ?? "?"}` });
    }
    if (e.actualReps != null && e.actualReps > (st.prReps || 0)) {
      st.prReps = e.actualReps;
      if (!loaded) prs.push({ name: e.name, label: e.actualReps + " reps" });
    }
    if (e.actualWork != null && e.actualWork > (st.prWork || 0)) {
      st.prWork = e.actualWork; prs.push({ name: e.name, label: e.actualWork + "s" });
    }
    if (e.weight != null && e.weight > (st.prWeight || 0)) st.prWeight = e.weight;

    if (e.type === "reps") {
      const base = e.actualReps != null ? e.actualReps : (st.reps || 10);
      const prev = st.reps || base;
      let next = e.rpe === "facile" ? base + 2 : e.rpe === "correct" ? base + 1 : base;
      next = clampN(next, 5, 40);
      st.reps = next;
      if (e.load === "lest" && !e.weight) delete st.weight; // lest retire (champ vide ou 0)
      else if (e.weight != null) st.weight = e.weight;
      const kbLoad = e.weight != null && (e.load === "kb" || e.load == null);
      const tiers = (getState().settings.kbWeights || []).slice().sort((a, b) => a - b);
      const idx = kbLoad ? tiers.indexOf(e.weight) : -1;
      const nextW = idx >= 0 && idx < tiers.length - 1 ? tiers[idx + 1] : null;
      const gymTop = e.load === "gym" && e.weight != null &&
        ((e.rpe === "facile" && base >= 10) || (e.rpe === "correct" && base >= 12));
      if (e.load === "gym" && e.weight != null && (gymTop || next > 12)) {
        // Salle : double progression. Haut de la fourchette (12 reps, ou 10 avec de la marge) =
        // on monte la charge d'un cran et on repart a 8 reps ; sinon on reste sous 12 reps.
        if (gymTop) {
          const up = Math.round((e.weight + gymStep(e.weight)) * 10) / 10;
          st.weight = up; st.reps = 8;
          changes.push({ name: e.name, note: `passe a ${up} kg (ou le cran le plus proche), 8 reps` });
        } else {
          st.reps = 12;
          if (prev !== 12) changes.push({ name: e.name, from: prev, to: 12, unit: "reps" });
        }
      } else if (kbLoad && e.rpe === "facile" && next >= 18 && nextW) {
        // Suggere le PROCHAIN poids reellement possede (settings.kbWeights, ex. [8,12,16]) plutot
        // qu'un "cran superieur" abstrait — l'utilisateur sait quelle kettlebell prendre.
        st.reps = 8; // base raisonnable sur la NOUVELLE charge
        st.weight = nextW;
        changes.push({ name: e.name, note: `passe au ${nextW} kg` });
      } else if (kbLoad && e.rpe === "facile" && next >= 18) {
        // Plus lourde kettlebell possedee : remettre les reps a 8 creait une dent de scie sans fin
        // (8,10,12,14,16,8...) donc un gain NUL. On garde les reps et on ajoute de la difficulte :
        // gilet leste pour le bas du corps, sinon tempo lent.
        const vest = VEST_OK.has(e.id) && getState().equipment.includes("gilet");
        changes.push({ name: e.name, from: prev, to: next, unit: "reps",
          note: vest
            ? "charge max atteinte : garde la kettlebell et ajoute le gilet leste ; deja porte ? descente en 3 s"
            : "charge max atteinte : ralentis la descente (3 s) ou reduis le repos de 15 s ; une kettlebell plus lourde relancera la progression" });
      } else if (e.weight == null && e.rpe === "facile" && next >= 20 && getState().equipment.includes("gilet")) {
        changes.push({ name: e.name, from: prev, to: next, unit: "reps",
          note: "facile : essaie avec le gilet leste (seulement si aucune zone n'est douloureuse)" });
      } else if (next !== prev) {
        changes.push({ name: e.name, from: prev, to: next, unit: "reps" });
      } else if (e.rpe === "facile" && next >= 40) {
        changes.push({ name: e.name, note: "plafond de reps atteint : passe a une variante plus dure, ajoute du lest ou ralentis le tempo" });
      }
    } else if ((e.type === "isometric" || e.type === "interval") && (e.actualWork || 0) > 120) {
      st.work = e.actualWork; // cardio sur machine (escalier...) : on garde la duree faite, pas de palier de 2 min
    } else if (e.type === "isometric" || e.type === "interval") {
      const base = e.actualWork != null ? e.actualWork : (st.work || 30);
      const prev = st.work || base;
      let next = e.rpe === "facile" ? base + 5 : e.rpe === "correct" ? base + 3 : base;
      next = clampN(next, 15, 120);
      st.work = next;
      if (next !== prev) changes.push({ name: e.name, from: prev, to: next, unit: "s" });
      else if (e.rpe === "facile" && next >= 120) {
        changes.push({ name: e.name, note: "plafond de 2 min atteint : passe a une variante plus dure (lest, appui reduit)" });
      }
    }
    st.lastRpe = e.rpe;
    exoState[e.id] = st;
  }
  // plusieurs lignes de charge sur un meme exo : un seul record (le dernier, donc le plus lourd)
  const prsOne = prs.filter((pr, i) => !prs.slice(i + 1).some(q => q.name === pr.name));
  const totalSets = exercises.reduce((a, e) => a + (e.sets || 1), 0);
  const xp = 40 + totalSets * 12 + Math.round((entry.durationMin || 0) * 2) + prsOne.length * 25;
  return { prs: prsOne, changes, xp };
}

// XP d'un run : base + distance + duree + bonus PR d'allure (meilleure allure connue sur >= 3 km).
// bestPace = meilleure allure (min/km) des runs anterieurs, ou null.
function runXp(entry, bestPace) {
  const r = entry.run || {};
  let xp = 30 + Math.round((r.distanceKm || 0) * 12) + Math.round((entry.durationMin || 0) * 1.5);
  if ((r.distanceKm || 0) >= 3 && r.paceMinKm && bestPace != null && r.paceMinKm < bestPace) xp += 20;
  return xp;
}

// Recalcule TOUT l'etat derive (xp, stats, exoState) a partir de l'historique.
// Source de verite unique : permet d'editer/supprimer une seance passee sans incoherence.
export function recomputeDerived() {
  const s = getState();
  s.stats = { force: 5, mobilite: 5, endurance: 5, core: 5, discipline: 5 };
  s.xp = 0;
  s.exoState = {};
  let bestPace = null; // meilleure allure connue (runs >= 3 km), pour le bonus PR
  const chrono = [...s.history].reverse(); // du plus ancien au plus recent
  for (const entry of chrono) {
    if (entry.type === "run") {
      s.xp += runXp(entry, bestPace);
      s.stats.endurance = Math.min(99, Math.round((s.stats.endurance + 0.7) * 10) / 10);
      const r = entry.run || {};
      if ((r.distanceKm || 0) >= 3 && r.paceMinKm && (bestPace == null || r.paceMinKm < bestPace)) bestPace = r.paceMinKm;
    } else {
      const r = progressEntry(s.exoState, entry);
      s.xp += r.xp;
      bumpStatsFromSession(s, entry);
    }
    s.stats.discipline = Math.min(99, s.stats.discipline + 1);
  }
  // Titres : CLIQUET. Une fois merite, un titre reste acquis (et son bonus XP avec lui) —
  // perdre une serie de jours ne doit pas retirer un titre deja gagne.
  s.titles = [...new Set([...s.titles, ...earnedTitleIds()])];
  s.xp += s.titles.reduce((a, id) => a + ((titleById(id) || {}).xp || 0), 0);
  saveState();
}

function buildEvents(before, after) {
  const ev = [];
  if (after.level > before.level) ev.push({ type: "level", level: after.level });
  if (after.rankIndex > before.rankIndex) ev.push({ type: "rank", from: before.rank, to: after.rank });
  for (const id of after.titles.filter(t => !before.titles.includes(t))) {
    const t = titleById(id);
    if (t) ev.push({ type: "title", label: t.label, hint: t.hint, xp: t.xp });
  }
  for (const m of [7, 14, 30, 60, 100]) {
    if (before.streak < m && after.streak >= m) ev.push({ type: "streak", days: m });
  }
  return ev;
}

// Passe par le meme assainisseur que le chargement : bornes et nettoyage appliques A LA SOURCE
// (une duree "1e400" saisie a la main donnait une XP infinie, donc un niveau qui ne convergeait pas)
// session.date (facultatif) : seance notee apres coup ; jamais dans le futur
function normalizeEntry(session) {
  const now = Date.now();
  const t = session.date ? new Date(session.date).getTime() : NaN;
  return sanitizeEntry({
    date: new Date(Number.isFinite(t) && t < now ? t : now).toISOString(),
    type: session.type || "express",
    durationMin: session.durationMin,
    program: session.program,
    pain: session.pain,
    exercises: Array.isArray(session.exercises) ? session.exercises : []
  });
}

/*
 recordSession(session) -> { gained, leveledUp, before, after, prs, changes }
 Ajoute la seance puis recalcule l'etat derive (deterministe).
*/
export function recordSession(session) {
  const s = getState();
  recomputeDerived();                 // coherence avec l'historique existant
  const before = deriveSnapshot();

  const entry = normalizeEntry(session);
  s.history.unshift(entry); // historique complet conserve (plus de troncature a 500 = perte de donnees)
  // seance notee apres coup : remise a sa place chronologique (recent -> ancien), comme l'import Strava
  if (s.history[1] && new Date(s.history[1].date) > new Date(entry.date)) s.history.sort((a, b) => new Date(b.date) - new Date(a.date));

  // prs/changes propres a CETTE seance : on rejoue l'historique anterieur pour obtenir l'etat juste avant
  const prevState = {};
  const older = s.history.slice(s.history.indexOf(entry) + 1).reverse(); // ancien -> recent, seances anterieures seulement
  for (const en of older) progressEntry(prevState, en);
  const { prs, changes } = progressEntry(prevState, entry);

  recomputeDerived();
  s.energy = currentEnergy();
  saveState();

  const after = deriveSnapshot();
  const events = buildEvents(before, after);
  return {
    gained: after.xp - before.xp,
    leveledUp: after.level > before.level,
    before, after, prs, changes, events
  };
}

// ---------- Editer / reinitialiser des perfs passees ----------
// updateSessionPerfs(index, exercises) : remplace les actuals/rpe d'une seance et recalcule tout.
export function updateSessionPerfs(index, exercises) {
  const s = getState();
  if (!s.history[index]) return;
  const ex = s.history[index].exercises;
  exercises.forEach((upd, i) => {
    if (!ex[i]) return;
    ex[i].actualReps = upd.actualReps ?? null;
    ex[i].actualWork = upd.actualWork ?? null;
    ex[i].weight = upd.weight ?? null;
    ex[i].rpe = upd.rpe ?? null;
  });
  recomputeDerived();
}

export function deleteSession(index) {
  const s = getState();
  if (!s.history[index]) return;
  s.history.splice(index, 1);
  recomputeDerived();
}

// ---------- Course a pied ----------
// Normalise une entree run pour l'historique. exercises:[] OBLIGATOIRE :
// le filtre de mergeDefaults et tous les iterateurs d'historique en dependent.
function normalizeRunEntry(data) {
  // Bornes a la source : une distance ou une duree absurde (saisie, saut GPS) ne doit jamais
  // entrer dans l'historique, sinon elle contamine XP, charge et estimation de niveau.
  const distanceKm = Math.max(0.1, Math.min(MAX.distanceKm, Number(data.distanceKm) || 0));
  // durationSec (saisie h:mm:ss, chrono GPS) : allure exacte a la seconde ; durationMin reste entier
  const rawSec = Number(data.durationSec);
  const durationSec = rawSec > 0 ? Math.min(MAX.durationMin * 60, Math.round(rawSec)) : null;
  const durationMin = Math.max(1, Math.min(MAX.durationMin, Math.round(durationSec ? durationSec / 60 : Number(data.durationMin) || 0)));
  const exactMin = durationSec ? durationSec / 60 : durationMin;
  const paceMinKm = Math.round((exactMin / distanceKm) * 100) / 100;
  return {
    date: data.date || new Date().toISOString(),
    type: "run",
    source: data.source || "manual",
    stravaId: data.stravaId ?? null,
    durationMin,
    exercises: [],
    run: {
      distanceKm: Math.round(distanceKm * 100) / 100,
      paceMinKm,
      // Allure impossible (saut GPS en tunnel, distance ou duree fausse) : l'entree est conservee
      // mais ecartee des estimations de niveau, qui sinon generent des allures cibles negatives.
      suspect: paceMinKm < 2.5 || paceMinKm > 15,
      durationSec,
      app: data.app ?? null,            // saisie manuelle : appli/outil d'origine (autre-appli, chrono...)
      avgHr: data.avgHr ?? null,
      elevation: data.elevation ?? null,
      kind: data.kind || null,
      planWeek: data.planWeek ?? null,
      planDay: data.planDay ?? null,
      rpeScore: data.rpeScore ?? null,  // effort ressenti 1-10 (charge unifiee Foster)
      pain: data.pain ?? null,          // douleur tibias/genoux : null | "legere" | "forte"
      splits: Array.isArray(data.splits) ? data.splits : null // [{km,t}] horodatage par km (GPS live uniquement), pour l'analyse negative split
    }
  };
}

// Meilleure allure connue sur les runs >= 3 km (pour detecter un PR d'allure)
function bestKnownPace(history, exceptFirst) {
  let best = null;
  const list = exceptFirst ? history.slice(1) : history;
  for (const h of list) {
    if (h.type !== "run" || !h.run) continue;
    if ((h.run.distanceKm || 0) >= 3 && h.run.paceMinKm && (best == null || h.run.paceMinKm < best)) best = h.run.paceMinKm;
  }
  return best;
}

/*
 recordRun(data) -> { gained, events, isPacePr, entry }
 data = { distanceKm, durationMin, avgHr?, elevation?, kind?, date?, source?, stravaId? }
*/
export function recordRun(data) {
  const s = getState();
  recomputeDerived();
  const before = deriveSnapshot();

  const entry = normalizeRunEntry(data);
  // Insertion a sa place chronologique (course saisie apres coup = date passee) : l'historique doit
  // rester trie recent -> ancien (trainingLoad, painStatus, adaptPlan en dependent)
  const t = new Date(entry.date).getTime();
  const pos = s.history.findIndex(h => new Date(h.date).getTime() <= t);
  s.history.splice(pos === -1 ? s.history.length : pos, 0, entry);

  const prevBest = bestKnownPace(s.history.filter(h => h !== entry));
  const isPacePr = (entry.run.distanceKm >= 3) && prevBest != null && entry.run.paceMinKm < prevBest;

  recomputeDerived();
  s.energy = currentEnergy();
  const planAdapted = adaptActivePlan();
  saveState();

  const after = deriveSnapshot();
  return { gained: after.xp - before.xp, events: buildEvents(before, after), isPacePr, entry, planAdapted };
}

// Recalage auto du plan course apres CHAQUE nouvelle course (GPS live, saisie manuelle, Strava).
// Avant la V4 seul le sync Strava le declenchait. Retourne le message d'adaptation ou null.
function adaptActivePlan() {
  const s = getState();
  if (!s.running.plan) return null;
  const adapted = adaptPlan(s.running.plan, getRuns(), s.running.raceDate);
  if (!adapted) return null;
  s.running.plan = adapted;
  s.running.planGeneratedAt = adapted.generatedAt;
  return adapted.lastAdaptation ? adapted.lastAdaptation.message : null;
}

// Cherche une course locale (saisie manuelle ou GPS en direct, jamais encore liee a Strava)
// qui correspond probablement a la meme sortie qu'une activite Strava entrante : distance proche
// (+-20%) et date locale (= heure d'ENREGISTREMENT, donc apres l'arrivee) plausible par rapport
// au depart Strava (start_date + duree + marge de saisie). Evite le doublon "meme course, 2 sources".
function findLocalDuplicate(history, stravaData) {
  const startMs = new Date(stravaData.date).getTime();
  const windowEndMs = startMs + Math.max(stravaData.durationMin, 1) * 60000 + 3 * 3600000; // marge large : arret tardif du chrono, saisie differee
  return history.find(h => {
    if (h.type !== "run" || !h.run || h.stravaId != null) return false;
    const t = new Date(h.date).getTime();
    if (t < startMs - 3600000 || t > windowEndMs) return false; // -1h : saisie manuelle datee a l'heure de depart (arrondie)
    const ratio = h.run.distanceKm / stravaData.distanceKm;
    return ratio > 0.8 && ratio < 1.2;
  });
}

/*
 insertRuns(list) -> { added, skipped, merged }
 Batch (sync Strava) : dedoublonne par stravaId ; une activite Strava qui correspond a une course
 deja enregistree localement (meme app, saisie manuelle ou GPS en direct) est FUSIONNEE dans
 l'entree existante (garde rpe/douleur/type saisis a la main, adopte la distance/duree/FC/D+ Strava,
 plus precis via GPS dedie) au lieu de creer un doublon. Insere trie par date, UN SEUL recompute.
 Pas d'events systeme par run (evite le spam) — l'appelant affiche un recap.
*/
export function insertRuns(list) {
  const s = getState();
  const known = new Set(s.history.filter(h => h.stravaId != null).map(h => h.stravaId));
  let added = 0, skipped = 0, merged = 0;
  for (const data of (list || [])) {
    if (data.stravaId != null && known.has(data.stravaId)) { skipped++; continue; }
    const dup = findLocalDuplicate(s.history, data);
    if (dup) {
      // Distance ET duree viennent de Strava (GPS dedie, plus precis) : melanger la duree locale
      // arrondie a la minute avec la distance Strava donnait une allure qui ne correspondait
      // ni a la duree ni aux splits de l'entree.
      const sec = Math.round(Number(data.durationSec) > 0 ? Number(data.durationSec) : (data.durationMin || dup.durationMin) * 60);
      dup.stravaId = data.stravaId;
      dup.run.distanceKm = Math.round(data.distanceKm * 100) / 100;
      dup.run.durationSec = sec;
      dup.durationMin = Math.max(1, Math.round(sec / 60));
      dup.run.paceMinKm = Math.round((sec / 60 / data.distanceKm) * 100) / 100;
      dup.run.suspect = dup.run.paceMinKm < 2.5 || dup.run.paceMinKm > 15;
      dup.run.avgHr = data.avgHr ?? dup.run.avgHr;
      dup.run.elevation = data.elevation ?? dup.run.elevation;
      merged++;
      if (data.stravaId != null) known.add(data.stravaId);
      continue;
    }
    s.history.push(normalizeRunEntry(data));
    if (data.stravaId != null) known.add(data.stravaId);
    added++;
  }
  let planAdapted = null;
  if (added || merged) {
    s.history.sort((a, b) => new Date(b.date) - new Date(a.date)); // recent -> ancien
    recomputeDerived();
    s.energy = currentEnergy();
    planAdapted = adaptActivePlan();
  }
  saveState();
  return { added, skipped, merged, planAdapted };
}

/*
 findDuplicateRunPairs() -> [{ idxA, idxB, a, b }]
 Scan RETROACTIF de l'historique existant : detecte les paires de courses probablement
 identiques (meme logique que la fusion auto a la sync, mais appliquee a deux entrees
 DEJA enregistrees separement — le cas des doublons crees AVANT le correctif de fusion).
 idxA/idxB = index reels dans s.history (a utiliser avec deleteSession). Ne modifie rien.
*/
export function findDuplicateRunPairs() {
  const s = getState();
  const runs = s.history.map((h, idx) => ({ h, idx })).filter(x => x.h.type === "run" && x.h.run);
  const pairs = [];
  const used = new Set();
  for (let i = 0; i < runs.length; i++) {
    if (used.has(runs[i].idx)) continue;
    for (let j = i + 1; j < runs.length; j++) {
      if (used.has(runs[j].idx)) continue;
      const a = runs[i].h, b = runs[j].h;
      if (a.stravaId != null && b.stravaId != null && a.stravaId === b.stravaId) continue; // meme id = pas un doublon a fusionner, deja gere ailleurs
      const dt = Math.abs(new Date(a.date).getTime() - new Date(b.date).getTime());
      if (dt > 4 * 3600000) continue; // + de 4h d'ecart : pas la meme sortie
      const ratio = a.run.distanceKm / b.run.distanceKm;
      if (ratio < 0.8 || ratio > 1.2) continue;
      pairs.push({ idxA: runs[i].idx, idxB: runs[j].idx, a, b });
      used.add(runs[i].idx); used.add(runs[j].idx);
      break;
    }
  }
  return pairs;
}

// ---------- Journal des repas ----------
// Jour LOCAL (pas UTC) : un repas a 23h30 compte bien pour la journee en cours.
export function dayKey(d = new Date()) {
  const t = new Date(d);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

export function addMeal(data) {
  const s = getState();
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const meal = sanitizeMeal(Object.assign({ date: new Date().toISOString(), id }, data));
  if (!meal) return null;
  s.meals = [meal].concat(s.meals).sort((x, y) => y.date.localeCompare(x.date)).slice(0, MEALS_MAX);
  saveState();
  return meal;
}

export function deleteMeal(id) {
  const s = getState();
  const n = s.meals.length;
  s.meals = s.meals.filter(m => m.id !== id);
  if (s.meals.length !== n) saveState();
}

// ---------- Sport en plus du programme ----------
export function addActivity(data) {
  const s = getState();
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const act = sanitizeActivity(Object.assign({ date: new Date().toISOString(), id }, data));
  if (!act) return null;
  s.activities = [act].concat(s.activities).sort((x, y) => y.date.localeCompare(x.date)).slice(0, ACTIVITIES_MAX);
  saveState();
  return act;
}

export function deleteActivity(id) {
  const s = getState();
  const n = s.activities.length;
  s.activities = s.activities.filter(a => a.id !== id);
  if (s.activities.length !== n) saveState();
}

export function activitiesOn(key = dayKey()) {
  return getState().activities.filter(a => dayKey(a.date) === key);
}

export function activityKcalOn(key = dayKey()) {
  return activitiesOn(key).reduce((t, a) => t + a.kcal, 0);
}

// Prix corrige d'un produit (null = revenir a l'estimation)
export function setPrice(key, value) {
  const s = getState();
  if (!/^[a-z-]{2,30}$/.test(key)) return;
  const v = numOr(value, 500);
  if (v == null) delete s.settings.prices[key];
  else s.settings.prices[key] = Math.round(v * 100) / 100;
  saveState();
}

export function mealsOn(key = dayKey()) {
  return getState().meals.filter(m => dayKey(m.date) === key);
}

export function dayTotals(key = dayKey()) {
  return mealsOn(key).reduce((t, m) => ({ kcal: t.kcal + m.kcal, protein: t.protein + m.protein,
    carbs: t.carbs + (m.carbs || 0), fat: t.fat + (m.fat || 0), count: t.count + 1 }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0, count: 0 });
}

// 7 derniers jours (ancien -> aujourd'hui) avec leurs totaux
export function weekMeals(now = Date.now()) {
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i);
    const key = dayKey(d);
    out.push(Object.assign({ key, date: d }, dayTotals(key)));
  }
  return out;
}

// Repas deja notes, sans doublon de nom (le plus recent d'abord) : re-ajout en un tap
export function recentMeals(limit = 6) {
  const seen = new Set(), out = [];
  for (const m of getState().meals) {
    const k = m.name.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k); out.push(m);
    if (out.length >= limit) break;
  }
  return out;
}

// ---------- Objectif corps ----------
// Une mesure par jour (la nouvelle remplace celle du meme jour). Le poids du profil suit la
// derniere pesee : les calories de l'ecran Repas restent calees sur le poids reel.
export function addBodyEntry(data) {
  const s = getState();
  const entry = sanitizeBodyEntry(Object.assign({ date: new Date().toISOString() }, data));
  if (!entry) return false;
  const day = entry.date.slice(0, 10);
  s.body.entries = s.body.entries.filter(e => e.date.slice(0, 10) !== day).concat(entry)
    .sort((x, y) => y.date.localeCompare(x.date));
  s.profile.weightKg = s.body.entries[0].weightKg;
  saveState();
  return true;
}

export function deleteBodyEntry(index) {
  const s = getState();
  if (!s.body.entries[index]) return;
  s.body.entries.splice(index, 1);
  if (s.body.entries.length) s.profile.weightKg = s.body.entries[0].weightKg;
  saveState();
}

export function setBodyGoal(goal) {
  const s = getState();
  s.body.goal = goal ? sanitizeBodyGoal(goal) : null;
  s.body.adjust = null;
  saveState();
  return s.body.goal;
}

// kcal = null remet l'ajustement a zero ; sinon s'ajoute a l'ajustement de la meme phase
export function applyKcalAdjust(phase, kcal) {
  const s = getState();
  if (kcal == null) { s.body.adjust = null; saveState(); return; }
  const cur = s.body.adjust && s.body.adjust.phase === phase ? s.body.adjust.kcal : 0;
  s.body.adjust = { phase, kcal: Math.max(-600, Math.min(600, cur + kcal)), at: new Date().toISOString() };
  saveState();
}

/*
 bodyStatus(now) : tout ce que les ecrans Forme, Statut et Repas affichent.
 base = derniere mesure AVEC % de gras (le plan en a besoin) ; latest = derniere pesee tout court.
*/
export function bodyStatus(now = Date.now()) {
  const s = getState();
  const { entries, goal, adjust } = s.body;
  const latest = entries[0] || null;
  const withFat = entries.filter(e => e.fatPct != null);
  const base = withFat[0] || null;
  const out = { goal, entries, latest, base, plan: null, phase: null, trend: null, advice: null,
                kcalDelta: 0, adjust: 0, adjustAt: null, leanStart: null,
                heightM: s.profile.heightCm ? s.profile.heightCm / 100 : null };
  if (!goal || !base) return out;
  const weight = latest.weightKg;
  const first = withFat[withFat.length - 1];
  // Anciennete du suivi : le rythme de prise attendu baisse avec (body.leanRateAt)
  const trainedMonths = Math.max(0, (now - new Date(first.date).getTime()) / (30.44 * 86400000));
  out.plan = planToGoal({ weightKg: base.weightKg, fatPct: base.fatPct, goal,
                          experience: s.profile.experience, heightM: out.heightM, trainedMonths });
  out.phase = out.plan && out.plan.months.length ? out.plan.months[0].phase : null;
  out.trend = weightTrend(entries, now);
  out.advice = kcalAdvice(out.trend, out.phase, weight, out.plan ? out.plan.level : s.profile.experience, trainedMonths);
  if (adjust && adjust.phase === out.phase) { out.adjust = adjust.kcal; out.adjustAt = adjust.at; }
  out.kcalDelta = out.phase ? phaseKcalDelta(out.phase, weight) + out.adjust : 0;
  out.leanStart = first.weightKg * (1 - first.fatPct / 100);
  return out;
}

// Objectif nutrition impose par l'objectif corps (null si pas d'objectif actif)
export function bodyNutritionPlan() {
  const st = bodyStatus();
  if (!st.plan) return null;
  if (!st.phase) return { goal: "maintien", kcalDelta: 0, label: "Maintien (objectif atteint)" };
  return st.phase === "prise"
    ? { goal: "prise-muscle", kcalDelta: st.kcalDelta, label: "Prise de muscle (objectif corps)" }
    : { goal: "seche", kcalDelta: st.kcalDelta, label: "Seche (objectif corps)" };
}

export function getRuns() {
  return getState().history.filter(h => h.type === "run" && h.run);
}

// Saisie manuelle : course deja presente (importee de Strava ou deja saisie) ? +-4h, distance +-20%
export function findSimilarRun(data) {
  const t = new Date(data.date).getTime();
  return getRuns().find(h =>
    Math.abs(new Date(h.date).getTime() - t) <= 4 * 3600000 &&
    Math.abs(h.run.distanceKm - data.distanceKm) <= data.distanceKm * 0.2) || null;
}

// ---------- Energie / recuperation globale ----------
// Energie = 100 - fatigue residuelle. Chaque seance coute des points (muscu : min(40, duree),
// course : min(35, duree x 0.7)) qui se dissipent avec le temps (demi-vie 18h : ~85% recupere
// en 48h). Calculee a la volee depuis l'historique : remonte toute seule, jamais bloquee a 0.
const ENERGY_HALF_LIFE_H = 18;

export function currentEnergy(now = Date.now()) {
  let fatigue = 0;
  for (const h of getState().history) {
    const ageH = (now - new Date(h.date).getTime()) / 3600000;
    if (ageH < 0 || ageH > 7 * 24) continue;
    const min = h.durationMin || 0;
    const cost = h.type === "run" ? Math.min(35, Math.round(min * 0.7)) : Math.min(40, min);
    fatigue += cost * Math.pow(0.5, ageH / ENERGY_HALF_LIFE_H);
  }
  return Math.max(0, Math.min(100, Math.round(100 - fatigue)));
}

// ---------- Charge d'entrainement unifiee (methode Foster : RPE seance x minutes) ----------
// Le corps est UN systeme de recuperation : muscu et course s'additionnent.
const RPE_MAP = { facile: 3, correct: 5, dur: 8 };

// Charge d'une entree d'historique (muscu OU run), en unites arbitraires (UA)
export function sessionLoad(entry) {
  const min = entry.durationMin || 0;
  if (entry.type === "run") return Math.round((entry.run?.rpeScore || 5) * min);
  const rpes = (entry.exercises || []).filter(e => e && e.rpe).map(e => RPE_MAP[e.rpe] || 5);
  const avg = rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : 5;
  return Math.round(avg * min);
}

/*
 trainingLoad() -> { weekLoad, acute, chronic, ratio, level }
 acute = charge moyenne/jour sur 7j ; chronic = sur 28j ; ratio = acute/chronic (ACWR).
 Indicateur de PRUDENCE, pas un oracle : ratio > 1.3 = progression rapide, > 1.5 = lever le pied.
*/
export function trainingLoad() {
  const s = getState();
  const now = Date.now();
  let week = 0, month = 0;
  for (const h of s.history) {
    const age = now - new Date(h.date).getTime();
    if (age > 28 * 86400000) break; // history triee recent -> ancien
    const load = sessionLoad(h);
    month += load;
    if (age <= 7 * 86400000) week += load;
  }
  const acute = week / 7, chronic = month / 28;
  // Le ratio n'a de sens que si la charge chronique couvre vraiment ~4 semaines. Avec 5 jours
  // d'historique, chronic est divise par 28 quand meme : tout debutant recevait "STOP" des sa
  // 3e seance, donc apprenait a ignorer l'alerte — exactement l'inverse du but.
  const oldest = s.history.length ? new Date(s.history[s.history.length - 1].date).getTime() : now;
  const spanDays = (now - oldest) / 86400000;
  const ratio = (spanDays >= 21 && chronic > 10) ? Math.round((acute / chronic) * 100) / 100 : null;
  const level = ratio == null ? "info" : ratio > 1.5 ? "stop" : ratio > 1.3 ? "caution" : "ok";
  return { weekLoad: Math.round(week), acute: Math.round(acute), chronic: Math.round(chronic), ratio, level };
}

// ---------- Garde-fous course (douleur + interference muscu/course) ----------
// La douleur declaree ecrase tout : "forte" recemment ou "legere" repetee = alerte.
export function painStatus() {
  const runs = getRuns().filter(h => Date.now() - new Date(h.date).getTime() < 14 * 86400000);
  if (runs.some(h => h.run.pain === "forte" && Date.now() - new Date(h.date).getTime() < 7 * 86400000)) {
    return { level: "stop", msg: "Douleur forte signalee recemment. Coupe la course quelques jours ; si ca persiste, consulte. Le plan attendra." };
  }
  const lastTwo = runs.slice(0, 2);
  if (lastTwo.length === 2 && lastTwo.every(h => h.run.pain === "legere")) {
    return { level: "caution", msg: "Douleur legere sur tes 2 dernieres courses. Reduis la prochaine seance de ~30% et surveille." };
  }
  return null;
}

// Interference muscu <-> course : jambes lourdes et course de qualite a < 24h = les deux se sabotent.
const QUALITY_KINDS = ["tempo", "intervalles", "longue", "course"];
const LEG_MUSCLES = ["jambes", "fessiers", "lombaires"];

// Cote muscu : on s'apprete a travailler les jambes ; y a-t-il eu une course de qualite < 24h ?
export function interferenceForLegs(targets) {
  if (!targets || !targets.some(t => LEG_MUSCLES.includes(t))) return null;
  const recent = getRuns().find(h => Date.now() - new Date(h.date).getTime() < 24 * 3600000 && QUALITY_KINDS.includes(h.run.kind));
  if (!recent) return null;
  return `Course ${recent.run.kind} il y a moins de 24h : tes jambes encaissent deja. Allege la charge jambes/fessiers aujourd'hui, ou decale a demain.`;
}

// Cote course : seance de qualite prevue ; y a-t-il eu une muscu jambes lourde < 24h ?
export function interferenceForRun() {
  const s = getState();
  const recent = s.history.find(h => {
    if (h.type === "run") return false;
    if (Date.now() - new Date(h.date).getTime() > 24 * 3600000) return false;
    const legExos = (h.exercises || []).filter(e => LEG_MUSCLES.includes(e.primaryMuscle)).length;
    return legExos >= 2;
  });
  if (!recent) return null;
  return "Muscu jambes il y a moins de 24h : garde la course FACILE aujourd'hui, la qualite (tempo/intervalles) attendra demain.";
}

// Volume de course (km) par semaine calendaire ISO approx (cle = lundi de la semaine, ISO date)
export function weeklyRunVolume() {
  const out = {};
  for (const h of getRuns()) {
    const d = new Date(h.date);
    const monday = new Date(d);
    monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const key = monday.toISOString().slice(0, 10);
    out[key] = Math.round(((out[key] || 0) + h.run.distanceKm) * 10) / 10;
  }
  return out;
}

function bumpStatsFromSession(s, entry) {
  const map = {
    dos: "force", lombaires: "force", pectoraux: "force", epaules: "force", bras: "force", jambes: "force", fessiers: "force",
    abdos: "core", obliques: "core", core: "core",
    "mobilite-genou": "mobilite", "mobilite-hanche": "mobilite",
    cardio: "endurance"
  };
  const hits = {};
  const seen = new Set(); // un exo compte une fois, meme note en plusieurs lignes de charge
  for (const e of entry.exercises) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    const stat = map[e.primaryMuscle];
    if (stat) hits[stat] = (hits[stat] || 0) + 1;
  }
  for (const stat in hits) {
    // +1 si au moins 2 exos touchent ce stat, sinon chance partielle cumulee
    const inc = hits[stat] >= 2 ? 1 : 0.5;
    s.stats[stat] = Math.min(99, Math.round((s.stats[stat] + inc) * 10) / 10);
  }
}

// Detecte les groupes en retard sur les 7 derniers jours (modele "dette de volume")
export function muscleDebt() {
  const s = getState();
  const weekAgo = Date.now() - 7 * 86400000;
  const counts = {};
  for (const h of s.history) {
    if (new Date(h.date).getTime() < weekAgo) continue;
    for (const e of h.exercises) counts[e.primaryMuscle] = (counts[e.primaryMuscle] || 0) + (e.sets || 1);
  }
  // un objectif est "en dette" si moins de 6 series cette semaine
  const debt = [];
  for (const g of s.goals) {
    if ((counts[g] || 0) < 6) debt.push({ muscle: g, sets: counts[g] || 0 });
  }
  return debt;
}

// ---------- Recuperation (modele simple base sur volume + groupe) ----------
// Retourne une map muscle -> { lastTrained, hours, recoveredAt, hoursLeft, recovered, sets }
export function recoveryStatus() {
  const s = getState();
  const now = Date.now();
  const res = {};
  for (const h of s.history) { // historique du plus recent au plus ancien
    const t = new Date(h.date).getTime();
    const sessionSets = {};
    for (const e of h.exercises) sessionSets[e.primaryMuscle] = (sessionSets[e.primaryMuscle] || 0) + (e.sets || 1);
    for (const m in sessionSets) {
      if (res[m]) continue; // on garde la session la plus recente pour ce muscle
      const base = RECOVERY_BASE[m] || 36;
      const vol = sessionSets[m];
      const hours = Math.round(base + Math.max(0, vol - 6) * 2); // gros volume = recup plus longue
      const recoveredAt = t + hours * 3600000;
      const hoursLeft = Math.max(0, (recoveredAt - now) / 3600000);
      res[m] = { lastTrained: t, hours, recoveredAt, hoursLeft: Math.round(hoursLeft), recovered: hoursLeft <= 0, sets: vol };
    }
  }
  return res;
}

// Conseil pour une seance ciblee : est-ce contre-productif maintenant ?
export function recoveryAdvice(targets) {
  const rec = recoveryStatus();
  const recovering = [];
  for (const m of targets) {
    if (rec[m] && !rec[m].recovered) recovering.push({ muscle: m, hoursLeft: rec[m].hoursLeft });
  }
  recovering.sort((a, b) => b.hoursLeft - a.hoursLeft);
  if (recovering.length === 0) {
    return { level: "go", recovering, msg: "Feu vert. Ces groupes sont recuperes, la seance sera productive." };
  }
  const worst = recovering[0].hoursLeft;
  if (worst >= 24) {
    return { level: "stop", recovering, msg: "Contre-productif : ces muscles sont encore en pleine recuperation. Tu limiterais tes gains (volume junk). Vise plutot un autre groupe, de la mobilite ou du cardio leger." };
  }
  return { level: "caution", recovering, msg: "Recuperation partielle. Faisable en allege (moins de series, intensite moderee), ou cible un autre groupe pour de meilleurs gains." };
}

// ---------- Suivi mensuel ----------
export function monthlyStats(ref) {
  const s = getState();
  const now = ref ? new Date(ref) : new Date();
  const y = now.getFullYear(), mo = now.getMonth();
  const days = {};
  let count = 0;
  for (const h of s.history) {
    const d = new Date(h.date);
    if (d.getFullYear() === y && d.getMonth() === mo) {
      count++;
      days[d.getDate()] = (days[d.getDate()] || 0) + 1;
    }
  }
  return { count, days, year: y, month: mo, daysInMonth: new Date(y, mo + 1, 0).getDate(), today: now.getDate() };
}

// ---------- Mission du jour (passerelle avant le programme long terme de la Phase 2) ----------
export function dailyMission() {
  const s = getState();
  const rec = recoveryStatus();
  const debt = muscleDebt().map(d => d.muscle);
  const recoveredGoals = s.goals.filter(g => !rec[g] || rec[g].recovered);
  const debtRecovered = recoveredGoals.filter(g => debt.includes(g));

  let targets, reason;
  if (debtRecovered.length) {
    targets = debtRecovered.slice(0, 2);
    reason = "En retard cette semaine et recupere : a prioriser aujourd'hui.";
  } else if (recoveredGoals.length) {
    targets = recoveredGoals.slice(0, 2);
    reason = "Groupe recupere, pret a encaisser du volume.";
  } else {
    // tout est en recuperation : on propose mobilite / recup active
    targets = ["mobilite-genou"];
    reason = "Tes groupes cibles recuperent encore. Recup active : mobilite et cardio leger pour optimiser tes gains.";
  }
  return { targets, minutes: 15, reason };
}

// ---------- Export / import (portabilite du dossier) ----------
export function exportSave() {
  const s = getState();
  s.lastBackupAt = new Date().toISOString();
  saveState();
  const blob = new Blob([JSON.stringify(s, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "k-arise-save.json";
  a.click();
  URL.revokeObjectURL(url);
}

// Le rappel de sauvegarde est du si l'utilisateur a un historique et n'a pas exporte
// depuis plus de 7 jours (ou jamais, 7 jours apres la creation du profil).
const BACKUP_INTERVAL = 7 * 86400000;
export function backupReminderDue() {
  const s = getState();
  if (!s.history.length) return false;
  const ref = s.lastBackupAt || s.createdAt;
  if (!ref) return false;
  return Date.now() - new Date(ref).getTime() > BACKUP_INTERVAL;
}

// Sauvegarde auto : si active et due, telecharge le JSON sans intervention (le fichier
// atterrit dans Telechargements = HORS du stockage navigateur, survit a un "effacer les donnees").
// Retourne true si un backup a ete declenche (l'appelant affiche le toast).
export function autoBackupIfDue() {
  const s = getState();
  if (!s.settings.autoBackup || !backupReminderDue()) return false;
  try { exportSave(); return true; } catch (e) { return false; }
}

// Valide la structure minimale d'une sauvegarde importee avant de l'appliquer.
// Un JSON syntaxiquement correct mais non conforme (history non-tableau, etc.)
// planterait recomputeDerived et rendrait l'app inutilisable (ecran blanc).
function isValidSave(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  if ("history" in obj && !Array.isArray(obj.history)) return false;
  if ("profile" in obj && (typeof obj.profile !== "object" || obj.profile === null)) return false;
  return true;
}

export function importSave(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      try {
        const parsed = JSON.parse(r.result);
        if (!isValidSave(parsed)) throw new Error("Structure de sauvegarde invalide");
        state = mergeDefaults(parsed);
        saveState();
        resolve(state);
      } catch (e) { reject(e); }
    };
    r.onerror = reject;
    r.readAsText(file);
  });
}

export function resetAll() {
  localStorage.removeItem(KEY);
  state = structuredClone(DEFAULT_STATE);
  state.createdAt = new Date().toISOString();
  saveState();
}
