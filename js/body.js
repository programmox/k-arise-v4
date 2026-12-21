// K-Arise - objectif corps (poids, % de gras) : trajectoire par phases, tendance, ajustement calories.
// Logique pure, sans etat ni DOM (testable en node).
// Les vitesses ci-dessous sont des reperes prudents et courants, pas des lois : la prise de muscle
// varie beaucoup d'une personne a l'autre. Le plan est recalcule a chaque nouvelle mesure.

// Masse maigre gagnable par mois AU DEPART, selon le niveau (estimation, plus lente avec l'experience)
export const LEAN_GAIN_PER_MONTH = { debutant: 0.7, intermediaire: 0.4, avance: 0.2 };
// Les gains ralentissent avec les annees de pratique (repere courant : environ moitie moins
// chaque annee) ; on garde un plancher, un pratiquant regulier gagne encore 1 a 2 kg par an.
const GAIN_HALF_LIFE_MONTHS = 12;
const GAIN_FLOOR = 0.15;
// FFMI = masse maigre / taille^2. Hommes non entraines : environ 18-20 ; la plupart des
// pratiquants naturels plafonnent vers 25 (Kouri 1995). Sert a situer le niveau et a
// signaler un objectif hors de portee sans dopage.
export const FFMI_NATURAL_CAP = 25;
export function ffmi(leanKg, heightM) {
  return heightM > 1 && heightM < 2.6 && leanKg > 0 ? leanKg / (heightM * heightM) : null;
}
export function levelFromFfmi(value) {
  if (value == null) return null;
  return value < 20 ? "debutant" : value < 22.5 ? "intermediaire" : "avance";
}
// Rythme du mois numero n de prise (n commence a 0)
export function leanRateAt(level, bulkMonth) {
  const base = LEAN_GAIN_PER_MONTH[level] ?? LEAN_GAIN_PER_MONTH.intermediaire;
  return Math.max(Math.min(base, GAIN_FLOOR), base * Math.pow(0.5, bulkMonth / GAIN_HALF_LIFE_MONTHS));
}
const FAT_PER_LEAN = 0.75;   // gras pris par kg de masse maigre en prise lente (estimation)
const CUT_RATE_WEEK = 0.005; // seche : -0,5 % du poids par semaine (garde le muscle)
const KCAL_PER_KG = 7700;
const DAYS_MONTH = 30.44;
const DAY_MS = 86400000;

export const PHASE_LABELS = { prise: "Prise de muscle", seche: "Seche" };

export function composition(weightKg, fatPct) {
  const fatKg = weightKg * fatPct / 100;
  return { weightKg, fatPct, fatKg, leanKg: weightKg - fatKg };
}

const valid = (w, f) => Number.isFinite(w) && w > 0 && Number.isFinite(f) && f > 0 && f < 70;

/*
 planToGoal({ weightKg, fatPct, goal:{weightKg, fatPct}, experience, heightM })
 Niveau : deduit du FFMI si la taille est connue (plus fiable que l'auto-declaration), sinon experience.
 Le rythme de prise baisse au fil des mois de prise (leanRateAt) ; trainedMonths = mois deja faits depuis le debut du suivi.
 Simule mois par mois :
 - prise de muscle tant que la masse maigre visee n'est pas atteinte ;
 - mini-seche si le % de gras depasse le plafond (objectif + 5, au moins 15 %), jusqu'a objectif + 2 ;
 - seche finale jusqu'au % de gras vise une fois la masse maigre atteinte.
 Retour : { months:[{month, phase, weightKg, fatPct, leanKg}], phases:[{type, from, to}],
            totalMonths, reached, leanNow, leanGoal, level, ffmiNow, ffmiGoal } ou null si donnees manquantes.
*/
export function planToGoal({ weightKg, fatPct, goal, experience = "intermediaire", heightM = null, trainedMonths = 0, maxMonths = 120 }) {
  if (!goal || !valid(weightKg, fatPct) || !valid(goal.weightKg, goal.fatPct)) return null;
  const ffmiNow = ffmi(weightKg * (1 - fatPct / 100), heightM);
  const level = levelFromFfmi(ffmiNow) || (LEAN_GAIN_PER_MONTH[experience] ? experience : "intermediaire");
  let bulkMonths = Math.max(0, trainedMonths || 0); // le plan est recalcule a chaque pesee : on garde l'anciennete
  const leanGoal = goal.weightKg * (1 - goal.fatPct / 100);
  const ceiling = Math.max(goal.fatPct + 5, 15);
  const fatFor = (lean, pct) => lean * pct / (100 - pct); // kg de gras pour un % donne a masse maigre fixe
  let lean = weightKg * (1 - fatPct / 100);
  let fat = weightKg - lean;
  const leanNow = lean;
  const months = [];
  let phase = null;

  for (let m = 1; m <= maxMonths; m++) {
    const pct = fat / (lean + fat) * 100;
    const leanDone = lean >= leanGoal - 0.05;
    if (leanDone) phase = pct > goal.fatPct + 0.1 ? "seche" : null;
    else if (phase === "seche") phase = pct > goal.fatPct + 2.05 ? "seche" : "prise"; // tolerance : evite une seche sans fin a 12,0000001 %
    else phase = pct >= ceiling ? "seche" : "prise";
    if (!phase) break;

    if (phase === "prise") {
      const g = Math.min(leanRateAt(level, bulkMonths++), leanGoal - lean);
      lean += g;
      fat += g * FAT_PER_LEAN;
    } else {
      const target = leanDone ? goal.fatPct : goal.fatPct + 2;
      const loss = Math.min((lean + fat) * CUT_RATE_WEEK * DAYS_MONTH / 7, fat - fatFor(lean, target));
      fat -= Math.max(0, loss);
    }
    months.push({ month: m, phase, weightKg: lean + fat, fatPct: fat / (lean + fat) * 100, leanKg: lean });
  }

  const phases = [];
  for (const mo of months) {
    const last = phases[phases.length - 1];
    if (last && last.type === mo.phase) last.to = mo.month;
    else phases.push({ type: mo.phase, from: mo.month, to: mo.month });
  }
  const reached = months.length < maxMonths;
  return { months, phases, totalMonths: months.length, reached, leanNow, leanGoal,
           level, ffmiNow, ffmiGoal: ffmi(leanGoal, heightM) };
}

