// K-Arise - course en direct : chrono + GPS (distance, allure) + coaching vocal d'allure.
// API natives uniquement : Geolocation (position), SpeechSynthesis (voix), WakeLock (ecran allume).
// Limite honnete des PWA : l'ecran doit rester ALLUME pendant la course (wake lock actif) ;
// telephone verrouille = GPS coupe par Android. Brassard ou poche ecran actif conseille.
import { getState, recordRun, setSetting } from "./store.js";
import { formatPace, paceToKmh, KIND_LABELS, STRETCHES, WARMUP_RUN, negativeSplitAnalysis, hrFeedback, estimateFcMax, paceZone, paceCoachStep, coachMessage, paceSpeech } from "./running.js";
import { app, esc, toast, panel, navTo, setHeader, showSystemEvents, exoFigure } from "./ui.js";
import { computeNeeds } from "./nutrition.js";
import { keepAwake, releaseAwake, onAwakeChange, awakeStatus } from "./wakelock.js";

// ---------- Voix ----------
// Limite honnete des PWA : SpeechSynthesis (comme le GPS) est suspendue par Android/iOS
// des que l'ecran se verrouille. Aucun contournement possible sans empaqueter l'app en
// natif (Capacitor + service en arriere-plan) — hors de portee d'une PWA statique.
// Palliatif : wake lock (plus bas) qui EMPECHE le verrouillage tant que la course tourne.
let voiceOn = true;
let lastSpokenAt = 0;
let chosenVoice = null;

// Choisit la meilleure voix fr-FR disponible (les voix "reseau"/ameliorees sonnent moins
// robotiques que la voix locale par defaut). Les voix se chargent de façon asynchrone sur
// certains navigateurs -> on retente au changement (onvoiceschanged).
function pickVoice() {
  if (!("speechSynthesis" in window)) return;
  const voices = speechSynthesis.getVoices();
  if (!voices.length) return;
  chosenVoice =
    voices.find(v => /^fr/i.test(v.lang) && /Google|Microsoft|Amelie|Thomas|Audrey|Enhanced|Natural|Premium/i.test(v.name)) ||
    voices.find(v => /^fr-FR$/i.test(v.lang)) ||
    voices.find(v => /^fr/i.test(v.lang)) ||
    null;
}
if ("speechSynthesis" in window) {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}

function speak(msg, minGapMs = 15000) {
  if (!voiceOn || !("speechSynthesis" in window)) return;
  const now = Date.now();
  if (now - lastSpokenAt < minGapMs) return;
  lastSpokenAt = now;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(msg);
    u.lang = "fr-FR";
    if (chosenVoice) u.voice = chosenVoice;
    u.rate = 1.0;
    u.pitch = 1.04;
    speechSynthesis.speak(u);
  } catch (e) { /* voix indisponible : silencieux */ }
}

// Phrases d'encouragement variees (evite l'effet robotique d'un message unique repete).
// Registre mele calme technique et intensite mentale directe (inspire de discours motivationnels
// type David Goggins : discipline, refus de l'excuse) — jamais sa voix (impossible et non souhaite
// en PWA sans cloner une personne reelle), juste ce registre en francais.
const ENCOURAGEMENTS = [
  "Beau rythme, continue comme ça.",
  "Solide, garde ce tempo.",
  "Tu tiens bien la distance.",
  "Allure maîtrisée, poursuis.",
  "Ça avance bien, reste concentré.",
  "Bonne dynamique, ne lâche rien.",
  "Respiration calme, foulée régulière.",
  "Tu gères, continue sur cette lancée.",
  "Ton esprit veut s'arrêter avant ton corps. Ignore-le.",
  "Personne ne viendra courir à ta place. Continue.",
  "La difficulté d'aujourd'hui construit le mental de demain.",
  "L'excuse qui vient de te traverser l'esprit, dépasse-la.",
  "Le confort ne t'a jamais rendu plus fort. Avance.",
  "Reste dur, ne lâche rien.",
  "Chaque foulée compte. Reste concentré.",
  "Tu es capable de plus que ce que tu ressens là."
];
let lastPhraseIdx = -1;
function randomEncouragement() {
  let i;
  do { i = Math.floor(Math.random() * ENCOURAGEMENTS.length); } while (i === lastPhraseIdx && ENCOURAGEMENTS.length > 1);
  lastPhraseIdx = i;
  return ENCOURAGEMENTS[i];
}

