// K-Arise - AJOUTER UNE COURSE a la main : sortie faite avec une autre appli, une montre ou un chrono.
// Date + heure de depart, duree h:mm:ss (allure exacte), rattachement optionnel a une seance du plan
// (coche le bon jour et recale le plan), detection d'un doublon deja importe (Strava ou saisie).
import { getState, recordRun, findSimilarRun } from "./store.js";
import { KIND_LABELS, formatPace, paceToKmh, currentWeek, markDoneDays } from "./running.js";
import { app, esc, toast, panel, showSystemEvents } from "./ui.js";

const KINDS = ["endurance", "tempo", "intervalles", "longue", "course", "test"];
const SOURCES = [
  { v: "autre-appli", label: "Autre appli (Garmin, Nike Run Club, Apple...)" },
  { v: "montre", label: "Montre / chrono" },
  { v: "karise-chrono", label: "Chrono K-Arise" },
  { v: "autre", label: "Autre" }
];

const pad = v => String(v).padStart(2, "0");
const localDateIso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Seances du plan pas encore faites (semaine courante + precedente)
function planChoices(s) {
  const plan = s.running.plan;
  if (!plan) return [];
  markDoneDays(plan, s.history);
  const cw = currentWeek(plan);
  const out = [];
  for (const wn of [cw, cw - 1]) {
    const week = plan.weeks[wn - 1];
    if (!week) continue;
    week.days.forEach((d, i) => { if (!d.done) out.push({ week: wn, day: i, d }); });
  }
  return out;
}

function chips(id, items, onIdx = 0) {
  return `<div class="chips" id="${id}">${items.map((it, i) =>
    `<span class="chip ${i === onIdx ? "on" : ""}" data-v="${esc(it.v)}">${esc(it.label)}</span>`).join("")}</div>`;
}

