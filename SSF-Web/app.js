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
const KEYS = { players: 'ssf-players', tournament: 'ssf-tournament', sound: 'ssf-sound' };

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
let selected = null;          // match key picked by hand ("L12", "sf1", "final"), or null = next match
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
  return ok ? t : null;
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
  else info.textContent = `${n} players, ${n * (n - 1)} league matches`;
  if (tournament && !rosterMatchesTournament()) info.textContent += '. Draw again to put the changes into the league.';
  if (!$('drawBtn').classList.contains('armed')) {
    $('drawSub').textContent = n ? `${n} ${n === 1 ? 'card' : 'cards'} ready` : 'Add players first';
  }
  $('drawBtn').disabled = n === 0;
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
   League schedule: everyone plays everyone twice
   (circle method; sides swap in the second leg)
   ========================================================= */
function makeTournament(list) {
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
  const rounds = [...firstLeg, ...secondLeg];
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
    rests: rounds.map(r => r.rests),
    matches,
    playoffs: null,
  };
}

const tPlayer = name => tournament.players.find(p => p.name === name) || { name, character: NONE, spare: NONE };
const winnerOf = m => (m.l > m.r ? m.left : m.right);
const leagueDone = () => tournament.matches.every(played);
const PO_KEYS = ['sf1', 'sf2', 'final'];

// A match is addressed by a key: "L12" = league match 12, or "sf1" / "sf2" / "final".
function getMatch(key) {
  if (!key) return null;
  if (key[0] === 'L') return tournament.matches[Number(key.slice(1))] || null;
  return (tournament.playoffs && tournament.playoffs[key]) || null;
}
function nextKey() {
  const i = tournament.matches.findIndex(m => !played(m));
  if (i !== -1) return 'L' + i;
  const po = tournament.playoffs;
  if (!po) return null;
  return PO_KEYS.find(k => po[k] && po[k].left && !played(po[k])) || null;
}
function currentKey() {
  if (selected && getMatch(selected) && getMatch(selected).left) return selected;
  return nextKey() || (tournament.playoffs ? 'final' : 'L' + (tournament.matches.length - 1));
}

function standings() {
  const rows = new Map(tournament.players.map(p =>
    [p.name, { name: p.name, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] }]));
  for (const m of tournament.matches) {
    if (!played(m)) continue;
    const L = rows.get(m.left), R = rows.get(m.right);
    if (!L || !R) continue;
    L.p++; R.p++;
    L.gf += m.l; L.ga += m.r; R.gf += m.r; R.ga += m.l;
    if (m.l > m.r) { L.w++; R.l++; L.pts += 3; L.form.push('W'); R.form.push('L'); }
    else if (m.l < m.r) { R.w++; L.l++; R.pts += 3; L.form.push('L'); R.form.push('W'); }
    else { L.d++; R.d++; L.pts++; R.pts++; L.form.push('D'); R.form.push('D'); }
  }
  return [...rows.values()].sort((a, b) =>
    b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.name.localeCompare(b.name));
}

/* ---------- knockout tree: top 4 of the league (top 2 with fewer than 4 players) ---------- */
function buildMatch(left, right, extra) {
  const L = tPlayer(left), R = tPlayer(right);
  // Same main character: home plays the main, away plays the sub.
  const clash = L.character === R.character;
  return { left, right, l: null, r: null, lc: L.character, rc: clash ? R.spare : R.character, rSub: clash, ...extra };
}
const emptyFinal = () => ({ stage: 'Final', ko: true, left: null, right: null, l: null, r: null });
const playoffSize = () => (tournament.players.length >= 4 ? 4 : 2);

function buildPlayoffs() {
  const seeds = standings().map(s => s.name).slice(0, playoffSize());
  if (seeds.length === 4) {
    return {
      seeds,
      sf1: buildMatch(seeds[0], seeds[3], { stage: 'Semifinal 1', ko: true }),
      sf2: buildMatch(seeds[1], seeds[2], { stage: 'Semifinal 2', ko: true }),
      final: emptyFinal(),
    };
  }
  return { seeds, sf1: null, sf2: null, final: buildMatch(seeds[0], seeds[1], { stage: 'Final', ko: true }) };
}

