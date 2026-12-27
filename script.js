const $ = id => document.getElementById(id);
const enterBtn = $('enter'), intro = $('intro'), museum = $('museum'), dock = $('dock'), panel = $('panel');
const gallery = $('gallery'), likedBox = $('liked'), plBox = $('playlists');

const load = (k, d) => { try { return JSON.parse(localStorage.getItem('vmp-' + k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem('vmp-' + k, JSON.stringify(v));
let liked = load('liked', []);
let playlists = load('playlists', []);
let theme = load('theme', { a: '#a78bff', b: '#7c4dff', c: '#d58cff', bg: '#0c0618' });
let shuffleOn = false, autoplayOn = true;
let allFiles = [], manifest = [];

function applyTheme() {
  const r = document.documentElement.style;
  r.setProperty('--a', theme.a); r.setProperty('--b', theme.b);
  r.setProperty('--c', theme.c); r.setProperty('--bg', theme.bg);
}
applyTheme();

const sfx = { click: new Audio('sfx/click.wav'), hover: new Audio('sfx/hover.wav'), enter: new Audio('sfx/enter.wav') };
const playSfx = n => { const s = sfx[n]; if (!s) return; s.currentTime = 0; s.play().catch(() => {}); };

const player = new Audio();
player.crossOrigin = 'anonymous';
let ctx, gain, bassNode, dry, wet, convolver, wired = false;
function makeImpulse(c) {
  const len = c.sampleRate * 2.2, buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
  }
  return buf;
}
function wire() {
  if (wired) return; wired = true;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaElementSource(player);
  bassNode = ctx.createBiquadFilter(); bassNode.type = 'lowshelf'; bassNode.frequency.value = 180;
  gain = ctx.createGain();
  dry = ctx.createGain(); wet = ctx.createGain(); wet.gain.value = 0;
  convolver = ctx.createConvolver(); convolver.buffer = makeImpulse(ctx);
  src.connect(bassNode); bassNode.connect(dry); bassNode.connect(convolver); convolver.connect(wet);
  dry.connect(gain); wet.connect(gain); gain.connect(ctx.destination);
  gain.gain.value = +$('vol').value; bassNode.gain.value = +$('bass').value; wet.gain.value = +$('reverb').value;
}
$('vol').oninput = e => { player.volume = 1; if (gain) gain.gain.value = +e.target.value; else player.volume = +e.target.value; };
$('bass').oninput = e => { wire(); bassNode.gain.value = +e.target.value; };
$('reverb').oninput = e => { wire(); wet.gain.value = +e.target.value; };

let current = null;
const nameOf = f => f.replace(/\.(wav|mp3|ogg)$/i, '');
const cloudFiles = new Set();
const cloudUrl = f => SB_URL + '/storage/v1/object/public/' + SB_BUCKET + '/' + encodeURIComponent(f);
const urlOf = f => cloudFiles.has(f) ? cloudUrl(f) : 'audio/' + encodeURIComponent(f);
const dlUrlOf = f => cloudFiles.has(f) ? cloudUrl(f) + '?download=' + encodeURIComponent(f) : urlOf(f);
async function cloudSongs(existing) {
  if (typeof SB_URL === 'undefined') return existing;
  try {
    const res = await fetch(SB_URL + '/storage/v1/object/list/' + SB_BUCKET, {
      method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: '', limit: 1000, offset: 0, sortBy: { column: 'created_at', order: 'desc' } })
    });
    if (!res.ok) return existing;
    const list = await res.json();
    const names = new Set(list.map(o => o.name));
    const kept = existing.filter(m => !names.has(soundId(m.name) + '.hidden'));
    return kept.concat(list
      .filter(o => /\.(wav|mp3|ogg)$/i.test(o.name) && !kept.some(m => m.name === o.name))
      .map(o => { cloudFiles.add(o.name); return { name: o.name, date: o.created_at }; }));
  } catch (e) { return existing; }
}
let queue = [];
function setButtons(file, playing) {
  document.querySelectorAll('.bubble').forEach(b => {
    const on = playing && b.dataset.file === file;
    b.classList.toggle('playing', on);
    b.querySelector('.play').textContent = on ? '\u275a\u275a' : '\u25b6';
    if (!on) b.querySelector('.bar span').style.width = '0';
  });
}
function playFile(file, list) {
  if (list) queue = list;
  wire(); if (ctx.state === 'suspended') ctx.resume();
  if (current === file && !player.paused) { player.pause(); setButtons(file, false); return; }
  if (current !== file) { player.src = urlOf(file); current = file; }
  player.play().catch(() => {});
  setButtons(file, true);
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: nameOf(file), artist: 'VMP', album: 'VMP audios' });
    navigator.mediaSession.setActionHandler('play', () => player.play());
    navigator.mediaSession.setActionHandler('pause', () => player.pause());
    navigator.mediaSession.setActionHandler('nexttrack', () => next());
    navigator.mediaSession.setActionHandler('previoustrack', () => prev());
  }
}
function next() {
  const list = queue.length ? queue : allFiles; if (!list.length) return;
  let i = list.indexOf(current);
  const f = shuffleOn ? list[Math.floor(Math.random() * list.length)] : list[(i + 1) % list.length];
  playFile(f, list);
}
function prev() {
  const list = queue.length ? queue : allFiles;
  const i = list.indexOf(current);
  playFile(list[(i - 1 + list.length) % list.length], list);
}
player.addEventListener('ended', () => { if (autoplayOn) next(); else setButtons(current, false); });
player.addEventListener('timeupdate', () => {
  if (!player.duration) return;
  document.querySelectorAll('.bubble.playing .bar span').forEach(s => s.style.width = (player.currentTime / player.duration * 100) + '%');
});

