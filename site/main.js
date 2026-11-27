// stefanhm.com: the isolux field in the hero and the project reel below
// it; the rest of the page is still. No dependencies, and an enhancement
// only: without JavaScript the reel is a plain horizontal scroller.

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
  const H = 150; // mounting height, CSS px
  const H2 = H * H;
  const PEAK = 560; // lux directly below a lone luminaire
  const LEVELS = [60, 120, 200, 300, 450, 650];
  const KEY_LEVEL = 300; // drawn in the accent colour
  const style = getComputedStyle(document.documentElement);
  const ink = style.getPropertyValue("--ink").trim() || "#16171a";
  const accent = style.getPropertyValue("--accent").trim() || "#d97a1f";

  let w = 0, h = 0, dpr = 1, cols = 0, rows = 0, field;
  let lamps = [];
  let start = performance.now();
  let dim = 1;
  let frame = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, cx: 0, cy: 0, on: 0, target: 0 };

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
      ctx.globalAlpha = isKey ? 0.85 : 0.16 + 0.05 * n;
      ctx.stroke();
    });

    // Luminaires as Stefán draws them on his lighting plans.
    lamps.forEach((l, i) => drawLuminaire(l.x, l.y, `L${i + 1}`, 0.3 + 0.6 * lampPower(l, now)));
    if (pointer.on > 0.01) drawLuminaire(pointer.x, pointer.y, `L${lamps.length + 1}`, 0.9 * pointer.on);
    ctx.globalAlpha = 1;
  }

  // The ceiling luminaire symbol from his plans: a ring with a cross whose
  // arms reach past it, and the luminaire's type label beside it.
  function drawLuminaire(x, y, label, alpha) {
    const r = 6.5;
    const arm = 10.5;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.moveTo(x - arm, y);
    ctx.lineTo(x + arm, y);
    ctx.moveTo(x, y - arm);
    ctx.lineTo(x, y + arm);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.fillStyle = ink;
    ctx.globalAlpha = alpha * 0.7;
    ctx.font = "500 10px 'Plex Mono', ui-monospace, monospace";
    ctx.fillText(label, x + arm + 3, y - arm + 2);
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

  let onScreen = true;
  function kick() {
    if (!frame && onScreen) frame = requestAnimationFrame(tick);
  }

  function onScroll() {
    // The cursor stays put on screen while the page moves under it.
    if (pointer.target === 1) {
      const r = canvas.getBoundingClientRect();
      pointer.tx = pointer.cx - r.left;
      pointer.ty = pointer.cy - r.top;
      kick();
    }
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
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    kick();
  }).observe(canvas);

  if (!reduceMotion) {
    addEventListener("scroll", onScroll, { passive: true });
    // Follow the cursor anywhere on the page. Its light only switches off
    // over the header bar; further down it fades with distance, as real
    // light does, so there is no edge where it pops out.
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      if (e.target.closest?.(".top")) {
        if (pointer.target !== 0) {
          pointer.target = 0;
          kick();
        }
        return;
      }
      pointer.cx = e.clientX;
      pointer.cy = e.clientY;
      const r = canvas.getBoundingClientRect();
      pointer.tx = e.clientX - r.left;
      pointer.ty = e.clientY - r.top;
      if (pointer.on < 0.01) {
        pointer.x = pointer.tx;
        pointer.y = pointer.ty;
      }
      pointer.target = 1;
      kick();
    });
    // The cursor left the window.
    document.documentElement.addEventListener("pointerleave", () => {
      pointer.target = 0;
      kick();
    });
  }
}

/* Project reel ---------------------------------------------------------------
   One drawing per project across the page, the current one centred and
   lit, its neighbours dimmed on either side. While nobody is using it, it
   moves on every few seconds and fades back to the start after the last.
   Hovering, focusing or touching it stops that. Then:
     - the wheel or a trackpad swipe steps project by project,
     - a mouse can drag it,
     - clicking a dimmed neighbour brings it to the centre,
     - the ruler ticks below jump to a project.
   At either end the wheel scrolls the page again. */

