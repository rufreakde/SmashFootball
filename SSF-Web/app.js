'use strict';

/* =========================================================
   Data
   ========================================================= */
const FRIENDS = ['Domi', 'Rudi', 'Moritz', 'Benni', 'Luca', 'Pablo', 'Robin', 'Florian', 'Kevin', 'Nils', 'Christian'];

// c = [light center, main color, dark edge]
const CHARS = {
  Daisy:    { label: 'Daisy',       c: ['#fff1d6', '#ff9a1f', '#7a3500'], voice: 'daisy' },
  DK:       { label: 'Donkey Kong', c: ['#fde7d2', '#c96a26', '#4a1f06'], voice: 'dk' },
  Luigi:    { label: 'Luigi',       c: ['#e6ffe4', '#22c55e', '#0a4d24'], voice: 'luigi_luigi_time' },
  Mario:    { label: 'Mario',       c: ['#ffe3d9', '#ff3b30', '#7a0a10'], voice: 'mario' },
  Peach:    { label: 'Peach',       c: ['#ffe8f4', '#ff5fae', '#7d1650'], voice: 'peach' },
  Wario:    { label: 'Wario',       c: ['#fffad6', '#ffc400', '#6b4a00'], voice: 'wario' },
  WarLuigi: { label: 'Waluigi',     c: ['#f0e6ff', '#8b3dff', '#2e0b73'], voice: 'waluigi' },
  Yoshi:    { label: 'Yoshi',       c: ['#f0ffdc', '#79d021', '#285c05'], voice: 'yoshi' },
};
const CHARACTERS = Object.keys(CHARS);
const NONE = 'None';
const NONE_INFO = { label: '', c: ['#2b3170', '#1a1f52', '#0b0e2e'] };
const KEYS = { players: 'ssf-players', tournament: 'ssf-tournament', sound: 'ssf-sound', settings: 'ssf-settings' };

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

const $ = id => document.getElementById(id);
const info = name => CHARS[name] || NONE_INFO;
const img = name => `assets/${name}.jpg`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const played = m => Number.isInteger(m.l) && Number.isInteger(m.r);

function colorize(el, name, prefix = 'c') {
  const [a, b, c] = info(name).c;
  el.style.setProperty(`--${prefix}1`, a);
  el.style.setProperty(`--${prefix}2`, b);
  el.style.setProperty(`--${prefix}3`, c);
}
function hueOf(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
}
function html(strings, ...vals) {
  const t = document.createElement('template');
  t.innerHTML = strings.reduce((s, str, i) => s + str + (i < vals.length ? vals[i] : ''), '').trim();
  return t.content.firstElementChild;
}

/* =========================================================
   State + storage
   ========================================================= */
let players = loadPlayers();
let tournament = loadTournament();
let soundOn = localStorage.getItem(KEYS.sound) !== 'off';
let drawing = false;
let selected = null;          // match key picked by hand ("L12", "K:r0t1:0"), or null = next match
let persist = true;           // false = keep everything in memory only
let draft = { l: 0, r: 0 };   // score shown in the spotlight
let armTimer = null;

function loadJSON(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
// Leagues saved by older versions lack the per-match characters: drop them.
function loadTournament() {
  const t = loadJSON(KEYS.tournament);
  const ok = t && Array.isArray(t.matches) && Array.isArray(t.rests) && Array.isArray(t.players)
    && t.matches.every(m => CHARS[m.lc] && CHARS[m.rc]);
  if (!ok && t) localStorage.removeItem(KEYS.tournament);
  if (!ok) return null;
  t.legs = t.legs === 1 ? 1 : 2;
  if (t.playoffs && !Array.isArray(t.playoffs.rounds)) t.playoffs = null; // old knockout format: rebuild it
  return t;
}
function loadPlayers() {
  const raw = loadJSON(KEYS.players) || [];
  return raw.map(p => typeof p === 'string'
    ? { name: p, character: NONE, spare: NONE }
    : { name: p.name, character: p.character || NONE, spare: p.spare || NONE });
}
function savePlayers() {
  if (!persist) return;
  localStorage.setItem(KEYS.players, JSON.stringify(players.map(({ name, character, spare }) => ({ name, character, spare }))));
}
function saveTournament() { if (persist) localStorage.setItem(KEYS.tournament, JSON.stringify(tournament)); }
const hasPlayer = name => players.some(p => same(p.name, name));

/* =========================================================
   Sound
   ========================================================= */
const audioCache = {};
function sound(name, volume = .6) {
  if (!soundOn) return;
  const base = audioCache[name] || (audioCache[name] = new Audio(`assets/audio/${name}.wav`));
  const a = base.cloneNode();
  a.volume = volume;
  a.play().catch(() => {});
}
function voice(character, volume = .55) {
  const v = CHARS[character] && CHARS[character].voice;
  if (v) sound(v, volume);
}
function renderSoundBtn() { $('soundBtn').setAttribute('aria-pressed', String(soundOn)); }

/* =========================================================
   Particles (one canvas over the page)
   ========================================================= */
const fx = (() => {
  const canvas = $('fx');
  const ctx = canvas.getContext('2d');
  let parts = [];
  let running = false;
  let dpr = 1;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
  }
  addEventListener('resize', resize);
  resize();

  const rand = (a, b) => a + Math.random() * (b - a);

  function burst(x, y, colors, count = 46, power = 1) {
    if (reducedMotion) return;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = rand(3, 11) * power;
      parts.push({
        x, y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 2,
        g: .22, drag: .965,
        life: 1, decay: rand(.012, .022),
        size: rand(3, 7),
        rot: rand(0, Math.PI), vr: rand(-.3, .3),
        color: colors[i % colors.length],
        spark: Math.random() < .45,
      });
    }
    start();
  }

  function confetti(count = 160) {
    if (reducedMotion) return;
    const colors = ['#ffcf4a', '#ff2e6e', '#ff8a2a', '#ffffff', '#3ee08f', '#7c8bff'];
    for (let i = 0; i < count; i++) {
      parts.push({
        x: rand(0, innerWidth), y: rand(-innerHeight * .4, -10),
        vx: rand(-1.5, 1.5), vy: rand(2, 5),
        g: .05, drag: .995,
        life: 1, decay: rand(.003, .006),
        size: rand(6, 11),
        rot: rand(0, Math.PI), vr: rand(-.2, .2),
        sway: rand(0, Math.PI * 2),
        color: colors[i % colors.length],
        spark: false, flutter: true,
      });
    }
    start();
  }

  function start() {
    if (running) return;
    running = true;
    requestAnimationFrame(step);
  }

  function step() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter(p => p.life > 0 && p.y < innerHeight + 40);
    for (const p of parts) {
      p.vx *= p.drag; p.vy = p.vy * p.drag + p.g;
      if (p.flutter) { p.sway += .08; p.x += Math.sin(p.sway) * 1.2; }
      p.x += p.vx; p.y += p.vy;
      p.rot += p.vr;
      p.life -= p.decay;
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.4));
      if (p.spark) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * .45;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 2.6, p.y - p.vy * 2.6);
        ctx.stroke();
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        const w = p.size, h = p.flutter ? p.size * .55 * Math.abs(Math.cos(p.sway)) + 1 : p.size * .6;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (parts.length) requestAnimationFrame(step);
    else { running = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
  }

  return { burst, confetti };
})();

function centerOf(el) {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}

/* =========================================================
   Squad picker
   ========================================================= */
function renderPills(popName) {
  const box = $('pills');
  box.innerHTML = '';
  const guests = players.filter(p => !FRIENDS.some(f => same(f, p.name))).map(p => p.name);
  for (const name of [...FRIENDS, ...guests]) {
    const isGuest = guests.includes(name);
    const b = html`<button type="button" class="pill${isGuest ? ' guest' : ''}"><span class="av"></span><span class="nm"></span></button>`;
    if (!isGuest) b.style.setProperty('--h', hueOf(name));
    b.querySelector('.av').textContent = name[0].toUpperCase();
    b.querySelector('.nm').textContent = name;
    b.setAttribute('aria-pressed', String(hasPlayer(name)));
    b.onclick = () => togglePlayer(name);
    if (popName && same(popName, name)) b.classList.add('pop');
    box.appendChild(b);
  }
  renderSquadInfo();
}

function renderSquadInfo() {
  const n = players.length;
  const info = $('squadInfo');
  if (n < 2) info.textContent = n === 1 ? '1 player. Add one more for a league.' : 'Tap the names of everyone who plays.';
  else info.textContent = `${n} players, ${n * (n - 1) / 2 * settings.legs} league matches`;
  if (tournament && !rosterMatchesTournament()) info.textContent += '. Draw again to put the changes into the league.';
  if (!$('drawBtn').classList.contains('armed')) {
    $('drawSub').textContent = n ? `${n} ${n === 1 ? 'card' : 'cards'} ready` : 'Add players first';
  }
  $('drawBtn').disabled = n === 0;
  renderRules();
  renderRulesSummary();
}

function rosterMatchesTournament() {
  if (!tournament) return true;
  const a = tournament.players.map(p => p.name).sort().join('|');
  const b = players.map(p => p.name).sort().join('|');
  return a === b;
}

function togglePlayer(name) {
  if (drawing) return;
  if (hasPlayer(name)) removePlayer(name);
  else addPlayer(name);
}

function addPlayer(name) {
  name = name.trim().slice(0, 20);
  if (!name || hasPlayer(name)) return;
  const p = { name, character: NONE, spare: NONE };
  players.push(p);
  savePlayers();
  renderPills(name);
  const deck = $('deck');
  if (deck.querySelector('.slot')) renderDeck(false);
  else {
    const card = makeCard(p);
    card.style.animationDelay = '0ms';
    deck.appendChild(card);
  }
}

function removePlayer(name) {
  players = players.filter(p => !same(p.name, name));
  savePlayers();
  renderPills();
  const card = [...$('deck').querySelectorAll('.card')].find(c => same(c.dataset.name, name));
  if (!card) return;
  const done = () => { card.remove(); if (!players.length) renderDeck(false); };
  if (reducedMotion) return done();
  card.animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(24px) scale(.85) rotate(4deg)' }],
    { duration: 260, easing: 'ease-in' }
  ).onfinish = done;
}

/* =========================================================
   Cards
   ========================================================= */
