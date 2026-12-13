"use client";

import { reportDecisionEvent } from "@/lib/analytics/client";
import { onVoiceResults } from "@/lib/analytics/search-client";
import { openVoiceMeter, watchVoicePause } from "./voice-pause";
import { useCallback, useEffect, useRef, useState } from "react";

type Stage = "idle" | "permission" | "listening" | "transcribing";
const labels: Record<Stage,string> = { idle: "ხმით ძიება", permission: "მიკროფონი…", listening: "დასრულება", transcribing: "გადაგვაქვს…" };
export function VoiceSearch({ onText, onBusy, plot=false, plotLabel="ხმით აღწერა" }: { plot?: boolean; plotLabel?:string; onText: (text: string, started: number) => void; onBusy: (busy: boolean) => void }) {
  const [stage, setStage] = useState<Stage>("idle");
  const [notice, setNotice] = useState("");
  const active = useRef<AbortController | null>(null);
  const finish = useRef<(() => void) | null>(null);
  const stopTracks = useRef<() => void>(() => {});

  const cancel = useCallback(() => {
    active.current?.abort();
    stopTracks.current();
    stopTracks.current = () => {};
    finish.current = null;
    active.current = null;
    setStage("idle");
    setNotice("");
    onBusy(false);
  }, [onBusy]);

  useEffect(() => {
    const visibility = () => { if (document.hidden) cancel(); };
    const cancelActive = () => { if (active.current) cancel(); };
    window.addEventListener("store-dictation-start",cancelActive);
    document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("store-dictation-start",cancelActive); document.removeEventListener("visibilitychange", visibility); cancel(); };
  }, [cancel]);

  async function toggle() {
    if (finish.current) { finish.current(); return; }
    if (active.current) return;
    // A page may also have a separate plot microphone. Only one recorder can be active.
    window.dispatchEvent(new Event("store-dictation-start"));
    const started = performance.now();
    if (notice || (!plot && onVoiceResults())) void reportDecisionEvent("dictation_retried");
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
      stopTracks.current = () => {};
      finish.current = null;
      setStage("idle");
      onBusy(false);
    };
    setNotice(""); setStage("permission"); onBusy(true);
    const context = openVoiceMeter();
    let stream: MediaStream | undefined;
    let meter: ReturnType<typeof watchVoicePause> | undefined;
    let timer: number | undefined;
    let closed = false;
    const cleanup = () => {
      if (closed) return;
      closed = true;
      window.clearTimeout(timer);
      meter?.close();
      if (context) void context.close().catch(() => {});
      stream?.getTracks().forEach(track => track.stop());
    };
    stopTracks.current = cleanup;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (controller.signal.aborted) { stream.getTracks().forEach(track => track.stop()); return; }
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error("format");
      const instance = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 });
      const chunks: Blob[] = [];
      instance.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      instance.start();
      setStage("listening");
      let silent = false;
      const stop = (reason: "pause" | "manual" | "limit") => {
        if (instance.state !== "recording" || controller.signal.aborted) return;
        silent = meter?.isSilent() ?? false;
        if (reason === "manual") void reportDecisionEvent("dictation_manual_finish");
        if (reason === "pause") void reportDecisionEvent("dictation_auto_finish");
        finish.current = null;
        instance.stop();
      };
      finish.current = () => stop("manual");
      if (context) {
        try { meter = watchVoicePause(context, stream, () => stop("pause"), plot ? 4500 : 2000); }
        catch { /* Keep manual finish and the time limit if metering is unsupported. */ }
      }
      timer = window.setTimeout(() => stop("limit"), plot ? 45000 : 18000);
      instance.onerror = () => {
        if (controller.signal.aborted) return;
        void reportDecisionEvent("dictation_unavailable");
        cleanup(); controller.abort(); release(); setNotice("ჩაწერა შეწყდა. სცადე ისევ ან აკრიფე ტექსტი.");
      };
      instance.onstop = async () => {
        cleanup();
        if (controller.signal.aborted) return;
        if (silent || !chunks.length) {
          void reportDecisionEvent("dictation_failed");
          setNotice("ხმა ვერ გავიგეთ. სცადე ხელახლა ან აკრიფე ტექსტი.");
          release();
          return;
        }
        setStage("transcribing");
        try {
          const response = await fetch("/api/storefront/transcribe", { method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
            headers: plot ? {"x-voice-purpose":"plot"} : undefined,
            signal: AbortSignal.any([controller.signal,AbortSignal.timeout(plot ? 40000 : 26000)]), body: new Blob(chunks, { type: mimeType }) });
          if (!response.ok) {
            if (!controller.signal.aborted) {
              void reportDecisionEvent("dictation_failed");
              setNotice(response.status===429 ? "ხმით შეყვანა დროებით შეზღუდულია. სცადე ცოტა ხანში." :
                response.status===413 ? "ჩანაწერი გრძელია. სცადე უფრო მოკლედ." :
                response.status===422 ? "ხმა ვერ გავიგეთ. სცადე კიდევ ერთხელ." :
                "ხმით შეყვანა დროებით მიუწვდომელია. შეგიძლია ტექსტი აკრიფო.");
            }
            return;
          }
          const { text } = await response.json();
          if (typeof text !== "string" || !text.trim()) throw new Error("empty");
          if (!controller.signal.aborted) {
            void reportDecisionEvent("dictation_ready");
            release(); setNotice(""); onText(text.trim(), started);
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
      disabled={stage === "permission" || stage === "transcribing"} data-testid={plot ? "plot-mic" : "voice-search"}
      className={plot ? undefined : "mx-1 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-accent px-2 text-sm font-semibold text-accent-ink aria-pressed:bg-ink aria-pressed:text-white lg:bg-accent-soft lg:text-ink"}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8"/>
      </svg>{plot && stage==="idle" ? plotLabel : labels[stage]}
    </button>
    <span className={plot ? undefined : stage === "listening" || notice ? "absolute inset-x-0 top-full z-[60] rounded-lg bg-surface px-3 py-2 text-sm text-ink shadow" : "sr-only"}>
      <span role="status">{stage === "listening" ? (plot ? "გისმენთ… ჩაწერა დასრულდება პაუზის შემდეგ ან 45 წამში." : "გისმენ… საუბრის შემდეგ ძიება ავტომატურად დაიწყება.") : notice}</span>
      {(stage === "listening" || (plot && stage !== "idle")) && <button type="button" onClick={cancel} className="min-h-11 px-2 font-semibold underline">გაუქმება</button>}
    </span>
  </>;
}