function updateMini() {
  if (!current) return;
  $('mini').classList.remove('hidden');
  $('mininame').textContent = nameOf(current);
  $('miniplay').textContent = player.paused ? '\u25b6' : '\u275a\u275a';
}
const syncPlayer = () => { if (current) setButtons(current, !player.paused); updateMini(); };
player.addEventListener('play', syncPlayer); player.addEventListener('pause', syncPlayer);
$('miniplay').onclick = () => { if (player.paused) { if (ctx) ctx.resume(); player.play().catch(() => {}); } else player.pause(); };
player.addEventListener('timeupdate', () => { if (player.duration) $('mini').style.setProperty('--p', (player.currentTime / player.duration * 100) + '%'); });
$('miniprev').onclick = () => prev(); $('mininext').onclick = () => next();

let drag = null, lastSlime = 0;
function moveMini(x, y) {
  const m = $('mini');
  m.style.left = Math.max(0, Math.min(x, innerWidth - m.offsetWidth)) + 'px';
  m.style.top = Math.max(0, Math.min(y, innerHeight - m.offsetHeight)) + 'px';
  m.style.right = 'auto'; m.style.bottom = 'auto';
}
function dropSlime() {
  const r = $('mini').getBoundingClientRect(), s = document.createElement('div');
  const size = 18 + Math.random() * 28;
  s.className = 'slime'; s.style.width = s.style.height = size + 'px';
  s.style.left = r.left + r.width / 2 - size / 2 + (Math.random() * 30 - 15) + 'px';
  s.style.top = r.top + r.height / 2 - size / 2 + (Math.random() * 30 - 15) + 'px';
  s.onanimationend = () => s.remove(); document.body.appendChild(s);
}
$('mini').addEventListener('pointerdown', e => {
  if (e.target.closest('button')) return;
  const r = $('mini').getBoundingClientRect();
  drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
  $('mini').setPointerCapture(e.pointerId);
});
$('mini').addEventListener('pointermove', e => {
  if (!drag) return;
  moveMini(e.clientX - drag.dx, e.clientY - drag.dy);
  if (Date.now() - lastSlime > 45) { lastSlime = Date.now(); dropSlime(); }
});
['pointerup', 'pointercancel'].forEach(t => $('mini').addEventListener(t, () => { drag = null; }));
addEventListener('resize', () => { const m = $('mini'); if (m.style.left) moveMini(parseFloat(m.style.left), parseFloat(m.style.top)); });

$('search').oninput = () => {
  const q = $('search').value.trim().toLowerCase();
  gallery.querySelectorAll('.bubble').forEach(b => b.classList.toggle('hidden', !nameOf(b.dataset.file).toLowerCase().includes(q)));
  $('featured').classList.toggle('hidden', q !== '');
  $('topplayed').classList.toggle('hidden', q !== '');
};
$('newsbtn').onclick = () => $('news').classList.toggle('hidden');
$('newsclose').onclick = () => $('news').classList.add('hidden');