function makeCard(p, { removable = true } = {}) {
  const card = html`
    <article class="card unset">
      <div class="card-inner">
        <div class="face">
          <img class="art" alt="" draggable="false">
          <div class="speed"></div>
          <div class="back"><span class="mono">SF</span></div>
          <div class="plate"><span class="pname"></span><span class="cname"></span></div>
          <div class="subwrap"><div class="subbadge"><img alt="" draggable="false"></div><span class="subtag">Sub</span></div>
          <div class="holo"></div>
          <div class="glare"></div>
        </div>
        <span class="shock"></span>
      </div>
    </article>`;
  card.dataset.name = p.name;
  card.querySelector('.pname').textContent = p.name;
  if (removable) {
    const x = html`<button type="button" class="remove">✕</button>`;
    x.setAttribute('aria-label', `Remove ${p.name}`);
    x.onclick = () => { if (!drawing) removePlayer(p.name); };
    card.appendChild(x);
  }
  if (p.character !== NONE) {
    paintCard(card, p.character, p.spare);
    card.classList.add('has-sub');
  }
  card.addEventListener('animationend', e => {
    if (e.target !== card) return;
    card.classList.add('dealt');
    card.classList.remove('locked');
  });
  if (finePointer && !reducedMotion) addTilt(card);
  return card;
}

function paintCard(card, character, spare) {
  colorize(card, character);
  card.classList.toggle('unset', character === NONE);
  const art = card.querySelector('.art');
  if (character !== NONE) art.src = img(character);
  art.alt = info(character).label;
  card.querySelector('.cname').textContent = info(character).label;
  if (spare !== undefined) {
    const badge = card.querySelector('.subbadge');
    colorize(badge, spare, 's');
    const sImg = badge.querySelector('img');
    if (spare !== NONE) sImg.src = img(spare);
    sImg.alt = `Sub: ${info(spare).label}`;
  }
}

function addTilt(card) {
  card.addEventListener('pointermove', e => {
    if (drawing) return;
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    card.classList.add('tilting');
    card.style.setProperty('--ry', `${(x - .5) * 20}deg`);
    card.style.setProperty('--rx', `${(.5 - y) * 16}deg`);
    card.style.setProperty('--mx', `${x * 100}%`);
    card.style.setProperty('--my', `${y * 100}%`);
    card.style.setProperty('--holo', '1');
  });
  card.addEventListener('pointerleave', () => {
    card.classList.remove('tilting');
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
    card.style.setProperty('--holo', '0');
  });
}

function renderDeck(firstLoad) {
  const deck = $('deck');
  deck.innerHTML = '';
  if (!players.length) {
    deck.appendChild(html`<div class="slot">Tap a name above to put a player on the pitch.</div>`);
    for (let i = 0; i < 3; i++) deck.appendChild(html`<div class="slot" aria-hidden="true"></div>`);
    return;
  }
  players.forEach((p, i) => {
    const card = makeCard(p);
    card.style.setProperty('--i', i);
    if (!firstLoad) card.style.animationDelay = `${i * 40}ms`;
    deck.appendChild(card);
  });
}

/* =========================================================
   The draw
   ========================================================= */
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// Characters repeat only after every character was used once.
function assign(n) {
  let bag = [];
  const draw = exclude => {
    if (!bag.length) bag = shuffle([...CHARACTERS]);
    let i = bag.findIndex(c => c !== exclude);
    if (i === -1) { bag = bag.concat(shuffle([...CHARACTERS])); i = bag.findIndex(c => c !== exclude); }
    return bag.splice(i, 1)[0];
  };
  const result = Array.from({ length: n }, () => ({ character: draw() }));
  result.forEach(r => { r.spare = draw(r.character); });
  return result;
}

function armDraw() {
  const btn = $('drawBtn');
  const count = tournament.matches.filter(played).length;
  btn.classList.add('armed');
  $('drawLabel').innerHTML = 'Start a<br>new league?';
  $('drawSub').textContent = `Tap again. This deletes ${count} ${count === 1 ? 'result' : 'results'}.`;
  clearTimeout(armTimer);
  armTimer = setTimeout(disarmDraw, 4500);
}
function disarmDraw() {
  clearTimeout(armTimer);
  $('drawBtn').classList.remove('armed');
  $('drawLabel').innerHTML = 'Draw<br>characters';
  renderSquadInfo();
}

async function drawCharacters() {
  if (drawing || !players.length) return;
  const btn = $('drawBtn');
  if (tournament && tournament.matches.some(played) && !btn.classList.contains('armed')) return armDraw();
  disarmDraw();

  drawing = true;
  document.body.classList.add('drawing');
  hideToast();
  const deck = $('deck');
  const cards = [...deck.querySelectorAll('.card')];
  const result = assign(cards.length);

  if (deck.getBoundingClientRect().top > innerHeight * .55) {
    deck.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  }

  cards.forEach(c => {
    c.classList.remove('has-sub', 'locked', 'tilting');
    c.style.setProperty('--holo', '0');
    c.style.setProperty('--rx', '0deg');
    c.style.setProperty('--ry', '0deg');
  });

  if (reducedMotion) {
    cards.forEach((c, i) => { paintCard(c, result[i].character, result[i].spare); c.classList.add('has-sub'); });
  } else {
    cards.forEach(c => c.classList.add('rolling'));
    const shown = cards.map(() => null);
    const firstLock = 1400;
    const gap = Math.max(240, Math.min(430, 3600 / cards.length));
    const t0 = performance.now();
    let locked = 0;
    let tick = 0;
    while (locked < cards.length) {
      const t = performance.now() - t0;
      for (let i = locked; i < cards.length; i++) {
        let pick;
        do { pick = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)]; } while (pick === shown[i]);
        shown[i] = pick;
        paintCard(cards[i], pick);
      }
      if (tick++ % 2 === 0) sound('tick', .3);
      while (locked < cards.length && t >= firstLock + locked * gap) {
        lockCard(cards[locked], result[locked]);
        locked++;
      }
      await sleep(80);
    }
    await sleep(450);
    for (const c of cards) {
      c.classList.add('has-sub');
      await sleep(60);
    }
  }

  players.forEach((p, i) => { p.character = result[i].character; p.spare = result[i].spare; });
  savePlayers();

  tournament = players.length >= 2 ? makeTournament(players) : null;
  if (tournament) saveTournament(); else if (persist) localStorage.removeItem(KEYS.tournament);
  selected = null;
  renderLeague({ enter: true });
  renderSquadInfo();

  drawing = false;
  document.body.classList.remove('drawing');
  if (tournament) showToast(`League ready, ${tournament.matches.length} matches`);
}

function lockCard(card, res) {
  card.classList.remove('rolling', 'locked');
  paintCard(card, res.character, res.spare);
  void card.offsetWidth;
  card.classList.add('locked');
  const [x, y] = centerOf(card);
  const [a, b] = info(res.character).c;
  fx.burst(x, y, [a, b, '#ffffff'], 52, 1);
  voice(res.character);
  const deck = $('deck');
  deck.classList.remove('shake');
  void deck.offsetWidth;
  deck.classList.add('shake');
}

/* =========================================================
   Tournament rules (settings) with sensible defaults
   ========================================================= */
const DEFAULT_SETTINGS = {
  legs: 2,          // league: games per pair (2 = second game with sides switched)
  tie: 'golden',    // a level game: 'golden' = golden goal decides, 'draw' = it stays a draw
  win: 3, draw: 1, loss: 0,
  ggWin: 3, ggLoss: 1, // points after a golden goal
  ko: true,         // play a knockout after the league
  koSize: 4,        // players who go through: 2, 4 or 8
  koBestOf: 1,      // games per knockout duel: 1 or best of 3
  thirdPlace: false,
};
const clampInt = (v, lo, hi, fallback) => (Number.isInteger(v) ? Math.max(lo, Math.min(hi, v)) : fallback);
function cleanSettings(s) {
  const d = DEFAULT_SETTINGS;
  return {
    legs: s.legs === 1 ? 1 : 2,
    win: clampInt(s.win, 0, 10, d.win),
    draw: clampInt(s.draw, 0, 10, d.draw),
    loss: clampInt(s.loss, 0, 10, d.loss),
    tie: s.tie === 'draw' ? 'draw' : 'golden',
    ggWin: clampInt(s.ggWin, 0, 10, d.ggWin),
    ggLoss: clampInt(s.ggLoss, 0, 10, d.ggLoss),
    ko: s.ko !== false,
    koSize: [2, 4, 8].includes(s.koSize) ? s.koSize : d.koSize,
    koBestOf: s.koBestOf === 3 ? 3 : 1,
    thirdPlace: s.thirdPlace === true,
  };
}
let settings = cleanSettings({ ...DEFAULT_SETTINGS, ...(loadJSON(KEYS.settings) || {}) });
function saveSettings() { if (persist) localStorage.setItem(KEYS.settings, JSON.stringify(settings)); }

// How many players really go through: the biggest power of 2 that fits.
function koSizeFor(n) {
  if (!settings.ko || n < 2) return 0;
  let size = 2;
  while (size * 2 <= Math.min(settings.koSize, n)) size *= 2;
  return size;
}

/* =========================================================
   League schedule: everyone plays everyone once or twice
   (circle method; sides swap in the second leg)
   ========================================================= */
function makeTournament(list, legs = settings.legs) {
  const names = list.map(p => p.name);
  const slots = names.length % 2 ? [...names, null] : [...names];
  const n = slots.length;
  const firstLeg = [];
  for (let r = 0; r < n - 1; r++) {
    const games = [];
    for (let i = 0; i < n / 2; i++) {
      const a = slots[i], b = slots[n - 1 - i];
      if (a === null || b === null) continue;
      games.push((i + r) % 2 === 0 ? [a, b] : [b, a]); // balance home/away
    }
    firstLeg.push({ games, rests: slots.find((s, i) => s !== null && slots[n - 1 - i] === null) || null });
    slots.splice(1, 0, slots.pop()); // rotate everyone but the first
  }
  const secondLeg = firstLeg.map(r => ({ rests: r.rests, games: r.games.map(([a, b]) => [b, a]) }));
  const rounds = legs === 2 ? [...firstLeg, ...secondLeg] : firstLeg;
  const matches = [];
  rounds.forEach((r, ri) => r.games.forEach(([left, right]) => {
    const L = list.find(p => p.name === left), R = list.find(p => p.name === right);
    // Same main character: home plays the main, away plays the sub.
    // Sides swap in the second leg, so this flips there.
    const clash = L.character === R.character;
    matches.push({
      round: ri + 1, left, right, l: null, r: null,
      lc: L.character, rc: clash ? R.spare : R.character, rSub: clash,
    });
  }));
  return {
    players: list.map(p => ({ name: p.name, character: p.character, spare: p.spare })),
    legs,
    rests: rounds.map(r => r.rests),
    matches,
    playoffs: null,
  };
}

