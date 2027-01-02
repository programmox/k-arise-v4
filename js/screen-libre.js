// K-Arise - SEANCE LIBRE (logger une seance faite soi-meme : exos, series, reps, charge)
// Type de seance (salle / kettlebell / poids du corps) -> liste visuelle filtree (animation + nom
// francais + nom anglais ecrit sur la machine), recherche FR/EN, plusieurs charges par exercice
// (montee en pyramide, echauffement).
import { recordSession, getState } from "./store.js";
import { loadExercises, allExercises, isWeighted } from "./engine.js";
import { LIBRE_MODES, LIBRE_TEMPLATES, exoMode, matchExo, groupExercises, libreEntries, workInMinutes, sensitiveZones } from "./libre-logic.js";
import { app, esc, panel, go, toast, exoThumb, exoLabel, exoMemoHtml } from "./ui.js";
import { renderFinish } from "./screen-session.js";

// { exo, blocks: [{ sets, reps, work, weight, warm }], rpe }
let libreList = [];
let libreMode = null; // memorise pendant la session de l'app
let durationTouched = false;

export function renderLibre() {
  libreList = [];
  durationTouched = false;
  app().innerHTML = panel(`
    <div class="center mb16"><div class="title-box" style="letter-spacing:3px">SEANCE LIBRE</div></div>
    <div id="libre-body"><div class="hint faint">Chargement des exercices...</div></div>
  `);
  loadExercises().then(buildLibreUI).catch(() =>
    document.getElementById("libre-body").innerHTML = '<div class="hint orange">Erreur de chargement.</div>');
}

function defaultMode() {
  const st = getState().settings;
  if (st.place === "salle") return "salle";
  return (getState().equipment || []).includes("kettlebell") || st.kettlebellOnly ? "kb" : "pdc";
}
// Jour local AAAA-MM-JJ (decale de n jours) pour le champ date
const localDay = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const defaultMin = mode => (mode === "salle" ? 60 : mode === "kb" ? 30 : 20);