function closeMenus() { document.querySelectorAll('.menu').forEach(m => { m.parentElement.style.zIndex = ''; m.remove(); }); }
document.addEventListener('click', e => { if (!e.target.closest('.menu') && !e.target.closest('.dots')) closeMenus(); });
function openMenu(bubble, file) {
  closeMenus();
  const m = document.createElement('div'); m.className = 'menu';
  m.addEventListener('click', e => e.stopPropagation());
  bubble.style.zIndex = 30;
  const isLiked = liked.includes(file);
  m.innerHTML = '<div class="hey">Hey there</div>';
  const likeBtn = document.createElement('button'); likeBtn.textContent = isLiked ? 'Unlike song' : 'Like song';
  likeBtn.onclick = () => { liked = isLiked ? liked.filter(x => x !== file) : [...liked, file]; save('liked', liked); closeMenus(); renderLiked(); };
  const addBtn = document.createElement('button'); addBtn.textContent = 'Add to playlist'; addBtn.onclick = () => showPlaylistChoices(m, file);
  const lyricBtn = document.createElement('button'); lyricBtn.textContent = 'View lyrics'; lyricBtn.onclick = () => openLyrics(file);
  const pageBtn = document.createElement('button'); pageBtn.textContent = 'View song page'; pageBtn.onclick = () => openSong(file);
  m.append(likeBtn, addBtn, lyricBtn, pageBtn);
  if (sessionStorage.getItem('vmp-admin') === '1') {
    const dl = document.createElement('button'); dl.textContent = 'Download';
    dl.onclick = () => { const a = document.createElement('a'); a.href = dlUrlOf(file); a.download = file; document.body.appendChild(a); a.click(); a.remove(); closeMenus(); };
    m.appendChild(dl);
  }
  bubble.appendChild(m);
}
function showPlaylistChoices(m, file) {
  m.innerHTML = '<div class="hey">Pick a playlist</div>';
  const done = text => { save('playlists', playlists); renderPlaylists(); m.innerHTML = ''; const d = document.createElement('div'); d.className = 'hey'; d.textContent = text; m.appendChild(d); setTimeout(closeMenus, 1200); };
  playlists.forEach(p => {
    const b = document.createElement('button'); b.textContent = p.name;
    b.onclick = () => { if (!p.songs.includes(file)) p.songs.push(file); done('Added to ' + p.name); };
    m.appendChild(b);
  });
  const input = document.createElement('input'); input.type = 'text'; input.placeholder = 'New playlist name'; input.style.width = '100%';
  const newBtn = document.createElement('button'); newBtn.textContent = '+ Create and add';
  newBtn.onclick = () => { const name = input.value.trim(); if (!name) { input.focus(); return; } playlists.push({ name, pic: '', songs: [file] }); done('Added to ' + name); };
  m.append(input, newBtn);
}

const playCounts = {}, countQueue = [];
let countedSong = null;
const playText = n => n + (n === 1 ? ' play' : ' plays');
function renderTop() {
  const box = $('topplayed'); if (!box) return;
  const best = allFiles.filter(f => playCounts[f] > 0).sort((a, b) => playCounts[b] - playCounts[a]).slice(0, 3);
  box.innerHTML = '';
  if (!best.length) return;
  const label = document.createElement('h3'); label.className = 'gradtext'; label.textContent = 'Top played';
  box.appendChild(label);
  best.forEach((f, i) => {
    const row = document.createElement('div'); row.className = 'songrow';
    const text = document.createElement('span'); text.textContent = (i + 1) + '. ' + nameOf(f) + ' - ' + playText(playCounts[f]);
    const b = document.createElement('button'); b.textContent = '\u25b6'; b.onclick = () => playFile(f, allFiles);
    row.append(text, b); box.appendChild(row);
  });
}
function paintPlays(file) {
  renderTop();
  document.querySelectorAll('.plays').forEach(el => { if (el.dataset.plays === file) el.textContent = playText(playCounts[file]); });
}
setInterval(async () => {
  const file = countQueue.shift(); if (!file) return;
  try { playCounts[file] = await countCall('get', 'plays-' + soundId(file)); paintPlays(file); } catch (e) {}
}, 500);
player.addEventListener('playing', async () => {
  const file = current; if (countedSong === file) return;
  countedSong = file;
  try { playCounts[file] = await countCall('hit', 'plays-' + soundId(file)); paintPlays(file); } catch (e) {}
});
player.addEventListener('ended', () => { countedSong = null; });

function makeBubble(file, list) {
  const bubble = document.createElement('div');
  bubble.className = 'bubble'; bubble.dataset.file = file;
  bubble.innerHTML = '<button class="dots">\u22ef</button><button class="play">\u25b6</button><div class="name gradtext"></div><div class="bar"><span></span></div>';
  bubble.querySelector('.name').textContent = nameOf(file);
  const plays = document.createElement('div'); plays.className = 'plays'; plays.dataset.plays = file;
  if (file in playCounts) plays.textContent = playText(playCounts[file]);
  else if (!countQueue.includes(file)) countQueue.push(file);
  bubble.insertBefore(plays, bubble.querySelector('.bar'));
  const info = manifest.find(m => m.name === file);
  if (info && info.date) { const tag = document.createElement('span'); tag.className = 'num'; tag.textContent = new Date(info.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); bubble.appendChild(tag); }
  bubble.querySelector('.play').onclick = () => { playSfx('click'); playFile(file, list); };
  bubble.querySelector('.dots').onclick = e => { e.stopPropagation(); playSfx('click'); openMenu(bubble, file); };
  bubble.addEventListener('mouseenter', () => playSfx('hover'));
  return bubble;
}
function fill(box, files, emptyText) {
  box.innerHTML = '';
  if (!files.length) { box.innerHTML = '<p class="empty">' + emptyText + '</p>'; return; }
  files.forEach(f => box.appendChild(makeBubble(f, files)));
  if (current) setButtons(current, !player.paused);
}
function renderLiked() { fill(likedBox, liked.filter(f => allFiles.includes(f)), 'No liked songs yet. Tap the three dots on a sound.'); }

