/* Lattag — トップページの うごき */
(() => {
  'use strict';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const root = document.documentElement;
  const $ = (sel) => document.querySelector(sel);
  const pad2 = (n) => String(n).padStart(2, '0');
  const stampOf = (d) => `'${String(d.getFullYear()).slice(2)} ${pad2(d.getMonth() + 1)} ${pad2(d.getDate())}`;
  const play = (v) => { if (!v) return; const p = v.play(); if (p && p.catch) p.catch(() => {}); };
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ヘッダー:スクロールしたら すりガラスに */
  const header = document.getElementById('header');
  const onHeader = () => header.classList.toggle('is-stuck', window.scrollY > 12);
  onHeader();
  window.addEventListener('scroll', onHeader, { passive: true });

  /* スクロールで あらわれる */
  const targets = document.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    targets.forEach((t) => io.observe(t));
  } else {
    targets.forEach((t) => t.classList.add('is-in'));
  }

  /* 日付:チェキの スタンプは きのう、動画の チェキは きょう、ロック画面は あした */
  const today = new Date();
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  document.querySelectorAll('.stamp').forEach((el) => { el.textContent = stampOf(el.hasAttribute('data-today') ? today : yesterday); });
  const lockDate = document.getElementById('lockDate');
  if (lockDate) lockDate.textContent = `${tomorrow.getMonth() + 1}月${tomorrow.getDate()}日 ${'日月火水木金土'[tomorrow.getDay()]}曜日`;

  /* ───── HERO:カメラの ピントのように、一部だけ くっきり(WebGL2) ───── */
  const hero = document.getElementById('hero');
  const heroVideo = document.getElementById('heroVideo');
  const heroGL = (() => {
    const canvas = document.getElementById('heroGL');
    if (!hero || !canvas || !heroVideo || reduce.matches) return null;
    let gl = null;
    try { gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false }); } catch (e) { gl = null; }
    if (!gl) return null;

    const VS = `#version 300 es
in vec2 p; out vec2 vUv;
void main(){ vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
    const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uRes; uniform vec2 uTexRes; uniform vec2 uFocus;
uniform float uR; uniform float uBlur; uniform float uTime; uniform float uOver; uniform float uAF; uniform float uPx;
in vec2 vUv; out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec2 cover(vec2 uv){
  float ca = uRes.x / uRes.y; float ta = uTexRes.x / uTexRes.y;
  vec2 s = ca > ta ? vec2(1.0, ta / ca) : vec2(ca / ta, 1.0);
  return (uv - 0.5) * s / uOver + 0.5;
}
void main(){
  vec2 frag = vUv * uRes;
  float k = smoothstep(uR * 0.5, uR * 1.55, distance(frag, uFocus));
  vec2 uv = cover(vUv);
  vec3 sharp = texture(uTex, uv).rgb;
  vec3 acc = vec3(0.0);
  float rad = k * uBlur; float lod = 0.5 + k * 2.4;
  vec2 asp = vec2(uTexRes.y / uTexRes.x, 1.0);
  for (int i = 0; i < 20; i++) {
    float fi = float(i);
    float r = sqrt((fi + 0.5) / 20.0) * rad; float a = fi * 2.39996323;
    acc += textureLod(uTex, uv + vec2(cos(a), sin(a)) * r * asp, lod).rgb;
  }
  vec3 col = mix(sharp, acc / 20.0, k);
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 1.16) * 1.1 + 0.015;
  vec2 q = (vUv - 0.5) * vec2(1.0, 1.15);
  col *= 1.0 - dot(q, q) * 0.62;
  col += (hash(frag + fract(uTime * 0.37) * 91.0) - 0.5) * 0.04;
  // オートフォーカスの 枠(4つの かど)
  vec2 a = abs(frag - uFocus); float hs = uAF; float lw = 1.6 * uPx; float ll = hs * 0.3;
  float v = (1.0 - smoothstep(lw * 0.5, lw * 0.5 + uPx, abs(a.x - hs))) * step(hs - ll, a.y) * step(a.y, hs + lw * 0.5);
  float h = (1.0 - smoothstep(lw * 0.5, lw * 0.5 + uPx, abs(a.y - hs))) * step(hs - ll, a.x) * step(a.x, hs + lw * 0.5);
  col = mix(col, vec3(0.784, 0.949, 0.353), max(v, h) * 0.9 * step(1.0, hs));
  o = vec4(col, 1.0);
}`;
    const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) { throw new Error(gl.getShaderInfoLog(x) || 'shader'); } return x; };
    let prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
    } catch (e) { return null; }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {}; ['uTex', 'uRes', 'uTexRes', 'uFocus', 'uR', 'uBlur', 'uTime', 'uOver', 'uAF', 'uPx'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U.uTex, 0);

    let W = 0; let H = 0; let dpr = 1; let texW = 0; let texH = 0; let lastT = -1; let ready = false;
    let visible = true; let raf = 0; let lost = false; let lastDraw = 0;
    // ピントの 位置(CSS px, 左上が 原点)
    let cx = 0; let cy = 0; let tx = 0; let ty = 0; let lastMove = -1e9; let lockAt = -1e9; let stillTimer = 0;
    const resize = () => {
      const r = hero.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (!cx && !cy) { cx = tx = W * 0.5; cy = ty = H * 0.52; }
    };
    resize();
    window.addEventListener('resize', resize);

    const upload = () => {
      if (heroVideo.readyState < 2) return false;
      const vw = heroVideo.videoWidth; const vh = heroVideo.videoHeight;
      if (!vw || !vh) return false;
      if (heroVideo.currentTime === lastT && texW) return true;
      lastT = heroVideo.currentTime;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (vw !== texW || vh !== texH) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, heroVideo); texW = vw; texH = vh; }
      else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, heroVideo);
      gl.generateMipmap(gl.TEXTURE_2D);
      return true;
    };

    const onMove = (e) => {
      const r = hero.getBoundingClientRect();
      tx = e.clientX - r.left; ty = e.clientY - r.top; lastMove = performance.now();
      clearTimeout(stillTimer);
      stillTimer = setTimeout(() => { lockAt = performance.now(); }, 240); // 止まったら ピントが 合う
    };
    if (finePointer.matches) hero.addEventListener('pointermove', onMove, { passive: true });

    const frame = (now) => {
      raf = 0;
      if (lost || !visible || document.hidden) return;
      // オープニング中は 見えないので 描かない(終わると 動画の playing で また 動く)
      if (root.classList.contains('has-intro') && !root.classList.contains('hero-go')) return;
      // 電池に やさしく:1秒に 30回まで
      if (now - lastDraw < 32) { raf = requestAnimationFrame(frame); return; }
      lastDraw = now;
      // 動かしていない時は、ゆっくり さまよう
      if (now - lastMove > 2600) {
        tx = W * (0.5 + 0.27 * Math.sin(now * 0.00019));
        ty = H * (0.52 + 0.17 * Math.sin(now * 0.00031 + 1.3));
      }
      cx = lerp(cx, tx, 0.085); cy = lerp(cy, ty, 0.085);
      if (upload()) {
        gl.uniform2f(U.uRes, canvas.width, canvas.height);
        gl.uniform2f(U.uTexRes, texW, texH);
        gl.uniform2f(U.uFocus, cx * dpr, (H - cy) * dpr);
        const base = Math.min(W, H);
        gl.uniform1f(U.uR, base * 0.27 * dpr);
        gl.uniform1f(U.uBlur, 0.024);
        // 枠は 止まった 瞬間に すこし 大きく → 小さく(ピントが 合う 感じ)
        const lt = (now - lockAt) / 420; const pulse = lt >= 0 && lt < 1 ? Math.sin(lt * Math.PI) * 0.16 : 0;
        gl.uniform1f(U.uAF, base * 0.14 * (1 + pulse) * dpr);
        gl.uniform1f(U.uPx, dpr);
        gl.uniform1f(U.uTime, now / 1000);
        gl.uniform1f(U.uOver, 1.04);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (!ready && !heroVideo.paused) { ready = true; hero.classList.add('gl-on'); }
      }
      raf = requestAnimationFrame(frame);
    };
    const start = () => { if (!raf && !lost) raf = requestAnimationFrame(frame); };
    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) start(); else stop(); }, { threshold: 0.01 }).observe(hero);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) start(); });
    heroVideo.addEventListener('playing', start);
    new MutationObserver(() => { if (root.classList.contains('hero-go')) start(); }).observe(root, { attributes: true, attributeFilter: ['class'] });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; stop(); hero.classList.remove('gl-on'); });
    start();
    return { start, stop };
  })();

  /* ヒーローの 動画:画面に 入っている あいだだけ 再生する */
  if (heroVideo) {
    if (reduce.matches) { heroVideo.removeAttribute('autoplay'); heroVideo.pause(); }
    else if ('IntersectionObserver' in window) {
      new IntersectionObserver((es) => {
        if (root.classList.contains('intro-on')) return; // オープニング中は 待つ
        if (es[0].isIntersecting) play(heroVideo); else heroVideo.pause();
      }, { threshold: 0.05 }).observe(hero);
    }
  }

  /* ───── STORY:スマホは 1台のまま、場面ごとに 中身と ステッカーが 変わる ───── */
  const story = document.querySelector('.story');
  if (story) {
    const beats = [...story.querySelectorAll('.beat')];
    const scrs = [...story.querySelectorAll('.scr')];
    const props = [...story.querySelectorAll('.prop')];
    const frames = [...story.querySelectorAll('.frames li')];
    const device = document.getElementById('device');
    const cap = document.getElementById('storyCap');
    const capB = cap && cap.querySelector('b'); const capS = cap && cap.querySelector('span');
    let cur = -1; let inView = false;
    const syncVideos = () => {
      scrs.forEach((s) => {
        if (s.tagName !== 'VIDEO') return;
        const on = Number(s.dataset.i) === cur && inView && !reduce.matches;
        if (on) { if (s.preload === 'none') s.preload = 'auto'; play(s); } else s.pause();
      });
    };
    const set = (i) => {
      if (i === cur) return;
      cur = i; story.dataset.i = String(i);
      beats.forEach((b) => b.classList.toggle('is-on', Number(b.dataset.i) === i));
      scrs.forEach((s) => {
        const on = Number(s.dataset.i) === i;
        s.classList.toggle('is-on', on);
        if (on && s.tagName === 'VIDEO') { try { s.currentTime = 0; } catch (e) { /* まだ 読みこみ中 */ } }
      });
      props.forEach((p) => p.classList.toggle('is-on', Number(p.dataset.i) === i));
      frames.forEach((f, k) => { f.classList.toggle('is-on', k === i); f.classList.toggle('done', k < i); });
      if (cap && beats[i]) {
        capB.textContent = beats[i].querySelector('h2').textContent;
        capS.textContent = beats[i].querySelector('h2 + p').textContent;
        cap.classList.remove('in'); void cap.offsetWidth; cap.classList.add('in');
      }
      syncVideos();
    };
    if ('IntersectionObserver' in window) {
      const bio = new IntersectionObserver((es) => {
        es.forEach((e) => { if (e.isIntersecting) set(Number(e.target.dataset.i)); });
      }, { rootMargin: '-50% 0px -50% 0px', threshold: 0 });
      beats.forEach((b) => bio.observe(b));
      new IntersectionObserver((es) => {
        inView = es[0].isIntersecting;
        story.classList.toggle('in-view', inView);
        syncVideos();
      }, { threshold: 0.12 }).observe(story);
    } else { story.classList.add('in-view'); inView = true; }
    set(0);

    // マウスに あわせて、ステッカーが 少し 浮く(奥行き)
    if (device && finePointer.matches && !reduce.matches) {
      let px = 0; let py = 0; let qx = 0; let qy = 0; let praf = 0;
      const tick = () => {
        px = lerp(px, qx, 0.08); py = lerp(py, qy, 0.08);
        device.style.setProperty('--px', px.toFixed(2)); device.style.setProperty('--py', py.toFixed(2));
        praf = (Math.abs(px - qx) > 0.05 || Math.abs(py - qy) > 0.05) ? requestAnimationFrame(tick) : 0;
      };
      window.addEventListener('pointermove', (e) => {
        if (!inView) return;
        qx = (e.clientX / window.innerWidth - 0.5) * 36;
        qy = (e.clientY / window.innerHeight - 0.5) * 28;
        if (!praf) praf = requestAnimationFrame(tick);
      }, { passive: true });
    }
  }

  /* 最後の 大きな 9:00:中を 流れる 写真の 幅を あわせる */
  const big = document.getElementById('big');
  if (big) {
    const setSW = () => { big.style.setProperty('--sw', `${Math.round(big.clientHeight * 9)}px`); };
    setSW();
    window.addEventListener('resize', setSW);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(setSW);
  }

  /* 紹介動画:再生ボタンを 押すまでは プレーヤーを 読みこまない(サムネイル画像だけ YouTube から 表示) */
  const filmPlay = document.getElementById('filmPlay');
  if (filmPlay) {
    filmPlay.addEventListener('click', () => {
      const id = filmPlay.dataset.yt;
      const f = document.createElement('iframe');
      f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1&modestbranding=1`;
      f.title = 'Lattag 紹介動画';
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      f.allowFullscreen = true;
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      filmPlay.replaceWith(f);
      f.focus();
    });
  }

  /* オープニング:写真が つぎつぎに とどいて、「Lattag」に なる */
  (() => {
    const $ = (id) => document.getElementById(id);
    const intro = $('intro'); const fly = $('introFly'); const iw = $('introWord'); const stage = $('introStage');
    const hud = $('introHud'); const hudDate = $('introDate'); const bloom = $('introBloom'); const dot = $('introDot');
    const skipBtn = $('introSkip'); const leak = $('introLeak'); const replay = $('replayIntro');
    if (!intro || !fly || !iw || !stage) { root.classList.remove('intro-on'); root.classList.add('hero-go', 'logo-in'); return; }
    let timers = []; let irRaf = 0; let running = false; let finished = true;
    const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
    const clearAll = () => { timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(irRaf); };
    const rnd = (a, b) => a + Math.random() * (b - a);
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const buzz = (p) => { try { if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(p); } catch (e) { /* 対応していない 端末 */ } };
    const now = new Date();

    const buildItems = () => shuffle([...document.querySelectorAll('.intro-pool img')].map((im) => im.getAttribute('src')));
    const preload = (items) => {
      const jobs = items.map((src) => new Promise((res) => { const im = new Image(); im.onload = im.onerror = () => res(); im.src = src; if (im.decode) im.decode().then(res, res); }));
      return Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 2400))]);
    };

    const spawn = (src, i, n) => {
      const p = i / (n - 1); const el = document.createElement('figure');
      const W = window.innerWidth; const H = window.innerHeight; const wide = W > 760;
      const d = new Date(now); d.setDate(d.getDate() - 1 - Math.floor(i * 1.9 + Math.random() * 3));
      hudDate.textContent = stampOf(d);
      el.className = 'ip';
      // 画面ぜんたいに、うずまき状に ちらす
      const a = i * 2.39996 + rnd(-0.35, 0.35); const rr = (0.16 + 0.84 * ((i * 0.618) % 1)) * (0.82 + 0.28 * p);
      const rx = wide ? 40 : 44; const ry = wide ? 36 : 34;
      const x = 50 + Math.cos(a) * rx * rr + rnd(-4, 4); const y = 50 + Math.sin(a) * ry * rr + rnd(-4, 4);
      const base = wide ? Math.min(Math.min(W * 0.22, H * 0.36), 340) : Math.min(W * 0.46, 240);
      const big = (i % 9 === 8) ? 1.45 : 1;
      const w = base * (0.82 + 0.46 * p) * rnd(0.9, 1.12) * big;
      el.style.setProperty('--x', `${x.toFixed(1)}%`); el.style.setProperty('--y', `${y.toFixed(1)}%`);
      el.style.setProperty('--w', `${w.toFixed(0)}px`);
      el.style.setProperty('--r', `${rnd(-13, 13).toFixed(1)}deg`);
      el.style.zIndex = String(i + 1);
      const wrap = document.createElement('div'); wrap.className = 'w';
      const img = document.createElement('img'); img.alt = ''; img.src = src; wrap.appendChild(img);
      const stamp = document.createElement('span'); stamp.className = 'd'; stamp.textContent = stampOf(d);
      el.append(wrap, stamp);
      stage.appendChild(el);
      const kids = stage.children;
      if (kids.length > 3) kids[kids.length - 4].classList.add('old');
      if (kids.length > 7) kids[kids.length - 8].classList.add('older');
      while (kids.length > 16) stage.removeChild(stage.firstChild);
      stage.style.setProperty('--z', (1 + 0.1 * p).toFixed(3));
      if (i === Math.floor(n * 0.45)) leak.classList.add('on');
      buzz(6);
    };

    const hole = (ms) => {
      const t0 = performance.now(); const max = Math.hypot(window.innerWidth, window.innerHeight) / 2 + 60;
      const f = (t) => { const q = Math.min(1, (t - t0) / ms); const e = q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2; intro.style.setProperty('--ir', `${(max * e).toFixed(1)}px`); if (q < 1) irRaf = requestAnimationFrame(f); };
      irRaf = requestAnimationFrame(f);
    };
    const flight = (ms) => {
      const target = document.getElementById('heroMark'); const word = iw.querySelector('b');
      if (!target || !word) return;
      const tg = target.getBoundingClientRect(); const r = word.getBoundingClientRect();
      const dx = (tg.left + tg.width / 2) - (r.left + r.width / 2); const dy = (tg.top + tg.height / 2) - (r.top + r.height / 2); const sc = tg.width / r.width;
      iw.style.transition = `transform ${ms}ms cubic-bezier(.65,0,.25,1)`;
      iw.style.transform = `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) scale(${sc.toFixed(4)})`;
    };
    const finish = () => {
      clearAll(); clearTimeout(window.__ifs);
      root.classList.add('logo-in');
      requestAnimationFrame(() => {
        intro.style.display = 'none'; fly.style.display = 'none';
        root.classList.remove('intro-on'); root.classList.add('hero-go');
        stage.textContent = ''; running = false; finished = true;
      });
    };
    const exit = (ms) => {
      root.classList.add('hero-go');
      if (heroVideo && !reduce.matches) play(heroVideo);
      hud.classList.add('off'); skipBtn.classList.add('off');
      if (reduce.matches) { intro.style.transition = 'opacity .5s'; intro.style.opacity = '0'; fly.style.transition = 'opacity .5s'; fly.style.opacity = '0'; later(finish, 560); return; }
      flight(ms); hole(ms); later(finish, ms + 80);
    };
    const showWord = () => { iw.classList.add('on'); buzz([16, 50, 24]); };
    const collapse = () => {
      dot.classList.add('off'); leak.classList.remove('on');
      stage.querySelectorAll('.ip').forEach((el) => { el.style.setProperty('--sd', `${(Math.random() * 0.16).toFixed(2)}s`); el.classList.add('suck'); });
      bloom.classList.add('go');
      buzz([20, 30, 28]);
      later(showWord, 560);
      later(() => exit(950), 560 + 1500);
    };
    const montage = (items) => {
      const n = items.length; let t = 0;
      items.forEach((src, i) => { later(() => spawn(src, i, n), t); t += Math.max(46, 250 * Math.pow(0.9, i)); });
      later(collapse, t + 380);
    };
    const skip = () => {
      if (!running || finished) return;
      clearAll();
      stage.style.opacity = '0'; dot.classList.add('off'); leak.classList.remove('on');
      iw.classList.add('on');
      later(() => exit(520), 260);
    };
    const run = () => {
      running = true; finished = false;
      try { localStorage.setItem('lattag-intro-seen', '1'); } catch (e) { /* 保存できない ブラウザ */ }
      root.classList.add('has-intro', 'intro-on'); root.classList.remove('hero-go', 'logo-in');
      intro.style.cssText = ''; fly.style.cssText = ''; iw.style.cssText = ''; iw.classList.remove('on');
      hud.classList.remove('off'); skipBtn.classList.remove('off'); dot.classList.remove('off'); bloom.classList.remove('go'); leak.classList.remove('on');
      stage.style.opacity = ''; stage.style.setProperty('--z', '1'); stage.textContent = '';
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (heroVideo) { heroVideo.pause(); try { heroVideo.currentTime = 0; } catch (e) { /* まだ 読みこみ中 */ } }
      if (reduce.matches) { dot.classList.add('off'); hud.classList.add('off'); later(showWord, 150); later(() => exit(0), 1900); return; }
      const items = buildItems();
      preload(items).then(() => { if (!running || finished) return; later(() => montage(items), 320); });
    };
    intro.addEventListener('click', skip);
    skipBtn.addEventListener('click', (e) => { e.stopPropagation(); skip(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') skip(); });
    if (replay) replay.addEventListener('click', () => { if (!running) run(); });
    // 2回目からは オープニングを とばす(フッターの ボタンで もういちど 見られる)
    if (!root.classList.contains('has-intro')) { intro.style.display = 'none'; fly.style.display = 'none'; }
    else { try { run(); } catch (err) { finish(); } }
  })();
})();
