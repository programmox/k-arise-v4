// K-Arise - FORME : mesures (poids, % de gras), objectif corps, trajectoire par phases, calories
import { addBodyEntry, deleteBodyEntry, setBodyGoal, applyKcalAdjust, bodyStatus } from "./store.js";
import { PHASE_LABELS, monthsUntil, composition, ffmi, FFMI_NATURAL_CAP } from "./body.js";
import { app, esc, panel, toast } from "./ui.js";

const n1 = v => (v == null || !Number.isFinite(v) ? "-" : v.toFixed(1).replace(".", ","));
const sign = v => (v > 0 ? "+" : "") + n1(v);
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const monthLabel = (monthsAhead) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + Math.round(monthsAhead));
  return d.toLocaleDateString("fr-FR", { month: "short", year: "numeric" });
};
const num = id => { const v = parseFloat(String(document.getElementById(id)?.value || "").replace(",", ".")); return Number.isFinite(v) ? v : null; };

function phaseBar(plan) {
  if (!plan || !plan.totalMonths) return "";
  const segs = plan.phases.map(p => {
    const len = p.to - p.from + 1;
    return `<span class="phase-seg ${p.type}" style="flex:${len}" title="${esc(PHASE_LABELS[p.type])} : ${len} mois"></span>`;
  }).join("");
  const legend = plan.phases.map(p => `${esc(PHASE_LABELS[p.type])} ${p.to - p.from + 1} mois`).join(" &rarr; ");
  return `<div class="phase-bar" aria-hidden="true"><span class="phase-now"></span>${segs}</div>
    <div class="hint">${legend}</div>`;
}