// Badge visuel par zone d'allure (meme verdict que le coach vocal : paceZone dans running.js)
const ZONE_BADGE = {
  slow: { label: "TROP LENT · ACCELERE", color: "var(--orange)" },
  fast: { label: "TROP RAPIDE · RALENTIS", color: "var(--orange)" },
  ok: { label: "DANS LA CIBLE", color: "var(--green)" }
};

function isSpeaking() {
  try { return "speechSynthesis" in window && speechSynthesis.speaking; } catch (e) { return false; }
}

// 754 s -> "12 minutes 34" / 3725 s -> "1 heure 2 minutes"
function durationSpeech(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h) return `${h} heure${h > 1 ? "s" : ""} ${m} minute${m > 1 ? "s" : ""}`;
  return s ? `${m} minutes ${s}` : `${m} minutes`;
}

// ---------- GPS ----------
const R_EARTH = 6371;
function haversineKm(a, b) {
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLon = (b.lon - a.lon) * Math.PI / 180;
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.sqrt(s));
}

// Indicateur ecran, visible en permanence : en courant on ne peut pas verifier soi-meme
function awakeLabel(st) {
  if (!st.supported) return { txt: "ECRAN : maintien impossible sur ce navigateur. Regle la mise en veille du telephone sur 10 min.", color: "var(--orange)" };
  if (st.active) return { txt: "ECRAN MAINTENU ALLUME", color: "var(--green)" };
  if (st.error) return { txt: `ECRAN : maintien refuse (${st.error}), nouvelle tentative...`, color: "var(--orange)" };
  return { txt: "ECRAN : activation du maintien...", color: "var(--text-faint)" };
}