const tPlayer = name => tournament.players.find(p => p.name === name) || { name, character: NONE, spare: NONE };
const winnerOf = m => (m.l > m.r ? m.left : m.right);
const leagueDone = () => tournament.matches.every(played);

// A game that was level and then won by the next goal.
const isGolden = m => !!m.gg && played(m) && m.l !== m.r;

function standings() {
  // w = all wins, l = normal losses, ggl = losses by golden goal (they still give points)
  const rows = new Map(tournament.players.map(p =>
    [p.name, { name: p.name, p: 0, w: 0, d: 0, l: 0, ggw: 0, ggl: 0, gf: 0, ga: 0, pts: 0, form: [] }]));
  // Form codes: W, D, L; lower case w / l = decided by a golden goal.
  const add = (row, res, gg) => {
    row.form.push(gg ? res.toLowerCase() : res);
    if (res === 'W') { row.w++; if (gg) row.ggw++; row.pts += gg ? settings.ggWin : settings.win; }
    else if (res === 'L') { if (gg) row.ggl++; else row.l++; row.pts += gg ? settings.ggLoss : settings.loss; }
    else { row.d++; row.pts += settings.draw; }
  };
  for (const m of tournament.matches) {
    if (!played(m)) continue;
    const L = rows.get(m.left), R = rows.get(m.right);
    if (!L || !R) continue;
    L.p++; R.p++;
    L.gf += m.l; L.ga += m.r; R.gf += m.r; R.ga += m.l;
    const gg = isGolden(m);
    if (m.l > m.r) { add(L, 'W', gg); add(R, 'L', gg); }
    else if (m.l < m.r) { add(L, 'L', gg); add(R, 'W', gg); }
    else { add(L, 'D'); add(R, 'D'); }
  }
  return [...rows.values()].sort((a, b) =>
    b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.name.localeCompare(b.name));
}

/* ---------- knockout: the top of the table, seeded 1 vs last ---------- */
const STAGE = count => (count === 1 ? 'Final' : count === 2 ? 'Semifinal' : count === 4 ? 'Quarterfinal' : `Round of ${count * 2}`);
const SHORT = stage => stage.replace('Quarterfinal', 'QF').replace('Semifinal', 'SF').replace('Round of', 'R');
const ORDINAL = n => `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || Math.floor(n / 10) === 1 ? 0 : n % 10]}`;

// Seed order so that 1 and 2 can only meet in the final: 4 -> 1,4,2,3; 8 -> 1,8,4,5,2,7,3,6
function bracketOrder(size) {
  let a = [1, 2];
  while (a.length < size) { const sum = a.length * 2 + 1; a = a.flatMap(s => [s, sum - s]); }
  return a;
}
function skeleton(size, seeds) {
  const rounds = [];
  for (let count = size / 2, r = 0; count >= 1; count /= 2, r++) {
    rounds.push(Array.from({ length: count }, (_, t) => ({
      key: `r${r}t${t}`, stage: count === 1 ? 'Final' : `${STAGE(count)} ${t + 1}`, left: null, right: null, games: [],
    })));
  }
  const order = bracketOrder(size);
  rounds[0].forEach((tie, t) => {
    tie.left = seeds[order[2 * t] - 1] || null;
    tie.right = seeds[order[2 * t + 1] - 1] || null;
  });
  return rounds;
}
function createPlayoffs(size) {
  const seeds = standings().slice(0, size).map(s => s.name);
  return {
    size,
    bestOf: settings.koBestOf,
    seeds,
    rounds: skeleton(size, seeds),
    third: settings.thirdPlace && size >= 4 ? { key: 'third', stage: '3rd place', left: null, right: null, games: [] } : null,
  };
}
const allTies = po => [...po.rounds.flat(), ...(po.third ? [po.third] : [])];
const finalTie = po => po.rounds[po.rounds.length - 1][0];
const findTie = key => tournament.playoffs && allTies(tournament.playoffs).find(t => t.key === key);
// Order of play: round by round, the 3rd place match right before the final.
const playOrder = po => [...po.rounds.slice(0, -1).flat(), ...(po.third ? [po.third] : []), finalTie(po)];

function buildMatch(left, right, extra) {
  const L = tPlayer(left), R = tPlayer(right);
  const clash = L.character === R.character; // home plays the main, away the sub
  return { left, right, l: null, r: null, lc: L.character, rc: clash ? R.spare : R.character, rSub: clash, ...extra };
}
function tieWins(tie) {
  let a = 0, b = 0;
  for (const g of tie.games) if (played(g)) { if (winnerOf(g) === tie.left) a++; else b++; }
  return [a, b];
}
function tieWinner(tie, bestOf) {
  if (!tie || !tie.left) return null;
  const need = Math.ceil(bestOf / 2);
  const [a, b] = tieWins(tie);
  return a >= need ? tie.left : b >= need ? tie.right : null;
}
function tieLoser(tie, bestOf) {
  const w = tieWinner(tie, bestOf);
  return w ? (w === tie.left ? tie.right : tie.left) : null;
}
function setTie(po, tie, a, b) {
  if (!a || !b) {
    if (tie.left || tie.games.length) { tie.left = tie.right = null; tie.games = []; }
    return;
  }
  const [home, away] = po.seeds.indexOf(a) < po.seeds.indexOf(b) ? [a, b] : [b, a];
  if (tie.left !== home || tie.right !== away) { tie.left = home; tie.right = away; tie.games = []; }
}
// Add the next game of a duel when it is needed; sides switch every game.
function fillGames(po, tie) {
  if (!tie.left) return;
  if (tieWinner(tie, po.bestOf)) { tie.games = tie.games.filter(played); return; }
  if (tie.games.every(played) && tie.games.length < po.bestOf) {
    const g = tie.games.length;
    const [home, away] = g % 2 === 0 ? [tie.left, tie.right] : [tie.right, tie.left];
    tie.games.push(buildMatch(home, away, { ko: true, stage: tie.stage, tie: tie.key, game: g }));
  }
}

// Keep the knockout in step with the league and the rules.
// Once a knockout game has a result, its seeds and rules stay fixed.
function syncPlayoffs() {
  let po = tournament.playoffs;
  const started = po && allTies(po).some(t => t.games.some(played));
  if (!started) {
    const size = koSizeFor(tournament.players.length);
    po = tournament.playoffs = size && leagueDone() ? createPlayoffs(size) : null;
  }
  if (!po) return;
  po.rounds.forEach((round, r) => round.forEach((tie, t) => {
    if (r > 0) {
      const prev = po.rounds[r - 1];
      setTie(po, tie, tieWinner(prev[2 * t], po.bestOf), tieWinner(prev[2 * t + 1], po.bestOf));
    }
    fillGames(po, tie);
  }));
  if (po.third) {
    const semis = po.rounds[po.rounds.length - 2];
    setTie(po, po.third, tieLoser(semis[0], po.bestOf), tieLoser(semis[1], po.bestOf));
    fillGames(po, po.third);
  }
}
const knockoutStarted = () => !!(tournament && tournament.playoffs && allTies(tournament.playoffs).some(t => t.games.some(played)));

/* ---------- match keys: "L12" = league match 12, "K:r1t0:2" = knockout duel r1t0, game 3 ---------- */
const gameKey = (tie, g) => `K:${tie.key}:${g}`;
function getMatch(key) {
  if (!key) return null;
  if (key[0] === 'L') return tournament.matches[Number(key.slice(1))] || null;
  const [, tieKey, g] = key.split(':');
  const tie = findTie(tieKey);
  return (tie && tie.games[Number(g)]) || null;
}
function nextKey() {
  const i = tournament.matches.findIndex(m => !played(m));
  if (i !== -1) return 'L' + i;
  const po = tournament.playoffs;
  if (!po) return null;
  for (const tie of playOrder(po)) {
    const g = tie.games.findIndex(m => !played(m));
    if (tie.left && g !== -1) return gameKey(tie, g);
  }
  return null;
}
function lastKey() {
  const po = tournament.playoffs;
  const fin = po && finalTie(po);
  if (fin && fin.games.length) return gameKey(fin, fin.games.length - 1);
  return 'L' + (tournament.matches.length - 1);
}
function currentKey() {
  if (selected && getMatch(selected)) return selected;
  return nextKey() || lastKey();
}

// Titles for the duel box and the intro.
function matchLabel(m) {
  if (m.ko) {
    const po = tournament.playoffs;
    const tie = findTie(m.tie);
    if (po && po.bestOf > 1 && tie) {
      const [a, b] = tieWins(tie);
      return { title: `${m.stage}, game ${m.game + 1}`, subtitle: `Best of ${po.bestOf}: ${tie.left} ${a}, ${tie.right} ${b}` };
    }
    return { title: m.stage, subtitle: 'Knockout, needs a winner' };
  }
  const total = tournament.rests.length;
  return {
    title: `Round ${m.round} of ${total}`,
    subtitle: tournament.legs === 2 ? (m.round <= total / 2 ? 'First leg' : 'Second leg, sides switched') : 'League',
  };
}

function championName() {
  if (!tournament) return null;
  const po = tournament.playoffs;
  if (po) return tieWinner(finalTie(po), po.bestOf);
  if (leagueDone() && !koSizeFor(tournament.players.length)) return standings()[0].name;
  return null;
}

/* =========================================================
   League rendering
   ========================================================= */
function renderLeague({ enter = false } = {}) {
  const league = $('league');
  const show = !!(tournament && tournament.matches.length);
  league.hidden = !show;
  if (!show) return;
  if (enter && !reducedMotion) {
    league.classList.remove('enter');
    void league.offsetWidth;
    league.classList.add('enter');
  }
  renderSpotlight({ swap: enter });
  renderBracket();
  renderTable(false);
  renderFixtures(true);
  renderProgress();
}

function miniHTML(character, extra = '') {
  const [a, b] = info(character).c;
  return `<span class="mini ${extra}" style="--m1:${a};--m2:${b}"><img alt="" src="${CHARS[character] ? img(character) : ''}"></span>`;
}

