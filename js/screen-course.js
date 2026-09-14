// K-Arise - onglet COURSE ("Quetes d'exploration") : saisie de runs, plan d'entrainement, historique.
import { getState, saveState, recordRun, getRuns, deleteSession, painStatus, interferenceForRun, trainingLoad } from "./store.js";
import { RUN_GOALS, KIND_LABELS, formatPace, paceToKmh, scheduleDays, STRETCHES, estimateFitness, generatePlan, currentWeek, nextWorkout, hrFeedback, estimateFcMax, canIntensify, intensifyPlan, canRecalibrate, recalibratePlan, planStart } from "./running.js";
import { app, esc, toast, panel, go, showSystemEvents, exoFigure } from "./ui.js";
import { isConfigured, isConnected, sync as stravaSync } from "./strava.js";
import { renderRunLive } from "./screen-run-live.js";

let showFullPlan = false;

function fmtDate(iso) {
  return new Date(iso).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
}

// "YYYY-MM-DD" du jour en heure LOCALE (toISOString seul = UTC, peut donner la veille/le lendemain)
function todayIso() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function agoLabel(iso) {
  if (!iso) return null;
  const h = Math.round((Date.now() - new Date(iso).getTime()) / 3600000);
  if (h < 1) return "il y a moins d'1h";
  if (h < 48) return `il y a ${h}h`;
  return `il y a ${Math.round(h / 24)}j`;
}

// ---------- Panneau etat sync ----------
function syncPanel(s) {
  const online = navigator.onLine;
  const last = agoLabel(s.strava.lastSyncAt);
  let statusTxt;
  if (!isConfigured()) statusTxt = `<span class="faint">Strava non configure &middot; <span class="clickable" id="run-cfg" style="color:var(--cyan)">configurer dans Profil</span></span>`;
  else if (!isConnected()) statusTxt = `<span class="orange">Strava configure, non connecte &middot; va dans Profil</span>`;
  else if (!online) statusTxt = `<span class="faint"><i class="ti ti-wifi-off"></i> Hors-ligne &middot; donnees locales${last ? " &middot; dernier sync " + last : ""}</span>`;
  else statusTxt = `<span class="faint"><i class="ti ti-refresh"></i> ${last ? "Dernier sync " + last : "Jamais synchronise"}</span>`;
  const syncBtn = (isConnected() && online) ? `<button class="btn ghost" id="run-sync" style="width:auto;padding:8px 12px;margin:0;font-size:11px">SYNC</button>` : "";
  const err = s.strava.lastSyncError ? `<div class="hint orange mt8">${esc(s.strava.lastSyncError)}</div>` : "";
  return panel(`<div class="row"><div style="font-size:11px">${statusTxt}</div>${syncBtn}</div>${err}`);
}

// ---------- Panneau saisie manuelle ----------
function logPanel() {
  const kinds = ["endurance", "tempo", "intervalles", "longue", "course", "test"];
  const chips = kinds.map((k, i) => `<span class="chip ${i === 0 ? "on" : ""}" data-kind="${k}">${esc(KIND_LABELS[k])}</span>`).join("");
  return panel(`
    <div class="section-label"><i class="ti ti-run"></i> LOGGER UNE EXPLORATION</div>
    <div class="row gap12">
      <div style="flex:1"><label class="field">Distance (km)</label><input type="number" id="run-km" min="0.5" step="0.1" placeholder="8.5" /></div>
      <div style="flex:1"><label class="field">Duree (min)</label><input type="number" id="run-min" min="1" placeholder="45" /></div>
    </div>
    <div class="row gap12">
      <div style="flex:1"><label class="field">FC moyenne (opt)</label><input type="number" id="run-hr" min="60" max="220" placeholder="155" /></div>
      <div style="flex:1"><label class="field">D+ (m, opt)</label><input type="number" id="run-elev" min="0" placeholder="120" /></div>
    </div>
    <label class="field">Type de seance</label>
    <div class="chips" id="run-kind">${chips}</div>
    <label class="field">Effort ressenti</label>
    <div class="chips" id="run-rpe">
      <span class="chip" data-v="3">Facile</span>
      <span class="chip on" data-v="5">Correct</span>
      <span class="chip" data-v="7">Dur</span>
      <span class="chip" data-v="9">Tres dur</span>
    </div>
    <label class="field">Douleur tibias / genoux ?</label>
    <div class="chips" id="run-pain">
      <span class="chip on" data-v="">Aucune</span>
      <span class="chip" data-v="legere">Legere</span>
      <span class="chip" data-v="forte">Forte</span>
    </div>
    <button class="btn green-btn mt16" id="run-save"><i class="ti ti-check"></i> VALIDER L'EXPLORATION</button>
    <button class="btn ghost mt8" id="run-free-live"><i class="ti ti-player-play"></i> COURSE LIBRE EN DIRECT (GPS)</button>
  `);
}

