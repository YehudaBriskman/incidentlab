// "Install the app" (#332): the browser's own install prompt, offered only where it fires `beforeinstallprompt`
// (Chromium), and only from Settings > Display, never as a popup. main.ts calls watchInstall() at boot, because the
// event fires early, once per page load. There is no service worker (stale chunks, #208): the manifest alone.

/** The part of BeforeInstallPromptEvent this uses (not in lib.dom yet). */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const isInstallPrompt = (ev: Event): ev is InstallPromptEvent =>
  "prompt" in ev && typeof (ev as { prompt?: unknown }).prompt === "function";

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = (): void => listeners.forEach((fn) => fn());

export function watchInstall(): void {
  window.addEventListener("beforeinstallprompt", (ev) => {
    if (!isInstallPrompt(ev)) return;
    ev.preventDefault(); // no mini-infobar: the Settings row is the one way in
    deferred = ev;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

/** True while the browser holds an install prompt this page may show. */
export function canInstall(): boolean {
  return deferred !== null;
}

/** Shows the browser's install prompt (a prompt can be used once; the browser may offer a new one later). */
export async function promptInstall(): Promise<boolean> {
  const ev = deferred;
  if (ev === null) return false;
  deferred = null;
  await ev.prompt();
  const choice = await ev.userChoice;
  notify();
  return choice.outcome === "accepted";
}

/** Runs `fn` whenever canInstall() may have changed; returns the unsubscribe. */
export function onInstallChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