let backView = 'view-explore';
function showView(id) {
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
  $(id).classList.remove('hidden');
}
function startPage() {
  closeMenus();
  const shown = document.querySelector('.view:not(.hidden)');
  if (shown && shown.id !== 'view-song') backView = shown.id;
  const page = $('songpage'); page.innerHTML = '';
  const mk = (box, text, fn) => { const b = document.createElement('button'); b.textContent = text; b.onclick = fn; box.appendChild(b); return b; };
  mk(page, '\u2190 Back', () => { showView(backView); if (backView === 'view-liked') renderLiked(); });
  return page;
}
function openLyrics(file) {
  const page = startPage();
  const title = document.createElement('h3'); title.className = 'gradtext'; title.textContent = nameOf(file);
  const lyrics = document.createElement('div'); lyrics.className = 'lyrics'; lyrics.textContent = 'Loading lyrics...';
  page.append(title, lyrics); showView('view-song'); window.scrollTo(0, 0);
  fetch(urlOf(nameOf(file) + '.txt'), { cache: 'no-store' })
    .then(r => r.ok ? r.text() : '').catch(() => '').then(text => { lyrics.textContent = text.trim() || 'No lyrics yet.'; });
}
function openSong(file) {
  const page = startPage();
  const mk = (box, text, fn) => { const b = document.createElement('button'); b.textContent = text; b.onclick = fn; box.appendChild(b); return b; };
  const card = makeBubble(file, allFiles); card.classList.add('songcard');
  const row = document.createElement('div'); row.className = 'songactions';
  mk(row, '+ Add to playlist', e => { e.stopPropagation(); openMenu(card, file); showPlaylistChoices(card.querySelector('.menu'), file); });
  if (sessionStorage.getItem('vmp-admin') === '1') mk(row, '\u2193 Download', () => {
    const a = document.createElement('a'); a.href = dlUrlOf(file); a.download = file;
    document.body.appendChild(a); a.click(); a.remove();
  });
  card.appendChild(row); page.appendChild(card); showView('view-song');
  if (current) setButtons(current, !player.paused);
  window.scrollTo(0, 0);
}

