/* Shared behaviour for every page: analytics, path choice, tabs, contact form, opening status, edit mode loader. */
(function () {
  'use strict';
  var S = window.SITE || {};
  var settings = S.settings || {};
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------- Analytics (PostHog, EU cloud, no cookies) ---------- */
  var queue = [];
  if (settings.posthogKey) {
    /* Official PostHog loader snippet */
    !function (t, e) { var o, n, p, r; e.__SV || (window.posthog = e, e._i = [], e.init = function (i, s, a) { function g(t, e) { var o = e.split('.'); 2 == o.length && (t = t[o[0]], e = o[1]), t[e] = function () { t.push([e].concat(Array.prototype.slice.call(arguments, 0))); }; } (p = t.createElement('script')).type = 'text/javascript', p.crossOrigin = 'anonymous', p.async = !0, p.src = s.api_host.replace('.i.posthog.com', '-assets.i.posthog.com') + '/static/array.js', (r = t.getElementsByTagName('script')[0]).parentNode.insertBefore(p, r); var u = e; for (void 0 !== a ? u = e[a] = [] : a = 'posthog', u.people = u.people || [], u.toString = function (t) { var e = 'posthog'; return 'posthog' !== a && (e += '.' + a), t || (e += ' (stub)'), e; }, u.people.toString = function () { return u.toString(1) + '.people (stub)'; }, o = 'init capture register register_once unregister identify reset opt_in_capturing opt_out_capturing has_opted_out_capturing onFeatureFlags getFeatureFlag isFeatureEnabled reloadFeatureFlags'.split(' '), n = 0; n < o.length; n++)g(u, o[n]); e._i.push([i, s, a]); }, e.__SV = 1); }(document, window.posthog || []);
    window.posthog.init(settings.posthogKey, {
      api_host: settings.posthogHost || 'https://eu.i.posthog.com',
      persistence: 'memory',            /* no cookies, no localStorage: nothing stored on the device */
      person_profiles: 'identified_only',
      disable_session_recording: true,
      capture_pageview: true,
      autocapture: true
    });
    window.posthog.register({ variant: S.variant });
  }
  function track(name, props) {
    props = props || {};
    props.variant = S.variant;
    queue.push([name, props]);
    if (window.posthog && window.posthog.capture) window.posthog.capture(name, props);
    if (/[?&]debug/.test(location.search)) console.log('[track]', name, props);
  }

  /* ---------- Path: physio or training ---------- */
  var root = document.documentElement;
  function getPath() { return root.getAttribute('data-path') || ''; }
  function setPath(p, source) {
    if (p !== 'physio' && p !== 'training') return;
    var changed = getPath() !== p;
    root.setAttribute('data-path', p);
    try { sessionStorage.setItem('path', p); } catch (e) { /* private mode */ }
    $$('[data-contact-form]').forEach(function (f) {
      var r = $('input[name="path"][value="' + p + '"]', f);
      if (r) r.checked = true;
      var ta = $('textarea[name="message"]', f);
      if (ta && S.placeholders) ta.placeholder = S.placeholders[p] || '';
    });
    $$('[data-set-path]').forEach(function (b) {
      var on = b.getAttribute('data-set-path') === p;
      b.classList.toggle('is-active', on);
      if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (changed) {
      track('path_selected', { path: p, source: source || 'unknown' });
      document.dispatchEvent(new CustomEvent('path:change', { detail: { path: p, source: source } }));
    }
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-set-path]');
    if (b && !root.classList.contains('is-editing')) setPath(b.getAttribute('data-set-path'), b.getAttribute('data-pos') || 'button');
    var tr = ev.target.closest('[data-track]');
    if (tr) track(tr.getAttribute('data-track'), { target: tr.getAttribute('data-target') || '', pos: tr.getAttribute('data-pos') || '', path: getPath() });
    var pf = ev.target.closest('[data-prefill]');
    if (pf) prefill(pf.getAttribute('data-prefill'));
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.matches('[data-contact-form] input[name="path"]')) setPath(ev.target.value, 'form');
  });

  /* ---------- Tabs: chips switching one detail panel ---------- */
  function activateTab(group, id, silent) {
    $$('[data-tab]', group).forEach(function (t) {
      if (t.closest('[data-tabs]') !== group) return;
      var on = t.getAttribute('data-tab') === id;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    $$('[data-panel]', group).forEach(function (p) {
      if (p.closest('[data-tabs]') !== group) return;
      p.hidden = p.getAttribute('data-panel') !== id;
    });
    group.setAttribute('data-active', id);
    if (group.id) {
      $$('[data-match-for="' + group.id + '"]').forEach(function (list) {
        $$('[data-skills]', list).forEach(function (el) {
          var has = (' ' + el.getAttribute('data-skills') + ' ').indexOf(' ' + id + ' ') > -1;
          el.classList.toggle('is-match', has);
        });
        list.classList.add('has-match');
      });
    }
    group.dispatchEvent(new CustomEvent('tabs:change', { bubbles: true, detail: { id: id } }));
    if (!silent) track('tab_selected', { group: group.id || group.getAttribute('data-tabs') || '', tab: id, path: getPath() });
  }
  $$('[data-tabs]').forEach(function (group) {
    var tabs = $$('[data-tab]', group).filter(function (t) { return t.closest('[data-tabs]') === group; });
    tabs.forEach(function (t) { t.setAttribute('role', 'tab'); });
    var list = tabs[0] && tabs[0].parentElement;
    if (list) list.setAttribute('role', 'tablist');
    group.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-tab]');
      if (t && t.closest('[data-tabs]') === group && !root.classList.contains('is-editing')) activateTab(group, t.getAttribute('data-tab'));
    });
    group.addEventListener('keydown', function (ev) {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      var i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      var n = tabs[(i + (ev.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      n.focus(); activateTab(group, n.getAttribute('data-tab'));
    });
    var first = group.getAttribute('data-default') || (tabs[0] && tabs[0].getAttribute('data-tab'));
    if (first && group.getAttribute('data-default') !== 'none') activateTab(group, first, true);
  });

  /* ---------- Opening status ---------- */
  function openStatus() {
    var days = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
    var table = {};
    ((S.site && S.site.hours) || []).forEach(function (h) {
      var m = /(\d\d):(\d\d)\D+(\d\d):(\d\d)/.exec(h.time); if (!m) return;
      var span = h.days.split(/\s*[–-]\s*/);
      var a = days.indexOf(span[0].trim()), b = days.indexOf((span[1] || span[0]).trim());
      if (a < 0 || b < 0) return;
      for (var d = a; ; d = (d + 1) % 7) { table[d] = { from: +m[1] * 60 + +m[2], to: +m[3] * 60 + +m[4], t0: m[1] + ':' + m[2], t1: m[3] + ':' + m[4], note: h.note || '' }; if (d === b) break; }
    });
    var now = new Date(), d = now.getDay(), min = now.getHours() * 60 + now.getMinutes(), today = table[d];
    if (today && min >= today.from && min < today.to) return { open: true, text: 'Jetzt geöffnet bis ' + today.t1 + (today.note ? ' (' + today.note + ')' : '') };
    if (today && min < today.from) return { open: false, text: 'Öffnet heute ' + today.t0 };
    for (var i = 1; i <= 7; i++) { var n = table[(d + i) % 7]; if (n) return { open: false, text: 'Öffnet ' + (i === 1 ? 'morgen' : days[(d + i) % 7]) + ' ' + n.t0 }; }
    return null;
  }
  var st = openStatus();
  $$('[data-open-status]').forEach(function (el) { if (st) { el.textContent = st.text; el.classList.toggle('is-open', st.open); } });

  /* ---------- Contact form ---------- */
  function prefill(text) {
    $$('[data-contact-form] textarea[name="message"]').forEach(function (ta) { ta.value = text; });
  }
  $$('[data-contact-form]').forEach(function (form) {
    var hasKey = !!settings.web3formsKey;
    $$('[data-send]', form).forEach(function (b) {
      var kind = b.getAttribute('data-send');
      b.hidden = hasKey ? kind !== 'form' : kind === 'form';
    });
    var started = false;
    form.addEventListener('input', function () { if (!started) { started = true; track('form_started', { path: getPath() }); } });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (root.classList.contains('is-editing')) return;
      var how = (ev.submitter && ev.submitter.getAttribute('data-send')) || (hasKey ? 'form' : 'whatsapp');
      var err = $('.cf-error', form), ok = $('.cf-success', form);
      var data = new FormData(form);
      var name = (data.get('name') || '').trim(), reach = (data.get('reach') || '').trim(), msg = (data.get('message') || '').trim();
      var path = data.get('path') || getPath();
      var fail = function (text) { err.textContent = text; err.hidden = false; };
      err.hidden = true;
      if (data.get('botcheck')) return;
      if (!path) return fail('Bitte wählen Sie Physiotherapie oder Trainingstherapie.');
      if (!name) return fail('Bitte geben Sie Ihren Namen an.');
      if (!reach || !/@|\d{5,}/.test(reach.replace(/[\s/()-]/g, ''))) return fail('Bitte geben Sie eine Telefonnummer oder E-Mail-Adresse an.');
      if (!data.get('consent')) return fail('Bitte stimmen Sie der Verarbeitung Ihrer Angaben zu.');
      var label = (S.labels && S.labels[path]) || path;
      var subject = (path === 'training' ? 'Probetraining' : 'Terminanfrage') + ': ' + name;
      var body = 'Guten Tag,\n\n' + 'Anliegen: ' + label + '\n' + (msg ? msg + '\n' : '') + '\nName: ' + name + '\nErreichbar unter: ' + reach;
      var done = function () {
        track('form_submitted', { path: path, via: how, has_message: !!msg });
        ok.hidden = false; form.classList.add('is-sent');
      };
      if (how === 'whatsapp') { window.open('https://wa.me/' + S.site.whatsapp + '?text=' + encodeURIComponent(body), '_blank', 'noopener'); return done(); }
      if (how === 'mail') { location.href = 'mailto:' + S.site.email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body); return done(); }
      var btn = ev.submitter; if (btn) btn.disabled = true;
      var payload = { access_key: settings.web3formsKey, subject: subject, from_name: 'Website ' + ((S.site && S.site.name) || ''), name: name, Anliegen: label, Kontakt: reach, Nachricht: msg, Variante: S.variant };
      if (reach.indexOf('@') > -1) payload.email = reach;
      fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (!j.success) throw new Error(j.message || 'failed'); done(); form.reset(); })
        .catch(function () { fail('Die Anfrage konnte nicht gesendet werden. Bitte rufen Sie uns an oder schreiben Sie per WhatsApp.'); track('form_failed', { path: path }); })
        .then(function () { if (btn) btn.disabled = false; });
    });
  });

  /* ---------- Restore path, preview ribbon, edit mode ---------- */
  var q = /[?&]path=(physio|training)/.exec(location.search);
  var saved = q && q[1];
  try { saved = saved || sessionStorage.getItem('path'); } catch (e) { /* ignore */ }
  if (saved && document.body.hasAttribute('data-restore-path')) setPath(saved, 'restore');

  if (settings.previewNotice && S.variant !== 'hub' && S.variant !== 'logos') {
    var note = document.createElement('div');
    note.className = 'preview-note';
    /* the shareable build (S.public) has no other pages and no edit mode */
    note.innerHTML = '<span></span>' + (S.public ? '' : ' <a href="' + S.base + 'varianten/">Alle Varianten</a> <button type="button">Texte bearbeiten</button>');
    note.firstChild.textContent = settings.previewNotice;
    if (!S.public) note.querySelector('button').addEventListener('click', loadEditor);
    document.body.insertBefore(note, document.body.firstChild);
  }
  function loadEditor() {
    if (S.public || window.__editor) return;
    window.__editor = true;
    var s = document.createElement('script'); s.src = S.base + 'assets/js/edit.js'; document.head.appendChild(s);
  }
  if (location.hash === '#edit' || /[?&]edit/.test(location.search)) loadEditor();

  window.Site = { track: track, setPath: setPath, getPath: getPath, prefill: prefill, activateTab: activateTab, events: queue };
  track('variant_viewed', { referrer: document.referrer ? new URL(document.referrer).hostname : '' });
})();