/*
 renderRunLive(workout?, planWeek?, planDay?)
 workout = jour du plan { kind, km, paceTarget, desc } ou null (course libre).
*/
export function renderRunLive(workout = null, planWeek = null, planDay = null) {
  setHeader("EXPLORATION EN DIRECT", true);
  const s = getState();
  voiceOn = s.settings.sound !== false;

  // Allure cible du coach vocal, reglable avant/pendant la course. Seance du plan : allure prevue.
  // Fractionne : coupee par defaut (effort/recup alternes = l'allure glissante oscille, le coach
  // crierait a chaque recup). Course libre : derniere cible choisie (memorisee).
  const isIntervals = workout && workout.kind === "intervalles";
  let target = workout ? (isIntervals ? null : workout.paceTarget || null) : (s.settings.freeRunTargetPace || null);
  const defaultTarget = () => (workout && workout.paceTarget) || (s.running.plan && s.running.plan.zones.endurance) || 6;

  app().innerHTML = panel(`
    <div class="center"><div class="system-tag" id="rl-status">EN ATTENTE DU GPS...</div></div>
    <div class="center" id="rl-awake" style="font-size:11px;letter-spacing:1px;margin-top:6px"></div>
    <div class="timer-wrap">
      <div class="timer-clock" id="rl-clock">0:00</div>
      <div class="row gap12 mt12" style="text-align:center">
        <div style="flex:1"><div class="big-num" id="rl-dist" style="font-size:28px">0.00</div><div class="faint" style="font-size:10px;letter-spacing:1px">KM</div></div>
        <div style="flex:1"><div class="big-num" id="rl-pace" style="font-size:28px">-</div><div class="faint" style="font-size:10px;letter-spacing:1px">ALLURE /KM</div></div>
        <div style="flex:1"><div class="big-num" id="rl-kmh" style="font-size:28px">-</div><div class="faint" style="font-size:10px;letter-spacing:1px">KM/H</div></div>
      </div>
    </div>
    ${workout ? `<div class="center hint mb4">Objectif : ${esc(KIND_LABELS[workout.kind])} &middot; ${workout.km} km${workout.paceTarget ? ` &middot; ${formatPace(workout.paceTarget)} (${paceToKmh(workout.paceTarget)})` : ""}</div>
    ${workout.desc ? `<div class="center hint faint mb8">${esc(workout.desc)}</div>` : ""}` : ""}
    <div class="center" id="rl-advice" style="font-size:13px;letter-spacing:2px;color:var(--cyan-soft);min-height:20px"></div>
    <div class="row mt8" style="padding:4px 0">
      <span class="dim" style="font-size:12px"><i class="ti ti-target"></i> Allure cible (coach)</span>
      <span style="display:flex;align-items:center;gap:6px">
        <button class="chip" id="rl-tgt-minus" aria-label="Cible plus rapide">&minus;5s</button>
        <span class="white" id="rl-tgt" style="min-width:70px;text-align:center;font-size:13px"></span>
        <button class="chip" id="rl-tgt-plus" aria-label="Cible plus lente">+5s</button>
        <button class="chip" id="rl-tgt-off">OFF</button>
      </span>
    </div>
    ${isIntervals ? `<div class="hint faint">Fractionne : coach d'allure coupe par defaut (effort et recup alternes). Fixe une cible si tu veux quand meme etre guide.</div>` : ""}
    <div class="btn-row mt16">
      <button class="btn green-btn" id="rl-toggle"><i class="ti ti-player-play"></i> DEMARRER</button>
      <button class="btn danger" id="rl-stop" disabled><i class="ti ti-flag"></i> TERMINER</button>
    </div>
    <div class="row mt12" style="padding:4px 0"><span class="dim" style="font-size:12px"><i class="ti ti-volume"></i> Coach vocal</span>
      <button class="chip ${voiceOn ? "on" : ""}" id="rl-voice">${voiceOn ? "ACTIVE" : "COUPE"}</button></div>
    <div class="hint faint mt8"><i class="ti ti-device-mobile"></i> K-Arise garde l'ecran allume des maintenant et jusqu'a la fin de la course, sans rien toucher. N'appuie pas sur le bouton marche/arret : ca eteint l'ecran quand meme et coupe GPS + voix. Luminosite au minimum pour la batterie.</div>
  `) + `<div id="rl-warmup">${panel(`
    <div class="section-label"><i class="ti ti-flame"></i> ECHAUFFEMENT AVANT DE PARTIR (~5 MIN)</div>
    <div class="hint mb8">Muscles et articulations prets = allure plus fluide et moins de blessures. Fais-le pendant que le GPS accroche.</div>
    ${WARMUP_RUN.map(w => `
      <div style="padding:8px 0;border-bottom:1px solid var(--line)">
        <div class="row"><span class="white" style="font-size:13px">${esc(w.name)}</span><span class="faint" style="font-size:11px">${esc(w.dose)}</span></div>
        ${exoFigure(w.img, w.img, w.name)}
        <div class="hint faint">${esc(w.cue)}</div>
      </div>`).join("")}
  `)}</div>`;

  const positions = [];      // { lat, lon, t }
  let totalKm = 0;
  let elapsed = 0;           // secondes
  let running = false;
  let watchId = null;
  let tickInt = null;
  let startedAt = null;
  let lastAnnouncedKm = 0;   // dernier kilometre entier annonce a la voix
  let lastHalfKm = 0;        // dernier demi-kilometre (500m) annonce a la voix (encouragement + direction)
  let goalAnnounced = false; // objectif de la seance annonce une seule fois
  const splits = [];         // [{km,t}] horodatage (s ecoules) a chaque km entier, pour l'analyse negative split
  let coachSt = null;        // etat du coach d'allure (hysteresis, cf. paceCoachStep)
  let coachVariant = 0;      // alterne les formulations
  let lastCoachT = -1e9;     // derniere alerte du coach (s de course), pour espacer les encouragements

  const el = id => document.getElementById(id);

  // Ecran maintenu allume DES l'ouverture (echauffement + attente GPS compris), pas seulement au depart
  const paintAwake = st => {
    const n = el("rl-awake");
    if (!n) return;
    const a = awakeLabel(st);
    n.textContent = a.txt;
    n.style.color = a.color;
  };
  const offAwake = onAwakeChange(paintAwake);
  paintAwake(awakeStatus());
  keepAwake();
  // Quitter l'ecran sans avoir lance la course : on rend la mise en veille normale au telephone
  const onLeave = () => {
    if (startedAt) return; // course lancee : on garde l'ecran allume meme si on change d'onglet
    releaseAwake();
    offAwake();
    window.removeEventListener("hashchange", onLeave);
  };
  window.addEventListener("hashchange", onLeave);

  // allure glissante sur ~45s (lissee, ignore le bruit GPS)
  function rollingPace() {
    if (positions.length < 2) return null;
    const now = positions[positions.length - 1].t;
    let i = positions.length - 2;
    let dist = 0;
    while (i >= 0 && now - positions[i].t < 45000) {
      dist += haversineKm(positions[i], positions[i + 1]);
      i--;
    }
    const dtMin = (now - positions[Math.max(0, i + 1)].t) / 60000;
    if (dist < 0.005 || dtMin <= 0) return null; // quasi immobile
    return dtMin / dist;
  }

  // Badge visuel a CHAQUE position (instantane, silencieux)
  function updateAdviceBadge(pace) {
    const adviceEl = el("rl-advice");
    if (!adviceEl) return;
    const b = ZONE_BADGE[paceZone(pace, target)];
    adviceEl.textContent = b ? b.label : "";
    if (b) adviceEl.style.color = b.color;
  }

  function renderTarget() {
    el("rl-tgt").textContent = target ? formatPace(target) : "aucune";
    el("rl-tgt-off").hidden = !target;
    if (!target) el("rl-advice").textContent = "";
  }

  function setTarget(v) {
    target = v == null ? null : Math.max(3, Math.min(12, Math.round(v * 12) / 12)); // pas de 5 s/km
    coachSt = null; // nouvelle cible : le coach repart d'un etat neutre
    if (!workout) setSetting("freeRunTargetPace", target);
    renderTarget();
  }

  function onPos(p) {
    if (!running) return;
    if (p.coords.accuracy > 30) return; // point GPS trop imprecis, ignore
    const pt = { lat: p.coords.latitude, lon: p.coords.longitude, t: Date.now() };
    const prev = positions[positions.length - 1];
    if (prev) {
      const d = haversineKm(prev, pt);
      if (d < 0.15) totalKm += d; // saut > 150 m entre 2 points = glitch GPS, ignore
    }
    positions.push(pt);
    el("rl-dist").textContent = totalKm.toFixed(2);
    const pace = rollingPace();
    if (pace) {
      el("rl-pace").textContent = formatPace(pace).replace(" /km", "");
      el("rl-kmh").textContent = paceToKmh(pace).replace(" km/h", "");
    }
    if (pace) updateAdviceBadge(pace);

    // Annonce chaque kilometre entier franchi (priorite sur les autres annonces vocales) :
    // temps du DERNIER km (plus fiable que l'allure glissante) + verdict vs la cible
    const kmFloor = Math.floor(totalKm);
    const kmJustAnnounced = kmFloor > lastAnnouncedKm;
    if (kmJustAnnounced) {
      const prevT = splits.length ? splits[splits.length - 1].t : 0;
      const kmPace = (elapsed - prevT) / 60 / (kmFloor - lastAnnouncedKm);
      lastAnnouncedKm = kmFloor;
      lastHalfKm = kmFloor * 2; // le demi-km coincide avec ce kilometre : evite le doublon d'annonce
      splits.push({ km: kmFloor, t: elapsed });
      const z = paceZone(kmPace, target);
      const verdict = z === "slow" ? " Trop lent pour ta cible." : z === "fast" ? " Trop rapide pour ta cible." : z === "ok" ? " Dans ta cible." : "";
      const kmTxt = kmPace > 0 ? ` Dernier kilomètre en ${paceSpeech(kmPace)}.` : "";
      speak(`${kmFloor} kilomètre${kmFloor > 1 ? "s" : ""} en ${durationSpeech(elapsed)}.${kmTxt}${verdict}`, 0);
    }

    if (workout && workout.km && !goalAnnounced && totalKm >= workout.km) {
      // Objectif de la seance atteint (une seule fois)
      goalAnnounced = true;
      speak(`Objectif atteint : ${workout.km} kilomètres. Tu peux ralentir ou continuer si tu veux prolonger.`, 0);
      const adviceEl = el("rl-advice");
      if (adviceEl) { adviceEl.textContent = "OBJECTIF ATTEINT"; adviceEl.style.color = "var(--green)"; }
    } else if (!kmJustAnnounced && target && pace && !isSpeaking()) {
      // Coach d'allure : previent des qu'on sort durablement de la cible (trop lent / trop rapide),
      // rappelle tant que ca dure, confirme le retour dans la cible. Hysteresis : paceCoachStep.
      const r = paceCoachStep(coachSt, pace, target, elapsed * 1000);
      coachSt = r.st;
      if (r.say) { speak(coachMessage(r.say, pace, target, coachVariant++), 0); lastCoachT = elapsed; }
    }

    // Encouragement tous les 500m, uniquement quand le coach n'a rien a corriger
    const halfFloor = Math.floor(totalKm * 2);
    if (!kmJustAnnounced && halfFloor > lastHalfKm) {
      lastHalfKm = halfFloor;
      const offTarget = target && coachSt && coachSt.zone !== "ok";
      if (pace && !offTarget && elapsed - lastCoachT > 20 && !isSpeaking()) speak(randomEncouragement(), 0);
    }
    el("rl-status").textContent = "GPS OK · EN COURSE";
  }

  function startWatch() {
    if (!("geolocation" in navigator)) { toast("GPS indisponible sur cet appareil."); return false; }
    watchId = navigator.geolocation.watchPosition(onPos,
      err => { el("rl-status").textContent = "GPS : " + (err.code === 1 ? "PERMISSION REFUSEE" : "SIGNAL FAIBLE"); },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 });
    return true;
  }

  function fmtClock(sec) {
    const m = Math.floor(sec / 60), ss = sec % 60;
    return `${m}:${String(ss).padStart(2, "0")}`;
  }

  el("rl-toggle").addEventListener("click", async () => {
    if (!running) {
      if (watchId == null && !startWatch()) return;
      if (!startedAt) {
        startedAt = Date.now();
        const tgt = target ? ` Allure cible ${paceSpeech(target)} au kilo.` : "";
        speak((workout ? `C'est parti. Objectif ${workout.km} kilomètres.` : "C'est parti.") + tgt, 0);
      }
      running = true;
      keepAwake();
      tickInt = setInterval(() => { elapsed++; el("rl-clock").textContent = fmtClock(elapsed); }, 1000);
      el("rl-toggle").innerHTML = '<i class="ti ti-player-pause"></i> PAUSE';
      el("rl-stop").disabled = false;
      const wu = el("rl-warmup"); if (wu) wu.style.display = "none"; // echauffement fait, on degage l'ecran
    } else {
      running = false; // pause : l'ecran reste allume (tu vas reprendre)
      clearInterval(tickInt);
      el("rl-toggle").innerHTML = '<i class="ti ti-player-play"></i> REPRENDRE';
      el("rl-status").textContent = "EN PAUSE";
    }
  });

  // Coach vocal on/off pour CETTE course (le chip n'avait aucun listener avant la V4)
  el("rl-voice").addEventListener("click", () => {
    voiceOn = !voiceOn;
    el("rl-voice").classList.toggle("on", voiceOn);
    el("rl-voice").textContent = voiceOn ? "ACTIVE" : "COUPE";
    if (!voiceOn) { try { speechSynthesis.cancel(); } catch (e) {} }
    else speak("Coach vocal activé.", 0);
  });

  renderTarget();
  el("rl-tgt-minus").addEventListener("click", () => setTarget(target == null ? defaultTarget() : target - 1 / 12));
  el("rl-tgt-plus").addEventListener("click", () => setTarget(target == null ? defaultTarget() : target + 1 / 12));
  el("rl-tgt-off").addEventListener("click", () => setTarget(null));

  el("rl-stop").addEventListener("click", () => {
    if (totalKm < 0.05 || elapsed < 30) {
      if (!confirm("Course tres courte (GPS a peine demarre). Enregistrer quand meme ?")) return;
    }
    running = false;
    clearInterval(tickInt);
    if (watchId != null) navigator.geolocation.clearWatch(watchId);
    releaseAwake();
    offAwake();
    window.removeEventListener("hashchange", onLeave);
    try { speechSynthesis.cancel(); } catch (e) {}

    const distanceKm = Math.max(0.1, Math.round(totalKm * 100) / 100);
    const durationMin = Math.max(1, Math.round(elapsed / 60));
    speak(`Course terminée. ${distanceKm} kilomètres. Bien joué.`, 0);
    renderRunBilan({ distanceKm, durationMin, durationSec: elapsed, kind: workout ? workout.kind : null, planWeek, planDay, splits, totalDurationSec: elapsed });
  });
}