let openPl = null;
function renderDetail(animate) {
  const p = playlists[openPl];
  const page = document.createElement('div'); page.className = 'pldetail' + (animate ? ' view' : '');
  const mk = (box, t, fn) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { playSfx('click'); fn(); }; box.appendChild(b); };
  const top = document.createElement('div'); top.className = 'toolbar';
  mk(top, '\u2190 Back', () => { openPl = null; renderPlaylists(); });
  mk(top, '\u25b6 Play all', () => { if (p.songs.length) playFile(p.songs[0], p.songs); });
  const title = document.createElement('h3'); title.className = 'gradtext'; title.textContent = p.name;
  page.append(top, title);
  if (!p.songs.length) { const e = document.createElement('p'); e.className = 'empty'; e.textContent = 'No songs yet. Tap the three dots on a sound.'; page.appendChild(e); }
  const move = (i, to) => { if (to < 0 || to >= p.songs.length) return; [p.songs[i], p.songs[to]] = [p.songs[to], p.songs[i]]; save('playlists', playlists); renderPlaylists(); };
  p.songs.forEach((s, i) => {
    const row = document.createElement('div'); row.className = 'songrow';
    const label = document.createElement('span'); label.textContent = (i + 1) + '. ' + nameOf(s); row.appendChild(label);
    mk(row, '\u25b6', () => playFile(s, p.songs));
    mk(row, '\u2191', () => move(i, i - 1));
    mk(row, '\u2193', () => move(i, i + 1));
    mk(row, '\u2715', () => { p.songs.splice(i, 1); save('playlists', playlists); renderPlaylists(); });
    page.appendChild(row);
  });
  plBox.appendChild(page);
}
function renderPlaylists(animate) {
  plBox.innerHTML = '';
  document.querySelector('#view-playlists .toolbar').classList.toggle('hidden', openPl !== null);
  if (openPl !== null) { renderDetail(animate); return; }
  if (!playlists.length) { plBox.innerHTML = '<p class="empty">No playlists yet. Make one above.</p>'; return; }
  playlists.forEach((p, i) => {
    const card = document.createElement('div'); card.className = 'plcard';
    const pic = document.createElement('div'); pic.className = 'pic';
    if (p.pic) pic.style.backgroundImage = 'url(' + p.pic + ')';
    const title = document.createElement('div'); title.className = 'gradtext'; title.style.fontWeight = '700'; title.textContent = p.name;
    const ul = document.createElement('ul');
    p.songs.forEach(s => { const li = document.createElement('li'); li.textContent = nameOf(s); ul.appendChild(li); });
    const row = document.createElement('div'); row.className = 'row';
    const mk = (t, fn) => { const b = document.createElement('button'); b.textContent = t; b.onclick = fn; row.appendChild(b); };
    mk('Play', () => { if (p.songs.length) playFile(p.songs[0], p.songs); });
    mk('Rename', () => { const n = prompt('New name?', p.name); if (n) { p.name = n; save('playlists', playlists); renderPlaylists(); } });
    mk('Picture', () => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = () => {
        const fr = new FileReader();
        fr.onload = () => { const img = new Image(); img.onload = () => {
          const c = document.createElement('canvas'); c.width = c.height = 200;
          const x = c.getContext('2d'); const s = Math.min(img.width, img.height);
          x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 200, 200);
          p.pic = c.toDataURL('image/jpeg', 0.8); save('playlists', playlists); renderPlaylists();
        }; img.src = fr.result; };
        fr.readAsDataURL(inp.files[0]);
      };
      inp.click();
    });
    mk('Delete', () => { if (confirm('Delete this playlist?')) { playlists.splice(i, 1); save('playlists', playlists); renderPlaylists(); } });
    card.onclick = e => { if (!e.target.closest('button')) { openPl = i; playSfx('click'); renderPlaylists(true); } };
    mk('Open', () => { openPl = i; renderPlaylists(true); });
    card.append(pic, title, ul, row); plBox.appendChild(card);
  });
}
$('plmake').onclick = () => {
  const n = $('plname').value.trim(); if (!n) return;
  playlists.push({ name: n, pic: '', songs: [] }); save('playlists', playlists); $('plname').value = ''; renderPlaylists();
};

const ADMIN_PASSWORD = 'VMP132';
const OWNER_PASSWORD = 'MYSTIC1456';
function showPanels() {
  const admin = sessionStorage.getItem('vmp-admin') === '1', owner = sessionStorage.getItem('vmp-owner') === '1';
  $('lock').classList.toggle('hidden', admin); $('adminbox').classList.toggle('hidden', !admin);
  if ($('olock')) { $('olock').classList.toggle('hidden', owner); $('ownerbox').classList.toggle('hidden', !owner); }
}
function tryCode(inputId, codes, isOwner) {
  const input = $(inputId);
  if (!codes.includes(input.value.trim().toUpperCase())) { input.value = ''; input.placeholder = 'Wrong code'; return; }
  input.value = '';
  sessionStorage.setItem('vmp-admin', '1');
  if (isOwner) sessionStorage.setItem('vmp-owner', '1');
  sessionStorage.removeItem('vmp-adminRound');
  showPanels(); checkLock();
}
const unlock = () => tryCode('pw', [ADMIN_PASSWORD, OWNER_PASSWORD], false);
const unlockOwner = () => tryCode('opw', [OWNER_PASSWORD], true);
function hideCodes() {
  ['showadmin', 'showowner'].forEach(id => { const b = $(id); if (b) { b.textContent = 'Tap to show'; b.classList.remove('shown'); } });
}
[['showadmin', ADMIN_PASSWORD], ['showowner', OWNER_PASSWORD]].forEach(([id, code]) => {
  const b = $(id); if (!b) return;
  b.onclick = () => { const show = b.classList.toggle('shown'); b.textContent = show ? code : 'Tap to show'; };
});
$('pwgo').onclick = unlock;
$('pw').onkeydown = e => { if (e.key === 'Enter') unlock(); };
if ($('opwgo')) {
  $('opwgo').onclick = unlockOwner;
  $('opw').onkeydown = e => { if (e.key === 'Enter') unlockOwner(); };
}
showPanels();
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
  $('view-' + b.dataset.view).classList.remove('hidden');
  document.querySelectorAll('.dockbtn').forEach(x => x.classList.remove('active'));
  b.classList.add('active'); playSfx('click');
  if (b.dataset.view === 'liked') renderLiked();
  if (b.dataset.view === 'playlists') { openPl = null; renderPlaylists(); }
});
$('eqbtn').onclick = () => { if ($('ownerpanel')) $('ownerpanel').classList.add('hidden'); panel.classList.toggle('hidden'); };
if ($('ownerbtn')) $('ownerbtn').onclick = () => { panel.classList.add('hidden'); hideCodes(); $('ownerpanel').classList.toggle('hidden'); };
if ($('admintab')) $('admintab').addEventListener('click', () => panel.classList.add('hidden'));
if ($('ownertab')) {
  $('ownertab').addEventListener('click', () => $('ownerpanel').classList.add('hidden'));
  $('resetviews2').onclick = async () => { await $('resetviews').onclick(); $('resetviews2').textContent = $('resetviews').textContent; };
  setInterval(() => {
    if (sessionStorage.getItem('vmp-owner') !== '1' && !$('view-owner').classList.contains('hidden')) document.querySelector('[data-view="explore"]').click();
  }, 500);
}

