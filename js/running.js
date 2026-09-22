// K-Arise - domaine course a pied : estimation du niveau, zones d'allure, generation de plan.
// Logique pure : zero DOM, zero reseau, deterministe. Plans type Hal Higdon / Jack Daniels simplifies.

export const RUN_GOALS = {
  "5k":       { label: "5 KM",          distanceKm: 5,    weeks: 6,  minVolume: 8,  peak: { debutant: 20, intermediaire: 28, avance: 35 }, longCap: 8 },
  "10k":      { label: "10 KM",         distanceKm: 10,   weeks: 8,  minVolume: 12, peak: { debutant: 30, intermediaire: 38, avance: 45 }, longCap: 12 },
  "semi":     { label: "SEMI-MARATHON", distanceKm: 21.1, weeks: 10, minVolume: 20, peak: { debutant: 40, intermediaire: 48, avance: 55 }, longCap: 18 },
  "marathon": { label: "MARATHON",      distanceKm: 42.2, weeks: 12, minVolume: 30, peak: { debutant: 55, intermediaire: 62, avance: 70 }, longCap: 32 }
};

export const KIND_LABELS = {
  endurance: "Endurance fondamentale",
  tempo: "Tempo",
  intervalles: "Intervalles",
  longue: "Sortie longue",
  course: "JOUR DE COURSE",
  test: "Test 5K chrono"
};

// Jours de la semaine assignes aux seances (3/sem ou 4/sem). La longue/course tombe le dimanche.
export function scheduleDays(nbSessions) {
  return nbSessions === 3 ? ["Mardi", "Jeudi", "Dimanche"] : ["Mardi", "Jeudi", "Samedi", "Dimanche"];
}

export const DAY_NAMES = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const DAY_MS = 86400000;
const WEEK_MS = 7 * DAY_MS;
const MAX_PLAN_WEEKS = 40; // course tres lointaine : le plan demarre plus tard (base libre d'ici la)