// ---------- Panneau recuperation (etirements post-course, toujours visible) ----------
function recoveryPanel() {
  const rows = STRETCHES.map(st => `
    <div style="padding:6px 0;border-bottom:1px solid var(--line)">
      <div class="row"><span class="dim" style="font-size:12px">${esc(st.name)}</span><span class="faint" style="font-size:11px">${st.sec}s</span></div>
      ${exoFigure(st.img, st.img, st.name)}
      <div class="hint faint">${esc(st.cue)}</div>
    </div>`).join("");
  return panel(`
    <div class="section-label"><i class="ti ti-stretching"></i> ETIREMENTS POST-COURSE (5 MIN)</div>
    <div class="hint mb8">Apres CHAQUE course, muscles chauds. Meme logique que la muscu : la recup fait partie de l'entrainement.</div>
    ${rows}
    <div class="hint faint mt8"><i class="ti ti-tools-kitchen-2"></i> Cote assiette : ouvre l'onglet Repas apres ta course, les besoins post-effort y sont calcules automatiquement.</div>
  `);
}

// ---------- Panneau plan ----------
function dayRow(d, idx, nbDays) {
  const doneMark = d.done ? '<i class="ti ti-circle-check green"></i>' : '<i class="ti ti-circle faint"></i>';
  const weekday = d.dayName || scheduleDays(nbDays)[idx] || ""; // dayName : plans V4 (jour J au vrai jour)
  return `<div class="row" style="font-size:12px;padding:6px 0;border-bottom:1px solid var(--line)">
    <span class="${d.done ? "faint" : "dim"}">${doneMark} <span class="white">${esc(weekday)}</span> &middot; ${esc(KIND_LABELS[d.kind] || d.kind)}</span>
    <span class="${d.done ? "faint" : "white"}" style="font-size:11px">${d.km} km &middot; ${formatPace(d.paceTarget)} (${paceToKmh(d.paceTarget)})</span>
  </div>`;
}

// Jour de la semaine COURANTE, cliquable dans n'importe quel ordre : flexibilite volontaire
// ("je fais la seance de jeudi mercredi") — le plan garde son ordre affiche, mais n'importe
// quel jour non fait peut etre demarre maintenant ; le jour saute redevient un jour libre.
function currentWeekDayRow(d, idx, nbDays) {
  const weekday = d.dayName || scheduleDays(nbDays)[idx] || ""; // dayName : plans V4 (jour J au vrai jour)
  if (d.done) {
    return `<div class="row" style="font-size:12px;padding:7px 0;border-bottom:1px solid var(--line)">
      <span class="faint"><i class="ti ti-circle-check green"></i> <span class="white">${esc(weekday)}</span> &middot; ${esc(KIND_LABELS[d.kind] || d.kind)}</span>
      <span class="faint" style="font-size:11px">${d.km} km</span>
    </div>`;
  }
  return `<div style="padding:8px 0;border-bottom:1px solid var(--line)">
    <div class="row" style="margin-bottom:4px">
      <span class="dim"><i class="ti ti-circle faint"></i> <span class="white">${esc(weekday)}</span> &middot; ${esc(KIND_LABELS[d.kind] || d.kind)}</span>
      <span class="white" style="font-size:11px">${d.km} km &middot; ${formatPace(d.paceTarget)} (${paceToKmh(d.paceTarget)})</span>
    </div>
    <div class="hint faint mb6">${esc(d.desc)}</div>
    <button class="btn ghost" data-startday="${idx}" style="padding:8px;font-size:11px"><i class="ti ti-player-play"></i> FAIRE CETTE SEANCE MAINTENANT</button>
  </div>`;
}

