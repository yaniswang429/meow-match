'use strict';
/* 喵喵消消派對 — 畫面、操作、音效、選單 */
(function () {
const Core = window.MeowCore;
const { Match3, LEVELS, WORLDS, WORLD_TARGET, COMPANIONS, PIECES, makeDaily, makeTimed } = Core;
const TAU = Math.PI * 2;
const FONT = '"Microsoft JhengHei","PingFang TC","Noto Sans TC","Heiti TC",sans-serif';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - t, 3);
const fmt = n => Math.round(n).toLocaleString('en-US');

/* ================= 存檔 ================= */
const SAVE_KEY = 'meow-match-save-v1';
const DEFAULT_SAVE = { unlocked: 1, stars: {}, best: {}, coins: 300,
  boosters: { hammer: 1, glove: 1, shuffle: 1, moves5: 1 }, comp: 'mochi', music: true, sound: true,
  lastGift: '', timedBest: 0, daily: {}, chests: {}, seenComp: 1 };
const PROFILES_KEY = 'meow-match-profiles';   // 這台裝置上每個玩家名稱各自的進度
const DATE_RE = /^\d{4}-\d\d-\d\d$/;
const toInt = (v, lo, hi, d) => (v !== null && v !== '' && Number.isFinite(+v) ? clamp(Math.floor(+v), lo, hi) : d);
// 把任何來源（本機、雲端）的存檔整理成安全、格式正確的物件
function cleanSave(o) {
  const s = JSON.parse(JSON.stringify(DEFAULT_SAVE));
  s.name = ''; s.t = 0;
  if (!o || typeof o !== 'object') return s;
  if (typeof o.name === 'string') s.name = cleanName(o.name);
  s.unlocked = toInt(o.unlocked, 1, LEVELS.length, 1);
  const perLevel = (src, lo, hi) => {
    const out = {};
    if (src && typeof src === 'object') for (const k in src) {
      const id = toInt(k, 0, LEVELS.length, 0), v = toInt(src[k], lo, hi, 0);
      if (id >= 1 && v > 0) out[id] = v;
    }
    return out;
  };
  s.stars = perLevel(o.stars, 0, 3);
  s.best = perLevel(o.best, 0, 1e9);
  s.chests = perLevel(o.chests, 0, 1);
  s.coins = toInt(o.coins, 0, 1e9, s.coins);
  if (o.boosters && typeof o.boosters === 'object') for (const k in s.boosters) s.boosters[k] = toInt(o.boosters[k], 0, 999, s.boosters[k]);
  if (COMPANIONS.some(c => c.id === o.comp)) s.comp = o.comp;
  if (typeof o.lastGift === 'string' && DATE_RE.test(o.lastGift)) s.lastGift = o.lastGift;
  s.timedBest = toInt(o.timedBest, 0, 1e9, 0);
  if (o.daily && typeof o.daily === 'object') {
    Object.keys(o.daily).filter(d => DATE_RE.test(d)).sort().slice(-14).forEach(d => {
      const r = o.daily[d] || {};
      s.daily[d] = { best: toInt(r.best, 0, 1e9, 0), won: !!r.won };
    });
  }
  s.seenComp = toInt(o.seenComp, 1, LEVELS.length, 1);
  if (typeof o.music === 'boolean') s.music = o.music;
  if (typeof o.sound === 'boolean') s.sound = o.sound;
  s.t = toInt(o.t, 0, 9e15, 0);
  return s;
}
function cleanName(n) {
  return Array.from(String(n || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 10).join('');
}
// 合併兩份同一位玩家的進度：關卡、星星、紀錄取最好的；金幣和道具取比較新的那份
function mergeSave(a, b) {
  const newer = (b.t || 0) > (a.t || 0) ? b : a;
  const m = cleanSave(newer);
  m.unlocked = Math.max(a.unlocked, b.unlocked);
  for (const f of ['stars', 'best', 'chests']) for (const src of [a, b]) for (const id in src[f]) m[f][id] = Math.max(m[f][id] || 0, src[f][id]);
  m.timedBest = Math.max(a.timedBest, b.timedBest);
  m.seenComp = Math.max(a.seenComp, b.seenComp);
  m.lastGift = a.lastGift > b.lastGift ? a.lastGift : b.lastGift;
  for (const src of [a, b]) for (const d in src.daily) {
    const r = m.daily[d] || { best: 0, won: false };
    m.daily[d] = { best: Math.max(r.best, src.daily[d].best), won: r.won || src.daily[d].won };
  }
  m.t = Math.max(a.t || 0, b.t || 0);
  m.name = a.name || b.name; m.music = a.music; m.sound = a.sound;
  return m;
}
let save;
try { save = cleanSave(JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); }
catch (e) { save = cleanSave(null); }
function loadProfiles() {
  try { const p = JSON.parse(localStorage.getItem(PROFILES_KEY) || '{}'); return p && typeof p === 'object' ? p : {}; } catch (e) { return {}; }
}
function storeProfile() {
  const p = loadProfiles();
  p[save.name || ''] = save;
  const names = Object.keys(p).sort((x, y) => (p[y].t || 0) - (p[x].t || 0)).slice(0, 8);
  const out = {}; names.forEach(n => { out[n] = p[n]; });
  try { localStorage.setItem(PROFILES_KEY, JSON.stringify(out)); } catch (e) { /* 忽略 */ }
}
function persist(quiet) {
  if (!quiet) save.t = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* 無痕模式 */ }
  storeProfile();
  if (!quiet) Cloud.schedule();
}
// 換成另一份存檔，但保持同一個 save 物件（其他地方都直接引用它）
function replaceSave(s) {
  for (const k of Object.keys(save)) delete save[k];
  Object.assign(save, s);
}
function today() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
let freeComp = false;   // 秘密選關的練習模式：四隻貓咪夥伴都能選
const compUnlocked = c => freeComp || save.unlocked >= c.unlock;
const totalStars = s => Object.values(s.stars).reduce((a, b) => a + b, 0);
const topCleared = s => Object.keys(s.stars).reduce((m, k) => Math.max(m, +k), 0);
const esc = t => String(t).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/* ================= 雲端進度 + 線上排行榜（Firebase Realtime Database REST） =================
   /meow/s/<key> = { n: 名稱, v: 存檔 JSON 字串, d: 時間 }   ← 用同一個名稱就能讀回進度
   /meow/b/<key> = { n, r: 排名分數(星星×1000+最高關), st, lv, sc, tb, d }  ← 排行榜      */
const Cloud = (() => {
  const local = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1|)$/.test(location.hostname);
  const qp = local && typeof URLSearchParams !== 'undefined' ? new URLSearchParams(location.search).get('db') : '';
  const URL0 = String(qp || window.MEOW_DB_URL || '').replace(/\/+$/, '');
  const keyOf = n => Array.from(n).map(ch => ch.codePointAt(0).toString(36)).join('_');
  function req(path, query, opts) {
    opts = Object.assign({ cache: 'no-store' }, opts || {});
    let timer = 0;
    if (typeof AbortController !== 'undefined') { const c = new AbortController(); timer = setTimeout(() => c.abort(), 8000); opts.signal = c.signal; }
    if (opts.body) opts.headers = { 'Content-Type': 'application/json' };
    return fetch(URL0 + path + '.json' + (query || ''), opts)
      .then(r => { clearTimeout(timer); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  const cloudFields = s => { const o = Object.assign({}, s); delete o.name; delete o.music; delete o.sound; return o; };
  const C = {
    on: !!URL0, status: URL0 ? 'idle' : 'off', timer: 0, busy: null, again: false,
    keyOf,
    // 讀取某個名稱的雲端存檔：沒有 → null；連不上 → 丟出錯誤
    get(name) {
      return req('/meow/s/' + keyOf(name)).then(rec => {
        if (!rec || typeof rec.v !== 'string') return null;
        let o; try { o = JSON.parse(rec.v); } catch (e) { return null; }
        const s = cleanSave(o); s.name = name; return s;
      });
    },
    put(s) {
      const k = keyOf(s.name), st = totalStars(s), lv = topCleared(s);
      const sc = Object.values(s.best).reduce((a, b) => a + b, 0);
      return req('/meow/s/' + k, '', { method: 'PUT', body: JSON.stringify({ n: s.name, v: JSON.stringify(cloudFields(s)), d: { '.sv': 'timestamp' } }) })
        .then(() => req('/meow/b/' + k, '', { method: 'PUT', body: JSON.stringify({ n: s.name, r: st * 1000 + lv, st, lv, sc: Math.min(sc, 1e11), tb: s.timedBest, d: { '.sv': 'timestamp' } }) }));
    },
    // 先讀雲端 → 合併 → 再寫回去，所以不會用舊進度蓋掉新進度
    sync() {
      if (!URL0 || !save.name || typeof fetch !== 'function') return Promise.resolve(false);
      if (C.busy) { C.again = true; return C.busy; }
      const name = save.name;
      C.status = 'syncing';
      C.busy = C.get(name).then(cloud => {
        if (save.name !== name) return false;
        if (cloud) {
          const before = JSON.stringify(save), merged = mergeSave(save, cloud);
          replaceSave(merged); persist(true);
          if (JSON.stringify(save) !== before) onSaveChanged();
        }
        return C.put(save).then(() => { C.status = 'ok'; return true; });
      }).catch(() => { C.status = 'offline'; return false; })
        .then(v => { C.busy = null; if (C.again) { C.again = false; C.schedule(300); } return v; });
      return C.busy;
    },
    schedule(ms) {
      if (!URL0 || !save.name) return;
      clearTimeout(C.timer); C.timer = setTimeout(() => C.sync(), ms == null ? 1500 : ms);
    },
    board(field) {
      return req('/meow/b', `?orderBy=%22${field}%22&limitToLast=100`).then(obj => {
        const ok = e => e && typeof e.n === 'string' && e.n.length >= 1 && e.n.length <= 24 &&
          [e.st, e.lv, e.tb].every(v => typeof v === 'number' && isFinite(v) && v >= 0);
        return Object.values(obj || {}).filter(ok);
      });
    },
  };
  return C;
})();
// 雲端進度合併後有變化（例如在別台裝置玩過）→ 更新畫面
function onSaveChanged() {
  try { refreshCounters(); refreshPlayer(); if (scene === 'map') buildMap(); } catch (e) { /* 畫面還沒準備好 */ }
}

/* ================= 音效 ================= */
const Snd = {
  ac: null, step: 0, nextNote: 0,
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ac = new AC();
    this.master = this.ac.createGain(); this.master.gain.value = 0.7; this.master.connect(this.ac.destination);
    this.bus = this.ac.createGain(); this.bus.gain.value = save.sound ? 0.5 : 0; this.bus.connect(this.master);
    this.mus = this.ac.createGain(); this.mus.gain.value = save.music ? 0.14 : 0; this.mus.connect(this.master);
    this.nextNote = this.ac.currentTime + 0.15;
    setInterval(() => this.schedule(), 50);
  },
  setMusic(on) { save.music = on; persist(); if (this.mus) this.mus.gain.setTargetAtTime(on ? 0.14 : 0, this.ac.currentTime, 0.1); },
  setSound(on) { save.sound = on; persist(); if (this.bus) this.bus.gain.value = on ? 0.5 : 0; },
  tone(f, dur, type, vol, t, f2, bus) {
    const ac = this.ac; t = t || ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus || this.bus);
    o.start(t); o.stop(t + dur + 0.05);
  },
  noise(dur, vol, freq, t, q) {
    const ac = this.ac; t = t || ac.currentTime;
    if (!this.nbuf) {
      const n = ac.sampleRate;
      this.nbuf = ac.createBuffer(1, n, n);
      const d = this.nbuf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ac.createBufferSource(); s.buffer = this.nbuf;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1200; f.Q.value = q || 1;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.bus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  },
  meow(k) {
    const ac = this.ac, t = ac.currentTime;
    const o = ac.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(430 * k, t);
    o.frequency.linearRampToValueAtTime(790 * k, t + 0.12);
    o.frequency.linearRampToValueAtTime(540 * k, t + 0.44);
    const vib = ac.createOscillator(), vg = ac.createGain();
    vib.frequency.value = 7; vg.gain.value = 14 * k; vib.connect(vg); vg.connect(o.frequency);
    const f1 = ac.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 5;
    f1.frequency.setValueAtTime(900, t); f1.frequency.linearRampToValueAtTime(1550, t + 0.12); f1.frequency.linearRampToValueAtTime(800, t + 0.44);
    const f2 = ac.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 8;
    f2.frequency.setValueAtTime(2300, t); f2.frequency.linearRampToValueAtTime(2900, t + 0.15);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55, t + 0.05);
    g.gain.setValueAtTime(0.5, t + 0.26); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g); g.connect(this.bus);
    o.start(t); vib.start(t); o.stop(t + 0.52); vib.stop(t + 0.52);
  },
  play(name, p) {
    if (!this.ac || !save.sound) return;
    const t = this.ac.currentTime;
    const N = n => 523.25 * Math.pow(2, n / 12);
    switch (name) {
      case 'swap': this.tone(620, 0.08, 'sine', 0.14, t, 900); break;
      case 'nope': this.tone(300, 0.1, 'square', 0.05, t, 210); this.tone(250, 0.12, 'square', 0.045, t + 0.09, 160); break;
      case 'pop': {
        const sc = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
        const n = N(sc[clamp((p || 1) - 1, 0, sc.length - 1)]);
        this.tone(n, 0.15, 'triangle', 0.22, t); this.tone(n * 2, 0.1, 'sine', 0.07, t + 0.02); this.noise(0.05, 0.07, 3200, t);
        break;
      }
      case 'special': this.tone(N(7), 0.1, 'sine', 0.14, t); this.tone(N(12), 0.12, 'sine', 0.14, t + 0.07); this.tone(N(16 + (p || 0) * 2), 0.22, 'sine', 0.14, t + 0.14); break;
      case 'line': this.noise(0.3, 0.22, 2600, t, 0.7); this.tone(1300, 0.25, 'sawtooth', 0.04, t, 300); break;
      case 'bomb': this.tone(160, 0.45, 'sine', 0.5, t, 40); this.noise(0.4, 0.35, 600, t, 0.6); break;
      case 'color': for (let i = 0; i < 6; i++) this.tone(N(i * 3), 0.25, 'sine', 0.09, t + i * 0.04); this.noise(0.5, 0.1, 5000, t, 0.5); break;
      case 'plane': this.tone(500, 0.4, 'triangle', 0.08, t, 1400); this.noise(0.3, 0.07, 1800, t, 2); break;
      case 'ice': this.tone(2300, 0.08, 'sine', 0.09, t, 1500); this.noise(0.1, 0.13, 6000, t, 2); break;
      case 'crate': this.noise(0.12, 0.28, 420, t, 1.5); this.tone(180, 0.1, 'square', 0.045, t, 90); break;
      case 'unlock': this.tone(900, 0.08, 'triangle', 0.1, t, 1300); break;
      case 'hair': this.noise(0.15, 0.14, 900, t, 3); this.tone(p ? 220 : 420, 0.15, 'triangle', 0.08, t, p ? 120 : 700); break;
      case 'hammer': this.noise(0.15, 0.4, 300, t + 0.25, 1); this.tone(120, 0.2, 'sine', 0.4, t + 0.25, 60); break;
      case 'shuffle': for (let i = 0; i < 5; i++) this.tone(400 + i * 120, 0.06, 'triangle', 0.08, t + i * 0.05); break;
      case 'fever': [0, 4, 7, 12, 16, 19, 24, 28].forEach((n, i) => this.tone(N(n), 0.15, 'square', 0.045, t + i * 0.05)); break;
      case 'meow': this.meow(p === 2 ? 1.35 : p === 3 ? 1.12 : 1); break;
      case 'win': [0, 4, 7, 12, 16].forEach((n, i) => this.tone(N(n), 0.35, 'triangle', 0.2, t + i * 0.11)); break;
      case 'lose': [7, 5, 3, 0].forEach((n, i) => this.tone(N(n - 12), 0.4, 'triangle', 0.17, t + i * 0.18)); break;
      case 'star': this.tone(N(12 + (p || 0) * 4), 0.3, 'sine', 0.2, t); this.tone(N(19 + (p || 0) * 4), 0.3, 'sine', 0.11, t + 0.05); break;
      case 'click': this.tone(880, 0.05, 'sine', 0.11, t); break;
      case 'coin': this.tone(1320, 0.08, 'square', 0.05, t); this.tone(1760, 0.15, 'square', 0.05, t + 0.07); break;
    }
  },
  schedule() {
    if (!this.ac) return;
    const spb = 60 / 104 / 2;
    while (this.nextNote < this.ac.currentTime + 0.2) {
      if (save.music) this.musicStep(this.step % 64, this.nextNote, spb);
      this.nextNote += spb; this.step++;
    }
  },
  musicStep(s, t, spb) {
    const N = n => 523.25 * Math.pow(2, n / 12);
    const MEL = [7, null, 9, 7, 4, null, 2, 4, 7, null, 12, null, 9, null, null, null,
      9, null, 7, 9, 12, null, 9, 7, 4, null, 7, null, 2, null, null, null,
      7, null, 9, 7, 4, null, 2, 4, 7, null, 12, 14, 16, null, 14, 12,
      9, null, 7, 4, 2, null, 4, 2, 0, null, null, null, null, null, null, null];
    const CH = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]];
    const ch = CH[Math.floor(s / 16)];
    const m = MEL[s];
    if (m != null) this.tone(N(m), spb * 1.7, 'triangle', 0.22, t, null, this.mus);
    if (s % 4 === 0) this.tone(N(ch[0] - 24), spb * 3.5, 'sine', 0.35, t, null, this.mus);
    if (s % 4 === 2) ch.forEach(n => this.tone(N(n - 12), spb * 1.2, 'sine', 0.06, t, null, this.mus));
  },
};
document.addEventListener('visibilitychange', () => {
  if (!Snd.ac) return;
  if (document.hidden) Snd.ac.suspend(); else Snd.ac.resume();
});

/* ================= 美術（全部用程式畫） ================= */
// 六種物件：顏色（色相）、亮度、外形三者都拉開，縮小在手機上也一眼分得出來
//   0 小魚乾＝天藍・橫長魚形　1 肉球＝白底粉肉墊（最亮）　2 鈴鐺＝金黃・鐘形
//   3 貓薄荷＝鮮綠・尖葉　　　4 毛線球＝正紅・正圓　　　　5 老鼠玩具＝深紫（最暗）・水滴形
const PAL = [
  { m: '#2f9bff', d: '#0a4596', l: '#c4e6ff' },
  { m: '#ff8fb8', d: '#6e3550', l: '#ffe6f0' },
  { m: '#ffc61a', d: '#9a5f00', l: '#fff6b0' },
  { m: '#2fd152', d: '#0b6322', l: '#d2fbc0' },
  { m: '#ff3b3b', d: '#8f0a1a', l: '#ffb8a8' },
  { m: '#7048b8', d: '#24124d', l: '#cdb8f5' },
];
function rr(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath(); c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function circ(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); }
function ell(c, x, y, rx, ry, rot) { c.beginPath(); c.ellipse(x, y, rx, ry, rot || 0, 0, TAU); }
function rg(c, x0, y0, r0, x1, y1, r1, stops) {
  const g = c.createRadialGradient(x0, y0, r0, x1, y1, r1);
  stops.forEach(([o, col]) => g.addColorStop(o, col)); return g;
}
function lg(c, x0, y0, x1, y1, stops) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, col]) => g.addColorStop(o, col)); return g;
}
function fillStroke(c, fill, stroke, lw) {
  c.fillStyle = fill; c.fill();
  if (stroke) { c.lineWidth = lw || 4; c.strokeStyle = stroke; c.stroke(); }
}
function shine(c, x, y, rx, ry, rot, a) { ell(c, x, y, rx, ry, rot); c.fillStyle = `rgba(255,255,255,${a || 0.55})`; c.fill(); }
function shadow(c, y, rx) { ell(c, 0, y || 40, rx || 28, 6); c.fillStyle = 'rgba(40,10,40,.16)'; c.fill(); }
function star(c, x, y, R, r, n) {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / n, rad = i % 2 ? r : R;
    c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  c.closePath();
}
function pawShape(c, x, y, s, col, dark) {
  c.save(); c.translate(x, y); c.scale(s, s);
  ell(c, 0, 8, 13, 11); fillStroke(c, col, dark, 2.5);
  [[-14, -6, -0.4], [-5, -14, -0.12], [5, -14, 0.12], [14, -6, 0.4]].forEach(([px, py, rot]) => { ell(c, px, py, 5.5, 7, rot); fillStroke(c, col, dark, 2.5); });
  c.restore();
}

