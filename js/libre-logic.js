// K-Arise - logique pure de la SEANCE LIBRE (sans DOM, testable sous Node)
import { isWeighted, loadKind, EQUIPMENT_LABELS } from "./engine.js";
import { GYM_GUIDE, GYM_GROUPS } from "./gym-guide.js";

export const LIBRE_MODES = [
  { id: "salle", label: "SALLE", icon: "ti-building" },
  { id: "kb", label: "KETTLEBELL", icon: "ti-weight" },
  { id: "pdc", label: "POIDS DU CORPS", icon: "ti-stretching" }
];

// Type d'un exercice pour le filtre : charge salle, kettlebell, materiel de salle (TRX, escalier,
// traction assistee...), sinon poids du corps
export function exoMode(exo) {
  const k = loadKind(exo);
  if (k === "gym") return "salle";
  if (k === "kb") return "kb";
  return (exo.equipment || []).some(q => (EQUIPMENT_LABELS[q] || {}).where === "salle") ? "salle" : "pdc";
}

// Duree saisie en minutes (cardio machine) ou en secondes (gainage, intervalles)
export const workInMinutes = exo => exo && exo.workUnit === "min";

// Recherche tolerante : minuscules, sans accents, tirets = espaces. Cherche dans le nom FR,
// le nom anglais, les synonymes (aka) et le nom du materiel.
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[-_/()]/g, " ").replace(/\s+/g, " ").trim();
export function matchExo(exo, query) {
  const q = norm(query);
  if (!q) return true;
  const hay = norm([exo.name, exo.en, ...(exo.aka || []), ...(exo.equipment || []).map(k => (EQUIPMENT_LABELS[k] || {}).label)].join(" "));
  return q.split(" ").every(w => hay.includes(w));
}

// Groupe d'affichage : par machine en salle (memes groupes que l'onglet SALLE), par zone sinon
const ZONE_GROUPS = [
  { id: "bas", label: "BAS DU CORPS", cats: ["jambes", "fessiers", "mollets", "mobilite-genou"] },
  { id: "haut", label: "HAUT DU CORPS", cats: ["pectoraux", "epaules", "bras", "dos"] },
  { id: "core", label: "ABDOS & GAINAGE", cats: ["core", "obliques"] },
  { id: "autre", label: "CARDIO & MOBILITE", cats: [] }
];
function gymGroupOf(exo) {
  const eq = exo.equipment || [];
  const key = eq.find(k => GYM_GUIDE[k] && GYM_GUIDE[k].group !== "libres") || eq.find(k => GYM_GUIDE[k]);
  return key ? GYM_GUIDE[key].group : "libres";
}
export function groupExercises(list, mode) {
  const groups = mode === "salle"
    ? GYM_GROUPS.map(g => ({ id: g.id, label: g.label, items: list.filter(e => gymGroupOf(e) === g.id) }))
    : ZONE_GROUPS.map(g => ({ id: g.id, label: g.label, items: list.filter(e =>
        g.cats.length ? g.cats.includes(e.category) : !ZONE_GROUPS.some(z => z.cats.includes(e.category))) }));
  const byName = (a, b) => a.name.localeCompare(b.name);
  return groups.filter(g => g.items.length).map(g => ({ ...g, items: g.items.slice().sort(byName) }));
}

/*
 libreEntries(list) -> entrees d'historique. Chaque ligne de charge devient une entree (meme id) :
 echauffement d'abord (sans ressenti : ignore par la progression), puis les series de travail de la
 plus legere a la plus lourde, pour que la progression parte de la charge la plus lourde.
*/
export function libreEntries(list) {
  const out = [];
  for (const { exo: e, blocks, rpe } of list) {
    const warm = blocks.filter(b => b.warm);
    const work = blocks.filter(b => !b.warm).map((b, i) => ({ b, i }))
      .sort((x, y) => ((parseFloat(x.b.weight) || 0) - (parseFloat(y.b.weight) || 0)) || x.i - y.i).map(x => x.b);
    for (const b of [...warm, ...work]) {
      const sets = Math.max(1, Math.round(Number(b.sets) || 1));
      const entry = { id: e.id, name: e.name, primaryMuscle: e.primaryMuscle, sets, type: e.type, weighted: isWeighted(e), rpe: b.warm ? null : (rpe || "correct") };
      if (e.type === "reps") {
        entry.actualReps = Math.max(1, Math.round(Number(b.reps) || e.defaultReps || 10));
        entry.plannedReps = entry.actualReps;
        const w = parseFloat(b.weight);
        if (!isNaN(w) && w > 0) {
          entry.weight = w; entry.weighted = true; entry.load = loadKind(e) || "lest";
        } else if (!isWeighted(e)) {
          entry.weight = 0; entry.load = "lest"; // pas de lest aujourd'hui : efface l'ancien
        }
      } else {
        const raw = Number(b.work);
        entry.actualWork = Math.max(1, Math.round(raw > 0 ? (workInMinutes(e) ? raw * 60 : raw) : (e.defaultWork || 30)));
        entry.plannedWork = entry.actualWork;
      }
      out.push(entry);
    }
  }
  return out;
}

