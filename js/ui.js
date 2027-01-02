// K-Arise - primitives d'UI partagees (helpers de rendu communs a tous les ecrans)
import { setSaveErrorHandler, getSettings, setSetting, getState } from "./store.js";
import { allExercises, exoImageUrl, videoUrl } from "./engine.js";
import { exoMode, exoMemo } from "./libre-logic.js";

export const app = () => document.getElementById("app");
export const esc = s => (s == null ? "" : String(s)).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function toast(msg, ms = 2200) {
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

// Alerte si l'ecriture localStorage echoue (stockage plein/indisponible). Erreur bloquante uniquement.
setSaveErrorHandler(() =>
  toast("Stockage sature : tes donnees n'ont pas pu etre sauvegardees. Exporte ta sauvegarde et libere de l'espace.", 6000));

// Saisie 1-tap : champ numerique entoure de gros boutons -/+ (pas de clavier en salle,
// mains moites). value peut etre "" (champ vide = "non renseigne" pour l'appelant).
export function stepper(id, value, step = 1, min = 0) {
  return `<div class="stepper">
    <button type="button" class="step-btn" data-target="${id}" data-inc="${-step}" aria-label="Moins">&minus;</button>
    <input type="number" id="${id}" value="${value}" min="${min}" step="${step}" inputmode="decimal" />
    <button type="button" class="step-btn" data-target="${id}" data-inc="${step}" aria-label="Plus">+</button>
  </div>`;
}
// Delegation globale : un seul listener pour tous les steppers de l'app.
document.addEventListener("click", e => {
  const b = e.target.closest(".step-btn");
  if (!b) return;
  const input = document.getElementById(b.dataset.target);
  if (!input) return;
  const inc = parseFloat(b.dataset.inc);
  const min = input.min !== "" ? parseFloat(input.min) : 0;
  const v = (parseFloat(input.value) || 0) + inc;
  input.value = Math.max(min, Math.round(v * 100) / 100);
});

export function panel(inner) {
  return `<div class="panel"><span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>${inner}</div>`;
}

export function go(hash) { location.hash = hash; }

// Navigation robuste : si la cible == hash courant, location.hash ne declenche pas
// hashchange (donc pas de re-rendu). On force alors le routeur manuellement.
// Corrige le cas "Retour au statut" quand la quete a ete lancee via Reprendre (hash deja #status).
export function navTo(hash) {
  const target = hash.startsWith("#") ? hash : "#" + hash;
  if (location.hash === target) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = target;
}

// Applique la preference "images visibles" (classe globale lue par le CSS)
export function applyImageVisibility() {
  document.body.classList.toggle("no-images", getSettings().showImages === false);
}

// ---- Figure d'exercice avec bouton cacher/voir PAR exercice ----
// Une fois la posture apprise, l'utilisateur cache l'image de CET exercice
// (memorise dans settings.hiddenExo). Le toggle oeil global reste le master.
function isFigHidden(key) { return !!(getSettings().hiddenExo || {})[key]; }

export function exoFigure(key, src, alt, cls = "exo-figure") {
  const hidden = isFigHidden(key);
  return `<figure class="${cls}${hidden ? " img-off" : ""}" data-fig="${esc(key)}">
    <img loading="lazy" alt="${esc(alt)}" src="${src}" onerror="this.closest('figure').remove()" />
    <button type="button" class="fig-toggle" data-fig-toggle="${esc(key)}">
      <i class="ti ${hidden ? "ti-eye" : "ti-eye-off"}"></i> ${hidden ? "VOIR L'IMAGE" : "Cacher"}
    </button>
  </figure>`;
}

// Synchronise une figure dont l'image change dynamiquement (lecteur de seance)
export function syncFigure(figEl, key) {
  if (!figEl) return;
  const hidden = isFigHidden(key);
  figEl.dataset.fig = key;
  figEl.classList.toggle("img-off", hidden);
  const b = figEl.querySelector("[data-fig-toggle]");
  if (b) {
    b.dataset.figToggle = key;
    b.innerHTML = `<i class="ti ${hidden ? "ti-eye" : "ti-eye-off"}"></i> ${hidden ? "VOIR L'IMAGE" : "Cacher"}`;
  }
}

// Delegation globale : un seul listener pour tous les boutons cacher/voir
document.addEventListener("click", e => {
  const b = e.target.closest("[data-fig-toggle]");
  if (!b) return;
  const key = b.dataset.figToggle;
  const map = Object.assign({}, getSettings().hiddenExo);
  if (map[key]) delete map[key]; else map[key] = true;
  setSetting("hiddenExo", map);
  document.querySelectorAll(`[data-fig="${CSS.escape(key)}"]`).forEach(f => syncFigure(f, key));
});

// Barre superieure : retour + titre + toggle images (oeil)
export function setHeader(title, showBack) {
  let h = document.getElementById("topbar");
  if (!h) { h = document.createElement("div"); h.id = "topbar"; document.body.insertBefore(h, document.body.firstChild); }
  h.className = "topbar";
  h.style.display = "flex";
  applyImageVisibility();
  const imgOn = getSettings().showImages !== false;
  h.innerHTML = `
    ${showBack ? '<button class="tb-btn" id="tb-back" aria-label="Retour"><i class="ti ti-chevron-left"></i></button>' : '<span class="tb-btn" style="visibility:hidden"></span>'}
    <span class="tb-title">${esc(title)}</span>
    <button class="tb-btn" id="tb-img" aria-label="Afficher ou cacher les images" title="Images"><i class="ti ${imgOn ? "ti-photo" : "ti-photo-off"}"></i></button>`;
  if (showBack) document.getElementById("tb-back").addEventListener("click", () => {
    if (history.length > 1) history.back(); else go("#status");
  });
  document.getElementById("tb-img").addEventListener("click", () => {
    setSetting("showImages", getSettings().showImages === false); // toggle
    applyImageVisibility();
    document.querySelector("#tb-img i").className = "ti " + (getSettings().showImages !== false ? "ti-photo" : "ti-photo-off");
  });
}

export function hideHeader() {
  const h = document.getElementById("topbar");
  if (h) h.style.display = "none";
}

// File de pop-ups "System" plein ecran (rang up, niveau, titre, serie)
function eventContent(ev) {
  if (ev.type === "rank") return { tag: "RANG SUPERIEUR", lead: "Ta capacite reelle franchit un palier", main: `[ ${ev.from} ] &nbsp;&#9654;&#9654;&nbsp; [ ${ev.to} ]`, sub: "Standards de force atteints" };
  if (ev.type === "level") return { tag: "NIVEAU SUPERIEUR", lead: "Ton investissement grandit", main: `NIVEAU ${ev.level}`, sub: "" };
  if (ev.type === "title") return { tag: "NOUVEAU TITRE", lead: "Titre debloque", main: `[ ${esc(ev.label)} ]`, sub: `${esc(ev.hint)} &middot; +${ev.xp} XP` };
  if (ev.type === "streak") return { tag: "SERIE", lead: "Discipline recompensee", main: `${ev.days} JOURS`, sub: "Ne lache rien" };
  return { tag: "SYSTEM", lead: "", main: "", sub: "" };
}

export function showSystemEvents(events, onDone) {
  const queue = (events || []).slice();
  if (!queue.length) { if (onDone) onDone(); return; }

  const overlay = document.createElement("div");
  overlay.style.cssText = "position:fixed;inset:0;z-index:100;background:rgba(2,6,14,0.92);display:flex;align-items:center;justify-content:center;backdrop-filter:blur(3px)";
  document.body.appendChild(overlay);

  let i = 0;
  function render() {
    const ev = queue[i];
    const c = eventContent(ev);
    const isTitle = ev.type === "title";
    const accent = isTitle ? "var(--green)" : "var(--cyan)";
    const glow = isTitle ? "var(--green-glow)" : "var(--cyan)";
    overlay.innerHTML = `
      <div style="position:relative;width:330px;background:rgba(8,18,36,0.95);border:1px solid var(--line-strong);border-radius:6px;padding:24px 20px;box-shadow:0 0 36px rgba(29,155,209,0.4),inset 0 0 30px rgba(29,155,209,0.08);font-family:var(--mono);color:var(--text)">
        <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
        <div style="text-align:center;display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:14px">
          <span style="display:inline-flex;width:24px;height:24px;border:1px solid var(--cyan);border-radius:50%;align-items:center;justify-content:center;color:var(--cyan);text-shadow:var(--glow-text);font-size:13px">!</span>
          <span style="font-family:var(--display);font-size:16px;letter-spacing:4px;color:var(--white);text-shadow:var(--glow-text)">NOTIFICATION</span>
        </div>
        <div class="center faint" style="font-size:11px;margin-bottom:6px">${esc(c.lead)}</div>
        <div class="center" style="font-size:10px;letter-spacing:2px;color:var(--cyan-soft);margin-bottom:12px">${c.tag}</div>
        <div style="border:1px solid ${accent};border-radius:4px;padding:16px;text-align:center;box-shadow:0 0 16px ${isTitle ? "rgba(111,224,74,0.35)" : "rgba(70,212,255,0.3)"};margin-bottom:12px">
          <span style="font-family:var(--display);font-weight:700;font-size:20px;letter-spacing:2px;color:${accent};text-shadow:0 0 12px ${glow}">${c.main}</span>
        </div>
        ${c.sub ? `<div class="center faint" style="font-size:11px;margin-bottom:14px">${c.sub}</div>` : '<div style="height:8px"></div>'}
        <button class="btn" id="ev-ok">${i < queue.length - 1 ? "SUIVANT" : "OK"}</button>
      </div>`;
    overlay.querySelector("#ev-ok").addEventListener("click", () => {
      i++;
      if (i >= queue.length) { overlay.remove(); if (onDone) onDone(); }
      else render();
    });
  }
  render();
}

// ---- Vignette de demo (carte d'exercice) ----
// Animation 2 images en petit format ; un toucher ouvre la fiche demo (grande animation,
// lien YouTube, consignes). Sans animation : icone, la fiche renvoie vers la video.
export function exoThumb(exo) {
  const hidden = isFigHidden(exo.id);
  return `<button type="button" class="thumb${hidden ? " img-off" : ""}" data-demo="${esc(exo.id)}" data-thumb="${esc(exo.id)}" aria-label="Voir la demo : ${esc(exo.name)}">
    <img loading="lazy" alt="" src="${exoImageUrl(exo)}" onerror="this.closest('.thumb').classList.add('no-demo');this.remove()" />
    <i class="ti ti-player-play thumb-ic" aria-hidden="true"></i>
  </button>`;
}

function thumbToggleLabel(hidden) {
  return `<i class="ti ${hidden ? "ti-eye" : "ti-eye-off"}"></i> ${hidden ? "Montrer l'animation dans la liste" : "Masquer l'animation dans la liste"}`;
}

let demoReturnFocus = null;
export function closeDemo() {
  const el = document.querySelector(".demo-sheet");
  if (!el) return;
  el.remove();
  document.body.style.overflow = "";
  if (demoReturnFocus && document.contains(demoReturnFocus)) demoReturnFocus.focus();
  demoReturnFocus = null;
}

// Nom anglais d'abord (c'est ce qui est ecrit sur les machines), le francais au toucher.
export function nameSwap(en, fr) {
  if (!en || en === fr) return esc(fr);
  return `<button type="button" class="name-swap" data-en="${esc(en)}" data-fr="${esc(fr)}" title="Toucher : nom en francais">${esc(en)}</button>`;
}
// Exercice de salle : anglais + francais au toucher ; kettlebell et poids du corps : francais seul
export const exoLabel = (exo, fr = exo.name) => exoMode(exo) === "salle" ? nameSwap(exo.en, fr) : esc(fr);
// Meme regle en texte brut (aria-label, "A suivre")
export const exoText = exo => (exoMode(exo) === "salle" && exo.en) || exo.name;
// Capture : le toucher bascule le nom sans ouvrir la carte ni la demo qui l'entoure
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest(".name-swap");
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  const fr = b.classList.toggle("fr");
  b.textContent = fr ? b.dataset.fr : b.dataset.en;
}, true);