function projectReel(reel, ticks) {
  const items = [...reel.querySelectorAll(".reel-item")];
  const DELAY = 4500;
  let timer = 0;
  let engaged = false; // pointer over it, focus inside, or a drag
  let visible = false;
  let wheelLock = 0;

  const centre = (it) => it.offsetLeft + it.offsetWidth / 2;
  const leftFor = (it) => centre(it) - reel.clientWidth / 2;
  const current = () => {
    const mid = reel.scrollLeft + reel.clientWidth / 2;
    let best = 0;
    items.forEach((it, i) => {
      if (Math.abs(centre(it) - mid) < Math.abs(centre(items[best]) - mid)) best = i;
    });
    return best;
  };

  function show(i) {
    if (i >= items.length || i < 0) {
      // Past either end: fade out, jump to the other end, fade back in.
      const target = i < 0 ? items.length - 1 : 0;
      reel.classList.add("is-fading");
      setTimeout(() => {
        reel.scrollTo({ left: leftFor(items[target]), behavior: "instant" });
        reel.classList.remove("is-fading");
      }, 450);
      return;
    }
    reel.scrollTo({ left: leftFor(items[i]), behavior: reduceMotion ? "instant" : "smooth" });
  }
  const step = (dir) => show(current() + dir);

  // Ruler ticks: one per project, the current one long and lit.
  const marks = items.map((it, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", `${it.querySelector(".reel-title").textContent} (${i + 1} af ${items.length})`);
    b.addEventListener("click", () => show(i));
    ticks.append(b);
    return b;
  });
  ticks.hidden = items.length < 2;

  let queued = false;
  function update() {
    queued = false;
    const i = current();
    items.forEach((it, k) => it.classList.toggle("is-current", k === i));
    marks.forEach((m, k) => m.toggleAttribute("aria-current", k === i));
  }
  const request = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  };
  reel.addEventListener("scroll", request, { passive: true });
  addEventListener("resize", request);
  update();

  function schedule() {
    clearTimeout(timer);
    if (!reduceMotion && visible && !engaged && !document.hidden && items.length > 1) {
      timer = setTimeout(() => {
        step(1);
        schedule();
      }, DELAY);
    }
  }
  const engage = (on) => {
    engaged = on;
    schedule();
  };
  for (const el of [reel, ticks]) {
    el.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && engage(true));
    el.addEventListener("pointerleave", () => engage(false));
  }
  reel.addEventListener("touchstart", () => engage(true), { passive: true });
  reel.addEventListener("focusin", () => engage(true));
  reel.addEventListener("focusout", () => engage(false));

  reel.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // pinch, or a sideways swipe
      const dir = Math.sign(e.deltaY);
      const i = current();
      if ((dir > 0 && i === items.length - 1) || (dir < 0 && i === 0)) return;
      e.preventDefault();
      if (performance.now() < wheelLock) return;
      wheelLock = performance.now() + 380;
      step(dir);
    },
    { passive: false },
  );

  // Dragging with a mouse. Touch screens already swipe natively.
  let drag = null;
  reel.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    drag = { x: e.clientX, left: reel.scrollLeft, from: current(), moved: false, id: e.pointerId };
  });
  reel.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 5) {
      drag.moved = true;
      reel.setPointerCapture(drag.id);
      reel.classList.add("is-dragging");
    }
    if (drag.moved) reel.scrollLeft = drag.left - dx;
  });
  const endDrag = (e) => {
    if (!drag) return;
    if (drag.moved) {
      reel.classList.remove("is-dragging");
      // A short pull is enough to move on by one; a long one lands where it is.
      const i = current();
      const dir = Math.sign(drag.x - e.clientX);
      show(i === drag.from && Math.abs(drag.x - e.clientX) > 40 ? i + dir : i);
      // The click that ends a drag is not a click on the project.
      reel.addEventListener("click", (c) => c.preventDefault(), { capture: true, once: true });
    }
    drag = null;
  };
  reel.addEventListener("pointerup", endDrag);
  reel.addEventListener("pointercancel", endDrag);

  // A dimmed neighbour comes to the centre on the first click.
  items.forEach((it, i) => {
    it.querySelector("a").addEventListener("click", (e) => {
      if (i !== current()) {
        e.preventDefault();
        show(i);
      }
    });
  });

  // Start centred on the first project.
  reel.scrollTo({ left: leftFor(items[0]), behavior: "instant" });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }).observe(reel);
  document.addEventListener("visibilitychange", schedule);
}

const canvas = document.querySelector(".isolux");
if (canvas) isoluxField(canvas, canvas.parentElement);
const reel = document.querySelector(".reel");
const ticks = document.querySelector(".reel-ticks");
if (reel && ticks) projectReel(reel, ticks);
