/* Gut Gabi – űrlap validáció, hibaüzenetek, felugró visszaigazolás és szerveroldali továbbítás (/api/form). */
(function () {
  var FORMS = {
    'kapcsolat-main-form': true,
    'tk-info-form': true,
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function labelFor(form, el) {
    if (el.id) {
      var l = form.querySelector('label[for="' + el.id + '"]');
      if (l) return l.textContent.replace(/\*/g, '').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
    }
    var ph = el.getAttribute('placeholder');
    if (ph) return ph.replace(/\*/g, '').replace(/\(.*?\)/g, '').trim();
    return el.name || el.id || 'Mező';
  }

  function formKey(form) {
    if (form && form.id && FORMS[form.id]) return form.id;
    return null;
  }

  function fieldHost(el) {
    if (el.type === 'checkbox') return el.closest('.kapcsolat-consent-row') || el.parentElement;
    return el.closest('.kapcsolat-field, .cal-field') || el.parentElement;
  }

  function setFieldError(el, msg) {
    var host = fieldHost(el);
    if (!host) return;
    var target = el.type === 'checkbox' ? host : el;
    var existing = host.querySelector('.field-error-msg');
    if (msg) {
      target.classList.add('is-invalid');
      el.setAttribute('aria-invalid', 'true');
      if (!existing) {
        existing = document.createElement('div');
        existing.className = 'field-error-msg';
        existing.setAttribute('role', 'alert');
        host.appendChild(existing);
      }
      existing.textContent = msg;
    } else {
      target.classList.remove('is-invalid');
      el.removeAttribute('aria-invalid');
      if (existing) existing.remove();
    }
  }

  function validateField(el) {
    var val = (el.value || '').trim();
    var name = (el.name || '').toLowerCase();
    var type = (el.type || '').toLowerCase();

    if (type === 'checkbox') {
      if (el.hasAttribute('required') && !el.checked) {
        return 'A beküldéshez el kell fogadnod az adatkezelési tájékoztatót!';
      }
      return '';
    }

    if (el.hasAttribute('required') && !val) {
      if (name === 'last_name') return 'Kérlek, add meg a vezetékneved!';
      if (name === 'first_name') return 'Kérlek, add meg a keresztneved!';
      if (type === 'email' || name === 'email') return 'Kérlek, add meg az e-mail-címedet!';
      if (type === 'tel' || name === 'phone') return 'Kérlek, add meg a telefonszámodat!';
      return 'Ez a mező kötelező.';
    }

    if (val && (type === 'email' || name === 'email')) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) {
        return 'Kérlek, adj meg egy érvényes e-mail-címet (pl. nev@pelda.hu)!';
      }
    }

    if (val && (type === 'tel' || name === 'phone')) {
      var digits = val.replace(/\D/g, '');
      if (digits.length < 7) {
        return 'Kérlek, adj meg egy érvényes telefonszámot (legalább 7 számjegy)!';
      }
    }

    return '';
  }

  function validateForm(form) {
    var els = form.querySelectorAll('input, textarea, select');
    var firstInvalid = null;
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var t = (el.type || '').toLowerCase();
      if (t === 'submit' || t === 'button' || t === 'hidden') continue;
      var msg = validateField(el);
      setFieldError(el, msg);
      if (msg && !firstInvalid) firstInvalid = el;
    }
    return firstInvalid;
  }

  function successBox(key) {
    if (key === 'kapcsolat-main-form') return document.getElementById('kapcsolat-success-box');
    if (key === 'tk-info-form') return document.getElementById('tk-info-success');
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
    return rows;
  }

  function ensureModal() {
    var backdrop = document.getElementById('gg-confirm-modal');
    if (backdrop) return backdrop;

    backdrop = document.createElement('div');
    backdrop.id = 'gg-confirm-modal';
    backdrop.className = 'gg-confirm-backdrop';
    backdrop.hidden = true;
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'gg-confirm-title');
    backdrop.innerHTML =
      '<div class="gg-confirm-modal">' +
        '<button type="button" class="gg-confirm-close" id="gg-confirm-close-x" aria-label="Bezárás">' +
          '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>' +
        '</button>' +
        '<div class="gg-confirm-icon" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>' +
        '</div>' +
        '<h3 class="gg-confirm-title" id="gg-confirm-title"></h3>' +
        '<div class="gg-confirm-body" id="gg-confirm-body"></div>' +
        '<div class="gg-confirm-actions">' +
          '<button type="button" class="btn btn-cta btn-size-medium" id="gg-confirm-ok-btn">RENDBEN, BEZÁROM</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(backdrop);

    function close() {
      backdrop.hidden = true;
      document.body.style.overflow = '';
    }

    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) close();
    });
    document.getElementById('gg-confirm-close-x').addEventListener('click', close);
    document.getElementById('gg-confirm-ok-btn').addEventListener('click', close);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !backdrop.hidden) close();
    });

    return backdrop;
  }

  function showConfirmModal(titleHtml, bodyHtml) {
    var backdrop = ensureModal();
    document.getElementById('gg-confirm-title').innerHTML = titleHtml;
    document.getElementById('gg-confirm-body').innerHTML = bodyHtml;
    backdrop.hidden = false;
    document.body.style.overflow = 'hidden';
    var okBtn = document.getElementById('gg-confirm-ok-btn');
    if (okBtn) setTimeout(function () { okBtn.focus(); }, 30);
  }

  function buildSuccessContent(form, key) {
    var lastName = (form.querySelector('[name="last_name"]') || {}).value || '';
    var firstName = (form.querySelector('[name="first_name"]') || {}).value || '';
    var email = (form.querySelector('[name="email"]') || {}).value || '';
    var phone = (form.querySelector('[name="phone"]') || {}).value || '';
    var fullName = (lastName.trim() + ' ' + firstName.trim()).trim();

    if (key === 'kapcsolat-main-form') {
      var prog = (document.getElementById('kapcsolat-program-input') || {}).value || 'Kiválasztott program';
      var payment = (document.getElementById('kapcsolat-payment') || {}).value || 'Banki átutalás';
      var title = 'Köszönjük a jelentkezést, ' + escapeHtml(firstName.trim() || fullName) + '!';
      var body =
        '<p><strong>A jelentkezésed sikeresen megérkezett!</strong> Hamarosan felvesszük veled a kapcsolatot a megadott elérhetőségeiden (<strong>' + escapeHtml(email.trim()) + '</strong> / ' + escapeHtml(phone.trim()) + ').</p>' +
        '<p><strong>Választott program:</strong> ' + escapeHtml(prog) + '<br/><strong>Fizetési mód:</strong> ' + escapeHtml(payment) + '</p>' +
        '<div class="gg-confirm-bank"><strong>Átutalási adatok:</strong> K&amp;H Bank | <strong>10401268-50526869-55891009</strong><br/>Közlemény: <em>' + escapeHtml(fullName + ' – ' + prog) + '</em></div>';
      return { title: title, body: body, inline: '<strong>' + title + '</strong><br/>' + body };
    }

    var chips = document.querySelectorAll('#tk-program-chips .tk-select-chip.is-selected');
    var arr = [];
    for (var i = 0; i < chips.length; i++) arr.push(chips[i].textContent.trim());
    var tkTitle = 'Köszönjük az érdeklődést, ' + escapeHtml(firstName.trim() || fullName) + '!';
    var tkBody =
      '<p><strong>Üzeneted sikeresen elküldtük!</strong> Hamarosan elküldjük a részletes tájékoztatót a(z) <strong>' + escapeHtml(email.trim()) + '</strong> címre, vagy keresünk telefonon (' + escapeHtml(phone.trim()) + ').</p>' +
      (arr.length ? '<p><strong>Kiválasztott témák:</strong> ' + escapeHtml(arr.join(', ')) + '</p>' : '');
    return { title: tkTitle, body: tkBody, inline: '<strong>' + tkTitle + '</strong><br/>' + tkBody };
  }

  // Valós idejű hibatörlés gépeléskor / kattintáskor
  document.addEventListener('input', function (e) {
    var form = e.target && e.target.form;
    if (formKey(form)) setFieldError(e.target, '');
  });
  document.addEventListener('change', function (e) {
    var form = e.target && e.target.form;
    if (formKey(form)) setFieldError(e.target, '');
  });

  document.addEventListener('submit', function (e) {
    var form = e.target;
    var key = formKey(form);
    if (!key) return;
    e.preventDefault();
    e.stopImmediatePropagation();

    var box = successBox(key);
    var firstInvalid = validateForm(form);
    if (firstInvalid) {
      if (box) {
        box.classList.remove('is-visible');
        box.classList.add('is-visible', 'is-error');
        box.innerHTML = '<strong>Kérlek, töltsd ki a pirossal jelölt kötelező mezőket!</strong><br/>A beküldéshez a vezetéknév, keresztnév, érvényes e-mail-cím, telefonszám és az adatkezelési nyilatkozat elfogadása szükséges.';
      }
      firstInvalid.focus({ preventScroll: false });
      firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    var rows = collect(form, key);
    var payload = { form: key, page: location.pathname, fields: rows };
    var content = buildSuccessContent(form, key);
    var submitBtn = form.querySelector('button[type="submit"]');
    var prevDisabled = submitBtn ? submitBtn.disabled : false;
    if (submitBtn) submitBtn.disabled = true;

    fetch('/api/form', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; });
      })
      .then(function (res) {
        if (!res.ok) throw new Error((res.j && res.j.error) || 'Hiba történt a küldés során.');
        if (box) {
          box.classList.remove('is-error');
          box.classList.add('is-visible');
          box.innerHTML = content.inline;
        }
        showConfirmModal(content.title, content.body);
        form.reset();
      })
      .catch(function () {
        if (box) {
          box.classList.add('is-visible', 'is-error');
          box.innerHTML = '<strong>Az üzenet elküldése most nem sikerült.</strong><br/>Kérlek, próbáld meg újra, vagy írj közvetlenül a <a href="mailto:veledegyutt@gutgabi.hu" style="text-decoration: underline;">veledegyutt@gutgabi.hu</a> címre, illetve hívj a <a href="tel:+36709424443" style="text-decoration: underline;">+36 70 942 4443</a>-as számon.';
        }
      })
      .finally(function () {
        if (submitBtn) submitBtn.disabled = prevDisabled;
      });
  }, true);
})();