let gToken = null;
const gSay = text => $('gmsg').textContent = text;
function gShow() { $('glock').classList.toggle('hidden', !!gToken); $('gbox').classList.toggle('hidden', !gToken); if (gToken) gList(); }
function gList() {
  const box = $('glist'); box.innerHTML = '';
  allFiles.filter(f => cloudFiles.has(f)).forEach(f => {
    const row = document.createElement('div'); row.className = 'grow';
    const text = document.createElement('span'); text.textContent = nameOf(f);
    const feature = document.createElement('button'); feature.textContent = 'Feature';
    feature.onclick = async () => {
      gSay('Setting featured...');
      feature.disabled = true;
      try {
        await setFeaturedFile(f);
        gSay('Featured');
      } catch (e) {
        gSay('Could not feature sound');
      }
      feature.disabled = false;
    };
    const del = document.createElement('button'); del.textContent = 'Delete';
    del.onclick = () => {
      if (del.textContent === 'Delete') { del.textContent = 'Sure?'; setTimeout(() => del.textContent = 'Delete', 3000); return; }
      gDelete(f);
    };
    row.append(text, feature, del); box.appendChild(row);
  });
  if (!box.children.length) box.textContent = 'No uploads yet';
}
async function gDelete(name) {
  gSay('Deleting...');
  try {
    const res = await fetch(SB_URL + '/storage/v1/object/' + SB_BUCKET + '/' + encodeURIComponent(name), {
      method: 'DELETE', headers: { apikey: SB_KEY, Authorization: 'Bearer ' + gToken }
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      if (res.status === 401 || /exp|jwt/i.test(d.message || '')) { gToken = null; gShow(); }
      return gSay('Delete failed: ' + (d.message || res.status));
    }
    if (current === name) { player.pause(); current = null; $('mini').classList.add('hidden'); }
    cloudFiles.delete(name);
    manifest = manifest.filter(m => m.name !== name);
    const i = allFiles.indexOf(name); if (i > -1) allFiles.splice(i, 1);
    fill(gallery, allFiles, 'No sounds found yet.');
    liked = liked.filter(f => f !== name); save('liked', liked);
    playlists.forEach(p => { p.songs = p.songs.filter(f => f !== name); }); save('playlists', playlists);
    renderLiked(); renderPlaylists(); renderTop(); showFeatured(); gList(); gSay('Deleted');
  } catch (e) { gSay('Delete failed, try again'); }
}
$('vmpbtn').onclick = () => { panel.classList.add('hidden'); $('ownerpanel').classList.add('hidden'); $('vmppanel').classList.toggle('hidden'); };
['eqbtn', 'ownerbtn'].forEach(id => $(id).addEventListener('click', () => $('vmppanel').classList.add('hidden')));
$('glogin').onclick = async () => {
  gSay('Checking...');
  try {
    const res = await fetch(SB_URL + '/auth/v1/token?grant_type=password', {
      method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: $('gemail').value.trim(), password: $('gpass').value })
    });
    $('gpass').value = '';
    if (!res.ok) return gSay('Wrong email or password');
    gToken = (await res.json()).access_token; gShow(); gSay('Unlocked');
  } catch (e) { gSay('Could not connect'); }
};
const DISCORD_INVITE = 'https://discord.gg/ShTPRQhSDW';
$('discordbtn').onclick = () => {
  const b = $('discordbtn');
  b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  if (!DISCORD_INVITE) return;
  setTimeout(() => { if (!window.open(DISCORD_INVITE, '_blank')) location.href = DISCORD_INVITE; }, 600);
};
$('gout').onclick = () => { gToken = null; gShow(); gSay('Locked'); };
$('gupload').onclick = async () => {
  const file = $('gfile').files[0];
  if (!file) return gSay('Pick a file first');
  const name = file.name.replace(/[^A-Za-z0-9 _.()-]/g, '').trim();
  if (!/\.(wav|mp3|ogg)$/i.test(name)) return gSay('Only wav, mp3 or ogg');
  if (file.size > 50 * 1024 * 1024) return gSay('Too big, the limit is 50 MB');
  if (allFiles.includes(name)) return gSay('A sound with that name is already here');
  gSay('Uploading...'); $('gupload').disabled = true;
  try {
    const res = await fetch(SB_URL + '/storage/v1/object/' + SB_BUCKET + '/' + encodeURIComponent(name), {
      method: 'POST', headers: { apikey: SB_KEY, Authorization: 'Bearer ' + gToken, 'Content-Type': file.type || 'audio/wav' }, body: file
    });
    if (res.ok) {
      cloudFiles.add(name); manifest.unshift({ name, date: new Date().toISOString() }); allFiles.unshift(name);
      fill(gallery, allFiles, 'No sounds found yet.');
      $('gfile').value = ''; gList(); gSay('Uploaded!');
    } else {
      const d = await res.json().catch(() => ({}));
      gSay('Upload failed: ' + (d.message || res.status));
      if (res.status === 401 || /exp|jwt/i.test(d.message || '')) { gToken = null; gShow(); }
    }
  } catch (e) { gSay('Upload failed, try again'); }
  $('gupload').disabled = false;
};

