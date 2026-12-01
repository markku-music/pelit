'use strict';

// Microphone and game adapter for Primo 0.7 BASE.
class PrimoInput {
  constructor() {
    this.models = JSON.parse(document.getElementById('defaultProfile').textContent).models;
    this.fluteNotes = FluteDetector.notes.map(note => note.midi);
    const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'H'];
    // Primon analyysialue 80–2200 Hz. Muilla soittimilla verrataan soivaa säveltä tasavireeseen.
    this.concertNotes = Array.from({length: 59}, (_, i) => {
      const midi = 39 + i;
      return {midi, label: names[midi % 12], hz: 440 * 2 ** ((midi - 69) / 12)};
    });
    this.concertMidis = this.concertNotes.map(note => note.midi);
    this.live = new FluteDetector.LiveNotes();
    this.referenceA = 440;
    this.savedReference = false;
    this.fluteProfile = true;
    this.strict = false;
    this.tuningAid = false;
    this.generation = 0;
    this.cents = this.midi = null;
    this.readSettings();
  }
  validReference(value) {
    return Number.isFinite(value) && value > 0 && Math.abs(FluteDetector.cents(value, 440)) <= 35 + 1e-8;
  }
  readSettings() {
    // Primo's own trained models can be reused when the apps share an origin.
    try {
      const saved = JSON.parse(localStorage.getItem('savelkoe.profiles.v1'));
      if (saved?.format === 'savelkoe-1') {
        for (const note of FluteDetector.notes) {
          const model = saved.models?.[note.midi];
          if (model && Number.isFinite(model.hz) && Math.abs(FluteDetector.cents(model.hz, note.hz)) <= 45.01 &&
              Array.isArray(model.fp) && model.fp.length === 8 &&
              model.fp.every(v => Number.isFinite(v) && v >= 0 && v <= 1) &&
              Math.abs(model.fp.reduce((sum, v) => sum + v, 0) - 1) < .01) {
            this.models[note.midi] = model;
          }
        }
        if (this.validReference(saved.concertA)) {
          this.referenceA = saved.concertA;
          this.savedReference = true;
        }
        this.strict = saved.strict === true;
        this.tuningAid = saved.tuningAid === true;
      }
    } catch {}
    try {
      const options = JSON.parse(localStorage.getItem('tonttupolku.primo.v1'));
      if (options) {
        this.strict = options.strict === true;
        this.tuningAid = options.tuningAid === true;
      }
    } catch {}
  }
  saveOptions() {
    try {
      localStorage.setItem('tonttupolku.primo.v1', JSON.stringify({strict: this.strict, tuningAid: this.tuningAid}));
    } catch {}
  }
  stop() {
    ++this.generation;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timeout);
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.onmute = track.onended = null;
        track.stop();
      }
    }
    this.source?.disconnect();
    this.analyser?.disconnect();
    if (this.audio && this.audio.state !== 'closed') this.audio.close().catch(() => {});
    this.stream = this.source = this.analyser = this.audio = null;
    this.cents = this.midi = this.learner = null;
    this.endedMidi = null;
    this.endedAt = -Infinity;
    this.live.reset();
  }
  async start() {
    this.stop();
    const generation = this.generation;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.onError('Avaa peli HTTPS- tai localhost-osoitteesta, jotta mikrofoni toimii.');
      return;
    }
    try {
      const audio = new (window.AudioContext || window.webkitAudioContext)();
      this.audio = audio;
      const resume = audio.resume();
      const capture = navigator.mediaDevices.getUserMedia({audio: {
        echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1
      }}).then(stream => {
        if (generation !== this.generation) {
          stream.getTracks().forEach(track => track.stop());
          return null;
        }
        this.stream = stream;
        return stream;
      });
      const [, stream] = await Promise.all([resume, capture]);
      if (generation !== this.generation || !stream) return;
      const track = stream.getAudioTracks()[0];
      track.onended = () => this.onError('Mikrofoniyhteys päättyi. Avaa mikrofoni aloittamalla peli.');
      track.onmute = () => this.onError('Mikrofoni on mykistetty. Tarkista äänitulo ja aloita uudelleen.');
      if (track.muted) { track.onmute(); return; }
      this.source = audio.createMediaStreamSource(stream);
      this.analyser = audio.createAnalyser();
      this.analyser.fftSize = 8192;
      this.analyser.smoothingTimeConstant = .08;
      this.analyser.minDecibels = -110;
      this.analyser.maxDecibels = -10;
      this.source.connect(this.analyser);
      this.wave = new Float32Array(this.analyser.fftSize);
      this.bins = new Float32Array(this.analyser.frequencyBinCount);
      this.room = [];
      this.noiseStart = performance.now();
      this.lastTick = 0;
      this.wasLoud = false;
      this.threshold = -60;
      this.onNoise();
      this.timeout = setTimeout(() => this.onError('Pohjakohinan mittaus keskeytyi. Tarkista mikrofoni.'), 8000);
      const tick = now => {
        if (this.generation !== generation) return;
        this.raf = requestAnimationFrame(tick);
        if (now - this.lastTick < 80) return;
        this.lastTick = now;
        this.sample(now);
      };
      this.raf = requestAnimationFrame(tick);
    } catch (error) {
      if (generation !== this.generation) return;
      const messages = {
        NotAllowedError: 'Salli mikrofonin käyttö tai valitse näppäimet ja kosketus.',
        NotFoundError: 'Mikrofonia ei löytynyt. Tarkista äänitulo.'
      };
      this.onError(messages[error.name] || 'Mikrofonia ei saatu käyttöön. Tarkista äänitulo.');
    }
  }
  learn() {
    this.learner = new FluteDetector.TuningLearner(35);
    this.timeout = setTimeout(() => this.onError('Viritystä ei saatu mitattua. Aloita uudelleen.'), 30000);
  }
  sample(now) {
    if (this.audio.state !== 'running') {
      this.onError('Mikrofoni keskeytyi. Avaa se uudelleen.');
      return;
    }
    this.analyser.getFloatTimeDomainData(this.wave);
    let sum = 0, tail = 0;
    for (let i = 0; i < this.wave.length; i++) {
      const power = this.wave[i] ** 2;
      sum += power;
      if (i >= this.wave.length - 1024) tail += power;
    }
    const db = 10 * Math.log10(Math.max(1e-12, sum / this.wave.length));
    if (this.room) {
      const elapsed = now - this.noiseStart;
      if (elapsed > 250) this.room.push(db);
      if (elapsed < 1750) return;
      if (this.room.length >= 4) this.threshold = Math.max(-70, Math.min(-20, FluteDetector.median(this.room) + 10));
      this.room = null;
      clearTimeout(this.timeout);
      this.onReady();
      return;
    }
    const gate = this.learner ? Math.min(this.threshold, -62) : this.threshold;
    // The short tail distinguishes an actual breath from uncertain pitch during a legato change.
    const loud = db > gate && 10 * Math.log10(Math.max(1e-12, tail / 1024)) > gate;
    let frame = null;
    if (loud) {
      // Drop the previous breath's smoothed spectrum at a new attack.
      this.analyser.smoothingTimeConstant = this.wasLoud ? .08 : 0;
      this.analyser.getFloatFrequencyData(this.bins);
      frame = FluteDetector.analyze(this.bins, this.audio.sampleRate);
    }
    this.wasLoud = loud;
    if (this.learner) {
      const learner = this.learner;
      const state = learner.read(now, loud, frame);
      if (state === 'done') {
        this.learner = null;
        clearTimeout(this.timeout);
      }
      this.onTuning(state, learner);
      return;
    }
    const {input, result} = this.live.read(frame, this.fluteProfile ? this.models : {},
      this.fluteProfile ? this.fluteNotes : this.concertMidis, {
        strict: this.fluteProfile && this.strict, tuningAid: this.tuningAid,
        pitchOnlyNotes: this.fluteProfile ? null : this.concertNotes,
        referenceA: this.referenceA, loud, now
      });
    if (frame) {
      const semitones = Math.round(12 * Math.log2(frame.hz / this.referenceA));
      this.cents = input?.centsFromReference ?? FluteDetector.cents(frame.hz, this.referenceA * 2 ** (semitones / 12));
    } else this.cents = null;
    if (input) {
      // After a short breath the old note can still dominate the 8192-sample window.
      // Delay a repeat of that note until the window contains fresh audio.
      if (this.midi === null && input.midi === this.endedMidi &&
          now - this.endedAt < 1000 * this.analyser.fftSize / this.audio.sampleRate) return;
      const phase = this.midi === null ? 'start' : this.midi === input.midi ? 'hold' : 'change';
      this.lastAccepted = now;
      this.midi = input.midi;
      this.onNote(phase, input);
    } else if (this.midi !== null) {
      // Allow one or two inconclusive spectral windows while fingers move.
      // Real silence or a clearly rejected chromatic note ends the hold.
      if (loud && now - this.lastAccepted <= 180 && (!result || ['pending', 'pitch', 'ambiguous'].includes(result.reason))) return;
      this.endedMidi = this.midi;
      this.endedAt = now;
      this.midi = null;
      this.onNote('end', null);
    }
  }
}
