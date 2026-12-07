/* CE353 Homework front end. Two back ends with the same shape: Demo (this browser only) and Live (Google Apps Script). */
(function () {
  'use strict';
  var CFG = window.HW, E = window.Engine5 || null, $ = function (id) { return document.getElementById(id); };
  var qs = new URLSearchParams(location.search);
  var DEMO = !CFG.apiUrl;
  var DUR = (qs.get('mins') ? parseFloat(qs.get('mins')) : CFG.durationMin) * 60000;
  var DEADLINE = Date.parse(CFG.deadline);
  var CLOSED_FORCED = qs.get('closed') === '1';

  /* ---------------- Demo back end (this browser only; no class list check) ---------------- */
  var Demo = {
    now: function () { return CLOSED_FORCED ? DEADLINE + 3600e3 : Date.now(); },
    get: function (k) { try { return JSON.parse(localStorage.getItem('hw5demo:' + k) || 'null'); } catch (e) { return null; } },
    set: function (k, o) { try { localStorage.setItem('hw5demo:' + k, JSON.stringify(o)); } catch (e) {} },
    rnd: function () { return Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2); },
    enroll: function (idx, name, pin) {
      if (Demo.get('acct:' + idx)) return Promise.resolve({ error: 'This index number is already registered. Sign in with your PIN.' });
      var dev = Demo.rnd(); Demo.set('acct:' + idx, { name: name, pin: pin, devs: [dev] });
      return Promise.resolve({ ok: true, dev: dev, who: name, index: idx });
    },
    login: function (idx, pin, dev) {
      var a = Demo.get('acct:' + idx); if (!a) return Promise.resolve({ error: 'No account yet. Choose Register to create one.' });
      if (dev && a.devs.indexOf(dev) >= 0) return Promise.resolve({ ok: true, dev: dev, who: a.name, index: idx });
      if (pin && pin === a.pin) { var d = Demo.rnd(); a.devs.push(d); Demo.set('acct:' + idx, a); return Promise.resolve({ ok: true, dev: d, who: a.name, index: idx }); }
      return Promise.resolve({ error: pin ? 'Wrong PIN.' : 'Please sign in again.', signedOut: !pin });
    },
    sess: function (idx) { var s = Demo.get('sess:' + idx); if (s && !s.submitted && Demo.now() >= Math.min(s.start + DUR, DEADLINE)) { s.submitted = true; Demo.set('sess:' + idx, s); } return s; },
    results: function (idx, s) {
      var m = E.mark(idx, (s && s.answers) || {}), released = Demo.now() >= DEADLINE;
      return { released: released, score: m.score, of: m.of, per: m.per, prior: [{ name: 'Homework 1', score: null, of: null }, { name: 'Homework 2', score: null, of: null }, { name: 'Homework 3', score: null, of: null }, { name: 'Homework 4', score: null, of: null }, { name: CFG.title, score: released ? m.score : null, of: m.of, current: true }] };
    },
    home: function (idx, dev) {
      return Demo.login(idx, null, dev).then(function (a) {
        if (a.error) return a;
        var s = Demo.sess(idx), now = Demo.now(), st = 'open', ends = null;
        if (s) { if (s.submitted) st = 'submitted'; else { st = 'running'; ends = Math.min(s.start + DUR, DEADLINE); } } else if (now >= DEADLINE) st = 'closed';
        return { ok: true, who: a.who, now: now, hw: { title: CFG.title, state: st, endsAt: ends, deadline: DEADLINE }, results: Demo.results(idx, s) };
      });
    },
    start: function (idx, dev) {
      return Demo.login(idx, null, dev).then(function (a) {
        if (a.error) return a;
        var now = Demo.now(), s = Demo.sess(idx);
        if (!s) { if (now >= DEADLINE) return { error: 'The homework has closed.' }; s = { start: now, submitted: false, answers: {} }; Demo.set('sess:' + idx, s); }
        if (s.submitted) return { mode: 'home' };
        return { mode: 'exam', title: CFG.title, now: now, endsAt: Math.min(s.start + DUR, DEADLINE), who: a.who, token: idx, answers: s.answers, paper: E.publicView(idx) };
      });
    },
    adminCheck: function (key) { return Promise.resolve(key === 'admin' ? { ok: true } : { error: 'Wrong lecturer password. (Demo password: admin)' }); },
    adminStats: function () { var n = 0, st = 0; try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf('hw5demo:acct:') === 0) n++; if (k.indexOf('hw5demo:sess:') === 0) st++; } } catch (e) {} return Promise.resolve({ ok: true, title: CFG.title, deadline: DEADLINE, roster: n, registered: n, started: st, finished: 0, mean: null, flagged: [], flaggedCount: 0 }); },
    adminPreview: function (key, idx, ans) { var i = /^\d{5,10}$/.test(idx) ? idx : '0000000'; return Promise.resolve({ ok: true, index: i, title: CFG.title, paper: ans ? E.adminView(i) : E.publicView(i) }); },
    adminStudent: function (key, idx) { var a = Demo.get('acct:' + idx); return Promise.resolve(a ? { ok: true, name: a.name, registered: true, state: Demo.get('sess:' + idx) ? 'started' : 'not started', score: 0, per: [], activity: [] } : { error: 'Index number not on the class list (demo: only registered students).' }); },
    log: function () { return Promise.resolve({ ok: true }); },
    save: function (tok, answers) { var s = Demo.sess(tok); if (s && !s.submitted) { s.answers = answers; Demo.set('sess:' + tok, s); return Promise.resolve({ ok: true }); } return Promise.resolve({ ok: false, closed: true }); },
    submit: function (tok, answers) { var s = Demo.get('sess:' + tok); if (s) { s.answers = answers; s.submitted = true; Demo.set('sess:' + tok, s); } return Promise.resolve({ ok: true }); }
  };
  /* ---------------- Live back end (Google Apps Script web app) ---------------- */
  var Live = {
    call: function (body) { return fetch(CFG.apiUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ hw: 5 }, body)) }).then(function (r) { return r.json(); }); },
    enroll: function (idx, name, pin) { return Live.call({ action: 'enroll', index: idx, name: name, pin: pin }); },
    login: function (idx, pin, dev) { return Live.call({ action: 'login', index: idx, pin: pin, dev: dev }); },
    home: function (idx, dev) { return Live.call({ action: 'home', index: idx, dev: dev }); },
    start: function (idx, dev) { return Live.call({ action: 'start', index: idx, dev: dev }); },
    adminCheck: function (key) { return Live.call({ action: 'admin_check', key: key }); },
    adminStats: function (key) { return Live.call({ action: 'admin_stats', key: key }); },
    adminPreview: function (key, idx, ans) { return Live.call({ action: 'admin_preview', key: key, index: idx, answers: !!ans }); },
    adminStudent: function (key, idx) { return Live.call({ action: 'admin_student', key: key, index: idx }); },
    log: function (tok, ev) { return Live.call({ action: 'log', token: tok, events: ev }); },
    save: function (tok, a) { return Live.call({ action: 'save', token: tok, answers: a }); },
    submit: function (tok, a) { return Live.call({ action: 'submit', token: tok, answers: a }); }
  };
  var API = DEMO ? Demo : Live;

  /* ---------------- helpers ---------------- */
  var S = { idx: '', dev: '', name: '', token: '', ends: 0, offset: 0, pre: [], answers: {}, tick: null, dirty: false, saving: null, done: false, hw: null, homeTick: null };
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem('hw_' + k); if (v === null) localStorage.removeItem('hw_' + k); else localStorage.setItem('hw_' + k, v); } catch (e) {} return null; }
  function show(id) { ['login', 'home', 'exam', 'admin'].forEach(function (x) { $(x).classList.toggle('hidden', x !== id); }); window.scrollTo(0, 0); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(ms) { ms = Math.max(0, ms); var s = Math.floor(ms / 1000); return Math.floor(s / 3600) + ':' + pad(Math.floor(s % 3600 / 60)) + ':' + pad(s % 60); }
  function sheet(h, p, ok, no) {
    return new Promise(function (res) {
      $('sheetH').textContent = h; $('sheetP').textContent = p; $('sheetOk').textContent = ok; $('sheetNo').textContent = no || ''; $('sheetNo').classList.toggle('hidden', !no);
      $('sheet').classList.remove('hidden');
      $('sheetOk').onclick = function () { $('sheet').classList.add('hidden'); res(true); };
      $('sheetNo').onclick = function () { $('sheet').classList.add('hidden'); res(false); };
    });
  }
  function busy(btn, on, label) { btn.disabled = on; btn.textContent = on ? 'Please wait' : label; }
  var NOCONN = 'No connection. Check your internet and try again.';

  /* ---------------- register / sign in ---------------- */
  function showLogin(mode) { clearInterval(S.homeTick); S.preview = false; $('regForm').classList.toggle('hidden', mode !== 'register'); $('signForm').classList.toggle('hidden', mode !== 'signin'); $('admForm').classList.toggle('hidden', mode !== 'admin'); var i = ls('idx'); if (i) $('sIdx').value = i; show('login'); }
  $('toSign').onclick = function () { showLogin('signin'); }; $('toReg').onclick = function () { showLogin('register'); };
  $('regForm').addEventListener('submit', function (e) {
    e.preventDefault(); var idx = $('rIdx').value.trim().replace(/\s+/g, ''), name = $('rNm').value.trim().replace(/\s+/g, ' '), pin = $('rPin').value.trim(), btn = e.target.querySelector('button'); $('regErr').textContent = '';
    if (!/^\d{5,10}$/.test(idx)) { $('regErr').textContent = 'Enter your index number using digits only.'; return; }
    if (name.length < 5 || name.indexOf(' ') < 0) { $('regErr').textContent = 'Enter your full name as it appears on the class list.'; return; }
    if (!/^\d{4,8}$/.test(pin)) { $('regErr').textContent = 'Choose a PIN of 4 to 8 digits.'; return; }
    busy(btn, true); API.enroll(idx, name, pin).then(function (r) { busy(btn, false, 'Register'); if (r.error) { $('regErr').textContent = r.error; return; } ls('idx', idx); ls('dev', r.dev); S.idx = idx; S.dev = r.dev; $('rPin').value = ''; loadHome(); }).catch(function () { busy(btn, false, 'Register'); $('regErr').textContent = NOCONN; });
  });
  $('signForm').addEventListener('submit', function (e) {
    e.preventDefault(); var idx = $('sIdx').value.trim().replace(/\s+/g, ''), pin = $('sPin').value.trim(), btn = e.target.querySelector('button'); $('signErr').textContent = '';
    if (!/^\d{5,10}$/.test(idx)) { $('signErr').textContent = 'Enter your index number using digits only.'; return; }
    if (!pin) { $('signErr').textContent = 'Enter your PIN.'; return; }
    busy(btn, true); API.login(idx, pin, ls('idx') === idx ? ls('dev') : null).then(function (r) { busy(btn, false, 'Sign in'); if (r.error) { $('signErr').textContent = r.error; if (r.noAccount) setTimeout(function () { showLogin('register'); $('rIdx').value = idx; }, 1200); return; } ls('idx', idx); ls('dev', r.dev); S.idx = idx; S.dev = r.dev; $('sPin').value = ''; loadHome(); }).catch(function () { busy(btn, false, 'Sign in'); $('signErr').textContent = NOCONN; });
  });
  $('signOut').onclick = function () { ls('dev', null); S.dev = ''; showLogin('signin'); };

  /* ---------------- home ---------------- */
  function loadHome() {
    stopMon(); clearInterval(S.homeTick);
    API.home(S.idx, S.dev).then(function (r) {
      if (r.error) { if (r.signedOut) ls('dev', null); showLogin(ls('idx') ? 'signin' : 'register'); if (r.error && !r.signedOut) $('signErr').textContent = r.error; return; }
      S.name = r.who; S.offset = r.now - Date.now(); S.hw = r.hw; renderHome(r); show('home');
    }).catch(function () { showLogin('signin'); $('signErr').textContent = NOCONN; });
  }
  function dateText(ms) { try { return new Date(ms).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' (Ghana time)'; } catch (e) { return CFG.deadlineText; } }
  function renderHome(r) {
    var first = String(S.name).split(',').pop().trim().split(' ')[0] || ''; first = first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
    $('hWho').textContent = S.name + ' · ' + S.idx; $('hHello').textContent = first ? 'Hello, ' + first : 'Homework';
    var hw = r.hw, c = '', dl = dateText(hw.deadline);
    if (hw.state === 'notyet') c = '<h2>' + esc(hw.title) + '</h2><p>' + esc(CFG.subtitle || '') + '</p><p>Opens ' + esc(dateText(hw.opens)) + '.</p><p>Closes ' + esc(dl) + '.</p><p>You will have 60 minutes from the moment you start. If you start less than an hour before closing, your time ends at the closing time.</p>';
    else if (hw.state === 'open') c = '<h2>' + esc(hw.title) + '</h2><p>' + esc(CFG.subtitle || '') + '</p><p>Closes ' + esc(dl) + '.</p><p>You have ' + Math.round(DUR / 60000) + ' minutes from the moment you start: 60 multiple-choice questions. If you start less than an hour before closing, your time ends at the closing time.</p><p>While the homework is open, leaving the page, switching window or tab, and copying, pasting or printing are recorded and shown to your lecturer.</p><button class="btn" id="goStart">Start ' + esc(hw.title) + '</button>';
    else if (hw.state === 'running') c = '<h2>' + esc(hw.title) + '</h2><p>In progress. Time left</p><div class="big" id="hLeft">' + fmt(hw.endsAt - (Date.now() + S.offset)) + '</div><button class="btn" id="goStart">Continue</button>';
    else if (hw.state === 'submitted') c = '<h2>' + esc(hw.title) + '</h2><p>Submitted. ' + (r.results.released ? 'Your marks are below.' : 'Your marks appear here after the homework closes on ' + esc(dl) + '.') + '</p>';
    else c = '<h2>' + esc(hw.title) + '</h2><p>This homework has closed. You did not start it.</p>';
    $('hwCard').innerHTML = c;
    if ($('goStart')) $('goStart').onclick = startFlow;
    if (hw.state === 'notyet') S.homeTick = setInterval(function () { if (Date.now() + S.offset >= hw.opens) loadHome(); }, 15000);
    if (hw.state === 'running') S.homeTick = setInterval(function () { var left = hw.endsAt - (Date.now() + S.offset); if ($('hLeft')) $('hLeft').textContent = fmt(left); if (left <= 0) loadHome(); }, 1000);
    var R = r.results;
    $('mPrior').innerHTML = '<tr><th>Homework</th><th class="r">Marks</th></tr>' + R.prior.map(function (x) { var m = x.score == null ? '<span class="note">' + (x.current && !R.released ? 'after closing' : 'not recorded') + '</span>' : x.score + (x.of ? ' / ' + x.of : ''); return '<tr><td>' + esc(x.name) + (x.current ? ' <span class="note">· this one</span>' : '') + '</td><td class="r">' + m + '</td></tr>'; }).join('');
    $('mDetail').innerHTML = R.released && hw.state !== 'closed' ? '<div class="h3">' + esc(hw.title) + ' by section</div><div class="score">' + R.score + '<small> / ' + R.of + '</small></div><table><tr><th>Section</th><th class="r">Marks</th></tr>' + R.per.map(function (x) { return '<tr><td>' + x.p + '. ' + esc(x.title) + '</td><td class="r">' + x.score + ' / ' + x.of + '</td></tr>'; }).join('') + '</table>' : '';
  }
  function startFlow() {
    var running = S.hw && S.hw.state === 'running';
    var go = running ? Promise.resolve(true) : sheet('Start ' + S.hw.title + '?', 'Your ' + Math.round(DUR / 60000) + ' minutes begin now and cannot be paused. If you start late, your time ends at the closing time. Leaving the page, switching window or tab, and copying, pasting or printing are recorded and shown to your lecturer.', 'Start now', 'Not yet');
    go.then(function (ok) { if (!ok) return; API.start(S.idx, S.dev).then(function (r) { if (r.error) { sheet('Cannot start', r.error, 'OK'); return; } if (r.mode === 'exam') startExam(r); else loadHome(); }).catch(function () { sheet('No connection', NOCONN, 'OK'); }); });
  }

  /* ---------------- exam (multiple choice) ---------------- */
  var LET = ['A', 'B', 'C', 'D'];
  function startExam(r) {
    S.token = r.token; S.ends = r.endsAt; S.paper = r.paper; S.answers = r.answers || {}; S.done = false; S.offset = (r.now || Date.now()) - Date.now(); clearInterval(S.homeTick);
    $('who').textContent = S.preview ? 'Lecturer preview' : (r.title || S.hw.title); show('exam');
    var h = '<div class="sec"><div class="eyebrow">' + esc(r.title || S.hw.title || '') + '</div><h2>Instructions</h2><div class="pre noselect">' + (CFG.rules || '') + '</div></div>';
    S.paper.secs.forEach(function (sec, si) {
      h += '<div class="sec qsec">';
      sec.qs.forEach(function (q) {
        var v = S.answers[q.qid];
        h += '<div class="mq" id="q' + q.qid + '"><div class="mn">' + q.n + '</div><div class="mb"><div class="t noselect">' + esc(q.stem) + '</div><div class="opts">';
        q.opts.forEach(function (o, k) {
          h += '<label class="opt' + (v === k ? ' on' : '') + (q.ans === k ? ' key' : '') + '"><input type="radio" name="q' + q.qid + '" data-q="' + q.qid + '" value="' + k + '"' + (v === k ? ' checked' : '') + '><span class="L">' + LET[k] + '</span><span class="ot noselect">' + esc(o) + '</span></label>';
        });
        h += '</div>' + (q.sol ? '<div class="ans"><b>Key: ' + LET[q.ans] + '</b> · ' + esc(q.bloom) + ' · ' + esc(q.sol) + '</div>' : '') + '</div></div>';
      });
      h += '</div>';
    });
    h += S.preview ? '<div class="foot"><p>Preview only. Nothing is saved.</p><button class="btn" id="finish">Close preview</button></div>' : '<div class="foot"><p>Choose one option for each question. There is no penalty for a wrong answer.</p><p>Everything saves automatically.</p><button class="btn" id="finish">Finish and submit</button></div>';
    $('paper').innerHTML = h; renderMath();
    $('paper').onchange = onPick; $('finish').onclick = finish;
    startMon(); updateCount(); clearInterval(S.tick);
    if (S.preview) { $('timer').textContent = 'Preview'; $('count').textContent = 'No timer, nothing saved'; $('progBar').style.width = '0'; } else { S.tick = setInterval(tick, 500); tick(); }
  }
  function renderMath() { try { if (window.renderMathInElement) window.renderMathInElement($('paper'), { delimiters: [{ left: '$', right: '$', display: false }], throwOnError: false }); } catch (e) {} }
  function onPick(e) {
    var t = e.target; if (!t || t.type !== 'radio') return;
    var q = +t.dataset.q, k = +t.value; S.answers[q] = k;
    var box = $('q' + q); if (box) Array.prototype.forEach.call(box.querySelectorAll('.opt'), function (l, i) { l.classList.toggle('on', i === k); });
    if (S.preview) return;
    S.dirty = true; $('saved').textContent = ''; updateCount();
    clearTimeout(S.saving); S.saving = setTimeout(save, DEMO ? 900 : 8000);
  }
  function answered() { var n = 0, tot = S.paper.total, miss = []; S.paper.secs.forEach(function (s) { s.qs.forEach(function (q) { if (S.answers[q.qid] != null) n++; else miss.push(q.n); }); }); miss.sort(function (a, b) { return a - b; }); return [n, tot, miss]; }
  function updateCount() { var a = answered(); $('count').textContent = a[0] + ' of ' + a[1] + ' answered'; $('progBar').style.width = (a[1] ? a[0] / a[1] * 100 : 0) + '%'; }
  function save() {
    if (!S.dirty || S.done) return Promise.resolve();
    S.dirty = false;
    return API.save(S.token, S.answers).then(function (r) { if (r && r.closed) timeUp(); else $('saved').textContent = 'Saved'; }).catch(function () { S.dirty = true; $('saved').textContent = 'Not saved'; });
  }
  function tick() { var left = S.ends - (Date.now() + S.offset); $('timer').textContent = fmt(left); $('timer').classList.toggle('low', left < 5 * 60000); if (left <= 0) timeUp(); }
  function timeUp() {
    if (S.done) return; S.done = true; clearInterval(S.tick); clearTimeout(S.saving);
    API.submit(S.token, S.answers).then(function () { return sheet('Time is up', 'Your answers have been submitted.', 'Done'); }).then(loadHome);
  }
  function finish() {
    if (S.preview) { S.preview = false; $('paper').innerHTML = ''; show('admin'); return; }
    var a = answered();
    sheet('Submit your answers?', a[0] + ' of ' + a[1] + ' answered.' + (a[2].length ? ' Not answered: ' + a[2].slice(0, 20).join(', ') + (a[2].length > 20 ? ' and more' : '') + '.' : '') + ' You cannot change your answers after submitting.', 'Submit', 'Keep working').then(function (ok) {
      if (!ok) return; S.done = true; clearInterval(S.tick); clearTimeout(S.saving);
      API.submit(S.token, S.answers).then(function () { return sheet('Submitted', 'Your answers are saved. Your marks appear on the home page after the closing time.', 'Done'); }).then(loadHome);
    });
  }
  window.addEventListener('beforeunload', function (e) { if (S.dirty && !S.done) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------------- lecturer ---------------- */
  $('toAdmin').onclick = function () { showLogin('admin'); }; $('admBack').onclick = function () { showLogin(ls('idx') ? 'signin' : 'register'); };
  function akey() { try { return sessionStorage.getItem('hw_akey') || ''; } catch (e) { return ''; } }
  $('admForm').addEventListener('submit', function (e) {
    e.preventDefault(); var k = $('aKey').value, btn = e.target.querySelector('button'); $('admErr').textContent = '';
    busy(btn, true); API.adminCheck(k).then(function (r) { busy(btn, false, 'Open lecturer view'); if (r.error) { $('admErr').textContent = r.error; return; } try { sessionStorage.setItem('hw_akey', k); } catch (x) {} $('aKey').value = ''; loadAdmin(); }).catch(function () { busy(btn, false, 'Open lecturer view'); $('admErr').textContent = NOCONN; });
  });
  function loadAdmin() {
    API.adminStats(akey()).then(function (r) {
      if (r.error) { showLogin('admin'); $('admErr').textContent = r.error; return; }
      $('aTitle').textContent = r.title;
      var row = function (a, b) { return '<tr><td>' + a + '</td><td class="r">' + b + '</td></tr>'; };
      $('aStats').innerHTML = '<table>' + row('On the class list', r.roster) + row('Registered', r.registered) + row('Started', r.started) + row('Finished', r.finished) + row('Mean score of those finished', r.mean == null ? 'n/a' : r.mean.toFixed(1) + ' / 60') + row('Closes', esc(dateText(r.deadline))) + '</table>';
      var fl = r.flagged || [];
      $('aFlags').innerHTML = fl.length ? '<table class="flagtab"><tr><th>Index</th><th>Name</th><th class="r">Times away</th><th class="r">Seconds away</th><th class="r">Copy / print</th></tr>' + fl.map(function (x) { return '<tr><td>' + esc(x.index) + '</td><td>' + esc(x.name) + '</td><td class="r">' + x.count + '</td><td class="r">' + x.secs + '</td><td class="r">' + x.other + '</td></tr>'; }).join('') + '</table><p class="note">' + (r.flaggedCount || fl.length) + ' student(s) have any activity recorded. Short absences can be innocent (a notification, an alert). Look at the pattern and the length.</p>' : '<p class="note">Nothing recorded yet.</p>';
      show('admin');
    }).catch(function () { showLogin('admin'); $('admErr').textContent = NOCONN; });
  }
  function actHtml(r) {
    var a = r.activity || []; if (!a.length) return '<br><span class="note">No activity recorded.</span>';
    var away = a.filter(function (x) { return x.t === 'away'; }), other = a.filter(function (x) { return x.t !== 'away'; });
    var tot = away.reduce(function (m, x) { return m + x.d; }, 0);
    var tm = function (ms) { var d = new Date(ms); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds()); };
    return '<br><br><b>Activity</b>: left the page ' + away.length + ' time(s), ' + Math.round(tot / 1000) + ' s in total; ' + other.length + ' other event(s).<br>' + a.map(function (x) { return tm(x.at) + ' ' + esc(x.t) + (x.t === 'away' ? ' ' + Math.round(x.d / 1000) + ' s' : '') + (x.x ? ' ' + esc(x.x) : ''); }).join('<br>');
  }
  $('pGo').onclick = function () {
    var idx = $('pIdx').value.trim().replace(/\s+/g, ''), btn = $('pGo'); busy(btn, true);
    API.adminPreview(akey(), idx, $('pAns').checked).then(function (r) { busy(btn, false, 'Open preview'); if (r.error) { sheet('Cannot open preview', r.error, 'OK'); return; } S.preview = true; S.hw = { title: r.title }; startExam({ paper: r.paper, answers: {}, title: r.title }); }).catch(function () { busy(btn, false, 'Open preview'); sheet('No connection', NOCONN, 'OK'); });
  };
  $('lGo').onclick = function () {
    var idx = $('lIdx').value.trim().replace(/\s+/g, ''); $('lOut').textContent = '';
    API.adminStudent(akey(), idx).then(function (r) { $('lOut').innerHTML = r.error ? esc(r.error) : '<b>' + esc(r.name) + '</b><br>Registered: ' + (r.registered ? 'yes' : 'no') + '<br>Status: ' + esc(r.state) + (r.per && r.per.length ? '<br>Score: ' + r.score + ' / 60 (' + r.per.map(function (x) { return x.score; }).join(', ') + ')' : '') + actHtml(r); });
  };
  $('aOut').onclick = function () { try { sessionStorage.removeItem('hw_akey'); } catch (e) {} showLogin(ls('idx') ? 'signin' : 'register'); };

  /* ---------------- exam integrity (recorded for the lecturer; students are told) ---------------- */
  var MON = { on: false, q: [], away: null, timer: null };
  function inExam() { return !$('exam').classList.contains('hidden') && !S.preview; }
  function monLog(type, dur, x) { if (!MON.on) return; MON.q.push({ t: type, at: Date.now(), d: dur || 0, x: x || '' }); clearTimeout(MON.timer); MON.timer = setTimeout(monFlush, 4000); }
  function monFlush() { if (!MON.q.length || !S.token || S.preview) return; var b = MON.q.splice(0, 80); API.log(S.token, b).catch(function () { MON.q = b.concat(MON.q); }); }
  function awayStart() { if (MON.on && MON.away === null) MON.away = Date.now(); }
  function awayEnd() { if (MON.on && MON.away !== null && document.visibilityState === 'visible' && document.hasFocus()) { var d = Date.now() - MON.away; MON.away = null; if (d >= 1000) monLog('away', d); monFlush(); } }
  window.addEventListener('blur', awayStart); window.addEventListener('focus', awayEnd);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') awayStart(); else awayEnd(); });
  function setWm(text) {
    var svg = "<svg xmlns='http://www.w3.org/2000/svg' width='380' height='240'><text x='190' y='125' text-anchor='middle' transform='rotate(-24 190 120)' font-family='Arial' font-size='21' fill='black' fill-opacity='0.07'>" + text.replace(/[<&>']/g, '') + "</text></svg>";
    $('wm').style.backgroundImage = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")'; $('wm').classList.remove('hidden');
  }
  function startMon() {
    MON.on = !S.preview; MON.q = []; MON.away = null; setWm(S.preview ? 'LECTURER PREVIEW' : (S.idx + '  ' + String(S.name).split(',')[0]));
  }
  function stopMon() { monFlush(); MON.on = false; $('wm').classList.add('hidden'); }
  ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      if (!inExam()) return; var t = e.target, isIn = t && t.closest && t.closest('input');
      if (isIn && (ev === 'selectstart' || ev === 'copy' || ev === 'cut')) return;
      e.preventDefault(); monLog(ev);
    });
  });
  document.addEventListener('paste', function (e) { if (inExam()) { e.preventDefault(); monLog('paste'); } });
  document.addEventListener('keydown', function (e) {
    if (!inExam()) return; var k = String(e.key || '').toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (k === 'printscreen') { monLog('printscreen'); try { navigator.clipboard.writeText(' '); } catch (x) {} return; }
    if ((mod && ['p', 's', 'u'].indexOf(k) >= 0) || k === 'f12' || (mod && e.shiftKey && ['i', 'j', 'c'].indexOf(k) >= 0)) { e.preventDefault(); monLog('shortcut', 0, k); }
  });
  window.addEventListener('beforeprint', function () { if (inExam()) monLog('print'); });

  /* ---------------- start ---------------- */
  var i0 = ls('idx'), d0 = ls('dev');
  if (i0 && d0) { S.idx = i0; S.dev = d0; loadHome(); } else showLogin(i0 ? 'signin' : 'register');
})();
