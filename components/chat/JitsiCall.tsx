"use client";

import { useEffect, useRef, useState } from "react";

interface JitsiEvent {
  message?: string;
  type?: string;
  muted?: boolean;
}

interface JitsiApi {
  addEventListener: (event: string, callback: (data?: JitsiEvent) => void) => void;
  removeEventListener: (event: string, callback: (data?: JitsiEvent) => void) => void;
  dispose: () => void;
}

declare global {
  interface Window {
    JitsiMeetExternalAPI?: new (
      domain: string,
      options: Record<string, unknown>,
    ) => JitsiApi;
  }
}

let apiScriptPromise: Promise<void> | null = null;

function loadJitsiApi(domain: string): Promise<void> {
  if (typeof window.JitsiMeetExternalAPI === "function") return Promise.resolve();
  if (apiScriptPromise) return apiScriptPromise;

  apiScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://${domain}/external_api.js`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      apiScriptPromise = null;
      reject(new Error("Le service d'appel Jitsi est indisponible."));
    };
    document.head.appendChild(script);
  });
  return apiScriptPromise;
}

export function JitsiCall({
  roomName,
  kind,
  displayName,
  onConnected,
  onHangup,
}: {
  roomName: string;
  kind: "VOICE" | "VIDEO";
  displayName: string;
  onConnected: () => void;
  onHangup: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onConnectedRef = useRef(onConnected);
  const onHangupRef = useRef(onHangup);
  const domain = process.env.NEXT_PUBLIC_JITSI_DOMAIN || "meet.jit.si";
  const [status, setStatus] = useState("Connexion au service d'appel…");
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    onConnectedRef.current = onConnected;
    onHangupRef.current = onHangup;
  }, [onConnected, onHangup]);

  useEffect(() => {
    let cancelled = false;
    let api: JitsiApi | null = null;
    let ended = false;

    const finish = () => {
      if (ended) return;
      ended = true;
      onHangupRef.current();
    };
    const joined = () => {
      setStatus("Appel connecté");
      setError("");
      onConnectedRef.current();
    };
    const mediaError = (kindLabel: string) => (event?: JitsiEvent) => {
      setError(event?.message || `L'accès au ${kindLabel} a échoué. Vérifiez les autorisations du navigateur.`);
    };
    const conferenceError = (event?: JitsiEvent) => {
      setError(event?.message || "La connexion à la conférence a échoué.");
    };

    const handlers = {
      joined,
      finish,
      microphone: mediaError("microphone"),
      camera: mediaError("caméra"),
      conferenceError,
    };

    const initialize = () => {
      void loadJitsiApi(domain).then(() => {
        if (cancelled) return;
        if (!containerRef.current || !window.JitsiMeetExternalAPI) {
          throw new Error("Impossible d'initialiser le service Jitsi.");
        }
        api = new window.JitsiMeetExternalAPI(domain, {
          roomName,
          parentNode: containerRef.current,
          width: "100%",
          height: "100%",
          configOverwrite: {
            prejoinConfig: { enabled: true },
            startWithVideoMuted: kind === "VOICE",
          },
          interfaceConfigOverwrite: {
            TOOLBAR_BUTTONS: ["microphone", "camera", "hangup"],
          },
          userInfo: { displayName },
        });
        api.addEventListener("videoConferenceJoined", handlers.joined);
        api.addEventListener("videoConferenceLeft", handlers.finish);
        api.addEventListener("readyToClose", handlers.finish);
        api.addEventListener("micError", handlers.microphone);
        api.addEventListener("cameraError", handlers.camera);
        api.addEventListener("errorOccurred", handlers.conferenceError);
      }).catch((loadError: unknown) => {
        if (!cancelled) {
          const msg = loadError instanceof Error ? loadError.message : "Impossible de charger le service d'appel.";
          setError(msg);
          setStatus("Appel indisponible");
        }
      });
    };

    initialize();

    return () => {
      cancelled = true;
      if (api) {
        api.removeEventListener("videoConferenceJoined", handlers.joined);
        api.removeEventListener("videoConferenceLeft", handlers.finish);
        api.removeEventListener("readyToClose", handlers.finish);
        api.removeEventListener("micError", handlers.microphone);
        api.removeEventListener("cameraError", handlers.camera);
        api.removeEventListener("errorOccurred", handlers.conferenceError);
        api.dispose();
      }
    };
  }, [displayName, domain, kind, roomName, retryCount]);

  const handleRetry = () => {
    setError("");
    setStatus("Connexion au service d'appel…");
    setRetryCount((c) => c + 1);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center justify-between text-sm text-white">
        <p aria-live="polite">{status}</p>
        {error && <p className="text-rose-300" role="alert">{error}</p>}
      </div>
      {error && (
        <button
          type="button"
          onClick={handleRetry}
          className="text-xs underline text-blue-400 hover:text-blue-300"
        >
          Réessayer
        </button>
      )}
      {!error && (
        <div ref={containerRef} className="min-h-0 flex-1 overflow-hidden rounded-2xl bg-black" />
      )}
    </div>
  );
}
