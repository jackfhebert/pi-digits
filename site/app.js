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
  const WHITE = [1, 1, 1];
  // The match color is set once, as --hit in style.css (written #rrggbb).
  const HIT = getComputedStyle(document.documentElement).getPropertyValue('--hit')
    .match(/[0-9a-f]{2}/gi).map(h => parseInt(h, 16) / 255);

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
    overview(true);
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
    $('idea').textContent = NUMBERS[n].idea;
    steady = false;
    [...$('numbers').children].forEach((b, k) => b.setAttribute('aria-pressed', k === n));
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
    // The rows below carry on at about the size where the taper stops.
    layout = new Layout({ width: wide, height: height - taper.height - 12, size: taper.rows[taper.rows.length - 1].line * 0.8, start: taper.count });
    layout.fit(shown);
    cam.scale = 0;
  }

  // Every digit in view: full-width rows, starting right under the taper.
  function fitAll() {
    const { scale } = layout;
    return { x: layout.cols * CELL_W / 2, y: (height / 2 - taper.height) / scale, scale };
  }

  // Switch between seeing every digit and being zoomed in. The small rows of the
  // taper are hidden while zoomed in, so then the plane takes over those digits.
  function overview(on) {
    follow = on;
    if (layout) layout.start = on ? taper.count : taper.readable;
  }

  // How much of the top the big digits use: all their rows, or just the first
  // while zoomed in, so there is always something familiar on screen.
  const topSpace = () => (follow ? taper.height : taper.rows[0].line);

  // The nearest spot to (x, y) that leaves no blank space around the digits.
  function inside(x, y, scale) {
    const across = layout.cols * CELL_W;
    const down = Math.ceil((shown - layout.start) / layout.cols);
    const halfW = (width / 2 - EDGE) / scale;
    const top = (height / 2 - topSpace()) / scale;       // first row under the big digits
    const bottom = down - (height / 2 - 72) / scale;     // last row above the button
    return {
      x: across < halfW * 2 ? across / 2 : Math.min(across - halfW, Math.max(halfW, x)),
      y: Math.max(top, Math.min(bottom, y)),
    };
  }

  // Returns true while still moving.
  function moveCamera(dt) {
    const to = follow ? fitAll() : goal;
    if (!to) {
      // Zoomed or dragged by hand: ease back if that left a gap.
      const near = inside(cam.x, cam.y, cam.scale);
      const off = Math.hypot(near.x - cam.x, near.y - cam.y) * cam.scale;
      const ease = calm || off < 0.5 ? 0 : Math.exp(-dt * 10);
      cam.x = near.x + (cam.x - near.x) * ease;
      cam.y = near.y + (cam.y - near.y) * ease;
      return ease > 0;
    }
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
    if (scale <= all) { overview(true); goal = null; wake(); return; }
    const dx = px - width / 2, dy = py - height / 2;
    cam.x += dx / cam.scale - dx / scale;
    cam.y += dy / cam.scale - dy / scale;
    cam.scale = scale;
    overview(false);
    goal = null;
    wake();
  }

  function select(k) {
    selected = k;
    if (search.hit(k) < taper.readable) { overview(true); goal = null; wake(); return; } // already big
    overview(false); // first, because it decides where digits sit
    const { col, row } = layout.place(search.hit(k));
    const len = search.query.length;
    const scale = Math.min(48, width * 0.5 / (len * CELL_W));
    // Centre the match in the space under the big digits.
    goal = {
      ...inside((col + len / 2) * CELL_W, row + 0.5 - topSpace() / 2 / scale, scale),
      scale,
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
    if (py < topSpace()) {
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
    gl.uniform2f(prog.u('uCam'), cam.x, cam.y);
    gl.uniform2f(prog.u('uRes'), canvas.width, canvas.height);
    gl.uniform1f(prog.u('uScale'), cam.scale * dpr);
    gl.uniform1i(prog.u('uCols'), layout.cols);
    gl.uniform1ui(prog.u('uStart'), layout.start);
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
    // Keep clear of the big digits.
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0.078, 0.063, 0.075, 1); // the page's background
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, canvas.width, Math.max(0, canvas.height - Math.ceil(topSpace() * dpr)));
    gl.disable(gl.BLEND);
    setCommon(paint);
    gl.uniform3f(paint.u('uHit'), ...HIT);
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
    $('taper').classList.toggle('zoomed', !follow);
    $('taper').style.height = topSpace() + 'px';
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
      row.style.lineHeight = row.style.height = t.line + 'px';
      row.style.top = t.top + 'px'; // placed exactly, so rounding can't add up
      // Fade from the text color to a softer gray as the rows get tiny.
      const fade = Math.min(1, Math.max(0, (18 - t.font) / 14));
      row.style.color = `color-mix(in srgb, var(--soft) ${Math.round(fade * 100)}%, var(--ink))`;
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
  // The numbers on display hold still, then glide to new values every few
  // seconds. They keep up live for the first digits and right after a search.
  const EVERY = 3000, GLIDE = 1200;
  let steady = false;      // false until the current search has caught up
  const told = { from: 0, to: 0, places: 0, count: 0, at: 0 };

  function refreshNumbers(now) {
    const places = Math.max(0, shown - 1), { count } = search;
    const live = !steady || calm || places < 300 || shown === digits.length || (count && !told.count);
    if (live) {
      Object.assign(told, { from: places, to: places, places, count, at: now });
      steady = search.caughtUp;
      return;
    }
    if (now - told.at >= EVERY) Object.assign(told, { from: told.places, to: places, count, at: now });
    const t = Math.min(1, (now - told.at) / GLIDE);
    told.places = Math.round(told.from + (told.to - told.from) * t * t * (3 - 2 * t));
  }

  function statusText() {
    if (ended === 'failed') return ['Could not start', 'Try updating this browser.'];
    if (!shown) return ['Starting…', ''];
    return describe({
      number: NUMBERS[which], query: search.query, selected,
      count: Math.max(told.count, selected + 1), places: told.places,
      expected: told.to / 10 ** search.query.length, finished: Boolean(ended) && shown === digits.length,
    });
  }

  function drawText() {
    refreshNumbers(performance.now());
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    const [main, detail] = statusText();
    set($('main'), main);
    set($('detail'), detail);
    $('prev').hidden = $('next').hidden = !search.count;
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
  let queued = false, last = 0;
  let settled = true;      // the whole field is in view and the camera is still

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
    if (follow) {
      // Re-wrapping moves every digit, so jump rather than glide. It waits
      // while zoomed in, to leave the digits being looked at alone.
      const before = layout.cols;
      layout.fit(shown);
      if (layout.cols !== before && settled) cam.scale = 0;
    }
    const moving = moveCamera(dt);
    settled = follow && !moving;
    draw(now);
    drawTaper();
    const busy = shown < digits.length || moving || !search.caughtUp || pulses.length > 0;
    drawText();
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
      overview(true);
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
    steady = false;
    selected = -1;
    pulses = [];
    overview(true);
    goal = null;
    try { sessionStorage.setItem('q', text); } catch {}
    drawText();
    wake();
  }
  $('q').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(setQuery, 120); });
  $('find').addEventListener('submit', e => { e.preventDefault(); clearTimeout(typing); setQuery(); step(1); });
  $('prev').addEventListener('click', () => step(-1));
  $('all').addEventListener('click', () => { overview(true); goal = null; selected = -1; wake(); });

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
    if (!fingers.delete(e.pointerId)) return;
    if (travel <= 6) { const p = spot(e); tap(p.x, p.y); return; }
    // A pinch that barely zoomed was probably an accident, so go back.
    if (!fingers.size && !follow && !goal && cam.scale < layout.scale * 1.2) overview(true);
    wake();
  });
  canvas.addEventListener('pointercancel', e => fingers.delete(e.pointerId));

  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { startGraphics(); wake(); });

  try {
    startGraphics();
    NUMBERS.forEach((number, n) => {
      const b = document.createElement('button');
      b.type = 'button';
      for (const size of ['short', 'long']) {
        const text = document.createElement('span');
        text.className = size;
        text.textContent = size === 'short' ? number.label : number.long;
        b.append(text);
      }
      b.setAttribute('aria-label', number.title);
      b.addEventListener('click', () => { if (n !== which) choose(n); });
      $('numbers').append(b);
    });
    try { $('q').value = sessionStorage.getItem('q') || ''; } catch {}
    choose(0); // always open on pi
    resize();
    new ResizeObserver(resize).observe(canvas);
    document.fonts?.load('600 40px "Red Hat Mono"', '0123456789')
      .then(() => { drawGlyphs(); arrange(); wake(); }).catch(() => {});
  } catch (error) {
    console.error(error);
    worker?.terminate();
    $('main').textContent = 'Could not start';
    $('detail').textContent = 'This page needs WebGL 2, which this browser does not offer.';
  }
}