// Keep the tree in step with the league. Once a knockout result exists, the seeds stay fixed.
function syncPlayoffs() {
  const po = tournament.playoffs;
  const started = po && PO_KEYS.some(k => po[k] && played(po[k]));
  if (!started) tournament.playoffs = leagueDone() ? buildPlayoffs() : null;
  const p = tournament.playoffs;
  if (!p || !p.sf1 || played(p.final)) return;
  if (played(p.sf1) && played(p.sf2)) {
    const w1 = winnerOf(p.sf1), w2 = winnerOf(p.sf2);
    const [home, away] = p.seeds.indexOf(w1) < p.seeds.indexOf(w2) ? [w1, w2] : [w2, w1];
    if (p.final.left !== home || p.final.right !== away) p.final = buildMatch(home, away, { stage: 'Final', ko: true });
  } else if (p.final.left) {
    p.final = emptyFinal();
  }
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
  const total = tournament.rests.length;
  const half = total / 2;
  draft = { l: played(m) ? m.l : 0, r: played(m) ? m.r : 0 };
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
  const where = m.ko
    ? `${m.stage}<br>Knockout, needs a winner`
    : `Round ${m.round} of ${total}<br>${m.round <= half ? 'First leg' : 'Second leg, sides switched'}`;
  $('spRound').innerHTML = `<b>${status}</b>${where}`;
  $('saveBtn').textContent = played(m) ? 'Update result' : 'Save result';
  $('clearBtn').hidden = !played(m);
  document.querySelector('[data-out="l"]').textContent = draft.l;
  document.querySelector('[data-out="r"]').textContent = draft.r;
  $('spotlight').classList.toggle('is-ko', !!m.ko);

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
}

function saveResult() {
  const key = currentKey();
  const m = getMatch(key);
  if (m.ko && draft.l === draft.r) {
    const hint = $('spHint');
    hint.textContent = 'A knockout match needs a winner. Play on until someone scores.';
    hint.classList.remove('nudge');
    void hint.offsetWidth;
    hint.classList.add('nudge');
    return;
  }
  const leagueWasDone = leagueDone();
  const finalWasPlayed = !!(tournament.playoffs && played(tournament.playoffs.final));
  m.l = draft.l;
  m.r = draft.r;
  syncPlayoffs();
  saveTournament();

  const sp = $('spotlight');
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

  selected = null;
  renderBracket(true);
  renderTable(true);
  renderFixtures(true);
  renderProgress();
  setTimeout(() => renderSpotlight({ swap: true }), reducedMotion ? 0 : 380);

  if (!leagueWasDone && leagueDone() && tournament.playoffs) {
    showToast(`League done. ${playoffSize() === 4 ? 'The top 4 play the knockout' : 'The top 2 play the final'}!`);
  }
  const fin = tournament.playoffs && tournament.playoffs.final;
  if (!finalWasPlayed && fin && played(fin)) setTimeout(showChampion, 1100);
}

function clearResult() {
  const m = getMatch(currentKey());
  m.l = m.r = null;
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
  const m = getMatch(key);
  if (!m || !m.left) return;
  selected = key;
  renderSpotlight({ swap: true });
  renderFixtures(false);
  renderBracket();
  $('spotlight').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
}

const CROWN = '<svg class="crown" viewBox="0 0 24 24" fill="currentColor" aria-label="Leader"><path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5L3 7z"/></svg>';
const TROPHY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V17h3v2H8v-2h3v-2.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3V3zm0 4H6v1a2 2 0 0 0 1 1.7V7zm10 0v2.7A2 2 0 0 0 18 8V7h-1zM6 20h12v2H6z"/></svg>';

