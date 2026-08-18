// K-Arise - MATERIEL (inventaire + capture photo locale)
import { getState, saveState, getSettings, setSetting } from "./store.js";
import { EQUIPMENT_LABELS } from "./engine.js";
import { app, esc, toast, panel } from "./ui.js";

export function renderEquipment() {
  const s = getState();
  const equipChips = Object.entries(EQUIPMENT_LABELS).map(([k, v]) =>
    `<span class="chip ${s.equipment.includes(k) ? "on" : ""}" data-equip="${k}"><i class="ti ${v.icon} ic"></i>${esc(v.label)}</span>`).join("");
  const kbWeightsStr = (getSettings().kbWeights || []).join(", ");

  app().innerHTML =
    panel(`
      <div class="center mb16"><div class="title-box">INVENTAIRE</div></div>
      <div class="hint mb12">Ton arsenal. Le Systeme ne propose que des exos faisables avec ce que tu coches.</div>
      <div class="chips" id="eq-chips">${equipChips}</div>
      <button class="btn green-btn mt16" id="eq-save"><i class="ti ti-check"></i> ENREGISTRER L'INVENTAIRE</button>
    `) +
    panel(`
      <div class="section-label"><i class="ti ti-kettlebell"></i> KETTLEBELL</div>
      <label class="field">Poids possedes (kg, separes par des virgules)</label>
      <input type="text" id="eq-kbweights" value="${esc(kbWeightsStr)}" placeholder="8, 12, 16" />
      <div class="hint faint mt8">Utilise pour te suggerer le prochain poids exact quand une charge devient trop facile.</div>
      <div class="row mt12" style="padding:4px 0">
        <span class="dim" style="font-size:13px"><i class="ti ti-filter"></i> Seances 100% kettlebell</span>
        <button class="chip ${getSettings().kettlebellOnly ? "on" : ""}" id="eq-kb-only">${getSettings().kettlebellOnly ? "ACTIVE" : "COUPE"}</button>
      </div>
      <div class="hint faint mt8">Actif : le generateur de quete (express) ne propose que des exercices realisables avec une kettlebell (l'echauffement reste mobilite/poids du corps).</div>
    `) +
    panel(`
      <div class="section-label"><i class="ti ti-camera"></i> SCAN PHOTO DU MATERIEL</div>
      <div class="hint mb12">Prends ton materiel en photo. L'analyse automatique (reconnaissance par IA) s'active a la prochaine etape du projet. Pour l'instant, coche manuellement ci-dessus.</div>
      <input type="file" accept="image/*" capture="environment" id="eq-photo" style="display:none" />
      <button class="btn ghost" id="eq-photo-btn"><i class="ti ti-camera"></i> PRENDRE UNE PHOTO</button>
      <div id="eq-photo-preview" class="mt12"></div>
    `);

  app().querySelectorAll("#eq-chips .chip").forEach(chip =>
    chip.addEventListener("click", () => chip.classList.toggle("on")));

  app().querySelector("#eq-save").addEventListener("click", () => {
    s.equipment = [...app().querySelectorAll("#eq-chips .chip.on")].map(c => c.dataset.equip);
    const weights = document.getElementById("eq-kbweights").value
      .split(",").map(v => parseFloat(v.trim())).filter(v => !isNaN(v) && v > 0).sort((a, b) => a - b);
    setSetting("kbWeights", weights);
    saveState();
    toast("Inventaire mis a jour.");
  });
  document.getElementById("eq-kb-only").addEventListener("click", () => {
    const val = !getSettings().kettlebellOnly;
    setSetting("kettlebellOnly", val);
    document.getElementById("eq-kb-only").classList.toggle("on", val);
    document.getElementById("eq-kb-only").textContent = val ? "ACTIVE" : "COUPE";
  });

  const fileInput = app().querySelector("#eq-photo");
  app().querySelector("#eq-photo-btn").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const f = fileInput.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    app().querySelector("#eq-photo-preview").innerHTML =
      `<img src="${url}" style="width:100%;border-radius:4px;border:1px solid var(--line)" />
       <div class="hint faint mt8">Photo chargee localement (non envoyee). Reconnaissance IA a venir.</div>`;
  });
}