export const shortDate = d => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
// Rappel sur chaque exo : ce que tu as fait de plus lourd la derniere fois, et ton record
export function exoMemoHtml(exo) {
  const m = exoMemo(getState().history, exo.id);
  if (!m) return "";
  const rec = m.lastIsBest
    ? ` <span class="memo-rec"><i class="ti ti-trophy"></i> ton record</span>`
    : ` &middot; record <b>${esc(m.best.top)}</b>`;
  return `<div class="exo-memo"><i class="ti ti-history"></i> Derniere fois (${shortDate(m.last.date)}) : <b>${esc(m.last.top)}</b>${rec}</div>`;
}

export function openDemo(id) {
  const exo = allExercises().find(e => e.id === id);
  if (!exo) return;
  closeDemo();
  demoReturnFocus = document.activeElement;
  const cues = (exo.cues || []).map(c => `<li>${esc(c)}</li>`).join("");
  const el = document.createElement("div");
  el.className = "demo-sheet";
  el.innerHTML = `<div class="demo-card" role="dialog" aria-modal="true" aria-labelledby="demo-title">
    <div class="demo-head"><span class="system-tag">DEMO</span>
      <button type="button" class="tb-btn" data-demo-close aria-label="Fermer"><i class="ti ti-x"></i></button></div>
    <h3 id="demo-title" class="demo-title">${exoLabel(exo)}</h3>
    <div class="demo-media">
      <img alt="Demonstration : ${esc(exo.name)}" src="${exoImageUrl(exo)}" onerror="this.parentNode.classList.add('no-demo');this.remove()" />
      <div class="demo-empty"><i class="ti ti-movie-off"></i>Pas d'animation pour cet exercice. La video montre le geste.</div>
    </div>
    <a class="btn yt-btn" href="${videoUrl(exo)}" target="_blank" rel="noopener"><i class="ti ti-brand-youtube"></i> VOIR LA VIDEO SUR YOUTUBE</a>
    ${cues ? `<div class="section-label mt16">EXECUTION</div><ul class="demo-cues">${cues}</ul>` : ""}
    ${exo.safety ? `<div class="safety-box mt8"><i class="ti ti-shield"></i> ${esc(exo.safety)}</div>` : ""}
    <button type="button" class="fig-toggle mt12" data-thumb-toggle="${esc(id)}">${thumbToggleLabel(isFigHidden(id))}</button>
  </div>`;
  document.body.appendChild(el);
  document.body.style.overflow = "hidden";
  el.querySelector("[data-demo-close]").focus();
}

document.addEventListener("click", e => {
  const sheet = document.querySelector(".demo-sheet");
  if (sheet && (e.target === sheet || e.target.closest("[data-demo-close]"))) { closeDemo(); return; }
  const tg = e.target.closest("[data-thumb-toggle]");
  if (tg) {
    const key = tg.dataset.thumbToggle;
    const map = Object.assign({}, getSettings().hiddenExo);
    if (map[key]) delete map[key]; else map[key] = true;
    setSetting("hiddenExo", map);
    document.querySelectorAll(`[data-thumb="${CSS.escape(key)}"]`).forEach(t => t.classList.toggle("img-off", !!map[key]));
    tg.innerHTML = thumbToggleLabel(!!map[key]);
    return;
  }
  const d = e.target.closest("[data-demo]");
  if (d) openDemo(d.dataset.demo);
});
document.addEventListener("keydown", e => { if (e.key === "Escape") closeDemo(); });
