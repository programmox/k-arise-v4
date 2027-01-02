// K-Arise - quete express : config, apercu, lecteur chrono, bilan, fin
import { getState, recoveryAdvice, recordSession, setActiveSession, getActiveSession, clearActiveSession, muscleDebt, interferenceForLegs, setSetting, activeEquipment } from "./store.js";
import { loadExercises, buildSession, toPhaseSequence, videoUrl, exoImageUrl, MUSCLE_LABELS, EQUIPMENT_LABELS, GOAL_CHOICES, stretchesForMuscles, ZONES, buildProgramSession, programStatus, loadKind } from "./engine.js";
import { PhaseTimer, fmt } from "./timer.js";
import { app, esc, toast, panel, go, navTo, setHeader, showSystemEvents, stepper, exoFigure, syncFigure, exoThumb, closeDemo, exoLabel, exoText, exoMemoHtml } from "./ui.js";
import { keepAwake, releaseAwake } from "./wakelock.js";

// Incremente a chaque "Regenerer" : la generation est deterministe, sans ca le bouton
// renvoyait exactement la meme seance.
let genVariant = 0;

// ====================================================================
// EXPRESS (configuration)
// ====================================================================
export function renderExpress() {
  const s = getState();
  const debt = muscleDebt().map(d => d.muscle);
  let prefill = null;
  try { prefill = JSON.parse(sessionStorage.getItem("karise_prefill") || "null"); } catch (e) {}
  sessionStorage.removeItem("karise_prefill");
  const targetChips = GOAL_CHOICES.map(g => {
    const pre = prefill ? prefill.includes(g) : (s.goals.includes(g) || debt.includes(g));
    const lag = debt.includes(g);
    return `<span class="chip ${pre ? "on" : ""}" data-t="${g}"><i class="ti ti-flame ic"></i>${esc(MUSCLE_LABELS[g] || g)}${lag ? ' <span class="orange">&#9888;</span>' : ""}</span>`;
  }).join("");

  const zoneChips = Object.entries(ZONES).map(([k, label]) =>
    `<span class="chip ${s.settings.zones.includes(k) ? "on" : ""}" data-z="${k}">${esc(label)}</span>`).join("");
  const prog = programStatus(s.history);
  const progButtons = ["A", "B", "C"].map(l =>
    `<button class="btn ${l === prog.next ? "green-btn" : "ghost"}" data-prog="${l}">SEANCE ${l}</button>`).join("");

  const atGym = s.settings.place === "salle";
  const gymLabel = s.settings.gymName || "Salle";
  const placeHint = atGym
    ? (s.gymEquipment.length
        ? `Seances calees sur le materiel de ta salle (${s.gymEquipment.length} elements coches).`
        : 'Aucun materiel de salle coche : <a href="#equipment">remplis l\'inventaire de ta salle</a>.')
    : "Seances calees sur ton materiel de la maison.";

  let autoProg = sessionStorage.getItem("karise_prog");
  sessionStorage.removeItem("karise_prog");
  const tab = prefill ? "free" : (autoProg ? "prog" : (sessionStorage.getItem("karise_extab") || "prog"));

  app().innerHTML = panel(`
    <div class="section-label"><i class="ti ti-map-pin"></i> OU T'ENTRAINES-TU ?</div>
    <div class="seg" role="radiogroup" aria-label="Lieu de la seance" id="ex-place">
      <button type="button" role="radio" data-place="maison" aria-checked="${!atGym}">MAISON</button>
      <button type="button" role="radio" data-place="salle" aria-checked="${atGym}">${esc(gymLabel.toUpperCase())}</button>
    </div>
    <div class="hint faint">${placeHint}</div>
  `) + panel(`
    <div class="section-label"><i class="ti ti-shield"></i> ZONES A MENAGER</div>
    <div class="chips" id="ex-zones">${zoneChips}</div>
    <div class="hint faint">Exercices a risque retires, renforcement cible ajoute. Ne remplace pas un avis medical.</div>
  `) + `
  <div class="seg" role="tablist" aria-label="Type de seance">
    <button type="button" role="tab" id="tab-prog" aria-controls="ex-tab-prog" aria-selected="${tab === "prog"}">PROGRAMME</button>
    <button type="button" role="tab" id="tab-free" aria-controls="ex-tab-free" aria-selected="${tab === "free"}">SUR MESURE</button>
  </div>
  <div id="ex-tab-prog" role="tabpanel" aria-labelledby="tab-prog"${tab === "prog" ? "" : " hidden"}>${panel(`
    <div class="section-label"><i class="ti ti-calendar"></i> RENFORCEMENT &middot; SEMAINE ${prog.week}/8</div>
    <div class="hint mb12">3 seances par semaine, jamais deux jours de suite. Prochaine : ${prog.next}.${prog.week === 8 ? " Semaine allegee." : ""}</div>
    <div class="hint faint mb12">${atGym
      ? "Chaque serie : prends une charge qui te laisse 1 a 3 reps en reserve entre 8 et 12 reps. Quand tu depasses 12, le Systeme te fait monter d'un cran."
      : "Chaque serie : arrete-toi quand il te reste 1 a 3 reps en reserve. Avec des kettlebells legeres, c'est ce qui fait grossir le muscle."}</div>
    <div class="btn-row" id="ex-prog">${progButtons}</div>
  `)}</div>
  <div id="ex-tab-free" role="tabpanel" aria-labelledby="tab-free"${tab === "free" ? "" : " hidden"}>` + panel(`
    <div class="section-label">JE TRAVAILLE</div>
    <div class="hint mb8">Les zones en &#9888; sont en retard cette semaine, le Systeme conseille de les prioriser.</div>
    <div class="chips" id="ex-targets">${targetChips}</div>

    <div class="section-label mt24">TEMPS DISPO</div>
    <div class="btn-row" id="ex-time">
      <button class="btn ghost" data-min="10">10 min</button>
      <button class="btn ghost" data-min="15">15 min</button>
      <button class="btn ghost" data-min="20">20 min</button>
      <button class="btn ghost" data-min="30">30 min</button>
    </div>
    <label class="field mt12">Ou precise (minutes)</label>
    <input type="number" id="ex-min" value="15" min="5" max="90" />

    <button class="btn green-btn mt24" id="ex-build"><i class="ti ti-bolt"></i> GENERER LA QUETE</button>
    <a class="btn ghost mt8" href="#libre"><i class="ti ti-pencil-plus"></i> J'AI DEJA FAIT UNE SEANCE (LOGGER)</a>
  `) + `</div><div id="ex-result"></div>`;

  app().querySelectorAll(".seg [role=tab]").forEach(t =>
    t.addEventListener("click", () => {
      const key = t.id === "tab-prog" ? "prog" : "free";
      sessionStorage.setItem("karise_extab", key);
      app().querySelectorAll(".seg [role=tab]").forEach(x => x.setAttribute("aria-selected", String(x === t)));
      document.getElementById("ex-tab-prog").hidden = key !== "prog";
      document.getElementById("ex-tab-free").hidden = key !== "free";
      document.getElementById("ex-result").innerHTML = "";
    }));

  app().querySelectorAll("#ex-place [data-place]").forEach(b =>
    b.addEventListener("click", () => {
      if (b.getAttribute("aria-checked") === "true") return;
      setSetting("place", b.dataset.place);
      renderExpress(); // textes, materiel et apercu dependent du lieu
    }));

  app().querySelectorAll("#ex-targets .chip").forEach(chip =>
    chip.addEventListener("click", () => chip.classList.toggle("on")));

  app().querySelectorAll("#ex-zones .chip").forEach(chip =>
    chip.addEventListener("click", () => {
      chip.classList.toggle("on");
      setSetting("zones", [...app().querySelectorAll("#ex-zones .chip.on")].map(c => c.dataset.z));
      document.getElementById("ex-result").innerHTML = ""; // l'apercu ne respecte plus les zones
    }));

  app().querySelectorAll("#ex-prog button").forEach(b =>
    b.addEventListener("click", async () => {
      await loadExercises();
      const session = buildProgramSession(b.dataset.prog, { equipment: activeEquipment(), profile: s.profile,
        exoState: s.exoState, zones: s.settings.zones, history: s.history, kbWeights: s.settings.kbWeights });
      window.__karise_session = session;
      renderSessionPreview(session, recoveryAdvice(session.targets));
      document.getElementById("ex-result").scrollIntoView({ behavior: "smooth" });
    }));
  if (autoProg) app().querySelector(`#ex-prog [data-prog="${autoProg}"]`)?.click();

  app().querySelectorAll("#ex-time button").forEach(b =>
    b.addEventListener("click", () => {
      app().querySelector("#ex-min").value = b.dataset.min;
      app().querySelectorAll("#ex-time button").forEach(x => x.classList.toggle("ghost", x !== b));
    }));

  app().querySelector("#ex-build").addEventListener("click", async () => {
    const targets = [...app().querySelectorAll("#ex-targets .chip.on")].map(c => c.dataset.t);
    const minutes = parseInt(app().querySelector("#ex-min").value) || 15;
    if (targets.length === 0) { toast("Choisis au moins une zone a travailler."); return; }
    const btn = app().querySelector("#ex-build");
    const label = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<i class="ti ti-loader-2"></i> GENERATION...';
    try {
      await loadExercises();
      const session = buildSession({ targets, minutes, equipment: activeEquipment(), profile: s.profile, exoState: s.exoState, kettlebellOnly: s.settings.kettlebellOnly, variant: genVariant, zones: s.settings.zones, history: s.history });
      session.requestedMin = minutes;
      let advice = recoveryAdvice(targets);
      // interference course -> muscu : une course de qualite < 24h charge deja les jambes
      const inter = interferenceForLegs(targets);
      if (inter && (!advice || advice.level === "go")) {
        advice = { level: "caution", msg: inter, recovering: advice ? advice.recovering : [] };
      }
      window.__karise_session = session;
      renderSessionPreview(session, advice);
      document.getElementById("ex-result").scrollIntoView({ behavior: "smooth" });
    } finally {
      btn.disabled = false; btn.innerHTML = label;
    }
  });
}

