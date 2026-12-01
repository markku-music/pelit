'use strict';

class PhraseExercise {
  constructor(model, onSave) {
    this.model = model;
    this.onSave = onSave;
    this.count = model.length || 4;
    this.loop = true;
    this.phase = 'idle';
    this.round = 0;
    this.recorded = [];
    this.played = [];
    this.resetInput();
  }

  resetInput() {
    this.note = null;
    this.candidate = null;
    this.gapAt = null;
    this.lastSample = null;
    this.attackAt = null;
  }

  record() {
    this.resetInput();
    this.recorded = [];
    this.played = [];
    this.round = 0;
    this.phase = 'record';
  }

  listen() {
    this.resetInput();
    this.played = [];
    this.round = 1;
    this.phase = 'listen';
  }

  stop() {
    this.resetInput();
    this.phase = 'idle';
    this.recorded = [];
  }

  finishNote(end) {
    if (!this.note) return;
    const entry = {midi: this.note.midi, ms: Math.max(1, end - this.note.start)};
    this.note = null;
    if (this.phase === 'record') {
      this.recorded.push(entry);
      if (this.recorded.length === this.count) {
        this.model = this.recorded;
        this.onSave(this.model);
        this.listen();
      }
    } else if (this.phase === 'listen') {
      this.played.push(entry);
      if (this.played.length === this.model.length && !this.loop) this.phase = 'done';
    }
  }

  accept(midi, start, now) {
    this.finishNote(start);
    if (this.phase === 'done') return;
    if (this.phase === 'listen' && this.played.length === this.model.length) {
      this.played = [];
      this.round++;
    }
    this.note = {midi, start, last: now};
    this.attackAt = null;
    this.candidate = null;
    this.gapAt = null;
  }

  sample(midi, quiet, now, spectrumLag = 0) {
    if (this.phase !== 'record' && this.phase !== 'listen') return;
    // A suspended frame loop cannot measure what happened during the gap.
    if (this.lastSample !== null && now - this.lastSample > 300) {
      if (this.note) this.finishNote(this.note.last);
      this.resetInput();
      if (this.phase === 'done') return;
    }
    this.lastSample = now;
    if (quiet) this.attackAt = null;
    else if (!this.note && this.attackAt === null) this.attackAt = now;
    if (midi === null || quiet) {
      this.candidate = null;
      if (this.gapAt === null) this.gapAt = now;
      // A real release separates repeated pitches. Brief spectral dropouts
      // get a longer grace period so one breath does not fill two slots.
      if (this.note && now - this.gapAt >= (quiet ? 42 : 115)) {
        this.finishNote(this.gapAt);
      }
      return;
    }
    if (this.note?.midi === midi) {
      this.note.last = now;
      this.candidate = null;
      this.gapAt = null;
      return;
    }
    if (this.candidate?.midi !== midi) {
      // The FFT locates a legato change near the centre of its analysis
      // window. After silence the short amplitude window dates the attack.
      const start = this.note ? Math.max(this.note.start + 1, now - spectrumLag)
        : Math.max(now - spectrumLag, this.attackAt ?? now);
      this.candidate = {midi, start, firstFrame: now};
    }
    if (now - this.candidate.firstFrame >= 36) this.accept(midi, this.candidate.start, now);
  }
}