const PIECE_DRAW = [
  // 0 小魚乾：天藍色、橫向長條（整排看起來像一條條魚）
  (c, P) => {
    shadow(c, 38, 34);
    c.beginPath(); c.moveTo(20, 0); c.quadraticCurveTo(32, -6, 47, -26); c.quadraticCurveTo(39, 0, 47, 26); c.quadraticCurveTo(32, 6, 20, 0); c.closePath();
    fillStroke(c, P.m, P.d, 5);
    c.beginPath(); c.moveTo(-16, -17); c.quadraticCurveTo(-2, -36, 14, -16); c.closePath(); fillStroke(c, P.m, P.d, 4.5);
    ell(c, -8, 0, 36, 21); fillStroke(c, rg(c, -20, -10, 2, -8, 0, 38, [[0, P.l], [0.45, P.m], [1, '#1667c9']]), P.d, 5);
    ell(c, -6, 9, 24, 7); c.fillStyle = 'rgba(255,255,255,.55)'; c.fill();           // 白肚子
    c.beginPath(); c.arc(-20, 0, 14, -1.0, 1.0); c.lineWidth = 3.5; c.strokeStyle = P.d; c.stroke();
    c.globalAlpha = 0.5; c.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(0 + i * 8, -6, 5, -1.2, 1.2); c.stroke(); }
    c.globalAlpha = 1;
    circ(c, -30, -5, 7.5); fillStroke(c, '#fff', P.d, 2);
    circ(c, -31, -5, 4.4); c.fillStyle = '#0d1b33'; c.fill();
    circ(c, -32.6, -6.8, 1.7); c.fillStyle = '#fff'; c.fill();
    shine(c, -10, -12, 15, 4.5, -0.05, 0.7);
  },
  // 1 肉球：白色貓掌（最亮），四顆腳趾的輪廓，粉紅肉墊
  (c, P) => {
    shadow(c, 42, 32);
    const W = '#ffffff', E = '#f0dde5', O = P.d;
    const toes = [[-28, -6, -0.5], [-11, -25, -0.15], [11, -25, 0.15], [28, -6, 0.5]];
    // 先畫外框（粗）再填白，讓腳趾和掌心連成一個清楚的掌形
    const body = () => {
      c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(24, -2, 32, 26, 16, 34); c.bezierCurveTo(8, 38, -8, 38, -16, 34); c.bezierCurveTo(-32, 26, -24, -2, 0, 0); c.closePath();
    };
    c.lineWidth = 9; c.strokeStyle = O; c.lineJoin = 'round';
    body(); c.stroke(); toes.forEach(([x, y, r]) => { ell(c, x, y, 11, 13, r); c.stroke(); });
    const g = rg(c, -10, -10, 2, 0, 6, 48, [[0, W], [0.7, W], [1, E]]);
    body(); c.fillStyle = g; c.fill(); toes.forEach(([x, y, r]) => { ell(c, x, y, 11, 13, r); c.fillStyle = g; c.fill(); });
    const pk = '#ff7aa8', pd = '#c23a6e';
    c.beginPath(); c.moveTo(0, 8); c.bezierCurveTo(14, 7, 20, 22, 11, 27); c.bezierCurveTo(5, 30, -5, 30, -11, 27); c.bezierCurveTo(-20, 22, -14, 7, 0, 8);
    fillStroke(c, pk, pd, 2);
    toes.forEach(([x, y, r]) => { ell(c, x, y + 1, 6, 7.5, r); fillStroke(c, pk, pd, 2); shine(c, x - 1.5, y - 2, 2, 2.6, r, 0.8); });
    shine(c, -4, 14, 5, 2.4, 0, 0.7);
  },
  // 2 鈴鐺：金黃色的鐘形（圓頂＋外翻的鐘口），頭上綁紅蝴蝶結
  (c, P) => {
    shadow(c, 42, 32);
    const bell = () => {
      c.beginPath(); c.moveTo(-25, 18);
      c.bezierCurveTo(-27, -10, -18, -28, 0, -28); c.bezierCurveTo(18, -28, 27, -10, 25, 18);
      c.quadraticCurveTo(30, 22, 36, 28); c.quadraticCurveTo(0, 38, -36, 28); c.quadraticCurveTo(-30, 22, -25, 18); c.closePath();
    };
    bell(); fillStroke(c, lg(c, -30, 0, 30, 0, [[0, '#d18a00'], [0.3, P.l], [0.55, P.m], [1, '#c27a00']]), P.d, 5);
    c.beginPath(); c.moveTo(-27, 20); c.quadraticCurveTo(0, 27, 27, 20); c.lineWidth = 4; c.strokeStyle = P.d; c.stroke();
    circ(c, 0, 34, 6.5); fillStroke(c, '#ffe066', P.d, 3.5);
    // 蝴蝶結
    for (const sx of [-1, 1]) { c.beginPath(); c.moveTo(0, -31); c.lineTo(sx * 20, -44); c.lineTo(sx * 22, -25); c.closePath(); fillStroke(c, '#ff3b5c', '#8f0a2a', 3.5); }
    circ(c, 0, -31, 6); fillStroke(c, '#ff6b81', '#8f0a2a', 3);
    shine(c, -11, -8, 5, 12, 0.35, 0.75);
    star(c, 13, 4, 6, 2.2, 4); c.fillStyle = 'rgba(255,255,255,.9)'; c.fill();
  },
  // 3 貓薄荷：鮮綠色尖葉（上下都尖、斜放）
  (c, P) => {
    shadow(c, 42, 24);
    c.save(); c.rotate(0.4);
    c.beginPath(); c.moveTo(0, 46); c.lineTo(0, 32); c.lineWidth = 6; c.strokeStyle = P.d; c.stroke();
    c.beginPath(); c.moveTo(0, 36);
    c.bezierCurveTo(-34, 18, -30, -22, 0, -46); c.bezierCurveTo(30, -22, 34, 18, 0, 36);
    fillStroke(c, lg(c, -26, -26, 26, 26, [[0, P.l], [0.4, P.m], [1, '#159a35']]), P.d, 5);
    c.beginPath(); c.moveTo(0, 32); c.quadraticCurveTo(-3, -2, 0, -38); c.lineWidth = 3.5; c.strokeStyle = P.d; c.stroke();
    [[-20], [-6], [8]].forEach(([y]) => {
      c.beginPath(); c.moveTo(-1, y + 8); c.lineTo(-15, y - 3); c.moveTo(-1, y + 8); c.lineTo(14, y - 3); c.lineWidth = 3; c.stroke();
    });
    shine(c, -11, -12, 4.5, 13, 0.3, 0.6);
    c.restore();
  },
  // 4 毛線球：正紅色正圓，白色粗紋路＋一段線頭
  (c, P) => {
    shadow(c, 42, 30);
    c.beginPath(); c.moveTo(22, 26); c.bezierCurveTo(36, 40, 50, 28, 42, 44); c.lineWidth = 7; c.strokeStyle = P.d; c.stroke();
    c.lineWidth = 3.5; c.strokeStyle = P.m; c.stroke();
    circ(c, 0, 2, 35); fillStroke(c, rg(c, -12, -12, 3, 0, 2, 40, [[0, P.l], [0.45, P.m], [1, '#c4101f']]), P.d, 5);
    c.save(); circ(c, 0, 2, 32); c.clip();
    c.lineCap = 'round';
    [[-0.7, 0], [0.3, 7], [1.15, -5], [2.05, 4]].forEach(([a, off], i) => {
      ell(c, off, 2, 37, 13, a);
      c.lineWidth = i % 2 ? 4 : 3; c.strokeStyle = i % 2 ? 'rgba(255,255,255,.75)' : 'rgba(110,0,15,.55)'; c.stroke();
    });
    c.restore();
    circ(c, 0, 2, 35); c.lineWidth = 5; c.strokeStyle = P.d; c.stroke();
    shine(c, -13, -15, 10, 5, -0.6, 0.65);
  },
  // 5 老鼠玩具：深紫色（最暗）水滴形身體，大圓耳＋粉紅鼻子＋捲尾巴
  (c, P) => {
    shadow(c, 40, 32);
    c.beginPath(); c.moveTo(30, 16); c.bezierCurveTo(52, 22, 50, -8, 38, -12); c.lineWidth = 7; c.strokeStyle = P.d; c.stroke();
    c.lineWidth = 3.5; c.strokeStyle = '#ff8fb8'; c.stroke();
    [[0, -20, 15], [22, -15, 12]].forEach(([x, y, r]) => { circ(c, x, y, r); fillStroke(c, P.m, P.d, 4.5); circ(c, x, y, r * 0.55); c.fillStyle = '#ff9cc0'; c.fill(); });
    c.beginPath(); c.moveTo(-40, 12); c.quadraticCurveTo(-22, -24, 12, -17); c.quadraticCurveTo(42, -8, 36, 16);
    c.quadraticCurveTo(30, 33, 0, 31); c.quadraticCurveTo(-28, 29, -40, 12); c.closePath();
    fillStroke(c, rg(c, -6, -8, 3, 0, 6, 44, [[0, P.l], [0.45, P.m], [1, '#3a2275']]), P.d, 5);
    circ(c, -39, 12, 6.5); fillStroke(c, '#ff8fb8', '#a0285a', 2.5);
    circ(c, -18, 2, 6); c.fillStyle = '#fff'; c.fill();
    circ(c, -18.5, 2.5, 3.8); c.fillStyle = '#120826'; c.fill(); circ(c, -19.8, 1, 1.5); c.fillStyle = '#fff'; c.fill();
    c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,.75)';
    [[-6], [0], [6]].forEach(([dy]) => { c.beginPath(); c.moveTo(-36, 15 + dy * 0.3); c.lineTo(-50, 11 + dy); c.stroke(); });
    shine(c, 2, -9, 14, 4.5, -0.15, 0.55);
  },
];