export function exerciseCard(block, n) {
  const e = block.exo;
  const gear = e.equipment && e.equipment.length
    ? e.equipment.map(x => EQUIPMENT_LABELS[x]?.label || x).join(", ") : "Poids du corps";
  const dose = String(block.doseText).replace(" x ", " \u00d7 ").replace(" @ ", " \u00b7 ");
  return `<article class="quest">
    ${exoThumb(e)}
    <div class="quest-body">
      <div class="quest-top">${n ? `<span class="quest-idx">${String(n).padStart(2, "0")}</span>` : "<span></span>"}<span class="quest-dose">${esc(dose)}</span></div>
      <h4 class="quest-name">${exoLabel(e)}</h4>
      <div class="quest-meta">${esc(MUSCLE_LABELS[e.primaryMuscle] || e.primaryMuscle)} &middot; ${esc(gear)}${e.tempo ? " &middot; " + esc(e.tempo) : ""}</div>
      ${exoMemoHtml(e)}
      <div class="quest-actions">
        <button type="button" class="act" data-demo="${esc(e.id)}"><i class="ti ti-list-details"></i> Consignes</button>
        <a class="act yt" href="${videoUrl(e)}" target="_blank" rel="noopener"><i class="ti ti-brand-youtube"></i> YouTube</a>
      </div>
    </div>
  </article>`;
}

