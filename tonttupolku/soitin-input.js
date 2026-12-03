'use strict';

const inputCents = (hz, reference) => 1200 * Math.log2(hz / reference);
const concertHz = (midi, reference = 440) => reference * 2 ** ((midi - 69) / 12);
const tuningNames = ['c','cis','d','es','e','f','fis','g','gis','a','b','h'];

function tuningNote(hz) {
  const midi = Huilumoottori.pitchMidi(hz);
  const octave = Math.floor(midi / 12) - 4;
  const name = tuningNames[midi % 12];
  const label = octave < 0 ? name.toUpperCase() : name + (['','¹','²','³','⁴'][octave] || '');
  return {midi, label, hz: concertHz(midi)};
}

class TuningLearner{
  constructor(limit){
    this.limit=limit;
    this.samples=[];
    this.note=null;
    this.referenceA=null;
    this.quietAt=null;
  }
  read(now,loud,hz){
    if(this.referenceA!==null){
      if(loud)this.quietAt=null;
      else if(this.quietAt===null)this.quietAt=now;
      return this.quietAt!==null&&now-this.quietAt>=200?'done':'release';
    }
    const note=Number.isFinite(hz) ? tuningNote(hz) : null;
    if(!loud||!note){
      this.samples=[];this.note=null;
      return loud?'weak':'ready';
    }
    const samples=this.samples;
    if(note.midi!==this.note?.midi||(samples.length&&now-samples.at(-1).time>240))samples.length=0;
    this.note=note;
    const delta=inputCents(hz,note.hz);
    samples.push({time:now,delta});
    while(now-samples[0].time>640)samples.shift();
    const offsets=samples.map(s=>s.delta);
    const sorted=[...offsets].sort((a,b)=>a-b), mid=Math.floor(sorted.length/2);
    const center=sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
    if(Math.abs(center)>this.limit+1e-8)return 'outside';
    if(samples.length<5||now-samples[0].time<440)return 'hold';
    // A brief attack fluctuation may fall outside the steady part of a breath.
    const stable=offsets.filter(value=>Math.abs(value-center)<=6).length;
    if(stable<Math.ceil(.8*samples.length))return 'unsteady';
    this.referenceA=440*2**(Math.max(-this.limit,Math.min(this.limit,center))/1200);
    return 'learned';
  }
}

class SoitinInput {
  constructor() {
    this.fluteProfile = true;
    this.referenceA = 440;
    this.cents = this.midi = null;
    this.controller = null;
    this.tuningAid = false;
    this.legatoAid = true;
    this.models = new Map(Huilumoottori.getDefaultProfiles().map(p => [p.note, p.midi]));
    this.trained = new Set(this.models.values());
    try {
      const current = localStorage.getItem('tonttupolku.huilumoottori.v1');
      const previous = current ?? localStorage.getItem('tonttupolku.primo.v1');
      const saved = JSON.parse(previous);
      this.tuningAid = saved?.tuningAid === true;
      this.legatoAid = saved?.legatoAid !== false;
    } catch {}
  }
  saveOptions() {
    try {
      localStorage.setItem('tonttupolku.huilumoottori.v1', JSON.stringify({tuningAid: this.tuningAid, legatoAid: this.legatoAid}));
    } catch {}
  }
  validReference(hz) {
    return Number.isFinite(hz) && hz > 0 && Math.abs(inputCents(hz, 440)) <= 35.000001;
  }
  stop() {
    const controller = this.controller;
    this.controller = null;
    clearTimeout(this.timeout);
    this.learner = null;
    this.lastAccepted = -Infinity;
    this.cents = this.midi = null;
    controller?.stop();
  }
  async start() {
    this.stop();
    const controller = new Huilumoottori.Suukappaleohjaus({legatoAid:this.legatoAid});
    this.controller = controller;
    let listening = false;
    controller.addEventListener('state', ({detail}) => {
      if (this.controller !== controller) return;
      if (detail.state === 'calibrating') {
        this.onNoise();
        this.timeout = setTimeout(() => this.onError('Pohjakohinan mittaus keskeytyi. Tarkista mikrofoni.'), 8000);
      } else if (detail.state === 'listening') {
        clearTimeout(this.timeout);
        listening = true;
        this.onReady();
      } else if (detail.state === 'stopped' && listening) {
        this.onError(detail.message);
      }
    });
    controller.addEventListener('frame', ({detail}) => {
      if (this.controller === controller) this.read(detail);
    });
    try {
      await controller.start();
    } catch (error) {
      if (this.controller !== controller) return;
      const messages = {
        NotAllowedError: 'Salli mikrofonin käyttö tai valitse näppäimet ja kosketus.',
        NotFoundError: 'Mikrofonia ei löytynyt. Tarkista äänitulo.',
        AbortError: 'Mikrofoniyhteys keskeytyi. Aloita uudelleen.'
      };
      this.onError(messages[error.name] || error.message);
    }
  }
  learn() {
    this.learner = new TuningLearner(35);
    this.timeout = setTimeout(() => this.onError('Viritystä ei saatu mitattua. Aloita uudelleen.'), 30000);
  }
  read({hz, model, db, thresholdDb}) {
    const now = performance.now();
    const loud = db > thresholdDb;
    if (this.learner) {
      const learner = this.learner;
      const state = learner.read(now, loud, hz);
      if (state === 'done') {
        clearTimeout(this.timeout);
        this.learner = null;
      }
      this.onTuning(state, learner);
      return;
    }
    const pitched = loud && Number.isFinite(hz) && hz > 0;
    const relativeMidi = pitched ? Huilumoottori.pitchMidi(hz * 440 / this.referenceA) : null;
    this.cents = pitched ? inputCents(hz, concertHz(relativeMidi, this.referenceA)) : null;
    const accepted = !this.fluteProfile || this.models.has(model);
    let note = null;
    if (pitched && accepted) {
      // Huilulla vaaditaan moottorin tunnistama huilumalli. Muilla soittimilla
      // käytetään saman moottorin mittaamaa soivaa sävelkorkeutta.
      if (!this.fluteProfile) note = relativeMidi;
      else if (this.referenceA === 440) note = this.models.get(model);
      else if (this.trained.has(relativeMidi)) note = relativeMidi;
    }
    if (pitched && accepted && this.tuningAid && this.midi !== null &&
        Math.abs(inputCents(hz, concertHz(this.midi, this.referenceA))) <= 60) {
      note = this.midi;
    }
    if (note === null) {
      // Salli lyhyt epäselvä hetki sormien vaihtuessa. Hiljaisuus päättää pidon heti.
      if (loud && !pitched && now - this.lastAccepted <= 180) return;
      if (this.midi !== null) {
        this.midi = null;
        this.onNote('end', null);
      }
      return;
    }
    this.lastAccepted = now;
    const phase = this.midi === null ? 'start' : this.midi === note ? 'hold' : 'change';
    this.midi = note;
    this.onNote(phase, {midi: note});
  }
}