function renderSpotlight({ swap = false } = {}) {
  const key = currentKey();
  const m = getMatch(key);
  draft = { l: played(m) ? m.l : 0, r: played(m) ? m.r : 0, gg: isGolden(m) };
  ggAsk = false;
  $('spHint').textContent = '';

  const fill = (side, name, character, role, isSub) => {
    const el = $(side);
    colorize(el, character);
    const art = el.querySelector('.sp-art');
    art.src = CHARS[character] ? img(character) : '';
    art.alt = info(character).label;
    el.querySelector('.sp-name').textContent = name;
    el.querySelector('.sp-char').textContent = info(character).label;
    const r = el.querySelector('.sp-role');
    r.textContent = role;
    r.classList.toggle('is-sub', !!isSub);
  };
  fill('spHome', m.left, m.lc, 'Home');
  fill('spAway', m.right, m.rc, m.rSub ? 'Away, plays the sub' : 'Away', m.rSub);

  const status = played(m) ? (!nextKey() && !selected ? 'Last match' : 'Edit result') : 'Up next';
  const { title, subtitle } = matchLabel(m);
  $('spRound').innerHTML = `<b>${status}</b>${escapeHTML(title)}<br>${escapeHTML(subtitle)}`;
  $('saveBtn').textContent = played(m) ? 'Update result' : 'Save result';
  $('clearBtn').hidden = !played(m);
  document.querySelector('[data-out="l"]').textContent = draft.l;
  document.querySelector('[data-out="r"]').textContent = draft.r;
  $('spotlight').classList.toggle('is-ko', !!m.ko);
  $('ggPick').querySelector('[data-gg="l"] span').textContent = m.left;
  $('ggPick').querySelector('[data-gg="r"] span').textContent = m.right;
  updateSaveArea(m);

  if (swap && !reducedMotion) {
    const sp = $('spotlight');
    sp.classList.remove('swap');
    void sp.offsetWidth;
    sp.classList.add('swap');
  }
}

function step(side, d) {
  draft[side] = Math.max(0, Math.min(99, draft[side] + d));
  const out = document.querySelector(`[data-out="${side}"]`);
  out.textContent = draft[side];
  out.classList.remove('bump');
  void out.offsetWidth;
  out.classList.add('bump');
  $('spHint').textContent = '';
  sound('tick', .25);
  updateSaveArea(getMatch(currentKey()));
}

// "Save" on a level score when draws are off: ask who scored the golden goal.
const noDraws = m => !!m.ko || settings.tie === 'golden';
let ggAsk = false;
function updateSaveArea(m) {
  const level = draft.l === draft.r;
  if (!level || !noDraws(m)) ggAsk = false;
  const pick = ggAsk;
  $('ggPick').hidden = !pick;
  $('saveBtn').hidden = pick;
  document.querySelectorAll('.stepper button').forEach(b => { b.disabled = pick; });
  $('ggToggle').hidden = !noDraws(m) || level;
  $('ggCheck').checked = !!draft.gg;
}
function goldenGoal(side) {
  draft[side]++;
  draft.gg = true;
  ggAsk = false;
  $('ggPick').hidden = true;
  const out = document.querySelector(`[data-out="${side}"]`);
  out.textContent = draft[side];
  saveResult({ golden: true });
}

function saveResult({ golden = false } = {}) {
  const m = getMatch(currentKey());
  if (noDraws(m) && draft.l === draft.r) {
    ggAsk = true;
    updateSaveArea(m);
    const pick = $('ggPick');
    pick.classList.remove('nudge');
    void pick.offsetWidth;
    pick.classList.add('nudge');
    return;
  }
  const { newChampion } = commitResult(m, draft.l, draft.r, draft.gg);

  const sp = $('spotlight');
  if (golden) {
    const banner = $('ggBanner');
    banner.classList.remove('show');
    void banner.offsetWidth;
    banner.classList.add('show');
    sfx.impact(1.1);
    sfx.shing();
    const [gx, gy] = centerOf(sp);
    fx.burst(gx, gy, ['#ffcf4a', '#fff3c4', '#ffffff', '#ff8a2a'], 120, 1.6);
  }
  sp.classList.remove('flash');
  void sp.offsetWidth;
  if (!reducedMotion) sp.classList.add('flash');

  const winnerSide = m.l > m.r ? 'spHome' : m.r > m.l ? 'spAway' : null;
  if (winnerSide) {
    const ch = winnerSide === 'spHome' ? m.lc : m.rc;
    const [x, y] = centerOf($(winnerSide));
    fx.burst(x, y, [...info(ch).c.slice(0, 2), '#ffcf4a', '#ffffff'], 70, 1.2);
    voice(ch);
  } else {
    const [x, y] = centerOf(sp);
    fx.burst(x, y, ['#ffffff', '#9aa2d6'], 40, .9);
    sound('tick', .5);
  }

  setTimeout(() => renderSpotlight({ swap: true }), reducedMotion ? 0 : golden ? 1500 : 380);
  if (newChampion) setTimeout(showChampion, 1100);
}

// Store a result and refresh the overview. Used by the overview and the match screen.
function commitResult(m, l, r, gg) {
  const leagueWasDone = leagueDone();
  const champBefore = championName();
  m.l = l;
  m.r = r;
  m.gg = noDraws(m) && !!gg && l !== r;
  syncPlayoffs();
  saveTournament();
  selected = null;
  renderBracket(true);
  renderTable(true);
  renderFixtures(true);
  renderProgress();
  if (!leagueWasDone && leagueDone() && tournament.playoffs) {
    showToast(`League done. The top ${tournament.playoffs.size} play the knockout!`);
  }
  return { newChampion: !champBefore && !!championName() };
}

// Put a score into the overview's score boxes (used when the match screen closes).
function setDraft({ l, r, gg }) {
  draft = { l, r, gg: !!gg };
  document.querySelector('[data-out="l"]').textContent = l;
  document.querySelector('[data-out="r"]').textContent = r;
  updateSaveArea(getMatch(currentKey()));
}

function clearResult() {
  const m = getMatch(currentKey());
  m.l = m.r = null;
  delete m.gg;
  syncPlayoffs();
  saveTournament();
  selected = null;
  renderBracket();
  renderTable(true);
  renderFixtures(true);
  renderProgress();
  renderSpotlight({ swap: true });
}

function selectMatch(key) {
  if (!getMatch(key)) return;
  selected = key;
  renderSpotlight({ swap: true });
  renderFixtures(false);
  renderBracket();
  $('spotlight').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
}

const CROWN = '<svg class="crown" viewBox="0 0 24 24" fill="currentColor" aria-label="Leader"><path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5L3 7z"/></svg>';
const TROPHY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V17h3v2H8v-2h3v-2.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3V3zm0 4H6v1a2 2 0 0 0 1 1.7V7zm10 0v2.7A2 2 0 0 0 18 8V7h-1zM6 20h12v2H6z"/></svg>';

function renderBracket(celebrate = false) {
  const panel = $('bracketPanel');
  const po = tournament.playoffs;
  const size = po ? po.size : koSizeFor(tournament.players.length);
  panel.hidden = !size;
  if (!size) return;

  // Before the knockout starts, show the tree as it would look right now.
  const anyPlayed = tournament.matches.some(played);
  const seeds = po ? po.seeds : (anyPlayed ? standings().slice(0, size).map(s => s.name) : []);
  const rounds = po ? po.rounds : skeleton(size, seeds);
  const third = po ? po.third : (settings.thirdPlace && size >= 4 ? { key: 'third', stage: '3rd place', left: null, right: null, games: [] } : null);
  const bestOf = po ? po.bestOf : settings.koBestOf;
  const next = nextKey();

  $('bkNote').textContent = po
    ? (bestOf > 1 ? `Best of ${bestOf}: the first to ${Math.ceil(bestOf / 2)} wins goes through.` : 'One match, the winner goes through.')
    : `The top ${size} of the table go through${anyPlayed ? '. This is the tree if the league ended now.' : '.'}`;

  const order = bracketOrder(size);
  const slot = (tie, side, fallback) => {
    const name = side === 'l' ? tie.left : tie.right;
    const winner = po ? tieWinner(tie, bestOf) : null;
    const first = tie.games[0];
    let ch = name ? tPlayer(name).character : null;
    let sub = false;
    if (name && first) {
      ch = first.left === name ? first.lc : first.rc;
      sub = first.right === name && first.rSub;
    }
    let score = '';
    if (po && tie.games.some(played)) {
      if (bestOf > 1) score = tieWins(tie)[side === 'l' ? 0 : 1];
      else score = first.left === name ? first.l : first.r;
    }
    const seed = name ? seeds.indexOf(name) + 1 : '';
    const cls = ['bk-slot', winner === name && name && 'won', winner && winner !== name && 'out', !name && 'empty'].filter(Boolean).join(' ');
    return `<span class="${cls}">
      <span class="bk-seed">${seed || ''}</span>${name ? miniHTML(ch, sub ? 'sub' : '') : '<span class="mini ghost"></span>'}
      <span class="bk-name">${escapeHTML(name || fallback)}</span><span class="bk-score">${score}</span>
    </span>`;
  };
  const tieBox = (tie, fallbacks) => {
    const decided = po && tieWinner(tie, bestOf);
    const live = po && next && next.startsWith(`K:${tie.key}:`);
    const isSel = selected && selected.startsWith(`K:${tie.key}:`);
    const clickable = po && tie.games.length;
    const cls = ['bk-match', !po && 'projected', decided && 'decided', live && 'live', isSel && 'selected'].filter(Boolean).join(' ');
    return `<button type="button" class="${cls}" data-tie="${tie.key}" ${clickable ? '' : 'disabled'}>
      <span class="bk-stage">${tie.stage}${live ? '<i class="live-dot"></i>' : ''}</span>
      ${slot(tie, 'l', fallbacks[0])}${slot(tie, 'r', fallbacks[1])}
    </button>`;
  };
  const fallbacksFor = (r, t) => (r === 0
    ? [`${ORDINAL(order[2 * t])} place`, `${ORDINAL(order[2 * t + 1])} place`]
    : [`Winner ${SHORT(rounds[r - 1][2 * t].stage)}`, `Winner ${SHORT(rounds[r - 1][2 * t + 1].stage)}`]);

  // Each pair of duels feeds one duel in the next column; the wires light up gold.
  const lit = on => (on ? ' lit' : '');
  const cols = rounds.map((round, r) => {
    const last = r === rounds.length - 1;
    const pairs = [];
    for (let t = 0; t < round.length; t += 2) {
      const ties = round.slice(t, t + 2);
      const won = ties.map(x => !!(po && tieWinner(x, bestOf)));
      const wires = last
        ? `<i class="wire stub${lit(won[0])}"></i>`
        : `<i class="wire top${lit(won[0])}"></i><i class="wire bottom${lit(won[1])}"></i><i class="wire out${lit(won[0] && won[1])}"></i>`;
      pairs.push(`<div class="bk-pair">${ties.map((tie, k) => tieBox(tie, fallbacksFor(r, t + k))).join('')}${wires}</div>`);
    }
    return `<div class="bk-col">${pairs.join('')}</div>`;
  });

  const champ = po ? tieWinner(finalTie(po), bestOf) : null;
  const champBox = `<div class="bk-col bk-col-champ"><div class="bk-champ${champ ? ' crowned' : ''}">
      <span class="bk-trophy">${TROPHY}</span>
      <span class="bk-champ-label">Champion</span>
      <span class="bk-champ-name">${champ ? escapeHTML(champ) : '?'}</span>
    </div></div>`;

  const box = $('bracket');
  box.style.setProperty('--rounds', rounds.length);
  box.innerHTML = `<div class="bk-cols">${cols.join('')}${champBox}`
    + (third ? `<div class="bk-extra">${tieBox(third, semisFallback(rounds))}</div>` : '') + '</div>';

  box.querySelectorAll('.bk-match:not([disabled])').forEach(b => {
    b.onclick = () => {
      const tie = findTie(b.dataset.tie);
      const g = tie.games.findIndex(m => !played(m));
      selectMatch(gameKey(tie, g === -1 ? tie.games.length - 1 : g));
    };
  });
  if (celebrate && !reducedMotion) box.querySelectorAll('.wire.lit').forEach(el => el.classList.add('flow'));
}
function semisFallback(rounds) {
  const semis = rounds[rounds.length - 2] || [];
  return semis.map(s => `Loser ${SHORT(s.stage)}`);
}