function renderBracket(celebrate = false) {
  const box = $('bracket');
  const po = tournament.playoffs;
  const four = playoffSize() === 4;
  const anyPlayed = tournament.matches.some(played);
  const order = standings().map(s => s.name);
  const seedOf = name => (po ? po.seeds : order).indexOf(name) + 1;

  // While the league runs, show the tree as it would look right now.
  let sf1, sf2, final;
  if (po) ({ sf1, sf2, final } = po);
  else if (four) {
    const s = anyPlayed ? order : [null, null, null, null];
    sf1 = { stage: 'Semifinal 1', left: s[0], right: s[3] };
    sf2 = { stage: 'Semifinal 2', left: s[1], right: s[2] };
    final = { stage: 'Final', left: null, right: null };
  } else {
    final = { stage: 'Final', left: anyPlayed ? order[0] : null, right: anyPlayed ? order[1] : null };
  }

  $('bkNote').textContent = po
    ? 'Knockout: one match, the winner goes through.'
    : `The top ${four ? 4 : 2} of the table go to the knockout${anyPlayed ? '. This is the tree if the league ended now.' : '.'}`;

  const placeholder = { 0: 'Winner semifinal 1', 1: 'Winner semifinal 2' };
  const slot = (m, side, idx, fallback) => {
    const name = side === 'l' ? m.left : m.right;
    const ch = name ? (m.lc !== undefined ? (side === 'l' ? m.lc : m.rc) : tPlayer(name).character) : null;
    const done = played(m);
    const score = done ? (side === 'l' ? m.l : m.r) : '';
    const won = done && winnerOf(m) === name;
    const seed = name ? seedOf(name) : '';
    const label = name || fallback || `${idx}${['st', 'nd', 'rd', 'th'][Math.min(idx, 4) - 1]} place`;
    return `<span class="bk-slot${won ? ' won' : ''}${done && !won ? ' out' : ''}${name ? '' : ' empty'}">
      <span class="bk-seed">${seed || ''}</span>${name ? miniHTML(ch, side === 'r' && m.rSub ? 'sub' : '') : '<span class="mini ghost"></span>'}
      <span class="bk-name">${escapeHTML(label)}</span><span class="bk-score">${score}</span>
    </span>`;
  };
  const matchBox = (key, m, seeds, fallbacks = []) => {
    const done = po && played(m);
    const live = po && nextKey() === key;
    const cls = ['bk-match', `bk-${key}`, !po && 'projected', done && 'done', live && 'live', selected === key && 'selected'].filter(Boolean).join(' ');
    return `<button type="button" class="${cls}" data-key="${key}" ${po && m.left ? '' : 'disabled'}>
      <span class="bk-stage">${m.stage}${live ? '<i class="live-dot"></i>' : ''}</span>
      ${slot(m, 'l', seeds[0], fallbacks[0])}${slot(m, 'r', seeds[1], fallbacks[1])}
    </button>`;
  };

  const champ = po && played(po.final) ? winnerOf(po.final) : null;
  const champBox = `<div class="bk-champ${champ ? ' crowned' : ''}">
      <span class="bk-trophy">${TROPHY}</span>
      <span class="bk-champ-label">Champion</span>
      <span class="bk-champ-name">${champ ? escapeHTML(champ) : '?'}</span>
    </div>`;

  const lit1 = po && sf1 && played(sf1), lit2 = po && sf2 && played(sf2), litF = !!champ;
  box.className = `bracket ${four ? 'four' : 'two'}`;
  box.innerHTML = four
    ? `${matchBox('sf1', sf1, [1, 4])}${matchBox('sf2', sf2, [2, 3])}
       <div class="bk-join" aria-hidden="true"><i class="arm top${lit1 ? ' lit' : ''}"></i><i class="arm bottom${lit2 ? ' lit' : ''}"></i><i class="out${lit1 && lit2 ? ' lit' : ''}"></i></div>
       ${matchBox('final', final, [0, 0], [placeholder[0], placeholder[1]])}
       <div class="bk-stub${litF ? ' lit' : ''}" aria-hidden="true"></div>${champBox}`
    : `${matchBox('final', final, [1, 2])}<div class="bk-stub${litF ? ' lit' : ''}" aria-hidden="true"></div>${champBox}`;

  box.querySelectorAll('.bk-match:not([disabled])').forEach(b => { b.onclick = () => selectMatch(b.dataset.key); });
  if (celebrate && !reducedMotion) {
    box.querySelectorAll('.lit').forEach(el => { el.classList.add('flow'); });
  }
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
  const qualify = playoffSize();
  box.innerHTML = `
    <div class="st-row st-headrow">
      <span>#</span><span></span><span class="st-name">Player</span><span class="form">Form</span>
      <span class="hide-sm" title="Played">P</span><span class="hide-sm" title="Won">W</span><span class="hide-sm" title="Drawn">D</span><span class="hide-sm" title="Lost">L</span>
      <span title="Goals for and against">Goals</span><span title="Goal difference">+/−</span><span title="Points">Pts</span>
    </div>`;
  rows.forEach((s, i) => {
    const p = tPlayer(s.name);
    const diff = s.gf - s.ga;
    const form = s.form.slice(-5);
    const row = html`
      <div class="st-row${i === 0 && anyPlayed ? ' leader' : ''}${i < qualify ? ' qualify' : ''}${i === qualify - 1 ? ' cutline' : ''}">
        <span class="st-pos">${i + 1}</span>
        ${miniHTML(p.character)}
        <span class="st-name">${i === 0 && anyPlayed ? CROWN : ''}<span class="nm"></span></span>
        <span class="form">${Array.from({ length: 5 }, (_, k) => `<i class="${form[k] || ''}"></i>`).join('')}</span>
        <span class="hide-sm">${s.p}</span><span class="hide-sm">${s.w}</span><span class="hide-sm">${s.d}</span><span class="hide-sm">${s.l}</span>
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
      roundEl.querySelector('h4 span').textContent =
        (round <= half ? 'First leg' : 'Second leg') + (rest ? `, ${rest} rests` : '');
      box.appendChild(roundEl);
    }
    const done = played(m);
    const cls = ['fx', done && 'done', key === next && 'next', key === selected && 'selected'].filter(Boolean).join(' ');
    const row = html`
      <button type="button" class="${cls}">
        <span class="who home${done && m.l > m.r ? ' won' : ''}">${miniHTML(m.lc)}<span></span></span>
        <span class="score">${done ? `${m.l} : ${m.r}` : key === next ? '<i class="live-dot"></i>Next' : 'vs'}</span>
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
  const koCount = playoffSize() === 4 ? 3 : 1;
  const total = tournament.matches.length + koCount;
  const done = tournament.matches.filter(played).length + (po ? PO_KEYS.filter(k => po[k] && played(po[k])).length : 0);
  const pct = Math.round(done / total * 100);
  const finished = !!(po && played(po.final));
  $('progressText').textContent = finished ? 'Tournament finished'
    : leagueDone() ? 'League done, knockout running'
    : `${tournament.matches.filter(played).length} of ${tournament.matches.length} league matches played`;
  $('progressPct').textContent = `${pct}%`;
  $('progressBar').style.width = `${pct}%`;
  $('champOpen').hidden = !finished;
}

/* =========================================================
   Champion (winner of the final)
   ========================================================= */
let celebrateTimer = null;
function championName() {
  const po = tournament && tournament.playoffs;
  return po && played(po.final) ? winnerOf(po.final) : null;
}
function showChampion() {
  const name = championName();
  if (!name) return;
  const p = tPlayer(name);
  const f = tournament.playoffs.final;
  const other = f.left === name ? f.right : f.left;
  const score = f.left === name ? `${f.l}:${f.r}` : `${f.r}:${f.l}`;
  const row = standings().find(s => s.name === name);
  const holder = $('champCard');
  holder.innerHTML = '';
  holder.appendChild(makeCard(p, { removable: false }));
  $('champStats').textContent =
    `${name} won the final ${score} against ${other}. League: ${row.pts} points, ${row.w} ${row.w === 1 ? 'win' : 'wins'}.`;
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
  $('bracket').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
}

/* =========================================================
   Match intro: split-screen versus slam before each match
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

const intro = (() => {
  const root = $('intro');
  const CANCEL = Symbol('cancel');
  let token = 0;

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

  async function play() {
    const m = tournament && getMatch(currentKey());
    if (!m || !m.left) return;
    const my = ++token;
    const wait = ms => sleep(ms).then(() => { if (my !== token) throw CANCEL; });
    const half2 = tournament.rests.length / 2;
    const title = m.ko ? m.stage : `Round ${m.round}`;
    const subtitle = m.ko ? 'Knockout' : (m.round <= half2 ? 'First leg' : 'Second leg, sides switched');

    root.innerHTML = `
      <div class="vs-wrap">
        ${half(m.left, m.lc, false, 'vs-home')}${half(m.right, m.rc, m.rSub, 'vs-away')}
        <div class="vs-seam"></div>
        <div class="vs-slam"><span>VS</span></div>
        <div class="vs-meta"><b>${escapeHTML(title)}</b><span>${escapeHTML(subtitle)}</span></div>
        <div class="vs-flash"></div>
        <div class="vs-hint">Tap anywhere to play</div>
      </div>`;
    root.classList.remove('leaving');
    root.hidden = false;
    document.body.classList.add('intro-open');
    const w = root.querySelector('.vs-wrap');
    // the seam runs from 60% at the top to 40% at the bottom
    w.style.setProperty('--seam', `${Math.atan(.2 * innerWidth / innerHeight)}rad`);

    try {
      sfx.riser();
      await wait(60);  w.classList.add('s1');
      await wait(520); w.classList.add('s2'); sfx.whoosh(.42, 200, 5000);
      await wait(330); voice(m.lc, .65);
      await wait(260); w.classList.add('s3'); sfx.whoosh(.42, 300, 6000);
      await wait(330); voice(m.rc, .65);
      await wait(520); w.classList.add('s4');
      sfx.impact(1.25);
      sfx.shing();
      shake(w);
      const [x, y] = centerOf(w.querySelector('.vs-slam span'));
      fx.burst(x, y, ['#ffffff', '#ffcf4a', info(m.lc).c[1], info(m.rc).c[1]], 110, 1.8);
      await wait(650); w.classList.add('s5');
    } catch (e) {
      if (e !== CANCEL) throw e;
    }
  }

  function close() {
    if (root.hidden) return;
    token++;
    root.classList.add('leaving');
    setTimeout(() => {
      if (!root.classList.contains('leaving')) return;
      root.hidden = true;
      root.innerHTML = '';
      root.classList.remove('leaving');
      document.body.classList.remove('intro-open');
      $('saveBtn').focus({ preventScroll: true });
    }, 340);
  }

  root.addEventListener('click', close);
  return { play, close, isOpen: () => !root.hidden };
})();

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
$('startBtn').onclick = intro.play;
$('saveBtn').onclick = saveResult;
$('clearBtn').onclick = clearResult;
$('toastBtn').onclick = () => { hideToast(); $('league').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' }); };
$('champOpen').onclick = showChampion;
$('champClose').onclick = hideChampion;
$('champAgain').onclick = () => celebrate(tPlayer(championName()).character);
document.addEventListener('keydown', e => {
  if (intro.isOpen() && ['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); intro.close(); return; }
  if (e.key === 'Escape' && !$('champion').hidden) hideChampion();
});

// warm the image cache so the reel never shows empty frames
CHARACTERS.forEach(c => { new Image().src = img(c); });

renderSoundBtn();
renderPills();
renderDeck(true);
if (tournament) syncPlayoffs();
renderLeague();
