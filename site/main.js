// stefanhm.com: the isolux field in the hero, the career "cable run" and
// gentle reveals on scroll. No dependencies. Everything here is an
// enhancement: without JavaScript the page is complete, just still.

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

/* Isolux field ----------------------------------------------------------
   Each luminaire is a point source mounted at height H. The horizontal
   illuminance it gives a point at floor distance r is
       E = I * H / (r^2 + H^2)^(3/2)     (inverse-square and cosine law).
   The field is the sum over all luminaires, sampled on a grid, and the
   contour lines (isolux lines, as in a DIALux plot) are traced with
   marching squares. The visitor's pointer is one more luminaire. */

function isoluxField(canvas, host) {
  const ctx = canvas.getContext("2d");
  const CELL = 6; // grid step, CSS px
  const H = 95; // mounting height, CSS px
  const H2 = H * H;
  const PEAK = 850; // lux directly below a lone luminaire
  const LEVELS = [25, 50, 100, 150, 200, 300, 400, 500, 600, 750, 900];
  const KEY_LEVEL = 400; // drawn in the accent colour
  const style = getComputedStyle(document.documentElement);
  const ink = style.getPropertyValue("--ink").trim() || "#16171a";
  const accent = style.getPropertyValue("--accent").trim() || "#d97a1f";

  let w = 0, h = 0, dpr = 1, cols = 0, rows = 0, field;
  let lamps = [];
  let start = performance.now();
  let dim = 1;
  let frame = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, on: 0, target: 0 };

  function layout() {
    const r = canvas.getBoundingClientRect();
    w = r.width;
    h = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    cols = Math.ceil(w / CELL) + 1;
    rows = Math.ceil(h / CELL) + 1;
    field = new Float32Array(cols * rows);

    // On wide screens, a regular grid of downlights to the right of the
    // text. On narrow ones, a row hung just above the top edge, so only
    // their light reaches down behind the text.
    const wide = w > 960;
    const nx = 3;
    const x0 = w * (wide ? 0.56 : 0.2);
    const x1 = w * 0.9;
    const ys = wide ? [h * 0.3, h * 0.74] : [-H * 0.35];
    lamps = [];
    ys.forEach((y, row) => {
      for (let i = 0; i < nx; i++) {
        const x = x0 + ((x1 - x0) * i) / (nx - 1);
        // Order of switching on: left to right, row by row.
        lamps.push({ x, y, I: PEAK * H2, delay: (row * nx + i) * 140 });
      }
    });
  }

  function lampPower(lamp, now) {
    if (reduceMotion) return 1;
    return easeOut(clamp((now - start - 250 - lamp.delay) / 900));
  }

  function draw(now) {
    const sources = lamps.map((l) => ({ x: l.x, y: l.y, I: l.I * lampPower(l, now) }));
    if (pointer.on > 0.01) {
      sources.push({ x: pointer.x, y: pointer.y, I: PEAK * 1.15 * H2 * pointer.on });
    }

    for (let j = 0; j < rows; j++) {
      const y = j * CELL;
      for (let i = 0; i < cols; i++) {
        const x = i * CELL;
        let e = 0;
        for (const s of sources) {
          const dx = x - s.x;
          const dy = y - s.y;
          const d2 = dx * dx + dy * dy + H2;
          e += (s.I * H) / (d2 * Math.sqrt(d2));
        }
        field[j * cols + i] = e * dim;
      }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 1;
    ctx.lineJoin = "round";

    LEVELS.forEach((level, n) => {
      ctx.beginPath();
      traceContour(level);
      const isKey = level === KEY_LEVEL;
      ctx.strokeStyle = isKey ? accent : ink;
      ctx.globalAlpha = isKey ? 0.85 : 0.12 + 0.04 * n;
      ctx.stroke();
    });

    // Luminaire symbols: a circle with a cross, as on a drawing.
    ctx.strokeStyle = ink;
    lamps.forEach((l) => drawLuminaire(l.x, l.y, 0.25 + 0.5 * lampPower(l, now)));
    if (pointer.on > 0.01) drawLuminaire(pointer.x, pointer.y, 0.75 * pointer.on);
    ctx.globalAlpha = 1;
  }

  function drawLuminaire(x, y, alpha) {
    const r = 6;
    const k = r * Math.SQRT1_2;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.moveTo(x - k, y - k);
    ctx.lineTo(x + k, y + k);
    ctx.moveTo(x + k, y - k);
    ctx.lineTo(x - k, y + k);
    ctx.stroke();
  }

  // Marching squares. Corners: a top-left, b top-right, c bottom-right,
  // d bottom-left; each segment joins the two cell edges the level crosses.
  function traceContour(L) {
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const a = field[j * cols + i];
        const b = field[j * cols + i + 1];
        const c = field[(j + 1) * cols + i + 1];
        const d = field[(j + 1) * cols + i];
        const idx = ((a >= L) << 3) | ((b >= L) << 2) | ((c >= L) << 1) | (d >= L);
        if (idx === 0 || idx === 15) continue;

        const x = i * CELL;
        const y = j * CELL;
        const top = () => [x + (CELL * (L - a)) / (b - a), y];
        const right = () => [x + CELL, y + (CELL * (L - b)) / (c - b)];
        const bottom = () => [x + (CELL * (L - d)) / (c - d), y + CELL];
        const left = () => [x, y + (CELL * (L - a)) / (d - a)];

        switch (idx) {
          case 1: case 14: seg(left(), bottom()); break;
          case 2: case 13: seg(bottom(), right()); break;
          case 3: case 12: seg(left(), right()); break;
          case 4: case 11: seg(top(), right()); break;
          case 6: case 9: seg(top(), bottom()); break;
          case 7: case 8: seg(left(), top()); break;
          case 5: seg(top(), right()); seg(left(), bottom()); break;
          case 10: seg(left(), top()); seg(bottom(), right()); break;
        }
      }
    }
  }

  function seg(p, q) {
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
  }

  // Animation runs only while something is changing.
  function tick(now) {
    frame = 0;
    pointer.x += (pointer.tx - pointer.x) * 0.14;
    pointer.y += (pointer.ty - pointer.y) * 0.14;
    pointer.on += (pointer.target - pointer.on) * 0.08;
    draw(now);

    const switchingOn = lamps.some((l) => lampPower(l, now) < 1);
    const moving =
      Math.abs(pointer.tx - pointer.x) > 0.3 ||
      Math.abs(pointer.ty - pointer.y) > 0.3 ||
      Math.abs(pointer.target - pointer.on) > 0.005;
    if (switchingOn || moving) kick();
  }

  function kick() {
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function onScroll() {
    const rect = host.getBoundingClientRect();
    const passed = clamp(-rect.top / Math.max(rect.height, 1));
    const next = 1 - 0.85 * passed;
    if (Math.abs(next - dim) > 0.001 && rect.bottom > 0) {
      dim = next;
      kick();
    }
  }

  layout();
  kick();
  new ResizeObserver(() => {
    layout();
    kick();
  }).observe(canvas);

  if (!reduceMotion) {
    addEventListener("scroll", onScroll, { passive: true });
    host.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const r = canvas.getBoundingClientRect();
      pointer.tx = e.clientX - r.left;
      pointer.ty = e.clientY - r.top;
      if (pointer.target === 0) {
        pointer.x = pointer.tx;
        pointer.y = pointer.ty;
      }
      pointer.target = 1;
      kick();
    });
    host.addEventListener("pointerleave", () => {
      pointer.target = 0;
      kick();
    });
  }
}