function planPanel(s) {
  const plan = s.running.plan;
  if (!plan) return goalPanel(s);

  const cw = currentWeek(plan);
  nextWorkout(plan, s.history); // marque aussi les jours faits (effet de bord attendu)
  const week = plan.weeks[cw - 1];
  const doneKm = week.days.filter(d => d.done).reduce((a, d) => a + d.km, 0);
  const pct = Math.min(100, Math.round((doneKm / week.volumeKm) * 100));
  const g = RUN_GOALS[plan.goal];
  const allDone = week.days.every(d => d.done);
  const weekStart = n => new Date(planStart(plan) + (n - 1) * 7 * 86400000)
    .toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  const raceDate = plan.raceDate || s.running.raceDate;
  const raceHint = raceDate
    ? `<div class="hint mb8"><i class="ti ti-calendar-event"></i> Course le ${esc(new Date(raceDate + "T12:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }))}${plan.short ? ' &middot; <span class="orange">moins de 4 semaines : plan court, surtout de l\'affutage</span>' : ""}</div>`
    : "";
  const futureHint = Date.now() < planStart(plan)
    ? `<div class="hint orange mb8">Le plan demarre le lundi ${weekStart(1)}. D'ici la, cours librement en endurance.</div>`
    : "";
  const adaptHint = plan.lastAdaptation && Date.now() - new Date(plan.lastAdaptation.at).getTime() < 7 * 86400000
    ? `<div class="hint mb8" style="color:var(--cyan-soft)"><i class="ti ti-refresh-dot"></i> ${esc(plan.lastAdaptation.message)}</div>`
    : "";

  const currentWeekHtml = allDone
    ? `<div class="green mb8" style="font-size:13px"><i class="ti ti-circle-check"></i> Semaine complete. Repos merite, Hunter.</div>
       <div class="hint mb12"><i class="ti ti-stretching"></i> Jour de repos : etirements (voir plus bas) + vise tes objectifs proteines/glucides dans l'onglet Repas pour recuperer plus vite.</div>`
    : week.days.map((d, i) => currentWeekDayRow(d, i, week.days.length)).join("");

  const weeksHtml = showFullPlan
    ? plan.weeks.map(w => `
        <div class="section-label mt12">SEMAINE ${w.num} &middot; ${esc(weekStart(w.num))}${w.deload ? " &middot; DECHARGE" : ""}${w.taper ? " &middot; AFFUTAGE" : ""} &middot; ${w.volumeKm} KM</div>
        ${w.days.map((d, i) => dayRow(d, i, w.days.length)).join("")}`).join("")
    : "";

  const raceTargetHint = plan.raceTarget
    ? `<div class="hint ${plan.raceTarget.ambitious ? "orange" : "green"} mb8"><i class="ti ti-flag-3"></i> Objectif chrono : ${g.label} en ${Math.round(plan.raceTarget.timeMin)} min (${formatPace(plan.raceTarget.pace)})${plan.raceTarget.ambitious ? " &middot; ambitieux vs ton niveau actuel, le plan te fait progresser vers cette allure" : plan.raceTarget.easy ? " &middot; deja dans tes jambes au niveau actuel" : ""}</div>`
    : "";

  return panel(`
    <div class="section-label"><i class="ti ti-map"></i> PLAN ${esc(g.label)} &middot; SEMAINE ${cw}/${plan.weeks.length}${week.deload ? " (DECHARGE)" : ""}${week.taper ? " (AFFUTAGE)" : ""}</div>
    ${futureHint}${raceHint}${raceTargetHint}${adaptHint}
    <div class="section-label faint">CETTE SEMAINE (${esc(weekStart(cw))}) &middot; choisis n'importe quel jour, dans l'ordre que tu veux</div>
    ${currentWeekHtml}
    <div class="bar-label mt8"><span>VOLUME SEMAINE</span><span>${Math.round(doneKm * 10) / 10} / ${week.volumeKm} km</span></div>
    <div class="bar green mb12"><span style="width:${pct}%"></span></div>
    ${weeksHtml}
    <div class="btn-row mt16">
      <button class="btn ghost" id="run-toggle-plan">${showFullPlan ? "CACHER LE PLAN COMPLET" : "VOIR TOUT LE PLAN"}</button>
      <button class="btn ghost" id="run-regen"><i class="ti ti-refresh"></i> REGENERER</button>
    </div>
    <button class="btn ghost mt8" id="run-test5k"><i class="ti ti-stopwatch"></i> TEST 5K CHRONO (recalibrer mes allures)</button>
    <button class="btn ghost mt8" id="run-intensify"><i class="ti ti-trending-up"></i> AUGMENTER L'INTENSITE</button>
    <button class="btn ghost mt8" id="run-recalibrate"><i class="ti ti-refresh-dot"></i> RECALIBRER MAINTENANT (dernieres courses)</button>
    <div class="hint faint mt8">Allures : endurance ${formatPace(plan.zones.endurance)} &middot; tempo ${formatPace(plan.zones.tempo)} &middot; intervalles ${formatPace(plan.zones.intervalle)} &middot; course ${formatPace(plan.zones.course)}${plan.fitness && plan.fitness.testPace ? ' &middot; <span class="green">calibrees sur ton test 5K</span>' : ""}</div>
    <div class="hint faint mt8"><i class="ti ti-flask"></i> Methode : distribution pyramidale pour coureur recreatif (meta-analyse Rosenblat 2025), affutage 2 sem -40/-55% de volume a intensite maintenue (meta-analyse Bosquet), sortie longue &le;30% du volume, progression &le;+10%/sem. Un test 5K toutes les 6-8 semaines ancre tes allures sur une vraie mesure maximale.</div>
  `);
}

