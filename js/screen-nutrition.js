// K-Arise - REPAS : journal du jour, recette composee avec le frigo, recettes de la base, objectifs
import {
  getState, saveState, bodyNutritionPlan,
  addMeal, deleteMeal, mealsOn, dayTotals, weekMeals, recentMeals, dayKey, setPrice,
  addActivity, deleteActivity, activitiesOn, activityKcalOn
} from "./store.js";
import {
  loadRecipes, selectRecipes, computeNeeds, recipeVideoUrl, recipePhotoUrl, recipeImageUrl,
  INGREDIENTS, ingredientLabel, GOAL_LABELS, FOOD, composeFridgeMeals, mealTarget, portionLabel,
  dayPlan, shoppingList, recipeTarget, ACTIVITIES, activityNetKcal, withActivity, parseMealText
} from "./nutrition.js";
import { app, esc, panel, toast, exoFigure } from "./ui.js";

// Choix gardes le temps de la session (revenir sur l'ecran ne remet pas tout a zero)
const ui = { mode: "repas", style: null, idea: 0, formOpen: false, actOpen: false, variant: 0, variantDay: null, range: "jour", pantryOpen: null };


const RAW = new Set(["poulet", "boeuf-hache", "saumon", "riz", "pates", "quinoa", "patate-douce", "flocons-avoine"]);
const COOKED = new Set(["lentilles", "pois-chiches", "haricots-rouges"]);
const PORTIONS = [0.5, 1, 1.5, 2];
const fmtPortion = p => (p === 0.5 ? "&frac12;" : p === 1.5 ? "1&frac12;" : String(p));
const n0 = v => Math.round(v).toLocaleString("fr-FR");
const eur = v => v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " \u20ac";
const ingLabel = k => ingredientLabel(k) + (RAW.has(k) ? " (cru)" : COOKED.has(k) ? " (cuit)" : "");
const itemsList = items => items.map(([k, g]) => `<li><span class="white">${esc(ingLabel(k))}</span><span class="faint">${esc(portionLabel(k, g))}${FOOD[k].unit ? " &middot; " + g + " g" : ""}</span></li>`).join("");

function metricCard(label, value, unit) {
  return `<div class="nu-metric"><div class="white nu-metric-v">${value}<span class="faint"> ${esc(unit)}</span></div>
    <div class="faint nu-metric-l">${esc(label)}</div></div>`;
}

function meter(label, got, target, unit) {
  const pct = target ? Math.min(100, got / target * 100) : 0;
  const done = target && got >= target * 0.95;
  return `<div class="bar-label mt12"><span>${esc(label)}</span><span class="${done ? "green" : ""}">${n0(got)} / ${n0(target)} ${esc(unit)}</span></div>
    <div class="bar ${done ? "green" : "amber"}"><span style="width:${pct.toFixed(0)}%"></span></div>`;
}