/* Cable run --------------------------------------------------------------
   Each timeline list has a wire through its nodes. As the reading line
   (60% down the window) passes a node, the node lights up and the wire
   to the next node fills. */

function cableRuns(lists) {
  let queued = false;

  function update() {
    queued = false;
    const line = innerHeight * 0.6;
    lists.forEach((list) => {
      const items = [...list.children];
      const tops = items.map((li) => li.getBoundingClientRect().top);
      items.forEach((li, i) => {
        const next = tops[i + 1];
        const fill = next === undefined ? 0 : clamp((line - tops[i]) / (next - tops[i]));
        li.style.setProperty("--fill", fill.toFixed(3));
        li.classList.toggle("lit", line >= tops[i]);
      });
    });
  }

  const request = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  };
  addEventListener("scroll", request, { passive: true });
  addEventListener("resize", request);
  update();
}

/* Scroll progress in the header, like a dimmer fader. */

function progressBar(bar) {
  let queued = false;
  const update = () => {
    queued = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? clamp(scrollY / max) : 0})`;
  };
  addEventListener(
    "scroll",
    () => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );
  update();
}

/* Reveals: content below the fold rises in once, the first time it is
   seen. Items in the same list follow each other by a beat. */

function reveals(elements) {
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("in");
        io.unobserve(entry.target);
      });
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  elements.forEach((el) => {
    if (el.getBoundingClientRect().top < innerHeight) return; // already in view
    const siblings = [...el.parentElement.children];
    el.style.transitionDelay = `${Math.min(siblings.indexOf(el), 4) * 70}ms`;
    el.classList.add("reveal");
    io.observe(el);
  });
}

const canvas = document.querySelector(".isolux");
if (canvas) isoluxField(canvas, canvas.parentElement);
cableRuns(document.querySelectorAll(".entries"));
const bar = document.querySelector(".progress");
if (bar) progressBar(bar);
if (!reduceMotion) {
  reveals(document.querySelectorAll(".section-head, .entries > li, .empty, .contact > *"));
}
