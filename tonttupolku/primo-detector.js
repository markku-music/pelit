'use strict';
globalThis.FluteDetector = (() => {
const HS_MIN_F0=80, HS_MAX_F0=2200, HS_MAX_HARMONIC_HZ=8000, HS_MAX_HARMONICS=8;
const HS_PEAK_GATE_DB=-56, HS_CONCENTRATION_MIN_HZ=80, HS_CONCENTRATION_MAX_HZ=8000, HS_CONCENTRATION_HALF_WIDTH_CENTS=28;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
// Spectral peak extraction, harmonic summation and harmonic concentration from Lentokone 6.4.1.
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
  // Compare candidates on the same scale. Renormalizing each candidate by its
  // audible harmonic count gives high octave alternatives an artificial boost.
  const ranking=score*(.65+.35*matchFactor);
  return {hz:refinedHz,score:ranking,support,matches};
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
function harmonicConcentration(spectrum,f0){
  if(!spectrum||!Number.isFinite(f0)||f0<=0)return 0;
  const mags=spectrum.mags,binHz=spectrum.binHz;
  const loBin=Math.max(1,Math.floor(HS_CONCENTRATION_MIN_HZ/binHz));
  const hiBin=Math.min(mags.length-1,Math.floor(HS_CONCENTRATION_MAX_HZ/binHz));
  const mask=new Uint8Array(mags.length);
  const ratio=Math.pow(2,HS_CONCENTRATION_HALF_WIDTH_CENTS/1200);
  const maxHarmonic=Math.floor(HS_CONCENTRATION_MAX_HZ/f0);
  for(let h=1;h<=maxHarmonic;h++){
    const center=f0*h;
    let lowHz=center/ratio,highHz=center*ratio;
    const minHalfWidthHz=1.5*binHz;
    lowHz=Math.min(lowHz,center-minHalfWidthHz);
    highHz=Math.max(highHz,center+minHalfWidthHz);
    const a=Math.max(loBin,Math.floor(lowHz/binHz));
    const b=Math.min(hiBin,Math.ceil(highHz/binHz));
    for(let k=a;k<=b;k++)mask[k]=1;
  }
  let harmonicPower=0,totalPower=0;
  for(let k=loBin;k<=hiBin;k++){
    const p=mags[k]*mags[k];
    totalPower+=p;
    if(mask[k])harmonicPower+=p;
  }
  return totalPower>0?clamp(harmonicPower/totalPower,0,1):0;
}
function puhFingerprintSimilarity(a,b){
  if(!a||!b||a.length!==8||b.length!==8)return 0;
  let sum=0;
  for(let i=0;i<8;i++){
    const da=20*Math.log10((a[i]||0)+1e-5);
    const db=20*Math.log10((b[i]||0)+1e-5);
    const d=(da-db)/18;
    sum+=d*d;
  }
  return clamp(100*Math.exp(-.78*Math.sqrt(sum/8)),0,100);
}
const notes = [
  [64,'e¹'],[65,'f¹'],[66,'fis¹'],[67,'g¹'],[68,'gis¹'],[69,'a¹'],[70,'b¹'],[71,'h¹'],
  [72,'c²'],[73,'cis²'],[74,'d²'],[75,'es²'],[76,'e²'],[77,'f²'],[78,'fis²'],[79,'g²']
].map(([midi,label])=>({midi,label,hz:440*2**((midi-69)/12)}));
const natural = [64,65,67,69,71,72,74,76,77,79];
const cents=(hz,ref)=>1200*Math.log2(hz/ref);
function median(values){
  const list=[...values].sort((a,b)=>a-b),mid=list.length>>1;
  return list.length%2?list[mid]:(list[mid-1]+list[mid])/2;
}
function fingerprint(spectrum,hz){
  const values=[];
  for(let n=1;n<=8;n++){
    const center=Math.round(n*hz/spectrum.binHz);
    const radius=Math.max(1,Math.round(12/spectrum.binHz));
    let peak=0;
    for(let i=Math.max(1,center-radius);i<=Math.min(spectrum.mags.length-1,center+radius);i++)peak=Math.max(peak,spectrum.mags[i]);
    values.push(peak);
  }
  const total=values.reduce((sum,v)=>sum+v,0);
  return values.map(v=>total?v/total:0);
}
// An isolated estimate may borrow a high harmonic shared with a different note.
// Require clear low-order evidence before committing a new pitch in one frame.
function hasClearSeries(spectrum,hz){
  const strong=[];
  for(let order=1;order<=8;order++){
    const peak=hsFindPeakNear(spectrum,order*hz,32);
    if(!peak||Math.abs(peak.cents)>32||peak.mag<spectrum.maxMag*.005)continue;
    const bin=Math.round(peak.hz/spectrum.binHz);
    let power=0,count=0;
    for(let offset=5;offset<=18;offset++){
      for(const k of [bin-offset,bin+offset]){
        if(k<1||k>=spectrum.mags.length)continue;
        power+=spectrum.mags[k]**2;
        count++;
      }
    }
    // A peak 12 dB above its surrounding band has four times its RMS amplitude.
    if(count&&peak.mag**2>16*power/count)strong.push(order);
  }
  return (strong.includes(1)&&strong.length>=2)||(strong.includes(2)&&strong.includes(3));
}
function analyze(dbBins,rate){
  const mags=new Float64Array(dbBins.length);
  let maxMag=1e-18;
  for(let k=0;k<mags.length;k++){
    mags[k]=Number.isFinite(dbBins[k])?10**(dbBins[k]/20):0;
    maxMag=Math.max(maxMag,mags[k]);
  }
  const spectrum={mags,maxMag,binHz:rate/(2*mags.length)};
  const peaks=hsCollectPeaks(spectrum);
  if(peaks.length<2)return null;
  const best=hsChooseBestCandidate(hsBuildSubharmonicCandidates(peaks),spectrum);
  if(!best)return null;
  return {hz:best.hz, fp:fingerprint(spectrum,best.hz),
    concentration:harmonicConcentration(spectrum,best.hz),clearSeries:hasClearSeries(spectrum,best.hz)};
}
function aggregate(samples){
  const fp=Array.from({length:8},(_,i)=>median(samples.map(sample=>sample.fp[i])));
  const total=fp.reduce((a,b)=>a+b,0);
  return {hz:median(samples.map(s=>s.hz)),fp:fp.map(v=>v/total)};
}
const MODEL_TOLERANCE = 45;
const NEW_NOTE_TOLERANCE = 50;
const HELD_NOTE_TOLERANCE = 60;
function classify(frame,models,active,strict,tuningAid=false,heldMidi=null,referenceA=440,pitchOnlyNotes=null){
  if(!frame)return null;
  let nearest=null;
  let held=null;
  for(const note of pitchOnlyNotes??notes){
    const trained=active.includes(note.midi)?models[note.midi]:null;
    const reference=(tuningAid?note.hz:(trained?.hz??note.hz))*(referenceA/440);
    const delta=cents(frame.hz,reference);
    const candidate={note,model:trained,delta};
    if(!nearest||Math.abs(delta)<Math.abs(nearest.delta))nearest=candidate;
    if(tuningAid&&(trained||pitchOnlyNotes)&&note.midi===heldMidi&&Math.abs(delta)<=HELD_NOTE_TOLERANCE){
      held=candidate;
    }
  }
  const picked=held||nearest;
  const distance=Math.abs(picked.delta);
  const limit=tuningAid?NEW_NOTE_TOLERANCE:MODEL_TOLERANCE;
  if(!held&&distance>limit+(tuningAid?1e-8:0))return {...picked,reason:'pitch'};
  if(!picked.model&&!(pitchOnlyNotes&&active.includes(picked.note.midi)))return {...picked,reason:'missing'};
  const score=picked.model?puhFingerprintSimilarity(frame.fp,picked.model.fp):null;
  if(strict&&score<62)return {...picked,score,reason:'colour'};
  // A fresh attack exactly halfway between two semitones has no unique target.
  if(tuningAid&&!held&&Math.abs(distance-50)<1e-8)return {...picked,score,reason:'ambiguous'};
  const needsConfirmation=tuningAid&&!held&&distance>MODEL_TOLERANCE;
  return {...picked,score,reason:'ok',needsConfirmation};
}
class LiveNotes{
  constructor(){this.reset()}
  reset(){
    this.lastMidi=null;this.lastAcceptedAt=-Infinity;
    this.pendingMidi=null;this.pendingAt=-Infinity;
  }
  read(frame,models,active,{strict=false,tuningAid=false,referenceA=440,pitchOnlyNotes=null,loud=!!frame,now=performance.now()}={}){
    // Carry a note across a continuous sound only. Silence, gaps and rejected
    // frames must not lend the previous attack's extra tolerance to a new one.
    const heldMidi=now-this.lastAcceptedAt<=180?this.lastMidi:null;
    const candidate=classify(frame,models,active,strict,tuningAid,heldMidi,referenceA,pitchOnlyNotes);
    if(tuningAid&&candidate?.reason!=='ok')this.reset();
    const result=this.update(candidate,frame,loud,now);
    if(result?.reason!=='ok')return {result,input:null};
    const note=result.note;
    const targetHz=note.hz*(referenceA/440);
    const input={
      midi:note.midi, note:note.label, frequency:tuningAid?targetHz:frame.hz,
      referenceA, targetHz, centsFromReference:cents(frame.hz,targetHz),
      measuredHz:frame.hz, centsFromA440:cents(frame.hz,note.hz), tuningAid
    };
    return {result,input};
  }
  update(result,frame,loud,now){
    if(!loud){this.reset();return null}
    if(result?.reason!=='ok'){this.pendingMidi=null;return result}
    const midi=result.note.midi;
    const continuing=midi===this.lastMidi&&now-this.lastAcceptedAt<=260;
    const repeated=midi===this.pendingMidi&&now-this.pendingAt<=180;
    if(repeated||(!result.needsConfirmation&&(continuing||frame.clearSeries))){
      this.lastMidi=midi;this.lastAcceptedAt=now;this.pendingMidi=null;
      return result;
    }
    this.pendingMidi=midi;this.pendingAt=now;
    return {...result,reason:'pending'};
  }
}
const tuningNames=['c','cis','d','es','e','f','fis','g','gis','a','b','h'];
const octaveMarks=['','¹','²','³','⁴'];
function nearestTuningNote(hz){
  if(!Number.isFinite(hz)||hz<HS_MIN_F0||hz>HS_MAX_F0)return null;
  const midi=Math.round(69+12*Math.log2(hz/440));
  const octave=Math.floor(midi/12)-4;
  const name=tuningNames[midi%12];
  const label=octave<0?name.toUpperCase():name+octaveMarks[octave];
  return {midi,label,hz:440*2**((midi-69)/12)};
}
class TuningLearner{
  constructor(limit){
    this.limit=limit;
    this.samples=[];
    this.note=null;
    this.referenceA=null;
    this.quietAt=null;
  }
  read(now,loud,frame){
    if(this.referenceA!==null){
      if(loud)this.quietAt=null;
      else if(this.quietAt===null)this.quietAt=now;
      return this.quietAt!==null&&now-this.quietAt>=200?'done':'release';
    }
    const note=frame&&nearestTuningNote(frame.hz);
    if(!loud||!note||!(frame.concentration>=.25)){
      this.samples=[];this.note=null;
      return loud?'weak':'ready';
    }
    const samples=this.samples;
    if(note.midi!==this.note?.midi||(samples.length&&now-samples.at(-1).time>240))samples.length=0;
    this.note=note;
    const delta=cents(frame.hz,note.hz);
    samples.push({time:now,delta});
    while(now-samples[0].time>640)samples.shift();
    const offsets=samples.map(s=>s.delta);
    const center=median(offsets);
    if(Math.abs(center)>this.limit+1e-8)return 'outside';
    if(samples.length<5||now-samples[0].time<440)return 'hold';
    // A brief attack fluctuation may fall outside the steady part of a breath.
    const stable=offsets.filter(value=>Math.abs(value-center)<=6).length;
    if(stable<Math.ceil(.8*samples.length))return 'unsteady';
    this.referenceA=440*2**(clamp(center,-this.limit,this.limit)/1200);
    return 'learned';
  }
}
class Trainer{
  constructor(tolerance=45,stability=30){
    this.tolerance=tolerance;this.stability=stability;this.reset();
  }
  reset(){this.frames=[];this.waiting=false;this.quietAt=null}
  requireRelease(){this.frames=[];this.waiting=true;this.quietAt=null}
  feed(now,loud,frame,target,referenceA=440){
    // Restart only the unfinished measurement when the reference changes.
    // The release latch still counts one continuous breath once.
    if(this.referenceA!==referenceA){
      this.frames=[];
      this.referenceA=referenceA;
    }
    if(this.waiting){
      if(loud)this.quietAt=null;
      else if(this.quietAt===null)this.quietAt=now;
      else if(now-this.quietAt>=200)this.reset();
      return {state:this.waiting?'release':'ready'};
    }
    if(!loud||!frame||frame.concentration<.25){this.frames=[];return {state:loud?'weak':'ready'}}
    // Store profiles relative to A440 so references can change between breaths.
    const profileHz=frame.hz*(440/referenceA);
    if(Math.abs(cents(profileHz,target.hz))>this.tolerance+1e-8){this.frames=[];return {state:'wrong'}}
    if(this.frames.length&&now-this.frames.at(-1).time>240)this.frames=[];
    this.frames.push({...frame,hz:profileHz,time:now});
    while(this.frames.length>1){
      const hz=this.frames.map(f=>f.hz);
      if(Math.abs(cents(Math.max(...hz),Math.min(...hz)))<=this.stability)break;
      this.frames.shift();
    }
    if(this.frames.length>=5&&now-this.frames[0].time>=440){
      const sample=aggregate(this.frames);
      this.requireRelease();return {state:'taken',sample};
    }
    return {state:'hold'};
  }
}
return {notes,natural,cents,median,analyze,aggregate,classify,similarity:puhFingerprintSimilarity,Trainer,LiveNotes,TuningLearner};
})();
