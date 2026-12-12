let audioCtx = null,
  soundOn = true;
try {
  soundOn = localStorage.getItem("106.sound") !== "off";
} catch {}
function unlockAudio() {
  if (!soundOn) return;
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  } catch {}
}
function sound(type) {
  if (!soundOn) return;
  unlockAudio();
  if (!audioCtx) return;
  if (audioCtx.state === "suspended") {
    audioCtx
      .resume()
      .then(() => {
        if (soundOn && audioCtx.state === "running") sound(type);
      })
      .catch(() => {});
    return;
  }
  if (audioCtx.state !== "running") return;
  let a = audioCtx,
    t = a.currentTime;
  function tone(f, d, vol, offset = 0, wave = "sine", end = f * 0.6) {
    let o = a.createOscillator(),
      g = a.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(f, t + offset);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + offset + d);
    g.gain.setValueAtTime(0.0001, t + offset);
    g.gain.exponentialRampToValueAtTime(vol, t + offset + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + offset + d);
    o.connect(g).connect(a.destination);
    o.start(t + offset);
    o.stop(t + offset + d + 0.01);
  }
  function click(vol, delay = 0) {
    let n = a.createBuffer(1, Math.ceil(a.sampleRate * 0.09), a.sampleRate),
      d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++)
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (a.sampleRate * 0.012));
    let b = a.createBufferSource(),
      f = a.createBiquadFilter(),
      g = a.createGain();
    b.buffer = n;
    f.type = "bandpass";
    f.frequency.value = 2800;
    f.Q.value = 0.9;
    g.gain.value = vol;
    b.connect(f).connect(g).connect(a.destination);
    b.start(t + delay);
  }
  if (type === "draw") {
    click(0.14);
    tone(980, 0.055, 0.04, 0.015, "triangle", 580);
    click(0.09, 0.085);
    click(0.11, 0.4);
    tone(610, 0.06, 0.04, 0.4, "triangle", 280);
  } else if (type === "discard") {
    click(0.19);
    tone(790, 0.065, 0.05, 0, "triangle", 330);
    click(0.27, 0.31);
    tone(330, 0.1, 0.085, 0.31, "triangle", 115);
    click(0.07, 0.36);
  } else if (type === "reorder") {
    click(0.1);
    tone(900, 0.035, 0.025, 0, "triangle", 440);
  } else if (type === "tick") {
    tone(800, 0.045, 0.033, 0, "sine", 600);
  } else if (type === "turn") {
    tone(650, 0.12, 0.055, 0, "sine", 650);
    tone(900, 0.18, 0.055, 0.1, "sine", 900);
  } else if (type === "timeout") {
    tone(330, 0.12, 0.065);
    tone(240, 0.2, 0.065, 0.16);
  } else if (type === "win") {
    [392, 523.25, 659.25, 783.99].forEach((f, i) =>
      tone(f, 0.42, 0.065, i * 0.105, "triangle", f),
    );
  } else if (type === "lose") {
    tone(350, 0.24, 0.045);
    tone(250, 0.32, 0.045, 0.18);
  } else if (type === "deal") {
    for (let i = 0; i < 7; i++) click(0.12, i * 0.075);
  }
}
export { unlockAudio, sound, soundOn };
export function toggleSound() {
  soundOn = !soundOn;
}
