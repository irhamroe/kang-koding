let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Unlocks/resumes the browser AudioContext on user gesture so automated
 * violation alarms (e.g. Esc / tab switch) can play without autoplay blocks.
 */
export function primeViolationAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

/**
 * Plays a distinct multi-tone warning beep when a student triggers a violation.
 */
export function playViolationAlertSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const triggerTones = () => {
    const now = ctx.currentTime;
    const tones = [
      { freq: 880, start: 0, duration: 0.14 },
      { freq: 620, start: 0.16, duration: 0.14 },
      { freq: 880, start: 0.32, duration: 0.2 },
    ];

    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(tone.freq, now + tone.start);

      gain.gain.setValueAtTime(0.001, now + tone.start);
      gain.gain.exponentialRampToValueAtTime(0.28, now + tone.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + tone.start + tone.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + tone.start);
      osc.stop(now + tone.start + tone.duration + 0.01);
    }
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(triggerTones).catch(() => {});
  } else {
    triggerTones();
  }
}