function drawGem(c, k) { PIECE_DRAW[k](c, PAL[k]); }
function drawLine(c, k, dir) {
  c.save(); c.scale(0.9, 0.9); drawGem(c, k); c.restore();
  const P = PAL[k];
  c.save(); if (dir === 'v') c.rotate(Math.PI / 2);
  for (const y of [-11, 0, 11]) {
    c.beginPath(); c.moveTo(-34, y + 4); c.quadraticCurveTo(0, y - 5, 34, y + 4);
    c.lineWidth = 8; c.strokeStyle = P.d; c.stroke();
    c.lineWidth = 4.5; c.strokeStyle = '#fff'; c.stroke();
  }
  for (const s of [-1, 1]) {
    c.beginPath(); c.moveTo(s * 49, 0); c.lineTo(s * 37, -11); c.lineTo(s * 37, 11); c.closePath();
    fillStroke(c, '#fff', P.d, 3);
  }
  c.restore();
}
function drawBomb(c, k) {
  c.save(); c.scale(0.72, 0.72); drawGem(c, k); c.restore();
  circ(c, 0, 0, 41); c.lineWidth = 13; c.strokeStyle = '#8e1634'; c.stroke();
  c.lineWidth = 8; c.strokeStyle = '#ff4d6d'; c.stroke();
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * TAU - Math.PI / 2 + 0.3;
    circ(c, Math.cos(a) * 41, Math.sin(a) * 41, 2.4); c.fillStyle = '#ffe066'; c.fill();
  }
  circ(c, 0, 42, 10); fillStroke(c, rg(c, -3, 38, 1, 0, 42, 11, [[0, '#fff5b5'], [0.6, '#ffd43b'], [1, '#b0820a']]), '#8a6400', 2.5);
  c.beginPath(); c.moveTo(-6, 42); c.lineTo(6, 42); c.lineWidth = 2; c.stroke();
}
function drawPlane(c, k) {
  const P = PAL[k];
  shadow(c, 42, 26);
  c.save(); c.rotate(-0.32);
  c.beginPath(); c.moveTo(-44, 6); c.lineTo(44, -20); c.lineTo(-6, 14); c.closePath(); fillStroke(c, P.l, P.d, 4);
  c.beginPath(); c.moveTo(44, -20); c.lineTo(-6, 14); c.lineTo(2, 38); c.closePath(); fillStroke(c, P.m, P.d, 4);
  c.beginPath(); c.moveTo(44, -20); c.lineTo(-14, 24); c.lineTo(-6, 14); c.closePath(); fillStroke(c, P.d, P.d, 2);
  pawShape(c, -12, 2, 0.45, '#fff', P.d);
  c.restore();
  c.lineWidth = 3.5; c.strokeStyle = 'rgba(255,255,255,.9)';
  [[-44, 20, -30, 20], [-46, 30, -36, 30]].forEach(([a, b, x, y]) => { c.beginPath(); c.moveTo(a, b); c.lineTo(x, y); c.stroke(); });
}
function drawColorBall(c) {
  shadow(c, 42, 30);
  for (const s of [-1, 1]) {
    c.beginPath(); c.moveTo(s * 32, -14); c.lineTo(s * 28, -46); c.lineTo(s * 8, -32); c.closePath(); fillStroke(c, '#ff8cc0', '#9b2a68', 4);
    c.beginPath(); c.moveTo(s * 26, -20); c.lineTo(s * 25, -38); c.lineTo(s * 14, -30); c.closePath(); c.fillStyle = '#ffd1e6'; c.fill();
  }
  for (let i = 0; i < 6; i++) {
    c.beginPath(); c.moveTo(0, 4); c.arc(0, 4, 37, i * TAU / 6 - Math.PI / 2, (i + 1) * TAU / 6 - Math.PI / 2); c.closePath();
    c.fillStyle = PAL[i].m; c.fill();
  }
  circ(c, 0, 4, 37); c.lineWidth = 4; c.strokeStyle = '#5a2d6e'; c.stroke();
  circ(c, 0, 6, 23); fillStroke(c, '#fff8ef', '#5a2d6e', 3);
  c.lineWidth = 3; c.strokeStyle = '#3a2030';
  c.beginPath(); c.arc(-9, 3, 4.5, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
  c.beginPath(); c.arc(9, 3, 4.5, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
  c.beginPath(); c.arc(-3.5, 11, 3.5, 0.1, Math.PI - 0.1); c.arc(3.5, 11, 3.5, 0.1, Math.PI - 0.1); c.stroke();
  ell(c, -15, 12, 4.5, 2.8); ell(c, 15, 12, 4.5, 2.8); c.fillStyle = 'rgba(255,120,160,.6)'; c.fill();
  shine(c, -18, -16, 9, 4, -0.7, 0.7);
  star(c, 30, -30, 7, 2.5, 4); c.fillStyle = '#fff'; c.fill();
}
function drawKitten(c) {
  shadow(c, 42, 30);
  const fur = '#fff1dc', line = '#c07a3c';
  for (const s of [-1, 1]) {
    c.beginPath(); c.moveTo(s * 34, -6); c.lineTo(s * 30, -42); c.lineTo(s * 6, -28); c.closePath(); fillStroke(c, s < 0 ? '#ffb366' : fur, line, 4);
    c.beginPath(); c.moveTo(s * 28, -12); c.lineTo(s * 27, -33); c.lineTo(s * 14, -26); c.closePath(); c.fillStyle = '#ffb3c8'; c.fill();
  }
  ell(c, 0, 6, 38, 32); fillStroke(c, rg(c, -10, -6, 4, 0, 6, 42, [[0, '#fffaf2'], [0.7, fur], [1, '#f3d2a6']]), line, 4);
  c.save(); ell(c, 0, 6, 36, 30); c.clip();
  ell(c, -18, -18, 20, 15, 0.3); c.fillStyle = '#ffb366'; c.fill();
  c.restore();
  for (const s of [-1, 1]) {
    ell(c, s * 14, 4, 8, 9); c.fillStyle = '#3a2418'; c.fill();
    circ(c, s * 14 - 3, 0, 3.2); c.fillStyle = '#fff'; c.fill();
    circ(c, s * 14 + 2.5, 7, 1.6); c.fill();
    ell(c, s * 24, 16, 6, 3.5); c.fillStyle = 'rgba(255,130,160,.55)'; c.fill();
  }
  c.beginPath(); c.moveTo(-4, 13); c.lineTo(4, 13); c.lineTo(0, 17); c.closePath(); c.fillStyle = '#ff7b9c'; c.fill();
  c.lineWidth = 2.5; c.strokeStyle = '#7a4520';
  c.beginPath(); c.arc(-4, 18, 4, 0.2, Math.PI - 0.4); c.stroke(); c.beginPath(); c.arc(4, 18, 4, 0.4, Math.PI - 0.2); c.stroke();
  c.lineWidth = 1.6; c.strokeStyle = 'rgba(120,70,40,.55)';
  for (const s of [-1, 1]) for (const dy of [-3, 3]) { c.beginPath(); c.moveTo(s * 26, 15 + dy * 0.4); c.lineTo(s * 44, 12 + dy * 1.6); c.stroke(); }
  c.save(); c.translate(22, -26); c.rotate(0.3);
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0, 0); c.lineTo(s * 13, -7); c.lineTo(s * 13, 7); c.closePath(); fillStroke(c, '#ff4d6d', '#a3193a', 2.5); }
  circ(c, 0, 0, 4.5); fillStroke(c, '#ff4d6d', '#a3193a', 2.5);
  c.restore();
}
function drawCrate(c, hp) {
  shadow(c, 44, 40);
  const body = lg(c, 0, -40, 0, 44, [[0, '#e6b277'], [1, '#b87a42']]);
  if (hp === 1) {
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(s * 22, -30); c.lineTo(s * 18, -48); c.lineTo(s * 6, -34); c.closePath(); fillStroke(c, '#ffa94d', '#a85a18', 3);
    }
  }
  rr(c, -42, -34, 84, 78, 8); fillStroke(c, body, '#74441c', 4);
  rr(c, -46, -40, 92, 16, 6); fillStroke(c, '#f2c891', '#74441c', 4);
  c.beginPath(); c.moveTo(0, -40); c.lineTo(0, -24); c.lineWidth = 3; c.strokeStyle = '#74441c'; c.stroke();
  if (hp >= 2) { c.fillStyle = 'rgba(255,244,214,.9)'; c.fillRect(-9, -39, 18, 82); c.strokeStyle = 'rgba(116,68,28,.35)'; c.lineWidth = 2; c.strokeRect(-9, -39, 18, 82); }
  if (hp >= 3) { c.fillStyle = 'rgba(255,244,214,.9)'; c.fillRect(-41, 2, 82, 15); c.strokeRect(-41, 2, 82, 15);
    for (const [x, y] of [[-42, -24], [36, -24], [-42, 36], [36, 36]]) { c.fillStyle = '#8a5428'; c.fillRect(x, y, 6, 8); } }
  c.globalAlpha = 0.35; pawShape(c, hp >= 2 ? -24 : 0, hp >= 3 ? 28 : 12, 0.6, '#74441c', null); c.globalAlpha = 1;
  if (hp === 1) { c.beginPath(); c.moveTo(-30, -6); c.lineTo(-20, 4); c.lineTo(-26, 14); c.lineWidth = 2.5; c.strokeStyle = '#74441c'; c.stroke(); }
}
function drawHair(c) {
  shadow(c, 42, 30);
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU, rr2 = 26 + (i % 3) * 3;
    circ(c, Math.cos(a) * rr2, Math.sin(a) * (rr2 - 3) + 4, 11); c.fillStyle = i % 2 ? '#9aa0ab' : '#8a909c'; c.fill();
  }
  circ(c, 0, 4, 30); c.fillStyle = rg(c, -8, -8, 3, 0, 4, 34, [[0, '#dfe2e8'], [1, '#8f95a1']]); c.fill();
  c.lineWidth = 2; c.strokeStyle = 'rgba(80,85,100,.4)';
  for (let i = 0; i < 9; i++) { const a = i * 0.7; c.beginPath(); c.moveTo(Math.cos(a) * 18, Math.sin(a) * 18 + 4); c.lineTo(Math.cos(a) * 30, Math.sin(a) * 28 + 4); c.stroke(); }
  for (const s of [-1, 1]) {
    circ(c, s * 11, 4, 8); fillStroke(c, '#fff', '#454a56', 2.5);
    circ(c, s * 10, 6, 4); c.fillStyle = '#23262e'; c.fill();
    c.beginPath(); c.moveTo(s * 20, -9); c.lineTo(s * 4, -4); c.lineWidth = 4.5; c.strokeStyle = '#3a3e48'; c.stroke();
  }
  c.beginPath(); c.arc(0, 24, 7, Math.PI + 0.5, -0.5); c.lineWidth = 3; c.strokeStyle = '#3a3e48'; c.stroke();
}
function drawLock(c) {
  c.lineCap = 'round';
  const strands = [[-46, -32, 0, -10, 46, 30], [-46, 30, 0, 10, 46, -32], [-48, 2, 0, 14, 48, -4]];
  for (const [x0, y0, cx, cy, x1, y1] of strands) {
    c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(cx, cy, x1, y1);
    c.lineWidth = 11; c.strokeStyle = '#a4245f'; c.stroke();
    c.lineWidth = 7; c.strokeStyle = '#ff7eb6'; c.stroke();
    c.lineWidth = 2; c.strokeStyle = '#ffd1e6'; c.stroke();
  }
  for (const s of [-1, 1]) { ell(c, s * 10, -4, 10, 6, s * 0.5); fillStroke(c, '#ff7eb6', '#a4245f', 3); }
  circ(c, 0, 0, 7); fillStroke(c, '#ff5fa2', '#a4245f', 3);
}
function drawIce(c, n) {
  rr(c, -49, -49, 98, 98, 16);
  c.fillStyle = n >= 2 ? 'rgba(96,180,250,.82)' : 'rgba(170,224,255,.72)'; c.fill();
  c.lineWidth = 3.5; c.strokeStyle = 'rgba(255,255,255,.9)'; c.stroke();
  c.save(); rr(c, -49, -49, 98, 98, 16); c.clip();
  c.fillStyle = 'rgba(255,255,255,.35)';
  c.beginPath(); c.moveTo(-50, -10); c.lineTo(-10, -50); c.lineTo(10, -50); c.lineTo(-50, 10); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(-50, 26); c.lineTo(26, -50); c.lineTo(32, -50); c.lineTo(-50, 32); c.closePath(); c.fill();
  if (n >= 2) {
    c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(20, 48); c.lineTo(28, 24); c.lineTo(44, 14); c.moveTo(28, 24); c.lineTo(18, 10); c.stroke();
    rr(c, -42, -42, 84, 84, 12); c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,.5)'; c.stroke();
  }
  c.restore();
}
// 貓抓板：深色木框＋瓦楞紙條紋＋爪痕；2 層多綁麻繩
function drawScratch(c, hp) {
  shadow(c, 44, 40);
  rr(c, -44, -42, 88, 86, 12); fillStroke(c, lg(c, 0, -42, 0, 44, [[0, '#8a5a3a'], [1, '#5e3a22']]), '#2e1a0c', 5);
  rr(c, -35, -33, 70, 68, 8); c.fillStyle = '#d9b07a'; c.fill();
  c.save(); rr(c, -35, -33, 70, 68, 8); c.clip();
  c.lineWidth = 3; c.strokeStyle = 'rgba(110,70,30,.55)';
  for (let y = -30; y <= 34; y += 7) { c.beginPath(); c.moveTo(-36, y); c.lineTo(36, y); c.stroke(); }
  c.lineWidth = 4; c.strokeStyle = '#7a4a22';
  for (const dx of [-12, 0, 12]) { c.beginPath(); c.moveTo(dx - 12, -22); c.quadraticCurveTo(dx - 2, 0, dx + 10, 24); c.stroke(); }
  c.restore();
  if (hp >= 2) {
    for (const y of [-20, 18]) {
      rr(c, -46, y - 7, 92, 14, 6); fillStroke(c, lg(c, 0, y - 7, 0, y + 7, [[0, '#f3d9a4'], [1, '#c79a52']]), '#6e4a1c', 3);
      c.lineWidth = 2; c.strokeStyle = 'rgba(110,74,28,.6)';
      for (let x = -40; x <= 40; x += 8) { c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x + 5, y + 6); c.stroke(); }
    }
  }
}
// 魔法罐頭：銀色罐身＋目標顏色的標籤，標籤中間印上那種物件
function drawCan(c, k) {
  shadow(c, 44, 34);
  const P = PAL[k];
  rr(c, -34, -32, 68, 74, 10); fillStroke(c, lg(c, -34, 0, 34, 0, [[0, '#8f97a6'], [0.35, '#f4f6fa'], [0.6, '#c9ced8'], [1, '#7c8494']]), '#3c4250', 4);
  ell(c, 0, -32, 34, 10); fillStroke(c, lg(c, -34, 0, 34, 0, [[0, '#b9bfcb'], [0.5, '#ffffff'], [1, '#a2a9b6']]), '#3c4250', 4);
  ell(c, 0, -32, 24, 6); c.lineWidth = 2.5; c.strokeStyle = 'rgba(60,66,80,.6)'; c.stroke();
  c.beginPath(); c.moveTo(14, -34); c.quadraticCurveTo(30, -46, 34, -38); c.lineWidth = 4; c.strokeStyle = '#3c4250'; c.stroke();
  rr(c, -34, -14, 68, 42, 4); fillStroke(c, lg(c, 0, -14, 0, 28, [[0, P.l], [0.4, P.m], [1, P.d]]), P.d, 3);
  circ(c, 0, 7, 19); fillStroke(c, '#fffaf0', P.d, 3);
  c.save(); c.translate(0, 7); c.scale(0.3, 0.3); drawGem(c, k); c.restore();
  for (const s of [-1, 1]) { star(c, s * 24, -4, 4, 1.5, 4); c.fillStyle = '#fff'; c.fill(); }
}
// 老鼠大王（2×2）：灰色大老鼠、金色皇冠、紅色披風、手拿毛線權杖
function drawBoss(c, angry) {
  shadow(c, 92, 70);
  c.beginPath(); c.moveTo(-70, 88); c.quadraticCurveTo(-80, 10, -30, -10); c.lineTo(30, -10); c.quadraticCurveTo(80, 10, 70, 88); c.closePath();
  fillStroke(c, lg(c, 0, -10, 0, 88, [[0, '#ff4d6d'], [1, '#9e1032']]), '#5e0a20', 5);
  c.beginPath(); c.moveTo(-34, -4); c.quadraticCurveTo(0, 14, 34, -4); c.lineTo(30, 6); c.quadraticCurveTo(0, 24, -30, 6); c.closePath(); fillStroke(c, '#ffffff', '#9a8f9e', 3);
  for (const x of [-20, -4, 12, 26]) { circ(c, x, 8, 2.2); c.fillStyle = '#2a2230'; c.fill(); }
  ell(c, 0, 50, 46, 40); fillStroke(c, rg(c, -14, 34, 6, 0, 50, 56, [[0, '#d7d4de'], [1, '#8b8697']]), '#3d3846', 5);
  ell(c, 0, 58, 28, 26); c.fillStyle = 'rgba(255,255,255,.35)'; c.fill();
  for (const s of [-1, 1]) {
    circ(c, s * 42, -48, 26); fillStroke(c, '#a9a4b4', '#3d3846', 5);
    circ(c, s * 42, -48, 15); c.fillStyle = '#ffb3c8'; c.fill();
  }
  ell(c, 0, -26, 50, 40); fillStroke(c, rg(c, -16, -40, 6, 0, -26, 56, [[0, '#e2dfe8'], [1, '#928d9e']]), '#3d3846', 5);
  c.beginPath(); c.moveTo(-50, -24); c.quadraticCurveTo(-72, -10, -64, 4); c.quadraticCurveTo(-46, 0, -40, -10); c.closePath(); fillStroke(c, '#c9c5d2', '#3d3846', 4);
  circ(c, -66, -2, 8); fillStroke(c, '#ff7aa8', '#a0285a', 3);
  for (const s of [-1, 1]) {
    const ex = s * 18 - 8, ey = -32;
    ell(c, ex, ey, 10, 12); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#3d3846'; c.stroke();
    circ(c, ex - 2, ey + 2, 6); c.fillStyle = angry ? '#d6002e' : '#1a1420'; c.fill();
    circ(c, ex - 4, ey - 1, 2); c.fillStyle = '#fff'; c.fill();
    c.beginPath(); c.moveTo(ex - 12, ey - 15 + (s > 0 ? 4 : 0) * (angry ? 1 : 0)); c.lineTo(ex + 10, ey - 13 - (s < 0 ? 4 : 0) * (angry ? 1 : 0)); c.lineWidth = 5; c.strokeStyle = '#3d3846'; c.stroke();
  }
  c.beginPath(); c.moveTo(-40, -8); c.quadraticCurveTo(-26, 4, -14, -6); c.lineWidth = 3.5; c.strokeStyle = '#3d3846'; c.stroke();
  c.fillStyle = '#fff'; c.fillRect(-32, -6, 6, 7); c.strokeRect(-32, -6, 6, 7);
  c.lineWidth = 2; c.strokeStyle = 'rgba(40,30,50,.6)';
  for (const dy of [-5, 0, 5]) { c.beginPath(); c.moveTo(-56, -6 + dy * 0.3); c.lineTo(-86, -12 + dy * 1.6); c.stroke(); }
  // 皇冠
  c.beginPath(); c.moveTo(-30, -60); c.lineTo(-34, -96); c.lineTo(-16, -76); c.lineTo(0, -102); c.lineTo(16, -76); c.lineTo(34, -96); c.lineTo(30, -60); c.closePath();
  fillStroke(c, lg(c, 0, -102, 0, -60, [[0, '#fff3a0'], [0.5, '#ffc61a'], [1, '#d18a00']]), '#7a4a00', 4);
  for (const [x, y, col] of [[0, -72, '#ff3b5c'], [-20, -68, '#2f9bff'], [20, -68, '#2fd152']]) { circ(c, x, y, 5); fillStroke(c, col, '#5a2a00', 2); }
  // 權杖
  c.beginPath(); c.moveTo(56, 80); c.lineTo(76, 10); c.lineWidth = 7; c.strokeStyle = '#7a4a00'; c.stroke();
  c.lineWidth = 4; c.strokeStyle = '#ffc61a'; c.stroke();
  circ(c, 78, 4, 14); fillStroke(c, rg(c, 72, -2, 2, 78, 4, 16, [[0, '#ffb8a8'], [1, '#ff3b3b']]), '#8f0a1a', 4);
  for (const s of [-1, 1]) { ell(c, s * 28, 82, 16, 9); fillStroke(c, '#a9a4b4', '#3d3846', 4); }
}
// 倒數毛球炸彈的圖示（目標用）
function drawBombIcon(c) {
  shadow(c, 42, 30);
  c.beginPath(); c.moveTo(14, -26); c.quadraticCurveTo(26, -44, 36, -40); c.lineWidth = 6; c.strokeStyle = '#5a4a3a'; c.stroke();
  star(c, 38, -40, 11, 4, 6); c.fillStyle = '#ffd43b'; c.fill(); star(c, 38, -40, 6, 2, 6); c.fillStyle = '#ff6b00'; c.fill();
  circ(c, 0, 6, 34); fillStroke(c, rg(c, -10, -6, 3, 0, 6, 38, [[0, '#7a7a8a'], [1, '#22222c']]), '#0c0c12', 5);
  circ(c, 0, 8, 20); fillStroke(c, '#fff', '#22222c', 3);
  for (const sx of [-1, 1]) { ell(c, sx * 7, 6, 3.2, 4.2); c.fillStyle = '#22222c'; c.fill(); }
  c.beginPath(); c.arc(0, 13, 5, 0.2, Math.PI - 0.2); c.lineWidth = 2.5; c.strokeStyle = '#22222c'; c.stroke();
  shine(c, -14, -12, 8, 4, -0.6, 0.5);
}
// 腳印（地毯格上的印記、目標圖示）
function drawPawPrint(c, col) {
  pawShape(c, 0, 4, 1.45, col || '#ff7aa8', null);
}
const CATS = {
  mochi: { fur: '#ffa94d', fur2: '#ffd08a', line: '#a8551a', stripe: '#e8590c', ear: '#ffc2cf', eye: '#3a2414', iris: null },
  pudding: { fur: '#fffaf2', fur2: '#ffffff', line: '#9a7a62', patchA: '#ff922b', patchB: '#3b3b45', ear: '#ffc2cf', eye: '#2a3a20', iris: '#6ab04c' },
  sesame: { fur: '#383846', fur2: '#55556a', line: '#15151c', ear: '#ff8fab', eye: '#15151c', iris: '#ffd43b', slit: true },
  snow: { fur: '#ffffff', fur2: '#f2f6ff', line: '#9aa7c0', ear: '#ffc2cf', eye: '#1b3a66', iris: '#74c0fc' },
};
function drawCat(c, id, blink, happy) {
  const C = CATS[id];
  for (const s of [-1, 1]) {
    c.beginPath(); c.moveTo(s * 38, -8); c.lineTo(s * 34, -46); c.lineTo(s * 6, -32); c.closePath();
    let earCol = C.fur;
    if (id === 'pudding') earCol = s < 0 ? C.patchA : C.patchB;
    fillStroke(c, earCol, C.line, 4);
    c.beginPath(); c.moveTo(s * 31, -14); c.lineTo(s * 30, -37); c.lineTo(s * 15, -29); c.closePath(); c.fillStyle = C.ear; c.fill();
  }
  ell(c, 0, 6, 42, 36); fillStroke(c, rg(c, -12, -8, 4, 0, 6, 46, [[0, C.fur2], [0.75, C.fur], [1, C.fur]]), C.line, 4);
  c.save(); ell(c, 0, 6, 40, 34); c.clip();
  if (id === 'mochi') {
    c.fillStyle = C.stripe;
    for (const x of [-12, 0, 12]) { c.beginPath(); c.moveTo(x - 4, -30); c.lineTo(x + 4, -30); c.lineTo(x, -16); c.closePath(); c.fill(); }
    for (const s of [-1, 1]) for (const y of [0, 9]) { c.beginPath(); c.moveTo(s * 42, y - 3); c.lineTo(s * 30, y); c.lineTo(s * 42, y + 3); c.closePath(); c.fill(); }
  } else if (id === 'pudding') {
    ell(c, -24, -18, 20, 16, 0.3); c.fillStyle = C.patchA; c.fill();
    ell(c, 26, -20, 16, 14, -0.3); c.fillStyle = C.patchB; c.fill();
  }
  ell(c, 0, 22, 22, 14); c.fillStyle = id === 'sesame' ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.65)'; c.fill();
  c.restore();
  for (const s of [-1, 1]) {
    const ex = s * 16, ey = 2;
    if (blink || happy) {
      c.beginPath(); c.arc(ex, ey + 2, 7, Math.PI * 1.15, Math.PI * 1.85); c.lineWidth = 3.5; c.strokeStyle = id === 'sesame' ? '#ffd43b' : C.eye; c.stroke();
    } else {
      ell(c, ex, ey, 8.5, 10); c.fillStyle = C.iris || C.eye; c.fill();
      if (C.iris) { if (C.slit) ell(c, ex, ey, 2.4, 8); else circ(c, ex, ey + 1, 5); c.fillStyle = C.eye; c.fill(); }
      circ(c, ex - 3, ey - 4, 3.2); c.fillStyle = '#fff'; c.fill();
      circ(c, ex + 3, ey + 4, 1.5); c.fill();
    }
    ell(c, s * 27, 16, 6.5, 3.8); c.fillStyle = 'rgba(255,120,150,.5)'; c.fill();
  }
  c.beginPath(); c.moveTo(-5, 13); c.lineTo(5, 13); c.lineTo(0, 18); c.closePath(); c.fillStyle = '#ff7b9c'; c.fill();
  c.lineWidth = 2.8; c.strokeStyle = id === 'sesame' ? '#c9c9d6' : '#5a3a2a';
  c.beginPath(); c.arc(-4.5, 19, 4.5, 0.2, Math.PI - 0.3); c.stroke();
  c.beginPath(); c.arc(4.5, 19, 4.5, 0.3, Math.PI - 0.2); c.stroke();
  if (happy) { c.beginPath(); c.arc(0, 23, 6, 0, Math.PI); c.fillStyle = '#ff6f91'; c.fill(); }
  c.lineWidth = 1.8; c.strokeStyle = id === 'sesame' ? 'rgba(220,220,235,.6)' : 'rgba(90,60,40,.45)';
  for (const s of [-1, 1]) for (const dy of [-3, 3]) { c.beginPath(); c.moveTo(s * 28, 17 + dy * 0.4); c.lineTo(s * 48, 13 + dy * 1.7); c.stroke(); }
}
const ICON_DRAW = {
  star: c => { star(c, 0, 4, 44, 20, 5); fillStroke(c, rg(c, -10, -10, 4, 0, 4, 48, [[0, '#fff3a0'], [0.6, '#ffc61a'], [1, '#e08a00']]), '#a35d00', 4);
    shine(c, -12, -10, 8, 4, -0.6, 0.6); },
  starOff: c => { star(c, 0, 4, 44, 20, 5); fillStroke(c, '#e5dff0', '#a69cb8', 4); },
  coin: c => { circ(c, 0, 0, 42); fillStroke(c, rg(c, -12, -12, 4, 0, 0, 46, [[0, '#fff3a0'], [0.6, '#ffc61a'], [1, '#d98200']]), '#9a5a00', 5);
    circ(c, 0, 0, 31); c.lineWidth = 3; c.strokeStyle = 'rgba(154,90,0,.5)'; c.stroke(); pawShape(c, 0, 2, 1.25, '#e69500', '#9a5a00'); },
  hammer: c => { c.save(); c.rotate(-0.6);
    rr(c, -6, -8, 12, 56, 5); fillStroke(c, lg(c, -6, 0, 6, 0, [[0, '#e0a868'], [1, '#a8682e']]), '#6a3a14', 4);
    rr(c, -34, -40, 68, 34, 12); fillStroke(c, lg(c, 0, -40, 0, -6, [[0, '#ff9ccb'], [1, '#e0458e']]), '#8e1f55', 4);
    pawShape(c, 20, -23, 0.5, '#fff', null); shine(c, -14, -32, 12, 4, 0, 0.5); c.restore(); },
  glove: c => { circ(c, 0, 4, 38); fillStroke(c, rg(c, -10, -10, 4, 0, 4, 42, [[0, '#d7ecff'], [1, '#6aaef0']]), '#2a5d9a', 4);
    c.lineWidth = 7; c.strokeStyle = '#fff'; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-18, -6); c.lineTo(18, -6); c.moveTo(10, -14); c.lineTo(18, -6); c.lineTo(10, 2); c.stroke();
    c.beginPath(); c.moveTo(18, 14); c.lineTo(-18, 14); c.moveTo(-10, 6); c.lineTo(-18, 14); c.lineTo(-10, 22); c.stroke(); },
  shuffle: c => { circ(c, 0, 4, 38); fillStroke(c, rg(c, -10, -10, 4, 0, 4, 42, [[0, '#e6fbd9'], [1, '#62c46a']]), '#24753a', 4);
    c.lineWidth = 7; c.strokeStyle = '#fff'; c.lineCap = 'round';
    c.beginPath(); c.arc(0, 4, 20, -2.6, 0.2); c.stroke(); c.beginPath(); c.moveTo(20, 10); c.lineTo(22, -4); c.lineTo(10, 2); c.stroke();
    c.beginPath(); c.arc(0, 4, 20, 0.6, 3.4); c.stroke(); c.beginPath(); c.moveTo(-20, -2); c.lineTo(-22, 12); c.lineTo(-10, 6); c.stroke(); },
  moves5: c => { circ(c, 0, 4, 40); fillStroke(c, rg(c, -10, -10, 4, 0, 4, 44, [[0, '#ffe3f1'], [1, '#ff7eb6']]), '#a4245f', 4);
    pawShape(c, -14, 0, 0.7, '#fff', '#a4245f');
    c.font = `900 34px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 6; c.strokeStyle = '#a4245f';
    c.strokeText('+5', 14, 10); c.fillStyle = '#fff'; c.fillText('+5', 14, 10); },
  chest: c => { shadow(c, 44, 40);
    rr(c, -42, -6, 84, 46, 8); fillStroke(c, lg(c, 0, -6, 0, 40, [[0, '#c98a4b'], [1, '#8a5224']]), '#5a3010', 4);
    c.beginPath(); c.moveTo(-42, -6); c.quadraticCurveTo(-42, -38, 0, -38); c.quadraticCurveTo(42, -38, 42, -6); c.closePath();
    fillStroke(c, lg(c, 0, -38, 0, -6, [[0, '#e0a868'], [1, '#a8682e']]), '#5a3010', 4);
    c.fillStyle = '#ffd43b'; c.fillRect(-42, -10, 84, 8); c.fillRect(-6, -38, 12, 78);
    rr(c, -10, -14, 20, 20, 5); fillStroke(c, '#ffe066', '#9a5a00', 3); pawShape(c, 0, -4, 0.3, '#9a5a00', null); },
  chestOpen: c => { shadow(c, 44, 40);
    c.beginPath(); c.moveTo(-42, -10); c.quadraticCurveTo(-40, -50, 0, -52); c.quadraticCurveTo(40, -50, 42, -10); c.closePath();
    fillStroke(c, '#8a5224', '#5a3010', 4);
    rr(c, -42, -6, 84, 46, 8); fillStroke(c, lg(c, 0, -6, 0, 40, [[0, '#c98a4b'], [1, '#8a5224']]), '#5a3010', 4);
    c.fillStyle = '#ffd43b'; c.fillRect(-42, -6, 84, 8); },
  ice: c => drawIce(c, 2),
  crate: c => drawCrate(c, 2),
  hair: c => drawHair(c),
  kitten: c => drawKitten(c),
  score: c => ICON_DRAW.star(c),
  lock: c => { circ(c, 0, 0, 40); c.fillStyle = '#fff'; c.fill(); drawGem(c, 4); drawLock(c); },
  board: c => drawScratch(c, 2),
  can: c => drawCan(c, 0),
  boss: c => { c.scale(0.46, 0.46); c.translate(0, 8); drawBoss(c); },
  bomb: c => drawBombIcon(c),
  paint: c => { rr(c, -44, -44, 88, 88, 16); fillStroke(c, '#ffe1ee', '#ff7aa8', 4); drawPawPrint(c, '#ff5f9e'); },
};
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function sprite(size, fn) {
  const cv = makeCanvas(size, size), c = cv.getContext('2d');
  c.translate(size / 2, size / 2); c.scale(size / 100, size / 100);
  c.lineJoin = 'round'; c.lineCap = 'round';
  fn(c);
  return cv;
}
let S = {}, spriteSize = 0;
function buildSprites(px) {
  if (px === spriteSize) return;
  spriteSize = px;
  S = {};
  for (let k = 0; k < 6; k++) {
    S['g' + k] = sprite(px, c => drawGem(c, k));
    S['g' + k + 'h'] = sprite(px, c => drawLine(c, k, 'h'));
    S['g' + k + 'v'] = sprite(px, c => drawLine(c, k, 'v'));
    S['g' + k + 'bomb'] = sprite(px, c => drawBomb(c, k));
    S['g' + k + 'plane'] = sprite(px, c => drawPlane(c, k));
  }
  S.color = sprite(px, drawColorBall);
  S.kitten = sprite(px, drawKitten);
  for (let h = 1; h <= 3; h++) S['crate' + h] = sprite(px, c => drawCrate(c, h));
  S.hair = sprite(px, drawHair);
  S.lock = sprite(px, drawLock);
  S.board1 = sprite(px, c => drawScratch(c, 1)); S.board2 = sprite(px, c => drawScratch(c, 2));
  for (let k = 0; k < 6; k++) S['can' + k] = sprite(px, c => drawCan(c, k));
  S.bossBody = sprite(px * 2, c => { c.scale(0.5, 0.5); drawBoss(c, false); });
  S.bossAngry = sprite(px * 2, c => { c.scale(0.5, 0.5); drawBoss(c, true); });
  S.pawprint = sprite(px, c => drawPawPrint(c, 'rgba(255,95,158,.55)'));
  S.board = S.board2; S.can = S.can0; S.boss = sprite(px, ICON_DRAW.boss); S.bomb = sprite(px, drawBombIcon); S.paint = sprite(px, ICON_DRAW.paint);
  S.ice1 = sprite(px, c => drawIce(c, 1));
  S.ice2 = sprite(px, c => drawIce(c, 2));
  for (const id in CATS) { S['cat_' + id] = sprite(px * 2, c => drawCat(c, id)); S['catb_' + id] = sprite(px * 2, c => drawCat(c, id, true)); }
  for (const k of ['hammer', 'glove', 'shuffle', 'star', 'starOff', 'coin']) S['i_' + k] = sprite(px, ICON_DRAW[k]);
}
const iconCache = {};
function iconURL(name) {
  if (iconCache[name]) return iconCache[name];
  let fn;
  if (/^g\d$/.test(name)) { const k = +name[1]; fn = c => drawGem(c, k); }
  else if (name.startsWith('cat_')) { const id = name.slice(4); fn = c => drawCat(c, id, false, true); }
  else if (name.startsWith('catn_')) { const id = name.slice(5); fn = c => drawCat(c, id); }
  else fn = ICON_DRAW[name];
  return (iconCache[name] = sprite(128, fn).toDataURL());
}
function goalIconName(g) { return g.type === 'color' ? 'g' + g.color : g.type; }
function goalLabel(g) {
  return { score: '分數', color: PIECES[g.color], ice: '冰塊', crate: '紙箱', hair: '毛球怪', kitten: '救小貓',
    board: '貓抓板', paint: '腳印地毯', can: '魔法罐頭', boss: '老鼠大王', bomb: '拆炸彈' }[g.type];
}

/* ================= 主題背景 ================= */
const THEMES = [
  { name: '陽光後院', sky: ['#7fcbff', '#d9f4ff'], board: 'rgba(40,90,140,.28)', amb: 'cloud' },
  { name: '甜點廚房', sky: ['#ffbfa1', '#fff0de'], board: 'rgba(140,60,40,.25)', amb: 'sprinkle' },
  { name: '花園溫室', sky: ['#8edda4', '#effbe6'], board: 'rgba(30,100,60,.26)', amb: 'petal' },
  { name: '海邊漁港', sky: ['#5ec4e4', '#fdeec4'], board: 'rgba(20,80,120,.28)', amb: 'bubble' },
  { name: '雪地小屋', sky: ['#9fc1e8', '#f5f9ff'], board: 'rgba(50,80,140,.26)', amb: 'snow' },
  { name: '星空屋頂', sky: ['#17153f', '#5b3b92'], board: 'rgba(255,255,255,.13)', amb: 'twinkle' },
  { name: '夜市小巷', sky: ['#2d1745', '#b04a6e'], board: 'rgba(255,230,200,.14)', amb: 'lantern' },
  { name: '森林樹屋', sky: ['#4f9e62', '#dff3bf'], board: 'rgba(30,70,30,.3)', amb: 'firefly' },
  { name: '沙漠綠洲', sky: ['#ffc477', '#fff4d8'], board: 'rgba(140,80,20,.26)', amb: 'sand' },
  { name: '貓神宮殿', sky: ['#6a43c8', '#ffd27a'], board: 'rgba(80,30,120,.3)', amb: 'gold' },
  { name: 'title', sky: ['#ffb3d9', '#c7b6ff'], board: '', amb: 'pieces' },
];
const bgCache = {};
function paintBg(th, w, h) {
  const cv = makeCanvas(Math.max(1, Math.round(w * DPR)), Math.max(1, Math.round(h * DPR)));
  const c = cv.getContext('2d');
  c.scale(DPR, DPR);
  const T = THEMES[th];
  c.fillStyle = lg(c, 0, 0, 0, h, [[0, T.sky[0]], [1, T.sky[1]]]); c.fillRect(0, 0, w, h);
  const R = Core.mulberry32(th * 99 + 7);
  const hill = (y, amp, col, n) => {
    c.beginPath(); c.moveTo(0, h);
    for (let i = 0; i <= 24; i++) { const x = i / 24 * w; c.lineTo(x, y + Math.sin(i / 24 * TAU * n + th) * amp); }
    c.lineTo(w, h); c.closePath(); c.fillStyle = col; c.fill();
  };
  switch (th) {
    case 0:
      circ(c, w * 0.82, h * 0.1, 46); c.fillStyle = 'rgba(255,240,150,.9)'; c.fill();
      hill(h * 0.8, 18, '#a8e6a0', 1.5); hill(h * 0.87, 12, '#7fd47a', 2.2);
      c.fillStyle = 'rgba(255,255,255,.75)';
      for (let x = 0; x < w; x += 26) { c.fillRect(x + 8, h * 0.83, 10, 40); c.beginPath(); c.moveTo(x + 8, h * 0.83); c.lineTo(x + 13, h * 0.82 - 8); c.lineTo(x + 18, h * 0.83); c.fill(); }
      break;
    case 1: {
      const fy = h * 0.82, sz = 34;
      for (let y = fy, i = 0; y < h; y += sz, i++) for (let x = 0, j = 0; x < w; x += sz, j++) { c.fillStyle = (i + j) % 2 ? '#ffe2cf' : '#fff6ee'; c.fillRect(x, y, sz, sz); }
      rr(c, w * 0.1, h * 0.06, w * 0.3, h * 0.16, 14); c.fillStyle = 'rgba(190,235,255,.7)'; c.fill(); c.lineWidth = 6; c.strokeStyle = '#fff'; c.stroke();
      for (let i = 0; i < 3; i++) { const x = w * (0.55 + i * 0.16); c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h * 0.08); c.lineWidth = 2; c.strokeStyle = 'rgba(120,70,50,.4)'; c.stroke();
        c.beginPath(); c.arc(x, h * 0.08 + 14, 16, Math.PI, 0); c.fillStyle = ['#ff9fb8', '#ffd166', '#9be7c4'][i]; c.fill(); }
      break;
    }
    case 2:
      c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 5;
      for (let x = 0; x < w; x += w / 5) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
      c.beginPath(); c.moveTo(0, h * 0.3); c.lineTo(w, h * 0.3); c.stroke();
      hill(h * 0.86, 10, '#6cc47f', 3);
      for (let i = 0; i < 14; i++) { const x = R() * w; circ(c, x, h * 0.88 + R() * 30, 8); c.fillStyle = ['#ff8fab', '#ffd43b', '#fff', '#b197fc'][i % 4]; c.fill(); }
      break;
    case 3:
      circ(c, w * 0.18, h * 0.12, 40); c.fillStyle = 'rgba(255,245,180,.95)'; c.fill();
      c.fillStyle = '#3fa9d6'; c.fillRect(0, h * 0.3, w, h * 0.12);
      hill(h * 0.42, 6, '#57bde0', 5); hill(h * 0.86, 10, '#f7dfa3', 1.3);
      break;
    case 4:
      hill(h * 0.82, 14, '#ffffff', 1.4); hill(h * 0.9, 8, '#e6f0fb', 2.6);
      c.fillStyle = '#8b5a3c'; c.fillRect(w * 0.74, h * 0.72, 70, 50);
      c.beginPath(); c.moveTo(w * 0.74 - 10, h * 0.72); c.lineTo(w * 0.74 + 35, h * 0.66); c.lineTo(w * 0.74 + 80, h * 0.72); c.closePath(); c.fillStyle = '#fff'; c.fill();
      c.fillStyle = '#ffd166'; c.fillRect(w * 0.74 + 12, h * 0.74, 16, 14);
      break;
    case 5:
      circ(c, w * 0.8, h * 0.12, 34); c.fillStyle = '#fff3c4'; c.fill(); circ(c, w * 0.8 + 14, h * 0.12 - 8, 30); c.fillStyle = T.sky[0]; c.fill();
      c.fillStyle = '#231a4a';
      c.beginPath(); c.moveTo(0, h * 0.86); c.lineTo(w * 0.2, h * 0.8); c.lineTo(w * 0.4, h * 0.86); c.lineTo(w * 0.55, h * 0.78); c.lineTo(w * 0.75, h * 0.85); c.lineTo(w, h * 0.8); c.lineTo(w, h); c.lineTo(0, h); c.fill();
      break;
    case 6:
      c.fillStyle = 'rgba(30,10,40,.6)';
      for (let i = 0; i < 6; i++) { const x = i * w / 5 - 20, bh = 120 + R() * 90; c.fillRect(x, h - bh, w / 5 - 10, bh); }
      c.strokeStyle = 'rgba(255,200,120,.5)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(0, h * 0.1); c.quadraticCurveTo(w / 2, h * 0.18, w, h * 0.1); c.stroke();
      break;
    case 7:
      for (let i = 0; i < 7; i++) { const x = R() * w, th2 = 140 + R() * 120;
        c.fillStyle = '#6b4a2b'; c.fillRect(x - 6, h - th2 * 0.5, 12, th2 * 0.5);
        circ(c, x, h - th2 * 0.55, 42 + R() * 20); c.fillStyle = i % 2 ? '#3f8a4f' : '#357a43'; c.fill(); }
      c.fillStyle = '#8a5a34'; c.fillRect(w * 0.08, h * 0.2, 60, 40);
      c.beginPath(); c.moveTo(w * 0.08 - 8, h * 0.2); c.lineTo(w * 0.08 + 30, h * 0.2 - 26); c.lineTo(w * 0.08 + 68, h * 0.2); c.fillStyle = '#c0392b'; c.fill();
      break;
    case 8:
      circ(c, w * 0.75, h * 0.12, 48); c.fillStyle = 'rgba(255,230,120,.95)'; c.fill();
      hill(h * 0.78, 22, '#f5c77e', 1.1); hill(h * 0.86, 14, '#ebb366', 1.7);
      c.fillStyle = '#5aa86a';
      for (const x of [w * 0.12, w * 0.88]) { rr(c, x - 8, h * 0.72, 16, 70, 8); c.fill(); rr(c, x - 24, h * 0.74, 10, 30, 5); c.fill(); rr(c, x + 14, h * 0.76, 10, 26, 5); c.fill(); }
      break;
    case 9:
      for (let i = 0; i < 5; i++) { const x = (i + 0.5) * w / 5;
        c.fillStyle = lg(c, x - 14, 0, x + 14, 0, [[0, '#ffe08a'], [0.5, '#fff5d0'], [1, '#d9a530']]); c.fillRect(x - 14, h * 0.2, 28, h * 0.8);
        c.fillStyle = '#d9a530'; c.fillRect(x - 20, h * 0.2, 40, 10); }
      c.fillStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w / 2, h * 0.2); c.fill();
      break;
    case 10:
      c.globalAlpha = 0.15;
      for (let i = 0; i < 26; i++) pawShape(c, R() * w, R() * h, 0.9 + R() * 0.8, '#fff', null);
      c.globalAlpha = 1;
      break;
  }
  return cv;
}
let ambient = [], ambTheme = -1;
function seedAmbient(th) {
  ambTheme = th; ambient = [];
  const n = { cloud: 5, sprinkle: 26, petal: 18, bubble: 18, snow: 50, twinkle: 60, lantern: 7, firefly: 26, sand: 30, gold: 30, pieces: 16 }[THEMES[th].amb];
  for (let i = 0; i < n; i++) ambient.push({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random(), p: Math.random() * TAU, k: Math.floor(Math.random() * 6), v: 0.3 + Math.random() * 0.7 });
}
function drawAmbient(th, dt, time) {
  if (ambTheme !== th) seedAmbient(th);
  const T = THEMES[th], w = VW, h = VH;
  for (const a of ambient) {
    const x = a.x * w, y = a.y * h;
    switch (T.amb) {
      case 'cloud':
        a.x += dt * 0.008 * a.v; if (a.x > 1.2) a.x = -0.2;
        ctx.fillStyle = 'rgba(255,255,255,.8)';
        for (const [dx, dy, r] of [[0, 0, 26], [24, -8, 22], [46, 2, 20], [22, 8, 22]]) { circ(ctx, x + dx * a.s, y * 0.35 + dy * a.s, r * a.s); ctx.fill(); }
        break;
      case 'sprinkle':
        a.y -= dt * 0.03 * a.v; if (a.y < -0.05) { a.y = 1.05; a.x = Math.random(); }
        ctx.save(); ctx.translate(x, y); ctx.rotate(a.p + time * a.v); ctx.fillStyle = PAL[a.k].m; ctx.globalAlpha = 0.5; rr(ctx, -6, -2, 12, 4, 2); ctx.fill(); ctx.restore();
        break;
      case 'petal': case 'sand':
        a.y += dt * 0.03 * a.v; a.x += Math.sin(time + a.p) * dt * 0.01 + (T.amb === 'sand' ? dt * 0.03 : 0);
        if (a.y > 1.05) { a.y = -0.05; a.x = Math.random(); } if (a.x > 1.05) a.x = -0.05;
        ctx.save(); ctx.translate(x, y); ctx.rotate(time * a.v + a.p); ctx.globalAlpha = 0.6;
        if (T.amb === 'petal') { ell(ctx, 0, 0, 7 * a.s, 4 * a.s); ctx.fillStyle = ['#ffb3c8', '#fff', '#ffd6e8'][a.k % 3]; }
        else { circ(ctx, 0, 0, 2 * a.s); ctx.fillStyle = '#e6a95a'; }
        ctx.fill(); ctx.restore();
        break;
      case 'bubble':
        a.y -= dt * 0.025 * a.v; if (a.y < -0.05) { a.y = 1.05; a.x = Math.random(); }
        circ(ctx, x + Math.sin(time * 2 + a.p) * 6, y, 6 * a.s); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.stroke();
        break;
      case 'snow':
        a.y += dt * 0.035 * a.v; a.x += Math.sin(time + a.p) * dt * 0.006;
        if (a.y > 1.02) { a.y = -0.02; a.x = Math.random(); }
        circ(ctx, x, y, 2.5 * a.s); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fill();
        break;
      case 'twinkle': case 'gold': {
        const al = 0.3 + 0.7 * Math.abs(Math.sin(time * a.v * 2 + a.p));
        if (T.amb === 'gold') { a.y -= dt * 0.02 * a.v; if (a.y < -0.05) { a.y = 1.05; a.x = Math.random(); } }
        star(ctx, x, T.amb === 'gold' ? y : y * 0.8, 4 * a.s, 1.4 * a.s, 4);
        ctx.fillStyle = T.amb === 'gold' ? `rgba(255,236,150,${al})` : `rgba(255,255,255,${al})`; ctx.fill();
        break;
      }
      case 'lantern': {
        const lx = (a.x * 0.9 + 0.05) * w, ly = (scene === 'play' ? Lay.topH + 6 : h * 0.1) + Math.sin(a.p) * 10 + 18;
        ctx.save(); ctx.translate(lx, ly); ctx.rotate(Math.sin(time * 1.5 + a.p) * 0.08);
        circ(ctx, 0, 14, 26); ctx.fillStyle = 'rgba(255,160,80,.18)'; ctx.fill();
        ell(ctx, 0, 14, 12, 15); ctx.fillStyle = a.k % 2 ? '#ff4d4d' : '#ff9f1c'; ctx.fill();
        ctx.fillStyle = '#ffd166'; ctx.fillRect(-6, -2, 12, 3); ctx.fillRect(-6, 28, 12, 3);
        ctx.restore();
        break;
      }
      case 'firefly': {
        const fx = x + Math.sin(time * a.v + a.p) * 20, fy = y + Math.cos(time * a.v * 0.7 + a.p) * 14;
        const al = 0.3 + 0.7 * Math.abs(Math.sin(time * 1.6 + a.p));
        circ(ctx, fx, fy, 9); ctx.fillStyle = `rgba(230,255,120,${al * 0.25})`; ctx.fill();
        circ(ctx, fx, fy, 2.6); ctx.fillStyle = `rgba(250,255,170,${al})`; ctx.fill();
        break;
      }
      case 'pieces':
        a.y += dt * 0.025 * a.v; if (a.y > 1.1) { a.y = -0.1; a.x = Math.random(); }
        if (S['g' + a.k]) {
          const sz = 46 * a.s;
          ctx.save(); ctx.globalAlpha = 0.5; ctx.translate(x, y); ctx.rotate(Math.sin(time * a.v + a.p) * 0.5);
          ctx.drawImage(S['g' + a.k], -sz / 2, -sz / 2, sz, sz); ctx.restore();
        }
        break;
    }
  }
}
function drawBackground(th, dt) {
  const key = th + ':' + VW + 'x' + VH + '@' + DPR;
  if (!bgCache[key]) bgCache[key] = paintBg(th, VW, VH);
  ctx.drawImage(bgCache[key], 0, 0, VW, VH);
  drawAmbient(th, dt, clock);
}

/* ================= 版面 ================= */
const cv = $('#cv'), ctx = cv.getContext('2d');
let VW = 0, VH = 0, DPR = 1;
const Lay = {};
function layoutAll() {
  DPR = Math.min(window.devicePixelRatio || 1, 2.5);
  VW = window.innerWidth; VH = window.innerHeight;
  cv.width = Math.round(VW * DPR); cv.height = Math.round(VH * DPR);
  Lay.colW = Math.min(VW, 560, Math.max(320, VH * 0.68));
  Lay.colX = (VW - Lay.colW) / 2;
  Lay.s = Math.min(Lay.colW / 420, VH / 740);
  const s = Lay.s;
  Lay.topH = 132 * s; Lay.botH = 104 * s;
  if (game) {
    const availH = VH - Lay.topH - Lay.botH - 22 * s, availW = Lay.colW - 22 * s;
    Lay.cs = Math.floor(Math.min(availW / game.W, availH / game.H, 82 * s));
    Lay.bw = Lay.cs * game.W; Lay.bh = Lay.cs * game.H;
    Lay.bx = Math.round(Lay.colX + (Lay.colW - Lay.bw) / 2);
    Lay.by = Math.round(Lay.topH + 6 * s + (availH - Lay.bh) / 2 + 6 * s);
  }
  buildSprites(Math.round((Lay.cs || 64 * s) * DPR));
  const pb = $('#btn-pause');
  const bsz = Math.round(44 * s);
  pb.style.width = pb.style.height = bsz + 'px';
  pb.style.left = Math.round(Lay.colX + Lay.colW - bsz - 18 * s) + 'px';
  pb.style.top = Math.round(16 * s) + 'px';
  pb.style.fontSize = Math.round(17 * s) + 'px';
}
window.addEventListener('resize', layoutAll);

/* ================= 遊戲狀態 ================= */
let scene = 'title', game = null, cur = null, theme = 10;
let paused = false, endShown = false, booster = null, gloveSel = null, sel = null, drag = null;
let clock = 0, shownScore = 0, lowWarned = false;
const hud = { btns: [], goalPos: [], goalPulse: [], movesPulse: 0 };
const FX = { parts: [], beams: [], rings: [], bolts: [], planes: [], texts: [], flys: [], paws: [], claws: [], hammers: [], banner: null, cutin: null, flash: 0, shake: 0, sparks: [] };
function resetFX() { for (const k in FX) if (Array.isArray(FX[k])) FX[k].length = 0; FX.banner = null; FX.cutin = null; FX.flash = 0; FX.shake = 0; }

function cellCenter(r, c) { return [Lay.bx + (c + 0.5) * Lay.cs, Lay.by + (r + 0.5) * Lay.cs]; }
function cellAt(x, y) {
  if (!game) return null;
  const c = Math.floor((x - Lay.bx) / Lay.cs), r = Math.floor((y - Lay.by) / Lay.cs);
  if (!game.inside(r, c) || !game.cells[r][c].on) return null;
  return [r, c];
}

function startPlay(def, kind, compId) {
  game = new Match3();
  const comp = COMPANIONS.find(c => c.id === compId && compUnlocked(c)) ? compId : 'mochi';
  game.load(def, { companion: comp });
  cur = { def, kind };
  theme = def.world % 10;
  scene = 'play'; paused = false; endShown = false; booster = null; gloveSel = null; sel = null; drag = null;
  shownScore = 0; lowWarned = false;
  resetFX();
  hud.goalPulse = game.goals.map(() => 0);
  layoutAll();
  showScreen('play');
  if (kind !== 'practice') freeComp = false;
  const title = kind === 'level' ? `第 ${def.id} 關` : kind === 'practice' ? `練習・第 ${def.id} 關` : kind === 'daily' ? '每日挑戰' : '限時 60 秒！';
  FX.banner = { text: title, sub: kind === 'timed' ? '盡量拿高分！做出特殊物件可以加時間' : kind === 'practice' ? '🔮 練習模式' : WORLDS[def.world].name, t: 0, max: 1.7, level: 3 };
  Snd.play('meow', 3);
}

/* ================= 特效事件 ================= */
function burst(x, y, color, n, speed, shape, size) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, v = (0.3 + Math.random()) * speed;
    FX.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, g: speed * 2.2, life: 0.5 + Math.random() * 0.4, max: 0.9,
      color, shape: shape || 'dot', size: (size || 1) * (0.6 + Math.random() * 0.7), rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 10 });
  }
}
function handleFx(e) {
  const cs = Lay.cs;
  const at = (r, c) => cellCenter(r, c);
  switch (e.type) {
    case 'sfx': Snd.play(e.name, e.p); break;
    case 'pop': { const [x, y] = at(e.r, e.c); const col = e.color >= 0 ? PAL[e.color].m : '#fff';
      burst(x, y, col, 7, cs * 4, 'dot', cs * 0.09); burst(x, y, '#fff', 3, cs * 3, 'star', cs * 0.12); break; }
    case 'beam': FX.beams.push({ r: e.r, c: e.c, dir: e.dir, t: 0, max: 0.45, color: e.color >= 0 ? PAL[e.color].m : '#fff' });
      { const [x, y] = at(e.r, e.c); burst(x, y, '#fff', 10, cs * 6, 'star', cs * 0.12); } break;
    case 'ring': FX.rings.push({ r: e.r, c: e.c, rad: e.rad, t: 0, max: 0.5 }); { const [x, y] = at(e.r, e.c); burst(x, y, '#ffd43b', 18, cs * 7, 'star', cs * 0.14); } break;
    case 'bolt': FX.bolts.push({ r: e.r, c: e.c, r2: e.r2, c2: e.c2, t: -(e.delay || 0), max: 0.4, color: PAL[e.color] ? PAL[e.color].m : '#fff' }); break;
    case 'plane': FX.planes.push({ r: e.r, c: e.c, r2: e.r2, c2: e.c2, t: 0, dur: e.dur, color: e.color, carry: e.carry }); break;
    case 'land': { const [x, y] = at(e.r, e.c); FX.rings.push({ r: e.r, c: e.c, rad: 1, t: 0, max: 0.3 }); burst(x, y, '#fff', 8, cs * 4, 'star', cs * 0.1); break; }
    case 'ice': { const [x, y] = at(e.r, e.c); burst(x, y, '#c8ecff', 9, cs * 4.5, 'shard', cs * 0.12); break; }
    case 'crate': { const [x, y] = at(e.r, e.c); burst(x, y, '#c98a4b', 8, cs * 4, 'shard', cs * 0.12); break; }
    case 'crateBreak': { const [x, y] = at(e.r, e.c); burst(x, y, '#e6b277', 14, cs * 5, 'shard', cs * 0.15); if (e.gi >= 0) fly(x, y, e.gi, 'crate2'); break; }
    case 'unlock': { const [x, y] = at(e.r, e.c); burst(x, y, '#ff7eb6', 10, cs * 4, 'dot', cs * 0.08); break; }
    case 'board': { const [x, y] = at(e.r, e.c); burst(x, y, '#b07a44', 9, cs * 4, 'shard', cs * 0.12); break; }
    case 'boardBreak': { const [x, y] = at(e.r, e.c); burst(x, y, '#d9b07a', 16, cs * 5, 'shard', cs * 0.15); if (e.gi >= 0) fly(x, y, e.gi, 'board'); break; }
    case 'can': { const [x, y] = at(e.r, e.c); burst(x, y, PAL[e.color].m, 8, cs * 3.5, 'star', cs * 0.1); break; }
    case 'canOpen': { const [x, y] = at(e.r, e.c); burst(x, y, '#fff', 14, cs * 6, 'star', cs * 0.16); burst(x, y, PAL[e.color].m, 12, cs * 5, 'dot', cs * 0.12);
      addText(x, y - cs * 0.4, '罐頭打開了！', PAL[e.color].d, cs * 0.3); if (e.gi >= 0) fly(x, y, e.gi, 'can'); break; }
    case 'boss': { const [x, y] = at(e.r + 0.5, e.c + 0.5); burst(x, y, '#ffd43b', 6, cs * 4, 'star', cs * 0.12); FX.shake = Math.max(FX.shake || 0, 4); break; }
    case 'bossDown': { const [x, y] = at(e.r + 0.5, e.c + 0.5); burst(x, y, '#ffd43b', 40, cs * 9, 'star', cs * 0.2); burst(x, y, '#ff7eb6', 24, cs * 7, 'heart', cs * 0.18);
      FX.shake = 16; if (e.gi >= 0) fly(x, y, e.gi, 'boss'); break; }
    case 'bossThrow': { const [x, y] = at(e.r, e.c); FX.bolts.push({ r: e.fr + 0.5, c: e.fc + 0.5, r2: e.r, c2: e.c, t: -(e.delay || 0), max: 0.45, color: '#9aa0ab' });
      burst(x, y, '#9aa0ab', 10, cs * 3, 'dot', cs * 0.12); break; }
    case 'paint': { const [x, y] = at(e.r, e.c); burst(x, y, '#ff7aa8', 4, cs * 2.5, 'heart', cs * 0.1); break; }
    case 'tick': if (e.n <= 3 && e.n > 0) { const [x, y] = at(e.r, e.c); addText(x, y - cs * 0.45, e.n === 1 ? '最後一步！' : '剩 ' + e.n + ' 步', '#e8173a', cs * 0.28); } break;
    case 'bombBoom': { const [x, y] = at(e.r, e.c); burst(x, y, '#ff6b00', 40, cs * 9, 'star', cs * 0.2); burst(x, y, '#4a4a55', 30, cs * 6, 'dot', cs * 0.2); FX.shake = 18; break; }
    case 'defuse': { const [x, y] = at(e.r, e.c); burst(x, y, '#ffd43b', 14, cs * 5, 'star', cs * 0.14); addText(x, y - cs * 0.4, '拆除成功！', '#2f9b4a', cs * 0.3); if (e.gi >= 0) fly(x, y, e.gi, 'bomb'); break; }
    case 'portal': { const [x, y] = at(e.r, e.c); burst(x, y - cs * 0.5, '#c9a8ff', 6, cs * 2.5, 'star', cs * 0.08); break; }
    case 'hairBreak': { const [x, y] = at(e.r, e.c); burst(x, y, '#b5bac4', 14, cs * 4, 'dot', cs * 0.12); if (e.gi >= 0) fly(x, y, e.gi, 'hair'); break; }
    case 'spread': { const [x, y] = at(e.r, e.c); burst(x, y, '#9aa0ab', 12, cs * 3, 'dot', cs * 0.12); addText(x, y - cs * 0.4, '毛球長大了！', '#6b7080', cs * 0.3); break; }
    case 'kitten': { const [x, y] = at(e.r, e.c); burst(x, y, '#ff7eb6', 14, cs * 5, 'heart', cs * 0.18); addText(x, y - cs * 0.5, '救出小貓！', '#ff5fa2', cs * 0.36);
      if (e.gi >= 0) fly(x, y, e.gi, 'kitten'); break; }
    case 'collect': { const [x, y] = at(e.r, e.c); fly(x, y, e.gi, e.icon); break; }
    case 'score': { const [x, y] = at(e.r, e.c); addText(x, y, fmt(e.n), e.color >= 0 ? PAL[e.color].d : '#a35d00', cs * (e.n >= 1000 ? 0.42 : 0.32), true); break; }
    case 'special': { const [x, y] = at(e.r, e.c); FX.rings.push({ r: e.r, c: e.c, rad: 0.9, t: 0, max: 0.35, white: true }); burst(x, y, '#fff', 10, cs * 4, 'star', cs * 0.13);
      if (e.kind && cur && cur.def.id <= 6 && !FX.tipShown) { FX.tipShown = true; } break; }
    case 'banner': if (!FX.banner || FX.banner.level <= e.level || FX.banner.t > 0.5) FX.banner = { text: e.text, t: 0, max: e.big ? 1.8 : 1.0, level: e.level, big: e.big }; break;
    case 'fever': FX.banner = { text: '喵力全開！', sub: '接下來 3 步分數 ×2', t: 0, max: 1.5, level: 7, fever: true }; FX.flash = 0.5; break;
    case 'shake': FX.shake = Math.max(FX.shake, e.amt * Lay.s); break;
    case 'flash': FX.flash = 1; break;
    case 'skill': FX.cutin = { id: e.id, t: 0, max: 1.2 }; break;
    case 'paw': FX.paws.push({ r: e.r, c: e.c, t: -e.delay, max: 0.5 }); break;
    case 'claw': FX.claws.push({ r: e.r, c: e.c, t: -e.delay, max: 0.35 }); break;
    case 'hammer': FX.hammers.push({ r: e.r, c: e.c, t: 0, max: 0.5 }); break;
    case 'text': { const x = e.r != null ? at(e.r, e.c)[0] : VW / 2, y = e.r != null ? at(e.r, e.c)[1] : Lay.by + Lay.bh * 0.4;
      addText(x, y, e.text, '#ff5fa2', cs * 0.45); break; }
    case 'combo': { const [x, y] = at(e.r, e.c); FX.rings.push({ r: e.r, c: e.c, rad: 2, t: 0, max: 0.4, white: true }); burst(x, y, '#ffe066', 20, cs * 7, 'star', cs * 0.15); break; }
  }
}
function addText(x, y, text, color, size, score) { FX.texts.push({ x, y, text, color, size, t: 0, max: score ? 0.9 : 1.3 }); }
function fly(x, y, gi, icon) {
  const tp = hud.goalPos[gi];
  if (!tp) return;
  FX.flys.push({ x, y, tx: tp[0], ty: tp[1], t: 0, dur: 0.55 + Math.random() * 0.15, icon, gi });
}
function updateFX(dt) {
  const upd = arr => { for (let i = arr.length - 1; i >= 0; i--) { arr[i].t += dt; if (arr[i].t >= arr[i].max) arr.splice(i, 1); } };
  for (let i = FX.parts.length - 1; i >= 0; i--) {
    const p = FX.parts[i];
    p.life -= dt; if (p.life <= 0) { FX.parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.vx *= 0.98; p.rot += p.vr * dt;
  }
  upd(FX.beams); upd(FX.rings); upd(FX.bolts); upd(FX.texts); upd(FX.paws); upd(FX.claws); upd(FX.hammers);
  for (let i = FX.planes.length - 1; i >= 0; i--) {
    const p = FX.planes[i]; p.t += dt;
    if (p.t >= p.dur) { FX.planes.splice(i, 1); continue; }
    const [x, y] = planePos(p);
    if (Math.random() < 0.7) FX.parts.push({ x, y, vx: 0, vy: 0, g: 0, life: 0.3, max: 0.3, color: '#fff', shape: 'dot', size: Lay.cs * 0.08, rot: 0, vr: 0 });
  }
  for (let i = FX.flys.length - 1; i >= 0; i--) {
    const f = FX.flys[i]; f.t += dt;
    if (f.t >= f.dur) { FX.flys.splice(i, 1); hud.goalPulse[f.gi] = 0.3; }
  }
  hud.goalPulse = hud.goalPulse.map(v => Math.max(0, v - dt));
  if (FX.banner) { FX.banner.t += dt; if (FX.banner.t >= FX.banner.max) FX.banner = null; }
  if (FX.cutin) { FX.cutin.t += dt; if (FX.cutin.t >= FX.cutin.max) FX.cutin = null; }
  FX.flash = Math.max(0, FX.flash - dt * 2.5);
  FX.shake = Math.max(0, FX.shake - dt * 40 * Lay.s);
}
function planePos(p) {
  const k = easeOut(clamp(p.t / p.dur, 0, 1));
  const [x0, y0] = cellCenter(p.r, p.c), [x1, y1] = cellCenter(p.r2, p.c2);
  const mx = (x0 + x1) / 2 + (y1 - y0) * 0.3, my = (y0 + y1) / 2 - Math.abs(x1 - x0) * 0.3 - Lay.cs;
  return [lerp(lerp(x0, mx, k), lerp(mx, x1, k), k), lerp(lerp(y0, my, k), lerp(my, y1, k), k), Math.atan2(lerp(my, y1, k) - lerp(y0, my, k), lerp(mx, x1, k) - lerp(x0, mx, k))];
}

/* ================= 繪製遊戲畫面 ================= */
function panel(x, y, w, h, r, fill) {
  ctx.save();
  ctx.shadowColor = 'rgba(60,20,60,.25)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
  rr(ctx, x, y, w, h, r); ctx.fillStyle = fill || 'rgba(255,250,245,.92)'; ctx.fill();
  ctx.restore();
}
function text(str, x, y, size, color, stroke, align, weight) {
  ctx.font = `${weight || 900} ${size}px ${FONT}`;
  ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
  if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, size * 0.18); ctx.strokeStyle = stroke; ctx.strokeText(str, x, y); }
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function drawSpriteAt(img, x, y, size, rot, sx, sy, alpha) {
  if (!img) return;
  ctx.save(); ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(sx || 1, sy || sx || 1);
  if (alpha != null) ctx.globalAlpha = alpha;
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.restore();
}
function tileSprite(t) {
  if (t.kind === 'gem') return t.special === 'color' ? S.color : S['g' + t.color + (t.special || '')];
  if (t.kind === 'kitten') return S.kitten;
  if (t.kind === 'crate') return S['crate' + clamp(t.hp, 1, 3)];
  if (t.kind === 'board') return S['board' + clamp(t.hp, 1, 2)];
  if (t.kind === 'can') return S['can' + t.color];
  return S.hair;
}
function drawBoard() {
  const g = game, cs = Lay.cs, T = THEMES[theme];
  const sx = FX.shake ? (Math.random() - 0.5) * FX.shake : 0, sy = FX.shake ? (Math.random() - 0.5) * FX.shake : 0;
  ctx.save(); ctx.translate(sx, sy);
  const pad = 7 * Lay.s;
  ctx.save();
  ctx.shadowColor = 'rgba(30,10,40,.3)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
  for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) if (g.cells[r][c].on) {
    rr(ctx, Lay.bx + c * cs - pad, Lay.by + r * cs - pad, cs + pad * 2, cs + pad * 2, cs * 0.28); ctx.fillStyle = T.board; ctx.fill();
  }
  ctx.restore();
  if (g.fever > 0) {
    ctx.save(); ctx.globalAlpha = 0.55 + 0.25 * Math.sin(clock * 6);
    const grad = ctx.createLinearGradient(Lay.bx, Lay.by, Lay.bx + Lay.bw, Lay.by + Lay.bh);
    for (let i = 0; i < 6; i++) grad.addColorStop(((i / 6) + clock * 0.3) % 1, PAL[i].m);
    rr(ctx, Lay.bx - pad * 1.6, Lay.by - pad * 1.6, Lay.bw + pad * 3.2, Lay.bh + pad * 3.2, cs * 0.3);
    ctx.lineWidth = 5 * Lay.s; ctx.strokeStyle = grad; ctx.stroke(); ctx.restore();
  }
  for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) {
    const cl = g.cells[r][c];
    if (!cl.on) continue;
    const x = Lay.bx + c * cs, y = Lay.by + r * cs;
    rr(ctx, x + 1.5, y + 1.5, cs - 3, cs - 3, cs * 0.2);
    if (cl.paint) { ctx.fillStyle = (r + c) % 2 ? 'rgba(255,214,232,.95)' : 'rgba(255,200,224,.92)'; ctx.fill(); ctx.drawImage(S.pawprint, x + cs * 0.1, y + cs * 0.1, cs * 0.8, cs * 0.8); }
    else { ctx.fillStyle = (r + c) % 2 ? 'rgba(255,251,244,.86)' : 'rgba(255,246,236,.74)'; ctx.fill(); }
    if (cl.ice) ctx.drawImage(cl.ice >= 2 ? S.ice2 : S.ice1, x, y, cs, cs);
  }
  if (g.belts && g.belts.length) drawBelts(g);
  if (g.kittenGoal) {
    for (let c = 0; c < g.W; c++) {
      const r = g.exitRow[c]; if (r < 0) continue;
      const [x, y] = cellCenter(r, c);
      const yy = y + cs * 0.5 + 4 * Lay.s + Math.sin(clock * 4 + c) * 2;
      ctx.beginPath(); ctx.moveTo(x - cs * 0.14, yy); ctx.lineTo(x + cs * 0.14, yy); ctx.lineTo(x, yy + cs * 0.14); ctx.closePath();
      ctx.fillStyle = 'rgba(255,95,162,.9)'; ctx.fill();
    }
  }
  if (game.hint) for (const [r, c] of [[game.hint[0], game.hint[1]], [game.hint[2], game.hint[3]]]) {
    const [x, y] = cellCenter(r, c);
    ctx.save(); ctx.globalAlpha = 0.35 + 0.25 * Math.sin(clock * 8);
    rr(ctx, x - cs * 0.48, y - cs * 0.48, cs * 0.96, cs * 0.96, cs * 0.22); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
  }
  ctx.save();
  // 只在格子範圍內畫物件：形狀盤面上，新物件會從每一欄最上面的格子冒出來
  ctx.beginPath();
  for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) if (g.cells[r][c].on) ctx.rect(Lay.bx + c * cs - pad, Lay.by + r * cs - (r && g.cells[r - 1][c].on ? pad : 0), cs + pad * 2, cs + pad * 2);
  ctx.clip();
  const dyingList = [];
  for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) {
    const t = g.tiles[r][c];
    if (!t) continue;
    if (t.kind === 'boss') continue;
    if (t.dying > 0) { dyingList.push(t); continue; }
    drawTile(t, r, c);
  }
  for (const t of dyingList) drawTile(t);
  if (g.boss) drawBossOnBoard(g);
  ctx.restore();
  if (g.portals && g.portals.length) drawPortals(g);
  for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) if (g.cells[r][c].on && g.cells[r][c].lock) {
    const [x, y] = cellCenter(r, c); ctx.drawImage(S.lock, x - cs / 2, y - cs / 2, cs, cs);
  }
  const selc = booster === 'glove' ? gloveSel : sel;
  if (selc && g.inside(selc[0], selc[1])) {
    const [x, y] = cellCenter(selc[0], selc[1]);
    ctx.save(); ctx.lineWidth = 3.5 * Lay.s; ctx.strokeStyle = booster === 'glove' ? '#4dabf7' : '#fff';
    ctx.setLineDash([cs * 0.16, cs * 0.1]); ctx.lineDashOffset = -clock * 30;
    rr(ctx, x - cs * 0.47, y - cs * 0.47, cs * 0.94, cs * 0.94, cs * 0.22); ctx.stroke(); ctx.restore();
  }
  drawBoardFX();
  ctx.restore();
}
const PORTAL_COL = ['#8a5cf6', '#ff8c1a', '#2fb8a8', '#e8408a'];
function drawPortals(g) {
  const cs = Lay.cs;
  g.portals.forEach(([er, ec, xr, xc], i) => {
    const col = PORTAL_COL[i % PORTAL_COL.length];
    const [ex, ey] = cellCenter(er, ec), [xx, xy] = cellCenter(xr, xc);
    // 入口：格子下緣的貓洞
    ctx.save();
    ell(ctx, ex, ey + cs * 0.5, cs * 0.4, cs * 0.15); ctx.fillStyle = '#1a1024'; ctx.fill();
    ctx.lineWidth = 4 * Lay.s; ctx.strokeStyle = col; ctx.stroke();
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(ex + s * cs * 0.3, ey + cs * 0.42); ctx.lineTo(ex + s * cs * 0.36, ey + cs * 0.3); ctx.lineTo(ex + s * cs * 0.2, ey + cs * 0.4); ctx.fillStyle = col; ctx.fill(); }
    // 出口：格子上緣的光圈＋向下箭頭
    const k = (clock * 1.5) % 1;
    ell(ctx, xx, xy - cs * 0.5, cs * 0.4, cs * 0.14); ctx.fillStyle = 'rgba(26,16,36,.75)'; ctx.fill(); ctx.strokeStyle = col; ctx.stroke();
    ctx.globalAlpha = 1 - k; ell(ctx, xx, xy - cs * 0.5, cs * (0.3 + 0.2 * k), cs * (0.1 + 0.07 * k)); ctx.lineWidth = 2.5 * Lay.s; ctx.stroke(); ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.moveTo(xx - cs * 0.1, xy - cs * 0.47); ctx.lineTo(xx + cs * 0.1, xy - cs * 0.47); ctx.lineTo(xx, xy - cs * 0.34); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
    ctx.restore();
  });
}
function drawBelts(g) {
  const cs = Lay.cs;
  ctx.save();
  for (const [key, b] of g.beltCell) {
    const r = Math.floor(key / 64), c = key % 64;
    const x = Lay.bx + c * cs, y = Lay.by + r * cs;
    rr(ctx, x + 3, y + 3, cs - 6, cs - 6, cs * 0.16); ctx.fillStyle = 'rgba(62,70,96,.55)'; ctx.fill();
    ctx.lineWidth = 2 * Lay.s; ctx.strokeStyle = 'rgba(255,214,90,.75)'; ctx.stroke();
    ctx.save(); rr(ctx, x + 3, y + 3, cs - 6, cs - 6, cs * 0.16); ctx.clip();
    ctx.translate(x + cs / 2, y + cs / 2); ctx.rotate(Math.atan2(b.dr, b.dc));
    const off = ((clock * 0.8) % 1) * cs * 0.5;
    ctx.lineWidth = cs * 0.09; ctx.strokeStyle = 'rgba(255,240,170,.9)'; ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      const px = i * cs * 0.5 + off - cs * 0.25;
      ctx.beginPath(); ctx.moveTo(px - cs * 0.1, -cs * 0.3); ctx.lineTo(px + cs * 0.08, 0); ctx.lineTo(px - cs * 0.1, cs * 0.3); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}
function drawBossOnBoard(g) {
  const B = g.boss, cs = Lay.cs;
  const t = g.tiles[B.r] && g.tiles[B.r][B.c];
  if (!t || t.kind !== 'boss') return;
  let x = Lay.bx + (B.c + 1) * cs, y = Lay.by + (B.r + 1) * cs, sc = 1, alpha = 1;
  if (t.dying > 0) { const p = clamp(t.dying / 0.22, 0, 1); sc = 1 + p * 0.3; alpha = 1 - p; }
  if (B.hit > 0) x += Math.sin(B.hit * 70) * cs * 0.08;
  y += Math.sin(clock * 2.2) * cs * 0.03;
  drawSpriteAt(B.angry > 0 || B.hp < B.max * 0.35 ? S.bossAngry : S.bossBody, x, y, cs * 2.05 * sc, Math.sin(clock * 1.6) * 0.03, 1, 1, alpha);
  if (t.dying > 0) return;
  const bw = cs * 1.7, bh = cs * 0.2, bx = x - bw / 2, by = Lay.by + B.r * cs + cs * 0.02;
  rr(ctx, bx, by, bw, bh, bh / 2); ctx.fillStyle = 'rgba(40,10,30,.6)'; ctx.fill();
  rr(ctx, bx + 2, by + 2, Math.max(bh - 4, (bw - 4) * B.hp / B.max), bh - 4, (bh - 4) / 2); ctx.fillStyle = lg(ctx, bx, 0, bx + bw, 0, [[0, '#ff5f6d'], [1, '#ffc371']]); ctx.fill();
  text('❤ ' + B.hp, x, by + bh / 2 + 0.5, cs * 0.17, '#fff', 'rgba(60,0,20,.8)');
  if (B.hp > 0) {
    const cd = B.cd;
    circ(ctx, x + cs * 0.82, y + cs * 0.72, cs * 0.17); ctx.fillStyle = cd <= 1 ? '#ff3b3b' : '#6b5a7a'; ctx.fill(); ctx.lineWidth = 2 * Lay.s; ctx.strokeStyle = '#fff'; ctx.stroke();
    text(String(cd), x + cs * 0.82, y + cs * 0.72 + 0.5, cs * 0.2, '#fff');
  }
}
function drawTile(t) {
  const cs = Lay.cs;
  let x = Lay.bx + (t.x + 0.5) * cs, y = Lay.by + (t.y + 0.5) * cs;
  let sc = 1, sxs = 1, sys = 1, rot = 0, alpha = 1;
  if (t.born > 0) sc *= 1 + 0.35 * Math.sin((t.born / 0.45) * Math.PI);
  if (t.land > 0) { const k = Math.sin((t.land / 0.18) * Math.PI); sys = 1 - 0.13 * k; sxs = 1 + 0.08 * k; y += cs * 0.06 * k; }
  if (t.dying > 0) {
    const p = clamp(t.dying / 0.22, 0, 1);
    sc *= p < 0.3 ? 1 + p : 1.3 * (1 - (p - 0.3) / 0.7);
    alpha = 1 - p * 0.5;
  }
  if (t.hit > 0) x += Math.sin(t.hit * 60) * cs * 0.05;
  if (t.kind === 'kitten') { y += Math.sin(clock * 3 + t.id) * cs * 0.03; rot = Math.sin(clock * 2 + t.id) * 0.06; }
  if (t.special === 'color') rot = clock * 1.2;
  else if (t.special) sc *= 1 + 0.035 * Math.sin(clock * 6 + t.id);
  if (sel && game.tiles[sel[0]][sel[1]] === t) sc *= 1.1 + 0.03 * Math.sin(clock * 10);
  if (game.hint && game.phase === 'idle') {
    const h = game.hint;
    if ((game.tiles[h[0]][h[1]] === t) || (game.tiles[h[2]][h[3]] === t)) rot += Math.sin(clock * 14) * 0.14 * (Math.sin(clock * 2.5) > 0 ? 1 : 0);
  }
  if (t.special === 'bomb' && t.dying === 0) {
    const gr = ctx.createRadialGradient(x, y, cs * 0.1, x, y, cs * 0.62);
    gr.addColorStop(0, 'rgba(255,230,120,.0)'); gr.addColorStop(0.6, `rgba(255,120,160,${0.25 + 0.15 * Math.sin(clock * 5)})`); gr.addColorStop(1, 'rgba(255,120,160,0)');
    ctx.fillStyle = gr; circ(ctx, x, y, cs * 0.62); ctx.fill();
  }
  drawSpriteAt(tileSprite(t), x, y, cs * 0.94 * sc, rot, sxs, sys, alpha);
  if ((t.timer > 0 || t.tk) && !(t.dying > 0)) {
    // 倒數炸彈：右上角的引信與數字
    const n = t.timer, hot = n <= 3, bx = x + cs * 0.26, by = y - cs * 0.26, R = cs * (hot ? 0.21 + 0.02 * Math.sin(clock * 12) : 0.19);
    ctx.save();
    star(ctx, bx + cs * 0.14, by - cs * 0.15, cs * 0.09, cs * 0.035, 6); ctx.fillStyle = Math.sin(clock * 20) > 0 ? '#ffd43b' : '#ff6b00'; ctx.fill();
    circ(ctx, bx, by, R); ctx.fillStyle = hot ? '#e8173a' : '#2a2433'; ctx.fill(); ctx.lineWidth = 2.5 * Lay.s; ctx.strokeStyle = '#fff'; ctx.stroke();
    text(String(n), bx, by + 0.5, cs * 0.24, '#fff');
    ctx.restore();
  }
  if (t.kind === 'can' && !(t.dying > 0)) {
    const bx = x + cs * 0.28, by = y + cs * 0.3;
    circ(ctx, bx, by, cs * 0.17); ctx.fillStyle = PAL[t.color].d; ctx.fill(); ctx.lineWidth = 2 * Lay.s; ctx.strokeStyle = '#fff'; ctx.stroke();
    text(String(t.hp), bx, by + 0.5, cs * 0.21, '#fff');
  }
}
function drawBoardFX() {
  const cs = Lay.cs;
  for (const b of FX.beams) {
    const k = b.t / b.max, w = cs * (0.85 * (1 - k) + 0.1);
    const [x, y] = cellCenter(b.r, b.c);
    ctx.save(); ctx.globalAlpha = 1 - k;
    const grad = b.dir === 'h' ? ctx.createLinearGradient(0, y - w / 2, 0, y + w / 2) : ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(0.5, b.color); grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    if (b.dir === 'h') ctx.fillRect(Lay.bx - cs * 0.3, y - w / 2, Lay.bw + cs * 0.6, w);
    else ctx.fillRect(x - w / 2, Lay.by - cs * 0.3, w, Lay.bh + cs * 0.6);
    ctx.fillStyle = '#fff';
    if (b.dir === 'h') ctx.fillRect(Lay.bx - cs * 0.3, y - w * 0.12, Lay.bw + cs * 0.6, w * 0.24);
    else ctx.fillRect(x - w * 0.12, Lay.by - cs * 0.3, w * 0.24, Lay.bh + cs * 0.6);
    ctx.restore();
  }
  for (const r of FX.rings) {
    const k = easeOut(r.t / r.max), [x, y] = cellCenter(r.r, r.c);
    ctx.save(); ctx.globalAlpha = 1 - r.t / r.max;
    circ(ctx, x, y, cs * r.rad * k);
    if (!r.white) { ctx.fillStyle = 'rgba(255,220,120,.35)'; ctx.fill(); }
    ctx.lineWidth = cs * 0.14 * (1 - k) + 2; ctx.strokeStyle = r.white ? '#fff' : '#ff8c42'; ctx.stroke();
    ctx.restore();
  }
  for (const b of FX.bolts) {
    if (b.t < 0) continue;
    const [x0, y0] = cellCenter(b.r, b.c), [x1, y1] = cellCenter(b.r2, b.c2);
    ctx.save(); ctx.globalAlpha = 1 - b.t / b.max;
    ctx.beginPath(); ctx.moveTo(x0, y0);
    const n = 6;
    for (let i = 1; i < n; i++) { const k = i / n; ctx.lineTo(lerp(x0, x1, k) + (Math.random() - 0.5) * cs * 0.4, lerp(y0, y1, k) + (Math.random() - 0.5) * cs * 0.4); }
    ctx.lineTo(x1, y1);
    ctx.lineWidth = cs * 0.14; ctx.strokeStyle = b.color; ctx.stroke();
    ctx.lineWidth = cs * 0.05; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.restore();
  }
  for (const p of FX.planes) {
    const [x, y, a] = planePos(p);
    const img = S['g' + (p.color >= 0 ? p.color : 0) + 'plane'];
    drawSpriteAt(img, x, y, cs * 1.05, a + 0.32);
    if (p.carry) { ctx.save(); ctx.globalAlpha = 0.8; circ(ctx, x, y, cs * 0.25); ctx.fillStyle = 'rgba(255,240,150,.6)'; ctx.fill(); ctx.restore(); }
  }
  for (const p of FX.paws) {
    if (p.t < 0) continue;
    const [x, y] = cellCenter(p.r, p.c), k = p.t / p.max;
    ctx.save(); ctx.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    const sc = k < 0.3 ? lerp(2.2, 1, k / 0.3) : 1;
    ctx.translate(x, y); ctx.scale(cs / 50 * sc, cs / 50 * sc);
    pawShape(ctx, 0, 0, 1, '#ff9fb8', '#d9577b');
    ctx.restore();
  }
  for (const p of FX.claws) {
    if (p.t < 0) continue;
    const [x, y] = cellCenter(p.r, p.c), k = p.t / p.max;
    ctx.save(); ctx.globalAlpha = 1 - k; ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath(); ctx.moveTo(x - cs * 0.4 + i * cs * 0.18, y - cs * 0.45); ctx.lineTo(x - cs * 0.4 + i * cs * 0.18 + cs * 0.8 * Math.min(1, k * 3), y - cs * 0.45 + cs * 0.9 * Math.min(1, k * 3));
      ctx.lineWidth = cs * 0.12; ctx.strokeStyle = '#2c2c3a'; ctx.stroke(); ctx.lineWidth = cs * 0.05; ctx.strokeStyle = '#d0bfff'; ctx.stroke();
    }
    ctx.restore();
  }
  for (const h of FX.hammers) {
    const [x, y] = cellCenter(h.r, h.c), k = h.t / h.max;
    const a = k < 0.5 ? lerp(-1.4, 0.2, easeOut(k / 0.5)) : 0.2;
    ctx.save(); ctx.globalAlpha = k > 0.8 ? 1 - (k - 0.8) / 0.2 : 1;
    ctx.translate(x + cs * 0.5, y + cs * 0.3); ctx.rotate(a);
    ctx.drawImage(S.i_hammer, -cs * 1.1, -cs * 1.1, cs * 1.3, cs * 1.3);
    ctx.restore();
  }
}
function drawParticles() {
  for (const p of FX.parts) {
    const a = clamp(p.life / 0.4, 0, 1);
    ctx.save(); ctx.globalAlpha = a; ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color;
    const s = p.size;
    if (p.shape === 'star') { star(ctx, 0, 0, s * 1.6, s * 0.6, 4); ctx.fill(); }
    else if (p.shape === 'shard') { ctx.fillRect(-s, -s * 0.5, s * 2, s); }
    else if (p.shape === 'heart') { ctx.beginPath(); ctx.moveTo(0, s * 0.8); ctx.bezierCurveTo(-s * 1.6, -s * 0.3, -s * 0.6, -s * 1.4, 0, -s * 0.5); ctx.bezierCurveTo(s * 0.6, -s * 1.4, s * 1.6, -s * 0.3, 0, s * 0.8); ctx.fill(); }
    else { circ(ctx, 0, 0, s); ctx.fill(); }
    ctx.restore();
  }
  for (const f of FX.flys) {
    const k = easeOut(clamp(f.t / f.dur, 0, 1));
    const mx = (f.x + f.tx) / 2 + (f.x < f.tx ? -1 : 1) * Lay.cs, my = Math.min(f.y, f.ty) - Lay.cs * 0.5;
    const x = lerp(lerp(f.x, mx, k), lerp(mx, f.tx, k), k), y = lerp(lerp(f.y, my, k), lerp(my, f.ty, k), k);
    const img = S[f.icon];
    drawSpriteAt(img, x, y, Lay.cs * lerp(0.8, 0.5, k));
  }
  for (const t of FX.texts) {
    const k = t.t / t.max;
    ctx.save(); ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    const sc = k < 0.15 ? lerp(0.5, 1.15, k / 0.15) : k < 0.3 ? lerp(1.15, 1, (k - 0.15) / 0.15) : 1;
    ctx.translate(t.x, t.y - k * Lay.cs * 0.7); ctx.scale(sc, sc);
    text(t.text, 0, 0, t.size, '#fff', t.color);
    ctx.restore();
  }
}
function drawHUD() {
  const g = game, s = Lay.s, x0 = Lay.colX, w = Lay.colW;
  hud.btns = [];
  const top = 8 * s, ph = Lay.topH - 14 * s;
  panel(x0 + 8 * s, top, w - 16 * s, ph, 24 * s);
  const mx = x0 + 54 * s, my = top + ph / 2;
  const timed = g.mode === 'timed';
  const val = timed ? Math.ceil(g.timeLeft) : g.moves;
  const low = timed ? g.timeLeft <= 10 : g.moves <= 5;
  const pulse = low ? 1 + 0.06 * Math.sin(clock * 10) : 1;
  ctx.save(); ctx.translate(mx, my); ctx.scale(pulse, pulse);
  circ(ctx, 0, 0, 38 * s);
  ctx.fillStyle = low ? rg(ctx, -10 * s, -12 * s, 4, 0, 0, 40 * s, [[0, '#ffb3b3'], [1, '#ff4d4d']]) : rg(ctx, -10 * s, -12 * s, 4, 0, 0, 40 * s, [[0, '#ffc2e0'], [1, '#d94a8a']]);
  ctx.fill(); ctx.lineWidth = 4 * s; ctx.strokeStyle = '#fff'; ctx.stroke();
  text(timed ? '秒數' : '步數', 0, -18 * s, 12 * s, '#fff');
  text(String(val), 0, 6 * s, 32 * s, '#fff', 'rgba(120,20,60,.55)');
  ctx.restore();
  const gx0 = x0 + 102 * s, gx1 = x0 + w - 70 * s;
  const lvl = cur.kind === 'level' ? `第 ${cur.def.id} 關` : cur.kind === 'practice' ? `🔮 練習・第 ${cur.def.id} 關` : cur.kind === 'daily' ? '每日挑戰' : '限時挑戰';
  text(lvl, (gx0 + gx1) / 2, top + 16 * s, 13 * s, '#9a6a86');
  hud.goalPos = [];
  if (timed) {
    text('最佳 ' + fmt(save.timedBest), (gx0 + gx1) / 2, top + 48 * s, 18 * s, '#d94a8a');
  } else {
    const n = g.goals.length, slot = Math.min(76 * s, (gx1 - gx0) / n);
    g.goals.forEach((gl, i) => {
      const cx = (gx0 + gx1) / 2 + (i - (n - 1) / 2) * slot, cy = top + 46 * s;
      hud.goalPos[i] = [cx, cy];
      const p = hud.goalPulse[i] > 0 ? 1 + 0.25 * Math.sin(hud.goalPulse[i] / 0.3 * Math.PI) : 1;
      const icon = gl.type === 'color' ? S['g' + gl.color] : gl.type === 'score' ? S.i_star : gl.type === 'crate' ? S.crate2 : gl.type === 'ice' ? S.ice2 : S[gl.type];
      drawSpriteAt(icon, cx, cy, 38 * s * p);
      const rem = g.remaining(gl), done = rem <= 0;
      if (done) {
        circ(ctx, cx + 14 * s, cy + 12 * s, 9 * s); ctx.fillStyle = '#36c25a'; ctx.fill(); ctx.lineWidth = 2 * s; ctx.strokeStyle = '#fff'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + 9.5 * s, cy + 12 * s); ctx.lineTo(cx + 13 * s, cy + 15.5 * s); ctx.lineTo(cx + 19 * s, cy + 8.5 * s); ctx.lineWidth = 2.6 * s; ctx.stroke();
      }
      const label = gl.type === 'score' ? fmt(rem) : String(rem);
      text(done ? '完成' : label, cx, cy + 27 * s, (gl.type === 'score' ? 13 : 16) * s, done ? '#36c25a' : '#4a2b3f', '#fff');
    });
  }
  const bx0 = gx0, bx1 = x0 + w - 26 * s, byy = top + ph - 18 * s, bh = 11 * s;
  shownScore = lerp(shownScore, g.score, 0.15); if (Math.abs(shownScore - g.score) < 5) shownScore = g.score;
  rr(ctx, bx0, byy - bh / 2, bx1 - bx0, bh, bh / 2); ctx.fillStyle = 'rgba(120,60,100,.15)'; ctx.fill();
  const cap = timed ? Math.max(30000, save.timedBest * 1.2) : (cur.def.s3 || 30000) * 1.12;
  const fr = clamp(shownScore / cap, 0, 1);
  if (fr > 0) { rr(ctx, bx0, byy - bh / 2, Math.max(bh, (bx1 - bx0) * fr), bh, bh / 2); ctx.fillStyle = lg(ctx, bx0, 0, bx1, 0, [[0, '#ffd43b'], [1, '#ff8c42']]); ctx.fill(); }
  if (!timed) {
    const marks = [cur.def.s2 ? cur.def.s2 * 0.45 : cap * 0.3, cur.def.s2 || cap * 0.6, cur.def.s3 || cap * 0.85];
    marks.forEach((m, i) => {
      const xx = bx0 + (bx1 - bx0) * clamp(m / cap, 0, 1);
      const on = i === 0 ? g.goalsDone() || g.phase === 'won' : g.score >= m;
      drawSpriteAt(on ? S.i_star : S.i_starOff, xx, byy, 20 * s);
    });
  }
  text(fmt(shownScore), bx0 + 2 * s, byy - 15 * s, 13 * s, '#a35d00', null, 'left');
  if (g.fever > 0) text(`喵力全開 ×2（剩 ${g.fever} 步）`, bx1, byy - 15 * s, 12 * s, '#ff5fa2', null, 'right');

  // 下方：夥伴與道具
  const by0 = VH - Lay.botH;
  panel(x0 + 8 * s, by0 + 4 * s, w - 16 * s, Lay.botH - 12 * s, 24 * s);
  const cy = by0 + Lay.botH / 2 - 2 * s;
  if (g.comp) {
    const cx = x0 + 56 * s, R = 36 * s, ready = g.skillReady();
    const cdef = COMPANIONS.find(c => c.id === g.comp.id);
    if (ready) { ctx.save(); ctx.globalAlpha = 0.5 + 0.3 * Math.sin(clock * 6); circ(ctx, cx, cy, R + 8 * s); ctx.fillStyle = '#ffe066'; ctx.fill(); ctx.restore(); }
    circ(ctx, cx, cy, R); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.lineWidth = 6 * s; ctx.strokeStyle = 'rgba(120,60,100,.15)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + TAU * g.comp.charge / g.comp.max);
    ctx.strokeStyle = ready ? '#ffb400' : '#ff7eb6'; ctx.stroke();
    const blink = (clock % 3.2) < 0.12;
    const bob = ready ? Math.sin(clock * 8) * 3 * s : 0;
    drawSpriteAt(S[(blink ? 'catb_' : 'cat_') + g.comp.id], cx, cy + 2 * s + bob, R * 1.75);
    hud.btns.push({ x: cx, y: cy, r: R, act: 'skill' });
    const tx = cx + R + 10 * s;
    text(cdef.name + '・' + cdef.breed, tx, cy - 16 * s, 14 * s, '#4a2b3f', null, 'left');
    text(cdef.skill, tx, cy + 3 * s, 13 * s, '#d94a8a', null, 'left');
    text(ready ? '點貓咪施放！' : `集氣 ${g.comp.charge}/${g.comp.max}`, tx, cy + 21 * s, 11 * s, ready ? '#ff8c00' : '#9a6a86', null, 'left', 700);
  }
  const items = [['shuffle', '洗牌'], ['glove', '交換'], ['hammer', '貓槌']];
  items.forEach(([k, label], i) => {
    const bxx = x0 + w - 44 * s - i * 58 * s, R = 24 * s;
    const active = booster === k;
    if (active) { circ(ctx, bxx, cy - 4 * s, R + 6 * s); ctx.fillStyle = `rgba(255,224,102,${0.6 + 0.3 * Math.sin(clock * 8)})`; ctx.fill(); }
    drawSpriteAt(S['i_' + k], bxx, cy - 4 * s, R * 2.1);
    const n = boosterLeft(k);
    circ(ctx, bxx + R * 0.8, cy - 4 * s - R * 0.75, 10 * s); ctx.fillStyle = isPractice() ? '#8a5cf6' : n > 0 ? '#ff4d6d' : '#36c25a'; ctx.fill();
    ctx.lineWidth = 2 * s; ctx.strokeStyle = '#fff'; ctx.stroke();
    text(isPractice() ? '∞' : n > 0 ? String(n) : '+', bxx + R * 0.8, cy - 4 * s - R * 0.75, 12 * s, '#fff');
    text(label, bxx, cy + R + 4 * s, 12 * s, '#7a4a66');
    hud.btns.push({ x: bxx, y: cy - 4 * s, r: R + 4 * s, act: k });
  });
  if (booster) {
    const msg = booster === 'hammer' ? '點一個格子，用貓槌敲下去！' : gloveSel ? '再點旁邊的一格來交換' : '點兩個相鄰的格子，免費交換';
    const yy = Lay.by - 18 * s;
    ctx.save(); ctx.font = `900 ${14 * s}px ${FONT}`; const tw = ctx.measureText(msg).width + 30 * s; ctx.restore();
    panel(VW / 2 - tw / 2, yy - 14 * s, tw, 28 * s, 14 * s, 'rgba(74,43,63,.9)');
    text(msg, VW / 2, yy, 14 * s, '#fff');
  }
}
function drawOverlay() {
  const s = Lay.s;
  if (FX.cutin) {
    const k = FX.cutin.t / FX.cutin.max, id = FX.cutin.id;
    const cdef = COMPANIONS.find(c => c.id === id);
    const a = k < 0.15 ? k / 0.15 : k > 0.8 ? (1 - k) / 0.2 : 1;
    const cy = VH * 0.42, h = 110 * s;
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = lg(ctx, 0, cy - h / 2, 0, cy + h / 2, [[0, 'rgba(255,140,190,.95)'], [1, 'rgba(160,110,255,.95)']]);
    ctx.beginPath(); ctx.moveTo(0, cy - h / 2 + 12 * s); ctx.lineTo(VW, cy - h / 2 - 12 * s); ctx.lineTo(VW, cy + h / 2 - 12 * s); ctx.lineTo(0, cy + h / 2 + 12 * s); ctx.closePath(); ctx.fill();
    const slide = k < 0.2 ? easeOut(k / 0.2) : 1;
    const catX = lerp(-80 * s, VW / 2 - 110 * s, slide);
    drawSpriteAt(S['cat_' + id], catX, cy, 120 * s);
    text(cdef.name + '：' + cdef.skill + '！', lerp(VW + 100 * s, VW / 2 + 50 * s, slide), cy, 24 * s, '#fff', '#a4245f');
    ctx.restore();
  }
  if (FX.banner) {
    const b = FX.banner, k = b.t / b.max;
    const sc = k < 0.18 ? lerp(0.3, 1.15, k / 0.18) : k < 0.3 ? lerp(1.15, 1, (k - 0.18) / 0.12) : 1;
    const a = k > 0.8 ? (1 - k) / 0.2 : 1;
    const cy = Lay.by ? Lay.by + Lay.bh * 0.42 : VH * 0.42;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(VW / 2, cy); ctx.scale(sc, sc);
    const size = (b.big ? 40 : b.level >= 5 ? 38 : 32) * s;
    const col = b.fever ? '#ffe066' : ['#fff', '#fff', '#fff', '#ffe066', '#ffb3d6', '#b5f0ff', '#ffd43b', '#ffe066'][clamp(b.level, 0, 7)];
    text(b.text, 0, 0, size, col, '#c2367e');
    if (b.sub) text(b.sub, 0, size * 0.95, 15 * s, '#fff', '#7a3a66');
    ctx.restore();
  }
  if (FX.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${FX.flash * 0.6})`; ctx.fillRect(0, 0, VW, VH); }
}
function drawPlay(dt) {
  if (game.phase === 'idle' && !game.hint) {
    const delay = cur.kind === 'level' && cur.def.id <= 2 ? 3 : 7;
    if (game.hintT > delay) { const ms = game.findMoves(0); if (ms.length) game.hint = ms[Math.floor(Math.random() * ms.length)]; }
  }
  drawBoard();
  drawHUD();
  drawParticles();
  drawOverlay();
}

