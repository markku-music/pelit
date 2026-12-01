'use strict';
(() => {
  const D=FluteDetector, $=id=>document.getElementById(id);
  const key='savelkoe.profiles.v1', trainer=new D.Trainer(),liveNotes=new D.LiveNotes();
  const lessonNotes=D.notes.map(note=>note.midi);
  let drafts={},mode='test',selected=lessonNotes[0],chromatic=true,strict=false,tuningAid=false;
  const tuningLimit=35;
  const tuningPrompt='Soita yksi tasainen sävel noin sekunnin ajan.';
  let referenceA=440,tuningLearner=null,openedForTuning=false;
  const learningTuning=()=>tuningLearner!==null&&tuningLearner.referenceA===null;
  let mic='closed',audio=null,stream=null,source=null,analyser=null,raf=0,generation=0;
  let threshold=-60,lastTick=0,room=[],calAt=0,excludeNotesFromRoom=false,wave=null,bins=null;
  let info='',audioError='',storageIssue=false,hit=null,gameMidi=null;
  const active=()=>mode==='learn'||chromatic?lessonNotes:D.natural;
  const byMidi=id=>D.notes.find(n=>n.midi===id);
  const hzText=n=>n.toLocaleString('fi-FI',{minimumFractionDigits:1,maximumFractionDigits:1});
  const validProfile=(p,id)=>p&&Number.isFinite(p.hz)&&Math.abs(D.cents(p.hz,byMidi(id).hz))<=45.01&&
    Array.isArray(p.fp)&&p.fp.length===8&&p.fp.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&Math.abs(p.fp.reduce((s,x)=>s+x,0)-1)<.01;
  function checked(data){
    if(data?.format!=='savelkoe-1'||!data.models||typeof data.models!=='object'||Array.isArray(data.models))throw Error();
    const clean={};
    for(const [k,p] of Object.entries(data.models)){
      if(!byMidi(+k)||String(+k)!==k||!validProfile(p,+k))throw Error();
      clean[k]={hz:p.hz,fp:p.fp.slice()};
    }
    return clean;
  }
  const models=checked(JSON.parse($('defaultProfile').textContent));
  const ownModels={};
  function useOwnModels(updated){
    Object.assign(ownModels,updated);
    Object.assign(models,updated);
  }
  function payload(profiles=models){return {format:'savelkoe-1',referenceA:440,models:profiles}}
  function store(){
    try{localStorage.setItem(key,JSON.stringify({...payload(ownModels),drafts,lessonMidi:selected,allRangeNotes:chromatic,strict,tuningAid,concertA:referenceA}));storageIssue=false}
    catch{storageIssue=true}
    $('saved').textContent=storageIssue?'Selain ei voinut tallentaa. Vie valmiit mallit tiedostoksi.':'Mallit säilyvät tässä selaimessa.';
  }
  try{
    const data=JSON.parse(localStorage.getItem(key));
    if(data){
      useOwnModels(checked(data));
      if(Number.isFinite(data.concertA)&&Math.abs(D.cents(data.concertA,440))<=tuningLimit+1e-8){
        referenceA=data.concertA;
      }
      if(lessonNotes.includes(data.lessonMidi))selected=data.lessonMidi;
      chromatic=data.allRangeNotes!==false;strict=data.strict===true;tuningAid=data.tuningAid===true;
      for(const [k,v] of Object.entries(data.drafts||{})){
        if(byMidi(+k)&&Array.isArray(v)&&v.length<3&&v.every(s=>validProfile(s,+k)))drafts[k]=v;
      }
      if(Object.values(drafts).some(samples=>samples.length))mode='learn';
    }
  }catch{ /* The embedded models also work without browser storage. */ }
  const phrase = createPhrasePanel({
    names: new Map(D.notes.map(note => [note.midi, note.label])),
    startMic: openMic,
    stopMic: closeMic
  });
  function syncTuning(){
    const slider=$('concertA');
    const offset=Math.round(D.cents(referenceA,440)*10)/10;
    slider.value=String(offset);
    const hz=hzText(referenceA)+' Hz';
    const cents=(offset>0?'+':'')+offset.toLocaleString('fi-FI')+' ¢';
    slider.setAttribute('aria-valuetext',hz+', '+cents);
    $('concertHz').textContent=hz;
    $('concertCents').textContent=cents;
  }
  function tuningMessage(text){
    const node=$('tuningMessage');
    if(node.textContent!==text)node.textContent=text;
    node.hidden=!text;
  }
  function cancelTuning(){
    if(openedForTuning&&(mic==='opening'||mic==='calibrating')){
      closeMic();return;
    }
    const active=!!tuningLearner;
    openedForTuning=false;tuningLearner=null;
    tuningMessage('');
    if(active){trainer.requireRelease();render()}
  }
  syncTuning();
  $('concertA').oninput=()=>{
    cancelTuning();
    referenceA=440*2**($('concertA').valueAsNumber/1200);
    syncTuning();
  };
  $('concertA').onchange=store;
  $('resetConcertA').onclick=()=>{
    cancelTuning();
    referenceA=440;
    syncTuning();
    store();
  };
  $('learnConcertA').onclick=()=>{
    if(learningTuning()){
      cancelTuning();
      return;
    }
    tuningLearner=new D.TuningLearner(tuningLimit);
    if(mic==='calibrating'){
      excludeNotesFromRoom=true;room=[];
    }
    trainer.reset();
    openedForTuning=mic==='closed';
    if(openedForTuning)openMic();else render();
  };
  const plot=$('plot');
  const bars=Array.from({length:8},(_,i)=>{
    const col=document.createElement('div');col.className='band';
    const live=document.createElement('i'),model=document.createElement('i'),label=document.createElement('small');
    live.className='bar';model.className='bar model';label.textContent='H'+(i+1);
    col.append(live,model,label);plot.append(col);return {live,model,col};
  });
  function graph(frame,model,score){
    for(let i=0;i<8;i++){
      const live=100*(frame?.fp[i]||0),ref=100*(model?.fp[i]||0);
      bars[i].live.style.height=live+'%';bars[i].model.style.height=ref+'%';
      bars[i].col.title='H'+(i+1)+' · soitto '+Math.round(live)+' % · malli '+Math.round(ref)+' %';
    }
    $('score').textContent=Number.isFinite(score)?Math.round(score)+' %':'—';
  }
  function readings(frame=null,delta=null,model=null,score=null){
    $('freq').textContent=frame?hzText(frame.hz):'—';
    $('cents').textContent=Number.isFinite(delta)?(delta>0?'+':'')+Math.round(delta):'—';
    graph(frame,model,score);
  }
  function setHit(id){
    if(hit===id)return;
    hit=id;
    for(const btn of $('notes').children)btn.classList.toggle('hit',Number(btn.dataset.note)===id);
  }
  function drawNotes(){
    $('notes').replaceChildren();
    for(const id of active()){
      const btn=document.createElement('button'),label=document.createElement('b'),detail=document.createElement('small');
      btn.type='button';btn.className='chip';btn.dataset.note=id;
      const editing=mode==='learn'&&selected===id, count=drafts[id]?.length;
      btn.classList.toggle('selected',editing);btn.classList.toggle('hit',mode==='test'&&id===hit);
      btn.disabled=mode==='test';btn.setAttribute('aria-pressed',String(editing));
      label.textContent=byMidi(id).label;
      detail.textContent=mode==='learn'&&(editing||count)?(count||0)+' / 3':
        ownModels[id]?'Oma malli':'Oletus';
      btn.append(label,detail);
      btn.onclick=()=>{if(id===selected)return;selected=id;info='';trainer.requireRelease();store();render()};
      $('notes').append(btn);
    }
  }
  function steps(){
    const node=$('breaths');node.replaceChildren();node.hidden=mode!=='learn';
    if(node.hidden)return;
    const count=drafts[selected]?.length||0;
    for(let i=0;i<3;i++){const dot=document.createElement('i');if(i<count)dot.className='done';node.append(dot)}
    const text=document.createElement('span');text.textContent=count+' / 3 puhallusta';node.append(text);
  }
  function guide(message){
    if($('guide').textContent!==message)$('guide').textContent=message;
  }
  function defaultGuide(){
    if(learningTuning())return '';
    if(audioError)return audioError;
    if(mic==='opening')return 'Salli mikrofonin käyttö selaimessa.';
    if(mic==='calibrating')return 'Ole hetki hiljaa. Mitataan huoneen pohjakohinaa.';
    if(info)return info;
    if(mode==='test'){
      if(!active().some(id=>models[id]))return 'Opeta ensin vähintään yksi sävel Opetus-näkymässä.';
      return mic==='closed'?'Avaa mikrofoni ja soita jokin käytössä olevista sävelistä.':'Soita jokin käytössä olevista sävelistä.';
    }
    const name=byMidi(selected).label;
    return mic==='closed'?'Avaa mikrofoni. Soita sitten '+name+' kolmesti, pieni tauko välissä.':'Soita '+name+' tasaisesti noin sekunti ja pidä pieni tauko.';
  }
  function sendGameInput(input){
    if(!input&&gameMidi===null)return;
    let phase='end';
    if(input)phase=gameMidi===null?'start':gameMidi===input.midi?'hold':'change';
    gameMidi=input?.midi??null;
    document.dispatchEvent(new CustomEvent('savelkoe:game-input',{detail:{phase,input}}));
  }
  function render(){
    liveNotes.reset();
    sendGameInput(null);
    const inPhrase = mode === 'phrase';
    $('phraseTab').setAttribute('aria-pressed', String(inPhrase));
    $('phrasePanel').hidden = !inPhrase;
    $('readouts').hidden = inPhrase;
    $('profilePanel').hidden = inPhrase;
    $('import').hidden = inPhrase;
    $('export').hidden = inPhrase;
    $('saved').hidden = inPhrase;
    $('pageTitle').textContent = inPhrase ? 'Fraasiharjoitus' : 'Huilun ääniprofiili';
    $('pageLead').textContent = inPhrase ? 'Soita mallifraasi ja toista se. Vertaa sävelten pituuksia kuuntelun aikana.' : 'Soita valmiilla huiluprofiililla tai opeta omat sävelmallit.';
    phrase.microphone(mic, audioError);
    const measuring=!!tuningLearner;
    const assisting=mode==='test'&&tuningAid&&!measuring;
    $('learnConcertA').textContent=learningTuning()?'Peru':'Learn';
    $('learnConcertA').title=learningTuning()?'Peru yleisvireen mittaus':'Opi yleisvire yhdestä sävelestä';
    if(learningTuning())tuningMessage(mic==='opening'?'Salli mikrofonin käyttö.':tuningPrompt);
    $('assistWrap').hidden=mode!=='test';
    $('assist').checked=tuningAid;
    $('toGameWrap').hidden=mode!=='test'||measuring;
    $('toGame').textContent='—';
    $('scale').hidden=!measuring&&!assisting;
    $('needle').hidden=true;
    $('learn').setAttribute('aria-pressed',mode==='learn');$('test').setAttribute('aria-pressed',mode==='test');
    $('signalTitle').textContent=measuring?'Yleisvireen mittaus':mode==='learn'?'Soitettava sävel':'Pelille lähtevä sävel';
    $('centLabel').textContent=measuring?'Ero yleisvireeseen':mode==='learn'?'Ero tavoitesäveleen':assisting?'Ero yleisvireeseen':'Ero malliin';
    $('workTitle').textContent=mode==='learn'?'Opetettavat sävelet':'Käytössä olevat sävelet';
    $('workKicker').textContent=mode==='learn'?'OPETUS':'TUNNISTUS';
    $('chromWrap').hidden=mode==='learn';
    $('chrom').checked=chromatic;$('strict').checked=strict;$('strictWrap').hidden=mode!=='test';
    $('export').disabled=!Object.keys(models).length;
    $('micState').textContent=({closed:'Mikki kiinni',opening:'Avataan…',calibrating:'Kohinamittaus',open:'Mikki auki'})[mic];
    $('mic').textContent=mic==='closed'?'Avaa mikrofoni':mic==='opening'?'Peru avaaminen':'Sulje mikrofoni';
    $('retrain').hidden=mode!=='learn'||!drafts[selected]?.length;
    $('note').textContent=measuring?(tuningLearner.note?.label??'—'):mode==='learn'?byMidi(selected).label:'—';
    setHit(null);readings(null,null,!measuring&&mode==='learn'?models[selected]:null);
    drawNotes();steps();guide(defaultGuide());
  }
  function changeMode(next){
    if(mode===next)return;
    if (mode === 'phrase') phrase.leave();
    if ((mode === 'phrase' || next === 'phrase') && mic !== 'closed') closeMic();
    audioError='';
    cancelTuning();mode=next;info='';trainer.reset();render();
  }
  $('learn').onclick=()=>changeMode('learn');$('test').onclick=()=>changeMode('test');
  $('phraseTab').onclick=()=>changeMode('phrase');
  $('chrom').onchange=()=>{
    chromatic=$('chrom').checked;
    info='';trainer.requireRelease();store();render();
  };
  $('assist').onchange=()=>{tuningAid=$('assist').checked;info='';store();render()};
  $('strict').onchange=()=>{strict=$('strict').checked;info='';store();render()};
  $('retrain').onclick=()=>{delete drafts[selected];trainer.requireRelease();info='';store();render()};
  function learn(now,loud,frame){
    const target=byMidi(selected),model=models[selected];
    const delta=frame?D.cents(frame.hz,target.hz*(referenceA/440)):null;
    const score=frame&&model?D.similarity(frame.fp,model.fp):null;
    readings(frame,delta,model,score);
    const result=trainer.feed(now,loud,frame,target,referenceA);
    if(result.sample){
      const samples=[...(drafts[selected]||[]),result.sample];
      if(samples.length===3){
        useOwnModels({[selected]:D.aggregate(samples)});delete drafts[selected];
        const next=lessonNotes[lessonNotes.indexOf(selected)+1];
        if(next===undefined){
          mode='test';selected=lessonNotes[0];info='Opetuskierros päättyi g²:een. Soita jokin opetetuista sävelistä.';
        }else{
          selected=next;info='';
        }
      }else drafts[selected]=samples;
      store();render();return;
    }
    const messages={release:'Päätä puhallus ja pidä pieni tauko.',hold:'Pidä sävel tasaisena…',
      weak:'Ääni kuuluu. Odotetaan selkeää yläsävelsarjaa.',wrong:'Tavoite on '+target.label+'. Tarkista sävel ja oktaavi.'};
    guide(messages[result.state]||defaultGuide());
  }
  function showNeedle(delta){
    const visible=Number.isFinite(delta);
    $('needle').hidden=!visible;
    if(visible)$('needle').style.left=(50+Math.max(-60,Math.min(60,delta))*50/60)+'%';
  }
  function recognize(loud,frame,now){
    const {result,input}=liveNotes.read(frame,models,active(),{strict,tuningAid,referenceA,loud,now});
    sendGameInput(input);
    $('toGame').textContent=input?hzText(input.frequency):'—';
    const rawCents=result?.delta;
    showNeedle(tuningAid?rawCents:null);
    const ok=result?.reason==='ok';
    setHit(ok?result.note.midi:null);
    $('note').textContent=ok?result.note.label:'—';
    readings(frame,(tuningAid||result?.model)?rawCents:null,result?.model,result?.score);
    if(!active().some(id=>models[id])){guide(defaultGuide());return}
    if(ok){info='';guide('Tunnistettu '+result.note.label+' · malli tässä vireessä '+hzText(result.model.hz*(referenceA/440))+' Hz.')}
    else if(result?.reason==='pending')guide('Varmistetaan säveltä…');
    else if(result?.reason==='ambiguous')guide('Ääni on kahden sävelen puolivälissä.');
    else if(result?.reason==='missing')guide('Sävelelle '+result.note.label+' ei ole aktiivista mallia.');
    else if(result?.reason==='colour')guide('Sävelkorkeus vastaa mallia '+result.note.label+', mutta sointiosuma jää alle 62 prosentin.');
    else if(result?.reason==='pitch')guide('Sävelkorkeus jää mallien hyväksymisalueen ulkopuolelle.');
    else guide(loud?'Odotetaan selkeää yläsävelsarjaa.':defaultGuide());
  }
  function measureTuning(now,loud,frame){
    const learner=tuningLearner;
    const state=learner.read(now,loud,frame);
    if(state==='done'){
      tuningLearner=null;openedForTuning=false;
      render();
      return;
    }
    if(state==='learned'){
      const previous=referenceA;
      referenceA=learner.referenceA;
      syncTuning();store();
      $('learnConcertA').textContent='Learn';
      $('learnConcertA').title='Opi yleisvire yhdestä sävelestä';
      tuningMessage(learner.note.label+' · Yleisvire opittu '+hzText(previous)+' → '+hzText(referenceA)+' Hz.');
    }
    const note=learner.note;
    if(note&&frame){
      const delta=D.cents(frame.hz,note.hz*(referenceA/440));
      $('note').textContent=note.label;
      readings(frame,delta);showNeedle(delta);
    }else if(state!=='release'){
      $('note').textContent='—';readings();showNeedle(null);
    }
    if(state==='release'||state==='learned')return;
    if(state==='outside'){
      tuningMessage(note.label+' jää ±'+tuningLimit+' sentin alueen ulkopuolelle. Säädä säveltä hieman ja jatka.');
    }else if(state==='weak'){
      tuningMessage('Ääni kuuluu. Odotetaan selkeää säveltä.');
    }else if(state==='hold'||state==='unsteady'){
      tuningMessage('Pidä '+note.label+' tasaisena…');
    }else tuningMessage(tuningPrompt);
  }
  function tick(now){
    if(!analyser)return;
    raf=requestAnimationFrame(tick);
    const inPhrase = mode === 'phrase';
    if(now-lastTick < (inPhrase ? 30 : 80))return;
    if(audio.state!=='running'){closeMic('Mikrofoni keskeytyi. Avaa se uudelleen.');return}
    lastTick=now;analyser.getFloatTimeDomainData(wave);
    let sum=0;for(const x of wave)sum+=x*x;
    const db=10*Math.log10(Math.max(1e-12,sum/wave.length));
    const loud=db>(tuningLearner?Math.min(threshold,-62):threshold);
    let quiet = !loud;
    if (inPhrase && mic === 'open' && phrase.active()) {
      // The short trailing window hears a tongued release before the longer
      // spectrum has decayed. Use the same calibrated noise floor as Primo.
      const windowSize = Math.min(wave.length, Math.round(audio.sampleRate * 0.016));
      let tailPower = 0;
      for (let i = wave.length - windowSize; i < wave.length; i++) tailPower += wave[i] ** 2;
      quiet = 10 * Math.log10(Math.max(1e-12, tailPower / windowSize)) <= threshold;
    }
    const needSpectrum=loud&&(mic!=='calibrating'||excludeNotesFromRoom)&&(!inPhrase||(phrase.active()&&!quiet));
    let frame=null;
    if(needSpectrum){analyser.getFloatFrequencyData(bins);frame=D.analyze(bins,audio.sampleRate)}
    if(mic==='calibrating'){
      if(now-calAt>250&&!(excludeNotesFromRoom&&frame&&frame.concentration>=.25))room.push(db);
      if(now-calAt>=1750){
        threshold=room.length>=4?Math.max(-70,Math.min(-20,D.median(room)+10)):-60;
        mic='open';$('micState').textContent='Mikki auki';
        if(!tuningLearner){render();return}
      }else if(!tuningLearner)return;
    }
    if(tuningLearner){measureTuning(now,loud,frame);return}
    if(inPhrase){
      if(phrase.active()){
        const {input}=liveNotes.read(frame,models,lessonNotes,{strict,tuningAid,referenceA,loud:!quiet,now});
        phrase.sample(input?.midi ?? null, quiet, now, 500 * analyser.fftSize / audio.sampleRate);
      }
    }else if(mode==='learn')learn(now,loud,frame);else recognize(loud,frame,now);
  }
  function closeMic(message=''){
    generation++;cancelAnimationFrame(raf);raf=0;
    if(stream)for(const track of stream.getTracks()){track.onended=null;track.stop()}
    if(source)source.disconnect();if(analyser)analyser.disconnect();
    if(audio&&audio.state!=='closed')audio.close().catch(()=>{});
    tuningLearner=null;openedForTuning=false;tuningMessage('');
    source=analyser=audio=stream=null;mic='closed';trainer.reset();audioError=message;info='';render();
  }
  async function openMic(){
    if(mic!=='closed'){closeMic();return}
    if(!navigator.mediaDevices?.getUserMedia){
      closeMic('Mikrofoni tarvitsee HTTPS- tai localhost-osoitteen. Avaa sovellus omassa selainvälilehdessä.');return;
    }
    const token=++generation;audioError='';info='';mic='opening';render();
    try{
      const ctx=new (window.AudioContext||window.webkitAudioContext)();audio=ctx;
      const resume=ctx.resume();
      const capture=navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}}).then(s=>{
        if(token!==generation){s.getTracks().forEach(t=>t.stop());return null}
        stream=s;return s;
      });
      const [,captured]=await Promise.all([resume,capture]);
      if(token!==generation||!captured)return;
      captured.getAudioTracks()[0].onended=()=>closeMic('Mikrofoniyhteys päättyi. Avaa mikrofoni uudelleen.');
      source=ctx.createMediaStreamSource(captured);analyser=ctx.createAnalyser();
      analyser.fftSize=8192;analyser.smoothingTimeConstant=.08;analyser.minDecibels=-110;analyser.maxDecibels=-10;
      source.connect(analyser);wave=new Float32Array(analyser.fftSize);bins=new Float32Array(analyser.frequencyBinCount);
      mic='calibrating';room=[];threshold=-60;excludeNotesFromRoom=!!tuningLearner;calAt=performance.now();lastTick=0;trainer.reset();render();raf=requestAnimationFrame(tick);
    }catch(error){
      if(token!==generation)return;
      closeMic(error.name==='NotAllowedError'?'Mikrofonilupa puuttuu. Avaa sovellus omassa välilehdessä ja salli mikrofoni selaimen asetuksissa.':
        error.name==='NotFoundError'?'Mikrofonia ei löytynyt. Tarkista äänitulo ja yritä uudelleen.':'Mikrofonia ei saatu käyttöön. Tarkista äänitulo ja yritä uudelleen.');
    }
  }
  $('mic').onclick=openMic;
  window.addEventListener('pagehide',()=>closeMic());
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&mic!=='closed')closeMic()});
  $('export').onclick=()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload(),null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='Primo_aaniprofiilit.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  $('import').onclick=()=>$('file').click();
  $('file').onchange=async()=>{
    const file=$('file').files[0];if(!file)return;
    try{
      if(file.size>30000)throw Error();
      const imported=checked(JSON.parse(await file.text()));if(!Object.keys(imported).length)throw Error();
      for(const id of Object.keys(imported))delete drafts[id];
      useOwnModels(imported);
      if(Object.keys(imported).some(id=>!D.natural.includes(+id)))chromatic=true;
      if(mode==='phrase')phrase.leave();
      cancelTuning();mode='test';info='Mallit tuotu. Soita jokin opetetuista sävelistä.';trainer.reset();store();render();
    }catch{window.alert('Tiedostossa ei ole kelvollisia Primon sävelmalleja.')}
    finally{$('file').value=''}
  };
  render();
})();