// ---------- Bilan course : effort ressenti + douleur (nourrit la charge unifiee et les garde-fous) ----------
export function renderRunBilan(data) {
  setHeader("BILAN D'EXPLORATION", false);
  app().innerHTML = panel(`
    <div class="center mb16"><div class="system-tag">SYSTEM</div><div class="title-box">BILAN</div></div>
    <div class="center white mb12" style="font-size:15px">${data.distanceKm} km &middot; ${data.durationMin} min</div>

    <div class="section-label">EFFORT RESSENTI (charge d'entrainement)</div>
    <div class="chips mb12" id="rb-rpe">
      <span class="chip" data-v="3"><i class="ti ti-mood-smile"></i> Facile</span>
      <span class="chip on" data-v="5"><i class="ti ti-flame"></i> Correct</span>
      <span class="chip" data-v="7"><i class="ti ti-mood-sad"></i> Dur</span>
      <span class="chip" data-v="9"><i class="ti ti-skull"></i> Tres dur</span>
    </div>

    <div class="section-label">DOULEUR TIBIAS / GENOUX ?</div>
    <div class="hint mb8">Signal precoce de periostite ou de genou du coureur : aucun capteur ne le voit, toi si.</div>
    <div class="chips mb12" id="rb-pain">
      <span class="chip on" data-v=""><i class="ti ti-circle-check"></i> Aucune</span>
      <span class="chip" data-v="legere"><i class="ti ti-alert-triangle"></i> Legere</span>
      <span class="chip" data-v="forte"><i class="ti ti-hand-stop"></i> Forte</span>
    </div>

    <button class="btn green-btn mt8" id="rb-save"><i class="ti ti-check"></i> VALIDER</button>
  `);

  ["rb-rpe", "rb-pain"].forEach(gid =>
    document.querySelectorAll(`#${gid} .chip`).forEach(chip =>
      chip.addEventListener("click", () => {
        document.querySelectorAll(`#${gid} .chip`).forEach(c => c.classList.remove("on"));
        chip.classList.add("on");
      })));

  document.getElementById("rb-save").addEventListener("click", () => {
    const rpeScore = parseInt(document.querySelector("#rb-rpe .chip.on")?.dataset.v) || 5;
    const pain = document.querySelector("#rb-pain .chip.on")?.dataset.v || null;
    const result = recordRun(Object.assign({}, data, { rpeScore, pain: pain || null }));
    if (result.planAdapted) toast(result.planAdapted, 6000);
    else if (data.kind === "test") toast("Test 5K enregistre. Onglet Course > RECALIBRER pour caler tes allures dessus.", 5000);
    showSystemEvents(result.events, () => renderRunFinish(result, data.distanceKm, data.durationMin));
    if (!result.events.length) renderRunFinish(result, data.distanceKm, data.durationMin);
  });
}