function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderTable(animate) {
  const box = $('standings');
  const old = new Map();
  if (animate) {
    box.querySelectorAll('.st-row[data-name]').forEach(r =>
      old.set(r.dataset.name, { top: r.getBoundingClientRect().top, pts: Number(r.dataset.pts) }));
  }
  const rows = standings();
  const anyPlayed = tournament.matches.some(played);
  const qualify = tournament.playoffs ? tournament.playoffs.size : koSizeFor(tournament.players.length);
  // With golden goals there are no draws: show losses by golden goal instead.
  const showDraws = settings.tie === 'draw' || rows.some(r => r.d);
  const cols = showDraws
    ? '<span class="hide-sm" title="Drawn">D</span><span class="hide-sm" title="Lost">L</span>'
    : '<span class="hide-sm" title="Lost">L</span><span class="hide-sm" title="Lost by golden goal (still gets points)">GG</span>';
  box.innerHTML = `
    <div class="st-row st-headrow">
      <span>#</span><span></span><span class="st-name">Player</span><span class="form">Form</span>
      <span class="hide-sm" title="Played">P</span><span class="hide-sm" title="Won">W</span>${cols}
      <span title="Goals for and against">Goals</span><span title="Goal difference">+/−</span><span title="Points">Pts</span>
    </div>`;
  rows.forEach((s, i) => {
    const p = tPlayer(s.name);
    const diff = s.gf - s.ga;
    const form = s.form.slice(-5);
    const cut = qualify && qualify < rows.length && i === qualify - 1;
    const row = html`
      <div class="st-row${i === 0 && anyPlayed ? ' leader' : ''}${i < qualify ? ' qualify' : ''}${cut ? ' cutline' : ''}">
        <span class="st-pos">${i + 1}</span>
        ${miniHTML(p.character)}
        <span class="st-name">${i === 0 && anyPlayed ? CROWN : ''}<span class="nm"></span></span>
        <span class="form">${Array.from({ length: 5 }, (_, k) => `<i class="${form[k] || ''}"></i>`).join('')}</span>
        <span class="hide-sm">${s.p}</span><span class="hide-sm">${s.w}</span>${showDraws ? `<span class="hide-sm">${s.d}</span><span class="hide-sm">${s.l}</span>` : `<span class="hide-sm">${s.l}</span><span class="hide-sm">${s.ggl}</span>`}
        <span>${s.gf}:${s.ga}</span>
        <span>${diff > 0 ? '+' + diff : diff}</span>
        <span class="st-pts">${s.pts}</span>
      </div>`;
    row.dataset.name = s.name;
    row.dataset.pts = s.pts;
    row.style.setProperty('--c2', info(p.character).c[1]);
    row.querySelector('.nm').textContent = s.name;
    box.appendChild(row);
  });
  if (!animate || reducedMotion) return;
  box.querySelectorAll('.st-row[data-name]').forEach(row => {
    const o = old.get(row.dataset.name);
    if (!o) return;
    const dy = o.top - row.getBoundingClientRect().top;
    if (dy) row.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }],
      { duration: 750, easing: 'cubic-bezier(.2,.8,.2,1)' });
    const pts = Number(row.dataset.pts);
    if (pts !== o.pts) {
      row.classList.add('changed');
      countUp(row.querySelector('.st-pts'), o.pts, pts);
    }
  });
}

