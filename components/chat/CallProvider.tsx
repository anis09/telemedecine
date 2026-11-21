"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { JitsiCall } from "./JitsiCall";
import { useSocket } from "./SocketProvider";

interface IncomingCall {
  callId: string;
  conversationId: string;
  roomName: string;
  kind: "VOICE" | "VIDEO";
  initiatorName: string;
  expiresAt: string;
}

interface ActiveCall {
  callId: string;
  conversationId: string;
  roomName: string;
  kind: "VOICE" | "VIDEO";
  peerName: string;
  expiresAt: string;
  phase: "RINGING" | "CONNECTING" | "CONNECTED";
}

interface CallContextValue {
  activeCall: ActiveCall | null;
  callError: string;
  startCall: (conversationId: string, kind: "VOICE" | "VIDEO", peerName: string) => Promise<void>;
  clearCallError: () => void;
}

const CallContext = createContext<CallContextValue | null>(null);

function trimPendingEvents<T>(events: Map<string, T>) {
  if (events.size <= 20) return;
  const oldestCallId = events.keys().next().value;
  if (oldestCallId) events.delete(oldestCallId);
}

export function CallProvider({
  children,
  displayName,
  isAuthenticated,
}: {
  children: ReactNode;
  displayName: string;
  isAuthenticated: boolean;
}) {
  const {
    onCallIncoming,
    onCallAccepted,
    onCallRejected,
    onCallEnded,
  } = useSocket();
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [callError, setCallError] = useState("");
  const pendingEvents = useRef(new Map<string, { type: "ACCEPTED" | "REJECTED" | "ENDED"; roomName?: string }>());
  const activeCallRef = useRef<ActiveCall | null>(null);
  const incomingCallRef = useRef<IncomingCall | null>(null);
  const startInProgress = useRef(false);

  const setCurrentCall = useCallback((call: ActiveCall | null) => {
    activeCallRef.current = call;
    setActiveCall(call);
  }, []);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  const clearCallError = useCallback(() => setCallError(""), []);

  const startCall = useCallback(async (
    conversationId: string,
    kind: "VOICE" | "VIDEO",
    peerName: string,
  ) => {
    if (activeCallRef.current || incomingCallRef.current || startInProgress.current) {
      throw new Error("Vous avez déjà un appel en cours.");
    }
    startInProgress.current = true;
    setCallError("");
    try {
      const response = await fetch(`/api/chat/conversations/${conversationId}/call`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Impossible de démarrer l'appel.");

      const event = pendingEvents.current.get(data.callId);
      pendingEvents.current.delete(data.callId);
      if (event?.type === "REJECTED") {
        setCallError("Votre appel a été refusé.");
        return;
      }
      if (event?.type === "ENDED") {
        setCallError("L'appel est terminé ou a expiré.");
        return;
      }
      setCurrentCall({
        callId: data.callId,
        conversationId,
        roomName: event?.roomName || data.roomName,
        kind,
        peerName,
        expiresAt: data.expiresAt,
        phase: event?.type === "ACCEPTED" ? "CONNECTING" : "RINGING",
      });
    } finally {
      startInProgress.current = false;
    }
  }, [setCurrentCall]);

  const respondToCall = useCallback(async (action: "ACCEPT" | "REJECT") => {
    const call = incomingCallRef.current;
    if (!call) return;
    setCallError("");
    const response = await fetch(`/api/chat/conversations/${call.conversationId}/call`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callId: call.callId, action }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Impossible de répondre à l'appel.");
    incomingCallRef.current = null;
    setIncomingCall(null);
    if (action === "ACCEPT") {
      setCurrentCall({
        callId: call.callId,
        conversationId: call.conversationId,
        roomName: call.roomName,
        kind: call.kind,
        peerName: call.initiatorName,
        expiresAt: call.expiresAt,
        phase: "CONNECTING",
      });
    }
  }, [setCurrentCall]);

  const endCall = useCallback(async () => {
    if (!activeCall) return;
    setCallError("");
    const response = await fetch(`/api/chat/conversations/${activeCall.conversationId}/call`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callId: activeCall.callId, action: "END" }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Impossible de terminer l'appel.");
    setCurrentCall(null);
  }, [activeCall, setCurrentCall]);

  useEffect(() => onCallIncoming((call) => {
    if (activeCallRef.current) return;
    incomingCallRef.current = call;
    setIncomingCall(call);
    setCallError("");
  }), [onCallIncoming]);

  useEffect(() => onCallAccepted((event) => {
    const currentCall = activeCall;
    if (currentCall?.callId === event.callId) {
      setCurrentCall({ ...currentCall, roomName: event.roomName, phase: "CONNECTING" });
      return;
    }
    const incoming = incomingCallRef.current;
    if (incoming?.callId === event.callId) {
      setCurrentCall({
        callId: incoming.callId,
        conversationId: incoming.conversationId,
        roomName: event.roomName,
        kind: incoming.kind,
        peerName: incoming.initiatorName,
        expiresAt: incoming.expiresAt,
        phase: "CONNECTING",
      });
      incomingCallRef.current = null;
      setIncomingCall(null);
      return;
    }
    pendingEvents.current.set(event.callId, { type: "ACCEPTED", roomName: event.roomName });
    trimPendingEvents(pendingEvents.current);
  }), [activeCall, onCallAccepted, setCurrentCall]);

  useEffect(() => onCallRejected((event) => {
    if (activeCall?.callId === event.callId) {
      setCurrentCall(null);
      setCallError("Votre appel a été refusé.");
    } else {
      pendingEvents.current.set(event.callId, { type: "REJECTED" });
      trimPendingEvents(pendingEvents.current);
    }
    if (incomingCallRef.current?.callId === event.callId) {
      incomingCallRef.current = null;
      setIncomingCall(null);
    }
  }), [activeCall, onCallRejected, setCurrentCall]);

  useEffect(() => onCallEnded((event) => {
    if (activeCall?.callId === event.callId) {
      setCurrentCall(null);
      setCallError("L'appel est terminé.");
    } else {
      pendingEvents.current.set(event.callId, { type: "ENDED" });
      trimPendingEvents(pendingEvents.current);
    }
    if (incomingCallRef.current?.callId === event.callId) {
      incomingCallRef.current = null;
      setIncomingCall(null);
    }
  }), [activeCall, onCallEnded, setCurrentCall]);

  useEffect(() => {
    const call = activeCall?.phase === "RINGING" ? activeCall : incomingCall;
    if (!call) return;
    const delay = Math.max(0, new Date(call.expiresAt).getTime() - Date.now());
    const timeout = window.setTimeout(() => {
      if (incomingCallRef.current?.callId === call.callId) {
        incomingCallRef.current = null;
        setIncomingCall(null);
      }
      setActiveCall((current) => {
        const next = current?.callId === call.callId ? null : current;
        activeCallRef.current = next;
        return next;
      });
      setCallError("L'appel a expiré sans réponse.");
    }, delay);
    return () => window.clearTimeout(timeout);
  }, [activeCall, incomingCall]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    void fetch("/api/chat/calls/pending")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Impossible de vérifier les appels entrants.");
        const call = data.call as IncomingCall | null;
        if (
          !cancelled &&
          call &&
          new Date(call.expiresAt).getTime() > Date.now() &&
          !activeCallRef.current &&
          !incomingCallRef.current
        ) {
          incomingCallRef.current = call;
          setIncomingCall(call);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) console.error("Failed to restore pending call:", error);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const markConnected = useCallback((callId: string) => {
    setActiveCall((current) => {
      const next = current?.callId === callId ? { ...current, phase: "CONNECTED" as const } : current;
      activeCallRef.current = next;
      return next;
    });
  }, []);

  const handleHangup = useCallback(() => {
    void endCall().catch((error: unknown) => {
      setCallError(error instanceof Error ? error.message : "Impossible de terminer l'appel.");
    });
  }, [endCall]);

  const contextValue: CallContextValue = {
    activeCall,
    callError,
    startCall: async (...args) => {
      try {
        await startCall(...args);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Impossible de démarrer l'appel.";
        setCallError(message);
      }
    },
    clearCallError,
  };

  return (
    <CallContext.Provider value={contextValue}>
      {children}
      {incomingCall && !activeCall && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Appel entrant">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl dark:bg-gray-800">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-teal-100 text-3xl" aria-hidden="true">☎</div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{incomingCall.initiatorName}</h2>
            <p className="mt-1 text-sm text-slate-500">Appel {incomingCall.kind === "VIDEO" ? "vidéo" : "vocal"} entrant</p>
            {callError && <p className="mt-3 text-sm text-rose-600" role="alert">{callError}</p>}
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => void respondToCall("REJECT").catch((error: unknown) => setCallError(error instanceof Error ? error.message : "Impossible de refuser l'appel."))}
                className="flex-1 rounded-xl bg-slate-200 py-3 font-semibold text-slate-700"
              >
                Refuser
              </button>
              <button
                type="button"
                onClick={() => void respondToCall("ACCEPT").catch((error: unknown) => setCallError(error instanceof Error ? error.message : "Impossible d'accepter l'appel."))}
                className="flex-1 rounded-xl bg-teal-700 py-3 font-semibold text-white"
              >
                Accepter
              </button>
            </div>
          </div>
        </div>
      )}
      {activeCall && (
        <div className="fixed inset-0 z-[120] flex flex-col bg-slate-950 p-4" role="dialog" aria-modal="true" aria-label="Consultation">
          <div className="mb-3 flex items-center justify-between text-white">
            <div>
              <p className="text-sm opacity-80">{activeCall.kind === "VOICE" ? "Appel vocal" : "Appel vidéo"}</p>
              <p className="font-semibold">{activeCall.peerName}</p>
              {activeCall.phase === "RINGING" && <p className="text-sm text-white/70">Appel en cours…</p>}
            </div>
            <button
              type="button"
              onClick={() => void endCall().catch((error: unknown) => setCallError(error instanceof Error ? error.message : "Impossible de terminer l'appel."))}
              className="rounded-xl bg-red-600 px-4 py-2 font-semibold hover:bg-red-700"
            >
              Terminer
            </button>
          </div>
          {callError && <p className="mb-2 text-sm text-rose-300" role="alert">{callError}</p>}
          {activeCall.phase !== "RINGING" && (
            <JitsiCall
              key={activeCall.callId}
              roomName={activeCall.roomName}
              kind={activeCall.kind}
              displayName={displayName}
              onConnected={() => markConnected(activeCall.callId)}
              onHangup={handleHangup}
            />
          )}
        </div>
      )}
      {callError && !activeCall && !incomingCall && (
        <div className="fixed bottom-5 left-1/2 z-[140] -translate-x-1/2 rounded-lg bg-rose-700 px-4 py-3 text-sm text-white shadow-lg" role="alert">
          <span>{callError}</span>
          <button type="button" className="ml-4 underline" onClick={clearCallError}>Fermer</button>
        </div>
      )}
    </CallContext.Provider>
  );
}

export function useCall() {
  const context = useContext(CallContext);
  if (!context) throw new Error("useCall doit être utilisé dans CallProvider.");
  return context;
}
