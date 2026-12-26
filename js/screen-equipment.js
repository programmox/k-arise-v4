// K-Arise - MATERIEL (inventaire maison + inventaire salle + capture photo locale)
import { getState, saveState, getSettings, setSetting } from "./store.js";
import { EQUIPMENT_LABELS, GYM_PRESET } from "./engine.js";
import { app, esc, toast, panel } from "./ui.js";

const chipsFor = (place, selected) => Object.entries(EQUIPMENT_LABELS)
  .filter(([, v]) => v.where === "both" || v.where === place)
  .map(([k, v]) =>
    `<span class="chip ${selected.includes(k) ? "on" : ""}" data-equip="${k}"><i class="ti ${v.icon} ic"></i>${esc(v.label)}</span>`).join("");

export function renderEquipment() {
  const s = getState();
  const kbWeightsStr = (getSettings().kbWeights || []).join(", ");

  app().innerHTML =
    panel(`
      <div class="center mb16"><div class="title-box">INVENTAIRE</div></div>
      <div class="section-label"><i class="ti ti-home"></i> A LA MAISON</div>
      <div class="hint mb12">Ton arsenal. Le Systeme ne propose que des exos faisables avec ce que tu coches.</div>
      <div class="chips" id="eq-chips">${chipsFor("maison", s.equipment)}</div>
    `) +
    panel(`
      <div class="section-label"><i class="ti ti-building"></i> A LA SALLE</div>
      <div class="hint mb12">Utilise quand tu choisis la salle dans l'ecran Seance. Coche seulement ce que tu as vu sur place.</div>
      <label class="field">Nom de ta salle (reste sur ton telephone)</label>
      <input type="text" id="eq-gymname" maxlength="40" value="${esc(getSettings().gymName || "")}" placeholder="Ma salle" />
      <div class="chips mt12" id="eq-gym-chips">${chipsFor("salle", s.gymEquipment)}</div>
      <button class="btn ghost mt12" id="eq-gym-preset"><i class="ti ti-wand"></i> COCHER UNE SALLE COMPLETE</button>
      <div class="hint faint mt8">Coche halteres, barre, cage a squat, banc, kettlebells, TRX, barre de traction, poulies et les machines guidees les plus courantes. Decoche ensuite ce qui manque dans ta salle.</div>
    `) +
    panel(`
      <button class="btn green-btn" id="eq-save"><i class="ti ti-check"></i> ENREGISTRER L'INVENTAIRE</button>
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
      <div class="hint mb12">Pour la salle, le plus simple : prends les machines en photo et envoie-les a Claude dans le chat. Il te dit quoi cocher. Ici, la photo reste sur ton telephone.</div>
      <input type="file" accept="image/*" capture="environment" id="eq-photo" style="display:none" />
      <button class="btn ghost" id="eq-photo-btn"><i class="ti ti-camera"></i> PRENDRE UNE PHOTO</button>
      <div id="eq-photo-preview" class="mt12"></div>
    `);

  app().querySelectorAll("#eq-chips .chip, #eq-gym-chips .chip").forEach(chip =>
    chip.addEventListener("click", () => chip.classList.toggle("on")));

  app().querySelector("#eq-gym-preset").addEventListener("click", () => {
    app().querySelectorAll("#eq-gym-chips .chip").forEach(c => c.classList.toggle("on", GYM_PRESET.includes(c.dataset.equip)));
    toast("Salle complete cochee. Decoche ce qui manque, puis enregistre.");
  });

  app().querySelector("#eq-save").addEventListener("click", () => {
    s.equipment = [...app().querySelectorAll("#eq-chips .chip.on")].map(c => c.dataset.equip);
    s.gymEquipment = [...app().querySelectorAll("#eq-gym-chips .chip.on")].map(c => c.dataset.equip);
    s.settings.gymName = document.getElementById("eq-gymname").value.trim().slice(0, 40);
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
       <div class="hint faint mt8">Photo chargee localement (non envoyee).</div>`;
  });
}