// Ancienne carte (grande image) : gardee pour reference, plus utilisee par l'apercu
export function exerciseCardLegacy(block) {
  const e = block.exo;
  const cues = (e.cues || []).map(c => `<li>${esc(c)}</li>`).join("");
  return `
    <div class="exo">
      <div class="exo-head">
        <span class="exo-name">${esc(e.name)}</span>
        <span class="exo-dose">${esc(block.doseText)}</span>
      </div>
      <div class="exo-meta">${esc((MUSCLE_LABELS[e.primaryMuscle] || e.primaryMuscle))}${e.tempo ? " &middot; tempo " + esc(e.tempo) : ""}${e.equipment && e.equipment.length ? " &middot; " + e.equipment.map(x => esc(EQUIPMENT_LABELS[x]?.label || x)).join(", ") : " &middot; poids du corps"}</div>
      ${exoFigure(e.id, exoImageUrl(e), "Posture ideale : " + e.name)}
      <div class="exo-links">
        <a class="vid" href="${videoUrl(e)}" target="_blank" rel="noopener"><i class="ti ti-brand-youtube"></i> Voir la technique</a>
        <button class="toggle-cues"><i class="ti ti-info-circle"></i> Consignes & securite</button>
      </div>
      <div class="exo-cues">
        <ul>${cues}</ul>
        <div class="exo-safety"><i class="ti ti-shield"></i> ${esc(e.safety || "")}</div>
      </div>
    </div>`;
}