// ---------- Relire une seance : lignes series x reps @ charge ----------
const fmtKg = w => (Math.round(w * 10) / 10).toString().replace(".", ",");
// "3 x 10 @ 33 kg", "2 x 45 s", "1 x 14 min" ; echauffement (sans ressenti) signale
export function lineText(e) {
  const perf = e.actualReps != null
    ? `${e.sets} x ${e.actualReps}${e.weight > 0 ? " @ " + fmtKg(e.weight) + " kg" : ""}`
    : e.actualWork != null
      ? (e.actualWork >= 120 && e.actualWork % 60 === 0 ? `${e.sets} x ${e.actualWork / 60} min` : `${e.sets} x ${e.actualWork} s`)
      : `${e.sets} series`;
  return perf + (e.rpe ? "" : " (echauff.)");
}

// Exercices d'une seance regroupes dans l'ordre : [{ id, name, lines: [entries] }]
export function groupSession(exercises) {
  const out = [];
  for (const e of exercises || []) {
    const last = out.find(g => g.id === e.id);
    if (last) last.lines.push(e); else out.push({ id: e.id, name: e.name, lines: [e] });
  }
  return out;
}

// Meilleure ligne de travail d'un exo dans une seance : la plus lourde, puis le plus de reps
export function topLine(lines) {
  const done = lines.filter(e => e.actualReps != null || e.actualWork != null);
  const work = done.filter(e => e.rpe);
  const pool = work.length ? work : done;
  return pool.slice().sort((a, b) => ((b.weight || 0) - (a.weight || 0)) || ((b.actualReps ?? b.actualWork ?? 0) - (a.actualReps ?? a.actualWork ?? 0)))[0] || null;
}

// Historique d'un exo, du plus ancien au plus recent : charge max si l'exo est charge, sinon reps/temps
export function exoProgress(history, exoId) {
  const sessions = [...(history || [])].reverse()
    .map(h => ({ date: h.date, lines: (h.exercises || []).filter(x => x.id === exoId) }))
    .filter(s => s.lines.length && topLine(s.lines));
  const weighted = sessions.some(s => topLine(s.lines).weight > 0);
  return sessions.map(s => {
    const t = topLine(s.lines);
    const value = weighted ? (t.weight || 0) : (t.actualReps ?? t.actualWork);
    const unit = weighted ? "kg" : t.actualReps != null ? "reps" : "s";
    return { date: s.date, value, unit, top: lineText(t), lines: s.lines.map(lineText) };
  });
}

// Rappel avant de refaire un exo : meilleure ligne de la derniere seance, record, point de depart.
// (record = plus haute valeur ; a egalite, la seance la plus recente)
export function exoMemo(history, exoId) {
  const ser = exoProgress(history, exoId);
  if (!ser.length) return null;
  const first = ser[0], last = ser[ser.length - 1];
  let best = first;
  for (const p of ser) if (p.value >= best.value) best = p;
  return { unit: last.unit, sessions: ser.length, first, last, best, gain: Math.round((last.value - first.value) * 10) / 10, lastIsBest: best === last };
}

// ---------- Seances modeles : une liste d'exercices preremplie d'un coup ----------
// (combos de salle classiques ; ids absents de la base ignores)
export const LIBRE_TEMPLATES = [
  { id: "ischios", label: "ISCHIOS", ids: ["barbell-rdl", "back-extension-45", "nordic-assisted", "lying-leg-curl"] },
  { id: "quadriceps", label: "QUADRICEPS", ids: ["front-squat", "leg-press", "db-goblet-squat", "sissy-squat", "leg-extension"] },
  { id: "dos", label: "DOS", ids: ["seated-cable-row", "lat-pulldown", "cable-face-pull", "barbell-row"] },
  { id: "fessiers", label: "FESSIERS", ids: ["db-bulgarian-split-squat", "barbell-rdl", "back-extension-45", "glute-kickback-machine"] }
];

// Zones sensibles de l'utilisateur sollicitees par cet exo (pour afficher la consigne de securite)
export function sensitiveZones(exo, zones) {
  return (zones || []).filter(z => ((exo && exo.stress) || {})[z] >= 1);
}