// ---------- Panneau choix d'objectif (pas de plan) ----------
function goalPanel(s) {
  const chips = Object.entries(RUN_GOALS).map(([k, v]) =>
    `<span class="chip" data-goal="${k}">${esc(v.label)}</span>`).join("");
  const runs = getRuns();
  const needQuestionnaire = runs.filter(h => Date.now() - new Date(h.date).getTime() < 8 * 7 * 86400000).length < 3;
  const questionnaire = needQuestionnaire ? `
    <div class="section-label mt16">TON NIVEAU (pas assez de courses recentes pour l'estimer)</div>
    <label class="field">Tu cours...</label>
    <select id="rq-level">
      <option value="debutant">Rarement ou jamais (debutant)</option>
      <option value="intermediaire">1-2 fois par semaine</option>
      <option value="avance">3+ fois par semaine</option>
    </select>
    <div class="row gap12">
      <div style="flex:1"><label class="field">Km/semaine habituels</label><input type="number" id="rq-weekly" min="0" placeholder="15" /></div>
      <div style="flex:1"><label class="field">Plus longue sortie (km)</label><input type="number" id="rq-longest" min="0" placeholder="8" /></div>
    </div>` : `<div class="hint mt12">Niveau estime depuis tes ${runs.length} courses enregistrees.</div>`;

  return panel(`
    <div class="section-label"><i class="ti ti-target"></i> CHOISIS TON OBJECTIF</div>
    <div class="hint mb8">Le Systeme genere un plan progressif (+10%/sem max, decharges, affutage) adapte a ton niveau reel.</div>
    <div class="chips" id="run-goals">${chips}</div>
    <label class="field mt12">Date de course (optionnel)</label>
    <input type="date" id="run-race-date" min="${todayIso()}" />
    <label class="field">Temps vise sur cette distance (optionnel)</label>
    <div class="row gap12">
      <div style="flex:1"><input type="number" id="run-target-min" min="1" placeholder="Minutes (ex: 50 pour 10K)" /></div>
    </div>
    <div class="hint faint mb8">Laisse vide pour un plan calibre uniquement sur ton niveau actuel. Un chrono precise l'allure du jour J ; les entrainements restent calibres sur ton niveau reel pour eviter la blessure.</div>
    ${questionnaire}
    <button class="btn green-btn mt16" id="run-gen"><i class="ti ti-map"></i> GENERER LE PLAN</button>
  `);
}

