// K-Arise - SALLE : voir chaque machine (animation ou ta propre photo), comment la regler,
// et les exercices de l'app qui l'utilisent (un toucher = demo + consignes + video).
import { getState, getSettings } from "./store.js";
import { EQUIPMENT_LABELS, loadExercises, allExercises, exoImageUrl } from "./engine.js";
import { GYM_GUIDE, GYM_GROUPS, GYM_AVOID } from "./gym-guide.js";
import { app, esc, toast, panel, exoThumb, nameSwap, exoText } from "./ui.js";

// Photos prises par l'utilisateur : cle a part (pas dans la sauvegarde principale), restent sur le telephone
const PHOTO_KEY = "karise_gym_photos";
function loadPhotos() {
  try { const p = JSON.parse(localStorage.getItem(PHOTO_KEY) || "{}"); return p && typeof p === "object" ? p : {}; }
  catch { return {}; }
}
function savePhotos(map) {
  try { localStorage.setItem(PHOTO_KEY, JSON.stringify(map)); return true; }
  catch { return false; }
}

// Redimensionne a 640 px max et compresse en JPEG (~40 Ko) avant stockage
function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 640 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("image illisible")); };
    img.src = url;
  });
}

let showAll = false;

function exosFor(key) {
  return allExercises().filter(e => (e.equipment || []).includes(key));
}

function demoSrc(guide) {
  if (guide.noDemo) return "";
  const d = allExercises().find(e => e.id === guide.demo);
  return d ? exoImageUrl(d) : "";
}

function media(key, guide, photos) {
  const src = photos[key] || demoSrc(guide);
  const caption = photos[key] ? "Ta photo" : "Animation de demonstration (le modele peut differer un peu de ta salle)";
  return `<div class="gym-media">
      ${src ? `<img alt="${esc(EQUIPMENT_LABELS[key].label)}" src="${esc(src)}" onerror="this.parentNode.classList.add('no-demo');this.remove()" />` : ""}
      <div class="gym-empty"><i class="ti ti-camera"></i>Pas encore d'image pour cette machine. Prends-la en photo a la salle avec le bouton ci-dessous.</div>
    </div>
    <div class="hint faint">${src ? caption : ""}</div>`;
}