/* ================= 主迴圈 ================= */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  clock += dt;
  if (scene === 'play' && game && !paused) {
    game.update(dt);
    for (const e of game.fx) handleFx(e);
    game.fx.length = 0;
    updateFX(dt);
    checkEnd();
  }
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawBackground(scene === 'play' ? theme : 10, paused ? 0 : dt);
  if (scene === 'play' && game) drawPlay(dt);
  requestAnimationFrame(frame);
}
function checkEnd() {
  if (endShown) return;
  if (game.mode !== 'timed' && game.phase === 'idle' && game.moves <= 5 && game.moves > 0 && !lowWarned) {
    lowWarned = true; toast(`只剩 ${game.moves} 步了，加油！`);
  }
  if (game.phase === 'won') { endShown = true; setTimeout(showWin, 500); }
  else if (game.phase === 'lost') { endShown = true; setTimeout(showLose, 500); }
  else if (game.phase === 'over') { endShown = true; setTimeout(showTimedEnd, 500); }
}

/* ================= 操作 ================= */
function hudAct(act) {
  Snd.play('click');
  if (act === 'skill') {
    if (game.skillReady()) { if (game.useSkill()) { sel = null; booster = null; } }
    else toast('消除物件可以幫貓咪集氣喔！');
    return;
  }
  if (game.phase !== 'idle' && act !== booster) { toast('等盤面停下來再用道具'); return; }
  if (boosterLeft(act) <= 0) { offerBuy(act); return; }
  if (act === 'shuffle') {
    if (game.useShuffle()) { spendBooster('shuffle'); booster = null; }
    return;
  }
  booster = booster === act ? null : act;
  gloveSel = null; sel = null;
}
// 練習模式（秘密選關，超過目前進度的關卡）道具無限用、不扣存檔
const isPractice = () => !!(cur && cur.kind === 'practice');
const boosterLeft = k => (isPractice() ? 99 : save.boosters[k]);
function spendBooster(k) { if (!isPractice()) { save.boosters[k]--; persist(); } }
function onDown(e) {
  Snd.init();
  if (scene !== 'play' || paused || !game || !$('#modal').classList.contains('hidden')) return;
  const x = e.clientX, y = e.clientY;
  for (const b of hud.btns) if (Math.hypot(b.x - x, b.y - y) <= b.r * 1.15) { hudAct(b.act); return; }
  const cell = cellAt(x, y);
  if (!cell) { sel = null; gloveSel = null; return; }
  const [r, c] = cell;
  if (booster === 'hammer') {
    if (game.useHammer(r, c)) { spendBooster('hammer'); booster = null; }
    return;
  }
  if (booster === 'glove') {
    if (gloveSel && Math.abs(gloveSel[0] - r) + Math.abs(gloveSel[1] - c) === 1) {
      if (game.trySwap(gloveSel[0], gloveSel[1], r, c, true)) { spendBooster('glove'); booster = null; gloveSel = null; return; }
    }
    gloveSel = game.swappable(r, c) ? [r, c] : null;
    if (gloveSel) drag = { r, c, x, y, free: true };
    return;
  }
  if (sel && Math.abs(sel[0] - r) + Math.abs(sel[1] - c) === 1) {
    if (game.trySwap(sel[0], sel[1], r, c)) { sel = null; return; }
  }
  if (sel && sel[0] === r && sel[1] === c) { sel = null; drag = { r, c, x, y }; return; }
  if (game.swappable(r, c)) { sel = [r, c]; drag = { r, c, x, y }; } else sel = null;
}
function onMove(e) {
  if (!drag || !game) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < Lay.cs * 0.3) return;
  let dr = 0, dc = 0;
  if (Math.abs(dx) > Math.abs(dy)) dc = Math.sign(dx); else dr = Math.sign(dy);
  const ok = game.trySwap(drag.r, drag.c, drag.r + dr, drag.c + dc, drag.free);
  if (ok && drag.free) { spendBooster('glove'); booster = null; gloveSel = null; }
  if (ok) sel = null;
  drag = null;
}
cv.addEventListener('pointerdown', onDown);
window.addEventListener('pointermove', onMove);
window.addEventListener('pointerup', () => { drag = null; });
window.addEventListener('pointercancel', () => { drag = null; });
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

