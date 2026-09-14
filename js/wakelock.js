// K-Arise - maintien de l'ecran allume pendant une course (Screen Wake Lock API).
// En courant, impossible de surveiller l'ecran : le verrou doit tenir tout seul. Android le relache
// sans prevenir (app en arriere-plan, economie de batterie, revocation OS) -> re-demande automatique
// a chaque liberation, au retour au premier plan, et verification toutes les 5 s tant qu'il est voulu.
// Limite physique : un appui sur le bouton marche/arret eteint quand meme l'ecran (aucune API web
// ne peut l'empecher), et le GPS + la voix s'arretent alors.
let lock = null;
let wanted = false;
let pending = null;
let lastError = null;
let timer = null;
const listeners = new Set();

export function keepAwakeSupported() {
  return typeof navigator !== "undefined" && "wakeLock" in navigator;
}

export function awakeStatus() {
  return { supported: keepAwakeSupported(), active: !!lock, wanted, error: lastError };
}

export function onAwakeChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  const st = awakeStatus();
  listeners.forEach(fn => { try { fn(st); } catch (e) { /* un ecran deja demonte ne doit rien casser */ } });
}

function acquire() {
  if (!wanted || lock || pending) return pending;
  if (!keepAwakeSupported()) { lastError = "unsupported"; notify(); return null; }
  if (document.visibilityState !== "visible") return null; // refuse en arriere-plan : repris au retour
  pending = navigator.wakeLock.request("screen")
    .then(l => {
      if (!wanted) { l.release().catch(() => {}); return; } // relache pendant la demande
      lock = l;
      lastError = null;
      l.addEventListener("release", () => {
        if (lock === l) lock = null;
        notify();
        if (wanted) acquire();
      });
    })
    .catch(e => { lastError = (e && e.name) || "erreur"; })
    .finally(() => { pending = null; notify(); });
  return pending;
}

// Active le maintien (idempotent) jusqu'a releaseAwake()
export function keepAwake() {
  wanted = true;
  if (!timer) timer = setInterval(() => { if (wanted && !lock) acquire(); }, 5000);
  return acquire();
}

export function releaseAwake() {
  wanted = false;
  if (timer) { clearInterval(timer); timer = null; }
  const l = lock;
  lock = null;
  if (l) l.release().catch(() => {});
  notify();
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && wanted) acquire();
  });
}