// ---------- Fin de course : XP + etirements + nutrition de recup ----------
export function renderRunFinish(result, distanceKm, durationMin) {
  setHeader("EXPLORATION TERMINEE", false);
  const s = getState();
  const needs = computeNeeds(s.profile, s.history[0]); // history[0] = la course qu'on vient d'enregistrer
  const pace = durationMin / distanceKm;
  const entry = result.entry; // course qu'on vient d'enregistrer (splits, FC, type)

  // Negative split : uniquement dispo pour les courses GPS live (splits par km enregistres)
  const neg = entry?.run?.splits ? negativeSplitAnalysis(entry.run.splits, durationMin * 60) : null;
  const negColor = neg ? (neg.negative ? "var(--green)" : neg.positive ? "var(--orange)" : "var(--text-faint)") : null;
  const negHtml = neg ? `<div class="hint mt8" style="color:${negColor}">
    <i class="ti ti-arrows-diff"></i> 1re moitie ${formatPace(neg.firstPace)} &middot; 2e moitie ${formatPace(neg.secondPace)}
    ${neg.negative ? " &middot; negative split reussi, exactement la strategie visee !" : neg.positive ? " &middot; parti trop vite : vise une 2e moitie plus rapide la prochaine fois." : " &middot; allure regulière."}
  </div>` : "";

  // FC : feedback uniquement si une FC moyenne est connue (Strava, saisie manuelle, ou fusion post-sync)
  const fcMax = estimateFcMax(s.profile.age);
  const hr = entry?.run?.avgHr && entry?.run?.kind ? hrFeedback(entry.run.avgHr, entry.run.kind, fcMax) : null;
  const hrColor = hr ? (hr.level === "high" ? "var(--orange)" : hr.level === "low" ? "var(--green)" : "var(--text-faint)") : null;
  const hrHtml = hr ? `<div class="hint mt8" style="color:${hrColor}">
    <i class="ti ti-heart-rate-monitor"></i> ${esc(hr.msg)}
  </div>` : "";

  const stretchRows = STRETCHES.map(st => `
    <div style="padding:7px 0;border-bottom:1px solid var(--line)">
      <div class="row"><span class="white" style="font-size:13px">${esc(st.name)}</span><span class="faint" style="font-size:11px">${st.sec}s</span></div>
      ${exoFigure(st.img, st.img, st.name)}
      <div class="hint faint">${esc(st.cue)}</div>
    </div>`).join("");

  app().innerHTML = panel(`
    <div class="center notif-flash">
      <div class="system-tag">SYSTEM</div>
      <div class="title-box" style="border-color:var(--green);color:var(--green);text-shadow:0 0 10px var(--green-glow)">EXPLORATION TERMINEE</div>
    </div>
    <div class="center mt16">
      <div class="big-num green">+${result.gained}</div>
      <div class="faint" style="font-size:11px;letter-spacing:2px">XP GAGNES${result.isPacePr ? " · PR D'ALLURE" : ""}</div>
    </div>
    <div class="row gap12 mt16" style="text-align:center">
      <div style="flex:1"><div class="white" style="font-size:18px">${distanceKm}</div><div class="faint" style="font-size:10px">KM</div></div>
      <div style="flex:1"><div class="white" style="font-size:18px">${durationMin}</div><div class="faint" style="font-size:10px">MIN</div></div>
      <div style="flex:1"><div class="white" style="font-size:18px">${formatPace(pace).replace(" /km", "")}</div><div class="faint" style="font-size:10px">/KM</div></div>
    </div>
    ${negHtml}${hrHtml}
  `) + panel(`
    <div class="section-label"><i class="ti ti-stretching"></i> ETIREMENTS DE RECUPERATION (5 MIN)</div>
    <div class="hint mb8">A faire maintenant, muscles chauds : reduit les courbatures et protege tes prochaines seances.</div>
    ${stretchRows}
  `) + panel(`
    <div class="section-label"><i class="ti ti-flame"></i> RECUP NUTRITION (dans l'heure)</div>
    <div class="row gap12" style="text-align:center;margin:8px 0">
      <div style="flex:1"><div class="white" style="font-size:18px">${needs.post.protein}g</div><div class="faint" style="font-size:10px">PROTEINES</div></div>
      <div style="flex:1"><div class="white" style="font-size:18px">${needs.post.carbs}g</div><div class="faint" style="font-size:10px">GLUCIDES</div></div>
      <div style="flex:1"><div class="white" style="font-size:18px">${needs.post.kcal}</div><div class="faint" style="font-size:10px">KCAL</div></div>
    </div>
    <div class="hint mb8">Les glucides rechargent le glycogene brule en course, les proteines reparent. Bois ${(needs.daily.water / 1000).toFixed(1)} L sur la journee.</div>
    <button class="btn green-btn" id="rf-recipe"><i class="ti ti-tools-kitchen-2"></i> VOIR LES RECETTES DE RECUP</button>
  `) + panel(`
    <button class="btn" id="rf-course"><i class="ti ti-run"></i> RETOUR A L'EXPLORATION</button>
    <button class="btn ghost mt8" id="rf-status"><i class="ti ti-layout-grid"></i> STATUT</button>
  `);

  document.getElementById("rf-recipe").addEventListener("click", () => navTo("#nutrition"));
  document.getElementById("rf-course").addEventListener("click", () => navTo("#course"));
  document.getElementById("rf-status").addEventListener("click", () => navTo("#status"));
}
