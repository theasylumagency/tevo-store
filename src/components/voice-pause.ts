// Open during the mic tap so mobile browsers can unlock Web Audio before permission resolves.
export function openVoiceMeter(): AudioContext | undefined {
  try {
    const context = new AudioContext();
    void context.resume().catch(() => {});
    return context;
  } catch { /* Recording can still finish manually or at its time limit. */ }
}

export function watchVoicePause(context: AudioContext, stream: MediaStream, onPause: () => void, pauseMs = 2000) {
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  let activeSince = 0;
  let lastSpeech = 0;
  let measured = false;
  const timer = window.setInterval(() => {
    if (context.state !== "running") return;
    analyser.getFloatTimeDomainData(samples);
    measured = true;
    let energy = 0;
    for (const value of samples) energy += value * value;
    const now = performance.now();
    if (Math.sqrt(energy / samples.length) >= 0.01) {
      if (!activeSince) activeSince = now;
      if (lastSpeech || now - activeSince >= 100) lastSpeech = now;
    } else {
      activeSince = 0;
      if (lastSpeech && now - lastSpeech >= pauseMs) onPause();
    }
  }, 50);
  return {
    isSilent: () => measured && !lastSpeech && !activeSince && context.state === "running",
    close() { window.clearInterval(timer); source.disconnect(); analyser.disconnect(); },
  };
}
