/* CASHINO ROYALE — background music.
   If assets/music/<mood>.mp3 exists it is used (licensed tracks); otherwise the procedural Web Audio score plays.
   Moods: 'lobby' (waiting for players), 'tension' (decision timer), 'reveal' (dice → result), 'victory' (final podium). */
'use strict';

const Music = (() => {
  let ctx = null, master = null, mood = null, wanted = null, timer = null, step = 0, nextTime = 0, intensity = 0;
  let enabled = (() => { try { return localStorage.getItem('dbooming_music') !== 'off'; } catch (e) { return true; } })();
  const VOL = { host: 0.32, player: 0.16 };
  let role = 'host';

  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  const activated = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;
  function ensure() {
    if (ctx) return true;
    if (!activated()) return false; // wait for the first tap (autoplay policy)
    try {
      ctx = (typeof audioCtx !== 'undefined' && audioCtx) || new (window.AudioContext || window.webkitAudioContext)();
      if (typeof audioCtx !== 'undefined' && !audioCtx) audioCtx = ctx;
      master = ctx.createGain(); master.gain.value = 0;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp).connect(ctx.destination);
      return true;
    } catch (e) { return false; }
  }
  let noiseBuf = null;
  function noise() {
    if (noiseBuf) return noiseBuf;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  function note(t, freq, dur, { type = 'sine', vol = 0.1, attack = 0.01, cutoff = 0, q = 0.7 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o.connect(g);
    if (cutoff) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; f.Q.value = q; g.connect(f); node = f; }
    node.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function hit(t, { vol = 0.12, dur = 0.06, hp = 6000, bp = 0 } = {}) {
    const s = ctx.createBufferSource(); s.buffer = noise();
    const g = ctx.createGain(), f = ctx.createBiquadFilter();
    f.type = bp ? 'bandpass' : 'highpass'; f.frequency.value = bp || hp;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + dur + 0.02);
  }
  function kick(t, vol = 0.5) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.32);
  }

  // ---- patterns (16th-note steps) ----
  const PAT = {
    lobby: {
      bpm: 84,
      play(t, s, spb) {
        const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
        const bar = Math.floor(s / 16) % 4, st = s % 16, ch = chords[bar];
        if (st === 0) ch.forEach(n => note(t, midi(n), spb * 16, { type: 'triangle', vol: 0.035, attack: 0.6, cutoff: 1200 }));
        if (st === 0 || st === 8) note(t, midi(ch[0] - 12), spb * 7, { type: 'sine', vol: 0.09, attack: 0.05 });
        const arp = [0, 1, 2, 1, 2, 0, 1, 2];
        if (st % 2 === 0) note(t, midi(ch[arp[(st / 2) % 8]] + 12), spb * 1.5, { type: 'sine', vol: 0.035, attack: 0.005 });
        if (st === 6 && Math.random() < 0.5) note(t, midi(ch[2] + 24), spb * 3, { type: 'sine', vol: 0.02, attack: 0.01 }); // bubble
      }
    },
    tension: {
      bpm: 112,
      play(t, s, spb) {
        const st = s % 16, bar = Math.floor(s / 16) % 4;
        const root = [50, 50, 51, 49][bar]; // D D Eb C# — unsettled
        if (st % 2 === 0) note(t, midi(root - 12), spb * 1.6, { type: 'sawtooth', vol: 0.07, cutoff: 380 + intensity * 900, q: 4 });
        if (st === 0 || st === 8 || (intensity > 0.6 && st === 12)) kick(t, 0.32 + intensity * 0.25);
        hit(t, { vol: (st % 4 === 2 ? 0.05 : 0.025) * (0.6 + intensity), dur: 0.03 });
        if (st === 4 || st === 12) hit(t, { vol: 0.07, dur: 0.12, bp: 1800 });
        const motif = [62, 63, 65, 63];
        if (st % 4 === 0) note(t, midi(motif[(s / 4) % 4] + (intensity > 0.7 ? 12 : 0)), spb * 1.2, { type: 'square', vol: 0.025 + intensity * 0.02, cutoff: 1800 });
        if (st === 0 && bar === 0) note(t, midi(root + 24), spb * 15, { type: 'sine', vol: 0.02 + intensity * 0.03, attack: 1.5 });
      }
    },
    reveal: {
      bpm: 128,
      play(t, s, spb) {
        const st = s % 16;
        hit(t, { vol: 0.04 + (st / 16) * 0.09, dur: 0.05, bp: 2400 });              // snare roll crescendo
        hit(t + spb / 2, { vol: 0.03 + (st / 16) * 0.06, dur: 0.04, bp: 2600 });
        if (st === 0) { kick(t, 0.45); note(t, midi(38), spb * 16, { type: 'sawtooth', vol: 0.05, cutoff: 300, attack: 0.4 }); }
        if (st === 8) note(t, midi(62), spb * 8, { type: 'triangle', vol: 0.03, attack: 0.3 });
      }
    },
    victory: {
      bpm: 118,
      play(t, s, spb) {
        const st = s % 16, bar = Math.floor(s / 16) % 4;
        const prog = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]]; // C F G C
        const ch = prog[bar];
        if (st === 0) ch.forEach(n => note(t, midi(n), spb * 14, { type: 'triangle', vol: 0.04, attack: 0.05 }));
        if (st % 4 === 0) kick(t, 0.35);
        if (st % 4 === 2) hit(t, { vol: 0.05, dur: 0.05 });
        const mel = [72, 76, 79, 76, 77, 81, 84, 81, 79, 83, 86, 83, 84, 79, 76, 72];
        if (st % 2 === 0) note(t, midi(mel[(bar * 4 + st / 4) % 16] || 72), spb * 1.8, { type: 'square', vol: 0.03, cutoff: 3000 });
        if (st % 2 === 0) note(t, midi(ch[0] - 24), spb * 1.8, { type: 'sine', vol: 0.08 });
      }
    }
  };

  function scheduler() {
    if (!ctx || !mood) return;
    const p = PAT[mood];
    const bpm = p.bpm * (mood === 'tension' ? 1 + intensity * 0.35 : 1);
    const spb = 60 / bpm / 4;
    while (nextTime < ctx.currentTime + 0.12) {
      p.play(nextTime, step, spb);
      nextTime += spb; step++;
    }
  }

  // ---- optional audio files per mood ----
  const FILES = {};
  let fileMood = null;
  ['lobby', 'tension', 'reveal', 'result', 'victory'].forEach(md => {
    fetch(`assets/music/${md}.mp3`, { method: 'HEAD' }).then(r => {
      if (!r.ok || !/audio|mpeg|octet/.test(r.headers.get('content-type') || 'audio')) return;
      const a = new Audio(`assets/music/${md}.mp3`); a.loop = true; a.preload = 'auto'; a.volume = 0;
      FILES[md] = a;
      if (wanted === md && enabled) { const w = wanted; mood = null; start(w); }
    }).catch(() => {});
  });
  function fadeAudio(a, to, ms = 700) {
    const from = a.volume, t0 = performance.now();
    clearInterval(a._fade);
    a._fade = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      a.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k >= 1) { clearInterval(a._fade); if (to === 0) a.pause(); }
    }, 40);
  }
  function stopFiles(except) { Object.entries(FILES).forEach(([k, a]) => { if (k !== except && !a.paused) fadeAudio(a, 0); }); if (except !== fileMood) fileMood = except || null; }

  function start(m) {
    wanted = m;
    if (!enabled || !m) { stopNow(); stopFiles(null); return; }
    if (FILES[m] && activated()) {
      if (mood) stopNow();
      stopFiles(m);
      const a = FILES[m];
      if (fileMood !== m || a.paused) { fileMood = m; a.play().then(() => fadeAudio(a, role === 'host' ? 0.75 : 0.4)).catch(() => {}); }
      return;
    }
    stopFiles(null);
    if (m === 'result') m = 'victory'; // no file → procedural fallback
    if (!ensure()) return;
    if (ctx.state === 'suspended') { ctx.resume().catch(() => {}); if (ctx.state === 'suspended') return; }
    if (mood === m) return;
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(0.0001, t + 0.25);
    setTimeout(() => {
      mood = m; step = 0; nextTime = ctx.currentTime + 0.05;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.linearRampToValueAtTime(VOL[role], ctx.currentTime + 0.6);
      if (!timer) timer = setInterval(scheduler, 25);
    }, mood ? 260 : 0);
  }
  function stopNow() {
    mood = null;
    if (ctx && master) { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.3); }
  }
  // Browsers only allow audio after a user gesture: retry the wanted mood on the first tap/click
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => {
    if (!enabled || !wanted) return;
    setTimeout(() => {
    if (!ensure()) return;
    const go = () => { if (mood !== wanted && fileMood !== wanted) { const w = wanted; mood = null; start(w); } };
    if (ctx.state === 'suspended') ctx.resume().then(go).catch(() => {}); else go();
    }, 0);
  }, { passive: true }));

  return {
    setRole(r) { role = r; },
    play: start,
    setIntensity(v) { intensity = Math.max(0, Math.min(1, Number(v) || 0)); const a = fileMood === 'tension' && FILES.tension; if (a) a.playbackRate = 1 + intensity * 0.06; },
    toggle() { enabled = !enabled; try { localStorage.setItem('dbooming_music', enabled ? 'on' : 'off'); } catch (e) {} if (enabled) { const w = wanted; mood = null; fileMood = null; start(w); } else { stopNow(); stopFiles(null); } return enabled; },
    get enabled() { return enabled; }
  };
})();