/* ================= 介面（DOM） ================= */
function showScreen(name) {
  $('#title').classList.toggle('hidden', name !== 'title');
  $('#map').classList.toggle('hidden', name !== 'map');
  $('#btn-pause').classList.toggle('hidden', name !== 'play');
  if (name !== 'play') { scene = name; game = null; }
  refreshCounters();
}
function refreshCounters() {
  $$('.coins').forEach(e => { e.textContent = fmt(save.coins); });
  const st = Object.values(save.stars).reduce((a, b) => a + b, 0);
  $$('.stars-total').forEach(e => { e.textContent = st + ' / ' + LEVELS.length * 3; });
  $$('[data-act="music"]').forEach(b => { b.style.opacity = save.music ? 1 : 0.45; });
  $$('[data-act="sound"]').forEach(b => { b.textContent = save.sound ? '🔊' : '🔈'; b.style.opacity = save.sound ? 1 : 0.45; });
}
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 1800);
}
function openModal(html, onMount) {
  $('#card').innerHTML = html;
  $('#modal').classList.remove('hidden');
  if (scene === 'play') paused = true;
  if (onMount) onMount($('#card'));
}
function closeModal() {
  $('#modal').classList.add('hidden');
  if (scene === 'play') paused = false;
}
function showTitle() { closeModal(); showScreen('title'); theme = 10; }
function showMap(scrollTo) {
  closeModal(); showScreen('map'); buildMap();
  const target = document.querySelector('.node.cur') || document.querySelector(`[data-level="${scrollTo || save.unlocked}"]`);
  if (target) target.scrollIntoView({ block: 'center' });
}
const WORLD_EMOJI = ['🌤', '🍰', '🌷', '⛵', '⛄', '🌙', '🏮', '🌲', '🌵', '👑'];
function buildMap() {
  const inner = $('#map-inner');
  inner.innerHTML = '';
  WORLDS.forEach((W, wi) => {
    const sec = document.createElement('div');
    sec.className = 'world w' + wi;
    const diff = Math.round((1 - WORLD_TARGET[wi]) * 10);
    sec.innerHTML = `<h2>${WORLD_EMOJI[wi]} 世界 ${wi + 1}・${W.name}</h2><div class="sub">第 ${wi * 10 + 1}–${wi * 10 + 10} 關　難度 ${'🐾'.repeat(Math.max(1, Math.ceil(diff / 2)))}</div>`;
    let prevX = null;
    for (let i = 0; i < 10; i++) {
      const id = wi * 10 + i + 1;
      const row = document.createElement('div'); row.className = 'node-row';
      const xp = 50 + 30 * Math.sin(i * 1.15 + wi * 0.7);
      if (prevX != null) for (let d = 1; d <= 3; d++) {
        const dot = document.createElement('div');
        const k = d / 4;
        dot.style.cssText = `position:absolute;left:${lerp(prevX, xp, k)}%;top:${-34 + 40 * k}px;width:9px;height:9px;margin-left:-4px;border-radius:50%;background:rgba(255,255,255,.75);`;
        row.appendChild(dot);
      }
      prevX = xp;
      const b = document.createElement('button');
      const stars = save.stars[id] || 0;
      const locked = id > save.unlocked;
      b.className = 'node' + (locked ? ' locked' : stars ? ' done' : '') + (id === save.unlocked ? ' cur' : '');
      b.style.left = xp + '%';
      b.dataset.level = id;
      b.innerHTML = (locked ? '🔒' : id) + (locked ? '' : `<span class="st">${'★'.repeat(stars)}<i>${'★'.repeat(3 - stars)}</i></span>`) +
        (id === save.unlocked ? `<img class="me" src="${iconURL('cat_' + (save.comp || 'mochi'))}" alt="">` : '');
      if (!locked) b.onclick = () => { Snd.init(); Snd.play('click'); openLevel(id); };
      row.appendChild(b);
      sec.appendChild(row);
      if (i === 4 || i === 9) {
        const crow = document.createElement('div'); crow.className = 'node-row';
        const cx = 50 + 30 * Math.sin((i + 0.5) * 1.15 + wi * 0.7 + 1.6);
        const opened = save.chests[id], ready = save.unlocked > id && !opened;
        const ch = document.createElement('button');
        ch.className = 'chest' + (ready ? ' ready' : '') + (opened ? ' opened' : '');
        ch.style.left = cx + '%';
        ch.innerHTML = `<img src="${iconURL(opened ? 'chestOpen' : 'chest')}" alt="寶箱">`;
        ch.onclick = () => openChest(id);
        crow.appendChild(ch);
        sec.appendChild(crow);
        prevX = cx;
      }
    }
    inner.appendChild(sec);
  });
}
function openChest(id) {
  Snd.init();
  if (save.chests[id]) { toast('這個寶箱已經打開過囉'); return; }
  if (save.unlocked <= id) { toast(`通過第 ${id} 關就能打開寶箱！`); return; }
  const coins = 60 + Math.floor(id / 5) * 10;
  const keys = ['hammer', 'glove', 'shuffle', 'moves5'];
  const k = keys[Math.floor(Math.random() * keys.length)];
  save.chests[id] = 1; save.coins += coins; save.boosters[k]++; persist();
  Snd.play('coin'); Snd.play('meow', 2);
  openModal(`<h1>打開寶箱！</h1><img src="${iconURL('chestOpen')}" style="width:110px">
    <p>獲得 <span class="reward"><img src="${iconURL('coin')}">${coins}</span></p>
    <p>還有 <b>${BOOSTER_NAME[k]} ×1</b> <img src="${iconURL(k)}" style="width:40px;vertical-align:middle"></p>
    <div class="buttons"><button class="btn" id="ok">太棒了！</button></div>`, c => { c.querySelector('#ok').onclick = () => { closeModal(); buildMap(); refreshCounters(); }; });
}
const BOOSTER_NAME = { hammer: '貓槌', glove: '貓掌手套', shuffle: '洗牌', moves5: '+5 步' };
const BOOSTER_DESC = { hammer: '敲掉任意一格（障礙也行）', glove: '免費交換相鄰兩格，不用步數', shuffle: '重新洗亂盤面', moves5: '步數用完時可以多走 5 步' };
const PRICE = { hammer: 60, glove: 50, shuffle: 40, moves5: 90 };
function goalsHTML(goals, g) {
  return `<div class="goals">${goals.map(gl => {
    const n = g ? g.remaining(gl) : gl.type === 'score' ? gl.n : gl.n;
    let count;
    if (g) count = gl.type === 'score' ? fmt(n) : n;
    else count = ['ice', 'crate', 'hair', 'board', 'paint', 'can'].includes(gl.type) ? '全部' : gl.type === 'boss' ? '打倒' : gl.type === 'score' ? fmt(gl.n) : '×' + gl.n;
    return `<div class="goal"><img src="${iconURL(goalIconName(gl))}" alt=""><b>${count}</b><small>${goalLabel(gl)}</small></div>`;
  }).join('')}</div>`;
}
function compPicker(card) {
  const box = card.querySelector('.comps'), desc = card.querySelector('.compdesc');
  if (!COMPANIONS.find(c => c.id === save.comp && compUnlocked(c))) save.comp = 'mochi';
  const render = () => {
    box.innerHTML = COMPANIONS.map(c => `<div class="comp ${compUnlocked(c) ? '' : 'locked'} ${save.comp === c.id ? 'sel' : ''}" data-id="${c.id}">
      <img src="${iconURL('catn_' + c.id)}" alt=""><span>${compUnlocked(c) ? c.name : '第' + c.unlock + '關'}</span></div>`).join('');
    const c = COMPANIONS.find(x => x.id === save.comp);
    desc.innerHTML = `<b style="color:#d94a8a">${c.name}（${c.breed}）・${c.skill}</b><br>${c.desc}`;
    box.querySelectorAll('.comp').forEach(el => el.onclick = () => {
      const cc = COMPANIONS.find(x => x.id === el.dataset.id);
      if (!compUnlocked(cc)) { toast(`通過第 ${cc.unlock - 1} 關後，${cc.name}就會加入！`); return; }
      save.comp = cc.id; persist(); Snd.play('meow', 2); render();
    });
  };
  render();
}
function openLevel(id) {
  const def = LEVELS[id - 1];
  const w = WORLDS[def.world];
  const practice = id > save.unlocked;
  freeComp = practice;
  const best = save.best[id] ? `<h3>最佳紀錄 ${fmt(save.best[id])}　${'★'.repeat(save.stars[id] || 0)}</h3>` : `<h3>${WORLD_EMOJI[def.world]} ${w.name}</h3>`;
  openModal(`<button class="close" id="x">✕</button><h1>第 ${id} 關</h1>${best}
    ${practice ? '<div class="practice">🔮 練習模式：道具無限用，但不記錄星星、金幣和排行榜</div>' : ''}
    ${goalsHTML(def.goals)}
    <p>可用步數：<b style="color:#d94a8a;font-size:22px">${def.moves}</b> 步</p>
    ${def.tip ? `<div class="tip"><img src="${iconURL('cat_mochi')}" alt=""><span>${def.tip}</span></div>` : ''}
    <p style="margin-bottom:0">選一隻貓咪夥伴：</p><div class="comps"></div><div class="compdesc"></div>
    <div class="buttons"><button class="btn big" id="go">開始！</button></div>`, card => {
    compPicker(card);
    card.querySelector('#x').onclick = () => { closeModal(); };
    card.querySelector('#go').onclick = () => { closeModal(); startPlay(def, practice ? 'practice' : 'level', save.comp); };
  });
}
function openDaily() {
  Snd.init(); freeComp = false;
  const d = today(), def = makeDaily(d);
  const rec = save.daily[d];
  openModal(`<button class="close" id="x">✕</button><h1>每日挑戰</h1><h3>${d}　今天的盤面每個人都一樣！</h3>
    ${goalsHTML(def.goals)}<p>步數 <b>${def.moves}</b>　·　首次過關獎勵 <span class="reward"><img src="${iconURL('coin')}">100</span></p>
    ${rec ? `<p>今日最佳：${fmt(rec.best)} ${rec.won ? '✅ 已過關' : ''}</p>` : ''}
    <p style="margin-bottom:0">選一隻貓咪夥伴：</p><div class="comps"></div><div class="compdesc"></div>
    <div class="buttons"><button class="btn big" id="go">挑戰！</button></div>`, card => {
    compPicker(card);
    card.querySelector('#x').onclick = closeModal;
    card.querySelector('#go').onclick = () => { closeModal(); startPlay(def, 'daily', save.comp); };
  });
}
function startTimed() {
  Snd.init(); freeComp = false;
  openModal(`<button class="close" id="x">✕</button><h1>限時挑戰</h1><h3>60 秒內盡量拿高分！</h3>
    <p>做出特殊物件 <b>+1 秒</b>，彩虹貓球 <b>+3 秒</b><br>每 800 分換 1 枚金幣</p><p>最佳紀錄：<b>${fmt(save.timedBest)}</b></p>
    <p style="margin-bottom:0">選一隻貓咪夥伴：</p><div class="comps"></div><div class="compdesc"></div>
    <div class="buttons"><button class="btn big blue" id="go">開始計時！</button></div>`, card => {
    compPicker(card);
    card.querySelector('#x').onclick = closeModal;
    card.querySelector('#go').onclick = () => { closeModal(); startPlay(makeTimed(), 'timed', save.comp); };
  });
}
function starsHTML(n) {
  return `<div class="stars">${[0, 1, 2].map(i => `<img src="${iconURL('star')}" data-i="${i}" class="${i < n ? 'pending' : ''}" alt="">`).join('')}</div>`;
}
function animateStars(card, n) {
  card.querySelectorAll('.stars img').forEach((img, i) => {
    if (i < n) setTimeout(() => { img.classList.add('on'); Snd.play('star', i); }, 350 + i * 380);
  });
}
function showWin() {
  const g = game, def = cur.def;
  if (cur.kind === 'practice') { showPracticeWin(); return; }
  let coins = 0, extra = '', next = '';
  if (cur.kind === 'level') {
    const id = def.id, prev = save.stars[id] || 0;
    coins = 20 + g.stars * 10 + (prev ? 0 : 30);
    save.stars[id] = Math.max(prev, g.stars);
    save.best[id] = Math.max(save.best[id] || 0, g.score);
    const before = save.unlocked;
    if (save.unlocked <= id) save.unlocked = Math.min(LEVELS.length, id + 1);
    const newComp = COMPANIONS.find(c => c.unlock > before && c.unlock <= save.unlocked);
    if (newComp) extra = `<div class="tip"><img src="${iconURL('cat_' + newComp.id)}" alt=""><span><b>新夥伴加入！</b><br>${newComp.breed}「${newComp.name}」：${newComp.desc}</span></div>`;
    if (id === LEVELS.length) extra += `<p>🎉 你通過了全部 ${LEVELS.length} 關，成為貓神宮殿的傳說喵！</p>`;
    if (id < LEVELS.length) next = `<button class="btn big" id="next">下一關 ▶</button>`;
  } else if (cur.kind === 'daily') {
    const d = today(), rec = save.daily[d] || { best: 0, won: false };
    coins = rec.won ? 20 : 100;
    save.daily[d] = { best: Math.max(rec.best, g.score), won: true };
  }
  save.coins += coins; persist();
  openModal(`<h1>過關啦！</h1>${starsHTML(g.stars)}<div class="big-num">${fmt(g.score)}</div>
    <p>救出小貓 ${g.stats.kittens}　·　特殊物件 ${g.stats.specials}　·　最高連鎖 ${g.stats.maxCascade}</p>
    <p><span class="reward"><img src="${iconURL('coin')}">+${coins}</span></p>${extra}
    <div class="buttons">${next}<div class="row"><button class="btn small" id="again">↻ 再玩一次</button><button class="btn small blue" id="map">地圖</button></div></div>`, card => {
    animateStars(card, g.stars);
    setTimeout(() => Snd.play('coin'), 1500);
    const n = card.querySelector('#next');
    if (n) n.onclick = () => { closeModal(); openLevelAfterMap(def.id + 1); };
    card.querySelector('#again').onclick = () => { closeModal(); cur.kind === 'daily' ? openDaily() : openLevelAfterMap(def.id); };
    card.querySelector('#map').onclick = () => { cur.kind === 'daily' ? showTitle() : showMap(); };
  });
}
function openLevelAfterMap(id) { showMap(id); openLevel(id); }
function showPracticeWin() {
  const g = game, def = cur.def;
  openModal(`<h1>練習過關！</h1>${starsHTML(g.stars)}<div class="big-num">${fmt(g.score)}</div>
    <div class="practice">🔮 練習模式不記錄星星、金幣和排行榜<br>從地圖一路破到第 ${def.id} 關，成績才會算數喔！</div>
    <div class="buttons"><div class="row"><button class="btn small" id="again">↻ 再玩一次</button><button class="btn small purple" id="sec">🔮 選別關</button></div>
    <button class="btn small blue" id="map">地圖</button></div>`, card => {
    animateStars(card, g.stars);
    card.querySelector('#again').onclick = () => { closeModal(); openLevel(def.id); };
    card.querySelector('#sec').onclick = () => { showMap(); openSecret(); };
    card.querySelector('#map').onclick = () => showMap();
  });
}
function showLose() {
  const g = game, def = cur.def;
  if (cur.kind === 'daily') { const d = today(), rec = save.daily[d] || { best: 0, won: false }; save.daily[d] = { best: Math.max(rec.best, g.score), won: rec.won }; persist(); }
  const practice = cur.kind === 'practice';
  const have = practice ? 99 : save.boosters.moves5;
  const canBuy = save.coins >= PRICE.moves5;
  const boom = g.loseReason === 'bomb';
  const stuck = g.loseReason === 'stuck';
  openModal(`<h1>${boom ? '炸彈爆炸了！' : stuck ? '盤面卡住了…' : '步數用完了…'}</h1><h3>${boom ? '毛球炸彈數到 0 了！用 +5 步可以把炸彈重設回 5 步。剩下的目標：' : stuck ? '已經沒有可以走的步了，重新挑戰看看吧！剩下的目標：' : '還差一點點！剩下的目標：'}</h3>${goalsHTML(g.goals.filter(x => g.remaining(x) > 0), g)}
    <div class="buttons">
      ${practice ? '<button class="btn big" id="plus">🔮 +5 步（練習免費）</button>' : have > 0 ? `<button class="btn big" id="plus">使用 +5 步（剩 ${have}）</button>` :
        `<button class="btn big" id="plus" ${canBuy ? '' : 'disabled'}>+5 步　<img src="${iconURL('coin')}" style="width:22px;vertical-align:middle"> ${PRICE.moves5}</button>`}
      <div class="row"><button class="btn small" id="retry">↻ 重新挑戰</button><button class="btn small blue" id="map">放棄</button></div>
    </div>`, card => {
    card.querySelector('#plus').onclick = () => {
      if (practice) { /* 免費 */ } else if (save.boosters.moves5 > 0) save.boosters.moves5--;
      else if (save.coins >= PRICE.moves5) save.coins -= PRICE.moves5;
      else return;
      persist(); closeModal(); game.addMoves(5); endShown = false; lowWarned = true; Snd.play('meow', 2); toast('步數 +5！');
    };
    card.querySelector('#retry').onclick = () => { closeModal(); startPlay(def, cur.kind, save.comp); };
    card.querySelector('#map').onclick = () => { cur.kind === 'daily' ? showTitle() : showMap(); };
  });
}
function showTimedEnd() {
  const g = game, best = save.timedBest, rec = g.score > best;
  const coins = Math.floor(g.score / 800);
  save.timedBest = Math.max(best, g.score); save.coins += coins; persist();
  openModal(`<h1>時間到！</h1>${rec ? '<h3>🎉 新紀錄！</h3>' : `<h3>最佳紀錄 ${fmt(save.timedBest)}</h3>`}<div class="big-num">${fmt(g.score)}</div>
    <p>特殊物件 ${g.stats.specials}　·　組合技 ${g.stats.combos}　·　最高連鎖 ${g.stats.maxCascade}</p>
    <p><span class="reward"><img src="${iconURL('coin')}">+${coins}</span></p>
    <div class="buttons"><button class="btn big blue" id="again">再來一次</button><button class="btn small" id="home">主畫面</button></div>`, card => {
    if (rec) Snd.play('meow', 2);
    card.querySelector('#again').onclick = () => { closeModal(); startPlay(makeTimed(), 'timed', save.comp); };
    card.querySelector('#home').onclick = showTitle;
  });
}
function openPause() {
  if (scene !== 'play') return;
  Snd.play('click');
  openModal(`<h1>休息一下</h1><img src="${iconURL('cat_' + (game.comp ? game.comp.id : 'mochi'))}" style="width:100px">
    <div class="buttons"><button class="btn big" id="resume">繼續遊戲</button>
    <div class="toggle-row"><button class="btn small blue" id="mus">音樂：${save.music ? '開' : '關'}</button><button class="btn small blue" id="snd">音效：${save.sound ? '開' : '關'}</button></div>
    <div class="row"><button class="btn small" id="restart">↻ 重新開始</button><button class="btn small purple" id="quit">離開</button></div></div>`, card => {
    card.querySelector('#resume').onclick = closeModal;
    card.querySelector('#mus').onclick = e => { Snd.setMusic(!save.music); e.target.textContent = '音樂：' + (save.music ? '開' : '關'); };
    card.querySelector('#snd').onclick = e => { Snd.setSound(!save.sound); e.target.textContent = '音效：' + (save.sound ? '開' : '關'); };
    card.querySelector('#restart').onclick = () => { closeModal(); startPlay(cur.kind === 'timed' ? makeTimed() : cur.def, cur.kind, save.comp); };
    card.querySelector('#quit').onclick = () => { cur.kind === 'level' || cur.kind === 'practice' ? showMap() : showTitle(); };
  });
}
function offerBuy(k) {
  const can = save.coins >= PRICE[k];
  openModal(`<h1>${BOOSTER_NAME[k]}</h1><img src="${iconURL(k)}" style="width:90px"><p>${BOOSTER_DESC[k]}</p>
    <p>你的金幣：<b>${fmt(save.coins)}</b></p>
    <div class="buttons"><button class="btn big" id="buy" ${can ? '' : 'disabled'}>購買　<img src="${iconURL('coin')}" style="width:22px;vertical-align:middle"> ${PRICE[k]}</button>
    <button class="btn small blue" id="no">不用了</button></div>`, card => {
    card.querySelector('#buy').onclick = () => { save.coins -= PRICE[k]; save.boosters[k]++; persist(); Snd.play('coin'); closeModal(); toast(`獲得 ${BOOSTER_NAME[k]}！`); };
    card.querySelector('#no').onclick = closeModal;
  });
}
function openShop() {
  Snd.init();
  const render = card => {
    card.innerHTML = `<button class="close" id="x">✕</button><h1>貓咪商店</h1><h3>金幣 <img src="${iconURL('coin')}" style="width:20px;vertical-align:middle"> ${fmt(save.coins)}</h3>
      <div class="shop">${Object.keys(PRICE).map(k => `<div class="item"><img src="${iconURL(k)}" alt=""><b>${BOOSTER_NAME[k]}（有 ${save.boosters[k]}）</b>
        <small>${BOOSTER_DESC[k]}</small><button class="btn small" data-buy="${k}" ${save.coins >= PRICE[k] ? '' : 'disabled'}>💰 ${PRICE[k]}</button></div>`).join('')}</div>
      <p style="font-size:13px;color:#9a6a86">過關、拿星星、開寶箱、每日挑戰都能賺金幣喔！</p>`;
    card.querySelector('#x').onclick = () => { closeModal(); refreshCounters(); };
    card.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
      const k = b.dataset.buy; if (save.coins < PRICE[k]) return;
      save.coins -= PRICE[k]; save.boosters[k]++; persist(); Snd.play('coin'); render(card); refreshCounters();
    });
  };
  openModal('', render);
}
function openGift() {
  Snd.init();
  const d = today();
  if (save.lastGift === d) {
    openModal(`<h1>每日禮物</h1><img src="${iconURL('chestOpen')}" style="width:100px"><p>今天的禮物已經領過囉！<br>明天再來找貓咪們玩吧～</p>
      <div class="buttons"><button class="btn" id="ok">好喔</button></div>`, c => { c.querySelector('#ok').onclick = closeModal; });
    return;
  }
  const coins = 50 + Math.floor(Math.random() * 6) * 20;
  const keys = ['hammer', 'glove', 'shuffle', 'moves5'], k = keys[Math.floor(Math.random() * keys.length)];
  save.lastGift = d; save.coins += coins; save.boosters[k]++; persist();
  Snd.play('meow', 2); setTimeout(() => Snd.play('coin'), 300);
  openModal(`<h1>每日禮物</h1><img src="${iconURL('cat_snow')}" style="width:100px"><p>貓咪們準備了禮物給你！</p>
    <p><span class="reward"><img src="${iconURL('coin')}">+${coins}</span>　<b>${BOOSTER_NAME[k]} ×1</b></p>
    <div class="buttons"><button class="btn" id="ok">謝謝喵～</button></div>`, c => { c.querySelector('#ok').onclick = () => { closeModal(); refreshCounters(); }; });
}

