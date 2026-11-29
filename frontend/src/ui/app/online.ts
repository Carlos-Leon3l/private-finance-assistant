import { useSyncExternalStore } from "react";

function assinar(avisar: () => void): () => void {
  window.addEventListener("online", avisar);
  window.addEventListener("offline", avisar);
  return () => {
    window.removeEventListener("online", avisar);
    window.removeEventListener("offline", avisar);
  };
}

/** `true` enquanto o navegador estiver sem rede (alimenta o BannerOffline da casca). */
export function useOffline(): boolean {
  return useSyncExternalStore(
    assinar,
    () => !navigator.onLine,
    () => false,
  );
}
