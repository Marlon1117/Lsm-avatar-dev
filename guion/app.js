/* Memoriza tu guion — app de estudio sin dependencias. Progreso en localStorage. */
(function () {
  'use strict';
  const G = window.GUION;
  const S = G.slides;
  const N = S.length;
  const app = document.getElementById('app');
  const KEY = 'guion-protocolo-lsm-v1';
  const DAY = 86400000;

  /* ---------- estado ---------- */
  const blank = () => ({ cards: {}, best: {}, studied: {}, vlevel: {}, loci: [], date: '', rehearsals: [], log: {}, newPerDay: 10 });
  let st = load();
  if (!st.date) { st.date = '2026-12-10'; st.newPerDay = 30; }
  st.plan = st.plan || {};
  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) return Object.assign(blank(), JSON.parse(raw)); } catch (e) {}
    return blank();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }

  /* ---------- utilidades ---------- */
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]/g, '');
  const todayKey = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const secs = t => { const [m, s] = t.split(':').map(Number); return m * 60 + s; };
  const dur = sl => secs(sl.end) - secs(sl.start);
  const fmt = sec => { sec = Math.round(sec); const sg = sec < 0 ? '-' : ''; sec = Math.abs(sec); return sg + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
  function rng(seed) { let x = seed * 9301 + 49297; return () => { x = (x * 9301 + 49297) % 233280; return x / 233280; }; }
  function shuffle(a, r = Math.random) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2200); }
  function logActivity() { const k = todayKey(); st.log[k] = (st.log[k] || 0) + 1; save(); }
  const plain = text => text.replace(/\[[^\]]*\]\s*/g, '').trim();

  // Separa el guion en indicaciones [..], espacios y palabras (con puntuación separada)
  function tokens(text) {
    const out = []; const re = /(\[[^\]]*\])|(\s+)|([^\s\[]+)/g; let m;
    while ((m = re.exec(text))) {
      if (m[1]) out.push({ t: 'cue', s: m[1] });
      else if (m[2]) out.push({ t: 'sp', s: ' ' });
      else {
        const w = m[3]; const mm = w.match(/^([«"(¿¡]*)(.*?)([».,;:!?")]*)$/);
        out.push({ t: 'w', pre: mm[1], core: mm[2] || w, post: mm[3] });
      }
    }
    return out;
  }

  /* ---------- presentación: días restantes ---------- */
  function daysLeft() {
    if (!st.date) return null;
    const d = new Date(st.date + 'T12:00:00'); const now = new Date(); now.setHours(12, 0, 0, 0);
    return Math.round((d - now) / DAY);
  }

  /* ---------- repetición espaciada (SM-2 simplificado) ---------- */
  function card(id) { return st.cards[id] || null; }
  function rate(id, q) { // q: 0 otra vez, 1 difícil, 2 bien, 3 fácil
    const c = st.cards[id] || { ef: 2.5, int: 0, reps: 0, due: 0 };
    const now = Date.now();
    const dlx = daysLeft();
    if (dlx !== null && dlx >= 0 && dlx <= 3) { // modo intensivo: intervalos en horas
      if (q === 0) { c.reps = 0; c.ef = Math.max(1.3, c.ef - 0.2); } else c.reps += 1;
      const h = [10 / 60, 2, 5, 9][q] * (q > 0 ? Math.min(2, 1 + (c.reps - 1) * 0.5) : 1);
      c.int = 0; c.due = now + h * 3600000; c.last = now; st.cards[id] = c; logActivity(); save(); return;
    }
    if (q === 0) { c.reps = 0; c.int = 0; c.due = now + 10 * 60000; c.ef = Math.max(1.3, c.ef - 0.2); }
    else {
      c.reps += 1;
      const qq = q + 2; // 3..5 como en SM-2
      c.ef = Math.max(1.3, c.ef + (0.1 - (5 - qq) * (0.08 + (5 - qq) * 0.02)));
      let iv = c.reps === 1 ? (q === 3 ? 2 : 1) : c.reps === 2 ? (q === 1 ? 2 : 3) : Math.round(c.int * c.ef * (q === 1 ? 0.8 : q === 3 ? 1.3 : 1));
      const dl = daysLeft();
      if (dl !== null && dl > 0) iv = Math.min(iv, Math.max(1, Math.floor(dl / 2))); // que vuelva antes del examen
      c.int = Math.max(1, iv);
      const d = new Date(); d.setHours(4, 0, 0, 0); c.due = d.getTime() + c.int * DAY;
    }
    c.last = now; st.cards[id] = c; logActivity(); save();
  }
  const isDue = id => { const c = card(id); return c && c.due <= Date.now(); };
  const allIds = () => [...S.map(s => 's:' + s.n), ...G.nums.map((_, i) => 'n:' + i), ...G.qa.map((_, i) => 'q:' + i), ...G.concepts.map((_, i) => 'c:' + i)];
  function dueIds() { return allIds().filter(isDue); }
  function newIds() { return allIds().filter(id => !card(id)); }

  function mastery(n) {
    const b = st.best[n] || 0; const c = card('s:' + n); const reps = c ? c.reps : 0;
    if (b >= 85 && reps >= 2) return 4;
    if (b >= 70 || reps >= 2) return 3;
    if (b >= 40 || st.studied[n] || reps >= 1) return 2;
    if (b > 0) return 1;
    return 0;
  }

  /* ---------- router ---------- */
  let cleanup = null;
  function route() {
    if (cleanup) { try { cleanup(); } catch (e) {} cleanup = null; }
    window.speechSynthesis && speechSynthesis.cancel();
    const h = location.hash.replace(/^#\/?/, '') || '';
    const [view, arg] = h.split('/');
    document.querySelectorAll('#nav a').forEach(a => {
      const v = a.getAttribute('href').replace(/^#\/?/, '').split('/')[0];
      a.classList.toggle('on', view === 'tarjetas' ? a.getAttribute('href') === '#/tarjetas/' + arg : v === view);
    });
    const n = clamp(parseInt(arg, 10) || 1, 1, N);
    const views = { '': g2Map, nivel: () => g2Level(n), juego1: gameMap, relampago, herramientas: home, plan, diapositivas: () => diapositivas(n), escuchar: () => escuchar(n), puntos: () => puntos(n), autocompleta: () => autocompleta(n), repaso, estudiar: () => estudiar(n), desvanecer: () => desvanecer(n), huecos: () => huecos(n), recitar: () => recitar(n), orden, palacio, tarjetas: () => tarjetas(arg || 'cifras'), ensayo: () => ensayo(arg), ciencia, ajustes };
    app.classList.toggle('wide', ['puntos', 'diapositivas', 'escuchar', 'autocompleta', 'nivel', 'relampago', ''].includes(view));
    (views[view] || home)();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  function onKey(fn) { const h = e => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; fn(e); }; document.addEventListener('keydown', h); return () => document.removeEventListener('keydown', h); }

  function slideNav(view, n) {
    const opts = S.map(s => `<option value="${s.n}" ${s.n === n ? 'selected' : ''}>${s.n}. ${esc(s.title)}</option>`).join('');
    return `<div class="row" style="margin-bottom:14px">
      <a class="btn sm" href="#/${view}/${Math.max(1, n - 1)}" ${n === 1 ? 'aria-disabled="true"' : ''}>← Anterior</a>
      <select id="slsel" style="max-width:420px;flex:1">${opts}</select>
      <a class="btn sm" href="#/${view}/${Math.min(N, n + 1)}">Siguiente →</a></div>`;
  }
  function bindSlideNav(view, n) {
    const sel = document.getElementById('slsel'); if (sel) sel.onchange = () => location.hash = '#/' + view + '/' + sel.value;
    cleanup = onKey(e => { if (e.key === 'ArrowLeft' && n > 1) location.hash = '#/' + view + '/' + (n - 1); if (e.key === 'ArrowRight' && n < N) location.hash = '#/' + view + '/' + (n + 1); });
  }
  function slideHead(s) {
    return `<div class="slide-head"><span class="slide-num">${s.n}</span><h2 style="margin:0">${esc(s.title)}</h2>
      <span class="pill">${s.start} – ${s.end} · ${dur(s)} s</span></div>`;
  }
  function methodLinks(n, except) {
    const m = [['diapositivas', 'Diapositiva + guion'], ['puntos', 'Por puntos'], ['autocompleta', 'Autocompletar'], ['escuchar', 'Escuchar'], ['estudiar', 'Estudiar'], ['desvanecer', 'Pistas que se desvanecen'], ['huecos', 'Huecos'], ['recitar', 'Recitar y comparar']];
    return `<div class="row small">Practicar esta diapositiva con: ${m.filter(x => x[0] !== except).map(x => `<a class="btn sm ghost" href="#/${x[0]}/${n}">${x[1]}</a>`).join('')}</div>`;
  }

  /* ---------- INICIO ---------- */
  function home() {
    const dl = daysLeft(); const due = dueIds().length; const nw = newIds().length;
    const studied = S.filter(s => mastery(s.n) >= 2).length; const solid = S.filter(s => mastery(s.n) >= 4).length;
    const streak = (() => { let c = 0; const d = new Date(); for (;;) { const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); if (st.log[k]) { c++; d.setDate(d.getDate() - 1); } else break; } return c; })();
    let plan;
    if (dl === null) plan = 'Indica la fecha de tu presentación y la app ajustará los intervalos de repaso para que todo llegue fresco ese día.';
    else if (dl < 0) plan = 'La fecha ya pasó. Cámbiala si tienes otra presentación.';
    else if (dl <= 1) plan = '<b>Último día:</b> no metas material nuevo. Haz el <a href="#/repaso">repaso del día</a>, un <a href="#/ensayo">ensayo completo cronometrado</a> y duerme bien: el sueño consolida lo aprendido.';
    else if (dl <= 3) plan = `<b>Faltan ${dl} días: modo intensivo.</b> Los repasos se programan en horas, no en días. Sigue el plan paso a paso: el miércoles aprendes y ensayas todo; el jueves de 7 a 10 solo repasas y ensayas.`;
    else if (dl <= 4) plan = `<b>Faltan ${dl} días:</b> prioriza recuperar sin mirar. Cada día: repaso del día, 2 ensayos completos (uno «a ciegas») y las preguntas del comité.`;
    else plan = `<b>Faltan ${dl} días:</b> estudia unas ${Math.ceil(N / Math.max(1, dl - 3))} diapositivas nuevas por día (comprender → pistas → recitar) y haz el repaso del día. Deja los últimos 3 días para ensayos completos.`;
    const methods = [
      ['escuchar/1', 'Escuchar la presentación', 'Una voz lee el guion mientras ves las diapositivas, con la frase actual resaltada.', 'Complemento: exposición, no recuperación'],
      ['puntos/1', 'Por puntos', 'Cada diapositiva dividida en partes: lees una, la dices sin mirar y la encadenas con las anteriores.', 'Evidencia alta'],
      ['autocompleta/1', 'Autocompletar', 'Lees cada parte 5 veces (el micrófono las cuenta) y luego la dices de memoria mientras el texto se completa solo.', 'Evidencia alta'],
      ['repaso', 'Repaso del día', 'Repetición espaciada + práctica de recuperación, mezclando diapositivas, cifras y preguntas.', 'Evidencia alta'],
      ['estudiar/1', 'Estudiar por bloques', 'Una diapositiva a la vez: primero la idea clave, luego el texto. Comprender antes de memorizar.', 'Evidencia alta'],
      ['desvanecer/1', 'Pistas que se desvanecen', 'El texto pierde palabras en 7 niveles hasta que lo dices solo con el título.', 'Evidencia moderada'],
      ['huecos/1', 'Completar huecos', 'Huecos aleatorios o en términos clave; tú los llenas. Recuperación con retroalimentación.', 'Evidencia alta'],
      ['recitar/1', 'Recitar y comparar', 'Dilo en voz alta con el micrófono; la app marca lo que omitiste.', 'Evidencia alta'],
      ['orden', 'Orden de diapositivas', 'Reconstruye la secuencia y practica las transiciones.', 'Evidencia alta'],
      ['palacio', 'Palacio de la memoria', 'Coloca cada diapositiva en un lugar de un recorrido que conoces.', 'Evidencia alta (meta-análisis)'],
      ['tarjetas/cifras', 'Cifras clave', `${G.nums.length} tarjetas con los números que no puedes equivocar.`, 'Evidencia alta'],
      ['tarjetas/comite', 'Simulacro del comité', `${G.qa.length} preguntas probables y ${G.concepts.length} conceptos técnicos.`, 'Evidencia alta'],
      ['ensayo', 'Ensayo cronometrado', 'La presentación completa contra el reloj, diapositiva por diapositiva.', 'Práctica en condiciones reales'],
    ];
    app.innerHTML = `
    <div class="card" style="background:linear-gradient(135deg,var(--pri-soft),var(--card))">
      <h1>Herramientas de estudio</h1>
      <p class="muted" style="margin-top:-4px">Hacia la interpretación continua de la LSM mediante un enfoque de bajo costo computacional · 25 diapositivas · 15 minutos</p>
      <div class="row" style="margin:12px 0">
        <label class="small" for="pdate"><b>Fecha de la presentación</b></label>
        <input type="date" id="pdate" value="${esc(st.date)}" style="max-width:190px">
        ${dl !== null && dl >= 0 ? `<span class="pill ${dl <= 2 ? 'bad' : dl <= 6 ? 'warn' : 'ok'}">${dl === 0 ? '¡Es hoy!' : 'Faltan ' + dl + ' día' + (dl === 1 ? '' : 's')}</span>` : ''}
      </div>
      <p style="margin:0">${plan}</p>
      ${dl !== null && dl >= 0 && dl <= 3 ? `<a class="btn pri" href="#/plan" style="margin-top:12px">Abrir mi plan intensivo →</a>` : ''}
    </div>
    <div class="grid g3">
      <a class="card method" href="#/repaso" style="border-color:var(--pri)"><span class="muted small">Para hoy</span><span class="score">${due}</span><span>tarjetas por repasar · ${nw} nuevas disponibles</span><span class="btn pri sm" style="align-self:flex-start;margin-top:6px">Empezar repaso →</span></a>
      <div class="card"><span class="muted small">Diapositivas</span><div class="score">${solid}<span class="muted" style="font-size:1.1rem"> / ${N} dominadas</span></div><span class="small muted">${studied} ya trabajadas · racha de ${streak} día${streak === 1 ? '' : 's'}</span></div>
      <div class="card"><span class="muted small">Último ensayo</span>${st.rehearsals.length ? (() => { const r = st.rehearsals[st.rehearsals.length - 1]; return `<div class="score">${fmt(r.total)}</div><span class="small muted">${({ ciegas: 'a ciegas', diapos: 'con diapositivas' })[r.mode] || 'con títulos'} · ${new Date(r.at).toLocaleDateString('es-MX')} · objetivo ${fmt(r.target)}</span>`; })() : '<p class="muted">Aún no hay ensayos. <a href="#/ensayo">Haz el primero</a>.</p>'}</div>
    </div>
    <div class="card">
      <div class="row"><h3 style="margin:0">Mapa de dominio</h3><span class="spacer"></span>
        <span class="small muted"><span class="pill bad">débil</span> <span class="pill warn">en progreso</span> <span class="pill">casi</span> <span class="pill ok">dominada</span></span></div>
      <p class="small muted">Toca una diapositiva para estudiarla. El color combina tu mejor resultado al recitar y los repasos espaciados.</p>
      <div class="mastery">${S.map(s => `<a class="m${mastery(s.n)}" href="#/estudiar/${s.n}" title="${esc(s.title)}">${s.n}</a>`).join('')}</div>
    </div>
    <h2 style="margin-top:26px">Métodos</h2>
    <p class="muted" style="margin-top:-6px">Cada uno se apoya en investigación sobre memoria y aprendizaje. <a href="#/ciencia">Ver la evidencia y cómo combinarlos</a>.</p>
    <div class="grid g3">${methods.map(m => `<a class="card method" href="#/${m[0]}"><h3 style="margin:0">${m[1]}</h3><span class="small muted">${m[2]}</span><span class="ev"><span class="pill ${m[3].startsWith('Evidencia alta') ? 'ok' : 'warn'}">${m[3]}</span></span></a>`).join('')}</div>
    <p class="small muted" style="margin-top:20px">Tu progreso se guarda solo en este navegador. <a href="#/ajustes">Exportar, importar o reiniciar</a>.</p>`;
    document.getElementById('pdate').onchange = e => { st.date = e.target.value; save(); home(); };
  }


  /* ---------- imágenes de diapositivas ---------- */
  const imgSrc = n => 'slides/' + String(n).padStart(2, '0') + '.jpg';
  function slideImg(n, style) {
    return `<div class="sl-img" style="${style || ''}"><img src="${imgSrc(n)}" alt="Diapositiva ${n}" loading="lazy" onerror="this.parentNode.classList.add('missing');this.remove()"><div class="sl-miss"><b>${n}</b><span>${esc(S[n - 1].title)}</span><small>Imagen de la diapositiva pendiente</small></div></div>`;
  }

  /* ---------- DIAPOSITIVAS + GUION ---------- */
  let dMode = 'juntos';
  function diapositivas(n) {
    const s = S[n - 1];
    const tabs = [['juntos', 'Diapositiva + guion'], ['solo', 'Solo diapositiva (recita)'], ['galeria', 'Todas']];
    let body;
    if (dMode === 'galeria') {
      body = `<div class="grid g3">${S.map(x => `<a class="card method" style="padding:10px" href="#/diapositivas/${x.n}" data-go="juntos">${slideImg(x.n)}<span class="small"><b>${x.n}.</b> ${esc(x.title)} <span class="muted">· ${dur(x)} s</span></span></a>`).join('')}</div>`;
    } else {
      const solo = dMode === 'solo';
      body = `${slideNav('diapositivas', n)}
      <div class="dv">
        <div class="dv-l">${slideImg(n)}
          <div class="row small muted" style="margin-top:8px"><span>${s.start} – ${s.end} · ${dur(s)} s</span><span class="spacer"></span>${n < N ? `<span>Sigue: ${n + 1}. ${esc(S[n].title)}</span>` : ''}</div></div>
        <div class="dv-r card">
          ${slideHead(s)}
          ${solo ? `<p class="small muted">Mira solo la diapositiva y di su guion completo en voz alta, como el día de la presentación. Después revisa.</p>
            <div id="dvans" style="display:none"><div class="idea"><b>Idea clave</b> — ${esc(s.idea)}</div><div class="script">${renderScript(s.text)}</div><h3>¿Cómo te fue?</h3>${rateButtons()}</div>
            <button class="btn pri" id="dvshow" style="width:100%;justify-content:center;padding:12px">Mostrar guion <span class="kbd" style="color:inherit;margin-left:6px">Espacio</span></button>`
          : `<div class="idea"><b>Idea clave</b> — ${esc(s.idea)}</div><div class="script">${renderScript(s.text)}</div>
            <p class="small muted">Las indicaciones en gris te dicen qué señalar en esta diapositiva. Léelo en voz alta mirando la imagen: vas a asociar cada parte del texto con su lugar en la pantalla.</p>
            <div class="row"><button class="btn" id="tts">🔊 Escuchar</button><span class="spacer"></span><button class="btn pri" id="dvsolo">Ahora sin texto →</button></div>`}
        </div></div>
      ${methodLinks(n, 'diapositivas')}`;
    }
    app.innerHTML = `<h1 style="margin-bottom:4px">Diapositivas + guion</h1>
      <p class="muted" style="margin-top:0">Aprende el texto junto a lo que verás en pantalla: el día de la presentación, cada diapositiva será tu pista.</p>
      <div class="levels" style="margin-bottom:14px">${tabs.map(t => `<button data-dm="${t[0]}" class="${dMode === t[0] ? 'on' : ''}">${t[1]}</button>`).join('')}</div>${body}`;
    app.querySelectorAll('[data-dm]').forEach(b => b.onclick = () => { dMode = b.dataset.dm; diapositivas(n); });
    app.querySelectorAll('[data-go]').forEach(a => a.addEventListener('click', () => dMode = 'juntos'));
    if (dMode === 'galeria') return;
    bindSlideNav('diapositivas', n);
    const tts = document.getElementById('tts'); if (tts) tts.onclick = e => speak(s.text, e.target);
    const so = document.getElementById('dvsolo'); if (so) so.onclick = () => { dMode = 'solo'; st.studied[n] = true; save(); diapositivas(n); };
    const sh = document.getElementById('dvshow');
    if (sh) {
      const show = () => { if (!document.getElementById('dvshow')) return; document.getElementById('dvans').style.display = ''; sh.remove(); bindRate(q => { rate('s:' + n, q); st.studied[n] = true; save(); toast(q === 0 ? 'Repítela otra vez' : 'Repaso programado'); if (q === 0) diapositivas(n); else if (n < N) location.hash = '#/diapositivas/' + (n + 1); }); };
      sh.onclick = show;
      const prev = cleanup; const off = onKey(e => { if (e.key === ' ' && document.getElementById('dvshow')) { e.preventDefault(); show(); } });
      cleanup = () => { prev && prev(); off(); };
    }
  }


  /* ---------- ESCUCHAR LA PRESENTACIÓN ---------- */
  function esVoices() { return ('speechSynthesis' in window) ? speechSynthesis.getVoices().filter(v => /^es/i.test(v.lang)) : []; }
  function pickVoice() {
    const vs = esVoices(); return vs.find(v => v.voiceURI === st.voice) || vs.find(v => /es[-_]MX/i.test(v.lang)) || vs.find(v => /es[-_]US/i.test(v.lang)) || vs[0] || null;
  }
  function escuchar(n0) {
    if (!('speechSynthesis' in window)) { app.innerHTML = '<div class="card">Tu navegador no puede leer en voz alta. Prueba con Chrome, Edge o Safari.</div>'; return; }
    let n = n0, k = 0, playing = false, sess = 0, hideText = false, auto = true;
    const rateV = () => +(st.ttsRate || 1);
    const sents = sl => sl.text.split(/(?<=[.?!])\s+(?=\S)/).map(x => x.trim()).filter(x => x);
    const draw = () => {
      const sl = S[n - 1]; const ss = sents(sl); const vs = esVoices(); const cur = pickVoice();
      app.innerHTML = `<h1 style="margin-bottom:4px">Escuchar la presentación</h1>
      <p class="muted" style="margin-top:0">Una voz lee tu guion mientras ves cada diapositiva, con la frase actual resaltada. Úsalo para conocer el recorrido completo o para repasar mientras haces otra cosa; para memorizar, alterna con los métodos de recuperación.</p>
      <div class="dv">
        <div class="dv-l">${slideImg(n)}
          <div class="bar" style="margin-top:10px"><i style="width:${(n - 1) / N * 100}%"></i></div>
          <div class="row small muted" style="margin-top:6px"><span>Diapositiva ${n} de ${N} · ${sl.start} – ${sl.end}</span><span class="spacer"></span>${n < N ? `<span>Sigue: ${esc(S[n].title)}</span>` : ''}</div>
          <div class="row" style="margin-top:12px;justify-content:center">
            <button class="btn" id="ep">⏮</button>
            <button class="btn pri" id="pl" style="min-width:130px;justify-content:center">${playing ? '❚❚ Pausa' : '▶ Reproducir'}</button>
            <button class="btn" id="en">⏭</button>
            <button class="btn" id="er" title="Repetir la diapositiva">↺</button>
          </div>
          <div class="row small" style="margin-top:12px;justify-content:center">
            <label>Velocidad <select id="rt" style="width:auto">${[0.8, 0.9, 1, 1.1, 1.25, 1.5].map(v => `<option value="${v}" ${v === rateV() ? 'selected' : ''}>${v}×</option>`).join('')}</select></label>
            ${vs.length > 1 ? `<label>Voz <select id="vc" style="width:auto;max-width:200px">${vs.map(v => `<option value="${esc(v.voiceURI)}" ${cur && v.voiceURI === cur.voiceURI ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>` : ''}
          </div>
          ${!vs.length ? `<p class="small" style="text-align:center;color:var(--warn)">Tu dispositivo no reporta voces en español todavía. En iPad: <b>Ajustes → Accesibilidad → Contenido leído → Voces → Español</b> y descarga una voz (por ejemplo, Paulina, de México).</p>` : ''}
          <p class="small muted" style="text-align:center;margin:6px 0 0">¿No se oye? Sube el volumen y quita el modo silencio; en iPad usa Safari o Chrome.</p>
          <div class="row small" style="margin-top:8px;justify-content:center">
            <label class="row" style="gap:4px"><input type="checkbox" id="au" style="width:auto" ${auto ? 'checked' : ''}> Pasar sola a la siguiente</label>
            <label class="row" style="gap:4px"><input type="checkbox" id="ht" style="width:auto" ${hideText ? 'checked' : ''}> Ocultar texto</label>
          </div>
        </div>
        <div class="dv-r card">${slideHead(sl)}
          <div class="idea"><b>Idea clave</b> — ${esc(sl.idea)}</div>
          <div class="script" id="esc" style="${hideText ? 'filter:blur(6px);user-select:none' : ''}">${ss.map((x, i) => `<span class="snt" data-i="${i}">${renderScript(x)}</span>`).join(' ')}</div>
          <p class="small muted">Toca una frase para escucharla desde ahí. <span class="kbd">Espacio</span> reproduce o pausa; <span class="kbd">←</span> <span class="kbd">→</span> cambian de diapositiva.</p>
        </div></div>`;
      mark();
      document.getElementById('pl').onclick = toggle;
      document.getElementById('ep').onclick = () => go(n - 1);
      document.getElementById('en').onclick = () => go(n + 1);
      document.getElementById('er').onclick = () => { k = 0; if (playing) { play(true); } else mark(); };
      document.getElementById('rt').onchange = e => { st.ttsRate = +e.target.value; save(); if (playing) play(); };
      const vc = document.getElementById('vc'); if (vc) vc.onchange = e => { st.voice = e.target.value; save(); if (playing) play(); };
      document.getElementById('au').onchange = e => auto = e.target.checked;
      document.getElementById('ht').onchange = e => { hideText = e.target.checked; document.getElementById('esc').style.cssText = hideText ? 'filter:blur(6px);user-select:none' : ''; };
      app.querySelectorAll('.snt').forEach(el => el.onclick = () => { k = +el.dataset.i; playing = true; play(true); setBtn(); });
    };
    const mark = () => { app.querySelectorAll('.snt').forEach(el => el.classList.toggle('on', +el.dataset.i === k && playing)); const on = app.querySelector('.snt.on'); if (on && !hideText) on.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
    const setBtn = () => { const b = document.getElementById('pl'); if (b) b.textContent = playing ? '❚❚ Pausa' : '▶ Reproducir'; };
    const play = gesture => {
      const my = ++sess; const busy = speechSynthesis.speaking || speechSynthesis.pending; if (busy) speechSynthesis.cancel();
      const ss = sents(S[n - 1]);
      if (k >= ss.length) {
        if (auto && n < N) { setTimeout(() => { if (my === sess && playing) { n++; k = 0; history.replaceState(null, '', '#/escuchar/' + n); draw(); play(); } }, 900); }
        else { playing = false; k = 0; setBtn(); mark(); if (n === N) toast('Fin de la presentación'); }
        return;
      }
      const txt = plain(ss[k]); if (!txt) { k++; play(); return; }
      const u = new SpeechSynthesisUtterance(txt); u.lang = 'es-MX'; u.rate = rateV(); const v = pickVoice(); if (v) u.voice = v;
      u.onend = () => { if (my !== sess || !playing) return; k++; play(); };
      u.onerror = e => { if (my !== sess) return; if (e.error !== 'interrupted' && e.error !== 'canceled') { playing = false; setBtn(); toast('No se pudo reproducir la voz (' + e.error + ').'); } };
      mark();
      // En iPad/iPhone la voz solo arranca si speak() ocurre en el mismo toque: sin esperas cuando hay toque
      if (gesture || !busy) { speechSynthesis.resume(); speechSynthesis.speak(u); }
      else setTimeout(() => { if (my === sess) { speechSynthesis.resume(); speechSynthesis.speak(u); } }, 120);
    };
    const toggle = () => { playing = !playing; if (playing) { logActivity(); play(true); } else { sess++; speechSynthesis.cancel(); } setBtn(); mark(); };
    const go = m => { if (m < 1 || m > N) return; n = m; k = 0; history.replaceState(null, '', '#/escuchar/' + n); draw(); if (playing) { play(true); } };
    const off = onKey(e => { if (e.key === ' ') { e.preventDefault(); toggle(); } if (e.key === 'ArrowRight') go(n + 1); if (e.key === 'ArrowLeft') go(n - 1); });
    speechSynthesis.onvoiceschanged = () => { if (!playing) draw(); };
    cleanup = () => { off(); sess++; playing = false; speechSynthesis.cancel(); speechSynthesis.onvoiceschanged = null; };
    draw();
  }


  /* ---------- POR PUNTOS (aprendizaje por partes acumulativas) ---------- */
  let pSize = 'frase', pTab = 'aprender';
  function puntosDe(sl, size) {
    let ss = sl.text.split(/(?<=[.?!])\s+(?=\S)/).map(x => x.trim()).filter(x => plain(x));
    const wc = x => plain(x).split(/\s+/).length;
    // une frases muy cortas con la siguiente
    const out = [];
    ss.forEach(x => { if (out.length && wc(out[out.length - 1]) < 7) out[out.length - 1] += ' ' + x; else out.push(x); });
    if (out.length > 1 && wc(out[out.length - 1]) < 6) { const last = out.pop(); out[out.length - 1] += ' ' + last; }
    if (size !== 'pedazo') return out;
    const g = []; out.forEach(x => { if (g.length && wc(g[g.length - 1]) + wc(x) <= 40) g[g.length - 1] += ' ' + x; else g.push(x); });
    return g;
  }
  const etiqueta = x => { const w = plain(x).split(/\s+/); return w.slice(0, 5).join(' ') + (w.length > 5 ? '…' : ''); };
  const iniciales = x => plain(x).split(/\s+/).map(w => { const m = w.match(/^([«"(¿¡]*)(.)(.*?)([».,;:!?")]*)$/); return m ? m[1] + m[2] + '·'.repeat(Math.min(3, m[3].length ? 1 : 0)) + m[4] : w; }).join(' ');
  function puntos(n) {
    const sl = S[n - 1]; const P = puntosDe(sl, pSize); const M = P.length;
    st.chunks = st.chunks || {}; const key = n + ':' + pSize;
    let idx = Math.min(st.chunks[key] || 0, M); let phase = idx >= M ? 'fin' : 'leer'; let shown = false; let cue = false; let blindChain = false;
    const say = (txt, btn) => {
      if (!('speechSynthesis' in window)) { toast('Tu navegador no puede leer en voz alta.'); return; }
      speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(plain(txt)); u.lang = 'es-MX'; u.rate = +(st.ttsRate || 1); const v = pickVoice(); if (v) u.voice = v;
      speechSynthesis.resume(); speechSynthesis.speak(u);
    };
    const setIdx = v => { idx = v; st.chunks[key] = Math.max(st.chunks[key] || 0, Math.min(v, M)); save(); };
    const draw = () => {
      const tabs = `<div class="levels" style="margin-bottom:12px">
        <button data-pt="aprender" class="${pTab === 'aprender' ? 'on' : ''}">Aprender por partes</button>
        <button data-pt="esquema" class="${pTab === 'esquema' ? 'on' : ''}">Esquema de puntos</button>
        <span style="width:14px"></span>
        <button data-ps="frase" class="${pSize === 'frase' ? 'on' : ''}">Frase a frase</button>
        <button data-ps="pedazo" class="${pSize === 'pedazo' ? 'on' : ''}">Pedazos (2–3 frases)</button></div>`;
      const list = `<ol class="plist">${P.map((x, i) => `<li class="${i < idx || phase === 'fin' ? 'ok' : i === idx ? 'cur' : ''}" data-j="${i}"><span>${i < idx || phase === 'fin' ? '✓' : i + 1}</span>${esc(etiqueta(x))}</li>`).join('')}</ol>
        <div class="bar" style="margin-top:8px"><i style="width:${(phase === 'fin' ? M : idx) / M * 100}%"></i></div>
        <p class="small muted" style="margin-bottom:0">${phase === 'fin' ? M : idx} de ${M} partes encadenadas</p>`;
      let main = '';
      if (pTab === 'esquema') {
        main = `<div class="card"><h3>Recita la diapositiva siguiendo solo estos puntos</h3>
          <div class="idea"><b>Idea clave</b> — ${esc(sl.idea)}</div>
          <ol class="esq">${P.map(x => `<li>${esc(etiqueta(x))}</li>`).join('')}</ol>
          <p class="small muted">Cada punto es el arranque de una parte. Úsalo como tus notas de orador: di cada parte completa a partir de sus primeras palabras.</p>
          ${shown ? `<div class="script">${P.map((x, i) => `<p><b class="muted">${i + 1}.</b> ${renderScript(x)}</p>`).join('')}</div>${rateButtons()}` : `<button class="btn pri" id="pmain">Mostrar el guion completo <span class="kbd" style="color:inherit;margin-left:6px">Espacio</span></button>`}</div>`;
      } else if (phase === 'fin') {
        main = `<div class="card" style="text-align:center"><h2>¡Diapositiva ${n} completa por partes!</h2>
          <p>Ya puedes decir las ${M} partes seguidas. Ahora pruébala entera, sin pistas.</p>
          <div class="row" style="justify-content:center">
            <a class="btn pri" href="#/recitar/${n}">Recitar con micrófono</a>
            <a class="btn" href="#/diapositivas/${n}" id="psolo">Solo diapositiva</a>
            ${n > 1 ? `<a class="btn" href="#/ensayo/${n - 1}-${n}">Unir con la anterior (${n - 1}–${n})</a>` : ''}
            ${n < N ? `<a class="btn" href="#/puntos/${n + 1}">Siguiente diapositiva →</a>` : ''}
            <button class="btn ghost" id="preset">Empezar de nuevo</button></div></div>`;
      } else {
        const x = P[idx]; const head = (t, step) => `<div class="row"><span class="pill">Parte ${idx + 1} de ${M}</span><span class="pill ok">Paso ${step} de ${idx ? 3 : 2}</span></div><h3 style="margin-top:10px">${t}</h3>`;
        if (phase === 'leer') main = `<div class="card">${head('Lee la parte en voz alta dos o tres veces', 1)}
          <div class="script" style="font-size:1.3rem">${renderScript(x)}</div>
          <div class="row" style="margin-top:14px"><button class="btn" id="psay">🔊 Escuchar</button><span class="spacer"></span><button class="btn pri" id="pmain">Ya, ahora sin mirar → <span class="kbd" style="color:inherit;margin-left:6px">Espacio</span></button></div></div>`;
        if (phase === 'solo') main = `<div class="card">${head('Dila sin mirar', 2)}
          ${shown ? `<div class="script" style="font-size:1.2rem">${renderScript(x)}</div>
            <p class="small muted">¿Te salió completa? No importa si cambiaste una palabra; importa la idea y las cifras.</p>
            <div class="row"><button class="btn" data-r="0">✗ No me salió</button><button class="btn" data-r="1">≈ Casi</button><button class="btn pri" data-r="2">✓ Me salió</button></div>`
          : `<p class="script muted">${cue ? esc(iniciales(x)) : 'Empieza con: «' + esc(etiqueta(x)) + '»'}</p>
            <div class="row"><button class="btn" id="pcue">${cue ? 'Quitar iniciales' : 'Pista: iniciales'}</button><span class="spacer"></span><button class="btn pri" id="pmain">Revisar <span class="kbd" style="color:inherit;margin-left:6px">Espacio</span></button></div>`}</div>`;
        if (phase === 'cadena') main = `<div class="card">${head(`Encadena: di las partes 1 a ${idx + 1} seguidas`, 3)}
          ${shown ? `<div class="script">${P.slice(0, idx + 1).map((y, i) => `<p><b class="muted">${i + 1}.</b> ${renderScript(y)}</p>`).join('')}</div>
            <div class="row"><button class="btn" data-r="0">✗ Me perdí</button><button class="btn" data-r="1">≈ Con tropiezos</button><button class="btn pri" data-r="2">✓ Fluido</button></div>`
          : `${blindChain ? '<p class="script muted">Sin pistas: desde el inicio de la diapositiva.</p>' : `<ol class="esq">${P.slice(0, idx + 1).map(y => `<li>${esc(etiqueta(y))}</li>`).join('')}</ol>`}
            <div class="row"><label class="small row" style="gap:4px"><input type="checkbox" id="pblind" style="width:auto" ${blindChain ? 'checked' : ''}> Sin pistas</label><span class="spacer"></span><button class="btn pri" id="pmain">Revisar <span class="kbd" style="color:inherit;margin-left:6px">Espacio</span></button></div>`}</div>`;
      }
      app.innerHTML = `${slideNav('puntos', n)}
        <div class="card" style="padding-bottom:12px">${slideHead(sl)}
          <p class="small muted" style="margin:.5em 0 0">Aprende la diapositiva parte por parte: lees una parte, la dices sin mirar y la encadenas con las anteriores. Al final la dices completa.</p></div>
        ${tabs}
        <div class="dv pv">
          <div class="dv-l">${slideImg(n)}<div class="card" style="margin-top:12px">${list}</div></div>
          <div>${main}</div></div>
        ${methodLinks(n, 'puntos')}`;
      bind();
    };
    const primary = () => {
      if (pTab === 'esquema') { if (!shown) { shown = true; draw(); } return; }
      if (phase === 'leer') { phase = 'solo'; shown = false; cue = false; draw(); }
      else if ((phase === 'solo' || phase === 'cadena') && !shown) { shown = true; draw(); }
    };
    const judge = r => {
      logActivity();
      if (phase === 'solo') {
        if (r === 0) { phase = 'leer'; }
        else if (r === 1) { shown = false; cue = true; }
        else if (idx === 0) { setIdx(1); phase = M > 1 ? 'leer' : 'fin'; }
        else { phase = 'cadena'; blindChain = false; }
      } else if (phase === 'cadena') {
        if (r === 0) { phase = 'solo'; cue = true; }
        else if (r === 1) { blindChain = false; }
        else { setIdx(idx + 1); phase = idx >= M ? 'fin' : 'leer'; if (phase === 'fin') { rate('s:' + n, 2); st.studied[n] = true; save(); } }
      }
      shown = false; draw();
    };
    const bind = () => {
      bindSlideNav('puntos', n);
      app.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { pTab = b.dataset.pt; shown = false; draw(); });
      app.querySelectorAll('[data-ps]').forEach(b => b.onclick = () => { pSize = b.dataset.ps; puntos(n); });
      app.querySelectorAll('.plist li').forEach(li => li.onclick = () => { if (pTab !== 'aprender') return; idx = +li.dataset.j; phase = 'leer'; shown = false; draw(); });
      app.querySelectorAll('[data-r]').forEach(b => b.onclick = () => judge(+b.dataset.r));
      const pm = document.getElementById('pmain'); if (pm) pm.onclick = primary;
      const ps = document.getElementById('psay'); if (ps) ps.onclick = () => say(P[idx]);
      const pc = document.getElementById('pcue'); if (pc) pc.onclick = () => { cue = !cue; draw(); };
      const pb = document.getElementById('pblind'); if (pb) pb.onchange = e => { blindChain = e.target.checked; draw(); };
      const pr = document.getElementById('preset'); if (pr) pr.onclick = () => { st.chunks[key] = 0; save(); idx = 0; phase = 'leer'; draw(); };
      const pso = document.getElementById('psolo'); if (pso) pso.onclick = () => { dMode = 'solo'; };
      if (pTab === 'esquema' && shown) bindRate(q => { rate('s:' + n, q); toast('Repaso programado'); shown = false; draw(); });
      const prev = cleanup; const off = onKey(e => {
        if (e.key === ' ') { e.preventDefault(); primary(); }
        if (shown && pTab === 'aprender' && /^[1-3]$/.test(e.key)) judge(+e.key - 1);
      });
      cleanup = () => { prev && prev(); off(); speechSynthesis.cancel(); };
    };
    draw();
  }


  /* ---------- AUTOCOMPLETAR (lectura verificada por voz + recuerdo que se rellena solo) ---------- */
  let aSize = 'pedazo', aGoal = 5, aInput = (window.SpeechRecognition || window.webkitSpeechRecognition) ? 'voz' : 'texto';
  function matchHits(refN, said, prefix) {
    const sn = said.split(/\s+/).map(norm).filter(Boolean); const R = refN.length, H = sn.length;
    const eq = (a, b) => a && b && (a === b || (prefix && b.length >= 3 && a.startsWith(b)));
    const dp = Array.from({ length: R + 1 }, () => new Uint16Array(H + 1));
    for (let i = R - 1; i >= 0; i--) for (let j = H - 1; j >= 0; j--) dp[i][j] = eq(refN[i], sn[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const hit = new Array(R).fill(false); let i = 0, j = 0;
    while (i < R && j < H) { if (eq(refN[i], sn[j])) { hit[i] = true; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
    refN.forEach((w, k) => { if (!w) hit[k] = true; });
    return hit;
  }
  function autocompleta(n) {
    const sl = S[n - 1];
    const parts = aSize === 'diapo' ? [sl.text] : puntosDe(sl, aSize);
    const M = parts.length; const key = n + ':' + aSize;
    st.auto = st.auto || {}; const A = st.auto[key] = st.auto[key] || { part: 0, reads: {}, done: {} };
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let pi = Math.min(A.part, M - 1); let phase = (A.reads[pi] || 0) >= aGoal ? 'auto' : 'leer';
    let words, refN, hint, voiceHit, listening = false, rec = null, carry = '', lastT = '', resetting = false, cool = false, finished = false;
    const loadPart = () => { words = plain(parts[pi]).split(/\s+/).filter(Boolean); refN = words.map(norm); hint = new Array(words.length).fill(false); voiceHit = new Array(words.length).fill(false); finished = false; };
    loadPart();
    const reads = () => A.reads[pi] || 0;
    const resetHearing = () => { const ta = document.getElementById('atype'); if (ta) ta.value = ''; carry = ''; lastT = ''; voiceHit = new Array(words.length).fill(false); if (rec && listening) { resetting = true; try { rec.abort(); } catch (e) {} } };
    const textHTML = () => {
      if (phase === 'leer') return words.map((w, k) => `<span class="${voiceHit[k] ? 'aw-ok' : ''}">${esc(w)}</span>`).join(' ');
      return words.map((w, k) => voiceHit[k] ? `<span class="aw-ok">${esc(w)}</span>` : hint[k] ? `<span class="aw-hint">${esc(w)}</span>` : `<span class="aw-blank" style="width:${Math.max(1.4, w.length * .55)}em"></span>`).join(' ');
    };
    const pct = () => { const c = words.filter((_, k) => voiceHit[k] || (phase === 'auto' && hint[k])).length; return Math.round(c / words.length * 100); };
    const paint = () => {
      const t = document.getElementById('atext'); if (t) t.innerHTML = textHTML();
      const b = document.getElementById('abar'); if (b) b.style.width = pct() + '%';
      const l = document.getElementById('apct'); if (l) l.textContent = pct() + ' %';
    };
    const listHTML = () => `<ol class="plist">${parts.map((x, i) => { const r = A.reads[i] || 0; const d = A.done[i]; return `<li class="${d ? 'ok' : i === pi ? 'cur' : ''}" data-j="${i}"><span>${d ? '✓' : i + 1}</span><span style="all:unset;flex:1">${esc(etiqueta(x))}</span><small class="muted">${d ? 'lista' : Math.min(r, aGoal) + '/' + aGoal}</small></li>`; }).join('')}</ol>`;
    const draw = () => {
      const r = reads(); const allDone = parts.every((_, i) => A.done[i]);
      let main;
      if (finished) {
        main = `<div class="card" style="text-align:center"><h2>¡Parte ${pi + 1} completa!</h2><p>La dijiste de memoria${hint.some(Boolean) ? ` (con ${hint.filter(Boolean).length} pista${hint.filter(Boolean).length === 1 ? '' : 's'})` : ' sin pistas'}.</p>
          <div class="row" style="justify-content:center">${pi < M - 1 ? '<button class="btn pri" id="anext">Siguiente parte →</button>' : ''}<button class="btn" id="aagain">Repetir esta parte de memoria</button></div>
          ${allDone ? `<div class="idea" style="text-align:left;margin-top:14px"><b>¡Diapositiva completa!</b> Ahora pruébala entera: elige «Toda la diapositiva» arriba o ve a <a href="#/recitar/${n}">Recitar</a>.${n < N ? ` <a href="#/autocompleta/${n + 1}">Siguiente diapositiva →</a>` : ''}</div>` : ''}</div>`;
      } else if (phase === 'leer') {
        main = `<div class="card"><div class="row"><span class="pill">Parte ${pi + 1} de ${M}</span><span class="pill ok">Paso 1 · Lectura</span><span class="spacer"></span><span class="dots">${Array.from({ length: aGoal }, (_, k) => `<i class="${k < r ? 'on' : ''}"></i>`).join('')}</span></div>
          <h3 style="margin-top:10px">${aInput === 'texto' ? 'Léela y escríbela' : 'Lee la parte en voz alta'} (${Math.min(r, aGoal)} de ${aGoal} lecturas)</h3>
          <p class="small muted">${aInput === 'texto' ? 'Léela en voz alta y escríbela a la vez. Al terminar de escribirla completa, cuenta una lectura y el cuadro se limpia para la siguiente.' : SR ? 'El micrófono marca en verde lo que vas leyendo. Cada vez que completas la lectura, cuenta una y empieza la siguiente.' : 'Tu navegador no tiene reconocimiento de voz: lee en voz alta y pulsa «+1 lectura» cada vez, o usa el modo escrito.'}</p>
          <div class="script" id="atext" style="font-size:1.3rem">${textHTML()}</div>
          ${aInput === 'texto' ? `<textarea id="atype" class="atype" placeholder="Escríbela aquí mientras la lees…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>` : ''}
          <div class="bar" style="margin-top:12px"><i id="abar" style="width:${pct()}%"></i></div>
          <div class="row" style="margin-top:12px">${SR && aInput === 'voz' ? `<button class="mic ${listening ? 'rec' : ''}" id="amic" aria-label="Micrófono">${listening ? '■' : '🎙'}</button><span class="small muted">${listening ? 'Escuchando…' : 'Toca el micrófono para empezar'}</span>` : ''}
            <span class="spacer"></span><button class="btn" id="aplus">+1 lectura</button><button class="btn" id="askip">Ir a autocompletar →</button></div></div>`;
      } else {
        main = `<div class="card"><div class="row"><span class="pill">Parte ${pi + 1} de ${M}</span><span class="pill ok">Paso 2 · Autocompletar</span><span class="spacer"></span><b id="apct">${pct()} %</b></div>
          <h3 style="margin-top:10px">${aInput === 'texto' ? 'Escríbela de memoria: el texto se completa conforme escribes' : 'Dila de memoria: el texto se completa conforme lo dices'}</h3>
          <p class="small muted">${aInput === 'texto' ? 'Escribe la parte de memoria. Cada palabra se completa sola en su lugar en cuanto escribes sus primeras 3 letras (las cortas, completas). Si te atoras, pide la siguiente palabra (sale en amarillo).' : SR ? 'Habla con el micrófono encendido. Las palabras aparecen en verde al decirlas; si te atoras, pide la siguiente palabra (sale en amarillo).' : 'Sin reconocimiento de voz: usa el modo escrito o dila en voz alta y usa «Siguiente palabra» para revisar.'}</p>
          <div class="script" id="atext" style="font-size:1.25rem;line-height:2.1">${textHTML()}</div>
          ${aInput === 'texto' ? `<textarea id="atype" class="atype" placeholder="Escríbela de memoria: con las primeras 3 letras de cada palabra basta…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>` : ''}
          <div class="bar" style="margin-top:12px"><i id="abar" style="width:${pct()}%"></i></div>
          <div class="row" style="margin-top:12px">${SR && aInput === 'voz' ? `<button class="mic ${listening ? 'rec' : ''}" id="amic" aria-label="Micrófono">${listening ? '■' : '🎙'}</button>` : ''}
            <button class="btn" id="ahint">Siguiente palabra <span class="kbd">${aInput === 'texto' ? 'Enter' : 'H'}</span></button><button class="btn" id="aretry">↺ Reintentar</button>
            <span class="spacer"></span><button class="btn" id="aback">← Leer otra vez</button><button class="btn" id="ashow">Mostrar todo</button></div></div>`;
      }
      app.innerHTML = `${slideNav('autocompleta', n)}
        <div class="card" style="padding-bottom:12px">${slideHead(sl)}
          <p class="small muted" style="margin:.5em 0 0">Primero lees cada parte ${aGoal} veces (${aInput === 'texto' ? 'escribiéndola' : 'el micrófono las cuenta'}). Después el texto se oculta y se va completando solo mientras lo ${aInput === 'texto' ? 'escribes' : 'dices'} de memoria.</p></div>
        <div class="levels" style="margin-bottom:12px">
          ${[['frase', 'Frase a frase'], ['pedazo', 'Pedazos (2–3 frases)'], ['diapo', 'Toda la diapositiva']].map(o => `<button data-as="${o[0]}" class="${aSize === o[0] ? 'on' : ''}">${o[1]}</button>`).join('')}
          <span style="width:14px"></span><button data-ai="voz" class="${aInput === 'voz' ? 'on' : ''}">🎙 Voz</button><button data-ai="texto" class="${aInput === 'texto' ? 'on' : ''}">⌨️ Escrito</button>
          <span style="width:14px"></span>${[3, 5, 7].map(g => `<button data-ag="${g}" class="${aGoal === g ? 'on' : ''}">${g} lecturas</button>`).join('')}</div>
        <div class="dv pv"><div class="dv-l">${slideImg(n)}<div class="card" style="margin-top:12px">${listHTML()}</div></div><div>${main}</div></div>
        ${!SR ? '<p class="small muted">Para que el micrófono cuente tus lecturas, usa Chrome o Edge en computadora o Android. En iPad funciona en Safari si tienes Siri y el dictado activados.</p>' : ''}
        ${methodLinks(n, 'autocompleta')}`;
      bind();
    };
    const countRead = () => {
      A.reads[pi] = reads() + 1; logActivity(); save();
      if (reads() >= aGoal) { toast('¡' + aGoal + ' lecturas! Ahora de memoria.'); phase = 'auto'; }
      else toast('Lectura ' + reads() + ' de ' + aGoal + ' ✓');
      resetHearing(); draw();
    };
    const completePart = () => {
      finished = true; A.done[pi] = true; if (pi < M - 1) A.part = pi + 1; save(); logActivity();
      if (parts.every((_, i) => A.done[i])) { rate('s:' + n, hint.filter(Boolean).length <= words.length * 0.1 ? 2 : 1); st.studied[n] = true; save(); }
      stopRec(); draw();
    };
    const process = t => {
      if (finished) return;
      lastT = t; const hit = matchHits(refN, carry + ' ' + t, aInput === 'texto' && phase === 'auto');
      if (phase === 'auto') hit.forEach((h, k) => { if (h) voiceHit[k] = true; }); else voiceHit = hit;
      paint();
      const p = pct();
      if (phase === 'leer' && p >= (aInput === 'texto' ? 100 : 75) && !cool) { cool = true; setTimeout(() => cool = false, 1500); countRead(); }
      else if (phase === 'auto' && p >= 90) completePart();
    };
    const startRec = () => {
      rec = new SR(); rec.lang = 'es-MX'; rec.continuous = true; rec.interimResults = true;
      rec.onresult = e => process(Array.from(e.results).map(r => r[0].transcript).join(' '));
      rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast('Permite el micrófono para usar esta función.'); stopRec(); draw(); } };
      rec.onend = () => { if (!resetting) carry += ' ' + lastT; lastT = ''; resetting = false; if (listening) try { rec.start(); } catch (e) {} };
      try { rec.start(); listening = true; } catch (e) { toast('No se pudo iniciar el micrófono.'); }
    };
    const stopRec = () => { listening = false; if (rec) { try { rec.abort(); } catch (e) {} rec = null; } };
    const toPart = j => { stopRec(); pi = j; A.part = j; save(); loadPart(); phase = reads() >= aGoal ? 'auto' : 'leer'; carry = ''; draw(); };
    const bind = () => {
      bindSlideNav('autocompleta', n);
      app.querySelectorAll('[data-as]').forEach(b => b.onclick = () => { stopRec(); aSize = b.dataset.as; autocompleta(n); });
      app.querySelectorAll('[data-ai]').forEach(b => b.onclick = () => { stopRec(); aInput = b.dataset.ai; autocompleta(n); });
      const ta = document.getElementById('atype');
      if (ta) { ta.oninput = () => { carry = ''; process(ta.value); }; ta.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (phase === 'auto' && !finished) giveHint(); } }; if (!finished) setTimeout(() => ta.focus({ preventScroll: true }), 30); }
      app.querySelectorAll('[data-ag]').forEach(b => b.onclick = () => { stopRec(); aGoal = +b.dataset.ag; autocompleta(n); });
      app.querySelectorAll('.plist li').forEach(li => li.onclick = () => toPart(+li.dataset.j));
      const $ = id => document.getElementById(id);
      if ($('amic')) $('amic').onclick = () => { if (listening) stopRec(); else { carry = ''; startRec(); } draw(); };
      if ($('aplus')) $('aplus').onclick = countRead;
      if ($('askip')) $('askip').onclick = () => { phase = 'auto'; resetHearing(); draw(); };
      if ($('ahint')) $('ahint').onclick = giveHint;
      if ($('aretry')) $('aretry').onclick = () => { hint.fill(false); resetHearing(); draw(); };
      if ($('aback')) $('aback').onclick = () => { phase = 'leer'; A.reads[pi] = Math.max(0, aGoal - 2); save(); resetHearing(); draw(); };
      if ($('ashow')) $('ashow').onclick = () => { words.forEach((_, k) => { if (!voiceHit[k]) hint[k] = true; }); paint(); };
      if ($('anext')) $('anext').onclick = () => { toPart(pi + 1); if (SR && aInput === 'voz') { startRec(); draw(); } };
      if ($('aagain')) $('aagain').onclick = () => { finished = false; phase = 'auto'; hint.fill(false); voiceHit.fill(false); carry = ''; draw(); };
      const prev = cleanup; const off = onKey(e => { if (e.key.toLowerCase() === 'h' && phase === 'auto' && !finished) giveHint(); });
      cleanup = () => { prev && prev(); off(); stopRec(); };
    };
    const giveHint = () => { const k = words.findIndex((_, i) => !voiceHit[i] && !hint[i]); if (k >= 0) { hint[k] = true; paint(); if (pct() >= 90) completePart(); } };
    draw();
  }


  /* =====================================================================
     JUEGO POR NIVELES: un nivel por diapositiva
     Lectura guiada (3 lecturas) → preguntas generadas del guion → vidas
     ===================================================================== */
  st.game = st.game || { lv: {}, xp: 0, best: 0 };
  if (st.sound === undefined) st.sound = true;
  const READS = 3, LIVES = 3;
  const STOPW = new Set(('el la los las de del y o u en un una unos unas que se con por para a al es su sus lo como mas más pero esta este estos estas esto son ser hay muy ya no si sí le les me mi nos ese esa eso esos esas entre sobre sin tambien también donde cuando porque cada todo todos toda todas parte otra otro otros otras puede pueden tiene tienen desde hasta hacia segun según cual cuál cuales quien quién mismo misma aun aún solo sólo bien asi así antes despues después luego ahora aqui aquí alli allí cómo qué fue era han ha he hemos sea sean sido ni e tan tanto mientras durante tras ante contra bajo mediante cuya cuyo nuestro nuestra nuestros nuestras').split(' '));
  const splitW = w => { const m = w.match(/^([«"(¿¡]*)(.*?)([».,;:!?")]*)$/); return m ? [m[1], m[2] || w, m[3]] : ['', w, '']; };
  const isNumTok = c => /\d/.test(c);
  const isCand = c => { const nc = norm(c); return nc && (isNumTok(c) || (nc.length >= 6 && !STOPW.has(c.toLowerCase()))); };
  const partsOf = sl => puntosDe(sl, 'frase').map(p => plain(p)).filter(Boolean);
  // banco global de palabras clave para distractores
  const POOL = (() => { const nums = new Set(), words = new Set(), caps = new Set();
    S.forEach(sl => plain(sl.text).split(/\s+/).forEach(w => { const c = splitW(w)[1]; if (!isCand(c)) return; if (isNumTok(c)) nums.add(c); else if (/^[A-ZÁÉÍÓÚÑ0-9-]{2,}$/.test(c)) caps.add(c); else words.add(c.toLowerCase()); }));
    return { nums: [...nums], words: [...words], caps: [...caps] }; })();
  function distractors(correct, k) {
    const nc = norm(correct); const isNum = isNumTok(correct); const isCaps = /^[A-ZÁÉÍÓÚÑ0-9-]{2,}$/.test(correct) && !isNum;
    let pool = isNum ? POOL.nums : isCaps ? POOL.caps.concat(POOL.words) : POOL.words;
    pool = pool.filter(w => norm(w) !== nc && !norm(w).startsWith(nc) && !nc.startsWith(norm(w)));
    if (!isNum) { const L = correct.length; pool = shuffle(pool).sort((a, b) => Math.abs(a.length - L) - Math.abs(b.length - L)).slice(0, 12); }
    let out = shuffle(pool).slice(0, k);
    if (isNum) { // completar con variaciones numéricas plausibles
      const base = parseFloat(correct.replace(',', '.')); let t = 0;
      while (out.length < k && t++ < 50 && !isNaN(base)) { const f = [0.5, 0.8, 1.2, 1.5, 2, 10][Math.floor(Math.random() * 6)]; let v = String(Math.round(base * f * (correct.includes('.') ? 10 : 1)) / (correct.includes('.') ? 10 : 1)); if (norm(v) !== nc && !out.includes(v)) out.push(v); }
    }
    const cap = /^[A-ZÁÉÍÓÚÑ]/.test(correct) && !isCaps;
    return out.map(w => (cap && !/^[A-Z0-9-]{2,}$/.test(w)) ? w[0].toUpperCase() + w.slice(1) : (!cap && !/^[A-Z0-9-]{2,}$/.test(w) ? w.toLowerCase() : w));
  }
  function clozeOf(part, avoid) { // elige una palabra clave de la frase
    const ws = part.split(/\s+/); const idx = ws.map((w, i) => isCand(splitW(w)[1]) ? i : -1).filter(i => i >= 0 && !(avoid || []).includes(i));
    if (!idx.length) return null;
    const nums = idx.filter(i => isNumTok(ws[i])); const i = (nums.length && Math.random() < 0.6) ? nums[Math.floor(Math.random() * nums.length)] : idx[Math.floor(Math.random() * idx.length)];
    const [pre, core, post] = splitW(ws[i]);
    const before = ws.slice(0, i).join(' ') + (i ? ' ' : '') + pre, after = post + (i < ws.length - 1 ? ' ' : '') + ws.slice(i + 1).join(' ');
    return { core, before, after, i };
  }
  const trunc = (t, n) => { const w = t.split(/\s+/); return w.length > n ? w.slice(0, n).join(' ') + '…' : t; };
  const hl = (part, core) => esc(part).replace(new RegExp('(^|[^\\wáéíóúñ])(' + core.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?=[^\\wáéíóúñ]|$)', 'i'), '$1<mark>$2</mark>');

  // ---- generadores de preguntas ----
  function qCloze(n, part) {
    const c = clozeOf(part); if (!c) return null; const d = distractors(c.core, 3); if (d.length < 2) return null;
    const opts = shuffle([c.core, ...d]);
    return { t: 'mc', tag: isNumTok(c.core) ? 'Cifra' : 'Completa la frase', n, q: `<p class="gq-s">${esc(c.before)}<span class="gblank">?</span>${esc(c.after)}</p>`, opts, a: opts.indexOf(c.core), ex: hl(part, c.core) };
  }
  function qType(n, part) {
    const c = clozeOf(part); if (!c) return null;
    return { t: 'type', tag: 'Escribe la palabra', n, q: `<p class="gq-s">${esc(c.before)}<span class="gblank">${esc(c.core[0])}${'_'.repeat(Math.max(2, c.core.length - 1))}</span>${esc(c.after)}</p>`, a: c.core, ex: hl(part, c.core) };
  }
  function qTF(n, part) {
    const c = clozeOf(part); if (!c) return null; const truth = Math.random() < 0.5;
    let shown = part, fake = null;
    if (!truth) { const d = distractors(c.core, 1)[0]; if (!d) return null; fake = d; shown = c.before + d + c.after; }
    return { t: 'mc', tag: '¿Así dice tu guion?', n, q: `<p class="gq-s">«${esc(shown)}»</p>`, opts: ['Sí, así lo digo', 'No, algo cambió'], a: truth ? 0 : 1, ex: truth ? esc(part) : `Decía «${esc(fake)}», pero tu guion dice: ${hl(part, c.core)}` };
  }
  function qNext(n, parts) {
    if (parts.length < 3) return null; const i = Math.floor(Math.random() * (parts.length - 1));
    const others = shuffle(S.filter(x => x.n !== n).flatMap(x => partsOf(x))).slice(0, 2);
    const correct = parts[i + 1]; const opts = shuffle([correct, ...others].map(x => trunc(x, 16)));
    return { t: 'mc', tag: '¿Qué dices después?', n, q: `<p class="gq-s">«${esc(trunc(parts[i], 30))}»</p><p class="small muted">¿Cuál es tu siguiente frase?</p>`, opts, a: opts.indexOf(trunc(correct, 16)), ex: esc(correct), long: true };
  }
  function qOpen(n, parts) {
    const cand = [n - 1, n + 1, n - 2, n + 2].filter(m => m >= 1 && m <= N).slice(0, 2).map(m => partsOf(S[m - 1])[0]);
    const correct = trunc(parts[0], 16); const opts = shuffle([correct, ...cand.map(x => trunc(x, 16))]);
    return { t: 'mc', tag: 'Arranque', n, q: `<p class="gq-s">¿Con qué frase <b>empiezas</b> esta diapositiva?</p>`, opts, a: opts.indexOf(correct), ex: esc(parts[0]), long: true };
  }
  function qIdea(n) {
    const others = shuffle(S.filter(x => x.n !== n)).slice(0, 2).map(x => x.idea);
    const opts = shuffle([S[n - 1].idea, ...others]);
    return { t: 'mc', tag: 'Idea clave', n, q: `<p class="gq-s">¿Cuál es la <b>idea clave</b> de esta diapositiva?</p>`, opts, a: opts.indexOf(S[n - 1].idea), ex: esc(S[n - 1].idea), long: true };
  }
  function qNextSlide(n) {
    if (n >= N) return null; const others = shuffle(S.filter(x => x.n !== n + 1 && x.n !== n)).slice(0, 2).map(x => x.title);
    const opts = shuffle([S[n].title, ...others]);
    return { t: 'mc', tag: 'Transición', n, q: `<p class="gq-s">Terminas esta diapositiva. ¿Qué diapositiva <b>sigue</b>?</p>`, opts, a: opts.indexOf(S[n].title), ex: `${n + 1}. ${esc(S[n].title)} — empiezas con: «${esc(trunc(partsOf(S[n])[0], 20))}»` };
  }
  function qOrder(n, parts) {
    if (parts.length < 3) return null; const L = Math.min(4, parts.length); const s0 = Math.floor(Math.random() * (parts.length - L + 1));
    const seq = parts.slice(s0, s0 + L);
    return { t: 'order', tag: 'Jefe del nivel: ordena', n, q: `<p class="gq-s">Toca las frases <b>en el orden</b> en que las dices${s0 ? '' : ' (desde el inicio de la diapositiva)'}.</p>`, seq, ex: seq.map((x, i) => `<b>${i + 1}.</b> ${esc(x)}`).join('<br>') };
  }
  function levelQuestions(n) {
    const sl = S[n - 1]; const parts = partsOf(sl); const qs = [];
    const push = q => { if (q) qs.push(q); };
    push(qOpen(n, parts));
    const sh = shuffle(parts.map((p, i) => i));
    sh.slice(0, 3).forEach(i => push(qCloze(n, parts[i])));
    push(qTF(n, parts[sh[3 % sh.length]]));
    push(qNext(n, parts));
    push(qType(n, parts[sh[4 % sh.length]]));
    push(qIdea(n));
    push(qCloze(n, parts[sh[5 % sh.length]]));
    push(qNextSlide(n));
    const order = qOrder(n, parts);
    const mixed = [qs[0], ...shuffle(qs.slice(1))]; if (order) mixed.push(order);
    return mixed;
  }
  function randomQuestion(n) {
    const parts = partsOf(S[n - 1]); const p = parts[Math.floor(Math.random() * parts.length)];
    const g = [() => qCloze(n, p), () => qCloze(n, p), () => qTF(n, p), () => qNext(n, parts), () => qType(n, p), () => qIdea(n), () => qOpen(n, parts), () => qNextSlide(n)];
    for (let t = 0; t < 10; t++) { const q = g[Math.floor(Math.random() * g.length)](); if (q) return q; }
    return qIdea(n);
  }

  // ---- efectos ----
  let AC = null;
  function beep(ok) {
    if (!st.sound) return;
    try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); const t0 = AC.currentTime;
      (ok ? [[660, 0], [880, 0.09]] : [[180, 0], [140, 0.12]]).forEach(([f, d]) => { const o = AC.createOscillator(), g = AC.createGain(); o.type = ok ? 'sine' : 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(ok ? 0.18 : 0.08, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.16); o.connect(g).connect(AC.destination); o.start(t0 + d); o.stop(t0 + d + 0.2); });
    } catch (e) {}
  }
  function confetti() {
    const box = document.createElement('div'); box.className = 'confetti';
    const cols = ['#0f5c6e', '#2f7d4f', '#e8b45a', '#b33a3a', '#7fcbdb', '#6fcf97'];
    for (let i = 0; i < 80; i++) { const s = document.createElement('i'); s.style.left = Math.random() * 100 + '%'; s.style.background = cols[i % cols.length]; s.style.animationDelay = Math.random() * 0.6 + 's'; s.style.animationDuration = 1.8 + Math.random() * 1.4 + 's'; box.appendChild(s); }
    document.body.appendChild(box); setTimeout(() => box.remove(), 3600);
  }
  const hearts = l => Array.from({ length: LIVES }, (_, i) => `<span class="heart ${i < l ? '' : 'lost'}">${i < l ? '❤️' : '🤍'}</span>`).join('');
  const stars = k => '★'.repeat(k) + '<span class="muted">' + '★'.repeat(3 - k) + '</span>';
  const lvState = n => st.game.lv[n] || { stars: 0, done: false };
  const nextLevel = () => (S.find(s => !lvState(s.n).done) || S[0]).n;

  // ---- MAPA ----
  function gameMap() {
    const done = S.filter(s => lvState(s.n).done).length; const tot = S.reduce((a, s) => a + lvState(s.n).stars, 0); const nx = nextLevel();
    app.innerHTML = `
    <div class="ghero card">
      <div><h1 style="margin:0">Aprende tu guion jugando</h1>
        <p class="muted" style="margin:.3em 0 0">Un nivel por diapositiva: lees ${READS} veces y luego respondes preguntas con ${LIVES} vidas. Si fallas, pierdes una; si te quedas sin vidas, vuelves a leer.</p></div>
      <div class="gstats"><div><b>${done}</b><span>de ${N} niveles</span></div><div><b>${tot}</b><span>estrellas</span></div><div><b>${st.game.xp}</b><span>XP</span></div></div>
      <div class="row" style="gap:10px;margin-top:4px">
        <a class="btn pri gbig" href="#/nivel/${nx}">${done ? '▶ Continuar' : '▶ Empezar'}: nivel ${nx}</a>
        <a class="btn gbig" href="#/relampago">⚡ Repaso relámpago${st.game.best ? ` · récord ${st.game.best}` : ''}</a>
        <button class="btn" id="snd">${st.sound ? '🔊 Sonido' : '🔇 Sin sonido'}</button></div>
    </div>
    <div class="gmap">${S.map(s => { const L = lvState(s.n); return `<a class="gnode ${L.done ? 'done' : ''} ${s.n === nx ? 'next' : ''}" href="#/nivel/${s.n}" title="${esc(s.title)}">
        <span class="gnum">${s.n}</span><span class="gstars">${stars(L.stars)}</span><span class="gtitle">${esc(trunc(s.title, 7))}</span></a>`; }).join('')}</div>
    <p class="small muted" style="text-align:center">¿Quieres los métodos anteriores (palacio de la memoria, ensayo cronometrado, autocompletar…)? Están en <a href="#/herramientas">Herramientas</a>.</p>`;
    document.getElementById('snd').onclick = () => { st.sound = !st.sound; save(); gameMap(); };
  }

  // ---- NIVEL ----
  function gameLevel(n, retry) {
    const sl = S[n - 1];
    let read = retry ? READS - 1 : 0; // al reintentar: una lectura con huecos
    let lives = LIVES, qs = [], qi = 0, combo = 0, xpGain = 0, total = 0, answered = false, ordPos = 0;
    const toks = tokens(sl.text); const wIdx = toks.map((t, i) => t.t === 'w' ? i : -1).filter(i => i >= 0);
    const order = shuffle(wIdx, rng(n * 11 + 5)); const rank = {}; order.forEach((i, k) => rank[i] = k);
    const nWords = wIdx.length;
    const shell = (inner, top) => {
      app.innerHTML = `<div class="gtop"><a class="btn sm" href="#/">✕ Mapa</a><b class="gtt">Nivel ${n} · ${esc(sl.title)}</b><span class="spacer"></span>${top || ''}</div>
      <div class="glay"><div class="gslide">${slideImg(n)}<p class="small muted" style="margin:.4em 0 0;text-align:center">Toca la diapositiva para verla en grande · ${sl.start}–${sl.end}</p></div><div class="gmain">${inner}</div></div>`;
    };
    // fase de lectura
    const readHTML = () => {
      const frac = [0, 0.3, 0.6][read];
      const cut = Math.round(nWords * frac);
      return toks.map((t, i) => t.t === 'cue' ? `<span class="cue">${esc(t.s)}</span>` : t.t === 'sp' ? ' ' : rank[i] < cut ? esc(t.pre) + `<span class="w-hid fl" data-w="${esc(t.core)}" style="min-width:${Math.max(1.2, t.core.length * .55)}em">${esc(t.core[0])}</span>` + esc(t.post) : esc(t.pre + t.core + t.post)).join('');
    };
    const drawRead = () => {
      const labels = ['Lectura completa', 'Con algunos huecos', 'Con muchos huecos'];
      const minS = Math.max(6, Math.round(nWords * (read === 0 ? 0.3 : 0.25)));
      shell(`<div class="card gcard">
        <div class="row"><span class="pill">Fase 1 · Leer</span><span class="dots">${Array.from({ length: READS }, (_, k) => `<i class="${k < read ? 'on' : ''}"></i>`).join('')}</span><span class="spacer"></span><span class="small muted">Lectura ${read + 1} de ${READS}: ${labels[read]}</span></div>
        <div class="idea" style="margin-top:12px"><b>Idea clave</b> — ${esc(sl.idea)}</div>
        <p class="small muted">${read === 0 ? 'Léela en voz alta mirando la diapositiva.' : 'Léela en voz alta completando de memoria. Toca una palabra solo si no te sale.'}</p>
        <div class="script">${readHTML()}</div>
        <div class="row" style="margin-top:14px">${read === 0 ? '<button class="btn" id="gtts">🔊 Escuchar</button>' : ''}<span class="spacer"></span>
          <button class="btn pri gbig gprog" id="gread" disabled><i id="gfill"></i><span>${read < READS - 1 ? 'Ya la leí →' : '¡A jugar! →'}</span></button></div></div>`,
        `<span class="small muted">${nWords} palabras</span>`);
      document.querySelectorAll('.w-hid').forEach(el => el.onclick = () => { el.className = 'w-rev'; el.textContent = el.dataset.w; el.style.minWidth = ''; });
      const tt = document.getElementById('gtts'); if (tt) tt.onclick = e => speak(sl.text, e.target);
      const btn = document.getElementById('gread'); const fill = document.getElementById('gfill'); const t0 = Date.now();
      const tick = setInterval(() => { const p = Math.min(1, (Date.now() - t0) / 1000 / minS); if (fill) fill.style.width = p * 100 + '%'; if (p >= 1) { btn.disabled = false; clearInterval(tick); } }, 100);
      btn.onclick = () => { clearInterval(tick); speechSynthesis.cancel(); read++; if (read >= READS) startGame(); else drawRead(); };
      const prev = cleanup; cleanup = () => { clearInterval(tick); prev && prev(); };
    };
    // fase de juego
    const startGame = () => { qs = levelQuestions(n); total = qs.length; qi = 0; drawQ(); };
    const top = () => `<span class="gcombo">${combo >= 3 ? '🔥 ×' + combo : ''}</span><span class="ghearts">${hearts(lives)}</span>`;
    const drawQ = () => {
      answered = false; ordPos = 0; const q = qs[qi];
      let body = '';
      if (q.t === 'mc') body = `<div class="gopts ${q.long ? 'long' : ''}">${q.opts.map((o, i) => `<button class="gopt" data-i="${i}"${window.__guionDebug && i === q.a ? ' data-ok="1"' : ''}><span class="kbd">${i + 1}</span> ${esc(o)}</button>`).join('')}</div>`;
      if (q.t === 'type') body = `<div class="row"><input type="text" id="gin"${window.__guionDebug ? ` data-ans="${esc(q.a)}"` : ''} placeholder="Escribe la palabra que falta" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" style="flex:1;font-size:1.1rem"><button class="btn pri" id="gok">Comprobar</button></div>`;
      if (q.t === 'order') { q.sh = q.sh || shuffle(q.seq.map((x, i) => i)); body = `<div class="gopts long" id="gord">${q.sh.map(i => `<button class="gopt" data-o="${i}">${esc(trunc(q.seq[i], 14))}</button>`).join('')}</div>`; }
      shell(`<div class="gprogbar"><i style="width:${qi / total * 100}%"></i></div>
        <div class="card gcard gin-anim"><span class="pill">${esc(q.tag)}</span>${q.q}${body}<div id="gfb"></div></div>`, top());
      if (q.t === 'mc') document.querySelectorAll('.gopt').forEach(b => b.onclick = () => answer(+b.dataset.i === q.a, b));
      if (q.t === 'type') { const inp = document.getElementById('gin'); inp.focus(); const go = () => { if (!inp.value.trim()) return; const a = norm(inp.value), r = norm(q.a); answer(a === r || (r.length >= 6 && lev(a, r) <= 1), inp); }; document.getElementById('gok').onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (!answered) go(); else cont(); } }; }
      if (q.t === 'order') document.querySelectorAll('#gord .gopt').forEach(b => b.onclick = () => {
        if (answered) return; const i = +b.dataset.o;
        if (i === ordPos) { b.classList.add('ok'); b.disabled = true; b.insertAdjacentHTML('afterbegin', `<b>${ordPos + 1}.</b> `); ordPos++; beep(true); if (ordPos === q.seq.length) answer(true, null); }
        else { b.classList.add('shake'); setTimeout(() => b.classList.remove('shake'), 400); answer(false, null, true); }
      });
    };
    const answer = (ok, el, soft) => {
      const q = qs[qi];
      if (ok) {
        answered = true; combo++; const g = 10 * (1 + Math.floor(combo / 3)); xpGain += g; st.game.xp += g; save(); beep(true);
        if (el) el.classList.add('ok'); document.querySelectorAll('.gopt').forEach(b => b.disabled = true);
        document.getElementById('gfb').innerHTML = `<div class="gfb ok"><b>¡Correcto! +${g} XP</b>${q.t === 'order' ? '' : `<div class="small">${q.ex}</div>`}<button class="btn pri" id="gnext">Continuar <span class="kbd" style="color:inherit">Enter</span></button></div>`;
        document.getElementById('gnext').onclick = cont;
        setTimeout(() => { if (answered && qs[qi] === q && document.getElementById('gnext')) cont(); }, q.t === 'mc' && !q.long ? 1400 : 2600);
      } else {
        combo = 0; lives--; beep(false);
        const h = document.querySelector('.ghearts'); if (h) { h.innerHTML = hearts(lives); h.classList.add('shake'); }
        if (soft && lives > 0) { toast('Esa no va ahí · −1 vida'); return; } // en ordenar sigues intentando
        answered = true; if (el) el.classList.add('bad');
        if (q.t === 'mc') document.querySelectorAll('.gopt').forEach(b => { b.disabled = true; if (+b.dataset.i === q.a) b.classList.add('ok'); });
        if (lives <= 0) { setTimeout(gameOver, 900); document.getElementById('gfb').innerHTML = `<div class="gfb bad"><b>Sin vidas…</b><div class="small">${q.ex}</div></div>`; return; }
        qs.push(Object.assign({}, q, { sh: null })); total = qs.length; // vuelve a salir al final
        document.getElementById('gfb').innerHTML = `<div class="gfb bad"><b>−1 vida.</b> ${q.t === 'type' ? `Era «${esc(q.a)}». ` : ''}Así dice tu guion:<div class="small" style="margin-top:4px">${q.ex}</div><button class="btn pri" id="gnext">Entendido, sigo <span class="kbd" style="color:inherit">Enter</span></button></div>`;
        document.getElementById('gnext').onclick = cont;
      }
    };
    const cont = () => { if (!answered) return; qi++; if (qi >= qs.length) win(); else drawQ(); };
    const gameOver = () => {
      shell(`<div class="card gcard" style="text-align:center"><div style="font-size:3rem">💔</div><h2>Te quedaste sin vidas</h2>
        <p>No pasa nada: así se aprende. Vuelve a leer la diapositiva (una lectura con huecos) e inténtalo otra vez.</p>
        <div class="row" style="justify-content:center"><button class="btn pri gbig" id="gretry">↺ Releer y reintentar</button><a class="btn" href="#/">Mapa</a></div></div>`, hearts(0));
      document.getElementById('gretry').onclick = () => gameLevel(n, true);
    };
    const win = () => {
      const k = lives; const L = lvState(n); st.game.lv[n] = { stars: Math.max(L.stars, k), done: true }; st.studied[n] = true;
      st.game.xp += 20 * k; save(); rate('s:' + n, k >= 2 ? 2 : 1); confetti(); beep(true);
      shell(`<div class="card gcard" style="text-align:center"><div class="gbigstars">${stars(k)}</div><h2>¡Nivel ${n} superado!</h2>
        <p>${k === 3 ? '¡Perfecto, sin perder vidas!' : k === 2 ? 'Muy bien, casi perfecto.' : 'Lo lograste. Repítelo más tarde para ganar más estrellas.'} Ganaste <b>${xpGain + 20 * k} XP</b>.</p>
        <p class="small muted">Antes de seguir, di la diapositiva completa en voz alta mirando solo la imagen.</p>
        <div class="row" style="justify-content:center">${n < N ? `<a class="btn pri gbig" href="#/nivel/${n + 1}">Siguiente nivel: ${n + 1} →</a>` : '<a class="btn pri gbig" href="#/relampago">⚡ Repaso relámpago</a>'}
          <button class="btn" id="gagain">Repetir nivel</button><a class="btn" href="#/">Mapa</a></div></div>`, hearts(k));
      document.getElementById('gagain').onclick = () => gameLevel(n, true);
    };
    const off = onKey(e => {
      if (e.key === 'Enter' && answered) { e.preventDefault(); cont(); return; }
      const q = qs[qi]; if (!answered && q && q.t === 'mc' && /^[1-4]$/.test(e.key)) { const b = document.querySelector(`.gopt[data-i="${+e.key - 1}"]`); if (b) b.click(); }
    });
    cleanup = () => { off(); speechSynthesis.cancel(); };
    drawRead();
  }
  function lev(a, b) { const m = a.length, n2 = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n2; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n2; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n2]; }

  // ---- REPASO RELÁMPAGO ----
  function relampago() {
    const pool = S.filter(s => g2lv(s.n).done >= 3).map(s => s.n); const src = pool.length ? pool : S.map(s => s.n);
    let lives = LIVES, score = 0, combo = 0, q = null, answered = false;
    const draw = () => {
      answered = false; const n = src[Math.floor(Math.random() * src.length)]; q = randomQuestion(n); if (q.t === 'order') q = qIdea(n);
      const body = q.t === 'mc' ? `<div class="gopts ${q.long ? 'long' : ''}">${q.opts.map((o, i) => `<button class="gopt" data-i="${i}"><span class="kbd">${i + 1}</span> ${esc(o)}</button>`).join('')}</div>`
        : `<div class="row"><input type="text" id="gin" placeholder="Escribe la palabra que falta" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" style="flex:1;font-size:1.1rem"><button class="btn pri" id="gok">Comprobar</button></div>`;
      app.innerHTML = `<div class="gtop"><a class="btn sm" href="#/">✕ Mapa</a><b class="gtt">⚡ Repaso relámpago · ${pool.length ? 'niveles superados' : 'todas las diapositivas'}</b><span class="spacer"></span><span class="gcombo">${combo >= 3 ? '🔥 ×' + combo : ''}</span><b>${score} pts</b><span class="ghearts">${hearts(lives)}</span></div>
        <div class="glay"><div class="gslide">${slideImg(n)}<p class="small muted" style="text-align:center;margin:.4em 0 0">Diapositiva ${n} · ${esc(S[n - 1].title)}</p></div>
        <div class="gmain"><div class="card gcard gin-anim"><span class="pill">${esc(q.tag)}</span>${q.q}${body}<div id="gfb"></div></div></div></div>`;
      if (q.t === 'mc') document.querySelectorAll('.gopt').forEach(b => b.onclick = () => ans(+b.dataset.i === q.a, b));
      else { const inp = document.getElementById('gin'); inp.focus(); const go = () => { if (!inp.value.trim()) return; const a = norm(inp.value), r = norm(q.a); ans(a === r || (r.length >= 6 && lev(a, r) <= 1), inp); }; document.getElementById('gok').onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (!answered) go(); else next(); } }; }
    };
    const ans = (ok, el) => {
      answered = true; document.querySelectorAll('.gopt').forEach(b => { b.disabled = true; if (q.t === 'mc' && +b.dataset.i === q.a) b.classList.add('ok'); });
      if (ok) { combo++; const g = 10 * (1 + Math.floor(combo / 3)); score += g; st.game.xp += g; save(); beep(true); if (el) el.classList.add('ok');
        document.getElementById('gfb').innerHTML = `<div class="gfb ok"><b>¡Bien! +${g}</b></div>`; setTimeout(() => { if (answered) next(); }, 900); }
      else { combo = 0; lives--; beep(false); if (el) el.classList.add('bad'); const h = document.querySelector('.ghearts'); h.innerHTML = hearts(lives); h.classList.add('shake');
        document.getElementById('gfb').innerHTML = `<div class="gfb bad"><b>−1 vida.</b> ${q.t === 'type' ? `Era «${esc(q.a)}». ` : ''}<div class="small">${q.ex}</div><button class="btn pri" id="gnext">${lives > 0 ? 'Sigo' : 'Ver resultado'} <span class="kbd" style="color:inherit">Enter</span></button></div>`;
        document.getElementById('gnext').onclick = next; }
    };
    const next = () => { if (!answered) return; if (lives <= 0) return over(); draw(); };
    const over = () => {
      const rec = score > (st.game.best || 0); if (rec) { st.game.best = score; save(); confetti(); }
      app.innerHTML = `<div class="card gcard" style="text-align:center;max-width:560px;margin:30px auto"><div style="font-size:3rem">${rec ? '🏆' : '⚡'}</div><h2>${score} puntos</h2><p>${rec ? '¡Nuevo récord!' : 'Récord: ' + st.game.best}</p>
        <div class="row" style="justify-content:center"><button class="btn pri gbig" id="gre">Otra vez</button><a class="btn" href="#/">Mapa</a></div></div>`;
      document.getElementById('gre').onclick = relampago;
    };
    const off = onKey(e => { if (e.key === 'Enter' && answered) { e.preventDefault(); next(); } if (!answered && q && q.t === 'mc' && /^[1-4]$/.test(e.key)) { const b = document.querySelector(`.gopt[data-i="${+e.key - 1}"]`); if (b) b.click(); } });
    cleanup = () => off();
    draw();
  }


  /* =====================================================================
     JUEGO v2 · Escalera de 7 retos por diapositiva
     ===================================================================== */
  st.g2 = st.g2 || { lv: {}, xp: 0 };
  const STG = [
    { k: 'leer', e: '👀', name: 'Explora', desc: 'Lee frase por frase en voz alta', c1: '#4f8cff', c2: '#7b5cff', lives: 0 },
    { k: 'orden', e: '🔀', name: 'Ordena', desc: 'Pon las frases en el orden de tu guion', c1: '#9b5cff', c2: '#ff5ca8', lives: 3 },
    { k: 'arma', e: '🧩', name: 'Arma la frase', desc: 'Reconstruye frases palabra por palabra', c1: '#ff7a3d', c2: '#ffc93d', lives: 3 },
    { k: 'h25', e: '🎯', name: 'Huecos 25 %', desc: 'Llena los huecos con el banco de palabras', c1: '#16b364', c2: '#14b8a6', lives: 3, frac: 0.25 },
    { k: 'h50', e: '🔥', name: 'Huecos 50 %', desc: 'La mitad oculta, y el banco trae trampas', c1: '#06b6d4', c2: '#3b6cf6', lives: 3, frac: 0.5 },
    { k: 'l60', e: '⚡', name: 'Primera letra', desc: 'Teclea la inicial de cada palabra oculta', c1: '#ec4899', c2: '#f43f5e', lives: 3, frac: 0.6 },
    { k: 'jefe', e: '👑', name: 'Jefe final', desc: 'Todo oculto: el guion completo, letra por letra', c1: '#f59e0b', c2: '#dc2626', lives: 5, frac: 1 },
  ];
  const g2lv = n => st.g2.lv[n] || (st.g2.lv[n] = { done: 0, stars: [] });
  const g2next = () => (S.find(s => g2lv(s.n).done < STG.length) || S[0]).n;
  const grad = s => `linear-gradient(135deg,${s.c1},${s.c2})`;
  const hearts2 = (l, m) => Array.from({ length: m }, (_, i) => `<span class="heart ${i < l ? '' : 'lost'}">${i < l ? '❤️' : '🤍'}</span>`).join('');
  const starsFor = (lives, max) => max === 0 ? 3 : lives >= max ? 3 : lives >= Math.ceil(max / 2) ? 2 : 1;
  const wordsOf = sl => plain(sl.text).split(/\s+/).filter(Boolean).map(raw => { const [pre, core, post] = splitW(raw); return { raw, pre, core, post, n: norm(core) }; });
  const TILE_COLORS = ['#4f8cff', '#9b5cff', '#ff5ca8', '#ff7a3d', '#16b364', '#06b6d4', '#f59e0b', '#ec4899'];

  /* ---------- MAPA ---------- */
  function g2Map() {
    const nx = g2next(); const doneLv = S.filter(s => g2lv(s.n).done >= STG.length).length;
    const totStars = S.reduce((a, s) => a + g2lv(s.n).stars.reduce((x, y) => x + (y || 0), 0), 0);
    app.innerHTML = `
    <div class="g2hero">
      <div class="g2hero-t"><h1>Domina tu guion</h1>
        <p>Cada diapositiva es un nivel con 7 retos que suben de dificultad: lees, ordenas, armas frases, llenas huecos y al final dices el guion completo letra por letra. ¡Cuida tus vidas!</p>
        <div class="row" style="gap:10px"><a class="g2btn big" href="#/nivel/${nx}">▶ ${doneLv || g2lv(nx).done ? 'Continuar' : 'Empezar'} · nivel ${nx}</a><a class="g2btn ghost" href="#/relampago">⚡ Relámpago</a><button class="g2btn ghost" id="snd">${st.sound ? '🔊' : '🔇'}</button></div></div>
      <div class="g2stats"><div><b>${doneLv}</b><span>niveles</span></div><div><b>${totStars}</b><span>⭐</span></div><div><b>${st.g2.xp}</b><span>XP</span></div></div>
    </div>
    <div class="g2map">${S.map(s => { const L = g2lv(s.n); const p = L.done / STG.length; const hue = (s.n * 37) % 360;
      return `<a class="g2node ${L.done >= STG.length ? 'done' : ''} ${s.n === nx ? 'next' : ''}" href="#/nivel/${s.n}" style="--hue:${hue}">
        <span class="g2ring" style="background:conic-gradient(hsl(${hue} 85% 55%) ${p * 360}deg, rgba(0,0,0,.08) 0)"><span class="g2num">${L.done >= STG.length ? '✓' : s.n}</span></span>
        <span class="g2nt">${esc(trunc(s.title, 6))}</span><span class="g2np">${L.done}/${STG.length} retos</span></a>`; }).join('')}</div>
    <p class="small muted" style="text-align:center">Los métodos anteriores siguen en <a href="#/herramientas">Herramientas</a>.</p>`;
    document.getElementById('snd').onclick = () => { st.sound = !st.sound; save(); g2Map(); };
  }

  /* ---------- NIVEL (hub de retos) ---------- */
  function g2Level(n, autoStage) {
    const sl = S[n - 1]; const L = g2lv(n);
    if (autoStage !== undefined) return g2Stage(n, autoStage);
    window.scrollTo(0, 0);
    const cur = Math.min(L.done, STG.length - 1);
    app.innerHTML = `<div class="g2top" style="background:${grad(STG[cur])}"><a class="g2btn ghost sm" href="#/">✕ Mapa</a><b>Nivel ${n}</b><span class="g2tt">${esc(sl.title)}</span><span class="spacer"></span><span>${L.done}/${STG.length}</span></div>
    <div class="g2lay"><div class="g2slide">${slideImg(n)}<div class="idea" style="margin-top:10px"><b>Idea clave</b> — ${esc(sl.idea)}</div></div>
    <div><div class="g2stages">${STG.map((g, i) => { const lock = i > L.done; const st3 = L.stars[i] || 0;
      return `<button class="g2stage ${lock ? 'lock' : ''} ${i === L.done ? 'cur' : ''}" data-s="${i}" ${lock ? 'disabled' : ''} style="background:${lock ? '' : grad(g)}">
        <span class="g2se">${lock ? '🔒' : g.e}</span><span class="g2sn"><b>${i + 1}. ${g.name}</b><small>${g.desc}</small></span><span class="g2ss">${'★'.repeat(st3)}<span>${'★'.repeat(3 - st3)}</span></span></button>`; }).join('')}</div>
      <div class="row" style="margin-top:14px;gap:10px">${L.done < STG.length ? `<button class="g2btn big" id="go" style="background:${grad(STG[cur])}">▶ Reto ${cur + 1}: ${STG[cur].name}</button>` : `<span class="pill ok">¡Nivel dominado!</span>${n < N ? `<a class="g2btn big" href="#/nivel/${n + 1}">Nivel ${n + 1} →</a>` : ''}`}</div></div></div>`;
    app.querySelectorAll('.g2stage:not([disabled])').forEach(b => b.onclick = () => g2Stage(n, +b.dataset.s));
    const go = document.getElementById('go'); if (go) go.onclick = () => g2Stage(n, cur);
    cleanup = onKey(e => { if (e.key === 'Enter' && go) { e.preventDefault(); go.click(); } });
  }

  /* ---------- RETO ---------- */
  function g2Stage(n, si) {
    if (cleanup) { try { cleanup(); } catch (e) {} cleanup = null; }
    window.scrollTo(0, 0);
    const sl = S[n - 1]; const G = STG[si]; const W = wordsOf(sl); const P = partsOf(sl);
    let lives = G.lives, combo = 0, xp = 0, t0 = Date.now(), timer = null, over = false;
    const offs = [];
    const frame = (inner, sub) => {
      app.innerHTML = `<div class="g2top" style="background:${grad(G)}">
        <button class="g2btn ghost sm" id="back">← Nivel ${n}</button><span class="g2emoji">${G.e}</span><b>${G.name}</b><span class="g2tt">${esc(sub || G.desc)}</span><span class="spacer"></span>
        <span class="g2combo" id="cmb">${combo >= 3 ? '🔥×' + combo : ''}</span><span class="g2time" id="tm">0:00</span>${G.lives ? `<span class="ghearts" id="hr">${hearts2(lives, G.lives)}</span>` : ''}</div>
        <div class="g2path">${STG.map((g, i) => `<i class="${i < si ? 'ok' : i === si ? 'cur' : ''}" style="${i <= si ? 'background:' + grad(g) : ''}">${g.e}</i>`).join('')}</div>
        <div class="g2lay"><div class="g2slide">${slideImg(n)}</div><div class="g2main" id="gm">${inner}</div></div>`;
      document.getElementById('back').onclick = () => { stop(); g2Level(n); };
    };
    const tickTime = () => { const el = document.getElementById('tm'); if (el) el.textContent = fmt((Date.now() - t0) / 1000); };
    const stop = () => { clearInterval(timer); offs.forEach(f => f()); offs.length = 0; speechSynthesis.cancel(); };
    cleanup = stop;
    const good = (pts) => { combo++; const g = (pts || 5) * (1 + Math.floor(combo / 4)); xp += g; beep(true); const c = document.getElementById('cmb'); if (c) { c.textContent = combo >= 3 ? '🔥×' + combo : ''; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); } return g; };
    const bad = () => {
      combo = 0; lives--; beep(false); const c = document.getElementById('cmb'); if (c) c.textContent = '';
      const h = document.getElementById('hr'); if (h) { h.innerHTML = hearts2(lives, G.lives); h.classList.remove('shake'); void h.offsetWidth; h.classList.add('shake'); }
      const gm = document.getElementById('gm'); if (gm) { gm.classList.remove('flashbad'); void gm.offsetWidth; gm.classList.add('flashbad'); }
      if (lives <= 0) { over = true; setTimeout(fail, 650); }
    };
    const win = () => {
      over = true; stop(); const secs = Math.round((Date.now() - t0) / 1000); const k = starsFor(lives, G.lives);
      const L = g2lv(n); L.stars[si] = Math.max(L.stars[si] || 0, k); L.done = Math.max(L.done, si + 1);
      const bonus = 20 + 10 * Math.max(0, lives); st.g2.xp += xp + bonus; logActivity();
      if (si === STG.length - 1) { rate('s:' + n, k >= 2 ? 2 : 1); st.studied[n] = true; }
      save(); confetti(); beep(true); setTimeout(() => beep(true), 160);
      const last = si === STG.length - 1;
      app.querySelector('#gm').innerHTML = `<div class="g2end" style="background:${grad(G)}"><div class="g2big">${last ? '🏆' : G.e}</div>
        <h2>${last ? `¡Nivel ${n} dominado!` : '¡Reto superado!'}</h2><div class="g2bigstars">${'★'.repeat(k)}<span>${'★'.repeat(3 - k)}</span></div>
        <p>+${xp + bonus} XP · ${fmt(secs)}${G.lives ? ` · ${lives} vida${lives === 1 ? '' : 's'} restante${lives === 1 ? '' : 's'}` : ''}</p>
        ${last ? '<p class="small">Ahora di la diapositiva completa en voz alta, mirando solo la imagen.</p>' : ''}
        <div class="row" style="justify-content:center;gap:10px">
          ${last ? (n < N ? `<a class="g2btn big white" href="#/nivel/${n + 1}">Nivel ${n + 1} →</a>` : `<a class="g2btn big white" href="#/">Mapa</a>`) : `<button class="g2btn big white" id="nx">Siguiente: ${STG[si + 1].e} ${STG[si + 1].name} →</button>`}
          <button class="g2btn ghost" id="rp">↺ Repetir</button></div></div>`;
      const nx = document.getElementById('nx'); if (nx) { nx.onclick = () => g2Stage(n, si + 1); nx.focus(); }
      document.getElementById('rp').onclick = () => g2Stage(n, si);
      cleanup = onKey(e => { if (e.key === 'Enter') { e.preventDefault(); if (nx) nx.click(); else location.hash = n < N ? '#/nivel/' + (n + 1) : '#/'; } });
    };
    const fail = () => {
      stop();
      app.querySelector('#gm').innerHTML = `<div class="g2end" style="background:linear-gradient(135deg,#475569,#1e293b)"><div class="g2big">💥</div><h2>¡Sin vidas!</h2>
        <p>Así se aprende: cada error te enseñó dónde estaba el hueco. Los huecos cambian en cada intento.</p>
        <div class="row" style="justify-content:center;gap:10px"><button class="g2btn big white" id="rt">↺ Reintentar</button>${si > 0 ? '<button class="g2btn ghost" id="rd">👀 Releer primero</button>' : ''}</div></div>`;
      document.getElementById('rt').onclick = () => g2Stage(n, si); document.getElementById('rt').focus();
      const rd = document.getElementById('rd'); if (rd) rd.onclick = () => g2Stage(n, 0);
      cleanup = onKey(e => { if (e.key === 'Enter') { e.preventDefault(); g2Stage(n, si); } });
    };
    const startTimer = () => { t0 = Date.now(); timer = setInterval(tickTime, 500); };
    const scrollAct = () => { const tx = document.getElementById('tx'); const a = tx && tx.querySelector('.g2blank.act'); if (!a) return; tx.scrollTo({ top: Math.max(0, a.offsetTop - tx.clientHeight / 3), behavior: 'smooth' }); };

    /* --- 1 · Explora: frase por frase --- */
    if (G.k === 'leer') {
      let i = 0;
      const draw = () => {
        frame(`<div class="g2card"><div class="g2read">${P.map((p, j) => `<p class="${j < i ? 'past' : j === i ? 'now' : 'fut'}">${j <= i ? esc(p) : ''}</p>`).join('')}</div>
          <div class="g2prog"><i style="width:${(i + 1) / P.length * 100}%;background:${grad(G)}"></i></div>
          <div class="row" style="margin-top:12px;gap:10px"><button class="g2btn ghost dark" id="say">🔊 Escuchar frase</button><span class="spacer"></span><span class="small muted">Frase ${i + 1} de ${P.length}</span>
          <button class="g2btn big" id="nx" style="background:${grad(G)}">${i < P.length - 1 ? 'Siguiente ▶' : '¡Listo! ▶'}</button></div>
          <p class="small muted" style="margin-bottom:0">Léela <b>en voz alta</b> mirando la diapositiva. <span class="kbd">Espacio</span> avanza.</p></div>`, `Frase ${i + 1} de ${P.length}`);
        const rd = app.querySelector('.g2read'), now = rd && rd.querySelector('.now'); if (now) rd.scrollTop = Math.max(0, now.offsetTop - rd.clientHeight / 3);
        document.getElementById('nx').onclick = adv; document.getElementById('say').onclick = () => { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(P[i]); u.lang = 'es-MX'; const v = pickVoice(); if (v) u.voice = v; speechSynthesis.speak(u); };
        tickTime();
      };
      const adv = () => { if (over) return; good(2); i++; if (i >= P.length) win(); else draw(); };
      offs.push(onKey(e => { if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); adv(); } }));
      startTimer(); draw(); return;
    }

    /* --- 2 · Ordena las frases --- */
    if (G.k === 'orden') {
      const seq = P.slice(0, 8); const sh = shuffle(seq.map((_, i) => i)); let pos = 0;
      frame(`<div class="g2card"><p class="g2q">Toca las frases <b>en el orden</b> en que las dices.</p>
        <div class="g2built" id="built"></div><div class="g2cards" id="cards">${sh.map((i, k) => `<button class="g2sent" data-i="${i}" style="--c:${TILE_COLORS[k % TILE_COLORS.length]}">${esc(trunc(seq[i], 13))}</button>`).join('')}</div></div>`);
      app.querySelectorAll('.g2sent').forEach(b => b.onclick = () => {
        if (over) return; const i = +b.dataset.i;
        if (i === pos) { good(8); b.remove(); document.getElementById('built').insertAdjacentHTML('beforeend', `<div class="g2ok" style="--c:${b.style.getPropertyValue('--c')}"><b>${pos + 1}</b> ${esc(seq[i])}</div>`); pos++; if (pos === seq.length) setTimeout(win, 400); }
        else { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); bad(); }
      });
      startTimer(); return;
    }

    /* --- 3 · Arma la frase --- */
    if (G.k === 'arma') {
      const pool = P.map((p, i) => ({ p, i, w: p.split(/\s+/).length })); const pick = shuffle(pool.filter(x => x.w >= 5)).slice(0, 3).sort((a, b) => a.i - b.i);
      const list = pick.length ? pick : pool.slice(0, 2); let k = 0;
      const drawS = () => {
        const words = list[k].p.split(/\s+/); const fixed = words.length > 13 ? words.length - 9 : 0; const rest = words.slice(fixed);
        const tiles = shuffle(rest.map((w, i) => ({ w, i }))); let pos = 0;
        frame(`<div class="g2card"><p class="g2q">Frase ${k + 1} de ${list.length}: toca las palabras en orden.</p>
          <div class="g2line" id="line">${fixed ? `<span class="g2fixed">${esc(words.slice(0, fixed).join(' '))}</span> ` : ''}<span class="g2caret">▍</span></div>
          <div class="g2tiles">${tiles.map((t, j) => `<button class="g2tile" data-i="${t.i}" style="--c:${TILE_COLORS[j % TILE_COLORS.length]}">${esc(t.w)}</button>`).join('')}</div></div>`, `Frase ${k + 1} de ${list.length}`);
        app.querySelectorAll('.g2tile').forEach(b => b.onclick = () => {
          if (over) return; const i = +b.dataset.i;
          if (norm(rest[i]) === norm(rest[pos]) || i === pos) { good(4); b.disabled = true; b.classList.add('used'); app.querySelector('.g2caret').insertAdjacentHTML('beforebegin', `<span class="g2w">${esc(rest[pos])}</span> `); pos++;
            if (pos === rest.length) { k++; setTimeout(() => { if (over) return; if (k >= list.length) win(); else drawS(); }, 550); } }
          else { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); bad(); }
        });
        tickTime();
      };
      startTimer(); drawS(); return;
    }

    /* --- 4/5 · Huecos con banco de palabras --- */
    if (G.k === 'h25' || G.k === 'h50') {
      const cand = W.map((w, i) => w.n.length >= 3 ? i : -1).filter(i => i >= 0);
      const hid = new Set(shuffle(cand).slice(0, Math.max(4, Math.round(W.length * G.frac))));
      const order = [...hid].sort((a, b) => a - b); let pos = 0;
      const AHEAD = 6, TRAPS = G.k === 'h50' ? 3 : 1;
      let tiles = [];
      const refill = () => {
        const need = order.slice(pos, pos + AHEAD).map(i => W[i].core);
        const have = tiles.filter(t => !t.used).map(t => norm(t.w));
        const add = need.filter(w => { const k = have.indexOf(norm(w)); if (k >= 0) { have.splice(k, 1); return false; } return true; });
        const traps = tiles.filter(t => !t.used && t.trap).length;
        const ex = []; for (let t = traps; t < TRAPS && pos + t < order.length; t++) { const d = distractors(W[order[Math.min(order.length - 1, pos + t)]].core, 1)[0]; const all = tiles.filter(x => !x.used).map(x => norm(x.w)).concat(ex.map(norm), need.map(norm)); if (d && !all.includes(norm(d))) ex.push(d); }
        tiles = tiles.filter(t => !t.used).concat(shuffle(add.map(w => ({ w, trap: false })).concat(ex.map(w => ({ w, trap: true })))));
        // si la palabra del hueco activo no está, agrégala
        if (pos < order.length && !tiles.some(t => norm(t.w) === W[order[pos]].n)) tiles.push({ w: W[order[pos]].core, trap: false });
        tiles = shuffle(tiles); drawBank();
      };
      const drawBank = () => {
        const bk = document.getElementById('bk'); if (!bk) return;
        bk.innerHTML = tiles.map((t, j) => `<button class="g2tile" data-j="${j}" style="--c:${TILE_COLORS[(j + pos) % TILE_COLORS.length]}">${esc(t.w)}</button>`).join('');
        bk.querySelectorAll('.g2tile').forEach(b => b.onclick = () => pickTile(+b.dataset.j, b));
      };
      const textHTML = () => W.map((w, i) => !hid.has(i) ? esc(w.raw) : (() => { const k = order.indexOf(i); const st2 = k < pos ? 'fill' : k === pos ? 'act' : '';
        return esc(w.pre) + `<span class="g2blank ${st2}"${window.__guionDebug && k === pos ? ` data-w="${esc(w.core)}"` : ''} style="min-width:${Math.max(2, w.core.length * .62)}em">${k < pos ? esc(w.core) : ''}</span>` + esc(w.post); })()).join(' ');
      frame(`<div class="g2card"><p class="g2q">Toca la palabra que va en el hueco que parpadea. <span class="small muted" id="cnt">0 / ${order.length}</span></p>
        <div class="g2text" id="tx">${textHTML()}</div><div class="g2prog"><i id="pg" style="width:0;background:${grad(G)}"></i></div>
        <div class="g2tiles bank" id="bk"></div></div>`);
      const scroll = () => scrollAct();
      const pickTile = (j, b) => {
        if (over) return; const want = W[order[pos]]; const t = tiles[j];
        if (norm(t.w) === want.n) { good(5); t.used = true; pos++; document.getElementById('tx').innerHTML = textHTML(); document.getElementById('pg').style.width = pos / order.length * 100 + '%'; document.getElementById('cnt').textContent = pos + ' / ' + order.length; scroll(); if (pos >= order.length) { setTimeout(win, 450); drawBank(); } else refill(); }
        else { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); bad(); }
      };
      refill();
      startTimer(); scroll(); return;
    }

    /* --- 6/7 · Primera letra --- */
    {
      const cand = W.map((w, i) => w.n ? i : -1).filter(i => i >= 0);
      const hid = new Set(G.frac >= 1 ? cand : shuffle(cand).slice(0, Math.round(cand.length * G.frac)));
      const order = [...hid].sort((a, b) => a - b); let pos = 0; const missed = new Set();
      const textHTML = () => W.map((w, i) => !hid.has(i) ? esc(w.raw) : (() => { const k = order.indexOf(i); const cls = k < pos ? (missed.has(i) ? 'miss' : 'fill') : k === pos ? 'act' : '';
        return esc(w.pre) + `<span class="g2blank ${cls}"${window.__guionDebug && k === pos ? ` data-w="${esc(w.core)}"` : ''} style="min-width:${Math.max(1.4, w.core.length * .58)}em">${k < pos ? esc(w.core) : ''}</span>` + esc(w.post); })()).join(' ');
      frame(`<div class="g2card"><p class="g2q">Di la palabra en tu mente y <b>teclea su primera letra</b>. Si aciertas, aparece completa.</p>
        <div class="g2text" id="tx">${textHTML()}</div><div class="g2prog"><i id="pg" style="width:0;background:${grad(G)}"></i></div>
        <div class="row" style="margin-top:12px;gap:10px"><input id="lk" class="g2key" type="text" inputmode="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="⌨️ Teclea aquí la inicial" aria-label="Primera letra">
        <span class="small muted" id="cnt">0 / ${order.length}</span></div>
        <p class="small muted" style="margin-bottom:0">Los números se teclean con su primer dígito. Los acentos no importan. Si fallas, la palabra se muestra en naranja y pierdes una vida.</p></div>`);
      const inp = document.getElementById('lk'); setTimeout(() => inp.focus(), 50);
      app.querySelector('.g2card').addEventListener('click', () => inp.focus());
      const scroll = scrollAct;
      const press = ch => {
        if (over || pos >= order.length) return; const c = norm(ch); if (!c) return; const w = W[order[pos]];
        if (c[0] === w.n[0]) good(3); else { missed.add(order[pos]); bad(); }
        pos++; document.getElementById('tx').innerHTML = textHTML(); document.getElementById('pg').style.width = pos / order.length * 100 + '%'; document.getElementById('cnt').textContent = pos + ' / ' + order.length; scroll();
        if (pos >= order.length && !over) setTimeout(win, 450);
      };
      inp.addEventListener('input', () => { const v = inp.value; inp.value = ''; for (const ch of v) press(ch); });
      startTimer(); scroll();
    }
  }

  window.__guionTest = { levelQuestions, randomQuestion };
  /* ---------- PLAN INTENSIVO ---------- */
  const BLOCKS = [[1, 6, 'Introducción, términos y visión por computadora'], [7, 12, 'Costo, antecedentes, problema, justificación y LGAC1'], [13, 18, 'Objetivos, alcance, hipótesis, marco y método'], [19, 25, 'Enfoque, instrumentos, cronograma, mapeo y cierre']];
  const blockTask = (id, b, mins) => ({ id, t: `Aprender el bloque ${b + 1}: diapositivas ${BLOCKS[b][0]}–${BLOCKS[b][1]}`, d: `${BLOCKS[b][2]}. Para cada diapositiva: <b>Diapositiva + guion</b> (léela en voz alta 2 veces) → <b>Pistas</b> hasta el nivel 6 → <b>Solo diapositiva</b>. Al final, ensaya el bloque completo con cronómetro.`, mins, block: b });
  const T = (id, h, t, d, mins, extra) => Object.assign({ id, h, t, d, mins }, extra || {});
  const BT = (id, h, b, mins) => T(id, h, `Aprender el bloque ${b + 1}: diapositivas ${BLOCKS[b][0]}–${BLOCKS[b][1]}`, `${BLOCKS[b][2]}. Para cada diapositiva: <b>Por puntos</b> (parte por parte, encadenando) → <b>Solo diapositiva</b>. Si una se resiste, usa <b>Pistas</b> o <b>Huecos</b>. Cierra ensayando el bloque con cronómetro.`, mins, { block: b });
  const PLAN = [
    { day: 'Hoy · martes 8 (noche)', note: 'Ya es tarde: lo más útil ahora es dormir bien para empezar mañana con la mente fresca. No estudies más hoy.', tasks: [] },
    { day: 'Miércoles 9 · todo el día', note: 'Mañana: aprender los 4 bloques. Tarde: unir, reforzar lo débil y ensayar. Noche: un ensayo a ciegas y dormir. Las pausas son parte del plan.', tasks: [
      T('w01', '8:00', 'Vista general: escucha la presentación completa', 'En <b>Escuchar</b>, reproduce las 25 diapositivas (15 min a 1×) mirando las imágenes. Así conoces el recorrido antes de memorizar el detalle.', 15, { links: [['escuchar/1', 'Escuchar']] }),
      BT('w02', '8:15', 0, 60),
      T('w03', '9:15', 'Pausa', 'Levántate, toma agua, no repases.', 10),
      BT('w04', '9:25', 1, 60),
      T('w05', '10:25', 'Repaso del día + ensayo de 1 a 12', 'Recupera lo de la mañana y ensaya la primera mitad (objetivo 8:05).', 20, { links: [['repaso', 'Repaso'], ['ensayo/1-12', 'Ensayar 1–12']] }),
      T('w06', '10:45', 'Pausa', '', 15),
      BT('w07', '11:00', 2, 60),
      BT('w08', '12:00', 3, 60),
      T('w09', '13:00', 'Comida y descanso', 'Sin repasar. Si puedes, una siesta corta (20 min): dormir después de estudiar ayuda a fijar lo aprendido.', 60),
      T('w10', '14:00', 'Repaso del día', 'Todo lo de la mañana vuelve a salir: califícate con honestidad.', 20, { links: [['repaso', 'Repaso del día']] }),
      T('w11', '14:20', 'Ensayo de 13 a 25, con diapositivas', 'La segunda mitad completa (objetivo 6:55).', 15, { links: [['ensayo/13-25', 'Ensayar 13–25']] }),
      T('w12', '14:35', 'Orden de las 25 y palacio de la memoria', 'Reconstruye la secuencia completa y recorre tu palacio.', 20, { links: [['orden', 'Orden'], ['palacio', 'Palacio']] }),
      T('w13', '14:55', 'Cifras clave', 'Las tarjetas de números, en voz alta.', 15, { links: [['tarjetas/cifras', 'Cifras']] }),
      T('w14', '15:10', 'Pausa', '', 15),
      T('w15', '15:25', 'Primer ensayo completo, con diapositivas', 'De pie, en voz alta, sin detenerte. Anota las que salgan en rojo.', 20, { links: [['ensayo/1-25', 'Ensayo completo']] }),
      T('w16', '15:45', 'Reforzar las diapositivas débiles', 'Las rojas del ensayo y las rojas o amarillas del mapa de dominio en el inicio: <b>Solo diapositiva</b>, y si fallas, <b>Pistas</b> o <b>Huecos</b>.', 40, { links: [['', 'Mapa de dominio'], ['diapositivas/1', 'Diapositivas']] }),
      T('w17', '16:25', 'Simulacro del comité', 'Las 15 preguntas, respondidas en voz alta en una o dos frases.', 25, { links: [['tarjetas/comite', 'Comité']] }),
      T('w18', '16:50', 'Pausa', '', 15),
      T('w19', '17:05', 'Segundo ensayo completo, con diapositivas', 'Fíjate en las transiciones entre diapositivas y en el tiempo total.', 20, { links: [['ensayo/1-25', 'Ensayo completo']] }),
      T('w20', '17:25', 'Conceptos técnicos', 'Repasa los conceptos del comité (CTC, WER, destilación, etc.).', 20, { links: [['tarjetas/comite', 'Comité']] }),
      T('w21', '20:00', 'Noche: ensayo completo a ciegas', 'Sin títulos ni imágenes. Después repasa solo las que te costaron.', 25, { links: [['ensayo/1-25', 'Ensayo']] }),
      T('w22', '21:30', 'Antes de dormir: repaso del día', 'Repaso corto y a dormir 7–8 horas. Lo que repasas justo antes de dormir se consolida durante la noche.', 15, { links: [['repaso', 'Repaso del día']] }),
    ] },
    { day: 'Jueves 10 · de 7:00 a 10:00', note: 'Nada nuevo: recuperar, reforzar lo débil y ensayar. Termina con calma.', tasks: [
      T('t01', '7:00', 'Repaso del día', 'Lo que venció durante la noche.', 15, { links: [['repaso', 'Repaso del día']] }),
      T('t02', '7:15', 'Ensayo completo, con diapositivas', 'Para ver cómo amaneciste y cuáles fallan.', 20, { links: [['ensayo/1-25', 'Ensayo completo']] }),
      T('t03', '7:35', 'Reforzar las 4–5 más débiles', '<b>Solo diapositiva</b> y, si fallas, <b>Huecos</b>.', 40, { links: [['diapositivas/1', 'Diapositivas'], ['', 'Mapa de dominio']] }),
      T('t04', '8:15', 'Desayuno', 'Sin repasar.', 15),
      T('t05', '8:30', 'Ensayo completo a ciegas', 'El más exigente: sin títulos ni imágenes.', 20, { links: [['ensayo/1-25', 'Ensayo']] }),
      T('t06', '8:50', 'Cifras y las 5 preguntas que más te preocupan', '', 25, { links: [['tarjetas/cifras', 'Cifras'], ['tarjetas/comite', 'Comité']] }),
      T('t07', '9:15', 'Último ensayo completo, de pie y con diapositivas', 'Como en la sala. Si algo se te va, sigue: lo importante es la idea clave.', 20, { links: [['ensayo/1-25', 'Ensayo completo']] }),
      T('t08', '9:35', 'Cierre: solo las ideas clave', 'En la galería de diapositivas, di la idea clave de cada una. Respira: ya te lo sabes.', 25, { links: [['diapositivas/1', 'Diapositivas']] }),
    ] },
  ];
  function plan() {
    const all = PLAN.flatMap(d => d.tasks); const done = all.filter(t => st.plan[t.id]).length;
    const chips = b => { const [a, z] = BLOCKS[b]; return `<div class="row" style="gap:5px;margin-top:8px">${S.slice(a - 1, z).map(s => `<a class="btn sm m${mastery(s.n)}" href="#/diapositivas/${s.n}" title="${esc(s.title)}">${s.n}</a>`).join('')}<a class="btn sm" href="#/ensayo/${a}-${z}">⏱ Ensayar bloque</a></div>`; };
    app.innerHTML = `<h1>Plan intensivo: miércoles completo y jueves de 7 a 10</h1>
      <p class="muted" style="margin-top:-6px">El miércoles aprendes los cuatro bloques por la mañana y por la tarde unes, refuerzas y ensayas. El jueves temprano solo repasas y ensayas. Los horarios son una guía: si un bloque se alarga, recorre lo siguiente. En este modo los repasos vuelven en horas, no en días.</p>
      <div class="card"><div class="row"><b>${done} de ${all.length} pasos</b><span class="spacer"></span><span class="small muted">≈${all.reduce((a, t) => a + t.mins, 0)} min en total</span></div><div class="bar" style="margin-top:8px"><i style="width:${done / all.length * 100}%"></i></div></div>
      ${PLAN.map(d => `<div class="card"><h2 style="margin-bottom:2px">${d.day}</h2><p class="muted small" style="margin-top:0">${d.note}</p>
        ${d.tasks.map(t => `<div class="task ${st.plan[t.id] ? 'done' : ''}"><label><input type="checkbox" data-t="${t.id}" ${st.plan[t.id] ? 'checked' : ''}><span><span class="pill ok">${t.h}</span> <b>${t.t}</b> <span class="pill">${t.mins} min</span></span></label>
          ${t.d ? `<div class="small task-d">${t.d}</div>` : ''}
          ${t.block !== undefined ? chips(t.block) : ''}
          ${t.links ? `<div class="row" style="gap:6px;margin-top:6px">${t.links.map(l => `<a class="btn sm" href="#/${l[0]}">${l[1]} →</a>`).join('')}</div>` : ''}</div>`).join('')}</div>`).join('')}
      <p class="small muted">Los números de cada bloque se colorean según tu dominio. Si te quedas sin tiempo, no sacrifiques: los cuatro bloques en la mañana del miércoles, el repaso antes de dormir, dormir 7–8 horas y al menos dos ensayos completos antes de la presentación.</p>`;
    app.querySelectorAll('[data-t]').forEach(c => c.onchange = () => { st.plan[c.dataset.t] = c.checked; save(); plan(); });
  }

  /* ---------- ESTUDIAR ---------- */
  function renderScript(text) {
    return tokens(text).map(t => t.t === 'cue' ? `<span class="cue">${esc(t.s)}</span>` : t.t === 'sp' ? ' ' : esc(t.pre + t.core + t.post)).join('');
  }
  function speak(text, btn) {
    if (!('speechSynthesis' in window)) { toast('Tu navegador no puede leer en voz alta.'); return; }
    if (speechSynthesis.speaking) { speechSynthesis.cancel(); btn.textContent = '🔊 Escuchar'; return; }
    const u = new SpeechSynthesisUtterance(plain(text)); u.lang = 'es-MX'; u.rate = 0.95;
    const v = speechSynthesis.getVoices().find(v => /es[-_]MX/i.test(v.lang)) || speechSynthesis.getVoices().find(v => /^es/i.test(v.lang)); if (v) u.voice = v;
    u.onend = () => btn.textContent = '🔊 Escuchar'; btn.textContent = '■ Detener'; speechSynthesis.resume(); speechSynthesis.speak(u);
  }
  function estudiar(n) {
    const s = S[n - 1]; const words = plain(s.text).split(/\s+/).length;
    app.innerHTML = `${slideNav('estudiar', n)}
    <div class="card">${slideHead(s)}
      <p class="small muted" style="margin:.4em 0 0">${words} palabras · ≈${Math.round(words / (dur(s) / 60))} palabras por minuto para caber en el tiempo</p>
      <div class="idea"><b>Idea clave</b> — ${esc(s.idea)}</div>
      <details id="det" ${st.studied[n] ? 'open' : ''}><summary class="small" style="cursor:pointer;margin:6px 0">Antes de abrir el texto, di en voz alta cómo explicarías esta idea. Luego despliégalo.</summary>
        <div class="script" style="margin-top:10px">${renderScript(s.text)}</div></details>
      <div class="row" style="margin-top:16px">
        <button class="btn" id="tts">🔊 Escuchar</button>
        <button class="btn pri" id="ok">${st.studied[n] ? '✓ Entendida' : 'Ya la entendí'}</button>
        <span class="spacer"></span>
        ${n > 1 ? `<span class="small muted">Viene de: ${esc(S[n - 2].title)}</span>` : ''}
      </div>
    </div>
    <div class="card small">
      <b>Cómo estudiarla (≈5 min):</b> 1) Lee la idea clave y explícala con tus palabras. 2) Lee el texto en voz alta dos veces, fijándote en la estructura (¿cuántas partes tiene? ¿qué señalas en la pantalla?). 3) Pásala a <a href="#/desvanecer/${n}">Pistas que se desvanecen</a> y sube de nivel hasta decirla solo con el título. 4) Termina con <a href="#/recitar/${n}">Recitar y comparar</a>.
    </div>
    ${methodLinks(n, 'estudiar')}`;
    bindSlideNav('estudiar', n);
    document.getElementById('tts').onclick = e => speak(s.text, e.target);
    document.getElementById('ok').onclick = () => { st.studied[n] = true; if (!card('s:' + n)) rate('s:' + n, 1); save(); toast('Diapositiva añadida al repaso espaciado'); estudiar(n); };
  }

  /* ---------- PISTAS QUE SE DESVANECEN ---------- */
  const LV = [
    ['0', 'Texto completo', 0], ['1', '25 % oculto', .25], ['2', '50 % oculto', .5], ['3', '75 % oculto', .75],
    ['4', 'Solo iniciales', 1], ['5', 'Solo idea clave', 2], ['6', 'A ciegas', 3]];
  function desvanecer(n) {
    const s = S[n - 1]; let lv = st.vlevel[n] || 0; let noLetter = false;
    const toks = tokens(s.text); const wIdx = toks.map((t, i) => t.t === 'w' ? i : -1).filter(i => i >= 0);
    const order = shuffle(wIdx, rng(n * 7 + 3)); // orden fijo: lo oculto en un nivel sigue oculto en el siguiente
    const rank = {}; order.forEach((i, k) => rank[i] = k);
    function draw() {
      const frac = LV[lv][2];
      let body;
      if (frac <= 1) {
        const cut = Math.round(order.length * frac);
        body = toks.map((t, i) => {
          if (t.t === 'cue') return `<span class="cue">${esc(t.s)}</span>`;
          if (t.t === 'sp') return ' ';
          if (rank[i] < cut) {
            const fl = !noLetter && t.core.length > 0;
            return esc(t.pre) + `<span class="w-hid ${fl ? 'fl' : ''}" data-w="${esc(t.core)}" style="min-width:${Math.max(1.2, t.core.length * .55)}em">${fl ? esc(t.core[0]) : esc(t.core)}</span>` + esc(t.post);
          }
          return esc(t.pre + t.core + t.post);
        }).join('');
        body = `<div class="script">${body}</div>`;
      } else if (frac === 2) body = `<div class="idea"><b>Idea clave</b> — ${esc(s.idea)}</div><p class="muted">Recita el guion completo apoyándote solo en la idea clave.</p>`;
      else body = `<p class="script muted" style="text-align:center;padding:30px 0">Recita la diapositiva ${n} completa solo con el título.<br><span class="small">Cuando termines, pulsa «Ver texto» para revisar.</span></p>`;
      document.getElementById('vbody').innerHTML = body;
      document.querySelectorAll('#lvls button').forEach(b => b.classList.toggle('on', +b.dataset.l === lv));
      document.querySelectorAll('.w-hid').forEach(el => el.onclick = () => { el.className = 'w-rev'; el.textContent = el.dataset.w; el.style.minWidth = ''; });
    }
    app.innerHTML = `${slideNav('desvanecer', n)}
    <div class="card">${slideHead(s)}
      <p class="small muted">Recita en voz alta. Toca una palabra oculta solo si te atoras. Si dices todo sin tocar nada, sube un nivel; si tocas más de 3, repite el nivel. <span class="kbd">↑</span>/<span class="kbd">↓</span> cambian de nivel.</p>
      <div class="levels" id="lvls">${LV.map(l => `<button data-l="${l[0]}">${l[0]} · ${l[1]}</button>`).join('')}</div>
      <label class="small row" style="margin-top:8px"><input type="checkbox" id="nol" style="width:auto"> Huecos sin inicial (más difícil)</label>
      <div id="vbody" style="margin-top:14px"></div>
      <div class="row" style="margin-top:14px">
        <button class="btn" id="redo">↺ Volver a ocultar</button>
        <button class="btn" id="show">Ver texto</button>
        <span class="spacer"></span>
        <button class="btn pri" id="up">Lo dije sin pistas · subir nivel ↑</button>
      </div>
    </div>${methodLinks(n, 'desvanecer')}`;
    bindSlideNav('desvanecer', n);
    const prev = cleanup;
    const setLv = v => { lv = clamp(v, 0, 6); st.vlevel[n] = lv; save(); draw(); };
    const k = onKey(e => { if (e.key === 'ArrowUp') { e.preventDefault(); setLv(lv + 1); } if (e.key === 'ArrowDown') { e.preventDefault(); setLv(lv - 1); } });
    cleanup = () => { prev && prev(); k(); };
    document.querySelectorAll('#lvls button').forEach(b => b.onclick = () => setLv(+b.dataset.l));
    document.getElementById('nol').onchange = e => { noLetter = e.target.checked; draw(); };
    document.getElementById('redo').onclick = draw;
    document.getElementById('show').onclick = () => { document.getElementById('vbody').innerHTML = `<div class="script">${renderScript(s.text)}</div>`; };
    document.getElementById('up').onclick = () => {
      logActivity();
      if (lv === 6) { rate('s:' + n, 2); st.studied[n] = true; save(); toast('¡Nivel máximo! Pasa a «Recitar y comparar».'); return; }
      setLv(lv + 1); toast('Nivel ' + lv + ': ' + LV[lv][1]);
    };
    draw();
  }

  /* ---------- HUECOS ---------- */
  const STOP = new Set('para porque donde cuando entre sobre desde hasta tiene tienen puede pueden estos estas otros otras todos todas ellos ellas mismo misma cómo como siguiente después además también enseguida ahora entonces'.split(' '));
  let hOpt = { mode: 'aleatorio', dens: 0.25, seed: 1 };
  function clozeTargets(s) {
    const toks = tokens(s.text); const cand = [];
    if (hOpt.mode === 'aleatorio') {
      const ws = toks.map((t, i) => (t.t === 'w' && norm(t.core).length >= 2) ? i : -1).filter(i => i >= 0);
      const k = Math.max(3, Math.round(ws.length * hOpt.dens));
      return { toks, set: new Set(shuffle(ws, rng(s.n * 31 + hOpt.seed * 977)).slice(0, k)) };
    }
    toks.forEach((t, i) => {
      if (t.t !== 'w') return; const c = t.core; const nc = norm(c);
      if (!nc) return;
      const isNum = /\d/.test(c); const isCap = /^[A-ZÁÉÍÓÚÑ]{2,}/.test(c) || (/^[A-ZÁÉÍÓÚÑ]/.test(c) && i > 2 && toks[i - 2] && toks[i - 2].t === 'w' && !/[.?!:]$/.test(toks[i - 2].post));
      const long = nc.length >= 8 && !STOP.has(c.toLowerCase());
      if (isNum || isCap || long) cand.push({ i, pri: isNum ? 0 : isCap ? 1 : 2 });
    });
    const words = toks.filter(t => t.t === 'w').length; const max = Math.max(6, Math.round(words * 0.22));
    const r = rng(s.n * 13 + 1);
    const pick = shuffle(cand, r).sort((a, b) => a.pri - b.pri).slice(0, max).map(x => x.i);
    return { toks, set: new Set(pick) };
  }
  function huecos(n) {
    const s = S[n - 1]; const { toks, set } = clozeTargets(s);
    const html = toks.map((t, i) => {
      if (t.t === 'cue') return `<span class="cue">${esc(t.s)}</span>`;
      if (t.t === 'sp') return ' ';
      if (set.has(i)) return esc(t.pre) + `<input class="cloze" data-a="${esc(t.core)}" size="${Math.max(3, t.core.length)}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="hueco">` + esc(t.post);
      return esc(t.pre + t.core + t.post);
    }).join('');
    app.innerHTML = `${slideNav('huecos', n)}
    <div class="card">${slideHead(s)}
      <div class="levels" style="margin-top:10px">
        ${[['clave', 0, 'Términos clave'], ['aleatorio', 0.15, 'Aleatorio 15 %'], ['aleatorio', 0.25, 'Aleatorio 25 %'], ['aleatorio', 0.4, 'Aleatorio 40 %'], ['aleatorio', 0.6, 'Aleatorio 60 %']].map(o => `<button data-hm="${o[0]}" data-hd="${o[1]}" class="${hOpt.mode === o[0] && (o[0] === 'clave' || hOpt.dens === o[1]) ? 'on' : ''}">${o[2]}</button>`).join('')}
        ${hOpt.mode === 'aleatorio' ? '<button id="dice">🎲 Nuevos huecos</button>' : ''}
      </div>
      <p class="small muted">${hOpt.mode === 'aleatorio' ? 'Cada vez que pulsas 🎲 salen huecos distintos en cualquier parte del texto.' : 'Huecos fijos en cifras, nombres y términos clave.'} Escribe lo que falta; no importan acentos ni mayúsculas. <span class="kbd">Enter</span> pasa al siguiente hueco y toca un hueco dos veces para ver su respuesta.</p>
      <div class="script" style="margin-top:12px">${html}</div>
      <div class="row" style="margin-top:16px"><button class="btn pri" id="chk">Revisar</button><button class="btn" id="sol">Ver respuestas</button><button class="btn" id="clr">Reiniciar</button><span class="spacer"></span><span id="res"></span></div>
    </div>${methodLinks(n, 'huecos')}`;
    bindSlideNav('huecos', n);
    const ins = [...document.querySelectorAll('input.cloze')];
    ins.forEach((el, k) => el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); (ins[k + 1] || document.getElementById('chk')).focus(); } }));
    if (ins[0]) ins[0].focus();
    ins.forEach(el => el.addEventListener('dblclick', () => { el.value = el.dataset.a; el.dataset.shown = '1'; el.classList.add('bad'); }));
    app.querySelectorAll('[data-hm]').forEach(b => b.onclick = () => { hOpt.mode = b.dataset.hm; if (b.dataset.hm === 'aleatorio') hOpt.dens = +b.dataset.hd; hOpt.seed++; huecos(n); });
    const dice = document.getElementById('dice'); if (dice) dice.onclick = () => { hOpt.seed++; huecos(n); };
    document.getElementById('chk').onclick = () => {
      let ok = 0; ins.forEach(el => { const good = !el.dataset.shown && norm(el.value) === norm(el.dataset.a); el.classList.toggle('ok', good); el.classList.toggle('bad', !good); if (good) ok++; });
      const pct = Math.round(ok / ins.length * 100);
      document.getElementById('res').innerHTML = `<b>${ok}/${ins.length}</b> (${pct} %)`;
      rate('s:' + n, pct >= 95 ? 3 : pct >= 80 ? 2 : pct >= 55 ? 1 : 0);
      toast(pct >= 80 ? '¡Muy bien! Repaso programado.' : 'Revisa los rojos y vuelve a intentarlo.');
    };
    document.getElementById('sol').onclick = () => ins.forEach(el => { if (!el.classList.contains('ok')) { el.value = el.dataset.a; el.classList.add('bad'); } });
    document.getElementById('clr').onclick = () => huecos(n);
    if (hOpt.mode === 'aleatorio') document.getElementById('clr').textContent = 'Borrar respuestas';
  }

  /* ---------- RECITAR Y COMPARAR ---------- */
  function compare(refText, said) {
    const rt = plain(refText).split(/\s+/).filter(Boolean);
    const rn = rt.map(norm); const sn = said.split(/\s+/).map(norm).filter(Boolean);
    const R = rn.length, H = sn.length;
    const dp = Array.from({ length: R + 1 }, () => new Uint16Array(H + 1));
    for (let i = R - 1; i >= 0; i--) for (let j = H - 1; j >= 0; j--) dp[i][j] = (rn[i] && rn[i] === sn[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const hit = new Array(R).fill(false); let i = 0, j = 0;
    while (i < R && j < H) { if (rn[i] && rn[i] === sn[j]) { hit[i] = true; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
    rn.forEach((w, k) => { if (!w) hit[k] = true; });
    const score = Math.round(hit.filter(Boolean).length / R * 100);
    const html = rt.map((w, k) => `<span class="${hit[k] ? 'hit' : 'miss'}">${esc(w)}</span>`).join(' ');
    return { score, html, missed: rt.filter((_, k) => !hit[k]).length };
  }
  function recitar(n) {
    const s = S[n - 1];
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    app.innerHTML = `${slideNav('recitar', n)}
    <div class="card">${slideHead(s)}
      <p class="small muted">Recita la diapositiva <b>sin mirar el texto</b>. ${SR ? 'Pulsa el micrófono y habla; la transcripción aparece abajo (puedes corregirla).' : 'Tu navegador no tiene reconocimiento de voz (usa Chrome o Edge); escribe lo que recuerdas.'} Después compara.</p>
      <details class="small"><summary style="cursor:pointer">¿Necesitas una pista? Ver la idea clave</summary><div class="idea">${esc(s.idea)}</div></details>
      <div class="row" style="margin:14px 0">
        ${SR ? '<button class="mic" id="mic" title="Grabar" aria-label="Grabar">🎙</button>' : ''}
        <div style="flex:1"><div class="small muted" id="rtime">Objetivo: ${dur(s)} s</div></div>
      </div>
      <div id="live" class="live small" style="${SR ? '' : 'display:none'}"><i>La transcripción en vivo aparece aquí…</i></div>
      <textarea id="said" placeholder="Lo que dijiste (transcrito o escrito)…" style="margin-top:10px"></textarea>
      <div class="row" style="margin-top:12px"><button class="btn pri" id="cmp">Comparar con el guion</button><button class="btn" id="clr">Borrar</button></div>
    </div>
    <div id="out"></div>${methodLinks(n, 'recitar')}`;
    bindSlideNav('recitar', n);
    const ta = document.getElementById('said'); const live = document.getElementById('live');
    let rec = null, recording = false, t0 = 0, tick = null, finalText = '';
    const stop = () => { recording = false; if (rec) try { rec.stop(); } catch (e) {} clearInterval(tick); const m = document.getElementById('mic'); if (m) { m.classList.remove('rec'); m.textContent = '🎙'; } };
    const prev = cleanup; cleanup = () => { prev && prev(); stop(); };
    if (SR) {
      document.getElementById('mic').onclick = () => {
        if (recording) { stop(); return; }
        finalText = ta.value ? ta.value + ' ' : '';
        rec = new SR(); rec.lang = 'es-MX'; rec.continuous = true; rec.interimResults = true;
        rec.onresult = e => {
          let interim = '';
          for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) finalText += r[0].transcript + ' '; else interim += r[0].transcript; }
          ta.value = finalText.trim(); live.innerHTML = esc(finalText) + '<i>' + esc(interim) + '</i>';
        };
        rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast('Permite el micrófono para grabar.'); stop(); } };
        rec.onend = () => { if (recording) try { rec.start(); } catch (e) {} }; // Chrome corta tras silencios
        try { rec.start(); } catch (e) { toast('No se pudo iniciar el micrófono.'); return; }
        recording = true; t0 = Date.now(); const m = document.getElementById('mic'); m.classList.add('rec'); m.textContent = '■';
        tick = setInterval(() => { const el = (Date.now() - t0) / 1000; document.getElementById('rtime').innerHTML = `Tiempo: <b>${fmt(el)}</b> · objetivo ${dur(s)} s ${el > dur(s) ? '<span class="pill bad">te pasaste</span>' : ''}`; }, 250);
      };
    }
    document.getElementById('clr').onclick = () => { ta.value = ''; finalText = ''; live.innerHTML = '<i>La transcripción en vivo aparece aquí…</i>'; };
    document.getElementById('cmp').onclick = () => {
      stop();
      if (!ta.value.trim()) { toast('Primero recita o escribe la diapositiva.'); return; }
      const r = compare(s.text, ta.value); st.best[n] = Math.max(st.best[n] || 0, r.score); logActivity(); save();
      const sug = r.score >= 92 ? 3 : r.score >= 78 ? 2 : r.score >= 55 ? 1 : 0;
      document.getElementById('out').innerHTML = `<div class="card">
        <div class="row"><span class="score" style="color:var(--${r.score >= 78 ? 'ok' : r.score >= 55 ? 'warn' : 'bad'})">${r.score} %</span>
        <span class="muted">de las palabras del guion aparecen, en orden, en lo que dijiste · ${r.missed} faltantes · mejor marca: ${st.best[n]} %</span></div>
        <p class="small muted">En <span style="color:var(--ok)">verde</span> lo que dijiste; <span style="color:var(--bad)">subrayado en rojo</span> lo que omitiste o cambiaste. No necesitas el 100 %: lo importante es que las ideas, cifras y el orden estén. El reconocimiento de voz a veces escribe números con letras.</p>
        <div class="script cmp" style="font-size:1.05rem">${r.html}</div>
        <h3 style="margin-top:16px">¿Qué tan bien la recordaste?</h3>${rateButtons(sug)}</div>`;
      bindRate(q => { rate('s:' + n, q); toast('Repaso programado'); if (n < N) setTimeout(() => location.hash = '#/recitar/' + (n + 1), 500); });
      document.getElementById('out').scrollIntoView({ behavior: 'smooth' });
    };
  }

  function rateButtons(sug) {
    const L = [['Otra vez', '<10 min'], ['Difícil', ''], ['Bien', ''], ['Fácil', '']];
    return `<div class="rate">${L.map((l, i) => `<button class="r${i}" data-q="${i}" ${sug === i ? 'style="outline:3px solid var(--pri);outline-offset:1px"' : ''}>${l[0]}<small>${['me atoré mucho', 'con esfuerzo', 'casi completo', 'sin dudar'][i]}</small></button>`).join('')}</div>${sug !== undefined ? '<p class="small muted">Sugerencia marcada según tu resultado. <span class="kbd">1</span>–<span class="kbd">4</span> también califican.</p>' : '<p class="small muted"><span class="kbd">1</span>–<span class="kbd">4</span> también califican.</p>'}`;
  }
  let rateKeyOff = null;
  function bindRate(fn) {
    document.querySelectorAll('.rate button').forEach(b => b.onclick = () => fn(+b.dataset.q));
    if (rateKeyOff) rateKeyOff();
    const off = onKey(e => { if (/^[1-4]$/.test(e.key) && document.querySelector('.rate')) { fn(+e.key - 1); } });
    rateKeyOff = off; const prev = cleanup; cleanup = () => { prev && prev(); off(); rateKeyOff = null; };
  }

  /* ---------- tarjeta genérica ---------- */
  function cardContent(id) {
    const [k, v] = id.split(':'); const i = +v;
    if (k === 's') { const s = S[i - 1]; return { kind: 'Diapositiva', q: `<div class="slide-head"><span class="slide-num">${s.n}</span><span>${esc(s.title)}</span></div><p class="small muted" style="margin-top:10px">Recítala completa en voz alta, sin mirar (${dur(s)} s). Luego muestra el guion y califícate con honestidad.</p>`, a: `<div class="idea"><b>Idea clave</b> — ${esc(s.idea)}</div><div class="script" style="font-size:1.02rem">${renderScript(s.text)}</div><p class="small"><a href="#/recitar/${s.n}">Recitar con micrófono</a> · <a href="#/desvanecer/${s.n}">Practicar con pistas</a></p>` }; }
    if (k === 'n') { const x = G.nums[i]; return { kind: 'Cifra clave', q: esc(x[0]) + (x[2] ? ` <span class="pill">diap. ${x[2]}</span>` : ''), a: `<b>${esc(x[1])}</b>` }; }
    if (k === 'q') { const x = G.qa[i]; return { kind: 'Pregunta del comité', q: esc(x[0]) + '<p class="small muted">Respóndela en voz alta en una o dos frases y regresa a la idea central.</p>', a: esc(x[1]) }; }
    const x = G.concepts[i]; return { kind: 'Concepto · ' + x[0], q: `¿Qué es <b>${esc(x[1])}</b> y cómo se relaciona con tu trabajo?`, a: `<p><b>Qué es:</b> ${esc(x[2])}</p><p style="margin-bottom:0"><b>En tu trabajo:</b> ${esc(x[3])}</p>` };
  }
  function flashSession(container, queue, title, onDone) {
    let idx = 0; let shown = false; let stats = [0, 0, 0, 0];
    function draw() {
      if (idx >= queue.length) { onDone(stats); return; }
      const id = queue[idx]; const c = cardContent(id);
      container.innerHTML = `<div class="row small muted"><span>${title}</span><span class="spacer"></span><span>${idx + 1} / ${queue.length}</span></div>
        <div class="bar" style="margin:6px 0 14px"><i style="width:${idx / queue.length * 100}%"></i></div>
        <div class="card flash"><span class="pill" style="align-self:flex-start;margin-bottom:10px">${esc(c.kind)}</span><div class="q">${c.q}</div>
        ${shown ? `<div class="a">${c.a}</div>` : ''}</div>
        ${shown ? rateButtons() : `<button class="btn pri" id="flip" style="width:100%;justify-content:center;padding:13px">Mostrar respuesta <span class="kbd" style="margin-left:6px;color:inherit">Espacio</span></button>`}`;
      if (shown) bindRate(q => { rate(id, q); stats[q]++; if (q === 0) queue.push(id); idx++; shown = false; draw(); });
      else document.getElementById('flip').onclick = () => { shown = true; draw(); };
    }
    const off = onKey(e => { if (e.key === ' ' && !shown && document.getElementById('flip')) { e.preventDefault(); shown = true; draw(); } });
    const prev = cleanup; cleanup = () => { prev && prev(); off(); };
    draw();
  }
  function doneCard(stats, again) {
    const tot = stats.reduce((a, b) => a + b, 0);
    return `<div class="card" style="text-align:center"><h2>¡Sesión terminada!</h2><p>${tot} respuestas · ${stats[3]} fáciles, ${stats[2]} bien, ${stats[1]} difíciles, ${stats[0]} otra vez.</p>
      <p class="muted">Las tarjetas volverán cuando estén a punto de olvidarse. Lo ideal es repasar un poco cada día.</p>
      <div class="row" style="justify-content:center"><a class="btn pri" href="#/">Volver al inicio</a>${again || ''}</div></div>`;
  }

  /* ---------- REPASO DEL DÍA ---------- */
  function repaso() {
    const due = dueIds(); const nw = newIds();
    // nuevas: primero las diapositivas en orden, luego cifras y preguntas
    const newSlides = nw.filter(x => x[0] === 's').sort((a, b) => +a.slice(2) - +b.slice(2));
    const newOther = shuffle(nw.filter(x => x[0] !== 's'));
    const limit = st.newPerDay;
    app.innerHTML = `<h1>Repaso del día</h1>
    <p class="muted" style="margin-top:-6px">Mezcla tarjetas vencidas con algunas nuevas. Recuperar de memoria (y no releer) es lo que fortalece el recuerdo; los intervalos crecen cada vez que aciertas.</p>
    <div class="card"><div class="row">
      <div><div class="score">${due.length}</div><span class="small muted">vencidas hoy</span></div>
      <div style="margin-left:24px"><div class="score">${Math.min(limit, nw.length)}</div><span class="small muted">nuevas (de ${nw.length})</span></div>
      <span class="spacer"></span>
      <label class="small">Nuevas por sesión <select id="npd" style="width:auto">${[0, 5, 10, 15, 20, 30].map(v => `<option ${v === limit ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <button class="btn pri" id="go">Empezar</button></div></div>
    <div id="fs"></div>`;
    document.getElementById('npd').onchange = e => { st.newPerDay = +e.target.value; save(); repaso(); };
    document.getElementById('go').onclick = () => {
      const nwPick = [...newSlides.slice(0, Math.ceil(limit / 2)), ...newOther].slice(0, limit);
      const q = shuffle([...due, ...nwPick]);
      if (!q.length) { document.getElementById('fs').innerHTML = '<div class="card">No hay nada pendiente. ¡Vas al día! Puedes hacer un <a href="#/ensayo">ensayo completo</a> o subir las nuevas por sesión.</div>'; return; }
      app.querySelector('.card').style.display = 'none';
      flashSession(document.getElementById('fs'), q, 'Repaso del día', stats => document.getElementById('fs').innerHTML = doneCard(stats));
    };
  }

  /* ---------- TARJETAS (cifras / comité) ---------- */
  function tarjetas(deck) {
    const isC = deck !== 'comite';
    const ids = isC ? G.nums.map((_, i) => 'n:' + i) : [...G.qa.map((_, i) => 'q:' + i), ...G.concepts.map((_, i) => 'c:' + i)];
    const due = ids.filter(isDue), nw = ids.filter(id => !card(id));
    app.innerHTML = `<h1>${isC ? 'Cifras clave' : 'Simulacro del comité'}</h1>
    <p class="muted" style="margin-top:-6px">${isC ? 'Los números son lo primero que delata un guion mal memorizado. Di la respuesta en voz alta antes de voltear la tarjeta.' : 'Contesta en voz alta como si estuvieras frente al comité: una o dos frases y de vuelta a la idea central.'}</p>
    <div class="card row">
      <span><b>${ids.length}</b> tarjetas · <b>${due.length}</b> vencidas · <b>${nw.length}</b> sin ver</span><span class="spacer"></span>
      ${!isC ? `<select id="sub" style="width:auto"><option value="all">Preguntas y conceptos</option><option value="q">Solo preguntas (${G.qa.length})</option><option value="c">Solo conceptos (${G.concepts.length})</option></select>` : ''}
      <button class="btn" id="all">Todas (orden aleatorio)</button><button class="btn pri" id="pend">Vencidas + nuevas</button></div>
    <div id="fs"></div>
    <details class="card"><summary style="cursor:pointer"><b>Ver la lista completa</b></summary>
      <table style="margin-top:10px"><tbody>${ids.map(id => { const c = cardContent(id); return `<tr><td style="width:45%">${c.q.replace(/<p[\s\S]*<\/p>/, '')}</td><td>${c.a}</td></tr>`; }).join('')}</tbody></table></details>`;
    const sel = () => { const v = document.getElementById('sub') ? document.getElementById('sub').value : 'all'; return id => v === 'all' || id[0] === v || isC; };
    const start = list => { if (!list.length) { toast('No hay tarjetas pendientes en este mazo.'); return; } app.querySelector('.card.row').style.display = 'none'; flashSession(document.getElementById('fs'), list, isC ? 'Cifras' : 'Comité', stats => document.getElementById('fs').innerHTML = doneCard(stats, `<a class="btn" href="#/tarjetas/${deck}" onclick="setTimeout(()=>location.reload(),0)">Otra ronda</a>`)); };
    document.getElementById('all').onclick = () => start(shuffle(ids.filter(sel())));
    document.getElementById('pend').onclick = () => start(shuffle([...due, ...nw].filter(sel())));
  }

  /* ---------- ORDEN ---------- */
  function orden() {
    app.innerHTML = `<h1>Orden de diapositivas</h1>
    <p class="muted" style="margin-top:-6px">Saber qué sigue evita los silencios. Practica la secuencia completa y las transiciones.</p>
    <div class="row" style="margin-bottom:14px"><button class="btn pri" id="g1">Reconstruir la secuencia</button><button class="btn" id="g2">¿Qué sigue?</button><button class="btn" id="g3">Ver la secuencia</button></div>
    <div id="og"></div>`;
    const og = document.getElementById('og');
    const seq = () => {
      let next = 1, errs = 0; const t0 = Date.now(); const items = shuffle(S);
      og.innerHTML = `<div class="card"><div class="row"><b id="ost">Toca la diapositiva 1</b><span class="spacer"></span><span class="small muted" id="oer">0 errores</span></div>
        <div class="order-list" style="margin-top:10px">${items.map(s => `<button data-n="${s.n}">${esc(s.title)}</button>`).join('')}</div></div>`;
      og.querySelectorAll('.order-list button').forEach(b => b.onclick = () => {
        if (+b.dataset.n === next) { b.classList.add('done'); b.textContent = next + '. ' + b.textContent; next++;
          if (next > N) { logActivity(); og.innerHTML = `<div class="card" style="text-align:center"><h2>¡Secuencia completa!</h2><p>${errs} errores en ${fmt((Date.now() - t0) / 1000)}.</p><button class="btn pri" id="again">Otra vez</button></div>`; document.getElementById('again').onclick = seq; return; }
          document.getElementById('ost').textContent = 'Toca la diapositiva ' + next;
        } else { errs++; document.getElementById('oer').textContent = errs + ' error' + (errs === 1 ? '' : 'es'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); }
      });
    };
    const nxt = () => {
      let ok = 0, tot = 0;
      const ask = () => {
        const a = 1 + Math.floor(Math.random() * (N - 1)); const right = S[a];
        const opts = shuffle([right, ...shuffle(S.filter(s => s.n !== a + 1 && s.n !== a)).slice(0, 3)]);
        og.innerHTML = `<div class="card"><p class="small muted">Aciertos: ${ok}/${tot}</p><p>Acabas de terminar <b>${a}. ${esc(S[a - 1].title)}</b>. ¿Qué sigue? Di tu frase de transición en voz alta y elige.</p>
          <div class="order-list">${opts.map(s => `<button data-n="${s.n}">${esc(s.title)}</button>`).join('')}</div><div id="fb"></div></div>`;
        og.querySelectorAll('.order-list button').forEach(b => b.onclick = () => {
          tot++; const good = +b.dataset.n === a + 1; if (good) ok++;
          const first = right.text.replace(/^\[[^\]]*\]\s*/, '').split(/(?<=[.?!])\s/)[0];
          document.getElementById('fb').innerHTML = `<div class="idea" style="${good ? '' : 'border-color:var(--bad);background:var(--bad-soft)'}"><b>${good ? '¡Correcto!' : 'Era: ' + (a + 1) + '. ' + esc(right.title)}</b><br>Tu frase de entrada: <i>«${esc(first)}»</i></div><button class="btn pri" id="nx">Siguiente</button>`;
          og.querySelectorAll('.order-list button').forEach(x => x.disabled = true); document.getElementById('nx').onclick = ask; logActivity();
        });
      };
      ask();
    };
    const list = () => { og.innerHTML = `<div class="card"><table><thead><tr><th>#</th><th>Diapositiva</th><th>Tiempo</th><th>Frase de entrada</th></tr></thead><tbody>${S.map(s => `<tr><td><b>${s.n}</b></td><td>${esc(s.title)}</td><td class="small">${s.start}–${s.end}</td><td class="small muted">${esc(s.text.replace(/^\[[^\]]*\]\s*/, '').split(/(?<=[.?!])\s/)[0])}</td></tr>`).join('')}</tbody></table></div>`; };
    document.getElementById('g1').onclick = seq; document.getElementById('g2').onclick = nxt; document.getElementById('g3').onclick = list;
    seq();
  }

  /* ---------- PALACIO DE LA MEMORIA ---------- */
  const DEF_LOCI = ['Puerta de la calle', 'Recibidor', 'Perchero', 'Sala: sillón', 'Sala: televisión', 'Ventana de la sala', 'Comedor: mesa', 'Comedor: sillas', 'Cocina: refrigerador', 'Cocina: estufa', 'Cocina: fregadero', 'Patio de servicio', 'Lavadora', 'Pasillo', 'Baño: espejo', 'Baño: regadera', 'Recámara: puerta', 'Recámara: cama', 'Recámara: clóset', 'Escritorio', 'Computadora', 'Librero', 'Escaleras', 'Azotea', 'Tinaco'];
  const SUG = ['Te presentas en la puerta con un letrero gigante que dice LGAC1', 'Un mapa de ruta pegado en la pared', '', 'Unas manos enormes con cejas levantadas sentadas en el sillón', 'La tele muestra un esqueleto de 543 puntos', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'Te despides agitando la mano desde lo alto'];
  function palacio() {
    if (!st.loci.length) st.loci = S.map((_, i) => ({ place: DEF_LOCI[i], assoc: SUG[i] || '' }));
    let mode = 'edit';
    const draw = () => {
      const tabs = `<div class="row" style="margin-bottom:14px"><button class="btn ${mode === 'edit' ? 'pri' : ''}" data-m="edit">1 · Construir</button><button class="btn ${mode === 'walk' ? 'pri' : ''}" data-m="walk">2 · Recorrer</button><button class="btn ${mode === 'quiz' ? 'pri' : ''}" data-m="quiz">3 · Saltos al azar</button></div>`;
      let body = '';
      if (mode === 'edit') body = `<div class="card"><p class="small muted">Elige 25 lugares de un recorrido que conozcas de memoria (tu casa, tu camino a la facultad). En cada uno, imagina una escena <b>exagerada, visual y en movimiento</b> que represente la idea de la diapositiva. Escríbela en pocas palabras.</p>
        ${S.map((s, i) => `<div class="locus"><b>${s.n}</b><input type="text" data-i="${i}" data-f="place" value="${esc(st.loci[i].place)}" aria-label="Lugar ${s.n}"><input class="lt" type="text" data-i="${i}" data-f="assoc" value="${esc(st.loci[i].assoc)}" placeholder="Escena para: ${esc(s.title)}" aria-label="Escena ${s.n}"></div>`).join('')}
        <p class="small muted">Se guarda automáticamente.</p></div>`;
      else body = '<div id="pw"></div>';
      app.innerHTML = `<h1>Palacio de la memoria</h1><p class="muted" style="margin-top:-6px">El método de los lugares: asocias cada diapositiva a un sitio de un recorrido familiar y, al exponer, «caminas» mentalmente por él. Es ideal para no perder el orden.</p>${tabs}${body}`;
      app.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
      app.querySelectorAll('.locus input').forEach(el => el.oninput = () => { st.loci[+el.dataset.i][el.dataset.f] = el.value; save(); });
      if (mode === 'walk') walk(0); if (mode === 'quiz') quiz();
    };
    const reveal = (i, cont) => { const s = S[i]; return `<div class="card flash"><span class="pill" style="align-self:flex-start">Lugar ${i + 1}</span><div class="q">📍 ${esc(st.loci[i].place)}</div>
      ${cont ? `<div class="a"><b>${s.n}. ${esc(s.title)}</b>${st.loci[i].assoc ? `<p class="muted">Escena: ${esc(st.loci[i].assoc)}</p>` : ''}<div class="idea">${esc(s.idea)}</div></div>` : '<p class="small muted">¿Qué diapositiva vive aquí? Visualiza la escena y di su idea clave en voz alta.</p>'}</div>`; };
    const walk = (i, open) => {
      const pw = document.getElementById('pw');
      pw.innerHTML = reveal(i, open) + `<div class="row"><button class="btn" id="pb" ${i === 0 ? 'disabled' : ''}>← Anterior</button>${open ? '' : '<button class="btn pri" id="op">Revelar</button>'}<span class="spacer"></span><button class="btn ${open ? 'pri' : ''}" id="nb" ${i === N - 1 ? 'disabled' : ''}>Siguiente lugar →</button></div>`;
      document.getElementById('pb').onclick = () => walk(i - 1); document.getElementById('nb').onclick = () => { logActivity(); walk(i + 1); };
      const op = document.getElementById('op'); if (op) op.onclick = () => walk(i, true);
    };
    const quiz = () => {
      const i = Math.floor(Math.random() * N); const pw = document.getElementById('pw');
      pw.innerHTML = reveal(i, false) + '<button class="btn pri" id="op">Revelar</button>';
      document.getElementById('op').onclick = () => { pw.innerHTML = reveal(i, true) + rateButtons(); bindRate(q => { rate('s:' + (i + 1), q); quiz(); }); };
    };
    save(); draw();
  }

  /* ---------- ENSAYO CRONOMETRADO ---------- */
  function ensayo(arg) {
    const pre = /^(\d+)-(\d+)$/.exec(arg || '') || [0, 1, N];
    const hist = st.rehearsals.slice(-8).reverse();
    app.innerHTML = `<h1>Ensayo cronometrado</h1>
    <p class="muted" style="margin-top:-6px">Presenta en voz alta, de pie, como el día real. Avanza con <span class="kbd">Espacio</span> o <span class="kbd">→</span> al terminar cada diapositiva; la app compara tu tiempo con el del guion.</p>
    <div class="card"><div class="grid g3">
      <label class="small"><b>Modo</b><select id="mode"><option value="diapos">Con las diapositivas (como el día real)</option><option value="titulos">Con títulos (idea clave a demanda)</option><option value="ciegas">A ciegas (solo número)</option></select></label>
      <label class="small"><b>Desde la diapositiva</b><select id="from">${S.map(s => `<option value="${s.n}" ${s.n === +pre[1] ? 'selected' : ''}>${s.n}. ${esc(s.title)}</option>`).join('')}</select></label>
      <label class="small"><b>Hasta la diapositiva</b><select id="to">${S.map(s => `<option value="${s.n}" ${s.n === +pre[2] ? 'selected' : ''}>${s.n}. ${esc(s.title)}</option>`).join('')}</select></label>
    </div><div class="row" style="margin-top:14px"><button class="btn pri" id="start">▶ Empezar ensayo</button><span class="small muted">Si te pasas, recorta primero los detalles de las diapositivas 11, 19 y 4.</span></div></div>
    ${hist.length ? `<div class="card"><h3>Ensayos anteriores</h3><table><thead><tr><th>Fecha</th><th>Modo</th><th>Tramo</th><th>Tiempo</th><th>Objetivo</th></tr></thead><tbody>${hist.map(r => `<tr><td>${new Date(r.at).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</td><td>${({ ciegas: 'A ciegas', diapos: 'Con diapositivas' })[r.mode] || 'Con títulos'}</td><td>${r.from}–${r.to}</td><td><b>${fmt(r.total)}</b></td><td>${fmt(r.target)} <span class="pill ${Math.abs(r.total - r.target) <= 30 ? 'ok' : r.total > r.target ? 'bad' : 'warn'}">${r.total - r.target >= 0 ? '+' : ''}${fmt(r.total - r.target)}</span></td></tr>`).join('')}</tbody></table></div>` : ''}`;
    document.getElementById('start').onclick = () => {
      const mode = document.getElementById('mode').value; let from = +document.getElementById('from').value, to = +document.getElementById('to').value;
      if (to < from) [from, to] = [to, from];
      run(mode, from, to);
    };
  }
  function run(mode, from, to) {
    let cur = from; const times = {}; let tStart = performance.now(), tSlide = tStart, paused = false, pauseAt = 0, showIdea = false, raf;
    const target = S.slice(from - 1, to).reduce((a, s) => a + dur(s), 0);
    const draw = () => {
      const s = S[cur - 1];
      app.innerHTML = `<div class="card" style="text-align:center">
        <div class="row small muted"><span>Diapositiva ${cur} de ${to}</span><span class="spacer"></span><span>Total <b id="tt">0:00</b> / ${fmt(target)}</span></div>
        <div class="slide-num" style="font-size:4rem;margin-top:14px">${cur}</div>
        ${mode === 'titulos' ? `<h2>${esc(s.title)}</h2>` : mode === 'diapos' ? slideImg(s.n, 'max-width:720px;margin:10px auto') : '<h2 class="muted">· · ·</h2>'}
        <div class="timer" id="ts">0:00</div><p class="muted">objetivo ${dur(s)} s</p>
        <div class="bar" id="bar" style="max-width:520px;margin:0 auto"><i></i></div>
        <div id="ib" style="max-width:640px;margin:14px auto 0;text-align:left">${showIdea ? `<div class="idea">${esc(s.idea)}</div>` : ''}</div>
        <div class="row" style="justify-content:center;margin-top:18px">
          <button class="btn" id="pi">${showIdea ? 'Ocultar' : 'Ver'} idea clave <span class="kbd">I</span></button>
          <button class="btn" id="pp">${paused ? '▶ Reanudar' : '❚❚ Pausa'} <span class="kbd">P</span></button>
          <button class="btn" id="ab">Terminar</button>
          <button class="btn pri" id="nx">${cur === to ? 'Finalizar' : 'Siguiente'} <span class="kbd" style="color:inherit">Espacio</span></button></div></div>`;
      document.getElementById('nx').onclick = next; document.getElementById('pp').onclick = pause; document.getElementById('ab').onclick = () => finish(true);
      document.getElementById('pi').onclick = () => { showIdea = !showIdea; draw(); };
    };
    const loop = () => {
      if (!paused) {
        const now = performance.now(); const el = (now - tSlide) / 1000; const d = dur(S[cur - 1]);
        const ts = document.getElementById('ts'); if (ts) { ts.textContent = fmt(el); ts.style.color = el > d ? 'var(--bad)' : ''; }
        const tt = document.getElementById('tt'); if (tt) tt.textContent = fmt((now - tStart) / 1000);
        const bar = document.getElementById('bar'); if (bar) { bar.firstChild.style.width = Math.min(100, el / d * 100) + '%'; bar.classList.toggle('over', el > d); }
      }
      raf = requestAnimationFrame(loop);
    };
    const pause = () => { if (!paused) { paused = true; pauseAt = performance.now(); } else { const dlt = performance.now() - pauseAt; tStart += dlt; tSlide += dlt; paused = false; } draw(); };
    const next = () => { if (paused) pause(); const now = performance.now(); times[cur] = (now - tSlide) / 1000; tSlide = now; showIdea = false; if (cur === to) finish(false); else { cur++; draw(); } };
    const finish = aborted => {
      cancelAnimationFrame(raf); off();
      if (!times[cur] && aborted) times[cur] = (performance.now() - tSlide) / 1000;
      const done = Object.keys(times).map(Number); const total = done.reduce((a, k) => a + times[k], 0);
      if (!aborted) { st.rehearsals.push({ at: Date.now(), mode, from, to, total, target, times }); st.rehearsals = st.rehearsals.slice(-30); logActivity(); save(); }
      const tgtDone = done.reduce((a, k) => a + dur(S[k - 1]), 0);
      app.innerHTML = `<div class="card"><h1>${aborted ? 'Ensayo interrumpido' : 'Ensayo terminado'}</h1>
        <div class="row"><span class="score">${fmt(total)}</span><span class="muted">objetivo ${fmt(tgtDone)} · diferencia ${total - tgtDone >= 0 ? '+' : ''}${fmt(total - tgtDone)}</span></div>
        <p class="small muted">${Math.abs(total - tgtDone) <= 30 ? '¡Dentro de ±30 s del objetivo!' : total > tgtDone ? 'Te pasaste: identifica abajo las diapositivas en rojo y recorta detalles (empieza por la 11, 19 y 4).' : 'Fuiste rápido: revisa que no te comas ideas y haz pausas en la hipótesis (diap. 15).'}</p>
        <table><thead><tr><th>#</th><th>Diapositiva</th><th>Tuyo</th><th>Guion</th><th>Dif.</th></tr></thead><tbody>${done.map(k => { const d = dur(S[k - 1]); const df = times[k] - d; return `<tr><td>${k}</td><td>${esc(S[k - 1].title)}</td><td>${fmt(times[k])}</td><td>${d} s</td><td><span class="pill ${Math.abs(df) <= 5 ? 'ok' : df > 0 ? 'bad' : 'warn'}">${df >= 0 ? '+' : ''}${Math.round(df)} s</span></td></tr>`; }).join('')}</tbody></table>
        <div class="row" style="margin-top:14px"><a class="btn pri" href="#/ensayo" id="ag">Nuevo ensayo</a><a class="btn" href="#/">Inicio</a></div></div>`;
      document.getElementById('ag').onclick = e => { e.preventDefault(); ensayo(); };
    };
    const off = onKey(e => { if (e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); next(); } else if (e.key.toLowerCase() === 'p') pause(); else if (e.key.toLowerCase() === 'i') { showIdea = !showIdea; draw(); } });
    cleanup = () => { cancelAnimationFrame(raf); off(); };
    draw(); loop();
  }

  /* ---------- LA CIENCIA ---------- */
  function ciencia() {
    const M = [
      ['Práctica de recuperación (autoevaluación)', 'Alta', 'Huecos, Recitar, Repaso, Cifras, Comité', 'Intentar recordar sin mirar fortalece la memoria mucho más que releer. En el estudio clásico de Roediger y Karpicke (2006), quienes se autoevaluaron recordaron bastante más una semana después que quienes releyeron el mismo texto, aunque estos últimos se sentían más seguros. La revisión de Dunlosky y colaboradores (2013) le da la calificación de utilidad más alta entre diez técnicas de estudio.', 'Recita y luego compara; no leas el guion «para repasar».'],
      ['Práctica espaciada (repetición espaciada)', 'Alta', 'Repaso del día', 'Distribuir el estudio en varios días produce recuerdos más duraderos que concentrarlo en una sola sesión. El meta-análisis de Cepeda y colaboradores (2006), con cientos de experimentos, confirma el efecto, y Dunlosky et al. (2013) también la califican con utilidad alta. La app programa cada tarjeta con un algoritmo tipo SM-2 y acorta los intervalos para que todo se repase antes de tu fecha.', 'Mejor 20 minutos diarios que 2 horas la noche anterior.'],
      ['Efecto de producción (decirlo en voz alta)', 'Moderada–alta', 'Recitar, Ensayo, Pistas', 'Producir el material en voz alta mejora su recuerdo frente a leerlo en silencio (MacLeod et al., 2010). El efecto es más claro cuando se compara lo dicho en voz alta con lo leído en silencio dentro de una misma sesión, y además ensayas la articulación real que usarás frente al comité.', 'Practica de pie y en voz alta, no mentalmente.'],
      ['Pistas que se desvanecen', 'Moderada', 'Pistas que se desvanecen', 'Se dan pistas (letras iniciales) que se retiran poco a poco hasta recordar sin ayuda. Glisky, Schacter y Tulving (1986) la desarrollaron en rehabilitación de memoria; en personas sin daño cerebral combina dos efectos bien probados: el recuerdo con pistas y la recuperación cada vez más exigente (una «dificultad deseable»).', 'Sube de nivel solo cuando lo digas sin tocar ninguna palabra.'],
      ['Fragmentación y comprensión antes de memorizar', 'Alta (principio cognitivo)', 'Estudiar', 'La memoria de trabajo maneja pocos elementos a la vez; agrupar el material en bloques con sentido lo hace manejable (Miller, 1956; Gobet et al., 2001). Los actores profesionales memorizan mejor cuando primero entienden la intención de cada parte en lugar de repetir palabra por palabra (Noice y Noice, 2006). Por eso la app empieza con la «idea clave».', 'Una diapositiva a la vez: idea → estructura → texto.'],
      ['Aprendizaje por partes acumulativas (Por puntos)', 'Alta (combina principios probados)', 'Por puntos', 'Dividir el texto en partes y encadenarlas (1, luego 1+2, luego 1+2+3…) reúne tres efectos con buen respaldo: fragmentar el material para no saturar la memoria de trabajo, recuperar cada parte sin mirarla (práctica de recuperación) y repetir las partes anteriores cada vez que agregas una nueva, que funciona como un repaso espaciado dentro de la sesión. El encadenamiento además entrena las transiciones, que es donde más se suele trabar un discurso memorizado.', 'Si una parte no sale, vuelve a leerla; si sale con tropiezos, encadena otra vez antes de avanzar.'],
      ['Método de los lugares (palacio de la memoria)', 'Alta (meta-análisis)', 'Palacio de la memoria', 'Asociar cada elemento a un lugar de un recorrido conocido mejora el recuerdo en orden. Un meta-análisis de 13 ensayos controlados aleatorizados encontró un efecto de tamaño medio (g = 0.65; Twomey y Kroneisen, 2021), y Dresler et al. (2017) mostraron que unas semanas de entrenamiento cambian la conectividad cerebral hacia el patrón de los campeones de memoria. Era la técnica de los oradores clásicos para recordar discursos.', 'Úsalo para el orden; el contenido lo aportan los demás métodos.'],
      ['Práctica intercalada', 'Moderada', 'Repaso del día (mezcla tipos de tarjeta)', 'Mezclar distintos tipos de material en una sesión ayuda a distinguirlos y a recuperarlos de forma flexible (Dunlosky et al., 2013, utilidad moderada). El repaso alterna diapositivas, cifras y preguntas como ocurrirá en la sesión real.', 'No repases las 25 diapositivas siempre en el mismo orden.'],
      ['Ensayo en condiciones reales', 'Principio de especificidad de la codificación', 'Ensayo cronometrado, Simulacro del comité', 'Recordamos mejor cuando las condiciones de práctica se parecen a las de la prueba (Tulving y Thomson, 1973). Ensayar de pie, con cronómetro y contestando preguntas inesperadas acerca la práctica a la situación real; además, autoevaluarse reduce la ansiedad ante exámenes (Agarwal et al., 2014).', 'Haz al menos dos ensayos completos «a ciegas» antes del día.'],
      ['Dormir después de estudiar', 'Alta', '(fuera de la app)', 'Durante el sueño se consolida lo aprendido en el día (Diekelmann y Born, 2010). Una sesión de repaso por la noche y otra corta por la mañana aprovechan ese efecto.', 'No sacrifiques sueño por estudiar más la última noche.'],
    ];
    app.innerHTML = `<h1>La ciencia detrás de los métodos</h1>
    <p class="muted" style="margin-top:-6px">Solo se incluyeron técnicas con respaldo experimental. Releer y subrayar, las más usadas por estudiantes, tienen utilidad baja según Dunlosky et al. (2013), por eso aquí casi no se relee: se recupera.</p>
    <div class="card"><h3>Rutina recomendada</h3><ol>
      <li><b>Primera vez con cada diapositiva (≈5–8 min):</b> Estudiar → Pistas que se desvanecen (niveles 0 a 6) → Recitar y comparar.</li>
      <li><b>Cada día (15–25 min):</b> Repaso del día. Califícate con honestidad: «Otra vez» no es fracaso, es lo que hace funcionar el sistema.</li>
      <li><b>Cada 2–3 días:</b> Orden de diapositivas y un recorrido por el palacio de la memoria.</li>
      <li><b>Últimos 3 días:</b> 1–2 ensayos completos cronometrados por día (el último a ciegas) y el simulacro del comité.</li>
      <li><b>La noche anterior:</b> repaso ligero y a dormir.</li></ol></div>
    <div class="grid g2">${M.map(m => `<div class="card"><h3>${m[0]}</h3><p><span class="pill ${/^Alta/.test(m[1]) ? 'ok' : 'warn'}">Evidencia: ${m[1]}</span> <span class="small muted">En la app: ${m[2]}</span></p><p class="small">${m[3]}</p><p class="small" style="margin-bottom:0"><b>Cómo aplicarlo:</b> ${m[4]}</p></div>`).join('')}</div>
    <div class="card ref small"><h3>Referencias</h3><ul>
      <li>Agarwal, P. K., D'Antonio, L., Roediger, H. L., McDermott, K. B. y McDaniel, M. A. (2014). Classroom-based programs of retrieval practice reduce middle school and high school students' test anxiety. <i>Journal of Applied Research in Memory and Cognition, 3</i>(3), 131–139.</li>
      <li>Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T. y Rohrer, D. (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. <i>Psychological Bulletin, 132</i>(3), 354–380.</li>
      <li>Diekelmann, S. y Born, J. (2010). The memory function of sleep. <i>Nature Reviews Neuroscience, 11</i>(2), 114–126.</li>
      <li>Dresler, M., Shirer, W. R., Konrad, B. N., et al. (2017). Mnemonic training reshapes brain networks to support superior memory. <i>Neuron, 93</i>(5), 1227–1235.</li>
      <li>Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J. y Willingham, D. T. (2013). Improving students' learning with effective learning techniques. <i>Psychological Science in the Public Interest, 14</i>(1), 4–58.</li>
      <li>Glisky, E. L., Schacter, D. L. y Tulving, E. (1986). Learning and retention of computer-related vocabulary in memory-impaired patients: Method of vanishing cues. <i>Journal of Clinical and Experimental Neuropsychology, 8</i>(3), 292–312.</li>
      <li>Gobet, F., Lane, P. C. R., Croker, S., et al. (2001). Chunking mechanisms in human learning. <i>Trends in Cognitive Sciences, 5</i>(6), 236–243.</li>
      <li>MacLeod, C. M., Gopie, N., Hourihan, K. L., Neary, K. R. y Ozubko, J. D. (2010). The production effect: Delineation of a phenomenon. <i>Journal of Experimental Psychology: Learning, Memory, and Cognition, 36</i>(3), 671–685.</li>
      <li>Miller, G. A. (1956). The magical number seven, plus or minus two. <i>Psychological Review, 63</i>(2), 81–97.</li>
      <li>Noice, H. y Noice, T. (2006). What studies of actors and acting can tell us about memory and cognitive functioning. <i>Current Directions in Psychological Science, 15</i>(1), 14–18.</li>
      <li>Roediger, H. L. y Karpicke, J. D. (2006). Test-enhanced learning: Taking memory tests improves long-term retention. <i>Psychological Science, 17</i>(3), 249–255.</li>
      <li>Tulving, E. y Thomson, D. M. (1973). Encoding specificity and retrieval processes in episodic memory. <i>Psychological Review, 80</i>(5), 352–373.</li>
      <li>Twomey, C. y Kroneisen, M. (2021). The effectiveness of the loci method as a mnemonic device: Meta-analysis. <i>Quarterly Journal of Experimental Psychology, 74</i>(8), 1317–1326.</li>
    </ul></div>`;
  }

  /* ---------- AJUSTES ---------- */
  function ajustes() {
    app.innerHTML = `<h1>Progreso</h1><div class="card">
      <p>Tu progreso vive solo en este navegador. Para pasarlo a otro dispositivo, expórtalo aquí e impórtalo allá.</p>
      <div class="row"><button class="btn pri" id="ex">Exportar progreso</button><label class="btn">Importar<input type="file" id="im" accept=".json" hidden></label><span class="spacer"></span><button class="btn" id="rs" style="color:var(--bad)">Reiniciar todo</button></div></div>`;
    document.getElementById('ex').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(st, null, 1)], { type: 'application/json' })); a.download = 'progreso-guion-' + todayKey() + '.json'; a.click(); };
    document.getElementById('im').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { try { st = Object.assign(blank(), JSON.parse(t)); save(); toast('Progreso importado'); } catch (err) { toast('Archivo no válido'); } }); };
    document.getElementById('rs').onclick = () => { if (confirm('¿Borrar todo tu progreso? No se puede deshacer.')) { st = blank(); save(); toast('Progreso reiniciado'); } };
  }

  app.addEventListener('click', e => {
    const img = e.target.closest('.sl-img img'); if (!img || e.target.closest('.plist')) return;
    const ov = document.createElement('div'); ov.className = 'zoom'; ov.innerHTML = `<img src="${img.getAttribute('src')}" alt=""><span>Toca para cerrar</span>`;
    ov.onclick = () => ov.remove(); document.body.appendChild(ov);
  });
  route();
})();