function countUp(el, from, to) {
  const t0 = performance.now();
  const dur = 650;
  const frame = now => {
    const k = Math.min(1, (now - t0) / dur);
    el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function renderFixtures(scrollToNext) {
  const box = $('fixtures');
  const keep = box.scrollTop;
  box.innerHTML = '';
  const half = tournament.rests.length / 2;
  const next = nextKey();
  let roundEl = null, round = 0;
  tournament.matches.forEach((m, i) => {
    const key = 'L' + i;
    if (m.round !== round) {
      round = m.round;
      roundEl = html`<div class="fx-round"><h4>Round ${round}<span></span></h4></div>`;
      const rest = tournament.rests[round - 1];
      const leg = tournament.legs === 2 ? (round <= half ? 'First leg' : 'Second leg') : '';
      roundEl.querySelector('h4 span').textContent = [leg, rest && `${rest} rests`].filter(Boolean).join(', ');
      box.appendChild(roundEl);
    }
    const done = played(m);
    const cls = ['fx', done && 'done', key === next && 'next', key === selected && 'selected'].filter(Boolean).join(' ');
    const row = html`
      <button type="button" class="${cls}">
        <span class="who home${done && m.l > m.r ? ' won' : ''}">${miniHTML(m.lc)}<span></span></span>
        <span class="score">${done ? `${m.l} : ${m.r}${isGolden(m) ? '<em class="gg-tag" title="Golden goal">GG</em>' : ''}` : key === next ? '<i class="live-dot"></i>Next' : 'vs'}</span>
        <span class="who away${done && m.r > m.l ? ' won' : ''}">${miniHTML(m.rc, m.rSub ? 'sub' : '')}<span></span></span>
      </button>`;
    const [l, r] = row.querySelectorAll('.who > span:last-child');
    l.textContent = m.left;
    r.textContent = m.right;
    row.title = m.rSub ? `${m.right} plays the sub: same main character as ${m.left}` : '';
    row.dataset.key = key;
    row.onclick = () => selectMatch(key);
    roundEl.appendChild(row);
  });
  const target = scrollToNext && next && next[0] === 'L' ? box.querySelector(`.fx[data-key="${next}"]`) : null;
  box.scrollTop = target ? Math.max(0, target.closest('.fx-round').offsetTop - 4) : keep;
}

function renderProgress() {
  const po = tournament.playoffs;
  const size = po ? po.size : koSizeFor(tournament.players.length);
  const hasThird = po ? !!po.third : settings.thirdPlace && size >= 4;
  const tiesTotal = size ? size - 1 + (hasThird ? 1 : 0) : 0;
  const tiesDone = po ? allTies(po).filter(t => tieWinner(t, po.bestOf)).length : 0;
  const leaguePlayed = tournament.matches.filter(played).length;
  const total = tournament.matches.length + tiesTotal;
  const pct = Math.round((leaguePlayed + tiesDone) / total * 100);
  const finished = !!championName();
  $('progressText').textContent = finished ? 'Tournament finished'
    : leagueDone() ? 'League done, knockout running'
    : `${leaguePlayed} of ${tournament.matches.length} league matches played`;
  $('progressPct').textContent = `${pct}%`;
  $('progressBar').style.width = `${pct}%`;
  $('champOpen').hidden = !finished;
}

/* =========================================================
   Champion
   ========================================================= */
let celebrateTimer = null;
function showChampion() {
  const name = championName();
  if (!name) return;
  const p = tPlayer(name);
  const row = standings().find(s => s.name === name);
  const po = tournament.playoffs;
  let line;
  if (po) {
    const fin = finalTie(po);
    const other = fin.left === name ? fin.right : fin.left;
    const [a, b] = tieWins(fin);
    const g = fin.games[0];
    const score = po.bestOf > 1
      ? `${Math.max(a, b)} games to ${Math.min(a, b)}`
      : (g.left === name ? `${g.l}:${g.r}` : `${g.r}:${g.l}`);
    line = `${name} won the final ${score} against ${other}. League: ${row.pts} points, ${row.w} ${row.w === 1 ? 'win' : 'wins'}.`;
  } else {
    line = `${name} won the league: ${row.pts} points, ${row.w} ${row.w === 1 ? 'win' : 'wins'}.`;
  }
  const holder = $('champCard');
  holder.innerHTML = '';
  holder.appendChild(makeCard(p, { removable: false }));
  $('champStats').textContent = line;
  $('champion').hidden = false;
  $('champClose').focus();
  celebrate(p.character);
}
function celebrate(character) {
  voice(character, .7);
  fx.confetti(180);
  let n = 0;
  clearInterval(celebrateTimer);
  celebrateTimer = setInterval(() => {
    fx.burst(innerWidth * (.2 + Math.random() * .6), innerHeight * (.2 + Math.random() * .4),
      ['#ffcf4a', '#fff3c4', ...info(character).c.slice(0, 2)], 60, 1.3);
    if (++n >= 6) clearInterval(celebrateTimer);
  }, 420);
}
function hideChampion() {
  clearInterval(celebrateTimer);
  $('champion').hidden = true;
  const target = $('bracketPanel').hidden ? $('standings') : $('bracket');
  target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
}

/* =========================================================
   Rules dialog
   ========================================================= */
function describePlan(n) {
  if (n < 2) return 'Pick at least 2 players to see the plan.';
  const league = n * (n - 1) / 2 * settings.legs;
  const size = koSizeFor(n);
  const level = settings.tie === 'golden'
    ? ` A level game goes to a golden goal: the winner gets ${settings.ggWin}, the loser ${settings.ggLoss} ${settings.ggLoss === 1 ? 'point' : 'points'}.`
    : '';
  let s = `${n} players: ${league} league matches`;
  if (!size) return `${s}. The leader of the table wins.${level}`;
  const stages = [];
  for (let c = size / 2; c >= 1; c /= 2) stages.push(c === 1 ? 'a final' : `${STAGE(c).toLowerCase()}s`);
  s += `, then the top ${size} play ${stages.length > 1 ? `${stages.slice(0, -1).join(', ')} and ${stages[stages.length - 1]}` : stages[0]}`;
  if (settings.koBestOf > 1) s += `, each best of ${settings.koBestOf}`;
  if (settings.thirdPlace && size >= 4) s += ', plus a match for 3rd place';
  if (size < settings.koSize) s += `. Only ${size} go through, because there are ${n} players`;
  return `${s}.${level}`;
}

function renderRules() {
  const n = players.length;
  const box = $('rules');
  box.querySelectorAll('.seg').forEach(seg => {
    const key = seg.dataset.key;
    seg.querySelectorAll('button').forEach(b => {
      const v = JSON.parse(b.dataset.v);
      b.setAttribute('aria-pressed', String(settings[key] === v));
      if (key === 'koSize') b.disabled = n >= 2 && v > n;
      if (key === 'thirdPlace') b.disabled = n >= 2 && koSizeFor(n) < 4;
    });
  });
  box.querySelector('.nums').dataset.mode = settings.tie;
  box.querySelectorAll('.num').forEach(num => {
    num.querySelector('output').textContent = settings[num.dataset.key];
    if (num.dataset.show) num.hidden = num.dataset.show !== settings.tie;
  });
  box.querySelectorAll('.ko-only').forEach(row => row.classList.toggle('off', !settings.ko));
  $('rulesPlan').textContent = describePlan(n);
  const notes = [];
  if (tournament && tournament.legs !== settings.legs) notes.push('Games per pair changes with the next draw, because the league has results.');
  if (knockoutStarted()) notes.push('The knockout has started, so its rules change with the next draw.');
  $('rulesNote').textContent = notes.join(' ');
}

function applyRules() {
  saveSettings();
  // No result yet: rebuild the schedule with the same players and characters.
  if (tournament && tournament.legs !== settings.legs && !tournament.matches.some(played)) {
    tournament = makeTournament(tournament.players, settings.legs);
    selected = null;
  }
  if (tournament) {
    syncPlayoffs();
    saveTournament();
    renderLeague();
  }
  renderSquadInfo();
  renderRules();
}

// Short summary on the league's "Change rules" button.
function renderRulesSummary() {
  const size = koSizeFor(Math.max(players.length, 2)) || (settings.ko ? settings.koSize : 0);
  const text = `League ${settings.legs === 2 ? 'twice' : 'once'}, ${size ? `top ${size} knockout` : 'no knockout'}`;
  document.querySelectorAll('[data-rules-summary]').forEach(el => { el.textContent = text; });
}

$('rules').addEventListener('click', e => {
  const segBtn = e.target.closest('.seg button');
  if (segBtn && !segBtn.disabled) {
    settings[segBtn.closest('.seg').dataset.key] = JSON.parse(segBtn.dataset.v);
    return applyRules();
  }
  const numBtn = e.target.closest('.num button');
  if (numBtn) {
    const num = numBtn.closest('.num');
    const key = num.dataset.key;
    settings[key] = Math.max(0, Math.min(10, settings[key] + Number(numBtn.dataset.d)));
    applyRules();
    const out = num.querySelector('output');
    out.classList.remove('bump');
    void out.offsetWidth;
    out.classList.add('bump');
    sound('tick', .25);
  }
});
// The league's "Change rules" button jumps up to the format section and makes it glow.
document.querySelectorAll('[data-open-rules]').forEach(b => {
  b.onclick = () => {
    const box = $('rules');
    box.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    box.classList.remove('flash');
    void box.offsetWidth;
    box.classList.add('flash');
  };
});
$('rulesReset').onclick = () => { settings = { ...DEFAULT_SETTINGS }; applyRules(); };

/* =========================================================
   Match screen: split-screen versus slam, then the live score
   ========================================================= */

// Sound effects made with Web Audio (no files needed).
const sfx = (() => {
  let ctx = null, out = null, noise = null;
  const drive = new Float32Array(1024).map((_, i) => {
    const x = i * 2 / 1024 - 1;
    return 7 * x / (1 + 6 * Math.abs(x));
  });

  function ac() {
    if (!soundOn) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 5;
      out = ctx.createGain();
      out.gain.value = .85;
      out.connect(comp);
      comp.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function envelope(g, t, attack, peak, decay) {
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(.0001, t + attack + decay);
  }
  function noiseSource(c) {
    const s = c.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    return s;
  }

  function whoosh(dur = .42, from = 250, to = 5000, vol = .6) {
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    const s = noiseSource(c), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass';
    f.Q.value = 1.3;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    envelope(g, t, dur * .55, vol, dur * .5);
    s.connect(f).connect(g).connect(out);
    s.start(t);
    s.stop(t + dur * 1.2);
  }
  function impact(power = 1) {
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator(), shaper = c.createWaveShaper(), og = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(170, t);
    o.frequency.exponentialRampToValueAtTime(34, t + .75);
    shaper.curve = drive;
    envelope(og, t, .004, .95 * power, 1.1);
    o.connect(shaper).connect(og).connect(out);
    o.start(t);
    o.stop(t + 1.3);
    const s = noiseSource(c), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(4000, t);
    f.frequency.exponentialRampToValueAtTime(160, t + .45);
    envelope(g, t, .002, .7 * power, .5);
    s.connect(f).connect(g).connect(out);
    s.start(t);
    s.stop(t + .7);
  }
  function riser(dur = .9, vol = .32) {
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    const s = noiseSource(c), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(200, t);
    f.frequency.exponentialRampToValueAtTime(7000, t + dur);
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur + .08);
    s.connect(f).connect(g).connect(out);
    s.start(t);
    s.stop(t + dur + .1);
    const o = c.createOscillator(), lp = c.createBiquadFilter(), og = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(60, t);
    o.frequency.exponentialRampToValueAtTime(620, t + dur);
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    og.gain.setValueAtTime(.0001, t);
    og.gain.exponentialRampToValueAtTime(vol * .35, t + dur);
    og.gain.exponentialRampToValueAtTime(.0001, t + dur + .06);
    o.connect(lp).connect(og).connect(out);
    o.start(t);
    o.stop(t + dur + .1);
  }
  function shing() {
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    [1760, 2640, 3960, 5280].forEach((freq, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      envelope(g, t, .006, .14 / (i + 1), 1.1 - i * .2);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 1.2);
    });
  }
  return { whoosh, impact, riser, shing };
})();

// Full-screen match view: the versus intro, then the live score.
// "Save & next match" stores the result and slams in the next match.
const matchScreen = (() => {
  const root = $('intro');
  const CANCEL = Symbol('cancel');
  let token = 0;
  let key = null;                       // the match on screen
  let score = { l: 0, r: 0, gg: false };
  let phase = 'closed';                 // intro → play → (ask) → done → next intro
  let wrap = null;

  const wait = my => ms => sleep(ms).then(() => { if (my !== token) throw CANCEL; });

  function half(name, character, isSub, cls) {
    const [c1, c2, c3] = info(character).c;
    return `
      <div class="vs-half ${cls}" style="--c1:${c1};--c2:${c2};--c3:${c3}">
        <div class="vs-bg"></div>
        <img class="vs-art" src="${img(character)}" alt="">
        <div class="vs-name">
          <span class="vs-player">${escapeHTML(name)}</span>
          <span class="vs-as">as ${escapeHTML(info(character).label)}${isSub ? ' (sub)' : ''}</span>
        </div>
      </div>`;
  }
  function scoreBox(side, name, character) {
    const [c1, c2] = info(character).c;
    return `
      <div class="vs-score ${side === 'l' ? 'home' : 'away'}" style="--c1:${c1};--c2:${c2}">
        <output data-score="${side}" aria-label="${escapeHTML(name)} goals">${score[side]}</output>
        <div class="vs-step">
          <button type="button" data-side="${side}" data-d="-1" aria-label="${escapeHTML(name)}: one goal less">−</button>
          <button type="button" data-side="${side}" data-d="1" aria-label="${escapeHTML(name)}: one goal more">+</button>
        </div>
        <button type="button" class="gg-btn vs-ggbtn" data-gg="${side}"><i aria-hidden="true"></i><span>Golden goal</span></button>
      </div>`;
  }

  function shake(el) {
    if (reducedMotion) return;
    el.animate([
      { transform: 'translate(0, 0)' },
      { transform: 'translate(-14px, 8px)' },
      { transform: 'translate(14px, -7px)' },
      { transform: 'translate(-8px, -6px)' },
      { transform: 'translate(6px, 4px)' },
      { transform: 'translate(0, 0)' },
    ], { duration: 360, easing: 'linear' });
  }
  function setPhase(p) {
    phase = p;
    wrap.dataset.phase = p;
    wrap.querySelectorAll('.vs-step button').forEach(b => { b.disabled = p !== 'play'; });
  }
  // Level score with no draws: the big button leads to the golden goal.
  function updateBar() {
    const level = score.l === score.r && noDraws(getMatch(key));
    const b = wrap.querySelector('.vs-save');
    b.innerHTML = level ? '<i aria-hidden="true"></i>Level: golden goal' : 'Save &amp; next match';
    b.classList.toggle('is-gg', level);
  }

  // Build the screen for one match and run the versus intro.
  async function show(k, start) {
    const m = getMatch(k);
    if (!m || !m.left) return close();
    key = k;
    score = start;
    const my = ++token;
    const w8 = wait(my);
    const { title, subtitle } = matchLabel(m);

    root.innerHTML = `
      <div class="vs-wrap">
        ${half(m.left, m.lc, false, 'vs-home')}${half(m.right, m.rc, m.rSub, 'vs-away')}
        <div class="vs-seam"></div>
        <div class="vs-slam"><span>VS</span></div>
        <div class="vs-meta"><b>${escapeHTML(title)}</b><span>${escapeHTML(subtitle)}</span></div>
        ${scoreBox('l', m.left, m.lc)}${scoreBox('r', m.right, m.rc)}
        <div class="vs-bar">
          <button type="button" class="vs-save"></button>
          <span class="vs-ask">Who scored the golden goal? Tap <b>Golden goal</b> under that player.</span>
          <button type="button" class="vs-back">Change score</button>
        </div>
        <div class="vs-gg" aria-hidden="true"><span>Golden goal!</span></div>
        <div class="vs-flash"></div>
        <div class="vs-hint">Tap to skip</div>
        <button type="button" class="vs-close" aria-label="Back to the overview">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
      </div>`;
    wrap = root.querySelector('.vs-wrap');
    // the seam runs from 60% at the top to 40% at the bottom
    wrap.style.setProperty('--seam', `${Math.atan(.2 * innerWidth / innerHeight)}rad`);
    setPhase('intro');
    updateBar();
    root.focus({ preventScroll: true });

    try {
      sfx.riser();
      await w8(60);  wrap.classList.add('s1');
      await w8(520); wrap.classList.add('s2'); sfx.whoosh(.42, 200, 5000);
      await w8(330); voice(m.lc, .65);
      await w8(260); wrap.classList.add('s3'); sfx.whoosh(.42, 300, 6000);
      await w8(330); voice(m.rc, .65);
      await w8(520); wrap.classList.add('s4');
      sfx.impact(1.25);
      sfx.shing();
      shake(wrap);
      const [x, y] = centerOf(wrap.querySelector('.vs-slam span'));
      fx.burst(x, y, ['#ffffff', '#ffcf4a', info(m.lc).c[1], info(m.rc).c[1]], 110, 1.8);
      await w8(650);
      toPlay();
    } catch (e) {
      if (e !== CANCEL) throw e;
    }
  }

  // End of the intro (or skipped): show the score controls.
  function toPlay() {
    wrap.classList.add('s1', 's2', 's3', 's4', 's5');
    setPhase('play');
    wrap.querySelector('.vs-save').focus({ preventScroll: true });
  }
  function skip() {
    if (phase !== 'intro') return;
    token++;
    toPlay();
  }

  function step(side, d) {
    if (phase !== 'play') return;
    score[side] = Math.max(0, Math.min(99, score[side] + d));
    score.gg = false;
    const out = wrap.querySelector(`[data-score="${side}"]`);
    out.textContent = score[side];
    out.classList.remove('bump');
    void out.offsetWidth;
    out.classList.add('bump');
    sound('tick', .25);
    updateBar();
  }
  // Leave the golden goal question and fix the score.
  function back() {
    if (phase !== 'ask') return;
    setPhase('play');
    wrap.querySelector('.vs-save').focus({ preventScroll: true });
  }

  function save() {
    if (phase !== 'play' && phase !== 'ask') return;
    const m = getMatch(key);
    if (noDraws(m) && score.l === score.r) {
      setPhase('ask');
      const ask = wrap.querySelector('.vs-ask');
      ask.classList.remove('nudge');
      void ask.offsetWidth;
      ask.classList.add('nudge');
      return;
    }
    finish(false);
  }
  function goldenGoal(side) {
    if (phase !== 'ask') return;
    score[side]++;
    score.gg = true;
    wrap.querySelector(`[data-score="${side}"]`).textContent = score[side];
    finish(true);
  }

  // Store the result, celebrate the winner, then move on to the next match.
  async function finish(golden) {
    const m = getMatch(key);
    const { newChampion } = commitResult(m, score.l, score.r, score.gg);
    renderSpotlight();
    setPhase('done');
    const my = ++token;
    const w8 = wait(my);

    const side = m.l > m.r ? 'l' : m.r > m.l ? 'r' : null;
    if (side) wrap.classList.add(`win-${side}`);
    else wrap.classList.add('drawn');
    if (golden) {
      wrap.classList.add('golden');
      sfx.impact(1.2);
      sfx.shing();
      fx.burst(innerWidth / 2, innerHeight / 2, ['#ffcf4a', '#fff3c4', '#ffffff', '#ff8a2a'], 160, 2);
    }
    if (side) {
      const ch = side === 'l' ? m.lc : m.rc;
      const [x, y] = centerOf(wrap.querySelector(`[data-score="${side}"]`));
      fx.burst(x, y, [...info(ch).c.slice(0, 2), '#ffcf4a', '#ffffff'], 90, 1.4);
      voice(ch, .7);
    } else {
      sound('tick', .5);
    }

    try {
      await w8(golden ? 2100 : 1500);
      if (newChampion) {
        close();
        setTimeout(showChampion, 380);
        return;
      }
      const next = nextKey();
      if (!next) return close();
      wrap.classList.add('out');
      sfx.whoosh(.35, 4000, 300, .4);
      await w8(480);
      const n = getMatch(next);
      show(next, { l: played(n) ? n.l : 0, r: played(n) ? n.r : 0, gg: isGolden(n) });
    } catch (e) {
      if (e !== CANCEL) throw e;
    }
  }

  function open() {
    if (!tournament) return;
    const k = currentKey();
    if (!getMatch(k)) return;
    root.classList.remove('leaving');
    root.hidden = false;
    document.body.classList.add('intro-open');
    // Start from what is typed in the overview, so nothing gets lost.
    show(k, { l: draft.l, r: draft.r, gg: !!draft.gg });
  }

  function close() {
    if (root.hidden) return;
    token++;
    // An unsaved score goes back to the overview.
    const keep = (phase === 'play' || phase === 'ask') && key === currentKey() ? { ...score } : null;
    setPhase('closed');
    root.classList.add('leaving');
    setTimeout(() => {
      if (!root.classList.contains('leaving')) return;
      root.hidden = true;
      root.innerHTML = '';
      root.classList.remove('leaving');
      document.body.classList.remove('intro-open');
      renderSpotlight();
      if (keep) setDraft(keep);
      $('startBtn').focus({ preventScroll: true });
    }, 340);
  }

  root.addEventListener('click', e => {
    if (phase === 'intro') return skip();
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('vs-close')) return close();
    if (b.classList.contains('vs-save')) return save();
    if (b.classList.contains('vs-back')) return back();
    if (b.dataset.gg) return goldenGoal(b.dataset.gg);
    if (b.dataset.side) return step(b.dataset.side, Number(b.dataset.d));
  });

  // Enter: skip the intro or save. Escape: back to the overview.
  function key_(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (phase === 'ask') back();
      else close();
      return;
    }
    if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      if (phase === 'intro') skip();
      else save();
    }
  }
  return { open, close, onKey: key_, isOpen: () => !root.hidden };
})();

