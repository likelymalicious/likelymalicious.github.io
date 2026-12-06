/* likelymalicious.com loader
   On the first page of a visit: a red dot glides into its place in the logo, the logo spreads
   outward from it, and once the page has loaded the logo flies to its spot on the page while the
   dark veil lifts off the sky. Later pages in the same visit skip straight to the page.
   Click, tap or press any key to skip. */
(function () {
  var root = document.documentElement;
  root.classList.add('js');

  var played = false;
  try { played = sessionStorage.getItem('lm-intro') === '1'; } catch (e) {}
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var playIntro = !played && !reduce;
  if (playIntro) root.classList.add('intro');

  function remember() { try { sessionStorage.setItem('lm-intro', '1'); } catch (e) {} }

  function grain() {
    var el = document.getElementById('grain');
    if (!el) return;
    var c = document.createElement('canvas'); c.width = c.height = 160;
    var g = c.getContext('2d'); if (!g) return;
    var img = g.createImageData(160, 160), seed = 1337;
    for (var i = 0; i < img.data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0; var v = seed >>> 24;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    el.style.backgroundImage = 'url(' + c.toDataURL() + ')';
  }

  function init() {
    grain();
    if (!playIntro) return;

    var $ = function (id) { return document.getElementById(id); };
    var loader = $('loader'), logo = $('logo'), slot = $('slot'), bl = $('bl'), dot = $('dot'), halo = $('halo');
    var target = document.querySelector('[data-logo-target]');
    if (!loader || !logo) { root.classList.add('ready', 'landed'); remember(); return; }

    var REVEALED = 4.15, EXIT_AT = 4.5, M = null, raf = 0, t0 = 0, done = false, loaded = document.readyState === 'complete';
    window.addEventListener('load', function () { loaded = true; });

    /* easing */
    function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
    function norm(t, a, b) { return clamp((t - a) / (b - a)); }
    function lerp(a, b, p) { return a + (b - a) * p; }
    function eIO4(p) { return p < .5 ? 8 * Math.pow(p, 4) : 1 - Math.pow(-2 * p + 2, 4) / 2; }
    function eO3(p) { return 1 - Math.pow(1 - p, 3); }
    function spring(t, z, w) {
      if (t <= 0) return 0;
      var wd = w * Math.sqrt(1 - z * z);
      return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t));
    }
    function bez(u) {
      var A = M.P0, B = M.C1, C = M.C2, D = M.P3;
      if (u > 1) return { x: D.x + (u - 1) * 3 * (D.x - C.x), y: D.y + (u - 1) * 3 * (D.y - C.y) };
      var v = 1 - u;
      return {
        x: v * v * v * A.x + 3 * v * v * u * B.x + 3 * v * u * u * C.x + u * u * u * D.x,
        y: v * v * v * A.y + 3 * v * v * u * B.y + 3 * v * u * u * C.y + u * u * u * D.y
      };
    }

    /* exact size, position and shape of the font's period, so the moving dot lands on it */
    function inkBox(size) {
      var S = Math.ceil(size * 1.4) + 8, c = document.createElement('canvas'); c.width = S; c.height = S;
      var g = c.getContext('2d', { willReadFrequently: true });
      g.font = '300 ' + size + 'px Archivo, "Arial Narrow", sans-serif';
      try { if ('fontStretch' in g) g.fontStretch = 'expanded'; } catch (e) {}
      g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
      var ox = Math.round(S * 0.3), oy = Math.round(S * 0.75);
      g.fillText('.', ox, oy);
      var d = g.getImageData(0, 0, S, S).data, sum = 0, sx = 0, sy = 0, x0 = S, x1 = -1, y0 = S, y1 = -1, x, y, a;
      for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
        a = d[(y * S + x) * 4 + 3] / 255;
        if (a > 0) { sum += a; sx += a * (x + .5); sy += a * (y + .5); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (sum < 1) return { cx: size * .09, cy: -size * .07, w: size * .14, h: size * .14, round: false };
      var mx = sx / sum, my = sy / sum, row = 0, col = 0, ry = Math.floor(my), rx = Math.floor(mx);
      for (x = x0; x <= x1; x++) row += d[(ry * S + x) * 4 + 3] / 255;
      for (y = y0; y <= y1; y++) col += d[(y * S + rx) * 4 + 3] / 255;
      return { cx: mx - ox, cy: my - oy, w: row, h: col, round: (sum / (row * col)) < 0.88 };
    }

    /* the loader logo takes the same shape (one line or stacked) as the logo it will land on */
    function targetStacked(W, H) {
      if (!target) return W < 640 && H > W * 1.15;
      var l = target.querySelector('.l');
      return !!l && getComputedStyle(l).display === 'block';
    }

    function measure() {
      var W = loader.clientWidth, H = loader.clientHeight;
      var stacked = targetStacked(W, H);
      logo.classList.toggle('stacked', stacked);
      logo.style.transform = 'none';
      logo.style.webkitMaskImage = logo.style.maskImage = 'none';
      logo.style.fontSize = '100px';
      var w100 = logo.getBoundingClientRect().width || 1300;
      var want = stacked ? Math.min(W * 0.78, 560) : Math.min(W * 0.8, 1100);
      var size = Math.max(16, Math.min(stacked ? 180 : 140, want / w100 * 100));
      logo.style.fontSize = size + 'px';
      logo.style.top = Math.round((H - logo.getBoundingClientRect().height) / 2) + 'px';

      var sr = loader.getBoundingClientRect(), lr = logo.getBoundingClientRect();
      var rg = document.createRange(); rg.selectNodeContents(slot);
      var r = rg.getBoundingClientRect();
      var base = bl.getBoundingClientRect().top - sr.top;
      var k = inkBox(size);
      var cx = (r.left - sr.left) + k.cx, cy = base + k.cy;
      var ox = cx - (lr.left - sr.left), oy = cy - (lr.top - sr.top);
      var F = size * 0.7, R = 0;
      [[0, 0], [lr.width, 0], [0, lr.height], [lr.width, lr.height]].forEach(function (p) {
        R = Math.max(R, Math.sqrt((p[0] - ox) * (p[0] - ox) + (p[1] - oy) * (p[1] - oy)));
      });

      dot.style.width = k.w + 'px'; dot.style.height = k.h + 'px';
      dot.style.borderRadius = k.round ? '50%' : '0';
      logo.style.transformOrigin = ox + 'px ' + oy + 'px';

      var fromLeft = cx >= W / 2;   /* the dot arrives from the side opposite its final spot */
      M = {
        W: W, H: H, dotW: k.w, dotH: k.h, ox: ox, oy: oy, F: F, R: R + F,
        P0: fromLeft ? { x: W * 0.12, y: cy + H * 0.22 } : { x: W * 0.88, y: cy + H * 0.16 },
        C1: fromLeft ? { x: W * 0.22, y: cy - H * 0.12 } : { x: W * 0.80, y: cy - H * 0.10 },
        C2: fromLeft ? { x: cx - W * 0.16, y: cy } : { x: cx + W * 0.30, y: cy },
        P3: { x: cx, y: cy }
      };
    }

    function render(t) {
      if (!M) return;

      /* glide: the dot fades in and springs along a curve into its place,
         condensing from a soft point of light into the exact dot as it arrives */
      var u = spring(t - 0.4, 0.78, 2.7), p = bez(u), x = p.x, y = p.y;
      var appear = eO3(norm(t, 0.4, 1.0)), arrive = clamp(u);
      var s = lerp(0.6, 1, appear) * lerp(1.8, 1, arrive);
      var haloOp = 0.55 * appear * (1 - 0.5 * arrive), haloS = lerp(1.5, 1, arrive);

      /* arrival beat: one soft pulse of light */
      var beat = norm(t, 2.0, 2.9);
      if (beat > 0 && beat < 1) { var b = Math.sin(Math.PI * beat); haloOp += 0.35 * b; haloS += 0.5 * b; }

      /* waiting on a slow connection: the halo breathes */
      if (t > 4.6) {
        var ph = 0.5 - 0.5 * Math.cos(2 * Math.PI * (t - 4.6) / 2.4);
        haloOp = 0.36 * ph; haloS = 1 + 0.4 * ph;
      }

      dot.style.opacity = appear;
      dot.style.transform = 'translate3d(' + (x - M.dotW / 2) + 'px,' + (y - M.dotH / 2) + 'px,0) scale(' + s + ')';
      halo.style.opacity = Math.max(0, haloOp);
      halo.style.transform = 'translate3d(' + (x - 120) + 'px,' + (y - 120) + 'px,0) scale(' + (haloS * s * M.dotW * 9 / 240) + ')';

      /* reveal: the logo spreads outward from the dot */
      var reveal = eIO4(norm(t, 2.55, REVEALED));
      if (reveal <= 0) { logo.style.opacity = 0; return; }
      logo.style.opacity = 1;
      var sc = lerp(1.03, 1, eO3(norm(t, 2.55, 4.6)));
      logo.style.transform = sc === 1 ? 'none' : 'scale(' + sc + ')';
      if (reveal >= 1) {
        logo.style.webkitMaskImage = logo.style.maskImage = 'none';
      } else {
        var rr = reveal * M.R;
        logo.style.webkitMaskImage = logo.style.maskImage =
          'radial-gradient(circle at ' + M.ox + 'px ' + M.oy + 'px, #000 ' + (rr - M.F) + 'px, transparent ' + rr + 'px)';
      }
    }

    function land() {
      root.classList.add('landed');
      loader.parentNode && loader.parentNode.removeChild(loader);
      remember();
    }

    /* the logo flies from the loader to its spot on the page while the veil lifts */
    function exit(quick) {
      if (done) return; done = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', remeasure);

      if (quick || !target) {
        loader.style.transition = 'opacity .5s ease';
        loader.style.opacity = '0';
        root.classList.add('ready');
        setTimeout(land, 520);
        return;
      }

      render(4.6);
      logo.classList.add('lit');
      dot.style.opacity = 0;
      halo.style.transition = 'opacity .5s ease';
      halo.style.opacity = 0;
      logo.style.transform = 'none';

      var L = logo.getBoundingClientRect(), T = target.getBoundingClientRect();
      var k = T.width / (L.width || 1);
      logo.style.transformOrigin = '0 0';
      void logo.offsetWidth;
      logo.style.transition = 'transform 1.25s cubic-bezier(.7,0,.16,1)';
      logo.style.transform = 'translate3d(' + (T.left - L.left) + 'px,' + (T.top - L.top) + 'px,0) scale(' + k + ')';
      root.classList.add('ready');
      setTimeout(land, 1260);
    }

    function frame(now) {
      var t = (now - t0) / 1000;
      if (t >= EXIT_AT && loaded) { exit(false); return; }
      render(t);
      raf = requestAnimationFrame(frame);
    }

    function skip(e) {
      if (done) return;
      if (e && e.type === 'keydown' && (e.metaKey || e.ctrlKey || e.altKey)) return;
      var t = t0 ? (performance.now() - t0) / 1000 : 0;
      exit(t < REVEALED);
    }

    var pending = false;
    function remeasure() {
      if (pending || done) return;
      pending = true;
      requestAnimationFrame(function () { pending = false; if (!done) measure(); });
    }

    function start() {
      if (t0 || done) return;
      measure();
      t0 = performance.now();
      raf = requestAnimationFrame(frame);
    }

    loader.addEventListener('pointerdown', skip);
    window.addEventListener('keydown', skip);
    window.addEventListener('resize', remeasure);

    var fontsReady = document.fonts
      ? Promise.all([document.fonts.load('300 72px Archivo'), document.fonts.load('800 72px Archivo')]).then(function () { return document.fonts.ready; })
      : Promise.resolve();
    Promise.race([fontsReady, new Promise(function (r) { setTimeout(r, 2000); })]).then(start, start);
    setTimeout(function () { if (!done) exit(true); }, 15000);   /* never trap anyone behind the loader */
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