// ---------- Panneau historique ----------
function historyPanel(s) {
  const fcMax = estimateFcMax(s.profile.age);
  const runs = s.history.map((h, idx) => ({ h, idx })).filter(x => x.h.type === "run" && x.h.run).slice(0, 10);
  const rows = runs.length ? runs.map(({ h, idx }) => {
    const hr = h.run.avgHr && h.run.kind ? hrFeedback(h.run.avgHr, h.run.kind, fcMax) : null;
    const hrDot = hr ? `<i class="ti ti-heart-rate-monitor" style="color:${hr.level === "high" ? "var(--orange)" : hr.level === "low" ? "var(--green)" : "var(--text-faint)"}" title="${esc(hr.msg)}"></i> ${h.run.avgHr}` : "";
    return `
    <div class="row" style="font-size:12px;padding:7px 0;border-bottom:1px solid var(--line)">
      <span class="dim">${h.source === "strava" ? '<i class="ti ti-brand-strava orange"></i> ' : ""}${fmtDate(h.date)}</span>
      <span style="display:flex;align-items:center;gap:10px">
        ${hrDot ? `<span class="faint" style="font-size:10px">${hrDot}</span>` : ""}
        <span class="white" style="font-size:11px">${h.run.distanceKm} km &middot; ${formatPace(h.run.paceMinKm)}</span>
        <button class="toggle-cues" data-rundel="${idx}" aria-label="Supprimer"><i class="ti ti-x"></i></button>
      </span>
    </div>`;
  }).join("")
    : '<div class="hint faint">Aucune exploration enregistree. Loggue ta premiere course ci-dessus.</div>';
  return panel(`<div class="section-label"><i class="ti ti-history"></i> DERNIERES EXPLORATIONS</div>${rows}`);
}

// UNE seule alerte a la fois, hierarchie stricte : douleur declaree > interference > charge (ACWR).
// Indicateurs de prudence, jamais d'oracle — plus d'une alerte rouge simultanee = bug de design.
function guardPanel() {
  const pain = painStatus();
  if (pain) {
    const color = pain.level === "stop" ? "var(--red)" : "var(--orange)";
    return panel(`<div style="border:1px solid ${color};border-radius:4px;padding:10px 12px">
      <div style="font-size:12px;color:${color}"><i class="ti ti-hand-stop"></i> ${esc(pain.msg)}</div></div>`);
  }
  const inter = interferenceForRun();
  if (inter) {
    return panel(`<div style="border:1px solid var(--orange);border-radius:4px;padding:10px 12px">
      <div style="font-size:12px;color:var(--orange)"><i class="ti ti-arrows-cross"></i> ${esc(inter)}</div></div>`);
  }
  const load = trainingLoad();
  if (load.level === "stop" || load.level === "caution") {
    const color = load.level === "stop" ? "var(--red)" : "var(--orange)";
    const msg = load.level === "stop"
      ? `Ta charge des 7 derniers jours est tres au-dessus de ton habitude (ratio ${load.ratio}). Leve le pied cette semaine.`
      : `Progression rapide ces 7 jours (ratio ${load.ratio}). Prudence sur les prochaines seances.`;
    return panel(`<div style="border:1px solid ${color};border-radius:4px;padding:10px 12px">
      <div style="font-size:12px;color:${color}"><i class="ti ti-gauge"></i> ${esc(msg)}</div></div>`);
  }
  return "";
}