/* =========================================================
   Stats export: one CSV file with a summary, the full table
   and every match, as far as the tournament has come
   ========================================================= */
// Follow the computer's number style: German Excel wants ";" and "1,50", English wants "," and "1.50".
const DECIMAL_COMMA = (1.5).toLocaleString().includes(',');
const CSV_SEP = DECIMAL_COMMA ? ';' : ',';
const dec = (x, digits = 2) => (Number.isFinite(x) ? x.toFixed(digits) : '0.00').replace('.', DECIMAL_COMMA ? ',' : '.');

function csvCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  let s = String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`; // a name must never run as a spreadsheet formula
  return s.includes(CSV_SEP) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const csvRow = cells => cells.map(csvCell).join(CSV_SEP);

// Every game in play order, league first. Each entry knows its stage.
function allGames() {
  const games = tournament.matches.map(m => ({ m, stage: 'League', ko: false }));
  const po = tournament.playoffs;
  if (po) for (const tie of playOrder(po)) for (const g of tie.games) games.push({ m: g, stage: tie.stage, ko: true });
  return games;
}

// Numbers for one player over a list of games (as left/right "m" objects).
function statLine(name, games) {
  const s = { p: 0, w: 0, d: 0, l: 0, ggw: 0, ggl: 0, gf: 0, ga: 0, cs: 0, fts: 0, hw: 0, hd: 0, hl: 0, aw: 0, ad: 0, al: 0,
    best: null, worst: null, streak: 0, run: 0, sub: 0 };
  for (const m of games) {
    if (m.left !== name && m.right !== name) continue;
    const home = m.left === name;
    if (!home && m.rSub) s.sub++;
    if (!played(m)) continue;
    const gf = home ? m.l : m.r, ga = home ? m.r : m.l, opp = home ? m.right : m.left;
    const res = gf > ga ? 'w' : gf < ga ? 'l' : 'd';
    s.p++; s[res]++; s[(home ? 'h' : 'a') + res]++;
    if (isGolden(m)) s[res === 'w' ? 'ggw' : 'ggl']++;
    s.gf += gf; s.ga += ga;
    if (ga === 0) s.cs++;
    if (gf === 0) s.fts++;
    const score = { diff: gf - ga, gf, text: `${gf}:${ga} vs ${opp}` };
    if (res === 'w' && (!s.best || score.diff > s.best.diff || (score.diff === s.best.diff && gf > s.best.gf))) s.best = score;
    if (res === 'l' && (!s.worst || score.diff < s.worst.diff)) s.worst = score;
    s.run = res === 'w' ? s.run + 1 : 0;
    s.streak = Math.max(s.streak, s.run);
  }
  return s;
}

// Where a player ended up (or stands right now).
function finishOf(name, rank) {
  const po = tournament.playoffs;
  const size = po ? po.size : koSizeFor(tournament.players.length);
  if (!size) {
    if (!leagueDone()) return 'League running';
    return rank === 1 ? 'Champion' : `${ORDINAL(rank)} place`;
  }
  if (!po) return 'League running';
  if (!po.seeds.includes(name)) return 'Not in knockout';
  const fin = finalTie(po);
  const champ = tieWinner(fin, po.bestOf);
  if (champ === name) return 'Champion';
  if (champ && (fin.left === name || fin.right === name)) return 'Runner-up';
  const third = po.third;
  if (third && (third.left === name || third.right === name)) {
    const w = tieWinner(third, po.bestOf);
    return !w ? 'Plays for 3rd place' : w === name ? '3rd place' : '4th place';
  }
  for (const round of po.rounds) {
    for (const tie of round) {
      if (tieLoser(tie, po.bestOf) === name) return `Out in ${round.length === 1 ? 'final' : STAGE(round.length).toLowerCase()}`;
    }
  }
  return 'Still in knockout';
}

function buildCSV() {
  const table = standings();
  const games = allGames();
  const leagueGames = tournament.matches;
  const koGames = games.filter(g => g.ko).map(g => g.m);
  const everyGame = games.map(g => g.m);
  const playedLeague = leagueGames.filter(played);
  const lines = [];

  // 1. Summary
  const goals = playedLeague.reduce((n, m) => n + m.l + m.r, 0);
  const homeWins = playedLeague.filter(m => m.l > m.r).length;
  const awayWins = playedLeague.filter(m => m.r > m.l).length;
  const allStats = table.map(s => ({ name: s.name, all: statLine(s.name, everyGame) }));
  // Who is best at one number. Players on the same value share the award.
  const leaders = (pick, better, unit, { needsOne = true } = {}) => {
    const ps = allStats.filter(x => x.all.p);
    if (!ps.length) return 'Nobody yet';
    const best = ps.map(pick).reduce((b, v) => (better(v, b) ? v : b));
    if (needsOne && !best) return 'Nobody yet';
    const names = ps.filter(x => pick(x) === best).map(x => x.name).join(' & ');
    const [one, many] = unit;
    return `${names} (${Number.isInteger(best) ? best : dec(best)} ${best === 1 ? one : many})`;
  };
  const biggest = everyGame.filter(played).reduce((b, m) => (!b || Math.abs(m.l - m.r) > Math.abs(b.l - b.r) ? m : b), null);
  const po = tournament.playoffs;
  const koSize = po ? po.size : koSizeFor(tournament.players.length);
  const now = new Date();
  lines.push(csvRow(['Smash Football stats']));
  lines.push(csvRow(['Exported', now.toLocaleString()]));
  lines.push(csvRow(['Players', tournament.players.length]));
  lines.push(csvRow(['League', `${tournament.legs === 2 ? 'Twice' : 'Once'} against everyone`]));
  lines.push(csvRow(['Points', settings.tie === 'golden'
    ? `Win ${settings.win}, loss ${settings.loss}. Level games go to a golden goal: winner ${settings.ggWin}, loser ${settings.ggLoss}`
    : `Win ${settings.win}, draw ${settings.draw}, loss ${settings.loss}`]));
  lines.push(csvRow(['Knockout', koSize ? `Top ${koSize}, ${(po ? po.bestOf : settings.koBestOf) > 1 ? 'best of 3' : 'one match'} per duel${(po ? po.third : settings.thirdPlace && koSize >= 4) ? ', with 3rd place match' : ''}` : 'None']));
  lines.push(csvRow(['League matches played', `${playedLeague.length} of ${leagueGames.length}`]));
  lines.push(csvRow(['Knockout games played', koGames.filter(played).length]));
  lines.push(csvRow(['Champion', championName() || 'Not decided yet']));
  lines.push(csvRow(['League goals', goals]));
  lines.push(csvRow(['League goals per match', dec(playedLeague.length ? goals / playedLeague.length : 0)]));
  lines.push(csvRow(['League home wins / draws / away wins', `${homeWins} / ${playedLeague.length - homeWins - awayWins} / ${awayWins}`]));
  lines.push(csvRow(['Games decided by golden goal (all games)', everyGame.filter(isGolden).length]));
  lines.push(csvRow(['Biggest win', biggest && biggest.l !== biggest.r
    ? `${winnerOf(biggest)} ${Math.max(biggest.l, biggest.r)}:${Math.min(biggest.l, biggest.r)} vs ${winnerOf(biggest) === biggest.left ? biggest.right : biggest.left}` : '']));
  lines.push('');

  // Awards count league and knockout games together.
  lines.push(csvRow(['Awards (league and knockout games)', 'Winner', 'How it is counted']));
  lines.push(csvRow(['Goalking', leaders(x => x.all.gf, (a, b) => a > b, ['goal', 'goals']), 'Most goals scored']));
  lines.push(csvRow(['Gatekeeper', leaders(x => x.all.ga / x.all.p, (a, b) => a < b, ['goal against per game', 'goals against per game'], { needsOne: false }),
    'Fewest goals let in per game played']));
  lines.push(csvRow(['MostGoldenGoals', leaders(x => x.all.ggw, (a, b) => a > b, ['golden goal', 'golden goals']), 'Most games won by golden goal']));
  lines.push(csvRow(['Most clean sheets', leaders(x => x.all.cs, (a, b) => a > b, ['game', 'games']), 'Most games with no goal let in']));
  lines.push('');

  // 2. Table: league numbers first, then the knockout and all games
  lines.push(csvRow(['League table (points only come from league games)']));
  lines.push(csvRow(['Position', 'Player', 'Main character', 'Sub character',
    'Played', 'Won', 'Drawn', 'Lost', 'Won by golden goal', 'Lost by golden goal', 'Goals for', 'Goals against', 'Goal difference', 'Points',
    'Points per game', 'Win %', 'Goals for per game', 'Goals against per game',
    'Clean sheets (no goal against)', 'Failed to score',
    'Home won', 'Home drawn', 'Home lost', 'Away won', 'Away drawn', 'Away lost',
    'Biggest win', 'Biggest loss', 'Longest win streak', 'Form (last 5, oldest first)',
    'Knockout played', 'Knockout won', 'Knockout lost', 'Knockout goals for', 'Knockout goals against',
    'All games played', 'All games goals for', 'All games goals against', 'Games played with the sub',
    'Finish']));
  table.forEach((row, i) => {
    const p = tPlayer(row.name);
    const lg = statLine(row.name, leagueGames);
    const ko = statLine(row.name, koGames);
    const all = statLine(row.name, everyGame);
    lines.push(csvRow([i + 1, row.name, info(p.character).label, info(p.spare).label,
      lg.p, lg.w, lg.d, lg.l, lg.ggw, lg.ggl, lg.gf, lg.ga, lg.gf - lg.ga, row.pts,
      dec(lg.p ? row.pts / lg.p : 0), lg.p ? Math.round(lg.w / lg.p * 100) : 0, dec(lg.p ? lg.gf / lg.p : 0), dec(lg.p ? lg.ga / lg.p : 0),
      lg.cs, lg.fts,
      lg.hw, lg.hd, lg.hl, lg.aw, lg.ad, lg.al,
      lg.best ? lg.best.text : '', lg.worst ? lg.worst.text : '', lg.streak, row.form.slice(-5).join('').toUpperCase(),
      ko.p, ko.w, ko.l, ko.gf, ko.ga,
      all.p, all.gf, all.ga, all.sub,
      finishOf(row.name, i + 1)]));
  });
  lines.push('');

  // 3. Every match, also the ones not played yet
  const half = tournament.rests.length / 2;
  lines.push(csvRow(['Matches']));
  lines.push(csvRow(['Stage', 'Round', 'Leg or game', 'Home player', 'Home character', 'Away player', 'Away character',
    'Away plays the sub', 'Home goals', 'Away goals', 'Golden goal', 'Result', 'Winner']));
  for (const { m, stage, ko } of games) {
    const done = played(m);
    const result = !done ? 'Not played' : m.l > m.r ? 'Home win' : m.r > m.l ? 'Away win' : 'Draw';
    lines.push(csvRow([stage, ko ? '' : m.round,
      ko ? `Game ${m.game + 1}` : tournament.legs === 2 ? (m.round <= half ? 'First leg' : 'Second leg') : '',
      m.left, info(m.lc).label, m.right, info(m.rc).label, m.rSub ? 'Yes' : 'No',
      done ? m.l : '', done ? m.r : '', isGolden(m) ? 'Yes' : done ? 'No' : '', result, done && m.l !== m.r ? winnerOf(m) : '']));
  }
  // The BOM tells Excel the file is UTF-8, so names like "Jörg" stay intact.
  return '﻿' + lines.join('\r\n') + '\r\n';
}

function exportCSV(btn) {
  if (!tournament) return;
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  const file = `smash-football-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}.csv`;
  const url = URL.createObjectURL(new Blob([buildCSV()], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = file;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);

  const [x, y] = centerOf(btn);
  fx.burst(x, y, ['#3fc7ff', '#7dffb0', '#ffffff', '#ffcf4a'], 46, 1);
  sound('tick', .4);
  const label = btn.querySelector('b');
  if (label) {
    const was = label.dataset.text || (label.dataset.text = label.textContent);
    label.textContent = 'Saved';
    btn.classList.add('saved');
    clearTimeout(btn._timer);
    btn._timer = setTimeout(() => { label.textContent = was; btn.classList.remove('saved'); }, 1800);
  }
}

/* =========================================================
   Toast
   ========================================================= */
let toastTimer = null;
function showToast(text) {
  $('toastText').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 7000);
}
function hideToast() { $('toast').classList.remove('show'); }

/* =========================================================
   Wire up
   ========================================================= */
$('guestForm').addEventListener('submit', e => {
  e.preventDefault();
  addPlayer($('nameInput').value);
  $('nameInput').value = '';
});
$('drawBtn').onclick = drawCharacters;
$('soundBtn').onclick = () => {
  soundOn = !soundOn;
  localStorage.setItem(KEYS.sound, soundOn ? 'on' : 'off');
  renderSoundBtn();
};
document.querySelectorAll('.stepper button').forEach(b =>
  b.addEventListener('click', () => step(b.dataset.side, Number(b.dataset.d))));
$('startBtn').onclick = matchScreen.open;
document.querySelectorAll('#ggPick [data-gg]').forEach(b => { b.onclick = () => goldenGoal(b.dataset.gg); });
$('ggCheck').onchange = () => { draft.gg = $('ggCheck').checked; };
$('ggBack').onclick = () => {
  ggAsk = false;
  updateSaveArea(getMatch(currentKey()));
  $('saveBtn').focus({ preventScroll: true });
};
$('saveBtn').onclick = () => saveResult();
$('clearBtn').onclick = clearResult;
$('toastBtn').onclick = () => { hideToast(); $('league').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' }); };
$('champOpen').onclick = showChampion;
$('exportBtn').onclick = () => exportCSV($('exportBtn'));
$('champExport').onclick = () => exportCSV($('champExport'));
$('champClose').onclick = hideChampion;
$('champAgain').onclick = () => celebrate(tPlayer(championName()).character);
document.addEventListener('keydown', e => {
  if (matchScreen.isOpen()) return matchScreen.onKey(e);
  if (e.key === 'Escape' && !$('champion').hidden) hideChampion();
});

// warm the image cache so the reel never shows empty frames
CHARACTERS.forEach(c => { new Image().src = img(c); });

renderSoundBtn();
renderPills();
renderDeck(true);
if (tournament) syncPlayoffs();
renderLeague();
