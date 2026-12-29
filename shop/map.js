/* Two small maps: southern Ontario, fitted to the properties, and the United States. One marker for each city. */
(function (root) {
  const D = root.MAPDATA, NS = "http://www.w3.org/2000/svg", rad = Math.PI / 180;
  const ALIAS = { "stoney creek": [-79.765, 43.217], ancaster: [-79.987, 43.218], dundas: [-79.953, 43.266], "kitchener-waterloo": [-80.505, 43.445] };
  function locate(p) {
    const k = String(p.city || "").trim().toLowerCase().replace(/^saint /, "st. ").replace(/^st /, "st. ");
    return p.country === "US" ? (/,/.test(k) && D.places[k]) || null : /,/.test(k) ? null : D.places[k] || ALIAS[k] || null;
  }
  // Albers equal-area conic, the usual projection for the 48 states.
  const n = (Math.sin(29.5 * rad) + Math.sin(45.5 * rad)) / 2, c = Math.cos(29.5 * rad) ** 2 + 2 * n * Math.sin(29.5 * rad), r0 = Math.sqrt(c - 2 * n * Math.sin(37.5 * rad)) / n;
  const albers = ([x, y]) => { const r = Math.sqrt(c - 2 * n * Math.sin(y * rad)) / n, t = n * (x + 96) * rad; return [r * Math.sin(t), r * Math.cos(t) - r0]; };
  const flat = ([x, y]) => [x * Math.cos(43.3 * rad) * rad, -y * rad];

  /** Pushes markers apart so that none covers another. Each one keeps its true place in x0, y0. */
  function spread(ms, gap, w, h) {
    for (let k = 0; k < 200; k++) {
      let moved = false;
      for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) {
        const a = ms[i], b = ms[j]; let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d >= gap) continue; if (!d) { dx = 0; dy = d = 1; }
        const f = (gap - d) / d / 2 + 0.001; a.x -= dx * f; a.y -= dy * f; b.x += dx * f; b.y += dy * f; moved = true;
      }
      for (const m of ms) { m.x = Math.min(w - 16, Math.max(16, m.x)); m.y = Math.min(h - 16, Math.max(16, m.y)); }
      if (!moved) break;
    }
    return ms;
  }
  /** Finds a free side for each label: right, left, above, below. */
  function label(ms, w, h) {
    const boxes = ms.map((m) => [m.x - 14, m.y - 14, m.x + 14, m.y + 14]), hit = (b) => b[0] < 2 || b[2] > w - 2 || b[1] < 2 || b[3] > h - 2 || boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    for (const m of ms) {
      m.text = m.name.replace(/, [A-Z]{2}$/, ""); const t = m.text.length * 7.1 + 4;
      const sides = [[m.x + 18, m.y + 5, "start"], [m.x - 18, m.y + 5, "end"], [m.x, m.y - 18, "middle"], [m.x, m.y + 30, "middle"], [m.x + 14, m.y - 18, "end"], [m.x + 14, m.y + 30, "end"], [m.x - 14, m.y - 18, "start"], [m.x - 14, m.y + 30, "start"]];
      const box = ([x, y, a]) => { const l = a === "start" ? x : a === "end" ? x - t : x - t / 2; return [l, y - 12, l + t, y + 4]; };
      m.label = sides.find((s) => !hit(box(s))) || null; if (m.label) boxes.push(box(m.label));
    }
    return hit;
  }
  const el = (tag, at, text) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (text != null) e.textContent = text; return e; };

  function draw(svg, us, groups, picked, choose) {
    const w = svg.clientWidth || 340, h = svg.clientHeight || 340, project = us ? albers : flat;
    let box = us ? [[-124.7, 48.9], [-67, 47.3], [-81, 25], [-117.1, 32.5], [-97, 25.9], [-95, 49.3]] : groups.map((g) => g.at);
    box = box.map(project); let x0 = Math.min(...box.map((p) => p[0])), x1 = Math.max(...box.map((p) => p[0])), y0 = Math.min(...box.map((p) => p[1])), y1 = Math.max(...box.map((p) => p[1]));
    const min = us ? 0 : 0.012; if (x1 - x0 < min) { const m = (x0 + x1) / 2; x0 = m - min / 2; x1 = m + min / 2; }
    const px = us ? 10 : 54, py = us ? 10 : 48, k = Math.min((w - 2 * px) / (x1 - x0), (h - 2 * py) / (y1 - y0 || 1e-9)), ox = (w - k * (x1 + x0)) / 2, oy = (h - k * (y1 + y0)) / 2;
    const at = (ll) => { const p = project(ll); return [p[0] * k + ox, p[1] * k + oy]; };
    const path = (rings) => rings.map((r) => { let d = ""; for (let i = 0; i < r.length; i += 2) { const p = at([r[i], r[i + 1]]); d += (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); } return d + "Z"; }).join("");
    // Shorelines come on a 1 km grid, so curve through the middle of each step.
    const curve = (rings) => rings.map((r) => { const q = []; for (let i = 0; i < r.length - 2; i += 2) q.push(at([r[i], r[i + 1]])); const mid = (a, b) => ((a[0] + b[0]) / 2).toFixed(1) + " " + ((a[1] + b[1]) / 2).toFixed(1); return "M" + mid(q[q.length - 1], q[0]) + q.map((a, i) => `Q${a[0].toFixed(1)} ${a[1].toFixed(1)} ${mid(a, q[(i + 1) % q.length])}`).join("") + "Z"; }).join("");
    const out = [el("path", { d: us ? path(D.states) : curve(D.lakes), class: us ? "land" : "water" })];
    const ms = groups.map((g) => { const [x, y] = at(g.at); return { ...g, x, y, x0: x, y0: y }; });
    spread(ms, 31, w, h); const hit = label(ms, w, h);
    if (!us) for (const [t, x, y] of [["Lake Ontario", -79.1, 43.45], ["Lake Erie", -80.4, 42.5], ["Lake Huron", -82, 43.7]]) { const p = at([x, y]); if (!hit([p[0] - 40, p[1] - 12, p[0] + 40, p[1] + 4])) out.push(el("text", { x: p[0], y: p[1], "text-anchor": "middle", class: "lake" }, t)); }
    for (const m of ms) if (Math.hypot(m.x - m.x0, m.y - m.y0) > 6) out.push(el("line", { x1: m.x, y1: m.y, x2: m.x0, y2: m.y0, class: "lead" }), el("circle", { cx: m.x0, cy: m.y0, r: 2.5, class: "true" }));
    for (const m of ms) {
      const g = el("g", { class: "pin" + (m.good ? " good" : "") + (picked === m.name ? " on" : ""), role: "button", tabindex: 0, "aria-pressed": picked === m.name, "aria-label": `${m.name}: ${m.count} ${m.count === 1 ? "property" : "properties"}${m.good ? ", at least one passes" : ""}` });
      g.append(el("title", {}, `${m.name}: ${m.count}`), el("circle", { cx: m.x, cy: m.y, r: 22, fill: "transparent" }), el("circle", { cx: m.x, cy: m.y, r: 13, class: "dot" }), el("text", { x: m.x, y: m.y + 5, "text-anchor": "middle", class: "count" }, m.count));
      if (m.label) g.append(el("text", { x: m.label[0], y: m.label[1], "text-anchor": m.label[2], class: "city" }, m.text));
      g.onclick = () => choose(m.name); g.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(m.name); } };
      out.push(g);
    }
    svg.replaceChildren(...out);
  }
  const api = { locate, spread, draw };
  if (typeof module !== "undefined") module.exports = api; else root.PropertyMap = api;
})(globalThis);