export function renderRunLog() {
  const s = getState();
  const now = new Date();
  const choices = planChoices(s);

  app().innerHTML = panel(`
    <div class="section-label"><i class="ti ti-pencil-plus"></i> AJOUTER UNE COURSE</div>
    <div class="hint mb8">Course faite avec une autre appli, une montre ou un chrono. Deja sur Strava ? Pas besoin : le sync l'importe tout seul.</div>

    <div class="row gap12">
      <div style="flex:1"><label class="field">Date</label><input type="date" id="lg-date" value="${localDateIso(now)}" max="${localDateIso(now)}" /></div>
      <div style="flex:1"><label class="field">Heure de depart</label><input type="time" id="lg-time" value="${localTime(new Date(now.getTime() - 3600000))}" /></div>
    </div>

    <label class="field">Distance (km)</label>
    <input type="number" id="lg-km" min="0.1" max="100" step="0.01" inputmode="decimal" placeholder="10.2" />

    <label class="field">Duree</label>
    <div class="row gap12">
      <div style="flex:1"><input type="number" id="lg-h" min="0" max="12" inputmode="numeric" placeholder="h" /></div>
      <div style="flex:1"><input type="number" id="lg-m" min="0" max="59" inputmode="numeric" placeholder="min" /></div>
      <div style="flex:1"><input type="number" id="lg-s" min="0" max="59" inputmode="numeric" placeholder="s" /></div>
    </div>
    <div class="hint mb8" id="lg-preview" style="min-height:18px"></div>

    ${choices.length ? `<label class="field">Seance du plan (optionnel)</label>
    <select id="lg-plan">
      <option value="">Aucune (course libre)</option>
      ${choices.map(c => `<option value="${c.week}:${c.day}">S${c.week} &middot; ${esc(c.d.dayName || "")} &middot; ${esc(KIND_LABELS[c.d.kind] || c.d.kind)} &middot; ${c.d.km} km</option>`).join("")}
    </select>` : ""}

    <label class="field">Type de seance</label>
    ${chips("lg-kind", KINDS.map(k => ({ v: k, label: KIND_LABELS[k] })))}

    <label class="field">Enregistree avec</label>
    <select id="lg-src">${SOURCES.map(o => `<option value="${o.v}">${esc(o.label)}</option>`).join("")}</select>

    <div class="row gap12">
      <div style="flex:1"><label class="field">FC moyenne (opt)</label><input type="number" id="lg-hr" min="60" max="220" inputmode="numeric" placeholder="155" /></div>
      <div style="flex:1"><label class="field">D+ (m, opt)</label><input type="number" id="lg-elev" min="0" inputmode="numeric" placeholder="120" /></div>
    </div>

    <label class="field">Effort ressenti</label>
    ${chips("lg-rpe", [{ v: "3", label: "Facile" }, { v: "5", label: "Correct" }, { v: "7", label: "Dur" }, { v: "9", label: "Tres dur" }], 1)}
    <label class="field">Douleur tibias / genoux ?</label>
    ${chips("lg-pain", [{ v: "", label: "Aucune" }, { v: "legere", label: "Legere" }, { v: "forte", label: "Forte" }])}

    <button class="btn green-btn mt16" id="lg-save"><i class="ti ti-check"></i> ENREGISTRER LA COURSE</button>
  `);

  const el = id => document.getElementById(id);
  const num = id => parseFloat(el(id).value) || 0;
  const selectChip = (gid, v) => document.querySelectorAll(`#${gid} .chip`).forEach(c => c.classList.toggle("on", c.dataset.v === v));

  ["lg-kind", "lg-rpe", "lg-pain"].forEach(gid =>
    document.querySelectorAll(`#${gid} .chip`).forEach(chip =>
      chip.addEventListener("click", () => selectChip(gid, chip.dataset.v))));

  const durationSec = () => Math.round(num("lg-h") * 3600 + num("lg-m") * 60 + num("lg-s"));

  const preview = () => {
    const km = num("lg-km"), sec = durationSec();
    el("lg-preview").textContent = km > 0 && sec > 0
      ? `Allure ${formatPace(sec / 60 / km)} (${paceToKmh(sec / 60 / km)})`
      : "";
  };
  ["lg-km", "lg-h", "lg-m", "lg-s"].forEach(id => el(id).addEventListener("input", preview));

  // Choisir une seance du plan pre-remplit son type
  el("lg-plan")?.addEventListener("change", () => {
    const v = el("lg-plan").value;
    if (!v) return;
    const [w, d] = v.split(":").map(Number);
    const c = choices.find(x => x.week === w && x.day === d);
    if (c) selectChip("lg-kind", c.d.kind);
  });

  el("lg-save").addEventListener("click", () => {
    const km = num("lg-km");
    const sec = durationSec();
    if (!(km > 0)) { toast("Indique la distance."); return; }
    if (!(sec > 0)) { toast("Indique la duree."); return; }
    const dateStr = el("lg-date").value;
    if (!dateStr) { toast("Indique la date."); return; }
    const [Y, M, D] = dateStr.split("-").map(Number);
    const [hh, mm] = (el("lg-time").value || "12:00").split(":").map(Number);
    const start = new Date(Y, M - 1, D, hh || 0, mm || 0);
    if (start.getTime() > Date.now() + 5 * 60000) { toast("Cette date est dans le futur."); return; }

    const pace = sec / 60 / km;
    if ((pace < 2.5 || pace > 15) && !confirm(`Allure ${formatPace(pace)} inhabituelle : verifie distance et duree. Enregistrer quand meme ?`)) return;

    const planVal = el("lg-plan") ? el("lg-plan").value : "";
    const [planWeek, planDay] = planVal ? planVal.split(":").map(Number) : [null, null];
    const data = {
      date: start.toISOString(), distanceKm: km, durationSec: sec, durationMin: sec / 60,
      avgHr: num("lg-hr") || null, elevation: num("lg-elev") || null,
      kind: document.querySelector("#lg-kind .chip.on")?.dataset.v || null,
      rpeScore: parseInt(document.querySelector("#lg-rpe .chip.on")?.dataset.v) || 5,
      pain: document.querySelector("#lg-pain .chip.on")?.dataset.v || null,
      source: "manual", app: el("lg-src").value, planWeek, planDay
    };

    const similar = findSimilarRun(data);
    if (similar) {
      const when = new Date(similar.date).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      const src = similar.source === "strava" ? "importee de Strava" : "deja enregistree";
      if (!confirm(`Une course proche est ${src} (${similar.run.distanceKm} km, ${when}). L'ajouter quand meme ?`)) return;
    }

    const result = recordRun(data);
    const parts = [`Course ajoutee : +${result.gained} XP`];
    if (result.isPacePr) parts.push("PR d'allure !");
    if (result.planAdapted) parts.push(result.planAdapted);
    toast(parts.join(" · "), result.planAdapted ? 6000 : 3000);
    // replace : le retour arriere ne ramene pas sur un formulaire deja valide
    showSystemEvents(result.events, () => location.replace("#course"));
  });
}
