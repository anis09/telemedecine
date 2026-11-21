"use client";

import { useEffect } from "react";

export default function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      const hadController = Boolean(navigator.serviceWorker.controller);
      void navigator.serviceWorker.getRegistrations().then(async (registrations) => {
        await Promise.all(registrations.map((registration) => registration.unregister()));
        const cacheNames = await caches.keys();
        await Promise.all(
          cacheNames
            .filter((name) => name.startsWith("rdv-sante-"))
            .map((name) => caches.delete(name)),
        );
        if (hadController && sessionStorage.getItem("rdv-dev-sw-cleaned") !== "1") {
          sessionStorage.setItem("rdv-dev-sw-cleaned", "1");
          window.location.reload();
        }
      }).catch((error) => console.error("Échec du nettoyage du service worker de développement :", error));
      return;
    }
    navigator.serviceWorker
      .register("/sw.js")
      .catch((e) => console.warn("Service worker non enregistré :", e));
  }, []);

  return null;
}