function adviceBanner(advice) {
  if (!advice) return "";
  const color = advice.level === "go" ? "var(--green)" : advice.level === "caution" ? "var(--orange)" : "var(--red)";
  const icon = advice.level === "go" ? "ti-circle-check" : advice.level === "caution" ? "ti-alert-triangle" : "ti-hand-stop";
  const detail = advice.recovering.length
    ? `<div class="hint faint">${advice.recovering.map(r => `${esc(MUSCLE_LABELS[r.muscle] || r.muscle)} : ~${r.hoursLeft}h de recup restantes`).join(" &middot; ")}</div>`
    : "";
  return `<div style="border:1px solid ${color};border-radius:4px;padding:10px 12px;margin-bottom:12px">
    <div style="font-size:12px;color:${color}"><i class="ti ${icon}"></i> ${esc(advice.msg)}</div>${detail}</div>`;
}

function renderSessionPreview(session, advice) {
  const html = panel(`
    <div class="section-label"><i class="ti ti-list-check"></i> ${session.program ? "SEANCE " + session.program : "QUETE GENEREE"} &middot; ~${session.totalMin} MIN</div>
    ${(session.strict || []).length ? `<div class="hint orange mb12"><i class="ti ti-alert-triangle"></i> Douleur recente au-dessus de 3/10 (${session.strict.map(z => esc(ZONES[z])).join(", ")}) : version allegee. Si cela dure ou augmente, consulte.</div>` : ""}
    ${(session.skipped || []).length ? `<div class="hint orange mb12">Retire (materiel ou zone sensible) : ${session.skipped.map(esc).join(", ")}.</div>` : ""}
    ${adviceBanner(advice)}
    <div class="hint mb12">Cibles : ${session.targets.map(t => esc(MUSCLE_LABELS[t] || t)).join(", ")}. Echauffement inclus.</div>
    ${session.main.some(b => loadKind(b.exo) === "gym" && b.weight == null) ? '<div class="hint faint mb12"><i class="ti ti-weight"></i> Pas encore de charge connue sur certains exos : fais une serie d\'essai, garde le poids qui te laisse 1 a 3 reps en reserve et note-le au bilan. La prochaine fois, il sera propose.</div>' : ""}
    ${session.limited ? `<div class="hint orange mb12"><i class="ti ti-alert-triangle"></i> Seance plus courte que demandee (~${session.totalMin} min${session.requestedMin ? " sur " + session.requestedMin : ""}) : ton materiel et ces cibles n'offrent pas assez d'exercices. Coche d'autres zones, ajoute du materiel dans Profil &gt; Inventaire, ou enchaine un 2e tour.</div>` : ""}
    ${session.warmup.length ? `<div class="section-label faint">ECHAUFFEMENT</div>${session.warmup.map((b, i) => exerciseCard(b, i + 1)).join("")}` : ""}
    <div class="section-label faint mt12">SEANCE</div>
    ${session.main.map((b, i) => exerciseCard(b, i + 1 + session.warmup.length)).join("")}
    <button class="btn green-btn mt16" id="start-session"><i class="ti ti-player-play"></i> DEMARRER LA QUETE (CHRONO)</button>
    <button class="btn ghost mt8" id="regen"${session.program ? ' style="display:none"' : ""}><i class="ti ti-refresh"></i> Regenerer</button>
  `);
  document.getElementById("ex-result").innerHTML = html;


  document.getElementById("start-session").addEventListener("click", () => renderSessionPlayer(session));
  document.getElementById("regen").addEventListener("click", () => {
    genVariant++;
    document.getElementById("ex-build").click();
  });
}

// ====================================================================
// LECTEUR DE SEANCE (chrono) + pause / reprise persistante
// ====================================================================
let activeTimer = null;

// Appele par le routeur quand on quitte l'ecran : met en pause le chrono en arriere-plan
export function pauseActiveTimer() {
  if (activeTimer && activeTimer.running) activeTimer.pause();
  activeTimer = null;
  releaseAwake(); // on quitte la seance : le telephone retrouve sa mise en veille normale
}

export function renderSessionPlayer(session, startIndex = 0) {
  closeDemo();
  const phases = toPhaseSequence(session);
  if (!phases.length) { toast("Seance vide."); return; }
  startIndex = Math.max(0, Math.min(startIndex, phases.length - 1));
  const R = 100, C = 2 * Math.PI * R;

  setHeader("QUETE EN COURS", true);
  setActiveSession({ session, index: startIndex, savedAt: Date.now() });

  app().innerHTML = panel(`
    <div class="center"><div class="system-tag" id="sp-phase">PRET</div></div>
    <div class="timer-ring">
      <svg width="220" height="220" viewBox="0 0 220 220">
        <circle cx="110" cy="110" r="${R}" fill="none" stroke="rgba(45,155,209,0.2)" stroke-width="8"/>
        <circle id="sp-ring" cx="110" cy="110" r="${R}" fill="none" stroke="#46d4ff" stroke-width="8" stroke-linecap="round"
          stroke-dasharray="${C}" stroke-dashoffset="0" style="filter:drop-shadow(0 0 6px #46d4ff)"/>
      </svg>
      <div class="center-txt">
        <div class="timer-clock" id="sp-clock">0:00</div>
      </div>
    </div>
    <div class="center white" style="font-size:18px;margin-top:6px" id="sp-name"></div>
    <figure class="sp-figure"><img id="sp-figure" alt="" onerror="this.closest('.sp-figure').style.display='none'" />
      <button type="button" class="fig-toggle" data-fig-toggle=""><i class="ti ti-eye-off"></i> Cacher</button>
    </figure>
    <div class="center" style="font-size:13px;margin-top:6px;color:var(--cyan-soft)" id="sp-sub"></div>
    <div class="sp-links" id="sp-links"><a class="act yt" id="sp-yt" target="_blank" rel="noopener"><i class="ti ti-brand-youtube"></i> Voir sur YouTube</a></div>
    <div class="center faint" style="font-size:12px;margin-top:4px" id="sp-next"></div>
    <div id="sp-nextprev" class="sp-nextprev" style="display:none">
      <img id="sp-nextprev-img" alt="" onerror="this.style.display='none'" />
      <span id="sp-nextprev-name"></span>
    </div>

    <div class="sp-coach" id="sp-coach"></div>

    <div class="btn-row mt24">
      <button class="btn" id="sp-toggle"><i class="ti ti-player-play"></i> ${startIndex > 0 ? "REPRENDRE" : "DEMARRER"}</button>
      <button class="btn ghost" id="sp-skip"><i class="ti ti-player-skip-forward"></i> PASSER</button>
    </div>
    <div class="btn-row mt8">
      <button class="btn ghost small" id="sp-pause"><i class="ti ti-door-exit"></i> Pause et quitter</button>
      <button class="btn danger small" id="sp-quit"><i class="ti ti-x"></i> Abandonner</button>
    </div>
  `);

  const ringEl = document.getElementById("sp-ring");
  const clockEl = document.getElementById("sp-clock");
  const phaseEl = document.getElementById("sp-phase");
  const nameEl = document.getElementById("sp-name");
  const subEl = document.getElementById("sp-sub");
  const nextEl = document.getElementById("sp-next");
  const figFrame = document.querySelector(".sp-figure");
  const figEl = document.getElementById("sp-figure");
  const coachEl = document.getElementById("sp-coach");
  const toggleBtn = document.getElementById("sp-toggle");
  const nextPrevEl = document.getElementById("sp-nextprev");
  const nextPrevImg = document.getElementById("sp-nextprev-img");
  const nextPrevName = document.getElementById("sp-nextprev-name");

  // Prochain exercice DIFFERENT (saute les autres series du meme exo et les repos) : utile pour
  // preparer la bonne kettlebell / se projeter, contrairement a "A suivre" qui montre la phase brute.
  function nextDistinctExo(idx) {
    for (let j = idx + 1; j < phases.length; j++) {
      if (phases[j].kind === "work" && phases[j].exo.id !== phases[idx].exo.id) return phases[j].exo;
    }
    return null;
  }

  function renderPhase(p, idx) {
    const isRest = p.kind === "rest";
    phaseEl.textContent = isRest ? "REPOS" : `EFFORT ${p.setNum}/${p.totalSets}`;
    // Visuel de posture pendant l'effort uniquement (masque au repos et si l'asset est absent)
    if (figFrame && figEl) {
      if (isRest) { figFrame.style.display = "none"; }
      else { figFrame.style.display = ""; figEl.src = exoImageUrl(p.exo); syncFigure(figFrame, p.exo.id); }
    }
    // Consignes d'execution + securite (donnees locales de exercises.json) pendant l'effort
    if (coachEl) {
      if (isRest) { coachEl.innerHTML = ""; }
      else {
        const cues = (p.exo.cues || []).map(c => `<li>${esc(c)}</li>`).join("");
        const safety = p.exo.safety
          ? `<div class="sp-safety"><i class="ti ti-shield"></i> ${esc(p.exo.safety)}</div>` : "";
        coachEl.innerHTML = (cues ? `<ul class="sp-cues">${cues}</ul>` : "") + safety;
      }
    }
    const ytEl = document.getElementById("sp-links");
    if (ytEl) { ytEl.style.visibility = isRest ? "hidden" : ""; document.getElementById("sp-yt").href = videoUrl(p.exo); }
    clockEl.classList.toggle("rest", isRest);
    ringEl.setAttribute("stroke", isRest ? "#9fe66a" : "#46d4ff");
    ringEl.style.filter = isRest ? "drop-shadow(0 0 6px #6fe04a)" : "drop-shadow(0 0 6px #46d4ff)";
    nameEl.innerHTML = isRest ? "Recupere" : (p.exo ? exoLabel(p.exo, p.name) : esc(p.name));
    subEl.innerHTML = isRest ? "" : (p.repsBased ? `${p.reps} reps${p.weight != null ? " @ " + p.weight + "kg" : ""}${p.tempo ? " &middot; " + esc(p.tempo) : ""}` : "tiens la position");
    const nxt = phases[idx + 1];
    nextEl.textContent = nxt ? "A suivre : " + (nxt.kind === "rest" ? "repos" : (nxt.exo ? exoText(nxt.exo) : nxt.name)) : "Derniere phase";
    // Preview du prochain exercice DIFFERENT (image + nom) : masque si c'est encore le meme exo
    // (series suivantes) ou si c'est la fin de la seance
    const nextExo = nextDistinctExo(idx);
    if (nextPrevEl && nextExo) {
      nextPrevImg.style.display = "";
      nextPrevImg.src = exoImageUrl(nextExo);
      nextPrevName.textContent = "Ensuite : " + exoText(nextExo);
      nextPrevEl.style.display = "flex";
    } else if (nextPrevEl) {
      nextPrevEl.style.display = "none";
    }
  }

  function setRing(remaining, total) {
    const frac = total > 0 ? remaining / total : 0;
    ringEl.setAttribute("stroke-dashoffset", String(C * (1 - frac)));
  }

  const timer = new PhaseTimer(phases, {
    onPhaseStart: (p, idx) => {
      if (!document.getElementById("sp-clock")) { timer.pause(); return; } // ecran quitte
      renderPhase(p, idx);
      setActiveSession({ session, index: idx, savedAt: Date.now() });
    },
    onTick: (remaining, p) => {
      if (!document.getElementById("sp-clock")) { timer.pause(); return; }
      clockEl.textContent = fmt(remaining); setRing(remaining, p.seconds);
    },
    onDone: () => {
      const realMin = session.startedAt ? Math.max(1, Math.round((Date.now() - session.startedAt) / 60000)) : session.totalMin;
      releaseAwake();
      clearActiveSession();
      renderBilan(session, realMin);
    }
  });
  activeTimer = timer;
  // Ecran maintenu allume pendant toute la seance : poser le telephone entre deux series ne doit
  // ni eteindre l'ecran ni faire ralentir le chrono (Android bride les timers en arriere-plan).
  keepAwake();

  timer.index = startIndex;
  timer.remaining = phases[startIndex].seconds;
  renderPhase(phases[startIndex], startIndex);
  clockEl.textContent = fmt(phases[startIndex].seconds);

  toggleBtn.addEventListener("click", () => {
    if (timer.paused && !timer.running) {
      if (!session.startedAt) { session.startedAt = Date.now(); } // horodate le 1er demarrage (mesure de duree reelle)
      timer.start();
      setActiveSession({ session, index: timer.index, savedAt: Date.now() }); // persiste startedAt (survit pause/reprise)
      toggleBtn.innerHTML = '<i class="ti ti-player-pause"></i> PAUSE';
    } else {
      timer.pause();
      toggleBtn.innerHTML = '<i class="ti ti-player-play"></i> REPRENDRE';
    }
  });
  document.getElementById("sp-skip").addEventListener("click", () => timer.skip());
  document.getElementById("sp-pause").addEventListener("click", () => {
    timer.pause();
    setActiveSession({ session, index: timer.index, savedAt: Date.now() });
    activeTimer = null;
    toast("Quete mise en pause. Reprends quand tu veux depuis le Statut.");
    go("#status");
  });
  document.getElementById("sp-quit").addEventListener("click", () => {
    if (!confirm("Abandonner la quete ? Elle ne sera pas enregistree.")) return;
    timer.stop();
    activeTimer = null;
    clearActiveSession();
    toast("Quete abandonnee.");
    go("#status");
  });
}

// Bilan : l'utilisateur saisit ses perfs reelles, qui alimentent la surcharge progressive
// realMin = duree reellement mesuree par le chrono (modifiable), sinon repli sur la duree prevue
export function renderBilan(session, realMin) {
  setHeader("BILAN DE QUETE", false);
  const measuredMin = Math.max(1, Math.round(realMin || session.totalMin));
  const rows = session.main.map((b, i) => {
    const e = b.exo;
    let inputs;
    if (e.type === "reps") {
      // Poids du corps : champ "Lest" seulement si un lest a deja ete note (sinon le bilan reste simple)
      const w = b.weighted || b.weight != null
        ? `<div style="flex:1"><label class="field">${b.weighted ? "Charge (kg)" : "Lest (kg)"}</label>${stepper(`log-w-${i}`, b.weight ?? "", loadKind(e) === "gym" ? 2.5 : 0.5)}</div>`
        : "";
      inputs = `<div class="row gap12 mt8">
        <div style="flex:1"><label class="field">Reps faites / serie</label>${stepper(`log-reps-${i}`, b.reps, 1)}</div>${w}</div>`;
    } else {
      inputs = `<div class="mt8"><label class="field">Temps tenu (s) / serie</label>${stepper(`log-work-${i}`, b.work, 5)}</div>`;
    }
    return `<div class="exo">
      <div class="exo-head"><span class="exo-name">${exoLabel(e)}</span><span class="exo-dose">${esc(b.doseText)} prevu</span></div>
      ${exoMemoHtml(e)}
      ${inputs}
      <label class="field">Ressenti <span class="faint">(reps qu'il te restait)</span></label>
      <div class="chips rpe" data-i="${i}">
        <span class="chip" data-rpe="facile"><i class="ti ti-mood-smile"></i> Facile &middot; 4+</span>
        <span class="chip on" data-rpe="correct"><i class="ti ti-flame"></i> Correct &middot; 2-3</span>
        <span class="chip" data-rpe="dur"><i class="ti ti-mood-sad"></i> Dur &middot; 0-1</span>
      </div>
    </div>`;
  }).join("");

  const painRows = (session.zones || []).map(z =>
    `<label class="field">Douleur ${esc(ZONES[z])} (0 a 10)</label>${stepper(`pain-${z}`, 0, 1)}`).join("");

  app().innerHTML = panel(`
    <div class="center mb16"><div class="system-tag">SYSTEM</div><div class="title-box">BILAN DE QUETE</div></div>
    <div class="hint mb12">Note ce que tu as vraiment fait. Le Systeme calibre la difficulte de ta prochaine seance avec (surcharge progressive).</div>
    <div class="row gap12" style="align-items:flex-end">
      <div style="flex:1"><label class="field"><i class="ti ti-clock"></i> Duree reelle (min)</label>${stepper("bilan-min", measuredMin, 1, 1)}</div>
      <div style="flex:1"><div class="hint faint">Mesuree par le chrono. Prevu : ${session.totalMin} min. Corrige si besoin.</div></div>
    </div>
    ${rows}
    ${painRows ? `<div class="exo">${painRows}<div class="hint faint mt8">Au-dessus de 3, la prochaine seance est allegee sur cette zone.</div></div>` : ""}
    <button class="btn green-btn mt16" id="bilan-save"><i class="ti ti-check"></i> VALIDER LE BILAN</button>
  `);

  app().querySelectorAll(".rpe").forEach(group =>
    group.querySelectorAll(".chip").forEach(chip =>
      chip.addEventListener("click", () => {
        group.querySelectorAll(".chip").forEach(c => c.classList.remove("on"));
        chip.classList.add("on");
      })));

  document.getElementById("bilan-save").addEventListener("click", () => {
    const num = (id, def) => { const v = parseFloat(document.getElementById(id)?.value); return isNaN(v) ? def : v; };
    const mainEntries = session.main.map((b, i) => {
      const e = b.exo;
      const rpe = app().querySelector(`.rpe[data-i="${i}"] .chip.on`)?.dataset.rpe || "correct";
      const entry = { id: e.id, name: e.name, primaryMuscle: e.primaryMuscle, sets: b.sets,
        type: e.type, weighted: b.weighted, load: loadKind(e), rpe, plannedReps: b.reps, plannedWork: b.work };
      if (e.type === "reps") {
        entry.actualReps = Math.round(num(`log-reps-${i}`, b.reps));
        if (b.weighted) { const w = num(`log-w-${i}`, NaN); entry.weight = isNaN(w) ? null : w; }
        else if (b.weight != null) { const w = num(`log-w-${i}`, 0); entry.weight = w > 0 ? w : 0; entry.load = "lest"; }
      } else {
        entry.actualWork = Math.round(num(`log-work-${i}`, b.work));
      }
      return entry;
    });
    const warmEntries = session.warmup.map(b => ({
      id: b.exo.id, name: b.exo.name, primaryMuscle: b.exo.primaryMuscle, sets: b.sets, type: b.exo.type
    }));
    const durationMin = Math.max(1, Math.round(num("bilan-min", measuredMin)));
    const pain = {};
    (session.zones || []).forEach(z => { pain[z] = Math.max(0, Math.min(10, num(`pain-${z}`, 0))); });
    const result = recordSession({ type: "express", durationMin, program: session.program, pain,
      exercises: warmEntries.concat(mainEntries) });
    renderFinish(result, session.main.map(b => b.exo.primaryMuscle));
  });
}

// primaryMuscles (optionnel) : muscles principaux VRAIMENT travailles (session.main), pour
// suggerer des etirements adaptes. Absent pour d'anciens appelants -> pas de panneau etirements.
export function renderFinish(result, primaryMuscles) {
  setHeader("QUETE TERMINEE", false);
  const prHtml = result.prs.length
    ? `<div class="center mt24"><div class="white" style="font-size:15px"><i class="ti ti-trophy green"></i> NOUVEAU RECORD</div>${result.prs.map(p => `<div class="green" style="font-size:13px;margin-top:4px">${esc(p.name)} : ${esc(p.label)}</div>`).join("")}</div>`
    : "";
  const changeHtml = result.changes.length
    ? `<div class="section-label mt24"><i class="ti ti-trending-up"></i> PROCHAINE FOIS (difficulte ajustee)</div>${result.changes.map(c =>
        c.note
          ? `<div class="hint">${esc(c.name)} : <span class="green">${esc(c.note)}</span></div>`
          : `<div class="hint">${esc(c.name)} : ${c.from} &rarr; <span class="green">${c.to}</span> ${esc(c.unit)}</div>`).join("")}`
    : "";

  const stretches = stretchesForMuscles(primaryMuscles, getState().settings.zones);
  const stretchHtml = stretches.length ? panel(`
    <div class="section-label"><i class="ti ti-stretching"></i> ETIREMENTS ADAPTES A CETTE SEANCE (5 MIN)</div>
    <div class="hint mb8">Cible les muscles que tu viens vraiment de travailler. Muscles chauds = meilleur relachement.</div>
    ${stretches.map(st => `
      <div style="padding:7px 0;border-bottom:1px solid var(--line)">
        <div class="row"><span class="white" style="font-size:13px">${esc(st.name)}</span><span class="faint" style="font-size:11px">${st.sec}s</span></div>
        ${exoFigure(st.img, st.img, st.name)}
        <div class="hint faint">${esc(st.cue)}</div>
      </div>`).join("")}
  `) : "";

  app().innerHTML = panel(`
    <div class="center notif-flash">
      <div class="system-tag">SYSTEM</div>
      <div class="title-box" style="border-color:var(--green);color:var(--green);text-shadow:0 0 10px var(--green-glow)">QUETE TERMINEE</div>
    </div>
    <div class="center mt24">
      <div class="big-num green">+${result.gained}</div>
      <div class="faint" style="font-size:11px;letter-spacing:2px">XP GAGNES${result.prs.length ? " (records inclus)" : ""}</div>
    </div>
    ${prHtml}
    ${changeHtml}
    <div class="hint center mt16">Bilan enregistre. Stats, retards et difficulte mis a jour.</div>
  `) + stretchHtml + panel(`
    <button class="btn green-btn" id="fin-status"><i class="ti ti-check"></i> RETOUR AU STATUT</button>
    <button class="btn ghost mt8" id="fin-express"><i class="ti ti-bolt"></i> Nouvelle quete</button>
  `);

  document.getElementById("fin-status").addEventListener("click", () => navTo("#status"));
  document.getElementById("fin-express").addEventListener("click", () => navTo("#express"));

  showSystemEvents(result.events);
}