const gear = document.createElement('button');
gear.id = 'gear'; gear.textContent = '\u2699'; gear.className = 'hidden';
document.body.appendChild(gear);
const themeBox = document.createElement('div'); themeBox.id = 'themebox'; themeBox.className = 'hidden';
themeBox.innerHTML = '<div class="panelrow"><label>Color 1</label><input type="color" id="t-a"></div><div class="panelrow"><label>Color 2</label><input type="color" id="t-b"></div><div class="panelrow"><label>Color 3</label><input type="color" id="t-c"></div><div class="panelrow"><label>Back</label><input type="color" id="t-bg"></div><button id="t-reset">Reset theme</button><hr><button id="shuffle" class="pill">Shuffle: off</button><button id="autoplay" class="pill on">Autoplay: on</button>';
document.body.appendChild(themeBox);
['a', 'b', 'c', 'bg'].forEach(k => {
  const el = $('t-' + k); el.value = theme[k];
  el.oninput = () => { theme[k] = el.value; save('theme', theme); applyTheme(); };
});
$('t-reset').onclick = () => {
  theme = { a: '#a78bff', b: '#7c4dff', c: '#d58cff', bg: '#0c0618' }; save('theme', theme); applyTheme();
  ['a', 'b', 'c', 'bg'].forEach(k => $('t-' + k).value = theme[k]);
};
gear.onclick = () => themeBox.classList.toggle('hidden');
$('shuffle').onclick = e => { shuffleOn = !shuffleOn; e.target.textContent = 'Shuffle: ' + (shuffleOn ? 'on' : 'off'); e.target.classList.toggle('on', shuffleOn); };
$('autoplay').onclick = e => { autoplayOn = !autoplayOn; e.target.textContent = 'Autoplay: ' + (autoplayOn ? 'on' : 'off'); e.target.classList.toggle('on', autoplayOn); };

const countCall = (action, key) => fetch('https://abacus.jasoncameron.dev/' + action + '/vmp-audios-ab20c3/' + key)
  .then(r => { if (r.status === 404) return { value: 0 }; if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => d.value);
async function showViews() {
  try {
    const round = await countCall('get', 'resets');
    const counted = load('counted-r' + round, false);
    $('views').textContent = await countCall(counted ? 'get' : 'hit', 'visitors-r' + round);
    save('counted-r' + round, true);
  } catch (e) { $('views').textContent = 'unavailable'; }
}
showViews();
async function checkLock() {
  if (sessionStorage.getItem('vmp-admin') === null) return;
  try {
    const round = String(await countCall('get', 'resets'));
    const mine = sessionStorage.getItem('vmp-adminRound');
    if (mine === null) sessionStorage.setItem('vmp-adminRound', round);
    else if (mine !== round) {
      ['vmp-admin', 'vmp-owner', 'vmp-adminRound'].forEach(k => sessionStorage.removeItem(k));
      $('pw').value = ''; showPanels();
    }
  } catch (e) {}
}
checkLock();
setInterval(checkLock, 30000);
if ($('resetviews')) $('resetviews').onclick = async () => {
  if (!confirm('Reset views to zero?')) return;
  try {
    const round = await countCall('hit', 'resets');
    save('counted-r' + round, true);
    sessionStorage.setItem('vmp-adminRound', String(round));
    $('views').textContent = 0;
    $('resetviews').textContent = 'Views reset!';
  } catch (e) { $('resetviews').textContent = 'Reset failed'; }
};

let fxCtx;
function bloop() {
  fxCtx = fxCtx || new (window.AudioContext || window.webkitAudioContext)();
  if (fxCtx.state === 'suspended') fxCtx.resume();
  const o = fxCtx.createOscillator(), g = fxCtx.createGain(), t = fxCtx.currentTime;
  o.type = 'sine'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.08);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g); g.connect(fxCtx.destination); o.start(t); o.stop(t + 0.13);
}
document.addEventListener('click', e => { const hit = e.target.closest('button, .plcard'); if (hit && hit.id !== 'enter') bloop(); }, true);