function buildLibreUI() {
  if (!libreMode) libreMode = defaultMode();
  const seg = LIBRE_MODES.map(m =>
    `<button type="button" data-mode="${m.id}" aria-pressed="${m.id === libreMode}"><i class="ti ${m.icon}"></i> ${m.label}</button>`).join("");
  document.getElementById("libre-body").innerHTML = `
    <div class="hint mb12">Note une seance faite hors programme. Tes perfs comptent pour ta progression, tes stats et ton rang.</div>
    <label class="field">Type de seance</label>
    <div class="seg libre-seg" role="group" aria-label="Type de seance">${seg}</div>
    <div id="libre-items"></div>
    <button class="btn mt12" id="libre-open"><i class="ti ti-plus"></i> AJOUTER UN EXERCICE</button>
    <button class="btn ghost mt8" id="libre-tpl"><i class="ti ti-list-check"></i> PARTIR D'UN MODELE</button>
    <label class="field mt16" for="libre-date">Date de la seance <span class="faint">(change-la si tu notes une seance passee)</span></label><input type="date" id="libre-date" value="${localDay(0)}" max="${localDay(0)}" min="${localDay(-90)}" />
    <label class="field mt16" for="libre-min">Duree totale (min)</label><input type="number" id="libre-min" value="${defaultMin(libreMode)}" min="1" inputmode="numeric" />
    <button class="btn green-btn mt16" id="libre-save"><i class="ti ti-check"></i> LOGGER LA SEANCE</button>
    <button class="btn ghost mt8" id="libre-cancel"><i class="ti ti-arrow-left"></i> Annuler</button>
  `;
  document.querySelectorAll(".libre-seg [data-mode]").forEach(b => b.addEventListener("click", () => {
    libreMode = b.dataset.mode;
    document.querySelectorAll(".libre-seg [data-mode]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    if (!durationTouched) document.getElementById("libre-min").value = defaultMin(libreMode);
  }));
  document.getElementById("libre-min").addEventListener("input", () => { durationTouched = true; });
  document.getElementById("libre-open").addEventListener("click", openPicker);
  document.getElementById("libre-tpl").addEventListener("click", openTemplates);
  document.getElementById("libre-cancel").addEventListener("click", () => go("#express"));
  document.getElementById("libre-save").addEventListener("click", saveLibre);
  renderLibreItems();
}

// ---------- Choix de l'exercice (fiche plein ecran, visuelle) ----------
let pickReturnFocus = null;
function closePicker() {
  const el = document.querySelector(".pick-sheet");
  if (!el) return;
  el.remove();
  document.body.style.overflow = "";
  if (pickReturnFocus && document.contains(pickReturnFocus)) pickReturnFocus.focus();
  pickReturnFocus = null;
}

function pickRow(e) {
  const n = libreList.filter(it => it.exo.id === e.id).length;
  return `<div class="pick-row">
    ${exoThumb(e)}
    <button type="button" class="pick-main" data-add="${esc(e.id)}">
      <span class="pick-name">${esc(e.name)}</span>
      ${e.en ? `<span class="pick-en">${esc(e.en)}</span>` : ""}
      ${n ? `<span class="pick-added"><i class="ti ti-check"></i> deja ajoute</span>` : ""}
    </button>
    <button type="button" class="pick-plus" data-add="${esc(e.id)}" aria-label="Ajouter ${esc(e.name)}"><i class="ti ti-plus"></i></button>
  </div>`;
}

function pickListHTML(query) {
  const all = allExercises();
  const mode = libreMode;
  const label = LIBRE_MODES.find(m => m.id === mode).label;
  let list = all.filter(e => exoMode(e) === mode && matchExo(e, query));
  let note = "";
  if (!list.length && query) {
    list = all.filter(e => matchExo(e, query));
    note = list.length
      ? `<div class="hint orange mb8">Rien en ${label} pour « ${esc(query)} ». Resultats dans les autres types :</div>`
      : `<div class="hint faint">Aucun exercice pour « ${esc(query)} ». Essaie le nom ecrit sur la machine (ex. leg curl, chest press, low row) ou en francais (mollets, pectoraux).</div>`;
    if (!list.length) return note;
    return note + list.slice().sort((a, b) => a.name.localeCompare(b.name)).map(pickRow).join("");
  }
  return groupExercises(list, mode).map(g =>
    `<div class="section-label mt12">${esc(g.label)}</div>${g.items.map(pickRow).join("")}`).join("");
}

function openPicker() {
  closePicker();
  pickReturnFocus = document.activeElement;
  const label = LIBRE_MODES.find(m => m.id === libreMode).label;
  const el = document.createElement("div");
  el.className = "pick-sheet";
  el.innerHTML = `<div class="pick-card" role="dialog" aria-modal="true" aria-labelledby="pick-title">
    <div class="demo-head"><span class="system-tag">${esc(label)}</span>
      <button type="button" class="tb-btn" data-pick-close aria-label="Fermer"><i class="ti ti-x"></i></button></div>
    <h3 id="pick-title" class="demo-title">Choisis un exercice</h3>
    <input type="text" id="pick-q" placeholder="Ex. leg curl, pec fly, mollets" autocomplete="off" aria-label="Chercher un exercice" />
    <div class="hint faint mt8">Touche l'image pour voir le mouvement, touche le nom pour l'ajouter.</div>
    <div id="pick-list"></div>
  </div>`;
  document.body.appendChild(el);
  document.body.style.overflow = "hidden";
  const listEl = el.querySelector("#pick-list");
  const q = el.querySelector("#pick-q");
  listEl.innerHTML = pickListHTML("");
  q.addEventListener("input", () => { listEl.innerHTML = pickListHTML(q.value); });
  el.addEventListener("click", ev => {
    if (ev.target === el || ev.target.closest("[data-pick-close]")) { closePicker(); return; }
    const add = ev.target.closest("[data-add]");
    if (add) { addExo(add.dataset.add); closePicker(); }
  });
  el.querySelector("[data-pick-close]").focus();
}
document.addEventListener("keydown", e => { if (e.key === "Escape" && !document.querySelector(".demo-sheet")) closePicker(); });

// ---------- Seances modeles ----------
function openTemplates() {
  closePicker();
  pickReturnFocus = document.activeElement;
  const byId = id => allExercises().find(e => e.id === id);
  const el = document.createElement("div");
  el.className = "pick-sheet";
  el.innerHTML = `<div class="pick-card" role="dialog" aria-modal="true" aria-labelledby="tpl-title">
    <div class="demo-head"><span class="system-tag">MODELES</span>
      <button type="button" class="tb-btn" data-pick-close aria-label="Fermer"><i class="ti ti-x"></i></button></div>
    <h3 id="tpl-title" class="demo-title">Partir d'un modele</h3>
    <div class="hint faint mb8">Les exercices s'ajoutent d'un coup ; tu n'as plus qu'a saisir tes charges.</div>
    ${LIBRE_TEMPLATES.map(t => {
      const list = t.ids.map(byId).filter(Boolean);
      return `<button type="button" class="tpl-row" data-tpl="${t.id}">
        <span class="tpl-name">${esc(t.label)}</span>
        <span class="tpl-exos">${list.map(e => esc(e.en || e.name)).join(" &middot; ")}</span></button>`;
    }).join("")}
  </div>`;
  document.body.appendChild(el);
  document.body.style.overflow = "hidden";
  el.addEventListener("click", ev => {
    if (ev.target === el || ev.target.closest("[data-pick-close]")) { closePicker(); return; }
    const b = ev.target.closest("[data-tpl]");
    if (!b) return;
    const t = LIBRE_TEMPLATES.find(x => x.id === b.dataset.tpl);
    closePicker();
    t.ids.filter(byId).forEach(id => addExo(id, false));
    renderLibreItems();
    toast(`Modele ${t.label} ajoute.`);
  });
  el.querySelector("[data-pick-close]").focus();
}

function addExo(id, render = true) {
  const exo = allExercises().find(e => e.id === id);
  if (!exo) return;
  readInputs();
  const st = getState().exoState[exo.id] || {};
  libreList.push({ exo, rpe: "correct", blocks: [{
    sets: workInMinutes(exo) ? 1 : 3,
    reps: st.reps ?? exo.defaultReps ?? 10,
    work: workInMinutes(exo) ? Math.round((st.work ?? exo.defaultWork ?? 600) / 60) : st.work ?? exo.defaultWork ?? 30,
    weight: exo.type === "reps" && st.weight != null ? st.weight : "",
    warm: false
  }] });
  if (!render) return;
  renderLibreItems();
  const cards = document.querySelectorAll("#libre-items .exo");
  const last = cards[cards.length - 1];
  if (last) last.scrollIntoView({ behavior: "smooth", block: "center" });
}

// ---------- Exercices ajoutes : une ligne par charge ----------
// Recopie les champs a l'ecran dans libreList (avant un re-rendu ou l'enregistrement)
function readInputs() {
  libreList.forEach((it, i) => {
    it.blocks.forEach((b, j) => {
      const val = k => document.getElementById(`lb-${k}-${i}-${j}`);
      if (!val("sets")) return;
      const num = (k, def) => { const v = parseFloat(val(k)?.value); return isNaN(v) ? def : v; };
      b.sets = num("sets", b.sets);
      if (val("reps")) b.reps = num("reps", b.reps);
      if (val("work")) b.work = num("work", b.work);
      if (val("w")) b.weight = val("w").value;
    });
    it.rpe = document.querySelector(`.rpe[data-i="${i}"] .chip.on`)?.dataset.rpe || it.rpe;
  });
}

function blockRow(e, b, i, j) {
  const cell = (k, v, label, mode) =>
    `<input type="number" id="lb-${k}-${i}-${j}" value="${esc(String(v))}" min="0" inputmode="${mode}" aria-label="${label}" />`;
  const perf = e.type === "reps"
    ? `${cell("reps", b.reps, "Reps par serie", "numeric")}<span class="lb-x">@</span>${cell("w", b.weight, isWeighted(e) ? "Charge en kg" : "Lest en kg", "decimal")}`
    : `${cell("work", b.work, workInMinutes(e) ? "Minutes par serie" : "Secondes par serie", "numeric")}`;
  return `<div class="lb-row">
    ${cell("sets", b.sets, "Series", "numeric")}<span class="lb-x">&times;</span>${perf}
    <button type="button" class="lb-warm" data-warm="${i}-${j}" aria-pressed="${!!b.warm}" title="Echauffement : ne compte pas pour la progression">ECHAUF.</button>
    ${j > 0 ? `<button type="button" class="lb-del" data-del="${i}-${j}" aria-label="Retirer cette ligne"><i class="ti ti-trash"></i></button>` : `<span class="lb-del-sp"></span>`}
  </div>`;
}

function renderLibreItems() {
  const host = document.getElementById("libre-items");
  if (!libreList.length) {
    host.innerHTML = '<div class="hint faint mt12">Aucun exercice ajoute. Choisis le type de seance puis touche AJOUTER UN EXERCICE.</div>';
    return;
  }
  const exoState = getState().exoState;
  const zones = getState().settings.zones || [];
  host.innerHTML = libreList.map(({ exo: e, blocks, rpe }, i) => {
    const cols = e.type === "reps"
      ? `<span>Series</span><span></span><span>Reps</span><span></span><span>${isWeighted(e) ? "Kg" : "Lest kg"}</span>`
      : `<span>Series</span><span></span><span>${workInMinutes(e) ? "Minutes" : "Secondes"}</span>`;
    const st = exoState[e.id];
    const last = exoMemoHtml(e) || (st && st.weight != null && e.type === "reps"
      ? `<div class="hint faint mt8">Derniere charge notee : ${st.weight} kg.</div>` : "");
    const chip = (key, icon, txt) => `<span class="chip ${rpe === key ? "on" : ""}" data-rpe="${key}" role="button" tabindex="0"><i class="ti ${icon}"></i> ${txt}</span>`;
    return `<div class="exo libre-exo${e.type === "reps" ? "" : " iso"}">
      <div class="libre-head">${exoThumb(e)}
        <div class="libre-names"><span class="exo-name">${exoMode(e) === "salle" ? exoLabel(e) : esc(e.name)}</span>${e.en && exoMode(e) !== "salle" ? `<span class="pick-en">${esc(e.en)}</span>` : ""}</div>
        <button class="toggle-cues" data-rm="${i}" aria-label="Retirer ${esc(e.name)}"><i class="ti ti-x"></i></button></div>
      ${last}
      <div class="lb-cols">${cols}</div>
      ${blocks.map((b, j) => blockRow(e, b, i, j)).join("")}
      <button type="button" class="act mt8" data-addblock="${i}"><i class="ti ti-plus"></i> ${e.type === "reps" ? "Autre charge" : "Autre ligne"}</button>
      ${sensitiveZones(e, zones).length && e.safety ? `<div class="safety-box mt8"><i class="ti ti-shield"></i> ${esc(e.safety)}</div>` : ""}
      <label class="field">Ressenti des series lourdes <span class="faint">(reps qu'il te restait)</span></label>
      <div class="chips rpe" data-i="${i}">
        ${chip("facile", "ti-mood-smile", "Facile &middot; 4+")}
        ${chip("correct", "ti-flame", "Correct &middot; 2-3")}
        ${chip("dur", "ti-mood-sad", "Dur &middot; 0-1")}
      </div>
    </div>`;
  }).join("");

  host.querySelectorAll("[data-rm]").forEach(btn =>
    btn.addEventListener("click", () => { readInputs(); libreList.splice(parseInt(btn.dataset.rm), 1); renderLibreItems(); }));
  host.querySelectorAll("[data-addblock]").forEach(btn => btn.addEventListener("click", () => {
    readInputs();
    const it = libreList[parseInt(btn.dataset.addblock)];
    const prev = it.blocks[it.blocks.length - 1];
    it.blocks.push({ ...prev, warm: false });
    renderLibreItems();
  }));
  host.querySelectorAll("[data-del]").forEach(btn => btn.addEventListener("click", () => {
    readInputs();
    const [i, j] = btn.dataset.del.split("-").map(Number);
    libreList[i].blocks.splice(j, 1);
    renderLibreItems();
  }));
  host.querySelectorAll("[data-warm]").forEach(btn => btn.addEventListener("click", () => {
    const [i, j] = btn.dataset.warm.split("-").map(Number);
    const b = libreList[i].blocks[j];
    b.warm = !b.warm;
    btn.setAttribute("aria-pressed", String(b.warm));
  }));
  host.querySelectorAll(".rpe").forEach(group =>
    group.querySelectorAll(".chip").forEach(chip => {
      const pick = () => { group.querySelectorAll(".chip").forEach(c => c.classList.remove("on")); chip.classList.add("on"); };
      chip.addEventListener("click", pick);
      chip.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); pick(); } });
    }));
}

function saveLibre() {
  if (!libreList.length) { toast("Ajoute au moins un exercice."); return; }
  readInputs();
  if (libreList.every(it => it.blocks.every(b => b.warm))) { toast("Tout est en echauffement : marque au moins une ligne comme serie de travail."); return; }
  const exercises = libreEntries(libreList);
  const el = document.getElementById("libre-min");
  const durationMin = Math.max(1, Math.round(parseFloat(el && el.value) || defaultMin(libreMode)));
  const day = document.getElementById("libre-date")?.value;
  const date = day && day !== localDay(0) ? new Date(`${day}T12:00:00`).toISOString() : undefined; // midi local : jamais de decalage de jour
  const result = recordSession({ type: "libre", durationMin, exercises, date });
  renderFinish(result, [...new Set(exercises.map(e => e.primaryMuscle))]);
}