function createPhrasePanel({names, startMic, stopMic}) {
  const $ = id => document.getElementById(id);
  const modelKey = 'primo.phrase.v1';
  let saved = [], loop = true, storageFailed = false;
  try {
    const data = JSON.parse(localStorage.getItem(modelKey));
    if (Array.isArray(data?.notes) && data.notes.length >= 2 && data.notes.length <= 6 &&
        data.notes.every(n => n && names.has(n.midi) && Number.isFinite(n.ms) && n.ms > 0)) saved = data.notes;
    loop = data?.loop !== false;
  } catch { /* The exercise also works in memory. */ }

  function persist(notes) {
    try {
      localStorage.setItem(modelKey, JSON.stringify({notes, loop: exercise.loop}));
      storageFailed = false;
    } catch { storageFailed = true; }
  }

  const exercise = new PhraseExercise(saved, persist);
  exercise.loop = loop;
  $('phraseLoop').checked = loop;
  const counts = Array.from($('phraseCount').querySelectorAll('input'));
  counts.find(input => Number(input.value) === exercise.count).checked = true;
  let mic = 'closed', error = '', rows = [];
  const formatter = new Intl.NumberFormat('fi-FI', {maximumFractionDigits: 2});
  const seconds = ms => formatter.format(ms / 1000) + ' s';
  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

  function createRow(index) {
    const row = document.createElement('div');
    row.className = 'phrase-row';
    row.setAttribute('role', 'listitem');
    row.innerHTML = '<div class="phrase-pitch"><small></small><b></b></div>' +
      '<div class="duration-tracks" aria-hidden="true"><div class="duration-track"><i></i></div><div class="duration-track"><i></i></div></div>' +
      '<div class="phrase-values"><span></span><span></span></div>';
    row.querySelector('small').textContent = String(index + 1);
    $('phraseRows').append(row);
    return {row, name: row.querySelector('b'), bars: row.querySelectorAll('i'), values: row.querySelectorAll('.phrase-values span')};
  }

  function update() {
    const {phase, model, recorded, played, note, round} = exercise;
    const recording = phase === 'record', listening = phase === 'listen';
    const running = recording || listening;
    const reference = recording ? recorded : model;
    const count = recording || !model.length ? exercise.count : model.length;
    const full = listening && played.length === count;
    const current = recording ? recorded.length : listening && !full ? played.length : -1;
    if (rows.length !== count) {
      $('phraseRows').replaceChildren();
      rows = Array.from({length: count}, (_, i) => createRow(i));
    }

    const live = note && {midi: note.midi, ms: Math.max(0, note.last - note.start)};
    const longest = Math.max(1, live?.ms || 0, ...reference.map(n => n.ms), ...played.map(n => n.ms));
    const scale = 1000 * 2 ** Math.max(-1, Math.ceil(Math.log2(longest / 1000)));
    for (let i = 0; i < count; i++) {
      const row = rows[i];
      const ref = reference[i] || (recording && i === current ? live : null);
      const own = played[i] || (listening && i === current ? live : null);
      setText(row.name, ref ? names.get(ref.midi) : '–');
      row.row.classList.toggle('current', i === current);
      row.row.classList.toggle('mismatch', !!(ref && own && ref.midi !== own.midi));
      for (const [j, entry] of [ref, own].entries()) {
        const width = entry ? Number((100 * entry.ms / scale).toFixed(2)) + '%' : '0%';
        if (row.bars[j].style.width !== width) row.bars[j].style.width = width;
        const value = entry ? (j === 1 ? names.get(entry.midi) + ' ' : '') + seconds(entry.ms) : '–';
        setText(row.values[j], value);
      }
    }
    setText($('phraseHalf'), seconds(scale / 2));
    setText($('phraseMax'), seconds(scale));
    setText($('phraseStage'), recording ? 'MALLIN TALLENNUS' : round ? 'KUUNTELU · KIERROS ' + round : 'MALLIFRAASI');
    $('phraseCount').disabled = running;
    $('phraseRecord').hidden = running;
    setText($('phraseRecord'), model.length ? 'Soita uusi malli' : 'Soita mallifraasi');
    $('phraseListen').hidden = running || !model.length;
    $('phraseStop').hidden = !running;
    let message;
    if (error) message = error;
    else if (running && mic === 'opening') message = 'Salli mikrofonin käyttö selaimessa.';
    else if (running && mic === 'calibrating') message = 'Ole hetki hiljaa. Primo mittaa huoneen pohjakohinaa.';
    else if (recording) message = 'Soita mallin sävel ' + (current + 1) + ' / ' + count + '.';
    else if (full) message = 'Kierros valmis. Aloita seuraava soittamalla ' + names.get(model[0].midi) + '.';
    else if (listening) message = 'Soita ' + names.get(model[current].midi) + ' · sävel ' + (current + 1) + ' / ' + count + '.';
    else if (phase === 'done') message = 'Kierros valmis. Voit kuunnella uuden kierroksen samalla mallilla.';
    else if (model.length) message = 'Mallifraasi on muistissa. Voit jatkaa harjoittelua tai soittaa uuden mallin.';
    else message = 'Valitse sävelmäärä ja paina Soita mallifraasi.';
    if (storageFailed) message += ' Malli on käytössä tämän istunnon ajan.';
    setText($('phraseGuide'), message);
  }

  function start(action) {
    error = '';
    if (action === 'record') exercise.record();
    else exercise.listen();
    update();
    if (mic === 'closed') startMic();
  }

  counts.forEach(input => input.onchange = () => { exercise.count = Number(input.value); update(); });
  $('phraseRecord').onclick = () => start('record');
  $('phraseListen').onclick = () => start('listen');
  $('phraseStop').onclick = () => { exercise.stop(); stopMic(); update(); };
  $('phraseLoop').onchange = () => {
    exercise.loop = $('phraseLoop').checked;
    if (!exercise.loop && exercise.phase === 'listen' && exercise.played.length === exercise.model.length) {
      exercise.phase = 'done';
      stopMic();
    }
    persist(exercise.model);
    update();
  };
  update();
  return {
    active: () => exercise.phase === 'record' || exercise.phase === 'listen',
    sample(midi, quiet, now, spectrumLag) {
      exercise.sample(midi, quiet, now, spectrumLag);
      update();
      if (exercise.phase === 'done' && mic === 'open') stopMic();
    },
    microphone(state, message) {
      mic = state;
      error = message;
      if (mic === 'closed' && (exercise.phase === 'record' || exercise.phase === 'listen')) exercise.stop();
      update();
    },
    leave() { exercise.stop(); error = ''; update(); }
  };
}
