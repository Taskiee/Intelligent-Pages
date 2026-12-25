/** Small sounds made on the spot, so there's nothing to download. */
export type Noise = "kick" | "goal" | "miss" | "coin" | "jump" | "slide" | "crash" | "right" | "wrong" | "boost" | "over" | "post";
export class Sound {
  private audio: AudioContext | null = null;
  private hiss: AudioBuffer | null = null;
  constructor(public on: boolean) {}
  /** Browsers only allow sound after a press, so this runs from one. */
  wake() {
    if (!this.on) return;
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
    } catch {
      this.on = false;
    }
  }
  private tone(freq: number, to: number, length: number, type: OscillatorType, volume: number, wait = 0) {
    const a = this.audio!;
    const t = a.currentTime + wait;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + length);
  }
  private rush(length: number, freq: number, volume: number) {
    const a = this.audio!;
    if (!this.hiss) {
      this.hiss = a.createBuffer(1, a.sampleRate, a.sampleRate);
      const d = this.hiss.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = a.createBufferSource();
    const f = a.createBiquadFilter();
    const g = a.createGain();
    s.buffer = this.hiss;
    f.type = "bandpass";
    f.frequency.value = freq;
    g.gain.setValueAtTime(volume, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + length);
    s.connect(f).connect(g).connect(a.destination);
    s.start();
    s.stop(a.currentTime + length);
  }
  play(n: Noise) {
    if (!this.on || this.audio?.state !== "running") return;
    if (n === "kick") { this.tone(170, 50, 0.14, "sine", 0.5); this.rush(0.05, 1200, 0.25); }
    if (n === "goal") { this.rush(1.3, 900, 0.3); [523, 659, 784].forEach((f, i) => this.tone(f, f, 0.22, "triangle", 0.18, i * 0.09)); }
    if (n === "miss") this.tone(300, 120, 0.35, "triangle", 0.2);
    if (n === "post") this.tone(900, 700, 0.25, "square", 0.08);
    if (n === "coin") { this.tone(988, 988, 0.07, "square", 0.05); this.tone(1319, 1319, 0.14, "square", 0.05, 0.06); }
    if (n === "jump") this.tone(260, 560, 0.16, "triangle", 0.16);
    if (n === "slide") this.rush(0.22, 700, 0.2);
    if (n === "crash") { this.rush(0.4, 300, 0.7); this.tone(130, 40, 0.3, "sawtooth", 0.25); }
    if (n === "right") [659, 880].forEach((f, i) => this.tone(f, f, 0.16, "triangle", 0.2, i * 0.08));
    if (n === "wrong") this.tone(220, 140, 0.32, "sawtooth", 0.1);
    if (n === "boost") { this.tone(180, 700, 0.6, "sawtooth", 0.09); this.rush(0.7, 1500, 0.16); }
    if (n === "over") [440, 370, 294].forEach((f, i) => this.tone(f, f, 0.26, "triangle", 0.18, i * 0.16));
  }
  close() {
    void this.audio?.close().catch(() => {});
    this.audio = null;
  }
}
