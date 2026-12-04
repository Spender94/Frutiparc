/** Adresse WebSocket du serveur de l'Arène (VITE_ARENA_SERVER) ; null : l'Arène reste hors ligne. */
export function arenaServerUrl(): string | null {
  const u = import.meta.env.VITE_ARENA_SERVER as string | undefined;
  return u ? u : null;
}

/** Page de santé du serveur, qui sert aussi à le réveiller (Render l'endort après 15 min). */
export function healthUrl(ws: string): string {
  return ws.replace(/^ws/, 'http').replace(/\/?$/, '/health');
}

/** Réveil discret du serveur, sans attendre la réponse. */
export function wakeServer(ws: string): void {
  void fetch(healthUrl(ws), { mode: 'no-cors', cache: 'no-store' }).catch(() => undefined);
}
