"use client";

import { reportDecisionEvent } from "@/lib/analytics/client";
import { useEffect, useRef, useState } from "react";

type Stage = "idle" | "permission" | "listening" | "transcribing";
const labels: Record<Stage,string> = { idle: "ხმით ძებნა", permission: "მიკროფონი…", listening: "დასრულება", transcribing: "გადაგვაქვს…" };
export function VoiceSearch({ onText, onBusy }: { onText: (text: string) => void; onBusy: (busy: boolean) => void }) {
  const [stage, setStage] = useState<Stage>("idle");
  const [notice, setNotice] = useState("");
  const active = useRef<AbortController | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stopTracks = useRef<() => void>(() => {});

  useEffect(() => {
    function cancel() {
      active.current?.abort();
      stopTracks.current();
      active.current = null;
      setStage("idle");
      setNotice("");
      onBusy(false);
    }
    const visibility = () => { if (document.hidden) cancel(); };
    document.addEventListener("visibilitychange", visibility);
    return () => { document.removeEventListener("visibilitychange", visibility); cancel(); };
  }, [onBusy]);

  async function toggle() {
    if (recorder.current?.state === "recording") { recorder.current.stop(); return; }
    if (active.current) return;
    void reportDecisionEvent("dictation_requested");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      void reportDecisionEvent("dictation_unavailable");
      setNotice("ამ ბრაუზერში მიკროფონი მიუწვდომელია. შეგიძლია ტექსტი აკრიფო."); return;
    }
    const controller = new AbortController();
    active.current = controller;
    const release = () => {
      if (active.current !== controller) return;
      active.current = null;
      recorder.current = null;
      setStage("idle");
      onBusy(false);
    };
    setNotice(""); setStage("permission"); onBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const close = () => stream.getTracks().forEach(track => track.stop());
      if (controller.signal.aborted) { close(); return; }
      stopTracks.current = close;
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) { close(); throw new Error("format"); }
      const instance = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 });
      recorder.current = instance;
      const chunks: Blob[] = [];
      instance.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      instance.start();
      setStage("listening");
      const timer = window.setTimeout(() => { if (instance.state === "recording") instance.stop(); }, 18000);
      const cleanup = () => { window.clearTimeout(timer); close(); };
      stopTracks.current = cleanup;
      instance.onerror = () => {
        void reportDecisionEvent("dictation_unavailable");
        cleanup(); controller.abort(); release(); setNotice("ჩაწერა შეწყდა. სცადე ისევ ან აკრიფე ტექსტი.");
      };
      instance.onstop = async () => {
        cleanup();
        if (controller.signal.aborted) return;
        setStage("transcribing");
        try {
          const response = await fetch("/api/storefront/transcribe", { method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
            signal: controller.signal, body: new Blob(chunks, { type: mimeType }) });
          if (!response.ok) throw new Error("transcription");
          const { text } = await response.json();
          if (!controller.signal.aborted && typeof text === "string" && text) {
            void reportDecisionEvent("dictation_ready");
            release(); onText(text); setNotice("");
          }
        } catch {
          if (!controller.signal.aborted) {
            void reportDecisionEvent("dictation_failed");
            setNotice("ხმა ტექსტად ვერ გადავიტანეთ. სცადე ისევ ან აკრიფე ტექსტი.");
          }
        }
        finally { release(); }
      };
    } catch (e) {
      if (!controller.signal.aborted) {
        stopTracks.current();
        const denied = e instanceof DOMException && e.name === "NotAllowedError";
        void reportDecisionEvent(denied ? "dictation_denied" : "dictation_unavailable");
        setNotice(denied
          ? "მიკროფონზე წვდომა გამორთულია. შეგიძლია ტექსტი აკრიფო ან ბრაუზერში მიკროფონი ჩართო."
          : "მიკროფონი ვერ ჩაირთო. შეგიძლია ტექსტი აკრიფო.");
      }
      release();
    }
  }

  return <>
    <button type="button" onClick={() => void toggle()} aria-pressed={stage === "listening"}
      disabled={stage === "permission" || stage === "transcribing"} data-testid="voice-search"
      className="mx-1 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-accent-soft px-2 text-sm font-semibold text-ink aria-pressed:bg-ink aria-pressed:text-white">
      <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8"/>
      </svg>{labels[stage]}
    </button>
    <span role="status" className={stage === "listening" || notice ? "absolute inset-x-0 top-full z-[60] rounded-lg bg-surface px-3 py-2 text-sm text-ink shadow" : "sr-only"}>
      {stage === "listening" ? "გისმენ… როცა მორჩები, დააჭირე დასრულებას." : notice}
    </span>
  </>;
}