/* ================= 玩家名稱（同一個名稱 = 同一份進度） ================= */
function refreshPlayer() {
  $$('.player-name').forEach(e => { e.textContent = save.name || '設定名稱'; });
  $$('.player').forEach(e => { e.classList.toggle('unnamed', !save.name); });
}
let askedName = false;
// 換成某個名稱：雲端有 → 讀回之前的進度；沒有 → 新玩家（這台裝置沒取名的進度會跟著這個名稱）
async function login(name) {
  if (name === save.name) { const ok = await Cloud.sync(); return { kind: 'same', ok }; }
  storeProfile();
  const profs = loadProfiles();
  let cloud = null, offline = !Cloud.on;
  if (Cloud.on) { try { cloud = await Cloud.get(name); } catch (e) { offline = true; } }
  const prof = profs[name] ? cleanSave(profs[name]) : null;
  let base, kind;
  if (cloud) { base = prof ? mergeSave(prof, cloud) : cloud; kind = 'cloud'; }
  else if (prof) { base = prof; kind = 'local'; }
  else if (!save.name) { base = cleanSave(save); kind = 'claim'; }
  else { base = cleanSave(null); kind = 'new'; }
  base.name = name; base.music = save.music; base.sound = save.sound;
  replaceSave(base);
  persist(true); storeProfile();
  refreshPlayer(); refreshCounters();
  let ok = false;
  if (Cloud.on) ok = await Cloud.sync();
  return { kind, ok, offline };
}
function openName(then) {
  Snd.init();
  askedName = true;
  const profs = loadProfiles();
  const names = Object.keys(profs).filter(n => n && n !== save.name).slice(0, 6);
  openModal(`<button class="close" id="x">✕</button><h1>你叫什麼名字？</h1>
    <h3>取個名字就能登上線上排行榜！<br>換手機或電腦時輸入<b>同一個名稱</b>，就能接著玩之前的進度。</h3>
    <input id="nm" class="name-in" maxlength="10" placeholder="最多 10 個字" autocomplete="off" value="${esc(save.name)}">
    ${names.length ? `<div class="chips"><small>這台裝置玩過：</small>${names.map(n => `<button class="chip" data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
    <p class="name-msg" id="msg"></p>
    <div class="buttons"><button class="btn big" id="ok">確定</button>${then && !save.name ? '<button class="btn small blue" id="skip">先不用，直接玩</button>' : ''}</div>`, card => {
    const inp = card.querySelector('#nm'), msg = card.querySelector('#msg'), okb = card.querySelector('#ok');
    const go = async () => {
      const name = cleanName(inp.value);
      if (!name) { msg.textContent = '請輸入名稱（1～10 個字）'; inp.focus(); return; }
      okb.disabled = true; okb.textContent = Cloud.on ? '讀取雲端進度…' : '設定中…';
      const r = await login(name);
      closeModal();
      const lv = topCleared(save), st = totalStars(save);
      if (r.kind === 'cloud' || (r.kind === 'same' && lv)) toast(`歡迎回來，${name}！已讀取進度：第 ${lv} 關、★${st}`);
      else if (r.kind === 'local') toast(`歡迎回來，${name}！` + (r.offline ? '（離線中，先用這台裝置的進度）' : ''));
      else if (r.kind === 'claim' && lv) toast(`你好，${name}！目前的進度已經記在這個名稱下`);
      else toast(`你好，${name}！一起來玩吧～` + (r.offline ? '（離線中，連上網路後會自動同步）' : ''));
      Snd.play('meow', 2);
      if (Cloud.on && !r.ok && !r.offline) setTimeout(() => toast('暫時連不上雲端，進度會先存在這台裝置'), 2000);
      if (then) then(); else if (scene === 'map') showMap();
    };
    okb.onclick = go;
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    card.querySelectorAll('.chip').forEach(b => { b.onclick = () => { inp.value = b.dataset.n; go(); }; });
    card.querySelector('#x').onclick = closeModal;
    const sk = card.querySelector('#skip');
    if (sk) sk.onclick = () => { closeModal(); then(); };
    setTimeout(() => { try { inp.focus(); } catch (e) { /* 忽略 */ } }, 60);
  });
}
function startAdventure() {
  if (!save.name && !askedName) openName(() => showMap());
  else showMap();
}

/* ================= 線上排行榜 ================= */
function openBoard(tab) {
  Snd.init();
  tab = tab || 'r';
  const shell = body => `<button class="close" id="x">✕</button><h1>🏆 排行榜</h1>
    <div class="tabs"><button class="tab ${tab === 'r' ? 'on' : ''}" data-tab="r">⭐ 冒險進度</button><button class="tab ${tab === 'tb' ? 'on' : ''}" data-tab="tb">⏱ 限時挑戰</button></div>
    <div class="board">${body}</div>
    <div class="buttons"><button class="btn small" id="me">🐱 ${save.name ? '玩家：' + esc(save.name) : '設定名稱，登上排行榜'}</button></div>`;
  const mount = card => {
    card.querySelector('#x').onclick = closeModal;
    card.querySelector('#me').onclick = () => openName(() => openBoard(tab));
    card.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { Snd.play('click'); openBoard(b.dataset.tab); }; });
  };
  if (!Cloud.on) { openModal(shell('<p class="board-msg">線上排行榜還沒開通喔</p>'), mount); return; }
  openModal(shell('<p class="board-msg">讀取中…🐾</p>'), mount);
  const shownFor = tab;
  const work = save.name ? Cloud.sync().then(() => Cloud.board(tab)) : Cloud.board(tab);
  work.then(list => {
    if ($('#modal').classList.contains('hidden') || !$('#card .tabs .tab.on') || $('#card .tabs .tab.on').dataset.tab !== shownFor) return;
    if (tab === 'tb') list = list.filter(e => e.tb > 0).sort((a, b) => b.tb - a.tb || a.d - b.d);
    else list = list.filter(e => e.st > 0 || e.lv > 0).sort((a, b) => b.st - a.st || b.lv - a.lv || (b.sc || 0) - (a.sc || 0) || a.d - b.d);
    const meI = save.name ? list.findIndex(e => e.n === save.name) : -1;
    const medal = i => (i < 3 ? ['🥇', '🥈', '🥉'][i] : String(i + 1));
    const row = (e, i) => `<div class="brow ${i === meI ? 'me' : ''}"><span class="rk">${medal(i)}</span><span class="nm">${esc(e.n)}</span>` +
      (tab === 'tb' ? `<span class="val">${fmt(e.tb)}</span>` : `<span class="val">★${e.st}</span><span class="lv">第 ${e.lv} 關</span>`) + '</div>';
    let html = list.slice(0, 50).map(row).join('');
    if (meI >= 50) html += `<div class="bsep">⋯</div>` + row(list[meI], meI);
    if (!list.length) html = '<p class="board-msg">還沒有人上榜，快來搶第一名！</p>';
    if (save.name && meI < 0) html += `<p class="board-msg small">${tab === 'tb' ? '玩一場限時挑戰' : '通過第 1 關'}就會出現在排行榜上</p>`;
    $('#card .board').innerHTML = html;
    const me = $('#card .brow.me'); if (me) me.scrollIntoView({ block: 'nearest' });
  }).catch(() => {
    const b = $('#card .board'); if (b) b.innerHTML = '<p class="board-msg">連不上網路，等一下再試試看 😿</p>';
  });
}