export function renderNutrition() {
  const s = getState();
  const last = s.history[0] || null;
  const bodyPlan = bodyNutritionPlan();
  const sportKcal = activityKcalOn();
  const needs = withActivity(computeNeeds(s.profile, last, bodyPlan), sportKcal);
  const rerender = () => { const y = window.scrollY; renderNutrition(); window.scrollTo(0, y); };
  const excluded = [];
  let selected = null;

  // ---------- Journal du jour ----------
  function journalHtml() {
    const today = mealsOn();
    const tot = dayTotals();
    const rows = today.map(m => `<div class="meal-row">
        <div class="meal-main"><span class="white">${esc(m.name)}</span>
          <span class="faint meal-meta">${new Date(m.date).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} &middot; ${n0(m.kcal)} kcal &middot; ${m.protein} g prot</span></div>
        <button class="meal-del" data-del="${esc(m.id)}" aria-label="Supprimer ${esc(m.name)}"><i class="ti ti-x"></i></button>
      </div>`).join("");
    const recent = recentMeals(6).filter(r => !today.some(t => t.name === r.name));
    const recentHtml = recent.length ? `<div class="faint nu-cap mt12">ENCORE UNE FOIS ?</div>
      <div class="chips">${recent.map((r, i) => `<button type="button" class="chip" data-recent="${i}"><i class="ti ti-plus"></i> ${esc(r.name)} <span class="faint">${n0(r.kcal)} kcal</span></button>`).join("")}</div>` : "";
    const week = weekMeals();
    const hit = week.filter(d => d.protein >= needs.daily.protein * 0.95).length;
    const days = week.map(d => {
      const h = Math.min(100, d.protein / Math.max(1, needs.daily.protein) * 100);
      const lbl = d.date.toLocaleDateString("fr-FR", { weekday: "narrow" });
      return `<div class="wk-day" title="${esc(d.date.toLocaleDateString("fr-FR"))} : ${d.protein} g"><div class="wk-col"><span class="${h >= 95 ? "ok" : ""}" style="height:${h.toFixed(0)}%"></span></div><div class="faint">${esc(lbl)}</div></div>`;
    }).join("");
    return panel(`
      <div class="section-label"><i class="ti ti-notebook"></i> AUJOURD'HUI</div>
      ${meter("PROTEINES", tot.protein, needs.daily.protein, "g")}
      ${meter("CALORIES", tot.kcal, needs.daily.kcal, "kcal")}
      ${tot.count ? `<div class="hint faint">Glucides ${n0(tot.carbs)} g &middot; lipides ${n0(tot.fat)} g (quand ils sont connus).</div>` : ""}
      <div class="mt12">${rows || `<div class="hint">Rien de note aujourd'hui. Ajoute un repas : recette du frigo, recette de la base ou saisie rapide.</div>`}</div>
      ${recentHtml}
      ${sportHtml()}
      <button class="btn ghost mt12" id="nu-add-toggle" aria-expanded="${ui.formOpen}"><i class="ti ti-pencil-plus"></i> NOTER UN REPAS A LA MAIN</button>
      <div id="nu-add-form"${ui.formOpen ? "" : " hidden"}>
        <label class="field" for="nu-f-paste">Coller l'analyse de Claude (option)</label>
        <input type="text" id="nu-f-paste" placeholder="Ex. : Poulet riz | 720 kcal | 45 g P | 70 g G | 22 g L" />
        <div class="hint faint">Envoie la photo de ton plat a Claude dans le chat, colle sa ligne ici : les champs se remplissent.</div>
        <label class="field" for="nu-f-name">Repas</label>
        <input type="text" id="nu-f-name" maxlength="80" placeholder="Ex. : sandwich poulet, resto..." />
        <div class="row gap12">
          <div style="flex:1"><label class="field" for="nu-f-kcal">Calories</label><input type="number" id="nu-f-kcal" inputmode="numeric" min="0" /></div>
          <div style="flex:1"><label class="field" for="nu-f-p">Proteines (g)</label><input type="number" id="nu-f-p" inputmode="numeric" min="0" /></div>
        </div>
        <div class="row gap12">
          <div style="flex:1"><label class="field" for="nu-f-c">Glucides (g, option)</label><input type="number" id="nu-f-c" inputmode="numeric" min="0" /></div>
          <div style="flex:1"><label class="field" for="nu-f-f">Lipides (g, option)</label><input type="number" id="nu-f-f" inputmode="numeric" min="0" /></div>
        </div>
        <button class="btn green-btn mt12" id="nu-f-save"><i class="ti ti-check"></i> AJOUTER AU JOURNAL</button>
        <div class="hint faint">Les valeurs sont souvent sur l'emballage (pour 100 g : multiplie par le poids mange).</div>
      </div>
      <div class="faint nu-cap mt16">PROTEINES SUR 7 JOURS &middot; ${hit}/7 A LA CIBLE</div>
      <div class="wk-strip">${days}</div>
    `);
  }

  // ---------- Sport en plus du programme ----------
  function sportHtml() {
    const acts = activitiesOn();
    const kg = s.profile.weightKg || 75;
    const rows = acts.map(a => `<div class="meal-row">
        <div class="meal-main"><span class="white"><i class="ti ti-ball-football"></i> ${esc(a.label)}</span>
          <span class="faint meal-meta">${a.min} min &middot; +${n0(a.kcal)} kcal a manger</span></div>
        <button class="meal-del" data-act-del="${esc(a.id)}" aria-label="Supprimer ${esc(a.label)}"><i class="ti ti-x"></i></button>
      </div>`).join("");
    const opts = ACTIVITIES.map(a => `<option value="${a.key}">${esc(a.label)}</option>`).join("");
    return `
      <div class="faint nu-cap mt16">SPORT EN PLUS AUJOURD'HUI${sportKcal ? ` &middot; <span class="green">+${n0(sportKcal)} kcal ajoutees a ton objectif</span>` : ""}</div>
      ${rows}
      <button class="btn ghost mt8" id="nu-act-toggle" aria-expanded="${ui.actOpen}"><i class="ti ti-run"></i> NOTER DU SPORT EN PLUS</button>
      <div id="nu-act-form"${ui.actOpen ? "" : " hidden"}>
        <div class="row gap12">
          <div style="flex:2"><label class="field" for="nu-act-type">Activite</label><select id="nu-act-type">${opts}</select></div>
          <div style="flex:1"><label class="field" for="nu-act-min">Minutes</label><input type="number" id="nu-act-min" inputmode="numeric" min="1" max="600" value="60" /></div>
        </div>
        <div class="hint" id="nu-act-preview"></div>
        <button class="btn green-btn mt8" id="nu-act-save"><i class="ti ti-check"></i> AJOUTER LE SPORT</button>
        <div class="hint faint">Tes seances K-Arise sont deja comptees dans ton objectif : note ici seulement le sport en plus (futsal, velo...). Les calories en plus vont aux glucides, les proteines ne changent pas. Calcul : MET du Compendium des activites physiques x ${n0(kg)} kg x duree, moins la depense de repos.</div>
        <div class="hint faint">Quelques pompes ou squats ? Note-les aussi dans <a href="#libre">SEANCE LIBRE</a> : tes series comptent alors pour ta progression.</div>
      </div>`;
  }

  // ---------- Menu du jour + courses ----------
  const today = dayKey();
  if (ui.variantDay !== today) { ui.variant = 0; ui.variantDay = today; }
  const plan = () => dayPlan({ needs, pantry: s.pantry, dayKey: today, variant: ui.variant });

  function menuHtml() {
    const p = plan();
    const weekPlans = ui.range === "semaine"
      ? [p].concat([1, 2, 3, 4, 5, 6].map(i => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + i);
          return dayPlan({ needs, pantry: s.pantry, dayKey: dayKey(d) }); }))
      : [p];
    const shop = shoppingList(weekPlans, s.pantry, s.settings.prices);
    const dayCost = shoppingList([p], s.pantry, s.settings.prices).costEaten;
    const meals = p.meals.map((m, i) => `<details class="nu-day-meal">
        <summary><span class="nu-slot">${esc(m.label.toUpperCase())}</span><span class="white">${esc(m.name)}</span>
          <span class="faint meal-meta">${n0(m.kcal)} kcal &middot; ${m.protein} g prot</span></summary>
        <ul class="nu-items">${itemsList(m.items)}</ul>
        <ol class="hint nu-steps">${m.steps.map(st => `<li>${esc(st)}</li>`).join("")}</ol>
        <button class="btn ghost small mt8" data-plan-eat="${i}"><i class="ti ti-check"></i> JE LE MANGE</button>
      </details>`).join("");
    const toBuy = shop.lines.filter(l => !l.home);
    const byStore = {};
    toBuy.forEach(l => { (byStore[l.store] = byStore[l.store] || []).push(l); });
    const shopHtml = Object.keys(byStore).length
      ? Object.entries(byStore).map(([store, lines]) => `<div class="faint nu-cap">${esc(store.toUpperCase())} &middot; ${eur(lines.reduce((t, l) => t + l.cost, 0))}</div>
          ${lines.map(l => `<div class="shop-row"><span class="white">${esc(l.label)}</span><span class="faint">${l.packs} x ${esc(l.pack)}</span><span class="shop-cost">${eur(l.cost)}</span></div>`).join("")}`).join("")
      : `<div class="hint green">Tout est deja chez toi.</div>`;
    // Deja chez soi : on montre la quantite utile pour verifier le stock (huile : toujours supposee la)
    const home = shop.lines.filter(l => l.home && l.key !== "huile-olive" && l.key !== "miel")
      .map(l => `${esc(l.label)} (${esc(portionLabel(l.key, l.needG))})`).join(", ");
    const priceRows = shop.lines.map(l => `<div class="shop-row"><label class="white" for="pr-${l.key}">${esc(l.label)}</label><span class="faint">${esc(l.pack)}</span>
        <input type="number" id="pr-${l.key}" data-price="${l.key}" inputmode="decimal" step="0.01" min="0" value="${l.price}" aria-label="Prix ${esc(l.label)} en euros" /></div>`).join("");
    const t = p.totals;
    return panel(`
      <div class="section-label"><i class="ti ti-calendar-event"></i> MENU DU JOUR &middot; ${esc(new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }).toUpperCase())}</div>
      <div class="hint mb8">4 repas cales sur ta cible, avec des produits Picard et Leclerc, en priorite ce que tu as deja.${p.fishDay ? ` Jour poisson ${p.fishDay} (2 fois par semaine, dont un gras).` : ""}</div>
      <div class="nu-grid4">${metricCard("kcal", n0(t.kcal), "/" + n0(needs.daily.kcal))}${metricCard("Prot.", t.protein, "/" + needs.daily.protein + " g")}${metricCard("Fibres", t.fiber, "/30 g")}${metricCard("Cout", eur(dayCost), "")}</div>
      ${meals}
      <button class="btn ghost mt12" id="menu-next"><i class="ti ti-refresh"></i> AUTRE MENU POUR AUJOURD'HUI</button>
      <div class="section-label mt16"><i class="ti ti-shopping-cart"></i> COURSES</div>
      <div class="seg" role="group" aria-label="Periode des courses">
        <button type="button" data-range="jour" aria-pressed="${ui.range === "jour"}">CE MENU</button>
        <button type="button" data-range="semaine" aria-pressed="${ui.range === "semaine"}">7 JOURS</button>
      </div>
      ${shopHtml}
      <div class="shop-total"><span>A acheter</span><span class="white">${eur(shop.costToBuy)}</span></div>
      <div class="hint faint">Ce que tu manges coute environ ${eur(shop.costEaten / weekPlans.length)} par jour (au prorata des paquets).${home ? " Deja chez toi, verifie qu'il t'en reste assez : " + home + "." : ""}</div>
      <button class="btn ghost mt8" id="shop-copy"${toBuy.length ? "" : " disabled"}><i class="ti ti-copy"></i> COPIER LA LISTE</button>
      <details class="mt12">
        <summary class="section-label clickable"><i class="ti ti-receipt"></i> MODIFIER LES PRIX</summary>
        <div class="hint mb8">Prix estimes fin 2026 : ils changent selon le magasin et les promos. Corrige-les avec ton ticket, l'app s'en souvient.</div>
        ${priceRows}
      </details>
    `);
  }

  function bindMenu() {
    const p = plan();
    document.querySelectorAll("[data-plan-eat]").forEach(b => b.addEventListener("click", () => {
      const m = p.meals[Number(b.dataset.planEat)];
      addMeal({ name: m.name, kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, source: "menu" });
      toast("Ajoute au journal : " + m.name);
      render();
    }));
    document.getElementById("menu-next").addEventListener("click", () => { ui.variant++; render(); });
    document.querySelectorAll("[data-range]").forEach(b => b.addEventListener("click", () => { ui.range = b.dataset.range; render(); }));
    document.getElementById("shop-copy")?.addEventListener("click", async () => {
      const lines = [...document.querySelectorAll(".shop-row")].filter(r => !r.querySelector("input"))
        .map(r => r.innerText.replace(/\s*\n\s*/g, " - "));
      const txt = "Courses K-Arise (" + (ui.range === "semaine" ? "7 jours" : "menu du jour") + ")\n" + lines.join("\n");
      try { await navigator.clipboard.writeText(txt); toast("Liste copiee (" + lines.length + " produits)"); }
      catch (e) { toast("Copie impossible : note-la depuis l'ecran.", 3500); }
    });
    document.querySelectorAll("[data-price]").forEach(inp => inp.addEventListener("change", () => {
      setPrice(inp.dataset.price, inp.value === "" ? null : inp.value);
      render();
    }));
  }

  // ---------- Recette du frigo ----------
  function fridgeHtml() {
    const cats = {};
    INGREDIENTS.forEach(i => { (cats[i.cat] = cats[i.cat] || []).push(i); });
    const pantryHtml = Object.entries(cats).map(([cat, items]) =>
      `<div class="faint nu-cap">${esc(cat.toUpperCase())}</div>
       <div class="chips">${items.map(i => `<button type="button" class="chip ${s.pantry.includes(i.key) ? "on" : ""}" data-ing="${i.key}" aria-pressed="${s.pantry.includes(i.key)}">${esc(i.label)}</button>`).join("")}</div>`
    ).join("");
    const seg = (name, opts, cur) => `<div class="seg" role="group" aria-label="${esc(name)}">${opts.map(([v, l]) =>
      `<button type="button" data-${name}="${v}" aria-pressed="${cur === v}">${esc(l)}</button>`).join("")}</div>`;
    return panel(`
      <div class="section-label"><i class="ti ti-fridge"></i> MON FRIGO &rarr; RECETTE</div>
      <div class="hint mb8">Coche ce que tu as. Le Systeme compose un repas avec, en grammes, cale sur tes proteines et tes calories.</div>
      ${seg("mode", [["repas", "REPAS"], ["collation", "COLLATION"], ["reste", "CE QU'IL ME MANQUE"]], ui.mode)}
      ${seg("style", [["", "LES DEUX"], ["sale", "SALE"], ["sucre", "SUCRE"]], ui.style || "")}
      <div id="fridge-card"></div>
      <details class="nu-pantry mt12"${(ui.pantryOpen ?? !s.pantry.length) ? " open" : ""}>
        <summary class="section-label clickable"><i class="ti ti-checklist"></i> CE QUE J'AI (${s.pantry.length})</summary>
        <div id="nu-pantry">${pantryHtml}</div>
      </details>
    `);
  }

  function fridgeCard() {
    const target = mealTarget(needs, ui.mode, dayTotals());
    const ideas = composeFridgeMeals({ pantry: s.pantry, target, style: ui.style });
    const el = document.getElementById("fridge-card");
    if (!ideas.length) {
      el.innerHTML = `<div class="hint orange"><i class="ti ti-info-circle"></i> Coche au moins une source de proteines${ui.style === "sucre" ? " pour le sucre (fromage blanc, yaourt grec, whey)" : ui.style === "sale" ? " pour le sale (oeufs, poulet, thon, lentilles...)" : " (oeufs, poulet, thon, fromage blanc...)"} dans la liste ci-dessous.</div>`;
      return;
    }
    const m = ideas[ui.idea % ideas.length];
    const items = itemsList(m.items);
    const low = m.kcal < target.kcal * 0.75
      ? `<div class="hint orange"><i class="ti ti-alert-triangle"></i> ${n0(m.kcal)} kcal sur ${n0(target.kcal)} vises : ajoute un feculent (riz, pates, pain, avoine) si tu en as.</div>` : "";
    el.innerHTML = `
      <div class="nu-idea">
        <div class="faint nu-cap">IDEE ${ui.idea % ideas.length + 1} / ${ideas.length} &middot; CIBLE ${target.protein} G PROT, ${n0(target.kcal)} KCAL</div>
        <div class="white nu-idea-name">${esc(m.name)}</div>
        <ul class="nu-items">${items}</ul>
        <div class="nu-grid4">${metricCard("kcal", n0(m.kcal), "")}${metricCard("Prot.", m.protein, "g")}${metricCard("Gluc.", m.carbs, "g")}${metricCard("Lip.", m.fat, "g")}</div>
        ${low}
        <ol class="hint nu-steps">${m.steps.map(st => `<li>${esc(st)}</li>`).join("")}</ol>
        <div class="btn-row mt12">
          <button class="btn green-btn" id="fr-eat"><i class="ti ti-check"></i> JE LE MANGE</button>
          <button class="btn ghost" id="fr-next"${ideas.length > 1 ? "" : " disabled"}><i class="ti ti-refresh"></i> AUTRE IDEE</button>
        </div>
        <div class="hint faint">Valeurs moyennes (tables Ciqual), feculents et viandes peses crus.</div>
      </div>`;
    document.getElementById("fr-eat").addEventListener("click", () => {
      addMeal({ name: m.name, kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, source: "frigo" });
      toast("Ajoute au journal : " + m.name);
      ui.idea = 0;
      render();
    });
    document.getElementById("fr-next").addEventListener("click", () => { ui.idea++; fridgeCard(); });
  }

  // ---------- Recettes de la base ----------
  function recipeRow(item) {
    const r = item.recipe;
    const right = item.makeable
      ? '<span class="green"><i class="ti ti-circle-check"></i> realisable</span>'
      : `<span class="faint">manque : ${esc(item.missing.map(ingredientLabel).join(", "))}</span>`;
    const sub = item.subs.length
      ? ` <span class="orange">&middot; remplace par ${esc(item.subs.map(su => ingredientLabel(su.replaceWith)).join(", "))} ?</span>` : "";
    return `<div class="recipe-row clickable" data-rid="${r.id}" role="button" tabindex="0">
      <span class="white">${esc(r.name)}</span>
      <span class="recipe-row-meta">${right}${sub} &middot; ${item.scaled ? item.scaled.protein : r.protein}g prot</span>
    </div>`;
  }

  function recipeListHtml(makeable, almost, list, hasPantry) {
    if (!hasPantry) return `<div class="section-label mt16"><i class="ti ti-list-search"></i> AUTRES RECETTES</div>${list.slice(0, 6).map(recipeRow).join("")}`;
    const mk = makeable.length
      ? `<div class="section-label mt16"><i class="ti ti-circle-check"></i> REALISABLES MAINTENANT (${makeable.length})</div>${makeable.map(recipeRow).join("")}`
      : "";
    const al = almost.length
      ? `<div class="section-label mt16"><i class="ti ti-shopping-cart"></i> PRESQUE (il manque 1-2)</div>${almost.slice(0, 5).map(recipeRow).join("")}`
      : "";
    return mk + al;
  }

  function recipeCard(item) {
    const r = item.recipe;
    const sc = item.scaled;
    const mac = sc || r;
    const tgt = sc ? recipeTarget(r, needs) : null;
    const scaledList = sc ? `<ul class="nu-items">${sc.items.map(([k, g]) => {
        const miss = item.missing.includes(k);
        return `<li><span class="${miss ? "orange" : "white"}">${miss ? '<i class="ti ti-x"></i> ' : ""}${esc(ingLabel(k))}</span><span class="faint">${esc(portionLabel(k, g))}${FOOD[k].unit ? " &middot; " + g + " g" : ""}</span></li>`;
      }).join("")}</ul>${(r.extras || []).length ? `<div class="hint faint">Plus : ${r.extras.map(esc).join(", ")}.</div>` : ""}` : "";
    const src = r.source ? `<div class="hint faint mt8"><i class="ti ti-book"></i> D'apres <a href="${esc(r.source.url)}" target="_blank" rel="noopener">${esc(r.source.title)}</a> (${esc(r.source.site)}, ${esc(r.source.rating)}). Adapte : ${esc(r.source.adapted)}</div>` : "";
    const ings = r.ingredients.map(i => {
      const miss = item.missing.includes(i);
      return `<span class="chip ${miss ? "" : "on"}" style="cursor:default">${miss ? '<i class="ti ti-x"></i> ' : ""}${esc(ingredientLabel(i))}</span>`;
    }).join("");
    const missWarn = item.makeable || !s.pantry.length ? "" :
      `<div class="hint orange mt8"><i class="ti ti-alert-triangle"></i> Il te manque : ${item.missing.map(m => esc(ingredientLabel(m))).join(", ")}.</div>
       <button class="btn ghost mt8" id="nu-shop"><i class="ti ti-shopping-cart"></i> SUPERMARCHE PROCHE + COPIER LA LISTE</button>`;
    const subs = item.subs.length
      ? `<div class="hint mt8"><i class="ti ti-arrows-exchange"></i> Avec ce que tu as : ${item.subs.map(su => `${esc(ingredientLabel(su.missing))} &rarr; <span class="green">${esc(ingredientLabel(su.replaceWith))}</span>`).join(", ")}</div>`
      : "";
    return `
      <div class="section-label"><i class="ti ti-tools-kitchen-2"></i> RECETTE DE LA BASE${item.makeable && s.pantry.length ? ' &middot; <span class="green">realisable</span>' : ""}</div>
      <div class="white nu-idea-name">${esc(r.name)}</div>
      ${exoFigure("recette-" + r.id, recipeImageUrl(r), "Plat : " + r.name)}
      <div class="faint nu-cap"><i class="ti ti-clock"></i> ${r.prepMin} min &middot; ${r.tags.map(esc).join(" &middot; ")}</div>
      <div class="exo-links mb8">
        <a class="vid" href="${recipeVideoUrl(r)}" target="_blank" rel="noopener"><i class="ti ti-brand-youtube"></i> Recette en video</a>
        <a class="vid" href="${recipePhotoUrl(r)}" target="_blank" rel="noopener"><i class="ti ti-photo"></i> Photos du plat</a>
      </div>
      <div class="nu-grid4">${metricCard("kcal", mac.kcal, "")}${metricCard("Prot.", mac.protein, "g")}${metricCard("Gluc.", mac.carbs, "g")}${metricCard("Lip.", mac.fat, "g")}</div>
      <div class="faint nu-cap mt12">INGREDIENTS${tgt ? ` &middot; CALES SUR TON ${r.slot === "collation" ? "EN-CAS" : "REPAS"} (${tgt.protein} G DE PROTEINES, ${n0(tgt.kcal)} KCAL)` : ""}</div>
      ${sc ? scaledList : `<div class="chips">${ings}</div>`}
      ${missWarn}${subs}
      <div class="faint nu-cap mt12">PREPARATION</div>
      <ol class="hint nu-steps">${r.steps.map(st => `<li>${esc(st)}</li>`).join("")}</ol>
      <div class="hint" style="color:var(--cyan-soft)"><i class="ti ti-bulb"></i> ${esc(r.tip)}</div>
      ${src}
      <div class="faint nu-cap mt12">PORTION MANGEE${sc ? " (1 = LES GRAMMES CI-DESSUS)" : ""}</div>
      <div class="seg" role="group" aria-label="Portion">${PORTIONS.map(p => `<button type="button" data-portion="${p}" aria-pressed="${p === 1}">${fmtPortion(p)}</button>`).join("")}</div>
      <div class="btn-row">
        <button class="btn green-btn" id="nu-eat"><i class="ti ti-check"></i> JE LA MANGE</button>
        <button class="btn ghost" id="nu-next"><i class="ti ti-refresh"></i> AUTRE RECETTE</button>
      </div>`;
  }

  function refreshRecipes() {
    const box = document.getElementById("nu-recipes");
    if (!box) return;
    const list = selectRecipes({ needs, pantry: s.pantry, excludeIds: excluded });
    if (!list.length) {
      box.innerHTML = panel('<div class="hint faint">Plus de recette a proposer. Reviens sur l\'ecran pour repartir de zero.</div>');
      return;
    }
    const makeable = list.filter(x => x.makeable);
    const almost = list.filter(x => !x.makeable && !x.suggested && x.missing.length <= 2);
    const main = (selected && list.find(x => x.recipe.id === selected)) || makeable[0] || list[0];
    box.innerHTML = panel(recipeCard(main) + recipeListHtml(makeable, almost.filter(x => x !== main), list.filter(x => x !== main), s.pantry.length > 0));

    let portion = 1;
    box.querySelectorAll("[data-portion]").forEach(b => b.addEventListener("click", () => {
      portion = Number(b.dataset.portion);
      box.querySelectorAll("[data-portion]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    }));
    document.getElementById("nu-eat").addEventListener("click", () => {
      const r = main.recipe;
      const name = r.name + (portion !== 1 ? ` (x${String(portion).replace(".", ",")})` : "");
      const mm = main.scaled || r;
      addMeal({ name, kcal: mm.kcal * portion, protein: mm.protein * portion, carbs: mm.carbs * portion, fat: mm.fat * portion, source: "recette" });
      toast("Ajoute au journal : " + name);
      render();
    });
    document.getElementById("nu-next").addEventListener("click", () => { excluded.push(main.recipe.id); selected = null; refreshRecipes(); });
    document.getElementById("nu-shop")?.addEventListener("click", async () => {
      const items = main.missing.map(ingredientLabel).join(", ");
      try { await navigator.clipboard.writeText("Courses K-Arise : " + items); toast("Liste copiee : " + items, 3500); }
      catch (e) { toast("A acheter : " + items, 4000); }
      window.open("https://www.google.com/maps/search/supermarch%C3%A9", "_blank", "noopener");
    });
    const pick = row => { selected = row.dataset.rid; refreshRecipes(); box.scrollIntoView({ behavior: "smooth" }); };
    box.querySelectorAll("[data-rid]").forEach(row => {
      row.addEventListener("click", () => pick(row));
      row.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(row); } });
    });
  }

  // ---------- Objectifs ----------
  function targetsHtml() {
    const goalOptions = Object.entries(GOAL_LABELS).map(([k, v]) =>
      `<option value="${k}" ${s.profile.nutritionGoal === k ? "selected" : ""}>${esc(v)}</option>`).join("");
    const lastTxt = last
      ? `Derniere quete : ${new Date(last.date).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })} (${last.type === "run" && last.run ? last.run.distanceKm + " km" : (last.exercises || []).length + " exos"}, ${last.durationMin} min).`
      : "Aucune quete enregistree : objectifs calcules sur ton profil.";
    return panel(`
      <div class="section-label"><i class="ti ti-target"></i> OBJECTIFS SUR LA JOURNEE</div>
      <div class="nu-grid2">
        ${metricCard("Energie", n0(needs.daily.kcal), "kcal")}
        ${metricCard("Proteines", needs.daily.protein, "g")}
        ${metricCard("Glucides", needs.daily.carbs, "g")}
        ${metricCard("Lipides", needs.daily.fat, "g")}
        ${metricCard("Eau", (needs.daily.water / 1000).toFixed(1).replace(".", ","), "L")}
        <div><label class="field" for="nu-goal">Objectif</label>
          ${bodyPlan
            ? `<a class="btn ghost small" href="#corps" style="margin:0">${esc(bodyPlan.label)}</a>`
            : `<select id="nu-goal">${goalOptions}</select>`}</div>
      </div>
      <div class="section-label mt16"><i class="ti ti-flame"></i> APRES LA SEANCE</div>
      <div class="hint">${esc(lastTxt)} Vise environ ${needs.post.protein} g de proteines et ${needs.post.carbs} g de glucides dans le repas qui suit.</div>
      <div class="hint faint mt12"><i class="ti ti-book"></i> ${esc(needs.basis)} Le total de la journee compte plus que l'heure exacte ; 3 a 4 repas de 30 a 40 g de proteines chacun aident.</div>
    `);
  }

  function render() {
    app().innerHTML = journalHtml() + menuHtml() + fridgeHtml() + `<div id="nu-recipes">${panel('<div class="hint faint">Chargement des recettes...</div>')}</div>` + targetsHtml();
    bind();
    bindMenu();
    fridgeCard();
    loadRecipes().then(refreshRecipes).catch(() => {
      document.getElementById("nu-recipes").innerHTML = panel('<div class="hint orange">Erreur de chargement des recettes.</div>');
    });
  }

  function bind() {
    document.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => {
      deleteMeal(b.dataset.del); render();
    }));
    const recent = recentMeals(6).filter(r => !mealsOn().some(t => t.name === r.name));
    document.querySelectorAll("[data-recent]").forEach(b => b.addEventListener("click", () => {
      const r = recent[Number(b.dataset.recent)];
      if (!r) return;
      addMeal({ name: r.name, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, source: r.source });
      toast("Ajoute au journal : " + r.name);
      render();
    }));
    document.getElementById("nu-add-toggle").addEventListener("click", e => {
      ui.formOpen = !ui.formOpen;
      document.getElementById("nu-add-form").hidden = !ui.formOpen;
      e.currentTarget.setAttribute("aria-expanded", String(ui.formOpen));
      if (ui.formOpen) document.getElementById("nu-f-name").focus();
    });
    document.getElementById("nu-f-paste").addEventListener("input", e => {
      const p = parseMealText(e.target.value);
      const set = (id, v) => { if (v != null) document.getElementById(id).value = v; };
      set("nu-f-name", p.name); set("nu-f-kcal", p.kcal); set("nu-f-p", p.protein); set("nu-f-c", p.carbs); set("nu-f-f", p.fat);
    });
    document.querySelectorAll("[data-act-del]").forEach(b => b.addEventListener("click", () => {
      deleteActivity(b.dataset.actDel); rerender();
    }));
    const actPreview = () => {
      const type = document.getElementById("nu-act-type").value;
      const min = Number(document.getElementById("nu-act-min").value);
      const k = activityNetKcal(type, min, s.profile.weightKg);
      document.getElementById("nu-act-preview").textContent = k ? `Environ ${n0(k)} kcal depensees en plus : elles s'ajoutent a ton objectif du jour.` : "";
    };
    document.getElementById("nu-act-type").addEventListener("change", actPreview);
    document.getElementById("nu-act-min").addEventListener("input", actPreview);
    actPreview();
    document.getElementById("nu-act-toggle").addEventListener("click", e => {
      ui.actOpen = !ui.actOpen;
      document.getElementById("nu-act-form").hidden = !ui.actOpen;
      e.currentTarget.setAttribute("aria-expanded", String(ui.actOpen));
    });
    document.getElementById("nu-act-save").addEventListener("click", () => {
      const type = document.getElementById("nu-act-type").value;
      const min = Number(document.getElementById("nu-act-min").value);
      if (!(min >= 1 && min <= 600)) { toast("Indique une duree entre 1 et 600 minutes."); return; }
      const a = ACTIVITIES.find(x => x.key === type);
      const act = addActivity({ type, label: a ? a.label : type, min, kcal: activityNetKcal(type, min, s.profile.weightKg) });
      if (!act) { toast("Valeurs invalides."); return; }
      ui.actOpen = false;
      toast(`Ajoute : ${act.label}, +${n0(act.kcal)} kcal a manger aujourd'hui`);
      rerender();
    });
    document.getElementById("nu-f-save").addEventListener("click", () => {
      const val = id => { const v = document.getElementById(id).value; return v === "" ? null : Number(v); };
      const name = document.getElementById("nu-f-name").value.trim();
      const kcal = val("nu-f-kcal");
      if (!name) { toast("Donne un nom au repas."); return; }
      if (kcal == null || !(kcal >= 0)) { toast("Indique les calories (meme approximatives)."); return; }
      const meal = addMeal({ name, kcal, protein: val("nu-f-p") || 0, carbs: val("nu-f-c"), fat: val("nu-f-f"), source: "libre" });
      if (!meal) { toast("Valeurs invalides."); return; }
      ui.formOpen = false;
      toast("Ajoute au journal : " + meal.name);
      render();
    });

    document.querySelector(".nu-pantry").addEventListener("toggle", e => { ui.pantryOpen = e.currentTarget.open; });
    document.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => {
      ui.mode = b.dataset.mode; ui.idea = 0;
      document.querySelectorAll("[data-mode]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      fridgeCard();
    }));
    document.querySelectorAll("[data-style]").forEach(b => b.addEventListener("click", () => {
      ui.style = b.dataset.style || null; ui.idea = 0;
      document.querySelectorAll("[data-style]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      fridgeCard();
    }));
    document.querySelectorAll("#nu-pantry [data-ing]").forEach(chip => chip.addEventListener("click", () => {
      const on = !chip.classList.contains("on");
      chip.classList.toggle("on", on);
      chip.setAttribute("aria-pressed", String(on));
      s.pantry = [...document.querySelectorAll("#nu-pantry [data-ing].on")].map(c => c.dataset.ing);
      saveState();
      document.querySelector(".nu-pantry summary").innerHTML = `<i class="ti ti-checklist"></i> CE QUE J'AI (${s.pantry.length})`;
      ui.idea = 0; excluded.length = 0; selected = null;
      const y = window.scrollY;
      render();
      window.scrollTo(0, y);
    }));
    document.getElementById("nu-goal")?.addEventListener("change", e => {
      s.profile.nutritionGoal = e.target.value;
      saveState();
      renderNutrition();
    });
  }

  render();
}
