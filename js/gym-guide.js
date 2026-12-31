// K-Arise - guide visuel du materiel de salle : a quoi ressemble chaque machine, comment la regler.
// Donnees pures (testables). Visuel : assets/exo/<demo>.webp (free-exercise-db, domaine public)
// ou la photo prise par l'utilisateur, gardee sur son telephone (jamais dans le depot).

export const GYM_GROUPS = [
  { id: "jambes", label: "JAMBES & FESSIERS", icon: "ti-walk" },
  { id: "haut", label: "HAUT DU CORPS", icon: "ti-arm-flex" },
  { id: "poulies", label: "POULIES", icon: "ti-arrows-vertical" },
  { id: "libres", label: "POIDS LIBRES & CIRCUIT", icon: "ti-barbell" },
  { id: "cardio", label: "CARDIO", icon: "ti-heartbeat" }
];

// demo : id de l'exercice dont l'animation montre la machine (noDemo : pas de visuel libre fidele, place a la photo de l'utilisateur)
// look : comment la reconnaitre dans la salle ; works : muscles ; setup : reglages avant la 1re serie
// shoulder : conseil si l'epaule est une zone sensible
export const GYM_GUIDE = {
  "presse-cuisses": {
    group: "jambes", demo: "leg-press",
    look: "Grand chariot incline a 45 degres. Tu es assis presque allonge, les pieds sur une large plaque que tu pousses. Charge avec des disques sur les cotes.",
    works: "Quadriceps, fessiers. Les mollets si tu pousses avec la pointe des pieds.",
    setup: ["Dossier assez incline pour que le bas du dos reste colle.", "Pieds au milieu de la plaque, largeur des hanches.", "Deverrouille les securites seulement une fois les jambes tendues (sans bloquer les genoux)."]
  },
  "leg-curl": {
    group: "jambes", demo: "leg-curl",
    look: "Machine assise : un boudin sous les mollets que tu ramenes sous le siege, un autre boudin bloque le haut des cuisses. Pile de poids a l'arriere.",
    works: "Ischio-jambiers (arriere de la cuisse).",
    setup: ["Aligne tes genoux avec l'axe de rotation (le point rouge ou le pivot de la machine).", "Boudin du bas juste au-dessus des chevilles.", "Boudin du haut serre sur les cuisses, juste au-dessus des genoux."]
  },
  "leg-extension": {
    group: "jambes", demo: "leg-extension",
    look: "Siege avec un boudin devant les tibias que tu leves en tendant les jambes. Pile de poids a cote.",
    works: "Quadriceps (avant de la cuisse).",
    setup: ["Genoux alignes avec le pivot de la machine.", "Boudin sur le bas des tibias, pas sur les pieds.", "Commence leger : les genoux encaissent beaucoup en fin de mouvement."]
  },
  "machine-hip-thrust": {
    group: "jambes", demo: "machine-hip-thrust", noDemo: true,
    look: "Banc bas avec une ceinture ou un rouleau rembourre qui passe sur les hanches. Tu as le haut du dos contre un appui et tu montes le bassin.",
    works: "Fessiers surtout, un peu les ischios.",
    setup: ["Haut du dos (sous les omoplates) contre l'appui.", "Rouleau ou ceinture bien sur les os du bassin, pas sur le ventre.", "Pieds places pour avoir les tibias verticaux en haut du mouvement."]
  },
  "banc-lombaires": {
    group: "jambes", demo: "back-extension-45",
    look: "Banc incline a 45 degres : les chevilles bloquees sous des rouleaux, les hanches sur un coussin. Le buste descend vers le sol puis remonte.",
    works: "Fessiers, ischios et bas du dos. Remplace bien le leg curl s'il est pris ou en panne.",
    setup: ["Coussin juste sous les plis de l'aine : les hanches doivent pouvoir plier.", "Chevilles bien calees sous les rouleaux.", "Monte jusqu'a l'alignement du corps, pas au-dessus (pas de cambrure)."]
  },
  "traineau": {
    group: "jambes", demo: "sled-push",
    look: "Chariot bas a deux poteaux verticaux, charge avec des disques, pousse sur une piste de gazon synthetique.",
    works: "Jambes, fessiers et cardio. Tres doux pour les genoux : aucune phase de freinage.",
    setup: ["Mains hautes sur les poteaux, bras tendus.", "Buste penche a 45 degres, dos droit.", "Petits pas rapides, pousse avec tout le pied."]
  },
  "chest-press": {
    group: "haut", demo: "chest-press-machine",
    look: "Siege avec dossier et deux poignees devant la poitrine que tu pousses vers l'avant. Version a pile de poids ou a disques (Hammer).",
    works: "Pectoraux, triceps, avant des epaules.",
    setup: ["Regle le siege : poignees a hauteur du milieu de la poitrine.", "Dos et tete colles au dossier, omoplates serrees.", "Coudes un peu sous les epaules, pas ecartes a l'horizontale."],
    shoulder: "Si l'epaule tire, prends la prise neutre (paumes face a face) et ne recule pas les mains au-dela de la poitrine."
  },
  "tirage-vertical": {
    group: "haut", demo: "lat-pulldown",
    look: "Siege avec des boudins sur les cuisses et une barre suspendue a un cable en hauteur, que tu tires vers le haut de la poitrine.",
    works: "Dorsaux (largeur du dos), biceps.",
    setup: ["Boudins serres sur les cuisses pour ne pas decoller.", "Poignee neutre (en V) de preference.", "Tire vers le haut de la poitrine, jamais derriere la nuque."],
    shoulder: "Prise neutre et barre devant uniquement. Pas de tirage nuque."
  },
  "rowing-machine": {
    group: "haut", demo: "chest-supported-row",
    look: "Machine ou tu poses la poitrine contre un coussin et tires des poignees vers toi. Le bas du dos ne travaille pas.",
    works: "Milieu du dos, arriere des epaules, biceps.",
    setup: ["Coussin a hauteur du sternum.", "Bras tendus au depart, sans que les epaules partent en avant.", "Tire les coudes vers les hanches, serre les omoplates 1 seconde."]
  },
  "machine-epaules": {
    group: "haut", demo: "machine-lateral-raise", noDemo: true,
    look: "Siege avec deux bras rembourres sur les cotes : tu poses les avant-bras ou les coudes dessus et tu les leves sur les cotes.",
    works: "Deltoide moyen (le cote de l'epaule).",
    setup: ["Regle le siege : epaules alignees avec les pivots de la machine.", "Coudes contre les coussins, legerement flechis.", "Monte jusqu'a l'horizontale, pas plus haut."],
    shoulder: "Monte jusqu'a l'horizontale seulement et garde une charge legere. Ce n'est PAS la machine developpe epaules (bras au-dessus de la tete)."
  },
  "pec-deck": {
    group: "haut", demo: "reverse-fly-machine",
    look: "Siege avec deux grands bras qui pivotent. Face au dossier : ecarte vers l'avant (pectoraux). Assis a l'envers, poitrine contre le dossier : oiseau (arriere d'epaule).",
    works: "Ecarte (Pectoral Fly) : pectoraux. Oiseau (Rear Delt) : arriere des epaules et haut du dos.",
    setup: ["Ecarte : dos au dossier, poignees a hauteur de poitrine, ferme les bras devant toi.", "Oiseau : poitrine contre le dossier, poignees a hauteur d'epaules, ouvre vers l'arriere.", "Coudes souples ; a l'ecarte, n'ouvre pas les bras derriere le buste."],
    shoulder: "L'oiseau est un des meilleurs exercices pour une epaule fragile. L'ecarte pecs (bras grands ouverts vers l'arriere) est plus risque."
  },
  "mollets-machine": {
    group: "jambes", demo: "machine-calf-raise",
    look: "Siege avec un coussin rembourre qui vient se poser sur le bas des cuisses, et une marche sous l'avant des pieds. Tu montes sur la pointe des pieds en soulevant le coussin.",
    works: "Mollets, surtout le soleaire (le muscle profond, sous le mollet visible).",
    setup: ["Avant du pied sur la marche, talons dans le vide.", "Regle le coussin pour qu'il soit bien cale sur les cuisses, juste au-dessus des genoux.", "Debloque la securite, descends lentement, pause en bas, sans rebond."]
  },
  "hack-squat": {
    group: "jambes", demo: "hack-squat-machine",
    look: "Grand chariot incline sur deux rails, epaulieres et dossier rembourres, grande plateforme pour les pieds en bas. A ne pas confondre avec la pendulum, ou le dossier suit un arc de cercle.",
    works: "Quadriceps et fessiers, dos soutenu (moins de charge sur le bas du dos qu'un squat barre).",
    setup: ["Epaulieres bien calees, dos plaque au dossier.", "Pieds a largeur d'epaules au milieu de la plateforme (plus haut = plus de fessiers, moins de genou).", "Debloque la securite avant de descendre, remets-la en fin de serie."]
  },
  "leg-curl-allonge": {
    group: "jambes", demo: "lying-leg-curl",
    look: "Banc a plat ventre (souvent coude au niveau des hanches), rouleau rembourre au bout pour les talons, poignees a l'avant.",
    works: "Ischios (arriere des cuisses).",
    setup: ["Genoux juste apres le bord du banc, aligne avec l'axe de rotation.", "Rouleau pose au-dessus des talons, pas sur les mollets.", "Hanches collees au banc pendant toute la serie."]
  },
  "kickback-machine": {
    group: "jambes", demo: "glute-kickback-machine", noDemo: true,
    look: "Machine a disques basse : coussin pour un genou, appui pour les avant-bras, et un levier avec plateforme ou tu poses le pied de la jambe qui travaille.",
    works: "Fessiers (grand fessier), une jambe a la fois.",
    setup: ["Genou d'appui sur le coussin, avant-bras poses, dos plat.", "Pied de travail a plat sur la plateforme du levier.", "Pousse vers l'arriere jusqu'a l'alignement cuisse-buste, pas plus haut."]
  },
  "escalier": {
    group: "cardio", demo: "stair-climber",
    look: "Escalier roulant : des marches qui defilent sous toi, rampes de chaque cote et ecran de programmes devant.",
    works: "Cardio, fessiers et cuisses, sans impact.",
    setup: ["Choisis un programme ou une vitesse lente pour demarrer.", "Monte sur la marche du bas, mains sur les rampes, puis lance.", "Buste legerement penche en avant, lache les rampes des que tu es stable."]
  },
  "traction-assistee": {
    group: "haut", demo: "assisted-pull-up", noDemo: true,
    look: "Grande machine avec une barre de traction en haut et une plateforme ou des genoux s'appuient. Le poids choisi t'aide a monter : plus de poids = plus facile.",
    works: "Dorsaux, biceps. Pour progresser vers la vraie traction.",
    setup: ["Choisis le contrepoids : commence par environ la moitie de ton poids.", "Prise neutre si la machine en a une.", "Descends bras presque tendus, sans relacher les epaules."],
    shoulder: "Prise neutre ou serree, jamais tres large."
  },
  poulie: {
    group: "poulies", demo: "cable-fly",
    look: "Grande station avec deux colonnes de poids et des poulies dont tu regles la hauteur. On y accroche une corde, une poignee ou une barre.",
    works: "Tout : tirage horizontal, face pull, triceps, elevations laterales, rotation externe, Pallof.",
    setup: ["Regle la hauteur de la poulie selon l'exercice (le trou numerote sur la colonne).", "Choisis l'accessoire : corde (face pull, triceps), poignee (un bras), barre.", "Recule d'un pas pour que le poids ne touche pas la pile en bas du mouvement."]
  },
  halteres: {
    group: "libres", demo: "db-bench-press",
    look: "Le rack d'halteres, tous les poids. Le plus polyvalent pour une epaule fragile : chaque bras trouve son trajet.",
    works: "Tout le corps selon l'exercice.",
    setup: ["Prends le poids que tu peux faire 8 fois proprement.", "Repose les halteres dans le rack au bon numero."]
  },
  barre: {
    group: "libres", demo: "barbell-rdl",
    look: "Barre olympique (20 kg a vide) et disques. Pense aux colliers de serrage.",
    works: "Souleve de terre roumain, hip thrust, squat, developpe couche.",
    setup: ["Mets toujours les colliers.", "Charge les deux cotes pareil."]
  },
  rack: {
    group: "libres", demo: "back-squat",
    look: "Cage avec des crochets a hauteur reglable et des barres de securite.",
    works: "Squat barre, et la barre de traction en haut de la cage.",
    setup: ["Crochets a hauteur du haut de la poitrine.", "Barres de securite juste sous ta position la plus basse."]
  },
  banc: {
    group: "libres", demo: "db-row",
    look: "Banc plat ou reglable (dossier inclinable).",
    works: "Developpe halteres, rowing un bras, fente bulgare, hip thrust.",
    setup: ["Pour le developpe incline : dossier a 30 degres, pas plus (l'epaule prefere)."]
  },
  kettlebell: {
    group: "libres", demo: "kb-swing",
    look: "Boules avec une poignee, dans la zone circuit.",
    works: "Swing, goblet squat, souleve de terre une jambe.",
    setup: ["Prends le meme poids qu'a la maison pour comparer."]
  },
  "barre-traction": {
    group: "libres", demo: "pull-up",
    look: "Barre fixe en hauteur (souvent sur les cages ou les portiques du circuit).",
    works: "Tractions, releves de genoux suspendu.",
    setup: ["Prise neutre ou paumes vers toi si l'epaule tire."]
  },
  trx: {
    group: "libres", demo: "trx-row",
    look: "Sangles jaunes et noires accrochees en hauteur.",
    works: "Rowing, pompes, fentes avec appui.",
    setup: ["Plus tes pieds sont en avant, plus c'est dur."]
  }
};

// Machines a reconnaitre pour les EVITER quand l'epaule est sensible (visuel : assets/gym/<img>.webp)
export const GYM_AVOID = [
  { img: "avoid-shoulder-press", name: "Developpe epaules a la machine", why: "Pousser au-dessus de la tete coince l'epaule.", instead: "Elevations laterales a la machine ou a la poulie, jusqu'a l'horizontale." },
  { img: "avoid-dip", name: "Dips assis a la machine", why: "Epaule tiree vers l'arriere en bas du mouvement, sous charge.", instead: "Extension triceps a la poulie (corde)." },
  { img: "avoid-pullover", name: "Pullover (machine ou haltere)", why: "Bras etires derriere la tete avec du poids.", instead: "Tirage vertical prise neutre." },
  { img: "avoid-behind-neck", name: "Tirage ou developpe derriere la nuque", why: "Position la plus a risque pour l'epaule.", instead: "Toujours tirer ou pousser devant le visage." }
];

export function gymGuideKeys() { return Object.keys(GYM_GUIDE); }
