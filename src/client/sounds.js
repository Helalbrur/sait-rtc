// Built-in tones, made in the browser so no audio files are needed.
// notes: [frequency in Hz, start, length] in seconds. every: repeat time in milliseconds.
const TONES = {
  ringtone: {
    every: 3000,
    volume: 0.22,
    notes: [[659, 0, 0.22], [784, 0.2, 0.22], [988, 0.4, 0.4], [659, 0.95, 0.22], [784, 1.15, 0.22], [988, 1.35, 0.6]],
  },
  ringback: { every: 4000, volume: 0.07, notes: [[440, 0, 1.3], [480, 0, 1.3]] },
  message: { volume: 0.26, notes: [[880, 0, 0.12], [1175, 0.11, 0.25]] },
};

let context; // one for the whole page

function getContext() {
  if (!context) {
    context = new AudioContext();
    // Browsers block sound until the user clicks or types on the page
    const unlock = () => context.resume();
    addEventListener('pointerdown', unlock);
    addEventListener('keydown', unlock);
    context.onstatechange = () => {
      if (context.state !== 'running') return;
      removeEventListener('pointerdown', unlock);
      removeEventListener('keydown', unlock);
    };
  }
  return context;
}

// sounds: true, false, or your own files: { ringtone: '/ring.mp3', ringback, message }
export class Sounds {
  constructor(sounds = true) {
    this.enabled = sounds !== false;
    this.files = typeof sounds === 'object' && sounds ? sounds : {};
    this.playing = null; // name of the repeating sound
    this.lastPlayed = 0;
    if (this.enabled) getContext(); // so the first click on the page already allows sound
  }

  // Plays once
  play(name) {
    if (!this.enabled || Date.now() - this.lastPlayed < 700) return; // not once per file when many arrive
    this.lastPlayed = Date.now();
    this._start(name, false);
  }

  // Repeats until loop(null) or another name
  loop(name) {
    if (!this.enabled) name = null;
    if (this.playing === name) return;
    this.stopLoop?.();
    this.playing = name;
    this.stopLoop = name ? this._start(name, true) : null;
  }

  _start(name, repeat) {
    if (this.files[name]) {
      const audio = new Audio(this.files[name]);
      audio.loop = repeat;
      audio.play().catch(() => {}); // blocked by the browser, or the file is missing
      return () => audio.pause();
    }

    const { notes, every, volume } = TONES[name];
    const ctx = getContext();
    const output = ctx.createGain();
    output.gain.value = volume;
    output.connect(ctx.destination);
    const once = () => {
      if (ctx.state !== 'running') return;
      for (const [frequency, start, length] of notes) {
        const from = ctx.currentTime + start;
        const note = ctx.createOscillator();
        const envelope = ctx.createGain(); // soft start and end, so there is no click
        note.frequency.value = frequency;
        envelope.gain.setValueAtTime(0, from);
        envelope.gain.linearRampToValueAtTime(1, from + 0.02);
        envelope.gain.setValueAtTime(1, from + length * 0.5);
        envelope.gain.linearRampToValueAtTime(0, from + length);
        note.connect(envelope).connect(output);
        note.start(from);
        note.stop(from + length);
      }
    };
    once();
    if (!repeat) {
      setTimeout(() => output.disconnect(), 2000);
      return null;
    }
    const timer = setInterval(once, every);
    return () => {
      clearInterval(timer);
      output.disconnect();
    };
  }
}
