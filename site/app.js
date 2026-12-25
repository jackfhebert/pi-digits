// Ties it together: streams digits in, moves the camera, draws, and searches.
'use strict';
{
  const $ = id => document.getElementById(id);
  const canvas = $('view');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = matchMedia('(pointer: coarse)').matches;

  // Phones close a page that uses too much memory, without warning, so stop
  // before that. Elsewhere the ceiling is what the graphics code can hold.
  const LIMIT = touch ? 32e6 : 200e6;
  const HIT = [0.25, 1, 0.82], WHITE = [1, 1, 1];

  let which = 0;           // index into NUMBERS
  let digits, search, worker;
  let shown = 0;           // digits that have streamed onto the page
  let ended = '';          // why computing stopped, once it has
  let batch = { at: 0, ms: 0 };
  let asked = false;       // waiting for a batch from the worker
  let owed = 1;            // fraction of a digit carried between frames
  let selected = -1;       // which match is selected
  let pulses = [];         // new matches to ring for a moment

  // Start computing a number from its first digit.
  function choose(n) {
    which = n;
    worker?.terminate();
    digits = new Digits();
    search = new Search(digits);
    shown = 0;
    owed = 1;
    ended = '';
    asked = false;
    selected = -1;
    pulses = [];
    uploaded = 0;
    hitsUp = 0;
    hitsVersion = -1;
    follow = true;
    goal = null;
    cam.scale = 0;
    if (layout) arrange();

    const mine = worker = new Worker('worker.js');
    worker.onmessage = ({ data }) => {
      if (worker !== mine) return;
      asked = false;
      if (data.end) {
        ended = data.end;
        if (data.detail) console.warn(data.detail);
      } else {
        digits.add(data.digits);
        batch = { at: performance.now(), ms: data.ms };
        askForMore();
      }
      wake();
    };
    worker.onerror = () => {
      if (worker !== mine) return;
      ended = digits.length ? 'memory' : 'failed';
      wake();
    };
    askForMore();

    $('title').textContent = NUMBERS[n].title;
    [...$('numbers').children].forEach((b, k) => b.setAttribute('aria-pressed', k === n));
    try { sessionStorage.setItem('number', n); } catch {}
    setQuery();
    wake();
  }

  // Stay ahead of the screen, but not so far that memory fills up unseen.
  function askForMore() {
    if (asked || ended || digits.length > shown * 4 + 5000) return;
    asked = true;
    worker.postMessage({ which, limit: LIMIT });
  }

  // ---- Camera -------------------------------------------------------------
  // x and y are the plane position at the middle of the view. scale is in CSS
  // pixels per digit height.
  const EDGE = 16;         // space at the left and right, as in style.css
  let layout, taper, width = 1, height = 1, dpr = 1;
  const cam = { x: 0, y: 0, scale: 0 };
  let goal = null;         // where the camera is heading, when not following
  let follow = true;       // keep every digit in view

  // Lay everything out for the current window size.
  function arrange() {
    const probe = document.createElement('span');
    probe.style.fontSize = '100px';
    probe.textContent = '0123456789';
    $('taper').replaceChildren(probe);
    const advance = probe.getBoundingClientRect().width / 1000 || CELL_W;
    const wide = width - EDGE * 2;
    taper = new Taper(wide, height, advance);
    taperKey = '';
    $('taper').style.height = taper.height + 'px';
    // The plane carries on at about the size where the taper stops.
    const cols = Math.floor(wide / (12 * CELL_W));
    const room = height - taper.height;
    const rows = Math.max(1, Math.floor(room / (wide / (cols * CELL_W))));
    layout = new Layout({ cols, rows, aspect: wide / room, start: taper.count });
    layout.grow(shown);
  }

  // Every digit in view: the plane fills the space under the taper.
  function fitAll() {
    const { w, h } = layout.bounds(Math.max(shown, taper.count + 1));
    const scale = Math.min((width - EDGE * 2) / (w * CELL_W), (height - taper.height - 8) / h);
    return { x: w * CELL_W / 2, y: (height / 2 - taper.height) / scale, scale };
  }

  // Returns true while still moving.
  function moveCamera(dt) {
    const to = follow ? fitAll() : goal;
    if (!to) return false;
    const k = calm || !cam.scale ? 0 : Math.exp(-dt * (follow ? 6 : 4));
    const before = cam.scale || to.scale;
    cam.scale = to.scale * (before / to.scale) ** k;
    // When zooming in, close in on the target faster so it never leaves view.
    const pull = k * Math.min(1, before / cam.scale);
    cam.x = to.x + (cam.x - to.x) * pull;
    cam.y = to.y + (cam.y - to.y) * pull;
    const off = Math.abs(Math.log(cam.scale / to.scale))
      + Math.hypot(cam.x - to.x, cam.y - to.y) * cam.scale / 500;
    if (off > 0.001) return true;
    Object.assign(cam, to);
    if (!follow) goal = null;
    return false;
  }

  function zoomAt(px, py, factor) {
    const all = fitAll().scale;
    const scale = Math.min(Math.max(200, all), cam.scale * factor);
    if (scale <= all) { follow = true; goal = null; wake(); return; }
    const dx = px - width / 2, dy = py - height / 2;
    cam.x += dx / cam.scale - dx / scale;
    cam.y += dy / cam.scale - dy / scale;
    cam.scale = scale;
    follow = false;
    goal = null;
    wake();
  }

  function select(k) {
    selected = k;
    if (search.hit(k) < taper.count) { follow = true; goal = null; wake(); return; } // already big
    const { col, row } = layout.place(search.hit(k));
    const len = search.query.length;
    follow = false;
    goal = {
      x: (col + len / 2) * CELL_W, y: row + 0.5,
      scale: Math.min(48, width * 0.5 / (len * CELL_W)),
    };
    wake();
  }

  function step(by) {
    if (!search.count) return;
    select(selected < 0 ? (by > 0 ? 0 : search.count - 1)
      : (selected + by + search.count) % search.count);
  }

  // Select the match nearest a tap, if there is one within a fingertip.
  function tap(px, py) {
    if (!search.query) return;
    if (follow && py < taper.height) {
      const row = taper.rows.find(t => py < t.top + t.line);
      const col = Math.floor((px - EDGE) / (width - EDGE * 2) * row.chars);
      const i = row.start + (row.start || col < 1 ? col : col - 1);
      for (let k = 0; k < search.query.length && k <= i; k++) {
        if (i - k < search.scanned && search.matches(i - k)) { select(search.indexOf(i - k)); return; }
      }
      return;
    }
    const x = cam.x + (px - width / 2) / cam.scale, y = cam.y + (py - height / 2) / cam.scale;
    const reach = (touch ? 24 : 14) / cam.scale;
    const len = search.query.length;
    let best = -1, bestD = reach;
    for (let row = Math.floor(y - reach); row <= y + reach; row++) {
      for (let col = Math.floor((x - reach) / CELL_W) - len + 1; col <= (x + reach) / CELL_W; col++) {
        const i = layout.digitAt(col, row);
        if (i < 0 || i >= search.scanned || !search.matches(i)) continue;
        const left = col * CELL_W, right = (col + len) * CELL_W;
        const d = Math.hypot(Math.max(left - x, 0, x - right), Math.max(row - y, 0, y - row - 1));
        if (d < bestD) { best = i; bestD = d; }
      }
    }
    if (best >= 0) select(search.indexOf(best));
  }

  // ---- Graphics -----------------------------------------------------------
  let gl, paint, dots, textures, hitBuffers, ringBuffer, glyphs, uploaded, hitsUp, hitsVersion;

  function program(vertex, fragment) {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(p) || 'Graphics program failed');
    }
    const at = {};
    return { p, u: name => (name in at ? at[name] : (at[name] = gl.getUniformLocation(p, name))) };
  }

  function dataTexture(unit, size) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }

  function startGraphics() {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) throw new Error('No WebGL 2');
    paint = program(COVER_VERTEX, DIGIT_FRAGMENT);
    dots = program(DOT_VERTEX, DOT_FRAGMENT);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.useProgram(paint.p);
    textures = [];
    for (let p = 0; p < MAX_PAGES; p++) {
      dataTexture(p, 1); // a stand-in until the page has digits
      gl.uniform1i(paint.u('uPage' + p), p);
    }
    gl.uniform1i(paint.u('uGlyphs'), MAX_PAGES);
    glyphs = gl.createTexture();
    drawGlyphs();
    hitBuffers = [];
    ringBuffer = gl.createBuffer();
    uploaded = 0;
    hitsUp = 0;
    hitsVersion = -1;
    gl.enableVertexAttribArray(0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  function drawGlyphs() {
    const w = 192, h = 320, art = document.createElement('canvas');
    art.width = w * 10;
    art.height = h;
    const c = art.getContext('2d');
    c.fillRect(0, 0, art.width, h);
    c.fillStyle = '#fff';
    c.font = '600 290px "Red Hat Mono", ui-monospace, Menlo, Consolas, monospace';
    c.textAlign = 'center';
    for (let d = 0; d < 10; d++) c.fillText(d, w * (d + 0.5), h * 0.8);
    gl.activeTexture(gl.TEXTURE0 + MAX_PAGES);
    gl.bindTexture(gl.TEXTURE_2D, glyphs);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  // Send newly shown digits to the graphics chip, in whole rows of 4096.
  function uploadDigits() {
    while (uploaded < shown) {
      const p = Math.floor(uploaded / PAGE);
      if (!textures[p]) textures[p] = dataTexture(p, 4096);
      gl.activeTexture(gl.TEXTURE0 + p);
      gl.bindTexture(gl.TEXTURE_2D, textures[p]);
      const end = Math.min(shown, (p + 1) * PAGE);
      const a = Math.floor((uploaded - p * PAGE) / 4096), b = Math.ceil((end - p * PAGE) / 4096);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, a, 4096, b - a, gl.RED_INTEGER, gl.UNSIGNED_BYTE,
        digits.pages[p], a * 4096);
      uploaded = end;
    }
  }

  function uploadHits() {
    if (hitsVersion !== search.version) { hitsVersion = search.version; hitsUp = 0; }
    while (hitsUp < search.count) {
      const c = Math.floor(hitsUp / CHUNK), from = hitsUp % CHUNK;
      const to = Math.min(CHUNK, search.count - c * CHUNK);
      if (!hitBuffers[c]) {
        hitBuffers[c] = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, hitBuffers[c]);
        gl.bufferData(gl.ARRAY_BUFFER, CHUNK * 4, gl.DYNAMIC_DRAW);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, hitBuffers[c]);
      gl.bufferSubData(gl.ARRAY_BUFFER, from * 4, search.chunks[c], from, to - from);
      hitsUp = c * CHUNK + to;
    }
  }

  function setCommon(prog) {
    gl.useProgram(prog.p);
    const { strips } = layout, boxes = [], starts = [];
    for (const s of strips) { boxes.push(s.x, s.y, s.w, s.h); starts.push(s.start); }
    gl.uniform2f(prog.u('uCam'), cam.x, cam.y);
    gl.uniform2f(prog.u('uRes'), canvas.width, canvas.height);
    gl.uniform1f(prog.u('uScale'), cam.scale * dpr);
    gl.uniform1i(prog.u('uStrips'), strips.length);
    gl.uniform4iv(prog.u('uStrip'), boxes);
    gl.uniform1uiv(prog.u('uStart'), starts);
    gl.uniform1i(prog.u('uLen'), search.query.length);
  }

  function drawDots(buffer, count, size, color, alpha, ring) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 0, 0);
    gl.uniform1f(dots.u('uSize'), size);
    gl.uniform1f(dots.u('uDot'), size);
    gl.uniform1f(dots.u('uRing'), ring);
    gl.uniform4f(dots.u('uColor'), ...color, alpha);
    gl.drawArrays(gl.POINTS, 0, count);
  }

  function drawRing(i, size, color, alpha) {
    gl.bindBuffer(gl.ARRAY_BUFFER, ringBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Uint32Array([i]), gl.STREAM_DRAW);
    drawDots(ringBuffer, 1, size * dpr, color, alpha, 2 * dpr);
  }

  // Rare matches get bigger dots. Very common ones get single pixels.
  function dotSize() {
    const n = search.count;
    return n < 50 ? 9 * dpr : n < 3000 ? 5 * dpr : n < 30000 ? 3 * dpr : n < 300000 ? 2 : 1;
  }

  function draw(now) {
    uploadDigits();
    uploadHits();
    gl.viewport(0, 0, canvas.width, canvas.height);
    // Keep clear of the big digits while they are showing.
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0.078, 0.063, 0.075, 1); // the page's background
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (follow) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, canvas.width, Math.max(0, canvas.height - Math.ceil(taper.height * dpr)));
    }
    gl.disable(gl.BLEND);
    setCommon(paint);
    gl.uniform1ui(paint.u('uShown'), shown);
    gl.uniform1i(paint.u('uSel'), selected < 0 ? -1 : search.hit(selected));
    if (search.wanted.length) gl.uniform1uiv(paint.u('uQuery'), Uint32Array.from(search.wanted));
    gl.bindBuffer(gl.ARRAY_BUFFER, ringBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, 16, gl.STREAM_DRAW);
    gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (!search.count) return;
    const scale = cam.scale * dpr, size = Math.max(dotSize(), scale);
    const matchWide = search.query.length * CELL_W * scale;
    const small = scale < 1.5 || matchWide < size * 1.5;
    gl.enable(gl.BLEND);
    setCommon(dots);
    if (small) {
      const alpha = search.count > 300000 ? 0.6 : 1;
      for (let c = 0; c * CHUNK < search.count; c++) {
        drawDots(hitBuffers[c], Math.min(CHUNK, search.count - c * CHUNK), size, HIT, alpha, 0);
      }
    }
    if (selected >= 0 && matchWide < 20 * dpr) drawRing(search.hit(selected), 22, WHITE, 1);
    for (const p of pulses) {
      const age = (now - p.at) / 1500;
      drawRing(p.i, 10 + 40 * age, HIT, 1 - age);
    }
  }

  // ---- The big digits at the top ------------------------------------------
  let taperKey = '';

  function drawTaper() {
    $('taper').classList.toggle('away', !follow);
    const len = search.query.length, end = Math.min(shown, taper.count);
    const chosen = selected < 0 ? -1 : search.hit(selected);
    const key = [end, Math.min(shown, taper.count + len), search.version, chosen].join();
    if (key === taperKey) return;
    taperKey = key;
    // 0 for plain, 1 for part of a match, 2 for part of the selected match
    const paint = new Uint8Array(taper.count + len);
    for (let i = 0; len && i < end && i + len <= shown; i++) {
      if (search.matches(i)) for (let k = i; k < i + len; k++) paint[k] = Math.max(paint[k], 1);
    }
    if (chosen >= 0) paint.fill(2, chosen, chosen + len);

    $('taper').replaceChildren(...taper.rows.filter(t => t.start < end).map(t => {
      const row = document.createElement('div');
      row.style.fontSize = t.font + 'px';
      row.style.lineHeight = t.line + 'px';
      const stop = Math.min(end, t.start + t.count);
      for (let i = t.start; i < stop;) {
        let j = i + 1;
        while (j < stop && paint[j] === paint[i]) j++;
        let text = digits.text(i, j);
        if (i === 0) text = text[0] + '.' + text.slice(1);
        if (paint[i]) {
          const mark = document.createElement('mark');
          if (paint[i] === 2) mark.className = 'cur';
          mark.textContent = text;
          row.append(mark);
        } else row.append(text);
        i = j;
      }
      return row;
    }));
  }

  // ---- Words --------------------------------------------------------------
  function statusText() {
    if (ended === 'failed') return 'This browser could not start the calculation. Try updating it.';
    return describe({
      number: NUMBERS[which], query: search.query, count: search.count, selected,
      places: Math.max(0, shown - 1), finished: Boolean(ended) && shown === digits.length,
    });
  }

  function drawText() {
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    set($('count'), shown ? comma(Math.max(0, shown - 1)) + ' digits' : 'Starting…');
    set($('status'), statusText());
    $('prev').disabled = $('next').disabled = !search.count;
    $('all').hidden = follow;
    $('near').hidden = selected < 0;
    if (selected >= 0) {
      const i = search.hit(selected), end = i + search.query.length;
      const from = Math.max(0, i - 6), to = Math.min(shown, end + 6);
      const key = i + ':' + to;
      if ($('near').dataset.key !== key) {
        $('near').dataset.key = key;
        const where = document.createElement('small');
        where.textContent = i ? `Starts at digit ${comma(i)} after the point` : 'Right at the start';
        const found = document.createElement('b');
        found.textContent = digits.text(i, end);
        $('near').replaceChildren(where, (from ? '…' : '') + digits.text(from, i), found,
          digits.text(end, to) + '…');
      }
    }
  }

  // ---- Main loop: sleeps when nothing is happening ------------------------
  let queued = false, last = 0, lastText = 0;

  function wake() {
    if (!queued) { queued = true; requestAnimationFrame(frame); }
  }

  // Digits start at reading pace and speed up as they shrink. Later
  // on, each batch is spread over the time the next one takes to compute.
  function stream(now, dt) {
    const waiting = digits.length - shown;
    if (!waiting) return;
    const pace = Math.min(1e6, 4 + shown * 0.4);
    const expected = ended ? 20 : batch.ms * 2.5 / 1000;
    const left = Math.max(0.5, expected * 0.05, expected - (now - batch.at) / 1000);
    const speed = calm ? Infinity : Math.min(pace, waiting / left);
    owed += speed * dt;
    const add = Math.min(waiting, Math.floor(owed));
    owed -= Math.floor(owed) || 0;
    if (!Number.isFinite(owed)) owed = 0;
    shown += add;
    layout.grow(shown);
  }

  function frame(now) {
    queued = false;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    stream(now, dt);
    askForMore();
    const count = search.count, live = search.caughtUp;
    search.caughtUp = search.scan(shown, 5e6);
    if (live && !calm && search.count - count <= 5) {
      // A match that just arrived: ring it so it gets noticed.
      for (let k = count; k < search.count; k++) pulses.push({ i: search.hit(k), at: now });
    }
    pulses = pulses.filter(p => now - p.at < 1500).slice(-12);
    const moving = moveCamera(dt);
    draw(now);
    drawTaper();
    const busy = shown < digits.length || moving || !search.caughtUp || pulses.length > 0;
    if (!busy || now - lastText > 100) { drawText(); lastText = now; }
    if (busy) wake();
  }

  // ---- Events -------------------------------------------------------------
  function resize() {
    const oldW = width, oldH = height;
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    dpr = Math.min(devicePixelRatio || 1, 3);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    // A phone's keyboard can change the height, so leave things alone then.
    const typing = touch && document.activeElement === $('q');
    if (!layout || width !== oldW || (!typing && height !== oldH)) {
      arrange();
      follow = true;
    }
    drawText();
    wake();
  }

  let typing;
  function setQuery() {
    const text = $('q').value.replace(/\D/g, '');
    if (text === search.query) return;
    search.set(text);
    search.caughtUp = false;
    selected = -1;
    pulses = [];
    follow = true;
    goal = null;
    try { sessionStorage.setItem('q', text); } catch {}
    drawText();
    wake();
  }
  $('q').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(setQuery, 120); });
  $('find').addEventListener('submit', e => { e.preventDefault(); clearTimeout(typing); setQuery(); step(1); });
  $('prev').addEventListener('click', () => step(-1));
  $('all').addEventListener('click', () => { follow = true; goal = null; selected = -1; wake(); });

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const lines = e.deltaMode === 1 ? 20 : 1;
    zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * lines * (e.ctrlKey ? 0.01 : 0.002)));
  }, { passive: false });

  const fingers = new Map();
  let travel = 0;
  const spot = e => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    if (!fingers.size) travel = 0; else travel = 99;
    fingers.set(e.pointerId, spot(e));
    $('q').blur();
  });
  canvas.addEventListener('pointermove', e => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const now = spot(e);
    travel += Math.hypot(now.x - was.x, now.y - was.y);
    if (fingers.size === 2) {
      const [other] = [...fingers].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
      const gap = p => Math.max(20, Math.hypot(p.x - other.x, p.y - other.y));
      zoomAt((now.x + other.x) / 2, (now.y + other.y) / 2, gap(now) / gap(was));
    }
    if (travel > 6 && !follow) { // with every digit in view there is nowhere to go
      cam.x -= (now.x - was.x) / fingers.size / cam.scale;
      cam.y -= (now.y - was.y) / fingers.size / cam.scale;
      if (fingers.size === 1) goal = null;
      wake();
    }
    fingers.set(e.pointerId, now);
  });
  canvas.addEventListener('pointerup', e => {
    if (fingers.delete(e.pointerId) && travel <= 6) { const p = spot(e); tap(p.x, p.y); }
  });
  canvas.addEventListener('pointercancel', e => fingers.delete(e.pointerId));

  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { startGraphics(); wake(); });

  try {
    startGraphics();
    NUMBERS.forEach((number, n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = number.label;
      b.setAttribute('aria-label', number.title);
      b.addEventListener('click', () => { if (n !== which) choose(n); });
      $('numbers').append(b);
    });
    let start = 0;
    try {
      $('q').value = sessionStorage.getItem('q') || '';
      start = Number(sessionStorage.getItem('number')) || 0;
    } catch {}
    choose(NUMBERS[start] ? start : 0);
    resize();
    new ResizeObserver(resize).observe(canvas);
    document.fonts?.load('600 40px "Red Hat Mono"', '0123456789')
      .then(() => { drawGlyphs(); arrange(); wake(); }).catch(() => {});
  } catch (error) {
    console.error(error);
    worker?.terminate();
    $('count').textContent = '';
    $('status').textContent = 'This page needs WebGL 2, which this browser does not offer.';
  }
}