// ---------- Rendu principal ----------
export function renderCourse() {
  const s = getState();
  app().innerHTML =
    syncPanel(s) +
    guardPanel() +
    (s.running.plan ? planPanel(s) : goalPanel(s)) +
    logPanel() +
    recoveryPanel() +
    historyPanel(s);
  if (s.running.plan) saveState(); // nextWorkout a pu marquer des jours "done"

  // course en direct (GPS) : n'importe quel jour non fait de la semaine, choisi librement
  // (flexibilite de jour) — le tag planWeek/planDay marque EXACTEMENT ce jour comme fait,
  // meme si la course a lieu un autre jour calendaire que celui prevu.
  document.querySelectorAll("[data-startday]").forEach(btn =>
    btn.addEventListener("click", () => {
      const plan = s.running.plan;
      const cw = currentWeek(plan);
      const idx = parseInt(btn.dataset.startday);
      const day = plan.weeks[cw - 1].days[idx];
      renderRunLive(day, cw, idx);
    }));
  document.getElementById("run-free-live")?.addEventListener("click", () => renderRunLive(null));
  document.getElementById("run-test5k")?.addEventListener("click", () => {
    if (!confirm("Test 5K chrono : 5 km A FOND apres 10-15 min d'echauffement facile. Ce resultat recalibre toutes tes allures. Pret ?")) return;
    const z = s.running.plan ? s.running.plan.zones : null;
    renderRunLive({ kind: "test", km: 5, paceTarget: z ? z.intervalle : null,
      desc: "5 km au maximum de ce que tu peux TENIR sur la distance. Allure reguliere, pas de sprint de depart." });
  });
  document.getElementById("run-intensify")?.addEventListener("click", () => {
    const plan = s.running.plan;
    const check = canIntensify(plan, getRuns(), trainingLoad().level);
    if (!check.ok) { toast(check.reason, 5000); return; }
    if (!confirm("Augmenter l'intensite ? Tes allures d'entrainement passent a un palier plus rapide (progressif, pas un saut). Tu pourras redemander dans 10 jours.")) return;
    s.running.plan = intensifyPlan(plan, s.running.raceDate);
    saveState();
    toast("Intensite augmentee : nouvelles allures appliquees des cette semaine.");
    renderCourse();
  });
  document.getElementById("run-recalibrate")?.addEventListener("click", () => {
    const plan = s.running.plan;
    const check = canRecalibrate(plan, getRuns());
    if (!check.ok) { toast(check.reason, 5000); return; }
    if (!confirm("Recalibrer le plan sur tes dernieres courses (Strava incluses) ? Les allures d'entrainement s'ajustent a ton niveau reel actuel.")) return;
    const { plan: newPlan, message } = recalibratePlan(plan, getRuns(), s.running.raceDate);
    s.running.plan = newPlan;
    saveState();
    toast(message, 6000);
    renderCourse();
  });

  // sync manuel
  document.getElementById("run-sync")?.addEventListener("click", async () => {
    toast("Synchronisation Strava...");
    try {
      const r = await stravaSync({});
      const parts = [];
      if (r.added) parts.push(`${r.added} course${r.added > 1 ? "s" : ""} importee${r.added > 1 ? "s" : ""}`);
      if (r.merged) parts.push(`${r.merged} fusionnee${r.merged > 1 ? "s" : ""} avec tes courses deja enregistrees (pas de doublon)`);
      if (r.planAdapted) parts.push(r.planAdapted);
      toast(parts.length ? parts.join(" · ") + "." : "Rien de nouveau.");
    }
    catch (e) { toast("Echec du sync : " + e.message, 4000); }
    renderCourse();
  });
  document.getElementById("run-cfg")?.addEventListener("click", () => go("#profile"));

  // saisie manuelle
  ["run-kind", "run-rpe", "run-pain"].forEach(gid =>
    document.querySelectorAll(`#${gid} .chip`).forEach(chip =>
      chip.addEventListener("click", () => {
        document.querySelectorAll(`#${gid} .chip`).forEach(c => c.classList.remove("on"));
        chip.classList.add("on");
      })));
  document.getElementById("run-save")?.addEventListener("click", () => {
    const km = parseFloat(document.getElementById("run-km").value);
    const min = parseFloat(document.getElementById("run-min").value);
    if (!km || !min) { toast("Distance et duree obligatoires."); return; }
    const hr = parseFloat(document.getElementById("run-hr").value) || null;
    const elev = parseFloat(document.getElementById("run-elev").value) || null;
    const kind = document.querySelector("#run-kind .chip.on")?.dataset.kind || null;
    const rpeScore = parseInt(document.querySelector("#run-rpe .chip.on")?.dataset.v) || 5;
    const pain = document.querySelector("#run-pain .chip.on")?.dataset.v || null;
    const result = recordRun({ distanceKm: km, durationMin: min, avgHr: hr, elevation: elev, kind, rpeScore, pain });
    const xpMsg = `+${result.gained} XP${result.isPacePr ? " · PR d'allure !" : ""}`;
    if (result.planAdapted) toast(`${xpMsg} · ${result.planAdapted}`, 6000); else toast(xpMsg);
    showSystemEvents(result.events, () => renderCourse());
    if (!result.events.length) renderCourse();
  });

  // plan : generation
  document.querySelectorAll("#run-goals .chip").forEach(chip =>
    chip.addEventListener("click", () => {
      document.querySelectorAll("#run-goals .chip").forEach(c => c.classList.remove("on"));
      chip.classList.add("on");
    }));
  document.getElementById("run-gen")?.addEventListener("click", () => {
    const goal = document.querySelector("#run-goals .chip.on")?.dataset.goal;
    if (!goal) { toast("Choisis un objectif."); return; }
    const raceDate = document.getElementById("run-race-date").value || null;
    if (raceDate && raceDate < todayIso()) { toast("Cette date de course est deja passee."); return; }
    let questionnaire = null;
    const lvlEl = document.getElementById("rq-level");
    if (lvlEl) {
      questionnaire = {
        level: lvlEl.value,
        weeklyKm: parseFloat(document.getElementById("rq-weekly").value) || null,
        longestKm: parseFloat(document.getElementById("rq-longest").value) || null
      };
    }
    const targetTimeMin = parseFloat(document.getElementById("run-target-min").value) || null;
    const fitness = estimateFitness(getRuns(), questionnaire);
    const plan = generatePlan({ goal, raceDate, fitness, targetTimeMin });
    Object.assign(s.running, { goal, raceDate, questionnaire, plan, planGeneratedAt: plan.generatedAt });
    saveState();
    if (plan.raceTarget && plan.raceTarget.ambitious) {
      toast(`Plan genere : ${plan.weeks.length} semaines. Objectif ambitieux vs ton niveau actuel (${formatPace(plan.raceTarget.predictedPace)} predit) — le plan te fait progresser vers ${formatPace(plan.raceTarget.pace)}, sans garantie sur la duree choisie.`, 6000);
    } else {
      toast(`Plan ${RUN_GOALS[goal].label} genere : ${plan.weeks.length} semaines.`);
    }
    renderCourse();
  });

  // plan : bascule vue / regeneration
  document.getElementById("run-toggle-plan")?.addEventListener("click", () => { showFullPlan = !showFullPlan; renderCourse(); });
  document.getElementById("run-regen")?.addEventListener("click", () => {
    if (!confirm("Regenerer le plan ? La progression des semaines repart de maintenant.")) return;
    s.running.plan = null;
    saveState();
    renderCourse();
  });

  // historique : suppression
  document.querySelectorAll("[data-rundel]").forEach(btn =>
    btn.addEventListener("click", () => {
      if (!confirm("Supprimer cette course ? Stats et progression recalculees.")) return;
      deleteSession(parseInt(btn.dataset.rundel));
      toast("Course supprimee.");
      renderCourse();
    }));
}
