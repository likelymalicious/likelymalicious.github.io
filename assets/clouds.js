/* likelymalicious.com sky
   Two decks of procedural clouds on a perspective plane, lit by an unseen moon, drifting forever,
   with a storm off in the distance: flashes buried in the clouds, and now and then a visible bolt.
   Rendered at reduced resolution (clouds are soft, the grain hides the upscale) and ~30 fps,
   full frame rate while lightning is on screen.
   No WebGL: the CSS gradient on <body> stays. Reduced motion: one still frame, no lightning. */
(function () {
  var canvas = document.getElementById('sky');
  if (!canvas) return;
  var gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return;

  var VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  var FS = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform vec2 uRes;',
    'uniform float uTime;',
    'uniform sampler2D uNoise;',
    'uniform vec4 uFlash;',       /* light from a strike: xy position, z brightness, w falloff (bigger = smaller patch) */
    'uniform vec3 uBolt;',        /* visible channel: x brightness, y reveal line (shown above it), z how much cloud hides it */
    'uniform float uBranch;',     /* brightness of the side branches (only the first stroke lights them) */
    'uniform float uMode;',       /* 1: write a cloud density map instead of the sky */
    'uniform sampler2D uBoltTex;',/* r: main channel core, g: soft glow, b: branch cores */

    'float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}',
    /* value noise from a 256px random texture: one smoothed fetch instead of four hashes */
    'float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return texture2D(uNoise,(i+f+.5)/256.).x;}',
    'const mat2 ROT=mat2(.8,.6,-.6,.8);',
    'float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*noise(p);p=ROT*p*2.02+vec2(11.3,7.1);a*=.5;}return s;}',
    'float fbm4(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*noise(p);p=ROT*p*2.03+vec2(3.7,9.2);a*=.5;}return s;}',

    /* one deck: domain-warped fbm thresholded into cloud, plus a second sample nudged toward the light */
    'vec3 deck(vec2 p,float t,float cover,float soft,vec2 L){',
    '  vec2 w=vec2(fbm4(p*.55+vec2(0.,t*.018)),fbm4(p*.55+vec2(5.2,1.3)-vec2(t*.013,0.)));',
    '  vec2 q=p+(w-.5)*.95;',
    '  float n=fbm(q);',
    '  float d=smoothstep(cover,cover+soft,n);',
    '  float dl=smoothstep(cover,cover+soft,fbm(q+L*.16));',
    '  return vec3(d,dl,n);',
    '}',

    'void main(){',
    '  vec2 uv=(gl_FragCoord.xy-.5*uRes)/uRes.y;',
    '  float asp=uRes.x/uRes.y;',
    '  float t=uTime;',
    '  float hy=clamp(uv.y+.5,0.,1.);',

    /* sky */
    '  vec3 top=vec3(.010,.013,.019),hor=vec3(.060,.072,.092);',
    '  vec3 col=mix(hor,top,smoothstep(0.,1.,hy));',
    '  vec2 moon=vec2(min(.36*asp,.62),.40);',
    '  float md=length(uv-moon);',
    '  float glow=exp(-md*2.6);',
    '  col+=vec3(.075,.085,.105)*glow+vec3(.30,.33,.38)*exp(-md*26.)*.35;',

    /* perspective: a cloud plane overhead, horizon just below the screen */
    '  float z=1./(uv.y+.98);',
    '  vec2 p=vec2(uv.x*z,z);',
    '  vec2 sl=normalize(vec2(.55,.83));',   /* moonlight from the upper right, same direction everywhere */
    '  vec2 L=vec2(sl.x,-sl.y);',
    '  vec2 wind=vec2(t*.016,-t*.006);',

    '  vec3 dark=vec3(.050,.057,.072);',
    '  vec3 lit=vec3(.56,.60,.67);',
    '  float light=.36+1.2*glow;',

    /* far deck: higher, smaller, slower, fainter */
    '  vec3 f=deck(p*2.1+wind*.55+vec2(37.,11.),t,.47,.24,L);',
    '  float lf=clamp((f.x-f.y)*2.4+.18,0.,1.);',
    '  vec3 cf=mix(dark,lit*light*.8,lf);',
    '  col=mix(col,cf,f.x*.7);',

    /* the strike happens behind the near clouds: it lights the air and the far deck there */
    '  vec3 fc=vec3(.70,.75,.95);',
    '  float fg=0.,core=0.;',
    '  if(uFlash.z>0.){',
    '    float fd=length((uv-uFlash.xy)*vec2(.8,1.3));',
    '    fg=uFlash.z*exp(-fd*fd*uFlash.w);',
    '    core=uFlash.z*exp(-fd*fd*uFlash.w*5.);',
    '    col+=fc*(fg*(.04+.75*f.x*(.45+.75*smoothstep(.48,.85,f.z)))+core*.12);',
    '  }',

    /* the visible channel: in front of the far deck, behind the near one */
    '  if(uBolt.x>0.){',
    '    vec3 bt=texture2D(uBoltTex,gl_FragCoord.xy/uRes).rgb*step(uBolt.y,uv.y);',
    '    float cr=bt.r*uBolt.x+bt.b*uBranch;',
    '    col+=vec3(.50,.55,1.)*bt.g*max(uBolt.x,uBranch)*.55+vec3(.93,.94,1.)*cr;',
    '  }',

    /* near deck: in front of everything. Against a flash its body goes dark (a silhouette)
       while its thin edges and the cloud right around the strike glow */
    '  vec3 n=deck(p*1.15+wind,t,.49,.22,L);',
    '  if(uMode>.5){gl_FragColor=vec4(n.x,f.x,0.,1.);return;}',
    '  float ln=clamp((n.x-n.y)*2.8+.12,0.,1.);',
    '  vec3 cn=mix(dark*.85,lit*light,ln);',
    '  cn+=vec3(.55,.58,.64)*pow(ln,3.)*glow*.45;',
    '  cn*=mix(1.,.7,smoothstep(.74,.95,n.z)*(1.-ln));',
    '  if(fg>0.){',
    '    float thick=smoothstep(.70,.97,n.z);',
    '    float rim=clamp(n.x*(1.-n.x)*4.,0.,1.);',
    '    cn+=fc*(fg*(.16*(1.-thick)+.75*rim)+core*(.35-.25*thick));',
    '  }',
    '  col=mix(col,cn,n.x*mix(.94,uBolt.z,step(.001,uBolt.x)));',

    /* distance haze toward the horizon, then a soft vignette */
    '  col=mix(col,hor*1.1,smoothstep(.75,2.4,z)*.55);',
    '  col*=mix(1.,.62,smoothstep(.32,.85,length(vec2(uv.x/asp,uv.y*1.1))));',
    '  col+=(hash(gl_FragCoord.xy+fract(t)*91.)-.5)/255.;',
    '  gl_FragColor=vec4(col,1.);',
    '}'
  ].join('\n');

  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  var vs = shader(gl.VERTEX_SHADER, VS), fs = shader(gl.FRAGMENT_SHADER, FS);
  if (!vs || !fs) return;
  var prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'p');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);

  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  function U(name) { return gl.getUniformLocation(prog, name); }
  var uRes = U('uRes'), uTime = U('uTime'), uFlash = U('uFlash'), uBolt = U('uBolt'), uBranch = U('uBranch'), uMode = U('uMode');

  function texture(unit) {
    var tx = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tx;
  }

  /* seeded white noise, sampled with hardware filtering */
  var N = 256, px = new Uint8Array(N * N), seed = 20261128;
  for (var i = 0; i < px.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; px[i] = seed >>> 24; }
  texture(0);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, N, N, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, px);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.uniform1i(U('uNoise'), 0);

  /* the bolt is drawn with canvas 2D once per strike, then sampled as a texture */
  var boltTex = texture(1);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  gl.uniform1i(U('uBoltTex'), 1);
  var bcan = document.createElement('canvas'), bctx = bcan.getContext('2d');

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var offset = 40 + Math.random() * 400;   /* a different sky on every visit */
  var start = performance.now(), last = 0, lost = false, shown = false;

  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    var k = Math.min(0.5, Math.sqrt(400000 / Math.max(1, w * h)));
    var cw = Math.max(2, Math.round(w * k)), ch = Math.max(2, Math.round(h * k));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw; canvas.height = ch;
      gl.viewport(0, 0, cw, ch);
    }
    gl.uniform2f(uRes, cw, ch);
  }

  /* ---- bolt geometry (screen units: y up, the screen spans y -0.5..0.5) ---- */
  function rnd(a, b) { return a + Math.random() * (b - a); }

  /* midpoint displacement: every segment is split and its middle pushed sideways, at every scale */
  function channel(x0, y0, x1, y1, depth, rough) {
    var pts = [[x0, y0], [x1, y1]];
    for (var d = 0; d < depth; d++) {
      var out = [pts[0]];
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.sqrt(dx * dx + dy * dy) || 1e-6;
        var off = (Math.random() - 0.5) * len * rough;
        out.push([(a[0] + b[0]) / 2 - dy / len * off, (a[1] + b[1]) / 2 + dx / len * off], b);
      }
      pts = out;
    }
    return pts;
  }

  /* Real lightning is one dominant, crooked channel with a few thinner branches that fork off
     mostly near the top, angle away downward and trail off before reaching the ground.
     Crawlers (sideways, inside cloud) are spidery, so they get a few more. */
  function grow(pts, level, bright, out, crawler) {
    out.push({ pts: pts, b: bright, w: level ? 0.7 - level * 0.2 : 1, taper: level > 0 });
    if (level >= 2) return;
    var count = level === 0 ? Math.floor(crawler ? rnd(4, 8) : rnd(3, 6)) : Math.floor(rnd(0, 2.5));
    var endP = pts[pts.length - 1];
    for (var k = 0; k < count; k++) {
      var idx = Math.floor(pts.length * (level ? rnd(0.1, 0.7) : rnd(0.05, crawler ? 0.85 : 0.6)));
      var p = pts[idx], q = pts[Math.min(idx + 6, pts.length - 1)];
      var dir = Math.atan2(q[1] - p[1], q[0] - p[0]) + (Math.random() < 0.5 ? -1 : 1) * rnd(0.25, 0.7);
      var rem = Math.sqrt(Math.pow(endP[0] - p[0], 2) + Math.pow(endP[1] - p[1], 2));
      var len = Math.max(0.03, rem * (level ? rnd(0.15, 0.4) : rnd(0.12, 0.38)));
      var sub = channel(p[0], p[1], p[0] + Math.cos(dir) * len, p[1] + Math.sin(dir) * len, 6, 0.48);
      grow(sub, level + 1, bright * (level ? rnd(0.55, 0.75) : rnd(0.5, 0.75)), out, crawler);
    }
  }

  /* texture channels: red = main channel core, blue = branch cores, green = soft glow of both */
  function paintBolt(paths, thick) {
    var W = canvas.width, H = canvas.height, s = Math.max(0.95, H / 540) * thick;
    if (bcan.width !== W || bcan.height !== H) { bcan.width = W; bcan.height = H; }
    var c = bctx, X = function (p) { return p[0] * H + W / 2; }, Y = function (p) { return H / 2 - p[1] * H; };
    c.globalCompositeOperation = 'source-over';
    c.shadowBlur = 0; c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round'; c.lineJoin = 'round';
    var i, j, pth;
    for (i = 0; i < paths.length; i++) {   /* glow: one blurred stroke per path */
      pth = paths[i];
      c.beginPath(); c.moveTo(X(pth.pts[0]), Y(pth.pts[0]));
      for (j = 1; j < pth.pts.length; j++) c.lineTo(X(pth.pts[j]), Y(pth.pts[j]));
      var gb = pth.taper ? pth.b * 0.6 : pth.b;
      c.strokeStyle = 'rgba(0,255,0,' + (0.3 * gb) + ')';
      c.lineWidth = (pth.taper ? 3.5 : 5.5) * s * pth.w;
      c.shadowColor = 'rgba(0,255,0,' + gb + ')'; c.shadowBlur = (pth.taper ? 12 : 22) * s;
      c.stroke();
    }
    c.shadowBlur = 0;
    for (i = 0; i < paths.length; i++) {   /* cores: segment by segment so branches trail off */
      pth = paths[i];
      var n = pth.pts.length;
      for (j = 1; j < n; j++) {
        var k = j / n, fade = pth.taper ? 1 - 0.8 * k : 1 - 0.15 * k;
        c.beginPath(); c.moveTo(X(pth.pts[j - 1]), Y(pth.pts[j - 1])); c.lineTo(X(pth.pts[j]), Y(pth.pts[j]));
        c.strokeStyle = pth.taper ? 'rgba(0,0,255,' + (pth.b * fade) + ')' : 'rgba(255,0,0,' + (pth.b * fade) + ')';
        c.lineWidth = pth.taper ? Math.max(0.9, 1.3 * s * pth.w * (1 - 0.5 * k)) : Math.max(1.2, 1.9 * s);
        c.stroke();
      }
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, boltTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bcan);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }

  /* ---- where the clouds are ----
     Before each strike the shader renders a 64px-wide map of cloud density (near deck in red,
     far deck in green), so a bolt can start inside a cloud and drop out of its underside. */
  var densTex = texture(2), densFb = gl.createFramebuffer(), densW = 0, densH = 0;
  function cloudMap(now) {
    var W = canvas.width, H = canvas.height, dw = 64, dh = Math.max(8, Math.round(64 * H / W));
    gl.bindFramebuffer(gl.FRAMEBUFFER, densFb);
    if (dw !== densW || dh !== densH) {
      densW = dw; densH = dh;
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, densTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, dw, dh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, densTex, 0);
    }
    gl.viewport(0, 0, dw, dh);
    gl.uniform2f(uRes, dw, dh); gl.uniform1f(uMode, 1); gl.uniform1f(uTime, offset + (now - start) / 1000);
    gl.uniform3f(uBolt, 0, -2, 0.94); gl.uniform1f(uBranch, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    var px = new Uint8Array(dw * dh * 4);
    gl.readPixels(0, 0, dw, dh, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H); gl.uniform2f(uRes, W, H); gl.uniform1f(uMode, 0);
    return {
      w: dw, h: dh,
      at: function (x, y) { if (x < 0 || y < 0 || x >= dw || y >= dh) return 0; var i = (y * dw + x) * 4; return Math.max(px[i], px[i + 1] * 0.8) / 255; },
      ux: function (x) { return (x + 0.5 - dw / 2) / dh; },   /* map cell -> screen units */
      uy: function (y) { return (y + 0.5 - dh / 2) / dh; }
    };
  }

  /* ---- lightning ----
     A storm off in the distance: a bolt every 6-15 seconds (sometimes two or three close together),
     always out of a cloud and off to the sides, clear of the logo and content. Most are ground
     strikes: a faint leader works down from inside the cloud, then the return stroke lights the
     channel and its branches; restrikes follow the main channel only, so the branches light once.
     Now and then a crawler runs sideways through a long cloud instead. Higher on screen means
     nearer: bigger, brighter. Each strike is 1-3 strokes with gaps of 130ms or more (never more
     than three flashes a second), then a dim afterglow. When the sky is clear it waits for cloud. */
  var strike = null, nextStrike = performance.now() + 2500 + Math.random() * 2500, burst = 0;

  function newStrike(now) {
    var m = cloudMap(now), cands = [], x, y, asp = m.w / m.h;
    for (y = Math.floor(m.h * 0.38); y < m.h - 1; y++)
      for (x = 7; x < m.w - 7; x++)   /* not too near the edges, and off to the sides of the logo and content */
        if (m.at(x, y) > 0.72 && Math.abs(m.ux(x)) > 0.2 * asp) cands.push([x, y]);
    if (!cands.length) { nextStrike = now + 600; return false; }   /* clear sky: wait for cloud */

    var c = cands[Math.floor(Math.random() * cands.length)], cx = c[0], cy = c[1];
    var sx = m.ux(cx) + rnd(-0.4, 0.4) / m.h, sy = m.uy(cy);
    var by = cy; while (by > 0 && m.at(cx, by) > 0.35) by--;          /* walk down to the cloud's underside */
    var base = m.uy(by);
    var dist = Math.max(0.08, Math.min(1, 0.3 + (0.3 - sy) * 0.95 + rnd(-0.1, 0.1)));
    var amp = (0.95 - dist * 0.4) * rnd(0.8, 1.15) * 1.15;

    /* a crawler needs a long run of cloud to its left or right */
    var crawler = false, ex = cx;
    if (Math.random() < 0.22) {
      var step = Math.random() < 0.5 ? -1 : 1, gap = 0;
      for (x = cx + step; x >= 1 && x < m.w - 1; x += step) {
        if (Math.max(m.at(x, cy), m.at(x, cy + 1), m.at(x, cy - 1)) > 0.5) { ex = x; gap = 0; } else if (++gap > 2) break;
      }
      crawler = Math.abs(m.ux(ex) - m.ux(cx)) > 0.2;
    }

    var paths = [], main;
    if (crawler) main = channel(sx, sy, m.ux(ex), sy + rnd(-0.06, 0.06), 7, 0.5);
    else main = channel(sx, sy, sx + (sx < 0 ? -1 : 1) * rnd(-0.04, 0.2), -0.6, 7, 0.45);   /* drift outward, away from the middle */
    grow(main, 0, 1, paths, crawler);
    paintBolt(paths, 1.2 - dist * 0.45);

    var lead = crawler ? 0 : rnd(55, 95);
    var bolt = { top: sy, bottom: -0.6, base: base, crawler: crawler, lead: lead,
                 amp: (1.1 - dist * 0.4) * rnd(0.85, 1.1), hide: crawler ? 0.9 : 0.88 };
    var n = Math.random() < 0.25 ? 1 : Math.random() < 0.65 ? 2 : 3, strokes = [], t = lead;
    for (var i = 0; i < n; i++) {
      var held = Math.random() < 0.2;   /* continuing current: the channel stays lit a moment */
      strokes.push({ at: t, amp: amp * (i ? rnd(0.45, 0.9) : 1), decay: 70 + dist * 140 + rnd(0, 80), chan: held ? rnd(120, 200) : rnd(28, 55) });
      t += rnd(130, 330);
    }
    /* the cloud lights up from inside, around where the bolt starts */
    strike = { t0: now, strokes: strokes, end: t + 900, glow: amp * 0.12, x: sx, y: (sy + base) / 2, w: 2.2 + dist * 5.5, bolt: bolt };
    /* a strike every 6-15 seconds; now and then the storm flares up with one or two more close behind */
    if (burst > 0) burst--;
    else if (Math.random() < 0.25) burst = Math.random() < 0.6 ? 1 : 2;
    nextStrike = now + (burst > 0 ? rnd(900, 2200) : rnd(6000, 15000));
    return true;
  }

  /* how bright the cloud light and the channel are at this moment */
  var level = { cloud: 0, chan: 0, br: 0, cut: -2 };
  function measure(now) {
    level.cloud = 0; level.chan = 0; level.br = 0; level.cut = -2;
    if (!strike) return level;
    var e = now - strike.t0;
    if (e > strike.end) { strike = null; return level; }
    var b = strike.bolt, v = 0, ch = 0, br = 0;
    if (b && b.lead && e < b.lead) {   /* stepped leader: a faint channel feeling its way down */
      var k = e / b.lead;
      level.cut = b.top + (b.bottom - b.top) * k * k;
      ch = br = 0.16 * b.amp * (0.7 + 0.3 * Math.random());
      v = 0.05 * strike.strokes[0].amp;
    }
    for (var i = 0; i < strike.strokes.length; i++) {
      var s = strike.strokes[i], d = e - s.at;
      if (d < 0) continue;
      var flick = 1 - 0.25 * Math.random();
      v = Math.max(v, s.amp * flick * (d < 25 ? d / 25 : Math.exp(-(d - 25) / s.decay)));
      if (b) {
        var cv = b.amp * (s.amp / strike.strokes[0].amp) * (d < 8 ? d / 8 : Math.exp(-(d - 8) / s.chan)) * (0.85 + 0.15 * Math.random());
        ch = Math.max(ch, cv);
        br = Math.max(br, i === 0 ? cv : cv * 0.08);   /* restrikes run down the main channel only */
      }
    }
    var lastAt = strike.strokes[strike.strokes.length - 1].at;   /* faint afterglow as the air cools */
    var first = strike.strokes[0].at;
    if (e > first) v = Math.max(v, strike.glow * Math.exp(-Math.max(0, e - lastAt) / 420) * Math.min(1, (e - first) / 30));
    level.cloud = v; level.chan = ch; level.br = br;
    return level;
  }

  function draw(now) {
    if (lost) return;
    var m = reduce ? level : measure(now), b = strike && strike.bolt;
    gl.uniform4f(uFlash, strike ? strike.x : 0, strike ? strike.y : 0, m.cloud, strike ? strike.w : 1);
    gl.uniform3f(uBolt, b ? m.chan : 0, m.cut, b ? b.hide : 0.94);
    gl.uniform1f(uBranch, b ? m.br : 0);
    gl.uniform1f(uTime, offset + (now - start) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!shown) { shown = true; canvas.classList.add('on'); }
  }

  var frozen = false;
  function loop(now) {
    if (lost) return;
    if (!frozen) {
      if (!strike && now >= nextStrike && !document.hidden) newStrike(now);
      if (strike || now - last > 32) { last = now; draw(now); }
    }
    requestAnimationFrame(loop);
  }

  /* for trying it out from the console:
     __sky.strike() fires a bolt;
     __sky.freeze(ms) holds a new bolt strike that many ms after its main stroke, __sky.resume() lets it go */
  window.__sky = {
    strike: function () { newStrike(performance.now()); },
    freeze: function (ms) {
      var t = performance.now(); frozen = true;
      if (!newStrike(t)) { frozen = false; return 'no cloud dense enough right now'; }
      var b = strike.bolt, at = t + strike.strokes[0].at + (ms || 0);
      requestAnimationFrame(function () { draw(at); });
      return { crawler: b.crawler, lead: Math.round(b.lead) };
    },
    resume: function () { frozen = false; }
  };
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; }, false);
  window.addEventListener('resize', function () { resize(); if (reduce) draw(performance.now()); });

  resize();
  if (reduce) draw(start);
  else requestAnimationFrame(loop);
})();
