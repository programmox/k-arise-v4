// K-Arise - SEANCE LIBRE (logger une seance faite soi-meme : exos, series, reps, charge)
import { recordSession, getState } from "./store.js";
import { loadExercises, allExercises, isWeighted, loadKind } from "./engine.js";
import { app, esc, panel, go, toast, stepper } from "./ui.js";
import { renderFinish } from "./screen-session.js";

// { exo, vals: { sets, reps, work, weight, rpe } } : les valeurs saisies survivent a l'ajout d'un exo
let libreList = [];

export function renderLibre() {
  libreList = [];
  app().innerHTML = panel(`
    <div class="center mb16"><div class="title-box" style="letter-spacing:3px">SEANCE LIBRE</div></div>
    <div id="libre-body"><div class="hint faint">Chargement des exercices...</div></div>
  `);
  loadExercises().then(buildLibreUI).catch(() =>
    document.getElementById("libre-body").innerHTML = '<div class="hint orange">Erreur de chargement.</div>');
}

function buildLibreUI() {
  const atGym = getState().settings.place === "salle";
  const byName = (a, b) => a.name.localeCompare(b.name);
  const ex = allExercises();
  const group = (label, list) => list.length
    ? `<optgroup label="${esc(label)}">${list.slice().sort(byName).map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join("")}</optgroup>` : "";
  const gym = group("Salle : machines, halteres, barre, poulies", ex.filter(e => loadKind(e) === "gym"));
  const kb = group("Kettlebell", ex.filter(e => loadKind(e) === "kb"));
  const body = group("Poids du corps et autres", ex.filter(e => loadKind(e) == null));
  const opts = atGym ? gym + kb + body : kb + body + gym;
  document.getElementById("libre-body").innerHTML = `
    <div class="hint mb12">Note une seance faite hors programme (salle, cours, perso) : exercice, series, reps et charge. Tes perfs comptent pour ta progression, tes stats et ton rang.</div>
    <label class="field" for="libre-sel">Ajouter un exercice</label>
    <div class="row gap8"><select id="libre-sel" style="flex:1">${opts}</select><button class="btn ghost" id="libre-add" aria-label="Ajouter l'exercice" style="width:auto;padding:10px 14px;margin:0"><i class="ti ti-plus"></i></button></div>
    <div id="libre-items" class="mt16"></div>
    <label class="field mt16">Duree totale (min)</label><input type="number" id="libre-min" value="${atGym ? 60 : 20}" min="1" />
    <button class="btn green-btn mt16" id="libre-save"><i class="ti ti-check"></i> LOGGER LA SEANCE</button>
    <button class="btn ghost mt8" id="libre-cancel"><i class="ti ti-arrow-left"></i> Annuler</button>
  `;
  document.getElementById("libre-add").addEventListener("click", () => {
    const id = document.getElementById("libre-sel").value;
    const exo = allExercises().find(e => e.id === id);
    if (!exo) return;
    readInputs();
    const st = getState().exoState[exo.id] || {};
    libreList.push({ exo, vals: {
      sets: 3,
      reps: st.reps ?? exo.defaultReps ?? 10,
      work: st.work ?? exo.defaultWork ?? 30,
      weight: exo.type === "reps" && st.weight != null ? st.weight : "",
      rpe: "correct"
    } });
    renderLibreItems();
  });
  document.getElementById("libre-cancel").addEventListener("click", () => go("#express"));
  document.getElementById("libre-save").addEventListener("click", saveLibre);
  renderLibreItems();
}

const numIn = (id, def) => { const el = document.getElementById(id); if (!el) return def; const v = parseFloat(el.value); return isNaN(v) ? def : v; };

// Recopie les champs a l'ecran dans libreList (avant un re-rendu ou l'enregistrement)
function readInputs() {
  libreList.forEach((it, i) => {
    if (!document.getElementById(`lb-sets-${i}`)) return;
    it.vals.sets = numIn(`lb-sets-${i}`, it.vals.sets);
    it.vals.reps = numIn(`lb-reps-${i}`, it.vals.reps);
    it.vals.work = numIn(`lb-work-${i}`, it.vals.work);
    const w = document.getElementById(`lb-w-${i}`);
    if (w) it.vals.weight = w.value;
    it.vals.rpe = document.querySelector(`.rpe[data-i="${i}"] .chip.on`)?.dataset.rpe || it.vals.rpe;
  });
}

