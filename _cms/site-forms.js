/* Gut Gabi – űrlapok továbbítása a szerverre (Resend e-mail).
   A meglévő oldal-szkriptek (sikerüzenetek) változatlanul futnak; ez csak "rácsatlakozik". */
(function () {
  var FORMS = {
    'kapcsolat-main-form': true,
    'tk-info-form': true,
  };

  function labelFor(form, el) {
    if (el.id) {
      var l = form.querySelector('label[for="' + el.id + '"]');
      if (l) return l.textContent.replace(/\*/g, '').replace(/\s+/g, ' ').trim();
    }
    var ph = el.getAttribute('placeholder');
    if (ph) return ph.replace(/\*/g, '').replace(/\(.*?\)/g, '').trim();
    return el.name || el.id || 'Mező';
  }

  function formKey(form) {
    if (form.id && FORMS[form.id]) return form.id;
    if (form.hasAttribute('data-cal-form')) return 'cal-booking';
    return null;
  }

  function collect(form, key) {
    var rows = [];
    var els = form.querySelectorAll('input, textarea, select');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var t = (el.type || '').toLowerCase();
      if (t === 'submit' || t === 'button' || t === 'password' || el.name === 'website') continue;
      if (t === 'checkbox') {
        var row = el.closest('label');
        var txt = row ? row.textContent.replace(/\s+/g, ' ').trim() : labelFor(form, el);
        rows.push([txt.length > 70 ? txt.slice(0, 67) + '…' : txt, el.checked ? 'Igen' : 'Nem']);
        continue;
      }
      if (t === 'hidden' && el.id === 'kapcsolat-program-input') { rows.push(['Választott program', el.value]); continue; }
      if (t === 'hidden' && el.id === 'kapcsolat-payment') { rows.push(['Fizetési mód', el.value]); continue; }
      if (t === 'hidden') continue;
      rows.push([labelFor(form, el), el.value.trim()]);
    }
    if (key === 'tk-info-form') {
      var chips = document.querySelectorAll('#tk-program-chips .tk-select-chip.is-selected');
      var arr = [];
      for (var j = 0; j < chips.length; j++) arr.push(chips[j].textContent.trim());
      rows.unshift(['Érdeklődés', arr.join(', ') || '–']);
    }
    if (key === 'cal-booking') {
      var root = form.closest('[data-coaching-calendar]') || document;
      var lbl = root.querySelector('[data-cal-selected-label]');
      var time = root.querySelector('[data-time].is-selected');
      var mode = document.querySelector('.coaching-mode-btn.is-active');
      rows.unshift(['Konzultáció', mode ? mode.getAttribute('data-coaching-mode') : '–']);
      rows.unshift(['Időpont', (lbl ? lbl.textContent.replace('Kiválasztott nap:', '').trim() : '') + (time ? ' – ' + time.getAttribute('data-time') : '')]);
    }
    return rows;
  }

  function valid(form, key) {
    if (key === 'kapcsolat-main-form') {
      var c = document.getElementById('kapcsolat-consent');
      var req = form.querySelectorAll('[required]');
      for (var i = 0; i < req.length; i++) {
        if (req[i].type === 'checkbox' ? !req[i].checked : !req[i].value.trim()) return false;
      }
      return !c || c.checked;
    }
    var r = form.querySelectorAll('[required]');
    for (var k = 0; k < r.length; k++) if (!r[k].value.trim()) return false;
    return true;
  }

  function successBox(form, key) {
    if (key === 'kapcsolat-main-form') return document.getElementById('kapcsolat-success-box');
    if (key === 'tk-info-form') return document.getElementById('tk-info-success');
    var root = form.closest('[data-coaching-calendar]');
    return root ? root.querySelector('[data-cal-success]') : null;
  }

  function note(box, html) {
    if (!box) return;
    var n = box.querySelector('.gg-form-note');
    if (!n) { n = document.createElement('div'); n.className = 'gg-form-note'; n.style.marginTop = '0.6rem'; box.appendChild(n); }
    n.innerHTML = html;
    box.classList.add('is-visible');
  }

  document.addEventListener('submit', function (e) {
    var form = e.target;
    var key = formKey(form);
    if (!key) return;
    if (!valid(form, key)) return; // az oldal saját szkriptje jelzi a hibát
    var rows = collect(form, key); // még a form.reset() előtt
    var payload = { form: key, page: location.pathname, fields: rows };

    // A tájékoztató-kérő űrlapnak nincs saját kezelője – itt kezeljük
    if (key === 'tk-info-form') {
      e.preventDefault();
      var nm = (document.getElementById('tk-name') || {}).value || '';
      var box0 = successBox(form, key);
      if (box0) {
        box0.innerHTML = '<strong>Köszönöm, ' + nm.replace(/</g, '&lt;') + '!</strong><br/>Hamarosan elküldöm a részletes tájékoztatót.';
        box0.classList.add('is-visible');
      }
      setTimeout(function () { form.reset(); }, 0);
    }

    var box = successBox(form, key);
    fetch('/api/form', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok) throw new Error(res.j && res.j.error);
        if (res.j.confirmation) note(box, '<em>Visszaigazoló e-mailt küldtünk a megadott címre.</em>');
      })
      .catch(function () {
        note(box, '<strong>Az üzenet elküldése most nem sikerült.</strong> Kérlek, írj közvetlenül a <a href="mailto:veledegyutt@gutgabi.hu">veledegyutt@gutgabi.hu</a> címre.');
      });
  }, true);
})();