function whoop() {
  const c = new (window.AudioContext || window.webkitAudioContext)();
  const out = c.createGain(); out.gain.value = 0.35;
  const delay = c.createDelay(); delay.delayTime.value = 0.22;
  const fb = c.createGain(); fb.gain.value = 0.5;
  const echo = c.createGain(); echo.gain.value = 0.6;
  out.connect(c.destination); out.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(echo); echo.connect(c.destination);
  [0, 0.16].forEach((t, i) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(260 * (i ? 1.5 : 1), c.currentTime + t);
    o.frequency.exponentialRampToValueAtTime(1500 * (i ? 1.5 : 1), c.currentTime + t + 0.5);
    g.gain.setValueAtTime(0.0001, c.currentTime + t); g.gain.exponentialRampToValueAtTime(0.9, c.currentTime + t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t + 0.9);
    o.connect(g); g.connect(out); o.start(c.currentTime + t); o.stop(c.currentTime + t + 1);
  });
}
function welcome() {
  const clip = new Audio('sfx/welcome.wav');
  setTimeout(() => clip.play().catch(() => {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance('Welcome to V M P Audios. Choose one to listen to below.');
    u.rate = 0.9; u.pitch = 1.1; u.volume = 0.8;
    speechSynthesis.speak(u);
  }), 1000);
}

const soundId = name => [...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 1000000007, 7);
async function setFeaturedFile(file) {
  const round = await countCall('hit', 'featround');
  const res = await fetch('https://abacus.jasoncameron.dev/create/vmp-audios-ab20c3/feat-' + round + '?initializer=' + (file ? soundId(file) : 0));
  if (!res.ok) throw new Error(res.status);
  await showFeatured();
}
async function showFeatured() {
  const box = $('featured'); if (!box) return;
  try {
    const round = await countCall('get', 'featround');
    const id = round ? await countCall('get', 'feat-' + round) : 0;
    const file = allFiles.find(f => soundId(f) === id);
    box.innerHTML = '';
    if (!file) return;
    const label = document.createElement('h3'); label.className = 'gradtext'; label.textContent = 'Featured audio';
    const bubble = makeBubble(file, allFiles); bubble.classList.add('featured');
    box.append(label, bubble);
    if (current) setButtons(current, !player.paused);
  } catch (e) {}
}
function renderAdmin() {
  const pick = $('featpick'), list = $('dllist');
  pick.innerHTML = ''; list.innerHTML = '';
  pick.add(new Option('No featured audio', ''));
  allFiles.forEach(f => {
    pick.add(new Option(nameOf(f), f));
    const a = document.createElement('a'); a.href = dlUrlOf(f); a.download = f; a.textContent = '\u2193 ' + nameOf(f);
    list.appendChild(a);
  });
}
if ($('admintab')) {
  $('admintab').addEventListener('click', renderAdmin);
  $('featset').onclick = async () => {
    const btn = $('featset'), file = $('featpick').value;
    btn.textContent = 'Saving...';
    try {
      await setFeaturedFile(file);
      btn.textContent = 'Saved!';
    } catch (e) { btn.textContent = 'Failed, try again'; }
  };
  setInterval(() => {
    const on = sessionStorage.getItem('vmp-admin') === '1';
    $('admintab').classList.toggle('hidden', !on);
    if (!on && !$('view-admin').classList.contains('hidden')) document.querySelector('[data-view="explore"]').click();
  }, 500);
}

enterBtn.addEventListener('click', async () => {
  whoop(); welcome(); intro.classList.add('leave');
  setTimeout(() => { intro.remove(); museum.classList.remove('hidden'); dock.classList.remove('hidden'); gear.classList.remove('hidden'); }, 800);
  try {
    const res = await fetch('manifest.json');
    manifest = (await res.json()).map(m => typeof m === 'string' ? { name: m, date: '' } : m);
    manifest = await cloudSongs(manifest);
    manifest.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
    allFiles = manifest.map(m => m.name);
    fill(gallery, allFiles, 'No sounds found yet.');
    showFeatured();
  } catch (e) { gallery.textContent = 'No sounds found yet.'; }
});
