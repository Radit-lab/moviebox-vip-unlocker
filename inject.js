// inject.js - runs in MAIN world before the site's own scripts
// this is the one that actually kills the 5 minute trial lock. the site
// reads accessStrategy.previewSeconds from the /detail response and clamps
// playback there, so we just rewrite the response to 0 before the app sees it.
//
// main world cant use chrome.storage, thats why the toggle comes through
// localStorage (content.js writes it from chrome.storage)
(() => {
  if (window.__mbInjected) return; // dont double-install
  window.__mbInjected = true;

  const LS_KEY = 'mbBypassEnabled';

  function isActive() {
    try {
      return localStorage.getItem(LS_KEY) !== '0';
    } catch (e) {
      return true;
    }
  }

  // --- v1.8.0: app-shell bridge stub -------------------------------------
  // the site decides how strict to be by looking for a native-app bridge:
  //   I_ = typeof window < "u" && (window.hola_navigator || window.lookr_navigator)
  // when that bridge exists the app sends X-Vip-Restrict: 0 + X-Source: hola
  // and forces playConfig.maxResolution to 10000, and the server hands back
  // every resolution unlocked (verified live: 360/480/1080 all with urls,
  // freeNum 999, no DASH lock). a normal browser tab has no bridge, so it
  // gets the locked variant: 1080 arrives with url:"" and playback stops at
  // the 360s preview mark. defining a no-op bridge makes the site take the
  // app code path on its own - no response surgery required for that part.
  // the stub answers every property with a no-op function so the site's
  // optional calls (mediaDetectResult2, forYouListResult, ...) never throw.
  function installAppShell() {
    if (window.hola_navigator || window.lookr_navigator) return; // real bridge present
    const stub = new Proxy({}, {
      get(t, p) {
        if (p in t) return t[p];
        if (typeof p === 'symbol') return undefined;
        return function () { return undefined; };
      },
      set(t, p, v) { t[p] = v; return true; }
    });
    try {
      Object.defineProperty(window, 'hola_navigator', { value: stub, configurable: true });
    } catch (e) { }
    try {
      Object.defineProperty(window, 'lookr_navigator', { value: stub, configurable: true });
    } catch (e) { }
  }

  function removeAppShell() {
    // I_ is read once at module load, so this only takes effect on the next
    // navigation - that's fine, the toggle is a reload-away anyway
    try { delete window.hola_navigator; } catch (e) { window.hola_navigator = undefined; }
    try { delete window.lookr_navigator; } catch (e) { window.lookr_navigator = undefined; }
  }

  // --- popup / popunder blocker (v1.5.0 / v1.6.0) ---
  // only verified ad/popunder domains from captured network evidence. the
  // block only happens for window.open() targets on these domains while the
  // master toggle is ON. when OFF the original window.open is restored.
  // matches the declarative net request blocklist in adblock.json, and now
  // covers the show-sb / redgarto toast cdns + subdomains instead of only the
  // one hardcoded cloudfront bucket
  const AD_DOMAINS = [
    'pufted.com', 'tesorf.com', 'surlyplants.com', 'allowtohimselfew.org',
    'droomhesaidsoftly.org', 'zoologyfibre.com', 'workdeadlinededicate.com',
    'thedirecthor.com', 'fizzyacerbitymellow.com', 'portalfluently.com',
    'ukankingwithea.com', 'spendsdetachment.com',
    'show-sb.com', 'redgarto.com', 'cloudfront.net'
  ];

  function isAdUrl(u) {
    try {
      const h = new URL(u, location.href).hostname.toLowerCase();
      return AD_DOMAINS.some((d) => h === d || h.endsWith('.' + d));
    } catch (e) {
      return false;
    }
  }

  let origOpen = null;
  let popupPatched = false;

  function installPopupBlocker() {
    if (popupPatched || !window.open) return;
    popupPatched = true;
    origOpen = window.open.bind(window);
    window.open = function (url, name, features) {
      if (isActive() && isAdUrl(url || '')) return null; // popunder killed
      return origOpen(url, name, features);
    };
  }

  function restorePopupBlocker() {
    if (popupPatched && origOpen) {
      window.open = origOpen;
      popupPatched = false;
      origOpen = null;
    }
  }

  function setActive(on) {
    if (on) { installPopupBlocker(); installAppShell(); }
    else { restorePopupBlocker(); removeAppShell(); }
  }

  // v1.7.1: the site also renders the premium gate from the /subject/play
  // response (vipLocked / limited / freeNum). rewrite those fields too so
  // the player mounts instead of the "Premium Content" placeholder.
  function rewritePlay(json) {
    try {
      const j = JSON.parse(json);
      const d = j && j.data;
      if (!d || typeof d !== 'object') return json;
      if (d.vipLocked !== undefined) d.vipLocked = false;
      if (d.limited !== undefined) d.limited = false;
      if (d.freeNum !== undefined) d.freeNum = 99999;
      if (d.shareUnlocked !== undefined) d.shareUnlocked = true;
      if (d.limitedCode) d.limitedCode = '';
      // v1.8.0: the server caps playback with playConfig.maxResolution and
      // flags each stream/dash entry individually. a bare top-level flip is
      // not enough any more - the quality list still renders locked.
      if (d.playConfig && typeof d.playConfig === 'object') {
        d.playConfig.maxResolution = 10000;
        d.playConfig.adFree = true;
      }
      ['streams', 'dash', 'hls'].forEach(function (k) {
        const arr = Array.isArray(d[k]) ? d[k] : [];
        arr.forEach(function (s) {
          if (s && typeof s === 'object') {
            if (s.vipLocked !== undefined) s.vipLocked = false;
            if (s.vip_locked !== undefined) s.vip_locked = false;
          }
        });
      });
      // v1.8.0: hand the unlocked stream list to content.js. the isolated-world
      // script cannot see this response, and its own re-fetch of /subject/play
      // comes back stripped (no auth headers -> single placeholder stream), so
      // the highest unlocked url has to travel through the shared window.
      stashBestStream(d);
      return JSON.stringify(j);
    } catch (e) {
      return json;
    }
  }

  function stashBestStream(d) {
    try {
      let best = null, bestRes = -1;
      const consider = function (s) {
        if (!s || typeof s !== 'object' || !s.url) return;
        if (s.vipLocked || s.vip_locked) return;
        const r = parseInt(String(s.resolutions || '').split(',')[0], 10) || 0;
        if (r > bestRes) { bestRes = r; best = { url: s.url, resolutions: s.resolutions, format: s.format }; }
      };
      (Array.isArray(d.streams) ? d.streams : []).forEach(consider);
      (Array.isArray(d.dash) ? d.dash : []).forEach(consider);
      (Array.isArray(d.hls) ? d.hls : []).forEach(consider);
      if (!best) return;
      // isolated world can't read MAIN-world globals, so the hand-off goes
      // through localStorage (shared per origin) + a CustomEvent for immediacy
      window.__mbUnlockedStream = best;
      try { localStorage.setItem('mbUnlockedStream', JSON.stringify(best)); } catch (e) { }
      try {
        window.dispatchEvent(new CustomEvent('mbUnlockedStream', { detail: best }));
      } catch (e) { }
    } catch (e) { }
  }

  // --- v1.8.1: quality upgrade ------------------------------------------
  // even with every resolution unlocked the player auto-picks the cheapest
  // tier (480p) from its own bandwidth heuristic - nothing in the payload
  // forces it higher. so once the metadata is there we swap the src to the
  // best unlocked stream ourselves. runs in MAIN world because that's where
  // the stashed stream and the player live together.
  const QUALITY_TARGET = 1080;
  const MIN_MAIN_DURATION = 300; // skip trailers/ads, they're short on purpose
  const swapAttempts = new WeakMap(); // video element -> attempts used
  const MAX_SWAP_ATTEMPTS = 3;

  function upgradeQuality() {
    if (!isActive()) return;
    const best = window.__mbUnlockedStream;
    if (!best || !best.url) return;
    const bestRes = parseInt(String(best.resolutions || '').split(',')[0], 10) || 0;
    if (bestRes < QUALITY_TARGET) return; // nothing better exists for this title
    // DASH/HLS need MSE to play; a bare <video>.src swap only works for MP4.
    // if the best entry isn't one, leave it to the site's own player.
    if (!/\.mp4(\?|$)/i.test(best.url)) return;

    document.querySelectorAll('video').forEach(function (v) {
      if (v.readyState < 1) return; // no metadata yet
      // trailers/ads are short by design; only touch the actual feature
      if (v.duration > 0 && v.duration < MIN_MAIN_DURATION) return;
      if (v.videoHeight >= QUALITY_TARGET) return; // already on target
      const used = swapAttempts.get(v) || 0;
      if (used >= MAX_SWAP_ATTEMPTS) return;
      // already playing the stashed stream? nothing to do
      if ((v.currentSrc || v.src || '') === best.url) return;
      swapAttempts.set(v, used + 1);
      try {
        v.pause();
        try { v.srcObject = null; } catch (e) { }
        v.removeAttribute('src');
        v.load();
        v.src = best.url;
        v.play().catch(function () { });
      } catch (e) { /* next tick */ }
    });
  }
  setInterval(upgradeQuality, 2000);

  function rewriteDetail(json) {
    try {
      const j = JSON.parse(json);
      const d = j && j.data;
      if (!d || typeof d !== 'object') return json;
      // v1.7.1: the site now sometimes returns accessStrategy=null and gates
      // by its absence, so inject a free strategy when missing
      if (d.accessStrategy === null || d.accessStrategy === undefined || typeof d.accessStrategy !== 'object') {
        d.accessStrategy = {};
      }
      const s = d.accessStrategy;
      // v1.8.0: requiredVipLevel is a new gate field next to previewSeconds
      if (typeof s.previewSeconds === 'number' && s.previewSeconds > 0) {
        s.previewSeconds = 0; // 5 min clamp -> gone
      }
      s.freeEpisodeCount = 99999;
      s.ruleType = 0;
      s.requiredVipLevel = 0;
      if (d.subject && d.subject.accessStrategy && typeof d.subject.accessStrategy === 'object') {
        d.subject.accessStrategy.previewSeconds = 0;
      }
      if (d.watchTimeLimit) d.watchTimeLimit = 0;
      // v1.8.0: ad-unlock gate ("watch an ad to unlock this episode")
      if (d.adUnlockRequired !== undefined) d.adUnlockRequired = false;
      if (d.unlockEpisodeCount !== undefined) d.unlockEpisodeCount = 0;
      return JSON.stringify(j);
    } catch (e) {
      return json; // not valid json or already broken, just pass it through
    }
  }

  function isDetail(url) {
    return String(url).indexOf('/wefeed-h5api-bff/detail') !== -1;
  }

  function isPlay(url) {
    return String(url).indexOf('/wefeed-h5api-bff/subject/play') !== -1;
  }

  function install() {
    // patch fetch first
    const origFetch = window.fetch;
    if (origFetch) {
      window.fetch = function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const p = origFetch.apply(this, arguments);
        const rewrite = isActive() && (isDetail(url) || isPlay(url))
          ? (isDetail(url) ? rewriteDetail : rewritePlay)
          : null;
        if (!rewrite) return p;
        return p.then(function (res) {
          try {
            return res.clone().text().then(function (text) {
              const headers = new Headers(res.headers);
              headers.set('content-type', 'application/json');
              return new Response(rewrite(text), {
                status: res.status,
                statusText: res.statusText,
                headers: headers
              });
            });
          } catch (e) {
            return res;
          }
        });
      };
    }

    // and XHR too. the site seems to use both so we cant skip this one
    const xhrProto = XMLHttpRequest.prototype;
    const origOpen = xhrProto.open;
    const origSend = xhrProto.send;
    xhrProto.open = function (method, url) {
      this.__mbUrl = String(url);
      return origOpen.apply(this, arguments);
    };
    xhrProto.send = function () {
      const self = this;
      const isDetailUrl = this.__mbUrl && isDetail(this.__mbUrl);
      const isPlayUrl = this.__mbUrl && isPlay(this.__mbUrl);
      const rewrite = isActive() && (isDetailUrl || isPlayUrl)
        ? (isDetailUrl ? rewriteDetail : rewritePlay)
        : null;
      if (rewrite) {
        try {
          const desc = Object.getOwnPropertyDescriptor(xhrProto, 'responseText');
          if (desc && desc.get) {
            Object.defineProperty(self, 'responseText', {
              get: function () {
                const t = desc.get.call(self);
                return rewrite(t);
              }
            });
          }
        } catch (e) { }
      }
      return origSend.apply(this, arguments);
    };
  }

  install();

  // single permanent bridge listener from content.js (MAIN world can't hear
  // chrome.storage, so content.js dispatches a CustomEvent). it installs the
  // popup blocker when ON and restores the real window.open when OFF.
  window.addEventListener('mbBypassState', function (e) {
    setActive(!!(e && e.detail && e.detail.enabled));
  });
  setActive(isActive());
})();