/* ================= 隱藏密技：秘密選關 =================
   在主畫面依序點：橘貓、橘貓、白貓、白貓、標題「喵喵」（每下間隔 2.5 秒內） */
const SECRET = ['mochi', 'mochi', 'snow', 'snow', 'logo'];
let secretI = 0, secretT = 0;
function secretTap(k) {
  const now = Date.now();
  if (now - secretT > 2500) secretI = 0;
  secretT = now;
  if (SECRET[secretI] === k) secretI++;
  else secretI = k === SECRET[0] ? 1 : 0;
  if (secretI === SECRET.length) { secretI = 0; openSecret(); }
}
function openSecret() {
  Snd.init(); Snd.play('meow', 4); setTimeout(() => Snd.play('star', 2), 200);
  const worlds = WORLDS.map((W, wi) => {
    const btns = [];
    for (let i = 0; i < 10; i++) {
      const id = wi * 10 + i + 1, st = save.stars[id] || 0, free = id > save.unlocked;
      btns.push(`<button class="lvb ${free ? 'free' : st ? 'done' : ''}" data-id="${id}">${id}<small>${free ? '練習' : '★'.repeat(st) || '·'}</small></button>`);
    }
    return `<div class="sw w${wi}"><b>${WORLD_EMOJI[wi]} ${wi + 1}・${W.name}</b><div class="lvgrid">${btns.join('')}</div></div>`;
  }).join('');
  openModal(`<button class="close" id="x">✕</button><h1>🔮 貓神的秘密</h1>
    <h3>想玩哪一關都可以！<br><span style="color:#8a5cf6">紫色＝超過目前進度的練習關</span>（不記錄成績）</h3>${worlds}`, card => {
    card.querySelector('#x').onclick = closeModal;
    card.querySelectorAll('.lvb').forEach(b => { b.onclick = () => { Snd.play('click'); const id = +b.dataset.id; showMap(Math.min(id, save.unlocked)); openLevel(id); }; });
  });
}
document.querySelectorAll('#title .cats img').forEach(img => img.addEventListener('pointerdown', () => {
  Snd.init(); Snd.play('meow', 1 + Math.floor(Math.random() * 3));
  img.classList.remove('hop'); void img.offsetWidth; img.classList.add('hop');
  secretTap(img.dataset.cat);
}));
document.querySelector('#title .logo').addEventListener('pointerdown', () => secretTap('logo'));

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  Snd.init(); Snd.play('click');
  switch (b.dataset.act) {
    case 'adventure': startAdventure(); break;
    case 'board': openBoard(); break;
    case 'name': openName(); break;
    case 'timed': startTimed(); break;
    case 'daily': openDaily(); break;
    case 'shop': openShop(); break;
    case 'gift': openGift(); break;
    case 'music': Snd.setMusic(!save.music); refreshCounters(); toast('音樂：' + (save.music ? '開' : '關')); break;
    case 'sound': Snd.setSound(!save.sound); refreshCounters(); break;
    case 'home': showTitle(); break;
    case 'pause': openPause(); break;
  }
});
$('#modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal' && $('#card .close')) closeModal(); });

/* ================= 啟動 ================= */
layoutAll();
$$('img[data-cat]').forEach(img => { img.src = iconURL('cat_' + img.dataset.cat); });
$$('img[data-icon]').forEach(img => { img.src = iconURL(img.dataset.icon); });
showScreen('title');
refreshPlayer();
requestAnimationFrame(frame);
if (save.name) Cloud.sync();   // 打開遊戲時先跟雲端同步一次（拿到別台裝置的進度）
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && save.name) Cloud.sync(); });

window.MeowGame = {
  get game() { return game; }, get scene() { return scene; }, save, startPlay, showMap, showTitle, openLevel,
  openShop, openDaily, startTimed, LEVELS, makeDaily, makeTimed, closeModal, persist,
  openName, openBoard, openSecret, login, Cloud, cleanSave, mergeSave, secretTap,
  setPaused(v) { paused = v; }, FX, lay: Lay,
};
})();