function renderLibreItems() {
  const host = document.getElementById("libre-items");
  if (!libreList.length) { host.innerHTML = '<div class="hint faint">Aucun exercice ajoute.</div>'; return; }
  const exoState = getState().exoState;
  host.innerHTML = libreList.map(({ exo: e, vals: v }, i) => {
    let perf;
    if (e.type === "reps") {
      const weighted = isWeighted(e);
      const label = weighted ? "Charge (kg)" : "Lest (kg, facultatif)";
      perf = `<div class="row gap12 mt8">
        <div style="flex:1"><label class="field">Reps / serie</label>${stepper(`lb-reps-${i}`, v.reps, 1)}</div>
        <div style="flex:1"><label class="field">${label}</label>${stepper(`lb-w-${i}`, esc(String(v.weight)), weighted && loadKind(e) === "gym" ? 2.5 : 0.5)}</div>
      </div>`;
    } else {
      perf = `<div class="mt8"><label class="field">Temps tenu (s) / serie</label>${stepper(`lb-work-${i}`, v.work, 5)}</div>`;
    }
    const st = exoState[e.id];
    const last = st && st.weight != null && e.type === "reps"
      ? `<div class="hint faint mt8">Derniere charge notee : ${st.weight} kg. Objectif du jour : ${st.reps ?? v.reps} reps.</div>` : "";
    const chip = (key, icon, txt) => `<span class="chip ${v.rpe === key ? "on" : ""}" data-rpe="${key}"><i class="ti ${icon}"></i> ${txt}</span>`;
    return `<div class="exo">
      <div class="exo-head"><span class="exo-name">${esc(e.name)}</span><button class="toggle-cues" data-rm="${i}" aria-label="Retirer ${esc(e.name)}"><i class="ti ti-x"></i></button></div>
      <div class="mt8"><label class="field">Series</label>${stepper(`lb-sets-${i}`, v.sets, 1, 1)}</div>
      ${perf}
      ${last}
      <label class="field">Ressenti <span class="faint">(reps qu'il te restait)</span></label>
      <div class="chips rpe" data-i="${i}">
        ${chip("facile", "ti-mood-smile", "Facile &middot; 4+")}
        ${chip("correct", "ti-flame", "Correct &middot; 2-3")}
        ${chip("dur", "ti-mood-sad", "Dur &middot; 0-1")}
      </div>
    </div>`;
  }).join("");

  host.querySelectorAll("[data-rm]").forEach(btn =>
    btn.addEventListener("click", () => { readInputs(); libreList.splice(parseInt(btn.dataset.rm), 1); renderLibreItems(); }));
  host.querySelectorAll(".rpe").forEach(group =>
    group.querySelectorAll(".chip").forEach(chip =>
      chip.addEventListener("click", () => {
        group.querySelectorAll(".chip").forEach(c => c.classList.remove("on"));
        chip.classList.add("on");
      })));
}

function saveLibre() {
  if (!libreList.length) { toast("Ajoute au moins un exercice."); return; }
  readInputs();
  const exercises = libreList.map(({ exo: e, vals: v }) => {
    const sets = Math.max(1, Math.round(Number(v.sets) || 3));
    const entry = { id: e.id, name: e.name, primaryMuscle: e.primaryMuscle, sets, type: e.type, weighted: isWeighted(e), rpe: v.rpe || "correct" };
    if (e.type === "reps") {
      entry.actualReps = Math.max(1, Math.round(Number(v.reps) || e.defaultReps || 10));
      entry.plannedReps = entry.actualReps;
      const w = parseFloat(v.weight);
      if (!isNaN(w) && w > 0) {
        entry.weight = w;
        entry.weighted = true;
        entry.load = loadKind(e) || "lest";
      } else if (!isWeighted(e)) {
        entry.weight = 0; entry.load = "lest"; // pas de lest aujourd hui : efface l ancien
      }
    } else {
      entry.actualWork = Math.max(1, Math.round(Number(v.work) || e.defaultWork || 30));
      entry.plannedWork = entry.actualWork;
    }
    return entry;
  });
  const durationMin = Math.max(1, Math.round(numIn("libre-min", 20)));
  const result = recordSession({ type: "libre", durationMin, exercises });
  renderFinish(result, exercises.map(e => e.primaryMuscle));
}
