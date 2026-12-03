/* Huilumoottori · avoin suukappale ja 13 koulutettua huilun säveltä
 *
 * Lataa huilumoottori.js sivulle tavallisella script-tagilla.
 * const tunnistin = new Huilumoottori.Suukappaleohjaus();
 * tunnistin.addEventListener('command', ({detail}) => console.log(detail.model, detail.hz));
 * Kutsu tunnistin.start() painikkeesta ja tunnistin.stop() kuuntelun lopussa.
 * detail.model on 'headjoint' tai sävelen nimi, esimerkiksi 'fis¹'.
 * frame-tapahtuma kertoo myös äänen päättymisen (detail.accepted on false).
 * Anna {profiles: []}, jos haluat käyttöön pelkän suukappaletunnistuksen.
 */
(function installHuilumoottori() {
'use strict';

const NOTES = [
  ['e¹',64], ['f¹',65], ['fis¹',66], ['g¹',67], ['gis¹',68], ['a¹',69], ['b¹',70],
  ['h¹',71], ['c²',72], ['d²',74], ['es²',75], ['e²',76], ['f²',77]
].map(([name,midi]) => Object.freeze({name,midi,hz:440*2**((midi-69)/12)}));
Object.freeze(NOTES);
const noteByMidi = new Map(NOTES.map(n=>[n.midi,n]));
const PROFILE_SCHEMA = 'huilu-savel/1';
const SET_SCHEMA = 'huilu-savelkokoelma/1';
const pitchMidi = hz => Math.round(69 + 12*Math.log2(hz/440));
const centOffset = (hz,note) => 1200*Math.log2(hz/note.hz);

function readProfile(p) {
  const legacy=p?.schema==='huilu-h1/1';
  const note=noteByMidi.get(legacy ? 71 : p?.midi);
  if (!note || (!legacy && p.schema!==PROFILE_SCHEMA) || p.note!==note.name ||
      p.a4Hz!==440 || p.breathCount!==1 ||
      !Number.isFinite(p.f0Hz) || pitchMidi(p.f0Hz)!==note.midi ||
      !Array.isArray(p.harmonics) || p.harmonics.length!==8 ||
      !p.harmonics.every(v=>Number.isFinite(v) && v>=0 && v<=1) ||
      Math.abs(p.harmonics.reduce((sum,v)=>sum+v,0)-1)>=.01) {
    throw new Error('Tiedostossa on virheellinen sävelmalli.');
  }
  return {schema:PROFILE_SCHEMA,note:note.name,midi:note.midi,a4Hz:440,f0Hz:p.f0Hz,
    breathCount:1,harmonics:[...p.harmonics],
    ...(Number.isFinite(p.durationMs)&&p.durationMs>=0?{durationMs:p.durationMs}:{}),
    ...(Number.isInteger(p.frames)&&p.frames>0?{frames:p.frames}:{})};
}

function readCollection(data) {
  if(data?.schema!==SET_SCHEMA)return [readProfile(data)];
  if(!Array.isArray(data.profiles)||!data.profiles.length)
    throw new Error('Tiedostosta ei löytynyt sopivaa sävelkokoelmaa.');
  // Muista sovellusversioista tuodaan tämän version sävelvalikoimaan kuuluvat mallit.
  const relevant=data.profiles.filter(p=>p?.schema!==PROFILE_SCHEMA || !Number.isInteger(p.midi) || noteByMidi.has(p.midi));
  if(!relevant.length)throw new Error('Kokoelmassa ei ole tämän version 13 sävelen malleja.');
  const cleaned=relevant.map(readProfile);
  if(new Set(cleaned.map(p=>p.midi)).size!==cleaned.length)
    throw new Error('Tiedostossa on sama sävel kahdesti.');
  return cleaned;
}

const defaultCollection = {
  "schema": "huilu-savelkokoelma/1",
  "profiles": [
    {
      "schema": "huilu-savel/1",
      "note": "e¹",
      "midi": 64,
      "a4Hz": 440,
      "f0Hz": 329.637089882257,
      "breathCount": 1,
      "durationMs": 3168,
      "frames": 67,
      "harmonics": [
        0.4916607232672726,
        0.19949588685770248,
        0.10636001059595082,
        0.11888780858951249,
        0.026023733922367103,
        0.03927595753513504,
        0.013609319683072682,
        0.0046865595489867405
      ]
    },
    {
      "schema": "huilu-savel/1",
      "note": "f¹",
      "midi": 65,
      "a4Hz": 440,
      "f0Hz": 348.58903679079276,
      "breathCount": 1,
      "durationMs": 2687,
      "frames": 57,
      "harmonics": [
        0.5217890635184381,
        0.17529958525120656,
        0.14286732953122258,
        0.10565536836276467,
        0.023032450678534138,
        0.025544133254333377,
        0.0034387966573106096,
        0.002373272746190257
      ]
    },
    {
      "schema": "huilu-savel/1",
      "note": "fis¹",
      "midi": 66,
      "a4Hz": 440,
      "f0Hz": 369.70588731152446,
      "breathCount": 1,
      "durationMs": 3024,
      "frames": 64,
      "harmonics": [
        0.5649054341424351,
        0.11588284173967633,
        0.16929583110305918,
        0.12295496952837669,
        0.006942671349782761,
        0.00663905268420245,
        0.009668706092027864,
        0.0037104933604397454
      ]
    },
    {
      "schema": "huilu-savel/1",
      "note": "g¹",
      "midi": 67,
      "a4Hz": 440,
      "f0Hz": 391.16400149765457,
      "breathCount": 1,
      "durationMs": 2736,
      "frames": 58,
      "harmonics": [
        0.6453154089393827,
        0.048483151598828114,
        0.1898731837860928,
        0.058167505542449614,
        0.022773828690824036,
        0.021294712198413022,
        0.010883046105628354,
        0.003209163138381538
      ]
    },
    {
      "schema": "huilu-savel/1",
      "note": "gis¹",
      "midi": 68,
      "a4Hz": 440,
      "f0Hz": 415.054114928167,
      "breathCount": 1,
      "durationMs": 2688,
      "frames": 57,
      "harmonics": [
        0.6285265997920989,
        0.07107017819377527,
        0.20103763840285746,
        0.05500074508071391,
        0.025854886008355654,
        0.011927905428223988,
        0.0029007585934467187,
        0.003681288500528017
      ]
    },
    {
      "schema": "huilu-savel/1",
      "note": "a¹",
      "midi": 69,
      "a4Hz": 440,
      "f0Hz": 439.79860881841114,
      "breathCount": 1,
      "durationMs": 2448,
      "frames": 52,
      "harmonics": [
        0.6641259834825501,
        0.047669386970040195,
        0.23452015521013553,
        0.014120418289279433,
        0.02999874464776906,
        0.005088042109389849,
        0.002793766326883666,
        0.0016835029639521459
      ]
    },
    {
      "schema": "huilu-savel/1",
      "note": "b¹",
      "midi": 70,
      "a4Hz": 440,
      "f0Hz": 466.55618215881793,
      "breathCount": 1,
      "durationMs": 2159,
      "frames": 46,
      "harmonics": [
        0.5640750247667584,
        0.08828958207142552,
        0.28905858491133246,
        0.024246948745935987,
        0.019088541347384417,
        0.010542560289182346,
        0.0009320255869078645,
        0.003766732281073186
      ]
    },
    {
      "schema": "huilu-savel/1",
      "note": "h¹",
      "midi": 71,
      "a4Hz": 440,
      "f0Hz": 493.4321916486421,
      "breathCount": 1,
      "durationMs": 2496,
      "frames": 53,
      "harmonics": [
        0.6855840080796511,
        0.03460593753269149,
        0.20865477391968965,
        0.045587746058468964,
        0.007627457100212294,
        0.007577437493985509,
        0.004338189316347309,
        0.006024450498953281
      ]
    },
    {
      "schema": "huilu-savel/1",
      "note": "c²",
      "midi": 72,
      "a4Hz": 440,
      "f0Hz": 522.9011578050131,
      "breathCount": 1,
      "durationMs": 2689,
      "frames": 57,
      "harmonics": [
        0.7103254656686026,
        0.10606359410826144,
        0.1319432543691569,
        0.024981804458153553,
        0.01297909252678711,
        0.007787986645574056,
        0.0028552927863178443,
        0.0030635094371463346
      ]
    },
    {
      "schema": "huilu-savel/1",
      "note": "d²",
      "midi": 74,
      "a4Hz": 440,
      "f0Hz": 587.3487731377518,
      "breathCount": 1,
      "durationMs": 2785,
      "frames": 59,
      "harmonics": [
        0.6514755796434101,
        0.2267362141540925,
        0.07613744511023106,
        0.013227169257134914,
        0.018294433570964382,
        0.00437859530835105,
        0.007032618773670128,
        0.0027179441821459523
      ]
    },
    {
      "schema": "huilu-savel/1",
      "note": "es²",
      "midi": 75,
      "a4Hz": 440,
      "f0Hz": 621.4068149585245,
      "breathCount": 1,
      "durationMs": 2738,
      "frames": 58,
      "harmonics": [
        0.42338734381288406,
        0.3444441541944099,
        0.16984624541812907,
        0.033537567154074,
        0.007653967823584519,
        0.011762392060577567,
        0.005358397707838848,
        0.004009931828502142
      ]
    },
    {
      "schema": "huilu-savel/1",
      "note": "e²",
      "midi": 76,
      "a4Hz": 440,
      "f0Hz": 658.5438569014557,
      "breathCount": 1,
      "durationMs": 2640,
      "frames": 56,
      "harmonics": [
        0.622834832276281,
        0.16751122880139643,
        0.16433721037772386,
        0.017283858039376106,
        0.012696164410675398,
        0.008618331013133843,
        0.0033639512768219057,
        0.003354423804591189
      ]
    },
    {
      "schema": "huilu-savel/1",
      "note": "f²",
      "midi": 77,
      "a4Hz": 440,
      "f0Hz": 697.7839017956359,
      "breathCount": 1,
      "durationMs": 2399,
      "frames": 51,
      "harmonics": [
        0.7285205014819599,
        0.16150875927280775,
        0.0887628804961631,
        0.007158392565849433,
        0.006326531253786387,
        0.0027556590146769655,
        0.0021268722999800856,
        0.002840403614776763
      ]
    }
  ]
};

function getDefaultProfiles() {
  return readCollection(defaultCollection);
}

const DEFAULT_CONTROL_F0=837.8248546223447;
const FRAME_MS=16;
const MIC_CAL_WARMUP_MS=250;
const MIC_CAL_MEASURE_MS=1500;
const MIC_CAL_MARGIN_DB=10;
const SINGLE_REARM_SILENCE_MS=300;
const HS_ANALYSIS_INTERVAL_MS=80;
const HS_MIN_F0=80;
const HS_MAX_F0=2200;
const HS_MAX_HARMONIC_HZ=8000;
const HS_MAX_HARMONICS=8;
const HS_PEAK_GATE_DB=-56;
function median(a){
  if(!a.length)return 0;
  const b=[...a].sort((x,y)=>x-y),m=b.length>>1;
  return b.length%2?b[m]:(b[m-1]+b[m])/2;
}
function clamp(x,min,max){return Math.max(min,Math.min(max,x))}
function rmsDb(buf){
  let s=0;
  for(let i=0;i<buf.length;i++){const v=buf[i];s+=v*v}
  const rms=Math.sqrt(s/buf.length)||1e-12;
  return {rms,db:20*Math.log10(rms)};
}
function midiFromFrequency(freq){return Math.round(69+12*Math.log2(freq/440))}
function harmonicSpectrumFromAnalyser(freqData,sampleRate){
  const mags=new Float64Array(freqData.length);
  let maxMag=1e-18;
  for(let k=0;k<freqData.length;k++){
    const db=Number.isFinite(freqData[k])?freqData[k]:-120;
    const mag=Math.pow(10,db/20);
    mags[k]=mag;
    if(mag>maxMag)maxMag=mag;
  }
  return {mags,binHz:(sampleRate/2)/freqData.length,maxMag};
}
function hsRefinePeak(mags,k,binHz){
  if(k<=0||k>=mags.length-1)return {hz:k*binHz};
  const y1=Math.log(Math.max(mags[k-1],1e-18));
  const y2=Math.log(Math.max(mags[k],1e-18));
  const y3=Math.log(Math.max(mags[k+1],1e-18));
  const denom=y1-2*y2+y3;
  let delta=0;
  if(Math.abs(denom)>1e-12){
    delta=.5*(y1-y3)/denom;
    delta=clamp(delta,-.5,.5);
  }
  return {hz:(k+delta)*binHz};
}
function hsCollectPeaks(spectrum){
  const mags=spectrum.mags;
  const minBin=Math.max(2,Math.floor(80/spectrum.binHz));
  const maxBin=Math.min(mags.length-3,Math.ceil(HS_MAX_HARMONIC_HZ/spectrum.binHz));
  const out=[];
  for(let k=minBin;k<=maxBin;k++){
    const m=mags[k];
    if(!(m>mags[k-1]&&m>=mags[k+1]))continue;
    const relDb=20*Math.log10(Math.max(m/spectrum.maxMag,1e-12));
    if(relDb<HS_PEAK_GATE_DB)continue;
    const refined=hsRefinePeak(mags,k,spectrum.binHz);
    out.push({hz:refined.hz,mag:m,relDb});
  }
  return out.sort((a,b)=>b.mag-a.mag).slice(0,100);
}
function hsBuildSubharmonicCandidates(peaks){
  const raw=[];
  for(const p of peaks){
    for(let h=1;h<=HS_MAX_HARMONICS;h++){
      const f0=p.hz/h;
      if(f0>=HS_MIN_F0&&f0<=HS_MAX_F0)raw.push({hz:f0,vote:p.mag/Math.pow(h,.72)});
    }
  }
  raw.sort((a,b)=>a.hz-b.hz);
  const merged=[];
  for(const c of raw){
    const prev=merged[merged.length-1];
    if(prev){
      const cents=Math.abs(1200*Math.log2(c.hz/prev.hz));
      if(cents<22){
        const total=prev.weight+c.vote;
        prev.hz=(prev.hz*prev.weight+c.hz*c.vote)/total;
        prev.weight=total;
        continue;
      }
    }
    merged.push({hz:c.hz,weight:c.vote});
  }
  return merged;
}
function hsFindPeakNear(spectrum,targetHz,centsTolerance){
  const ratio=Math.pow(2,centsTolerance/1200);
  const loHz=targetHz/ratio,hiHz=targetHz*ratio;
  const lo=Math.max(2,Math.floor(loHz/spectrum.binHz));
  const hi=Math.min(spectrum.mags.length-3,Math.ceil(hiHz/spectrum.binHz));
  let bestK=-1,bestMag=0;
  for(let k=lo;k<=hi;k++){
    if(spectrum.mags[k]>bestMag&&spectrum.mags[k]>=spectrum.mags[k-1]&&spectrum.mags[k]>=spectrum.mags[k+1]){
      bestMag=spectrum.mags[k];bestK=k;
    }
  }
  if(bestK<0)return null;
  const refined=hsRefinePeak(spectrum.mags,bestK,spectrum.binHz);
  return {hz:refined.hz,mag:bestMag,cents:1200*Math.log2(refined.hz/targetHz)};
}
function hsEvaluateCandidate(f0,spectrum){
  let score=0,possible=0,matches=0,refineNum=0,refineDen=0;
  for(let h=1;h<=HS_MAX_HARMONICS;h++){
    const target=f0*h;
    if(target>HS_MAX_HARMONIC_HZ)break;
    const w=1/Math.pow(h,.78);
    possible+=w;
    const peak=hsFindPeakNear(spectrum,target,32);
    if(!peak)continue;
    const relDb=20*Math.log10(Math.max(peak.mag/spectrum.maxMag,1e-12));
    if(relDb<HS_PEAK_GATE_DB)continue;
    const closeness=Math.max(0,1-Math.abs(peak.cents)/32);
    const amp=Math.sqrt(peak.mag/spectrum.maxMag);
    score+=w*amp*(.55+.45*closeness);
    matches++;
    refineNum+=(peak.hz/h)*peak.mag*w;
    refineDen+=peak.mag*w;
  }
  const refinedHz=refineDen>0?refineNum/refineDen:f0;
  const rawSupport=possible>0?score/possible:0;
  const matchFactor=Math.min(1,matches/5);
  const support=clamp(rawSupport*(.65+.35*matchFactor),0,1);
  return {hz:refinedHz,score:support,support,matches};
}
function hsChooseBestCandidate(candidates,spectrum){
  let best=null;
  for(const c of candidates){
    const e=hsEvaluateCandidate(c.hz,spectrum);
    if(!best||e.score>best.score)best=e;
  }
  if(!best||best.matches<2||best.support<.10)return null;
  return best;
}
function analyzeHarmonicControl(freqData,sampleRate){
  const spectrum=harmonicSpectrumFromAnalyser(freqData,sampleRate);
  if(!spectrum)return null;
  const peaks=hsCollectPeaks(spectrum);
  if(peaks.length<2)return null;
  const candidates=hsBuildSubharmonicCandidates(peaks);
  const best=hsChooseBestCandidate(candidates,spectrum);
  if(!best||!Number.isFinite(best.hz))return null;
  return {
    hz:best.hz,
    midi:midiFromFrequency(best.hz),
    support:best.support,
    matches:best.matches
  };
}
const targetMidi = midiFromFrequency(DEFAULT_CONTROL_F0);
function isAcceptedOpenHeadjoint(analysis) {
  return !!analysis && (analysis.midi === targetMidi || analysis.midi === targetMidi + 1);
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const cancelled = () => new DOMException('Kuuntelu keskeytettiin.', 'AbortError');

function checkSession(session) {
  if (session.closed) throw cancelled();
}

async function openMicrophone(s) {
  const devices = navigator.mediaDevices;
  if (!devices?.getUserMedia) throw new Error('Avaa sivu HTTPS-osoitteessa tai localhostissa ja salli mikrofonin käyttö.');
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) throw new Error('Selain ei tue Web Audio -äänenkäsittelyä.');
  const ctx = s.ctx = new Context();
  const audio = {echoCancellation: false, noiseSuppression: false, autoGainControl: false};
  if (devices.getSupportedConstraints?.().voiceIsolation) audio.voiceIsolation = false;
  const ready = ctx.state === 'running' ? Promise.resolve() : ctx.resume();
  const capture = devices.getUserMedia({audio}).then(stream => {
    if (s.closed) {
      stream.getTracks().forEach(track => track.stop());
      throw cancelled();
    }
    s.stream = stream;
    for (const track of stream.getAudioTracks()) track.addEventListener('ended', s.onEnd);
  });
  await Promise.all([ready, capture]);
  checkSession(s);
  s.source = ctx.createMediaStreamSource(s.stream);
  s.analyser = ctx.createAnalyser();
  s.analyser.fftSize = 8192;
  s.analyser.smoothingTimeConstant = .08;
  s.analyser.minDecibels = -110;
  s.analyser.maxDecibels = -10;
  s.source.connect(s.analyser);
  s.wave = new Float32Array(s.analyser.fftSize);
  s.spectrum = new Float32Array(s.analyser.frequencyBinCount);
}

function readDb(s) {
  s.analyser.getFloatTimeDomainData(s.wave);
  return rmsDb(s.wave).db;
}

async function calibrate(s) {
  s.status('calibrating', 'Kuunnellaan huoneen pohjakohinaa. Ole hetki soittamatta.');
  const samples = [];
  for (const [collect, duration] of [[false, MIC_CAL_WARMUP_MS], [true, MIC_CAL_MEASURE_MS]]) {
    const start = performance.now();
    while (performance.now() - start < duration) {
      checkSession(s);
      const db = readDb(s);
      if (collect && Number.isFinite(db)) samples.push(db);
      await sleep(33);
    }
  }
  checkSession(s);
  s.threshold = samples.length ? clamp(Math.round(median(samples) + MIC_CAL_MARGIN_DB), -70, -20) : -70;
}

// Tarkista puhalluksen alku ja loppu tuoreesta äänestä. Pitkä spektri
// säilyttää erottelukykynsä suhisevissa ja yläsävelrikkaissa äänissä.
// Yksi määräaika koko vaihdolle. Vain ehdokassävelen oma vakausaika
// alkaa alusta, jos sormituksen aikana tulee toinen ehdokas.
class LegatoTransition {
  constructor() {
    this.active = null;
    this.since = null;
    this.candidate = null;
    this.candidateAt = 0;
  }
  filter(frame, now) {
    const key = frame.model ?? (frame.hz ? midiFromFrequency(frame.hz) : null);
    if (this.active !== null && key !== this.active) {
      if (this.since === null) this.since = now;
      if (key !== this.candidate) {
        this.candidate = key;
        this.candidateAt = now;
      }
      const stable = key !== null && now - this.candidateAt >= 55;
      if (!stable && now - this.since < 150) return null;
    }
    this.active = key;
    this.since = null;
    this.candidate = null;
    return frame;
  }
}

function sampleHeadjoint(s, now, loud) {
  const rate = s.ctx.sampleRate;
  const tail = s.wave.subarray(-Math.ceil(rate * .018));
  loud = loud && rmsDb(tail).db > s.threshold;
  if (!loud) {
    if (s.quietSince === null) s.quietSince = now;
    if (now - s.quietSince < 48 && s.legato?.active == null) return null;
    s.attackAt = null;
    s.conflictSince = null;
    s.lastAnalysis = 0;
    if (now - s.lastLoud >= SINGLE_REARM_SILENCE_MS) s.locked = false;
    return {accepted: false, hz: null, db:rmsDb(tail).db};
  }
  s.quietSince = null;
  if (s.attackAt === null) s.attackAt = now;
  s.lastLoud = now;
  if (now - s.attackAt < 26) return null;
  if (now - s.lastAnalysis < HS_ANALYSIS_INTERVAL_MS) return null;
  s.lastAnalysis = now;
  s.analyser.getFloatFrequencyData(s.spectrum);
  const analysis = analyzeHarmonicControl(s.spectrum, s.ctx.sampleRate);
  // Älä julkaise edellistä säveltä, kun tuore jaksollinen ääni kertoo
  // jo toisesta sävelestä. Epävarma lyhyt ikkuna ei syrjäytä spektriä.
  const recent = s.wave.subarray(-Math.min(2048, Math.ceil(rate * .032)));
  const recentHz = yinHz(recent, rate, s.pitchWork);
  const mismatch = recentHz && analysis && midiFromFrequency(recentHz) !== analysis.midi;
  const unsettled = mismatch || (!analysis && now - s.lastInput < 120);
  if (unsettled) {
    if (s.conflictSince === null) s.conflictSince = now;
    if (now - s.conflictSince < 120) {
      s.lastAnalysis = now - HS_ANALYSIS_INTERVAL_MS + 24;
      if (s.legato?.active != null) return {accepted:false, hz:null};
      return null;
    }
  } else s.conflictSince = null;
  const model = isAcceptedOpenHeadjoint(analysis) ? 'headjoint'
    : s.models.get(analysis?.midi) ?? null;
  const accepted = model !== null;
  return {accepted, model, hz: analysis?.hz ?? null};
}

function publishNote(s, now, result) {
  const {accepted, model, hz} = result;
  if (accepted) {
    s.lastInput = now;
    if (!s.locked || s.lastModel !== model) {
      s.locked = true;
      s.lastModel = model;
      s.emit('command', {action: 'TOGGLE', model, hz});
    }
  } else if (now - s.lastInput >= SINGLE_REARM_SILENCE_MS) {
    s.locked = false;
  }
}

function processFrame(s) {
  if (s.closed) return;
  const now = performance.now(), db = readDb(s);
  const loud = db > s.threshold;
  if (s.measure) {
    if (now - s.lastAnalysis < 40) return;
    s.lastAnalysis = now;
    if (loud) s.analyser.getFloatFrequencyData(s.spectrum);
    s.measure({now, loud, wave:s.wave, spectrum:s.spectrum, sampleRate:s.ctx.sampleRate});
    return;
  }
  const raw = sampleHeadjoint(s, now, loud);
  if (!raw) return;
  const result = s.legato ? s.legato.filter(raw, now) : raw;
  if (!result) {
    s.lastAnalysis = Math.min(s.lastAnalysis, now - HS_ANALYSIS_INTERVAL_MS + 24);
    return;
  }
  if (result.hz != null || result.model !== undefined) publishNote(s, now, result);
  if (result && (s.lastAccepted !== result.accepted || s.displayModel !== result.model || now - s.lastDisplay >= HS_ANALYSIS_INTERVAL_MS)) {
    s.lastAccepted = result.accepted;
    s.displayModel = result.model;
    s.lastDisplay = now;
    s.emit('frame', {db, ...result, thresholdDb: s.threshold});
  }
}

class Suukappaleohjaus extends EventTarget {
  constructor({measure = null, profiles = getDefaultProfiles(), legatoAid = false} = {}) {
    super();
    this._measure = measure;
    this._legatoAid = legatoAid;
    this._models = new Map(profiles.map(p => [midiFromFrequency(p.f0Hz), p.note]));
    this._session = null;
  }

  async start() {
    if (this._session) throw new Error('Mikrofoni on jo käytössä. Pysäytä kuuntelu ensin.');
    const s = {
      legato:this._legatoAid ? new LegatoTransition() : null,
      quietSince:null, attackAt:null, conflictSince:null, pitchWork:{},
      measure:this._measure, models:this._models, lastModel:null, closed: false, locked: false, lastAnalysis: 0, lastLoud: 0,
      lastInput: -Infinity, lastDisplay: -Infinity
    };
    this._session = s;
    s.emit = (type, detail) => {
      if (!s.closed) this.dispatchEvent(new CustomEvent(type, {detail}));
    };
    s.status = (state, message) => s.emit('state', {state, message});
    s.onEnd = () => { if (!s.closed) this.stop('Mikrofoniyhteys päättyi.'); };
    try {
      s.status('opening', 'Avataan mikrofonia…');
      checkSession(s);
      await openMicrophone(s);
      await calibrate(s);
      checkSession(s);
      s.timer = setInterval(() => processFrame(s), FRAME_MS);
      s.status('listening', 'Puhalla avoimeen suukappaleeseen.');
    } catch (error) {
      if (s.closed) throw cancelled();
      this.stop();
      throw error;
    }
  }

  stop(message = 'Kuuntelu pysäytetty.') {
    const s = this._session;
    if (!s) return;
    s.closed = true;
    this._session = null;
    clearInterval(s.timer);
    s.source?.disconnect();
    s.analyser?.disconnect();
    for (const track of s.stream?.getTracks() ?? []) {
      track.removeEventListener('ended', s.onEnd);
      track.stop();
    }
    if (s.ctx && s.ctx.state !== 'closed') s.ctx.close().catch(() => {});
    this.dispatchEvent(new CustomEvent('state', {detail: {state: 'stopped', message}}));
  }
}

function medianOf(values) {
  const sorted = [...values].sort((a,b) => a-b), i = Math.floor(sorted.length/2);
  return sorted.length % 2 ? sorted[i] : (sorted[i-1]+sorted[i])/2;
}

// Sama YIN-periaate kuin alkuperäisessä puhallusnäytteen mittauksessa.
function yinHz(wave, sampleRate, work) {
  const n = Math.min(4096, wave.length);
  const minLag = Math.max(2, Math.floor(sampleRate/1300));
  const maxLag = Math.min(Math.floor(sampleRate/75), Math.floor(n/2));
  if (!work.diff || work.diff.length <= maxLag) {
    work.diff = new Float32Array(maxLag+1);
    work.norm = new Float32Array(maxLag+1);
  }
  const d=work.diff, cmnd=work.norm;
  let sumDiff=0;
  cmnd[0]=1;
  for (let lag=1;lag<=maxLag;lag++) {
    let v=0;
    for (let i=0;i<n-lag;i++) { const dx=wave[i]-wave[i+lag]; v+=dx*dx; }
    d[lag]=v; sumDiff+=d[lag]; cmnd[lag]=sumDiff>0 ? d[lag]*lag/sumDiff : 1;
  }
  for (let lag=minLag;lag<=maxLag;lag++) {
    if (cmnd[lag]>=.13) continue;
    while (lag<maxLag && cmnd[lag+1]<cmnd[lag]) lag++;
    const l=cmnd[Math.max(minLag,lag-1)], c=cmnd[lag], r=cmnd[Math.min(maxLag,lag+1)];
    const denom=2*c-r-l, best=denom ? lag+(r-l)/(2*denom) : lag;
    const hz=sampleRate/best;
    return hz>=75 && hz<=1300 ? hz : null;
  }
  return null;
}

function readHarmonics(hz, bins, sampleRate) {
  const binHz=sampleRate/(2*bins.length), radius=Math.max(1,Math.round(12/binHz));
  const levels=Array.from({length:8},(_,idx)=>{
    const target=hz*(idx+1);
    if(target>=sampleRate/2) return 0;
    const center=Math.round(target/binHz);
    let strongest=-Infinity;
    for(let i=Math.max(1,center-radius);i<=Math.min(bins.length-1,center+radius);i++){
      strongest=Math.max(strongest,bins[i]);
    }
    return 10**(strongest/20);
  });
  const sum=levels.reduce((a,b)=>a+b,0);
  return sum>0 ? levels.map(v=>v/sum) : null;
}

class NoteSampleSession {
  constructor(note) {
    this.note=note;
    this.warmups=0;
    this.breath=null;
    this.done=false;
    this.work={};
  }
  read({now, loud, wave, spectrum, sampleRate}) {
    const hz=loud?yinHz(wave,sampleRate,this.work):null;
    const fingerprint=hz && this.warmups===3 ? readHarmonics(hz,spectrum,sampleRate) : null;
    return this.update(now,hz,fingerprint,loud);
  }
  update(now,hz,fingerprint,loud) {
    if(this.done)return null;
    let message=null, profile=null;
    if(hz!==null) {
      if(!this.breath) {
        this.breath={start:now,last:now,quietSince:null,frames:0,pitches:[],sums:Array(8).fill(0),spectra:0};
        message=this.warmups===3 ? 'Näyte käynnissä. Pidä '+this.note.name+' hetki ja lopeta puhallus.' : 'Hae virettä mittarilla. Lopeta puhallus, kun olet valmis.';
      }
      const b=this.breath;
      b.last=now; b.quietSince=null; b.frames++;
      if(this.warmups===3) {
        b.pitches.push(hz);
        if(fingerprint) {
          fingerprint.forEach((v,i)=>{b.sums[i]+=v;});
          b.spectra++;
        }
      }
    } else if(this.breath) {
      if(loud)this.breath.quietSince=null;
      else if(this.breath.quietSince===null)this.breath.quietSince=now;
    }
    if(this.breath?.quietSince!=null && now-this.breath.quietSince>=300) {
      const b=this.breath;
      this.breath=null;
      if(b.frames<4 || b.last-b.start<150) {
        message='Puhallus jäi lyhyeksi. Toista tämä vaihe.';
      } else if(this.warmups<3) {
        this.warmups++;
        message=this.warmups===3 ? 'Seuraava puhallus on näyte. Soita yksi tasainen '+this.note.name+'.'
          : 'Soita virityspuhallus '+(this.warmups+1)+'/3.';
      } else {
        const f0Hz=medianOf(b.pitches);
        const inNote=b.pitches.filter(p=>pitchMidi(p)===this.note.midi).length;
        if(pitchMidi(f0Hz)!==this.note.midi || inNote<=b.frames/2 || !b.spectra) {
          message='Tässä puhalluksessa tavoitesävel '+this.note.name+' ei erottunut riittävästi. Toista neljäs puhallus.';
        } else {
          profile={schema:PROFILE_SCHEMA,note:this.note.name,midi:this.note.midi,a4Hz:440,f0Hz,breathCount:1,
            durationMs:Math.round(b.last-b.start),frames:b.frames,
            harmonics:b.sums.map(v=>v/b.spectra)};
          this.done=true;
          message='Neljäs puhallus tallennettu.';
        }
      }
    }
    return {hz,warmups:this.warmups,sounding:!!this.breath,message,profile};
  }
}


// Oppilaan tiedostoon pakataan myös tämä moottoriversio, jotta sen voi avata yksinään.
function getInlineSource() {
  return '(' + installHuilumoottori.toString() + ')();';
}

window.Huilumoottori = Object.freeze({
  Suukappaleohjaus, NoteSampleSession, NOTES, SET_SCHEMA,
  centOffset, pitchMidi, readProfile, readCollection, getDefaultProfiles, getInlineSource
});
window.Suukappaleohjaus = Suukappaleohjaus;
})();