// Calories par rapport au maintien pour une phase (le poids sert a doser la seche)
export function phaseKcalDelta(phase, weightKg) {
  if (phase === "prise") return 250;
  if (phase === "seche") return -Math.round(weightKg * CUT_RATE_WEEK * KCAL_PER_KG / 7 / 50) * 50;
  return 0;
}

// Variation de poids attendue par mois pendant une phase (kg/mois)
// trainedMonths : mois de pratique deja faits (le rythme attendu baisse avec)
export function expectedMonthlyChange(phase, weightKg, experience = "intermediaire", trainedMonths = 0) {
  if (phase === "prise") return leanRateAt(experience, trainedMonths) * (1 + FAT_PER_LEAN);
  if (phase === "seche") return -weightKg * CUT_RATE_WEEK * DAYS_MONTH / 7;
  return 0;
}

/*
 weightTrend(entries, now) : pente du poids sur les 28 derniers jours (regression lineaire).
 entries : [{date, weightKg}] dans n'importe quel ordre.
 null tant qu'il n'y a pas au moins 3 pesees etalees sur 10 jours.
*/
export function weightTrend(entries, now = Date.now()) {
  const pts = (entries || [])
    .map(e => ({ t: new Date(e.date).getTime(), w: e.weightKg }))
    .filter(p => Number.isFinite(p.t) && Number.isFinite(p.w) && p.t <= now && now - p.t <= 28 * DAY_MS);
  if (pts.length < 3) return null;
  const span = (Math.max(...pts.map(p => p.t)) - Math.min(...pts.map(p => p.t))) / DAY_MS;
  if (span < 10) return null;
  const mt = pts.reduce((a, p) => a + p.t, 0) / pts.length;
  const mw = pts.reduce((a, p) => a + p.w, 0) / pts.length;
  const num = pts.reduce((a, p) => a + (p.t - mt) * (p.w - mw), 0);
  const den = pts.reduce((a, p) => a + (p.t - mt) ** 2, 0);
  const perDay = den ? num / den * DAY_MS : 0;
  return { perMonth: perDay * DAYS_MONTH, count: pts.length, spanDays: Math.round(span) };
}

/*
 kcalAdvice(trend, phase, weightKg, experience) -> { kcal, msg }
 kcal : ajustement conseille (+150, -150 ou 0). Bornes larges : on ne corrige que les ecarts nets.
*/
export function kcalAdvice(trend, phase, weightKg, experience, trainedMonths = 0) {
  if (!phase) return { kcal: 0, msg: "Objectif atteint : reste a l'equilibre." };
  if (!trend) return { kcal: 0, msg: "Pese-toi au moins 3 fois sur 2 semaines pour avoir une tendance." };
  const target = expectedMonthlyChange(phase, weightKg, experience, trainedMonths);
  const got = trend.perMonth;
  const fmt = v => (v > 0 ? "+" : "") + v.toFixed(1).replace(".", ",") + " kg/mois";
  const base = `Tendance ${fmt(got)}, cible ${fmt(target)}.`;
  if (phase === "prise") {
    if (got < target * 0.5) return { kcal: 150, msg: `${base} Trop lent : ajoute 150 kcal par jour.` };
    if (got > target * 1.6) return { kcal: -150, msg: `${base} Trop rapide (surtout du gras) : retire 150 kcal par jour.` };
  } else {
    if (got > target * 0.5) return { kcal: -150, msg: `${base} Trop lent : retire 150 kcal par jour.` };
    if (got < target * 1.6) return { kcal: 150, msg: `${base} Trop rapide (le muscle trinque) : ajoute 150 kcal par jour.` };
  }
  return { kcal: 0, msg: `${base} Dans la cible : ne change rien.` };
}

// Mois entiers entre maintenant et une date (null si pas de date)
export function monthsUntil(dateIso, now = Date.now()) {
  const t = new Date(dateIso).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (t - now) / (DAYS_MONTH * DAY_MS));
}