function weightChart(entries, nextTarget) {
  const pts = entries.slice(0, 30).reverse().map(e => ({ t: new Date(e.date).getTime(), w: e.weightKg }));
  if (pts.length < 2) return `<div class="hint faint">La courbe apparait a partir de 2 pesees.</div>`;
  const tEnd = nextTarget ? Date.now() + 30.44 * 86400000 : pts[pts.length - 1].t;
  const ws = pts.map(p => p.w).concat(nextTarget ? [nextTarget] : []);
  const min = Math.min(...ws) - 0.5, max = Math.max(...ws) + 0.5;
  const W = 300, H = 120, pl = 6, pr = 6, pt = 12, pb = 16, t0 = pts[0].t, span = (tEnd - t0) || 1;
  const x = t => pl + (t - t0) / span * (W - pl - pr);
  const y = w => pt + (H - pt - pb) * (1 - (w - min) / (max - min));
  const line = pts.map(p => `${x(p.t).toFixed(1)},${y(p.w).toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  const target = nextTarget
    ? `<line x1="${x(last.t).toFixed(1)}" y1="${y(last.w).toFixed(1)}" x2="${x(tEnd).toFixed(1)}" y2="${y(nextTarget).toFixed(1)}" stroke="var(--amber)" stroke-width="1.5" stroke-dasharray="4 4"/>
       <circle cx="${x(tEnd).toFixed(1)}" cy="${y(nextTarget).toFixed(1)}" r="3.5" fill="none" stroke="var(--amber)" stroke-width="1.5"/>
       <text x="${W - pr}" y="9" fill="var(--amber-soft)" font-size="10" font-family="monospace" text-anchor="end">dans 1 mois ${n1(nextTarget)} kg</text>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Courbe de poids">
    <polyline points="${line}" fill="none" stroke="var(--cyan)" stroke-width="2"/>
    ${pts.map(p => `<circle cx="${x(p.t).toFixed(1)}" cy="${y(p.w).toFixed(1)}" r="2.5" fill="var(--cyan)"/>`).join("")}
    ${target}
    <text x="${pl}" y="${H - 3}" fill="var(--text-faint)" font-size="9" font-family="monospace">${pts.length} pesees</text>
  </svg>`;
}

// FFMI (masse maigre / taille^2) : situe l'objectif par rapport a ce qui est faisable sans dopage
function ffmiLine(now, goal) {
  if (now == null || goal == null) return "";
  const f = v => v.toFixed(1).replace(".", ",");
  const verdict = goal > FFMI_NATURAL_CAP
    ? `<span class="orange">Au-dela de la limite naturelle habituelle (~${FFMI_NATURAL_CAP}) : vise moins lourd ou plus de gras.</span>`
    : goal > FFMI_NATURAL_CAP - 1.5 ? `<span class="orange">Proche de la limite naturelle (~${FFMI_NATURAL_CAP}) : progression tres lente sur la fin.</span>`
    : `<span class="green">Objectif naturel realiste.</span>`;
  return `FFMI ${f(now)} &rarr; ${f(goal)}. ${verdict}`;
}

export function renderCorps() {
  const st = bodyStatus();
  const g = st.goal;
  const base = st.base;
  const plan = st.plan;

  // ---------- Objectif (en-tete) ----------
  let hero;
  if (!g) {
    hero = panel(`
      <div class="section-label"><i class="ti ti-target-arrow"></i> OBJECTIF CORPS</div>
      <div class="quest-name" style="font-size:18px">Fixe la forme que tu vises</div>
      <div class="hint">Poids et % de gras cibles. Le Systeme en deduit le muscle a construire, les phases (prise de muscle, seche) et tes calories, puis recale tout a chaque pesee.</div>
    `);
  } else if (!base) {
    hero = panel(`
      <div class="section-label"><i class="ti ti-target-arrow"></i> OBJECTIF${g.label ? " &middot; " + esc(g.label.toUpperCase()) : ""}</div>
      <div class="quest-name" style="font-size:18px">${n1(g.weightKg)} kg &middot; ${n1(g.fatPct)} % de gras</div>
      <div class="hint orange">Ajoute une mesure avec ton % de gras pour calculer la trajectoire.</div>
    `);
  } else {
    const leanStart = st.leanStart ?? plan.leanNow;
    const pct = plan.leanGoal > leanStart
      ? Math.max(0, Math.min(100, (plan.leanNow - leanStart) / (plan.leanGoal - leanStart) * 100)) : 100;
    const left = monthsUntil(g.date);
    const verdict = !plan.reached
      ? `<span class="orange">Hors de portee en 10 ans avec ces chiffres : revois le poids ou le % de gras vise.</span>`
      : left == null ? ""
      : plan.totalMonths <= left + 0.5 ? `<span class="green">Atteignable avant ta date (${esc(new Date(g.date).toLocaleDateString("fr-FR", { month: "long", year: "numeric" }))}).</span>`
      : `<span class="orange">Il faudrait environ ${Math.ceil(plan.totalMonths - left)} mois de plus que ta date.</span>`;
    hero = panel(`
      <div class="section-label"><i class="ti ti-target-arrow"></i> OBJECTIF${g.label ? " &middot; " + esc(g.label.toUpperCase()) : ""}</div>
      <div class="body-route">
        <div><div class="body-num">${n1(base.weightKg)}<small> kg</small></div><div class="faint body-sub">${n1(base.fatPct)} % gras</div></div>
        <i class="ti ti-arrow-narrow-right faint" aria-hidden="true"></i>
        <div><div class="body-num amber">${n1(g.weightKg)}<small> kg</small></div><div class="faint body-sub">${n1(g.fatPct)} % gras</div></div>
      </div>
      <div class="bar-label mt12"><span>MASSE MAIGRE ${n1(plan.leanNow)} / ${n1(plan.leanGoal)} KG</span><span>${sign(plan.leanGoal - plan.leanNow)} kg</span></div>
      <div class="bar amber"><span style="width:${pct.toFixed(0)}%"></span></div>
      <div class="hint">${plan.totalMonths ? `Estimation : ${plan.totalMonths} mois, vers ${esc(monthLabel(plan.totalMonths))}.` : "Objectif atteint."} ${verdict}</div>
      <div class="hint">${plan.ffmiNow != null ? ffmiLine(plan.ffmiNow, plan.ffmiGoal) : "Renseigne ta taille dans Profil : le niveau et la limite naturelle en dependent."}</div>
      ${phaseBar(plan)}
    `);
  }

  // ---------- Phase actuelle ----------
  let phaseHtml = "";
  if (plan && st.phase) {
    const next = plan.months[0];
    const adv = st.advice;
    const recent = st.adjustAt && Date.now() - new Date(st.adjustAt).getTime() < 14 * 86400000;
    phaseHtml = panel(`
      <div class="section-label"><i class="ti ti-flag"></i> PHASE ACTUELLE &middot; ${esc(PHASE_LABELS[st.phase].toUpperCase())}</div>
      <div class="row"><span class="dim">Dans un mois, vise</span><span class="white">${n1(next.weightKg)} kg &middot; ${n1(next.fatPct)} %</span></div>
      <div class="row mt8"><span class="dim">Calories par rapport au maintien</span><span class="amber">${sign(st.kcalDelta).replace(",0", "")} kcal/j</span></div>
      ${st.adjust ? `<div class="hint faint">Dont ${sign(st.adjust).replace(",0", "")} kcal d'ajustements (<button type="button" class="linkish" id="co-adj-reset">remettre a zero</button>).</div>` : ""}
      <div class="divider"></div>
      <div class="hint" style="margin-top:0">${esc(adv.msg)}</div>
      ${adv.kcal && !recent ? `<button class="btn mt12" id="co-adj">APPLIQUER ${adv.kcal > 0 ? "+" : ""}${adv.kcal} KCAL PAR JOUR</button>` : ""}
      ${adv.kcal && recent ? `<div class="hint faint">Ajustement applique il y a moins de 2 semaines : laisse-lui le temps d'agir.</div>` : ""}
      <a class="btn ghost mt8" href="#nutrition"><i class="ti ti-tools-kitchen-2"></i> VOIR MES REPAS DU JOUR</a>
    `);
  }

  // ---------- Mesures ----------
  const last = st.latest;
  const rows = st.entries.slice(0, 10).map((e, i) => `
    <div class="row" style="padding:7px 0;border-bottom:1px solid var(--line);font-size:13px">
      <span class="dim">${esc(new Date(e.date).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "2-digit" }))}</span>
      <span class="white">${n1(e.weightKg)} kg${e.fatPct != null ? ` &middot; ${n1(e.fatPct)} %` : ""}${e.muscleKg != null ? ` &middot; <span class="faint">muscle ${n1(e.muscleKg)}</span>` : ""}
        <button type="button" class="tb-btn" style="display:inline-flex;width:28px;height:28px;font-size:16px" data-del="${i}" aria-label="Supprimer la mesure"><i class="ti ti-x"></i></button></span>
    </div>`).join("");

  const measure = panel(`
    <div class="section-label"><i class="ti ti-scale"></i> NOUVELLE MESURE</div>
    <div class="row gap8">
      <div style="flex:1"><label class="field" for="co-w">Poids (kg)</label><input type="number" id="co-w" inputmode="decimal" step="0.1" value="${last ? last.weightKg : ""}" /></div>
      <div style="flex:1"><label class="field" for="co-f">Gras (%)</label><input type="number" id="co-f" inputmode="decimal" step="0.1" value="${last && last.fatPct != null ? last.fatPct : ""}" /></div>
    </div>
    <div class="row gap8">
      <div style="flex:1"><label class="field" for="co-m">Masse musculaire (kg)</label><input type="number" id="co-m" inputmode="decimal" step="0.1" placeholder="optionnel" /></div>
      <div style="flex:1"><label class="field" for="co-d">Date</label><input type="date" id="co-d" value="${todayIso()}" /></div>
    </div>
    <button class="btn green-btn mt16" id="co-save"><i class="ti ti-check"></i> ENREGISTRER LA MESURE</button>
    <div class="hint faint">Meme balance, le matin a jeun. Une balance a impedance se trompe de plusieurs points de % de gras : seule la tendance compte. Pese-toi 3 fois par semaine.</div>
    <div class="section-label mt16"><i class="ti ti-chart-line"></i> POIDS</div>
    ${weightChart(st.entries, plan && st.phase ? plan.months[0].weightKg : null)}
    ${rows ? `<div class="mt8">${rows}</div>` : ""}
  `);

  // ---------- Formulaire objectif ----------
  const goalForm = panel(`
    <div class="section-label"><i class="ti ti-adjustments"></i> ${g ? "MODIFIER L'OBJECTIF" : "DEFINIR L'OBJECTIF"}</div>
    <label class="field" for="co-gl">Nom de l'objectif</label>
    <input type="text" id="co-gl" maxlength="60" value="${esc(g ? g.label : "")}" placeholder="Ex. : shape d'athlete" />
    <div class="row gap8">
      <div style="flex:1"><label class="field" for="co-gw">Poids vise (kg)</label><input type="number" id="co-gw" inputmode="decimal" step="0.5" value="${g ? g.weightKg : ""}" /></div>
      <div style="flex:1"><label class="field" for="co-gf">Gras vise (%)</label><input type="number" id="co-gf" inputmode="decimal" step="0.5" value="${g ? g.fatPct : ""}" /></div>
    </div>
    <label class="field" for="co-gd">Date visee (optionnel)</label>
    <input type="date" id="co-gd" value="${g && g.date ? g.date.slice(0, 10) : ""}" />
    <div id="co-preview" class="hint"></div>
    <button class="btn mt16" id="co-gsave"><i class="ti ti-target-arrow"></i> ${g ? "METTRE A JOUR L'OBJECTIF" : "FIXER L'OBJECTIF"}</button>
    ${g ? `<button class="btn ghost mt8" id="co-gdel"><i class="ti ti-trash"></i> Supprimer l'objectif</button>` : ""}
    <div class="hint faint">Reperes : abdos visibles vers 10-12 % de gras chez la plupart des hommes, avec la meme balance. Vitesse de prise de muscle estimee selon ton FFMI (ou ton niveau dans Profil si la taille manque) et qui ralentit chaque annee ; elle varie beaucoup d'une personne a l'autre.</div>
  `);

  app().innerHTML = hero + phaseHtml + (g ? measure + goalForm : goalForm + measure);

  // Apercu en direct du muscle a construire
  const preview = () => {
    const gw = num("co-gw"), gf = num("co-gf"), el = document.getElementById("co-preview");
    if (!el) return;
    if (!base || !gw || !gf) { el.textContent = ""; return; }
    const now = composition(base.weightKg, base.fatPct), tgt = composition(gw, gf);
    el.innerHTML = `Masse maigre ${n1(now.leanKg)} &rarr; ${n1(tgt.leanKg)} kg (${sign(tgt.leanKg - now.leanKg)}), gras ${n1(now.fatKg)} &rarr; ${n1(tgt.fatKg)} kg. `
      + ffmiLine(ffmi(now.leanKg, st.heightM), ffmi(tgt.leanKg, st.heightM));
  };
  ["co-gw", "co-gf"].forEach(id => document.getElementById(id).addEventListener("input", preview));
  preview();

  document.getElementById("co-save").addEventListener("click", () => {
    const w = num("co-w");
    if (!w || w < 20) { toast("Saisis ton poids en kg."); return; }
    const f = num("co-f");
    if (f != null && (f < 2 || f > 70)) { toast("Le % de gras doit etre entre 2 et 70."); return; }
    const d = document.getElementById("co-d").value || todayIso();
    addBodyEntry({ date: d + "T08:00:00", weightKg: w, fatPct: f, muscleKg: num("co-m") });
    toast("Mesure enregistree.");
    renderCorps();
  });

  document.getElementById("co-gsave").addEventListener("click", () => {
    const gw = num("co-gw"), gf = num("co-gf");
    if (!gw || gw < 30 || !gf || gf < 3 || gf > 40) { toast("Poids vise en kg et % de gras vise entre 3 et 40."); return; }
    const gd = document.getElementById("co-gd").value;
    setBodyGoal({ label: document.getElementById("co-gl").value.trim(), weightKg: gw, fatPct: gf, date: gd ? gd + "T12:00:00" : null });
    toast(g ? "Objectif mis a jour." : "Objectif fixe.");
    renderCorps();
    window.scrollTo(0, 0);
  });

  document.getElementById("co-gdel")?.addEventListener("click", () => {
    if (!confirm("Supprimer l'objectif ? Tes mesures sont conservees.")) return;
    setBodyGoal(null);
    renderCorps();
  });

  document.getElementById("co-adj")?.addEventListener("click", () => {
    applyKcalAdjust(st.phase, st.advice.kcal);
    toast(`Calories ajustees de ${st.advice.kcal > 0 ? "+" : ""}${st.advice.kcal} kcal par jour.`);
    renderCorps();
  });
  document.getElementById("co-adj-reset")?.addEventListener("click", () => {
    applyKcalAdjust(st.phase, null);
    renderCorps();
  });

  document.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => {
    if (!confirm("Supprimer cette mesure ?")) return;
    deleteBodyEntry(parseInt(b.dataset.del));
    renderCorps();
  }));
}