// Lundi 00:00 (heure locale) de la semaine contenant d
export function mondayOf(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

// "2026-11-22" -> date LOCALE (new Date("YYYY-MM-DD") = minuit UTC, peut tomber la veille)
function parseLocalDate(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(str);
}

// Debut du plan (ms). Plans V4 : startDate = lundi de la 1re semaine ; anciens plans : generatedAt.
export function planStart(plan) {
  return new Date(plan.startDate || plan.generatedAt).getTime();
}

// 5.5 min/km -> "10.9 km/h"
export function paceToKmh(minKm) {
  if (!minKm || !isFinite(minKm)) return "-";
  return (Math.round((60 / minKm) * 10) / 10) + " km/h";
}

// Echauffement dynamique pre-course (~5 min). Visuels animes locaux (assets/exo/wu-*.webp).
export const WARMUP_RUN = [
  { name: "Rotations de chevilles", dose: "20s par cote", cue: "Pointe au sol, dessine des cercles amples dans les deux sens.", img: "assets/exo/wu-chevilles.webp" },
  { name: "Cercles de hanches", dose: "10 par sens", cue: "Mains sur les hanches, cercles larges et controles.", img: "assets/exo/wu-hanches.webp" },
  { name: "Cercles de bras", dose: "15s", cue: "Bras tendus, cercles avant puis arriere, epaules relachees.", img: "assets/exo/wu-bras.webp" },
  { name: "Fentes marchees", dose: "10 pas", cue: "Grand pas, genou arriere vers le sol, buste droit.", img: "assets/exo/wu-fentes.webp" },
  { name: "Montees de genoux (skipping)", dose: "30s", cue: "Genoux hauts, rythme vif, reste leger sur l'avant-pied.", img: "assets/exo/wu-skipping.webp" },
  { name: "Talons-fesses", dose: "30s", cue: "Talons qui claquent vers les fesses, cadence rapide, buste droit.", img: "assets/exo/wu-talons-fesses.webp" }
];

// Etirements post-course (recuperation). Meme logique que les consignes muscu : local, systematique.
export const STRETCHES = [
  { name: "Quadriceps debout", sec: 30, cue: "Talon vers la fesse, genoux serres, bassin neutre. 30s par jambe.", img: "assets/exo/st-quadriceps.webp" },
  { name: "Ischio-jambiers", sec: 30, cue: "Jambe tendue sur un support bas, dos droit, penche-toi depuis la hanche.", img: "assets/exo/st-ischios.webp" },
  { name: "Mollets contre un mur", sec: 30, cue: "Jambe arriere tendue, talon au sol, pousse le mur. 30s par jambe.", img: "assets/exo/st-mollets.webp" },
  { name: "Psoas (fente basse)", sec: 30, cue: "Genou arriere au sol, pousse le bassin vers l'avant, buste droit.", img: "assets/exo/st-psoas.webp" },
  { name: "Fessiers (chiffre 4)", sec: 30, cue: "Allonge, cheville sur le genou oppose, tire la cuisse vers toi.", img: "assets/exo/st-fessiers.webp" }
];

export function paceOf(entry) {
  const r = entry.run || {};
  return r.paceMinKm || (r.distanceKm ? (entry.durationMin / r.distanceKm) : null);
}

// 5.12 min/km -> "5:07 /km"
export function formatPace(minKm) {
  if (!minKm || !isFinite(minKm)) return "-";
  const m = Math.floor(minKm);
  const s = Math.round((minKm - m) * 60);
  return `${m}:${String(s === 60 ? 0 : s).padStart(2, "0")} /km`;
}

function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/*
 estimateFitness(runs, questionnaire)
 runs = entrees history type "run" (recent -> ancien).
 Retour : { level, weeklyKm, basePace, longestKm, source }
*/
export function estimateFitness(runs, questionnaire, now = Date.now()) {
  const cutoff = now - 8 * WEEK_MS; // 8 semaines
  // Les courses a l'allure impossible (saut GPS, saisie fausse ; marquees run.suspect) sont
  // ecartees : une seule suffisait a produire des zones d'allure negatives dans tout le plan.
  const recent = (runs || []).filter(h => new Date(h.date).getTime() >= cutoff && !(h.run && h.run.suspect));

  // Test 5K chrono recent : la seule mesure MAXIMALE. Les allures d'entrainement sous-maximales
  // sont biaisees (les debutants courent tout trop vite) ; un test ecrase la mediane pour les zones.
  const test = recent.find(h => h.run.kind === "test" && (h.run.distanceKm || 0) >= 4);
  const testPace = test ? test.run.paceMinKm : null;

  if (recent.length >= 3) {
    // Volume hebdo sur les 4 dernieres semaines, semaines SANS course comprises : 20 km courus sur
    // une seule semaine du mois = 5 km/sem, pas 20 (surestimer le volume = plan trop lourd = blessure).
    // Diviseur = semaines reellement couvertes par l'historique (nouvel utilisateur : pas de penalite).
    const fourWeeks = now - 4 * WEEK_MS;
    const km4 = recent.filter(h => new Date(h.date).getTime() >= fourWeeks)
      .reduce((a, h) => a + (h.run.distanceKm || 0), 0);
    const oldest = Math.min(...runs.map(h => new Date(h.date).getTime()));
    const weeksCovered = Math.max(1, Math.min(4, Math.ceil((now - oldest) / WEEK_MS)));
    const weeklyKm = Math.round(km4 / weeksCovered);
    const paces = recent.filter(h => (h.run.distanceKm || 0) >= 3).map(paceOf).filter(Boolean);
    const basePace = median(paces) || 6.5;
    const longestKm = Math.max(...recent.map(h => h.run.distanceKm || 0));
    const level = (weeklyKm >= 35 || basePace < 5.0) ? "avance"
                : (weeklyKm >= 15 || basePace < 6.0) ? "intermediaire" : "debutant";
    return { level, weeklyKm, basePace: Math.round(basePace * 100) / 100, longestKm, testPace, source: testPace ? "test" : "runs" };
  }

  if (questionnaire && questionnaire.level) {
    const q = questionnaire;
    const basePace = q.level === "avance" ? 5.0 : q.level === "intermediaire" ? 5.8 : 6.5;
    return { level: q.level, weeklyKm: q.weeklyKm || 10, basePace, longestKm: q.longestKm || 5, testPace, source: "questionnaire" };
  }

  return { level: "debutant", weeklyKm: 10, basePace: 6.5, longestKm: 5, testPace, source: "defaut" };
}

// Zones d'allure derivees de l'allure de base (Jack Daniels ultra-simplifie)
export function paceZones(basePace) {
  return {
    endurance: Math.round((basePace + 0.65) * 100) / 100,
    tempo: Math.round((basePace - 0.3) * 100) / 100,
    intervalle: Math.round((basePace - 0.8) * 100) / 100
  };
}

// ---------- Frequence cardiaque : zones par type de seance ----------
// FCmax estimee (formule age-predite, la seule donnee dispo sans test labo) : 220 - age.
// Approximatif de +-10 bpm par personne (Tanaka 2001 le sait mieux mais demande + de donnees) ;
// utilise comme REPERE, jamais comme verite absolue.
export function estimateFcMax(age) {
  return age && age > 0 ? Math.round(208 - 0.7 * age) : null; // Tanaka 2001, plus fiable que 220-age
}

// Bornes en % de FCmax par type de seance (zones Karvonen simplifiees, sans FC repos)
const HR_ZONE_PCT = {
  endurance: [0.65, 0.78], tempo: [0.80, 0.88], intervalles: [0.88, 0.97],
  longue: [0.68, 0.80], course: [0.80, 0.95], test: [0.88, 1.0]
};

export function hrZoneFor(kind, fcMax) {
  if (!fcMax) return null;
  const pct = HR_ZONE_PCT[kind] || HR_ZONE_PCT.endurance;
  return { min: Math.round(fcMax * pct[0]), max: Math.round(fcMax * pct[1]) };
}

/*
 hrFeedback(avgHr, kind, fcMax) -> { level: "ok"|"high"|"low", msg } ou null si pas de donnee
 FC nettement AU-DESSUS de la zone attendue pour l'allure/le type de seance = signal precoce
 de fatigue accumulee, chaleur ou deshydratation (le coeur travaille plus pour la meme vitesse).
*/
export function hrFeedback(avgHr, kind, fcMax) {
  if (!avgHr || !fcMax) return null;
  const zone = hrZoneFor(kind, fcMax);
  if (!zone) return null;
  if (avgHr > zone.max + 5) {
    return { level: "high", msg: `FC moyenne ${avgHr} bpm, au-dessus de la zone attendue (${zone.min}-${zone.max}). Signe possible de fatigue, chaleur ou deshydratation : surveille les prochaines seances.` };
  }
  if (avgHr < zone.min - 15) {
    return { level: "low", msg: `FC moyenne ${avgHr} bpm, nettement sous la zone attendue (${zone.min}-${zone.max}). Bon signe (forme, fraicheur) ou capteur peu fiable.` };
  }
  return { level: "ok", msg: `FC moyenne ${avgHr} bpm, coherente avec la zone ${(KIND_LABELS[kind] || kind).toLowerCase()} (${zone.min}-${zone.max}).` };
}

// ---------- Negative split : 1re moitie vs 2e moitie (par temps de course, pas par distance) ----------
// splits = [{km, t}] horodatage (secondes ecoulees) a chaque kilometre entier franchi, dans l'ordre.
// Negative split = 2e moitie plus rapide que la 1re : strategie recommandee sur les seances de qualite.
export function negativeSplitAnalysis(splits, totalDurationSec) {
  if (!Array.isArray(splits) || splits.length < 4) return null; // pas assez de kms pour un split fiable
  const n = splits.length;
  const mid = Math.floor(n / 2);
  const firstHalfKm = splits[mid - 1].km;
  const firstHalfSec = splits[mid - 1].t;
  const secondHalfKm = splits[n - 1].km - firstHalfKm;
  const secondHalfSec = (totalDurationSec || splits[n - 1].t) - firstHalfSec;
  if (firstHalfKm <= 0 || secondHalfKm <= 0) return null;
  const firstPace = firstHalfSec / 60 / firstHalfKm;
  const secondPace = secondHalfSec / 60 / secondHalfKm;
  const deltaPct = Math.round(((firstPace - secondPace) / firstPace) * 1000) / 10; // >0 = negative split
  return { firstPace, secondPace, negative: deltaPct > 1, positive: deltaPct < -1, deltaPct };
}

// Zones derivees d'un TEST 5K a fond (relations type Daniels/VDOT) — bien plus fiables
// que la mediane d'entrainement : allure seuil ~ +0.3, endurance ~ +1.1, VO2max ~ allure test.
export function paceZonesFromTest(testPace) {
  return {
    endurance: Math.round((testPace + 1.1) * 100) / 100,
    tempo: Math.round((testPace + 0.3) * 100) / 100,
    intervalle: Math.round(testPace * 100) / 100
  };
}

// Allure course cible depuis le test 5K (equivalences inter-distances approx.)
function racePaceFromTest(testPace, distanceKm) {
  const adj = distanceKm <= 5 ? 0 : distanceKm <= 10 ? 0.18 : distanceKm <= 21.1 ? 0.45 : 0.75;
  return Math.round((testPace + adj) * 100) / 100;
}

// Allure course cible interpolee selon la distance objectif (plus long = plus lent que base)
function racePace(basePace, distanceKm) {
  const adj = distanceKm <= 5 ? -0.35 : distanceKm <= 10 ? -0.15 : distanceKm <= 21.1 ? 0.15 : 0.45;
  return Math.round((basePace + adj) * 100) / 100;
}

// Allure de course PREDITE par le niveau actuel (sans objectif chrono) — utilisee pour generer
// le jour J par defaut, et pour comparer un objectif chrono declare a la realite (recalibratePlan).
export function predictedRacePace(fitness, distanceKm) {
  return fitness.testPace ? racePaceFromTest(fitness.testPace, distanceKm) : racePace(fitness.basePace, distanceKm);
}

// Structure concrete d'une seance de fractionne : progresse au fil du plan
// (fractions courtes -> longues), calibree sur le budget km du jour.
// Debutant : dose "decouverte" courte 1 sem/3 (la base reste tempo, cf. Rosenblat 2025).
function intervalStruct(level, w, dayKm) {
  const effortKm = level === "debutant" ? 0.3 : (w % 4 === 2 ? 0.4 : w % 4 === 0 ? 1.0 : 0.8);
  const reps = Math.max(4, Math.min(level === "debutant" ? 8 : 10,
    Math.round((dayKm * 0.55) / effortKm)));
  const recovKm = effortKm <= 0.4 ? 0.2 : 0.4;
  return { reps, effortKm, recovKm };
}

function intervalDesc(st) {
  const eff = st.effortKm < 1 ? `${Math.round(st.effortKm * 1000)} m` : `${st.effortKm} km`;
  const rec = `${Math.round(st.recovKm * 1000)} m`;
  return `${st.reps} x ${eff} a allure VO2max (allure test 5K), recup ${rec} en trottinant entre chaque. Echauffement 1 km facile avant, retour au calme apres. Arrete la serie si l'allure s'effondre.`;
}

/*
 generatePlan({ goal, raceDate, fitness, targetTimeMin, startDate?, totalWeeks?, now? })
 Retour : { goal, raceTarget, raceDate, short, startDate, weeks: [{num, volumeKm, deload, taper,
            days:[{kind, km, paceTarget, dayName, struct?, desc, done}]}], zones, fitness, generatedAt }
 Regles : +10%/sem max, decharge toutes les 4 semaines, taper 2 dernieres semaines,
          sortie longue = 30% du volume (plafonnee), derniere semaine = jour de course.
 Semaines lundi -> dimanche, ancrees sur le lundi de la semaine courante (startDate).
 raceDate : le plan se TERMINE la semaine de la course (le jour J tombe le vrai jour), quelle que
 soit la duree standard de l'objectif. short = course dans moins de 4 semaines (surtout de l'affutage).
 startDate/totalWeeks : imposes lors d'une regeneration (recalage, intensification) pour garder
 la numerotation et la fin du plan.
 targetTimeMin (optionnel) : chrono vise sur la distance (ex: 50 pour 10K en 50 min) ->
 allure du jour J calee dessus + drapeau "ambitieux" si l'ecart au niveau actuel est grand.
*/
export function generatePlan({ goal, raceDate, fitness, targetTimeMin, startDate, totalWeeks, fromWeek, now = Date.now() }) {
  const g = RUN_GOALS[goal];
  if (!g) return null;
  // Zones : test 5K recent (mesure maximale, fiable) > mediane d'entrainement (biaisee)
  const zones = fitness.testPace ? paceZonesFromTest(fitness.testPace) : paceZones(fitness.basePace);
  // Allure jour J PREDITE par le niveau actuel
  const predicted = predictedRacePace(fitness, g.distanceKm);
  const targetPace = (targetTimeMin && targetTimeMin > 0) ? Math.round((targetTimeMin / g.distanceKm) * 100) / 100 : null;

  let start = startDate ? new Date(startDate) : mondayOf(now);
  let weeks = totalWeeks || g.weeks;
  let raceDow = null, short = false;
  if (raceDate) {
    const race = parseLocalDate(raceDate);
    let w = Math.round((mondayOf(race).getTime() - start.getTime()) / WEEK_MS) + 1; // semaine de course incluse
    if (w > MAX_PLAN_WEEKS && !startDate) {
      start = new Date(mondayOf(race).getTime() - (MAX_PLAN_WEEKS - 1) * WEEK_MS);
      start = mondayOf(start); // re-aligne apres un eventuel changement d'heure
      w = MAX_PLAN_WEEKS;
    }
    if (w >= 1 && w <= MAX_PLAN_WEEKS) {
      if (!totalWeeks) weeks = w;
      if (weeks === w) { raceDow = (race.getDay() + 6) % 7; short = w < 4; }
    }
  }
  // ---------- Objectif chrono : programme en fonction du temps restant ----------
  // Les allures d'entrainement progressent LINEAIREMENT de ton niveau actuel (semaine fromWeek) vers
  // le niveau de l'objectif (fin de construction, avant l'affutage) — mais jamais plus vite que le
  // gain plausible dans le temps restant (WEEKLY_GAIN) : s'entrainer a une allure revee = blessure.
  // Si l'objectif depasse ce rythme sur, le plan vise le max atteignable et le dit (feasible:false).
  // Les tests 5K de controle recalent ensuite le tout sur la realite (adaptPlan).
  const from = Math.max(1, Math.min(fromWeek || 1, weeks));
  const buildEnd = Math.max(from, weeks - 2);
  const buildWeeks = buildEnd - from;
  let reach = predicted, raceTarget = null;
  if (targetPace) {
    const maxGain = Math.min(MAX_TOTAL_GAIN, (WEEKLY_GAIN[fitness.level] || WEEKLY_GAIN.debutant) * buildWeeks);
    const feasiblePace = Math.round(predicted * (1 - maxGain) * 100) / 100;
    const feasible = targetPace >= feasiblePace;
    reach = feasible ? Math.min(predicted, targetPace) : feasiblePace;
    raceTarget = {
      timeMin: targetTimeMin, pace: targetPace, predictedPace: predicted,
      feasible, reachPace: reach, realisticTimeMin: Math.round(reach * g.distanceKm * 10) / 10,
      weeksToBuild: buildWeeks,
      ambitious: !feasible,
      easy: targetPace > predicted + 0.3 // objectif deja dans les jambes
    };
  }
  const rp = raceTarget ? (raceTarget.feasible ? targetPace : reach) : predicted;
  const r2 = v => Math.round(v * 100) / 100;
  const weekZones = w => {
    const p = buildWeeks > 0 ? Math.max(0, Math.min(1, (w - from) / buildWeeks)) : 0;
    const delta = (predicted - reach) * p;
    // endurance a demi-decalage : le footing doit rester facile meme quand le moteur progresse
    return { endurance: r2(zones.endurance - delta * 0.5), tempo: r2(zones.tempo - delta), intervalle: r2(zones.intervalle - delta) };
  };
  // Tests 5K de controle (objectif chrono, plan >= 8 sem) : mi-parcours + fin de construction.
  const testWeeks = [];
  if (raceTarget && weeks >= 8) {
    for (let tw of [Math.round((1 + buildEnd) / 2), buildEnd - 1]) {
      if (tw % 4 === 0) tw--; // pas pendant une decharge
      if (tw > from && tw < weeks - 1 && !testWeeks.includes(tw)) testWeeks.push(tw);
    }
  }

  const sessionsPerWeek = fitness.level === "debutant" ? 3 : 4;
  const peak = g.peak[fitness.level] || g.peak.debutant;
  let vol = Math.max(fitness.weeklyKm || 0, g.minVolume);

  const out = [];
  let prevVol = vol;
  for (let w = 1; w <= weeks; w++) {
    // Affutage sur les 2 dernieres semaines, sauf plan court (<4 sem) ou ca reviendrait a
    // n'entrainer que de l'affutage : la derniere semaine suffit alors.
    const isTaper = weeks >= 4 ? w >= weeks - 1 : w === weeks;
    const isDeload = !isTaper && w % 4 === 0;
    let volumeKm;
    // Taper : 2 semaines, volume -40% puis -55% du pic REELLEMENT atteint (prevVol, pas la
    // cible theorique), INTENSITE ET FREQUENCE MAINTENUES (Bosquet 2007 : -41-60% = optimal)
    if (isTaper) volumeKm = Math.round(prevVol * (w === weeks ? 0.45 : 0.6));
    else if (isDeload) volumeKm = Math.round(prevVol * 0.7);
    else { volumeKm = Math.round(Math.min(prevVol * 1.10, peak)); prevVol = volumeKm; }

    // Sortie longue plafonnee a 30% du volume hebdo (consensus prevention blessure)
    const longKm = Math.min(Math.round(volumeKm * 0.3 * 10) / 10, g.longCap);
    const days = [];
    const wz = weekZones(w);
    days.push({ kind: "endurance", km: Math.round(volumeKm * 0.28 * 10) / 10, paceTarget: wz.endurance,
                desc: "Allure confortable, tu dois pouvoir parler. Finis par 4 lignes droites de 20s vives (economie de course).", done: null });
    // Distribution PYRAMIDALE pour coureur recreatif (Rosenblat 2025, meta-analyse en reseau) :
    // beaucoup de facile, du seuil regulier, le VO2max en petite dose. Debutant : dose decouverte
    // (courte, 1 semaine sur 3) pour introduire la vitesse sans casser la base aerobie.
    const wantsIntervals = !isTaper && (fitness.level === "debutant" ? w % 3 === 0 : w % 2 === 0);
    if (testWeeks.includes(w)) {
      days.push({ kind: "test", km: 5, paceTarget: wz.intervalle,
                  desc: "Test 5K de controle : 10-15 min d'echauffement facile, puis 5 km au maximum de ce que tu peux TENIR. Le resultat recale tout le plan vers ton objectif.", done: null });
    } else if (wantsIntervals) {
      const intKm = Math.round(volumeKm * (fitness.level === "debutant" ? 0.12 : 0.17) * 10) / 10;
      const struct = intervalStruct(fitness.level, w, intKm);
      days.push({ kind: "intervalles", km: intKm, paceTarget: wz.intervalle,
                  struct, desc: intervalDesc(struct), done: null });
    } else {
      days.push({ kind: "tempo", km: Math.round(volumeKm * 0.2 * 10) / 10, paceTarget: wz.tempo,
                  desc: "20-30 min continues a allure seuil : inconfortable mais regulier, phrase courte possible.", done: null });
    }
    if (sessionsPerWeek === 4) {
      days.push({ kind: "endurance", km: Math.round(volumeKm * 0.15 * 10) / 10, paceTarget: wz.endurance,
                  desc: "Footing court de recuperation, vraiment lent.", done: null });
    }
    if (w === weeks) {
      const split = "Pars prudent, negative split : la 2e moitie plus vite que la 1re.";
      const raceDesc = !raceTarget
        ? `Jour J : ${g.label}. ${split}`
        : raceTarget.feasible
          ? `Jour J : ${g.label} en ${formatPace(rp)}, objectif ${formatDuration(targetTimeMin)}. ${split}`
          : `Jour J : ${g.label}. Allure preparee ${formatPace(rp)} (~${formatDuration(raceTarget.realisticTimeMin)}) ; ton objectif ${formatDuration(targetTimeMin)} demande ${formatPace(targetPace)} : tente-le seulement si tes tests 5K l'ont confirme. ${split}`;
      days.push({ kind: "course", km: g.distanceKm, paceTarget: rp, desc: raceDesc, done: null });
    } else {
      days.push({ kind: "longue", km: longKm, paceTarget: r2(wz.endurance + 0.3),
                  desc: "Le donjon de la semaine : lent et long, c'est lui qui construit le moteur.", done: null });
    }
    const names = scheduleDays(days.length);
    days.forEach((d, i) => { d.dayName = names[i]; });
    let weekDays = days;
    if (w === weeks && raceDow != null) {
      // Semaine de course : jour J au vrai jour, veille = repos, seances d'affutage reparties
      // avant (course un lundi = aucune seance cette semaine-la, l'affutage a eu lieu avant).
      const race = days[days.length - 1];
      race.dayName = DAY_NAMES[raceDow];
      const slots = DAY_NAMES.slice(0, Math.max(0, raceDow - 1));
      const keep = days.slice(0, Math.min(days.length - 1, slots.length));
      keep.forEach((d, i) => { d.dayName = slots[Math.floor((i + 0.5) * slots.length / keep.length)]; });
      weekDays = keep.concat(race);
    }
    // Volume affiche = SOMME REELLE des seances de la semaine. Avant, c'etait la cible theorique
    // (28+20+30 % = 78 % seulement, 159 % la semaine de course) : le plan affichait un volume
    // qu'il ne prescrivait pas, et adaptPlan mesurait le decrochage contre ce chiffre faux.
    const realVolume = Math.round(weekDays.reduce((a, d) => a + (d.km || 0), 0) * 10) / 10;
    out.push({ num: w, volumeKm: realVolume, deload: isDeload, taper: isTaper, zones: wz, days: weekDays });
  }
  return {
    goal, raceTarget, raceDate: raceDate || null, short, startDate: start.toISOString(),
    weeks: out, zones: Object.assign({ course: rp }, weekZones(from)), fitness, generatedAt: new Date(now).toISOString()
  };
}

// Gain d'allure hebdo PLAUSIBLE par niveau — heuristique prudente, pas une loi : les debutants
// progressent vite, les avances lentement. Plafond total sur un plan. Sert a dire honnetement si
// l'objectif chrono tient dans le temps restant, et a ne jamais programmer plus vite que ca.
const WEEKLY_GAIN = { debutant: 0.010, intermediaire: 0.006, avance: 0.003 };
const MAX_TOTAL_GAIN = 0.12;

// "52", "49:30", "1:55:00", "1h55" -> minutes (float) ; null si illisible
export function parseDurationMin(input) {
  if (input == null) return null;
  const s = String(input).trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return null;
  const hm = /^(\d+)h(\d{1,2})?(?:m|min)?$/.exec(s);
  if (hm) return +hm[1] * 60 + (+hm[2] || 0);
  const parts = s.split(":");
  if (parts.length > 3 || parts.some(p => !/^\d+(\.\d+)?$/.test(p))) return null;
  const n = parts.map(Number);
  const v = n.length === 3 ? n[0] * 60 + n[1] + n[2] / 60 : n.length === 2 ? n[0] + n[1] / 60 : n[0];
  return v > 0 ? Math.round(v * 1000) / 1000 : null;
}

// 52.5 -> "52 min 30" ; 115 -> "1 h 55"
export function formatDuration(min) {
  if (!min || !isFinite(min)) return "-";
  const total = Math.round(min * 60);
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const pad = v => String(v).padStart(2, "0");
  if (h) return `${h} h ${pad(m)}${s ? ` min ${pad(s)} s` : ""}`;
  return s ? `${m} min ${pad(s)}` : `${m} min`;
}

// Semaine courante du plan (1-based) depuis le lundi de depart ; clampee [1, derniere semaine]
export function currentWeek(plan, now = Date.now()) {
  if (!plan) return 1;
  const elapsed = Math.floor((now - planStart(plan)) / WEEK_MS);
  return Math.max(1, Math.min(plan.weeks.length, elapsed + 1));
}

// Rapproche les runs de l'historique des jours du plan et marque "done" (mutate plan.weeks).
// Passe 1 : tag EXACT (planWeek/planDay poses au demarrage explicite d'une seance choisie
// dans l'app, cf. currentWeekDayRow) — fiable meme quand l'utilisateur fait la seance de jeudi
// un mercredi (flexibilite de jour), le tag suit la seance visee et pas la date reelle.
// Passe 2 : matching flou par distance (±30%, meme semaine) pour les courses Strava importees
// ou saisies manuellement sans tag explicite.
export function markDoneDays(plan, history) {
  if (!plan) return;
  const start = planStart(plan);
  const runs = (history || []).filter(h => h.type === "run" && h.run && new Date(h.date).getTime() >= start);
  const used = new Set();
  for (const week of plan.weeks) {
    week.days.forEach((day, idx) => {
      if (day.done) return;
      const tagged = runs.find(h => !used.has(h.date) && h.run.planWeek === week.num && h.run.planDay === idx);
      if (tagged) { day.done = { date: tagged.date, stravaId: tagged.stravaId || null }; used.add(tagged.date); }
    });
  }
  for (const week of plan.weeks) {
    for (const day of week.days) {
      if (day.done) continue;
      const match = runs.find(h => {
        if (used.has(h.date)) return false;
        const wk = Math.floor((new Date(h.date).getTime() - start) / (7 * 86400000)) + 1;
        if (wk !== week.num) return false;
        return Math.abs((h.run.distanceKm || 0) - day.km) <= day.km * 0.3;
      });
      if (match) { day.done = { date: match.date, stravaId: match.stravaId || null }; used.add(match.date); }
    }
  }
}

// Marque les jours faits puis retourne le premier jour non fait de la semaine courante (ou null).
export function nextWorkout(plan, history) {
  if (!plan) return null;
  markDoneDays(plan, history);
  const cw = currentWeek(plan);
  const week = plan.weeks[cw - 1];
  return (week && week.days.find(d => !d.done)) || null;
}

// Recalage BIDIRECTIONNEL, appele apres CHAQUE nouvelle course (GPS live, saisie, Strava) :
// (a) decrochage : 2 semaines consecutives < 60% du volume prevu (le plan redescend), ou
// (b) surperformance / test : le niveau reel a change (allure -0.25 min/km, volume +20%,
//     ou nouveau test 5K) — le plan monte.
// La regeneration GARDE l'ancrage, la fin du plan (date de course) et les semaines deja faites.
// Cooldown 7 j : sinon les memes semaines faibles re-declencheraient un recalage a chaque course.
// Retourne le nouveau plan (avec lastAdaptation { at, reason, message }) ou null.
const ADAPT_COOLDOWN_DAYS = 7;

export function adaptPlan(plan, runs, raceDate, now = Date.now()) {
  if (!plan) return null;
  const start = planStart(plan);
  // Test 5K fait pendant le plan et pas encore pris en compte : recalage IMMEDIAT (ni cooldown ni
  // recul minimum) — c'est la vraie mesure qui ajuste le programme a l'objectif chrono.
  const latestTest = (runs || []).find(h => h.type === "run" && h.run && h.run.kind === "test" && new Date(h.date).getTime() >= start);
  const freshTest = !!latestTest && (!plan.lastAdaptedAt || new Date(latestTest.date).getTime() > new Date(plan.lastAdaptedAt).getTime());
  if (!freshTest && plan.lastAdaptedAt && now - new Date(plan.lastAdaptedAt).getTime() < ADAPT_COOLDOWN_DAYS * DAY_MS) return null;
  const cw = currentWeek(plan, now);
  if (cw < 3 && !freshTest) return null; // pas assez de recul

  const fitness = estimateFitness(runs, null, now);

  // (a) decrochage (seulement avec 2 semaines pleines de recul)
  let weakStreak = 0;
  for (let w = cw >= 3 ? cw - 2 : cw; w < cw; w++) {
    const week = plan.weeks[w - 1];
    if (!week) continue;
    const done = (runs || []).filter(h => {
      const wk = Math.floor((new Date(h.date).getTime() - start) / WEEK_MS) + 1;
      return h.type === "run" && wk === w;
    }).reduce((a, h) => a + (h.run.distanceKm || 0), 0);
    if (done < week.volumeKm * 0.6) weakStreak++; else weakStreak = 0;
  }

  let reason = null, message = null;
  if (weakStreak >= 2) {
    reason = "decrochage";
    message = "Plan recale : volume des 2 dernieres semaines sous 60% du prevu, les prochaines semaines sont allegees.";
  } else {
    // (b) nouvelle mesure : test 5K (dans les DEUX sens : plus rapide ou plus lent que prevu), ou
    // progression reelle sur de vraies courses (un fitness "defaut"/questionnaire ne prouve rien)
    const old = plan.fitness || {};
    const realRuns = fitness.source === "runs" || fitness.source === "test";
    const testChanged = freshTest && fitness.testPace && (!old.testPace || Math.abs(fitness.testPace - old.testPace) > 0.05);
    const fasterPace = realRuns && old.basePace && fitness.basePace < old.basePace - 0.25;
    const moreVolume = realRuns && old.weeklyKm && fitness.weeklyKm > old.weeklyKm * 1.2;
    if (testChanged) {
      reason = "test";
      message = "Test 5K pris en compte : allures recalees sur ta vraie mesure.";
    } else if (fasterPace || moreVolume) {
      reason = "progression";
      message = "Tu progresses plus vite que prevu : plan recale sur ton niveau reel.";
    }
  }
  if (!reason) return null;

  const targetTimeMin = plan.raceTarget ? plan.raceTarget.timeMin : null;
  const newPlan = regenerate(plan, fitness, targetTimeMin, raceDate, now);
  if (reason === "test" && newPlan.raceTarget) {
    const rt = newPlan.raceTarget;
    message = rt.feasible
      ? `Test 5K pris en compte : objectif ${formatDuration(rt.timeMin)} atteignable, allures ajustees.`
      : `Test 5K pris en compte : ${formatDuration(rt.timeMin)} hors de portee d'ici la course, plan cale sur ~${formatDuration(rt.realisticTimeMin)} (progression sure max).`;
  }
  newPlan.lastAdaptedAt = new Date(now).toISOString();
  newPlan.lastAdaptation = { at: newPlan.lastAdaptedAt, reason, message };
  return newPlan;
}

// ---------- Intensification volontaire (manuelle, sur demande de l'utilisateur) ----------
// Contrairement a adaptPlan (automatique, declenche par une VRAIE mesure de progression),
// intensifyPlan repond a une demande explicite ("je veux plus dur"). canIntensify verifie
// que c'est coherent avec l'etat recent AVANT d'appliquer quoi que ce soit — sinon un simple
// souhait pourrait pousser un plan au-dela de ce que le corps encaisse.
const INTENSIFY_COOLDOWN_DAYS = 10; // laisse le temps de s'adapter avant de pouvoir re-demander
const INTENSIFY_BUMP = 0.15;        // min/km, palier modeste et borne (progressif, pas un saut)
const MIN_PACE = 3.0;               // garde-fou absolu, allure humainement plausible

/*
 canIntensify(plan, runs, loadLevel) -> { ok: true } | { ok: false, reason }
 loadLevel = trainingLoad().level calcule par l'appelant (store.js) — reste pure ici, ne
 dependant pas de store.js. Bloque si : pas de recul, charge deja elevee (ACWR), douleur
 recente, dernieres seances jugees dures, ou intensification recente (cooldown).
*/
export function canIntensify(plan, runs, loadLevel) {
  if (!plan) return { ok: false, reason: "Aucun plan actif." };
  const cw = currentWeek(plan);
  if (cw < 2) return { ok: false, reason: "Laisse au moins une semaine tourner avant d'augmenter l'intensite." };
  if (plan.lastIntensifiedAt && Date.now() - new Date(plan.lastIntensifiedAt).getTime() < INTENSIFY_COOLDOWN_DAYS * 86400000) {
    return { ok: false, reason: `Deja intensifie il y a moins de ${INTENSIFY_COOLDOWN_DAYS} jours : laisse le temps a ton corps de s'adapter avant d'en redemander.` };
  }
  if (loadLevel === "stop" || loadLevel === "caution") {
    return { ok: false, reason: "Charge d'entrainement deja elevee (indicateur ACWR) : ce n'est pas le moment d'en rajouter." };
  }
  const start = planStart(plan);
  const recent = (runs || []).filter(h => new Date(h.date).getTime() >= start).slice(0, 3);
  if (recent.length < 2) return { ok: false, reason: "Pas assez de seances recentes pour juger si tu es pret." };
  if (recent.some(h => h.run.pain === "forte" || h.run.pain === "legere")) {
    return { ok: false, reason: "Douleur signalee recemment : priorite a la recuperation avant d'augmenter l'intensite." };
  }
  const avgRpe = recent.reduce((a, h) => a + (h.run.rpeScore || 5), 0) / recent.length;
  if (avgRpe >= 8) {
    return { ok: false, reason: "Tes dernieres seances etaient deja dures (effort ressenti eleve) : laisse le plan actuel s'installer d'abord." };
  }
  return { ok: true };
}

// Regenere une semaine avec de nouvelles allures/volumes SANS perdre la progression deja
// affichee : les semaines entierement passees sont copiees telles quelles, et les jours DEJA
// FAITS de la semaine en cours gardent leur statut (best-effort par position — la structure
// d'une semaine ne depend que de son numero et du niveau, stable sauf changement de palier).
// Partagee par adaptPlan, intensifyPlan et recalibratePlan (memes contraintes de continuite).
function preserveProgress(oldPlan, newPlan, now = Date.now()) {
  newPlan.generatedAt = oldPlan.generatedAt;
  newPlan.lastIntensifiedAt = oldPlan.lastIntensifiedAt || null;
  newPlan.lastAdaptedAt = oldPlan.lastAdaptedAt || null;
  newPlan.lastAdaptation = oldPlan.lastAdaptation || null;
  const cw = currentWeek(oldPlan, now);
  for (let i = 0; i < cw - 1 && i < newPlan.weeks.length && i < oldPlan.weeks.length; i++) {
    newPlan.weeks[i] = oldPlan.weeks[i];
  }
  const oldCur = oldPlan.weeks[cw - 1], newCur = newPlan.weeks[cw - 1];
  if (oldCur && newCur) {
    newCur.days.forEach((d, i) => { if (oldCur.days[i]) d.done = oldCur.days[i].done; });
  }
  return newPlan;
}

// Regenere avec un nouveau fitness en gardant meme lundi de depart + meme nombre de semaines
// (la semaine courante garde son numero, le jour J reste a sa date), puis recopie la progression.
function regenerate(plan, fitness, targetTimeMin, raceDate, now = Date.now()) {
  const fresh = generatePlan({
    goal: plan.goal, raceDate: raceDate || plan.raceDate || null, fitness, targetTimeMin,
    startDate: new Date(planStart(plan)).toISOString(), totalWeeks: plan.weeks.length,
    fromWeek: currentWeek(plan, now), // progression comptee a partir de MAINTENANT (fitness deja actuel)
    now
  });
  return preserveProgress(plan, fresh, now);
}

/*
 intensifyPlan(plan, raceDate) -> nouveau plan
 A appeler seulement apres canIntensify().ok === true. Regenere le plan depuis la semaine
 courante avec une allure d'entrainement nudgee (-0.15 min/km, bornee a MIN_PACE) — un palier
 modeste, pas un saut vers l'objectif final.
*/
export function intensifyPlan(plan, raceDate) {
  if (!plan) return null;
  const f = plan.fitness || {};
  const bump = v => (v == null ? v : Math.max(MIN_PACE, Math.round((v - INTENSIFY_BUMP) * 100) / 100));
  const fitness = Object.assign({}, f, { basePace: bump(f.basePace), testPace: bump(f.testPace) });
  const targetTimeMin = plan.raceTarget ? plan.raceTarget.timeMin : null;
  const newPlan = regenerate(plan, fitness, targetTimeMin, raceDate);
  newPlan.lastIntensifiedAt = new Date().toISOString();
  return newPlan;
}

/*
 canRecalibrate(plan, runs) -> { ok: true } | { ok: false, reason }
 Contrairement a canIntensify, pas de cooldown ni de garde-fou ACWR/douleur : recalibrer peut
 aussi bien RALENTIR le plan que l'accelerer (ca reflete la realite mesuree, dans les deux sens),
 donc intrinsequement plus sur qu'une intensification volontaire. Seul garde-fou : assez de
 courses recentes pour que la mesure ait un sens (sinon on recalibrerait sur du vent).
*/
export function canRecalibrate(plan, runs) {
  if (!plan) return { ok: false, reason: "Aucun plan actif." };
  const start = planStart(plan);
  const recentCount = (runs || []).filter(h => new Date(h.date).getTime() >= start).length;
  if (recentCount < 2) return { ok: false, reason: "Pas assez de courses recentes pour recalibrer. Loggue au moins 2 sorties depuis le debut du plan." };
  return { ok: true };
}

/*
 recalibratePlan(plan, runs, raceDate) -> { plan: nouveauPlan, message }
 Recalcule le niveau reel depuis TOUTES les courses recentes (Strava incluses) et regenere le
 plan dessus. Si un objectif chrono etait fixe (plan.raceTarget), il PEUT EVOLUER selon la
 mesure reelle (demande explicite de l'utilisateur, contrairement au comportement par defaut
 du reste de l'app qui garde l'objectif rigide) :
 - deja plus rapide que l'objectif -> objectif remonte vers le niveau reel (pousse plus loin)
 - objectif devenu trop loin du niveau reel -> rapproche vers un objectif tenable (moyenne),
   reste progressif au lieu d'abandonner l'ambition d'un coup
 - coherent -> objectif inchange
*/
export function recalibratePlan(plan, runs, raceDate) {
  if (!plan) return null;
  const g = RUN_GOALS[plan.goal];
  const fitness = estimateFitness(runs, null);
  const predicted = predictedRacePace(fitness, g.distanceKm);

  let targetTimeMin = null;
  let message;
  if (plan.raceTarget) {
    const oldPace = plan.raceTarget.pace;
    if (predicted <= oldPace - 0.15) {
      const newPace = Math.round(predicted * 100) / 100;
      targetTimeMin = Math.round(newPace * g.distanceKm);
      message = `Tu es deja plus rapide que ton objectif initial : nouvel objectif ${targetTimeMin} min (${formatPace(newPace)}).`;
    } else if (predicted >= oldPace + 0.3) {
      const newPace = Math.round(((oldPace + predicted) / 2) * 100) / 100;
      targetTimeMin = Math.round(newPace * g.distanceKm);
      message = `Ton objectif initial est loin de ton allure actuelle : objectif ajuste a ${targetTimeMin} min (${formatPace(newPace)}) pour rester progressif.`;
    } else {
      targetTimeMin = plan.raceTarget.timeMin;
      message = "Allures recalibrees sur tes dernieres performances, objectif inchange : toujours coherent.";
    }
  } else {
    message = "Allures recalibrees sur tes dernieres performances.";
  }

  const newPlan = regenerate(plan, fitness, targetTimeMin, raceDate);
  return { plan: newPlan, message };
}

// ---------- Coach vocal d'allure (logique pure, testable hors navigateur) ----------
// tolerance 0.15 min/km = 9 s/km : assez serre pour etre utile, assez large pour absorber le
// bruit de l'allure GPS glissante. Delais exprimes en temps de COURSE (pauses exclues).
export const PACE_COACH = { tolerance: 0.15, confirmMs: 20000, repeatMs: 45000, warmupMs: 60000 };

// "slow" | "fast" | "ok" par rapport a la cible, ou null si allure/cible inconnue
export function paceZone(pace, target, tolerance = PACE_COACH.tolerance) {
  if (!pace || !target || !isFinite(pace)) return null;
  if (pace > target + tolerance) return "slow";
  if (pace < target - tolerance) return "fast";
  return "ok";
}

/*
 paceCoachStep(st, pace, target, t, cfg?) -> { st, say }
 st = { zone, since, lastAlertAt, alertedZone } (null au depart), t = temps de course en ms.
 say = null | "slow" | "fast" | "back". Anti yo-yo GPS :
 - silence pendant warmupMs (GPS qui accroche, mise en route) ;
 - alerte seulement apres confirmMs passes hors zone ;
 - rappel toutes les repeatMs tant que ca dure ;
 - "back" une fois, quand on est revenu dans la zone depuis confirmMs/2 apres une alerte.
*/
export function paceCoachStep(st, pace, target, t, cfg = PACE_COACH) {
  const cur = st || { zone: "ok", since: t, lastAlertAt: null, alertedZone: null };
  const zone = paceZone(pace, target, cfg.tolerance);
  if (!zone) return { st: cur, say: null };
  const next = zone === cur.zone ? { ...cur } : { ...cur, zone, since: t };
  if (t < cfg.warmupMs) return { st: next, say: null };
  const inZoneFor = t - next.since;
  if (zone === "ok") {
    if (next.alertedZone && inZoneFor >= cfg.confirmMs / 2) {
      next.alertedZone = null;
      return { st: next, say: "back" };
    }
    return { st: next, say: null };
  }
  if (inZoneFor < cfg.confirmMs) return { st: next, say: null };
  if (next.alertedZone !== zone || t - next.lastAlertAt >= cfg.repeatMs) {
    next.alertedZone = zone;
    next.lastAlertAt = t;
    return { st: next, say: zone };
  }
  return { st: next, say: null };
}

// 5.67 -> "5 minutes 40" (lu naturellement par la synthese vocale, contrairement a "5:40")
export function paceSpeech(minKm) {
  if (!minKm || !isFinite(minKm)) return "";
  let m = Math.floor(minKm), s = Math.round((minKm - m) * 60);
  if (s === 60) { m++; s = 0; }
  return s ? `${m} minutes ${s}` : `${m} minutes`;
}

const COACH_LINES = {
  slow: [
    (p, t) => `Trop lent. ${paceSpeech(p)} au kilo, ta cible est ${paceSpeech(t)}. Accélère.`,
    (p, t) => `Tu ralentis : ${paceSpeech(p)} au kilo. Remonte vers ${paceSpeech(t)}.`
  ],
  fast: [
    (p, t) => `Trop rapide. ${paceSpeech(p)} au kilo, ta cible est ${paceSpeech(t)}. Ralentis.`,
    (p, t) => `Tu vas trop vite : ${paceSpeech(p)} au kilo. Reviens à ${paceSpeech(t)}, garde de l'énergie.`
  ],
  back: [
    () => "Bonne allure, tu es dans ta cible. Garde ce rythme.",
    () => "Rythme cible retrouvé. Tiens-le."
  ]
};

export function coachMessage(say, pace, target, variant = 0) {
  const lines = COACH_LINES[say];
  return lines ? lines[variant % lines.length](pace, target) : "";
}
