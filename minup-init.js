(function () {
  var MINUP_ORIGIN = 'https://app.minup.io';
  var MINUP_HANDLE = 'gut-gabi';
  var MINUP_EMBED_URL =
    MINUP_ORIGIN + '/embed/' + MINUP_HANDLE + '/services?lang=hu&dynamicHeight=true&canStartPayment=true';
  var MINUP_BOOK_URL = MINUP_ORIGIN + '/book/' + MINUP_HANDLE;

  function ensureCardChrome(card) {
    if (card.querySelector('.minup-fallback-bar')) return;

    var bar = document.createElement('div');
    bar.className = 'minup-fallback-bar';
    bar.innerHTML =
      '<span class="minup-status-text">Online időpontfoglaló (Minup)</span>' +
      '<a href="' +
      MINUP_BOOK_URL +
      '" target="_blank" rel="noopener noreferrer" class="minup-external-link">Megnyitás külön ablakban →</a>';
    card.appendChild(bar);
  }

  function mountOrRefreshSlot(slot, forceReload) {
    if (!slot) return;
    var existingIframe = slot.querySelector('iframe');
    if (!existingIframe) {
      slot.setAttribute('data-minup-mounted', 'v1');
      var iframe = document.createElement('iframe');
      iframe.src = MINUP_EMBED_URL;
      iframe.title = 'Minup időpontfoglalás';
      iframe.setAttribute('frameborder', '0');
      iframe.setAttribute('allow', 'payment');
      iframe.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');
      iframe.style.width = '100%';
      iframe.style.maxWidth = '100%';
      iframe.style.height = '540px';
      iframe.style.border = '0';
      iframe.style.display = 'block';
      slot.appendChild(iframe);
      return;
    }

    // Ensure proper attributes and repaint when a collapsed drawer opens
    existingIframe.style.display = 'block';
    existingIframe.style.width = '100%';
    existingIframe.style.maxWidth = '100%';
    existingIframe.style.border = '0';
    if (forceReload && !existingIframe.dataset.minupRefreshed) {
      existingIframe.dataset.minupRefreshed = '1';
      var currentSrc = existingIframe.getAttribute('src') || MINUP_EMBED_URL;
      existingIframe.setAttribute('src', currentSrc);
    }
  }

  // Listen for Minup dynamic height and payment redirect messages as a resilient handler
  if (!window.__ggMinupFallbackListener) {
    window.__ggMinupFallbackListener = true;
    window.addEventListener('message', function (event) {
      if (event.origin !== MINUP_ORIGIN) return;
      var data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'resize' && Number.isFinite(data.height) && data.height > 0) {
        var iframes = document.querySelectorAll('[data-minup-booking] iframe');
        for (var i = 0; i < iframes.length; i++) {
          if (iframes[i].contentWindow === event.source) {
            iframes[i].style.height = Math.max(240, Math.ceil(data.height) + 16) + 'px';
            break;
          }
        }
      } else if (data.type === 'redirect_to_payment' && typeof data.url === 'string') {
        if (data.url.indexOf('https://') === 0 || data.url.indexOf('http://') === 0) {
          window.location.href = data.url;
        }
      }
    });
  }

  function initMinupCards() {
    var cards = document.querySelectorAll('.minup-widget-card');
    for (var i = 0; i < cards.length; i++) {
      ensureCardChrome(cards[i]);
    }

    // Watch drawer toggles so whenever a hidden booking drawer opens, its iframe mounts/paints cleanly
    var triggers = document.querySelectorAll('[data-toggle-booking]');
    for (var t = 0; t < triggers.length; t++) {
      triggers[t].addEventListener('click', function () {
        var targetId = this.getAttribute('data-toggle-booking') || 'booking-collapse';
        setTimeout(function () {
          var drawer = document.getElementById(targetId);
          if (!drawer || !drawer.classList.contains('is-open')) return;
          var slot = drawer.querySelector('[data-minup-booking]');
          mountOrRefreshSlot(slot, true);
        }, 120);
      });
    }

    // Fallback check: if Minup widget.js didn't mount after 1.8s, mount directly
    setTimeout(function () {
      var slots = document.querySelectorAll('[data-minup-booking]');
      for (var s = 0; s < slots.length; s++) {
        if (!slots[s].querySelector('iframe')) {
          mountOrRefreshSlot(slots[s], false);
        }
      }
    }, 1800);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMinupCards);
  } else {
    initMinupCards();
  }
})();