function card(key, owned, photos, shoulder) {
  const g = GYM_GUIDE[key];
  const lab = EQUIPMENT_LABELS[key];
  const exos = exosFor(key);
  const thumbSrc = photos[key] || demoSrc(g);
  const setup = g.setup.map(s => `<li>${esc(s)}</li>`).join("");
  const list = exos.map(e => `<div class="gym-exo">${exoThumb(e)}<button type="button" class="gym-exo-name" data-demo="${esc(e.id)}">${esc(exoText(e))}</button></div>`).join("");
  const yt = "https://www.youtube.com/results?search_query=" + encodeURIComponent(lab.label + " machine comment l'utiliser");
  return `<details class="gym-card" data-gym="${esc(key)}">
    <summary>
      <span class="gym-mini">${thumbSrc ? `<img loading="lazy" alt="" src="${esc(thumbSrc)}" onerror="this.remove()" />` : ""}<i class="ti ${lab.icon}"></i></span>
      <span class="gym-name">${nameSwap(lab.en, lab.label)}${owned ? "" : ` <span class="gym-off">pas cochee</span>`}</span>
      <i class="ti ti-chevron-down gym-chev"></i>
    </summary>
    <div class="gym-body">
      ${media(key, g, photos)}
      <div class="section-label mt12">A QUOI ELLE RESSEMBLE</div>
      <p class="gym-text">${esc(g.look)}</p>
      <div class="section-label mt12">CE QU'ELLE TRAVAILLE</div>
      <p class="gym-text">${esc(g.works)}</p>
      <div class="section-label mt12">REGLAGES AVANT DE COMMENCER</div>
      <ul class="demo-cues">${setup}</ul>
      ${shoulder && g.shoulder ? `<div class="safety-box mt8"><i class="ti ti-shield"></i> ${esc(g.shoulder)}</div>` : ""}
      ${list ? `<div class="section-label mt12">EXERCICES AVEC CETTE MACHINE</div><div class="hint faint mb8">Touche un exercice : animation, consignes d'execution et video.</div>${list}` : ""}
      <a class="btn ghost mt12 yt-btn" href="${yt}" target="_blank" rel="noopener"><i class="ti ti-brand-youtube"></i> VIDEO : COMMENT L'UTILISER</a>
      <input type="file" accept="image/*" capture="environment" class="gym-photo-in" data-photo-in="${esc(key)}" hidden />
      <div class="row mt8 gym-photo-row">
        <button type="button" class="btn ghost" data-photo="${esc(key)}"><i class="ti ti-camera"></i> ${photos[key] ? "CHANGER MA PHOTO" : "PRENDRE MA PHOTO"}</button>
        ${photos[key] ? `<button type="button" class="chip" data-photo-del="${esc(key)}"><i class="ti ti-trash"></i> Retirer</button>` : ""}
      </div>
    </div>
  </details>`;
}

export async function renderSalle() {
  app().innerHTML = panel(`<div class="hint">Chargement du materiel...</div>`);
  try { await loadExercises(); } catch { /* sans base : fiches sans liste d'exercices */ }
  draw();
}

function draw(openKey) {
  const s = getState();
  const st = getSettings();
  const owned = s.gymEquipment || [];
  const photos = loadPhotos();
  const shoulder = (st.zones || []).includes("epaule");
  const keys = Object.keys(GYM_GUIDE).filter(k => EQUIPMENT_LABELS[k] && (showAll || owned.includes(k)));
  const groups = GYM_GROUPS.map(gr => {
    const ks = keys.filter(k => GYM_GUIDE[k].group === gr.id);
    if (!ks.length) return "";
    return panel(`<div class="section-label"><i class="ti ${gr.icon}"></i> ${gr.label}</div>${ks.map(k => card(k, owned.includes(k), photos, shoulder)).join("")}`);
  }).join("");

  const avoid = shoulder ? panel(`
    <div class="section-label" style="color:var(--red)"><i class="ti ti-alert-triangle"></i> A EVITER POUR TON EPAULE</div>
    <div class="hint mb8">Le programme ne les propose jamais. Voila a quoi elles ressemblent pour les reconnaitre.</div>
    ${GYM_AVOID.map(a => `<div class="gym-avoid">
      <div class="gym-media small"><img loading="lazy" alt="${esc(a.name)}" src="assets/gym/${esc(a.img)}.webp" onerror="this.parentNode.classList.add('no-demo');this.remove()" /><div class="gym-empty"><i class="ti ti-photo-off"></i></div></div>
      <div><div class="gym-name">${esc(a.name)}</div><div class="gym-text dim">${esc(a.why)}</div><div class="gym-text"><i class="ti ti-arrow-right"></i> ${esc(a.instead)}</div></div>
    </div>`).join("")}`) : "";

  app().innerHTML =
    panel(`
      <div class="center mb12"><div class="title-box">${esc(st.gymName || "MA SALLE")}</div></div>
      <div class="hint">Touche une machine pour la voir, savoir la regler et trouver les exercices qui l'utilisent. Tu peux remplacer l'animation par ta propre photo : elle reste sur ton telephone.</div>
      <div class="seg mt12" role="group" aria-label="Machines affichees">
        <button type="button" aria-pressed="${!showAll}" data-gym-filter="mine">COCHEES (${owned.filter(k => GYM_GUIDE[k]).length})</button>
        <button type="button" aria-pressed="${showAll}" data-gym-filter="all">TOUT LE MATERIEL</button>
      </div>
      ${!owned.length && !showAll ? `<div class="hint mt12">Aucune machine cochee. Coche ta salle dans <a href="#equipment">Profil &gt; Inventaire</a>, ou affiche tout le materiel.</div>` : ""}
    `) + groups + avoid +
    panel(`<a class="btn ghost" href="#equipment"><i class="ti ti-checklist"></i> COCHER / DECOCHER MES MACHINES</a>
      <div class="hint faint mt8">Animations : free-exercise-db (domaine public).</div>`);

  if (openKey) {
    const d = app().querySelector(`details[data-gym="${CSS.escape(openKey)}"]`);
    if (d) { d.open = true; d.scrollIntoView({ block: "start" }); }
  }

  app().querySelectorAll("[data-gym-filter]").forEach(b => b.addEventListener("click", () => {
    showAll = b.dataset.gymFilter === "all";
    draw();
  }));
  app().querySelectorAll("[data-photo]").forEach(b => b.addEventListener("click", () => {
    app().querySelector(`[data-photo-in="${CSS.escape(b.dataset.photo)}"]`).click();
  }));
  app().querySelectorAll("[data-photo-in]").forEach(inp => inp.addEventListener("change", async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    const key = inp.dataset.photoIn;
    try {
      const data = await shrinkPhoto(f);
      const map = loadPhotos();
      map[key] = data;
      if (!savePhotos(map)) { toast("Plus de place pour les photos sur ce telephone. Retire-en une."); return; }
      toast("Photo enregistree sur ton telephone.");
      draw(key);
    } catch { toast("Photo illisible, reessaie."); }
  }));
  app().querySelectorAll("[data-photo-del]").forEach(b => b.addEventListener("click", () => {
    const map = loadPhotos();
    delete map[b.dataset.photoDel];
    savePhotos(map);
    toast("Photo retiree.");
    draw(b.dataset.photoDel);
  }));
}
