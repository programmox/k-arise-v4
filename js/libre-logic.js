// K-Arise - logique pure de la SEANCE LIBRE (sans DOM, testable sous Node)
import { isWeighted, loadKind, EQUIPMENT_LABELS } from "./engine.js";
import { GYM_GUIDE, GYM_GROUPS } from "./gym-guide.js";

export const LIBRE_MODES = [
  { id: "salle", label: "SALLE", icon: "ti-building" },
  { id: "kb", label: "KETTLEBELL", icon: "ti-weight" },
  { id: "pdc", label: "POIDS DU CORPS", icon: "ti-stretching" }
];

// Type d'un exercice pour le filtre : charge salle, kettlebell, sinon poids du corps
export function exoMode(exo) {
  const k = loadKind(exo);
  if (k === "gym") return "salle";
  if (k === "kb") return "kb";
  return (exo.equipment || []).includes("trx") ? "salle" : "pdc";
}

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
        entry.actualWork = Math.max(1, Math.round(Number(b.work) || e.defaultWork || 30));
        entry.plannedWork = entry.actualWork;
      }
      out.push(entry);
    }
  }
  return out;
}
