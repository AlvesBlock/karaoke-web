import { shallowRef, ref } from "vue";
type Prompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
export const installPrompt = shallowRef<Prompt | null>(null);
export const installed = ref(
  window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true,
);
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt.value = e as Prompt;
});
window.addEventListener("appinstalled", () => {
  installed.value = true;
  installPrompt.value = null;
});
export async function requestInstall() {
  const p = installPrompt.value;
  if (!p) return;
  try {
    await p.prompt();
    await p.userChoice;
  } finally {
    installPrompt.value = null;
  }
}
export function registerPwa() {
  if (import.meta.env.PROD && "serviceWorker" in navigator)
    window.addEventListener(
      "load",
      () => {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      },
      { once: true },
    );
}
