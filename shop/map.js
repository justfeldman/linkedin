/* A map drawn on a canvas, with no outside map service. World shapes always; streets and shops where we have a street file.
   Positions are 0 to 1 across the world (Web Mercator). Zoom works like other web maps. */
(function (root) {
  const X = (lon) => (lon + 180) / 360, Y = (lat) => { const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
  const lonOf = (x) => x * 360 - 180, latOf = (y) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
  /** Turns a flat list lon,lat,lon,lat into map positions and keeps its edges, so shapes off the screen are skipped. */
  function shape(flat) { const n = flat.length, p = new Float64Array(n), b = [2, 2, -1, -1]; for (let i = 0; i < n; i += 2) { const x = (p[i] = X(flat[i])), y = (p[i + 1] = Y(flat[i + 1])); if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; } return { p, b }; }

  /** Pins that would cover each other become one pin with a count. */
  function group(pins, scale, size = 46) {
    const out = [];
    for (const q of [...pins].sort((a, b) => (b.on ? 1 : 0) - (a.on ? 1 : 0) || b.y - a.y || (a.id < b.id ? -1 : 1))) {
      const g = out.find((o) => Math.abs(o.x - q.x) * scale < size * 1.35 && Math.abs(o.y - q.y) * scale < size * 0.75);
      if (g) g.all.push(q); else out.push({ x: q.x, y: q.y, all: [q] });
    }
    return out;
  }

  function create(box, { pick, moved, shop, city }) {
    const cv = document.createElement("canvas"), layer = document.createElement("div"), g = cv.getContext("2d"); layer.className = "pins"; cv.setAttribute("aria-hidden", "true"); const bar = document.createElement("div"); bar.className = "scale"; box.prepend(cv, layer, bar);
    let w = 1, h = 1, cx = X(-79.797), cy = Y(43.33), zoom = 13, base = null, details = [], pins = [], shops = [], links = [], busy = 0, timer = 0, fly = 0, spots = [], names = [], ground = null, size = null;
    const scale = () => 256 * 2 ** zoom, low = () => Math.max(0.6, Math.log2(Math.max(w, h * 0.8) / 256));
    const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
    function clamp() { zoom = Math.min(19.5, Math.max(low(), zoom)); const s = scale(), mx = w / 2 / s, my = h / 2 / s; cx = mx * 2 >= 1 ? 0.5 : Math.min(1 - mx, Math.max(mx, cx)); cy = my * 2 >= 1 ? 0.5 : Math.min(1 - my, Math.max(my, cy)); }
    function redraw() { if (!busy) busy = requestAnimationFrame(() => { busy = 0; clamp(); paint(); place(); ruler(); clearTimeout(timer); timer = setTimeout(moved, 180); }); }

    function paint() {
      const d = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
      const css = getComputedStyle(document.documentElement), c = (n) => css.getPropertyValue(n).trim(), s = scale(), ox = w / 2 - cx * s, oy = h / 2 - cy * s;
      const seen = (b) => b[2] * s + ox > -20 && b[0] * s + ox < w + 20 && b[3] * s + oy > -20 && b[1] * s + oy < h + 20;
      const trace = ({ p }) => { g.moveTo(p[0] * s + ox, p[1] * s + oy); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] * s + ox, p[i + 1] * s + oy); };
      g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = c("--water"); g.fillRect(0, 0, w, h); g.lineJoin = g.lineCap = "round";
      if (!base) return;
      const fill = (list, color, line) => { g.beginPath(); for (const r of list) if (seen(r.b)) trace(r); g.fillStyle = color; g.fill("evenodd"); if (line) { g.strokeStyle = line; g.lineWidth = 0.8; g.stroke(); } };
      fill(base.land, c("--land"), c("--line")); if (zoom > 3.5) { g.beginPath(); for (const r of base.states) if (seen(r.b)) trace(r); g.strokeStyle = c("--line"); g.lineWidth = 0.8; g.stroke(); fill(base.lakes, c("--water")); }
      const taken = [], free = (x, y, a, b) => { if (x < 4 || y < 4 || x + a > w - 4 || y + b > h - 4 || taken.some((t) => x < t[0] + t[2] && t[0] < x + a && y < t[1] + t[3] && t[1] < y + b)) return false; taken.push([x, y, a, b]); return true; };
      const near = zoom >= 10.5 ? details.filter((m) => seen(m.b)) : [];
      for (const m of near) { const [a, b, x2, y2] = m.b; g.save(); g.beginPath(); g.rect(a * s + ox, b * s + oy, (x2 - a) * s, (y2 - b) * s); g.clip(); g.fillStyle = c("--land"); g.fillRect(0, 0, w, h); if (ground) fill(ground.green, c("--green")); fill(m.water, c("--water"));
        const wide = (width) => width * Math.min(6, 2 ** (zoom - 14.2)) + 0.7, KINDS = [[3, 1, 12.5], [2, 2, 11.5], [1, 3, 10.5], [0, 4, 10.5]], along = (rank) => { g.beginPath(); for (const r of m.roads) if (r.rank === rank) for (const l of r.lines) if (seen(l.b)) trace(l); };
        if (zoom > 13) for (const [rank, width, from] of KINDS) { if (zoom < from) continue; along(rank); g.strokeStyle = c("--edge"); g.lineWidth = wide(width) + 1.6; g.stroke(); }
        for (const [rank, width, from] of [[3, 1, 12.5], [2, 2, 11.5], [1, 3, 10.5], [0, 4, 10.5]]) { if (zoom < from) continue; along(rank); g.strokeStyle = c(rank > 1 ? "--road" : rank ? "--mainroad" : "--motorway"); g.lineWidth = wide(width); g.stroke(); } g.restore(); }
      // Buildings, with a small shadow when close. The chosen one stands out.
      if (ground && zoom >= 15) { const lift = zoom > 16.5 ? Math.min(7, 2 ** (zoom - 16.5) * 2) : 0; const some = ground.buildings.filter((b) => seen(b.b)); if (lift) { g.save(); g.translate(lift, lift); g.beginPath(); some.forEach(trace); g.fillStyle = c("--shade"); g.fill(); g.restore(); } g.beginPath(); for (const b of some) { trace(b); g.closePath(); } g.fillStyle = c("--building"); g.fill(); g.strokeStyle = c("--edge"); g.lineWidth = 0.8; g.stroke(); }
      if (size?.shape && zoom >= 14.5) { g.beginPath(); trace(size.shape); g.closePath(); g.fillStyle = c("--key"); g.globalAlpha = size.square ? 0.3 : 0.75; g.fill(); g.globalAlpha = 1; g.strokeStyle = c("--key"); g.lineWidth = 2.5; g.stroke(); }
      if (size?.square && zoom >= 14.5) { const half = (size.square / 2 / (40075016.7 * Math.cos((size.lat * Math.PI) / 180))) * s, x = size.x * s + ox, y = size.y * s + oy; g.fillStyle = c("--key"); g.globalAlpha = 0.8; g.fillRect(x - half, y - half, half * 2, half * 2); g.globalAlpha = 1; g.strokeStyle = c("--key"); g.lineWidth = 2; g.strokeRect(x - half, y - half, half * 2, half * 2); }
      // Shops: a dot, then a name when there is room.
      spots = []; if (zoom >= 14.5) for (const q of shops) { const x = q.x * s + ox, y = q.y * s + oy; if (x < 0 || y < 0 || x > w || y > h) continue; g.beginPath(); g.arc(x, y, zoom > 16 ? 4 : 2.6, 0, 7); g.fillStyle = c(q.hit ? "--ink" : "--shop"); g.fill(); spots.push({ x, y, q }); }
      // The chain of influence: thicker lines mean a bigger change.
      for (const l of links) { const x1 = l.a[0] * s + ox, y1 = l.a[1] * s + oy, x2 = l.b[0] * s + ox, y2 = l.b[1] * s + oy; g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - Math.hypot(x2 - x1, y2 - y1) * 0.12, x2, y2); g.strokeStyle = c("--ink"); g.lineWidth = Math.min(7, 1 + Math.abs(l.by) * 60); g.globalAlpha = 0.65; g.stroke(); g.globalAlpha = 1; }
      g.textBaseline = "middle"; const word = (t, x, y, size, weight, color) => { g.font = `${weight} ${size}px Manrope, system-ui, sans-serif`; g.lineWidth = 3.5; g.strokeStyle = c("--land"); g.strokeText(t, x, y); g.fillStyle = c(color); g.fillText(t, x, y); };
      if (near.length && zoom >= 12.6) for (const m of near) for (const r of m.roads) {
        if (!r.name || (r.rank === 3 && zoom < 15.6) || (r.rank === 2 && zoom < 14)) continue; let best = null;
        for (const l of r.lines) if (seen(l.b)) for (let i = 2; i < l.p.length; i += 2) { const x1 = l.p[i - 2] * s + ox, y1 = l.p[i - 1] * s + oy, x2 = l.p[i] * s + ox, y2 = l.p[i + 1] * s + oy, mx = (x1 + x2) / 2, my = (y1 + y2) / 2, len = Math.hypot(x2 - x1, y2 - y1); if (mx > 30 && mx < w - 30 && my > 20 && my < h - 20 && len > (best?.len || 18)) best = { len, mx, my, t: Math.atan2(y2 - y1, x2 - x1) }; }
        if (!best) continue; g.font = "500 12px Manrope, system-ui, sans-serif"; const a = g.measureText(r.name).width, t = Math.abs(best.t) > Math.PI / 2 ? best.t + Math.PI : best.t, bw = Math.abs(Math.cos(t)) * a + 14, bh = Math.abs(Math.sin(t)) * a + 14;
        if (!free(best.mx - bw / 2, best.my - bh / 2, bw, bh)) continue; g.save(); g.translate(best.mx, best.my); g.rotate(t); word(r.name, -a / 2, 0, 12, 500, "--soft"); g.restore(); }
      const least = zoom < 3 ? 5000 : zoom < 4.5 ? 1500 : zoom < 6 ? 400 : zoom < 7.5 ? 120 : zoom < 9 ? 30 : 0;
      names = []; if (zoom < 13.2) { let n = 0; for (const q of base.cities) { if (q.size < least) break; const x = q.x * s + ox, y = q.y * s + oy; if (x < 0 || y < 0 || x > w || y > h) continue; g.font = "600 13px Manrope, system-ui, sans-serif"; const a = g.measureText(q.name).width; if (!free(x - a / 2 - 3, y - 9, a + 6, 18)) continue; word(q.name, x - a / 2, y, 13, 600, "--ink"); names.push({ x, y, a: a / 2 + 10, q }); if (++n > 60) break; } }
      if (zoom >= 16.3) for (const { x, y, q } of spots) { const t = q.name.length > 26 ? q.name.slice(0, 25) + "…" : q.name; g.font = "500 12px Manrope, system-ui, sans-serif"; if (free(x + 6, y - 7, g.measureText(t).width + 4, 14)) word(t, x + 7, y, 12, 500, "--ink"); }
    }
    /** The scale bar, like on a paper map. */
    function ruler() { const v = (40075016.7 * Math.cos((latOf(cy) * Math.PI) / 180)) / scale(), most = 110 * v, p = 10 ** Math.floor(Math.log10(most)), m = [5, 2, 1].map((k) => k * p).find((k) => k <= most); bar.style.width = m / v + "px"; bar.textContent = m >= 1000 ? m / 1000 + " km" : m + " m"; }
    let shown = "";
    function place() {
      const s = scale(), ox = w / 2 - cx * s, oy = h / 2 - cy * s, groups = group(pins, s).filter((o) => { const x = o.x * s + ox, y = o.y * s + oy; return x > -60 && x < w + 60 && y > -10 && y < h + 50; });
      const key = groups.map((o) => o.all.map((q) => q.id + q.text + q.tone + (q.on ? 1 : 0)).join()).join("|");
      if (key !== shown) { shown = key; const had = document.activeElement?.dataset?.pin;
        layer.replaceChildren(...groups.map((o) => { const one = o.all.length === 1, q = o.all[0], b = document.createElement("button"), i = document.createElement("span"); b.className = "pin " + (one ? q.tone : "many") + (o.all.some((z) => z.on) ? " on" : ""); b.dataset.pin = o.all.map((z) => z.id).join();
          const mine = o.all.find((z) => z.on); i.textContent = one ? q.text : mine ? `${mine.text} +${o.all.length - 1}` : o.all.length + " places"; b.append(i); b.title = one ? q.label : o.all.map((z) => z.label).join("\n"); b.setAttribute("aria-label", one ? q.label : `${o.all.length} places: ${o.all.slice(0, 4).map((z) => z.label).join("; ")}`);
          b.onclick = () => { if (one) return pick([q]); if (zoom < 10.5) { const k = 40075 * Math.cos((latOf(o.y) * Math.PI) / 180), town = base?.cities.filter((t) => Math.hypot(t.x - o.x, t.y - o.y) * k < 12).sort((a, b) => b.size - a.size)[0]; if (town) return city(town); } const far = Math.max(...o.all.map((z) => Math.hypot(z.x - o.x, z.y - o.y))); if (far * 256 * 2 ** 19 < 60 || zoom >= 19) pick(o.all); else fit(o.all); }; return b; }));
        if (had) [...layer.children].find((b) => b.dataset.pin === had)?.focus({ preventScroll: true }); }
      groups.forEach((o, i) => (layer.children[i].style.transform = `translate(${o.x * s + ox}px, ${o.y * s + oy}px) translate(-50%, -100%)`));
    }
    function go(lon, lat, z) {
      cancelAnimationFrame(fly); const from = [cx, cy, zoom], to = [X(lon), Y(lat), Math.max(low(), z ?? zoom)], far = Math.hypot(to[0] - cx, to[1] - cy) * scale();
      if (calm() || far > 6000 || document.hidden) { [cx, cy, zoom] = to; return redraw(); }
      const t0 = performance.now(), step = (t) => { const k = Math.min(1, (t - t0) / 450), e = 1 - (1 - k) ** 3; [cx, cy, zoom] = from.map((v, i) => v + (to[i] - v) * e); redraw(); if (k < 1) fly = requestAnimationFrame(step); }; fly = requestAnimationFrame(step);
    }
    function fit(list, most = 18) { const xs = list.map((q) => q.x ?? X(q.lon)), ys = list.map((q) => q.y ?? Y(q.lat)), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys); go(lonOf((a + b) / 2), latOf((c + d) / 2), Math.min(most, Math.log2(Math.min((w * 0.7) / (b - a || 1e-9), (h * 0.6) / (d - c || 1e-9)) / 256))); }
    function zoomAt(z, px = w / 2, py = h / 2) { cancelAnimationFrame(fly); const s = scale(), x = cx + (px - w / 2) / s, y = cy + (py - h / 2) / s; zoom = z; clamp(); const n = scale(); cx = x - (px - w / 2) / n; cy = y - (py - h / 2) / n; redraw(); }

    const touch = new Map(); let drag = 0, pinch = null; const at = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener("pointerdown", (e) => { cancelAnimationFrame(fly); cv.setPointerCapture(e.pointerId); touch.set(e.pointerId, at(e)); drag = touch.size > 1 ? 99 : 0; pinch = null; });
    cv.addEventListener("pointermove", (e) => { const was = touch.get(e.pointerId); if (!was) { cv.style.cursor = nameAt(...at(e)) ? "pointer" : ""; return; } const now = at(e); touch.set(e.pointerId, now);
      if (touch.size === 2) { const [a, b] = [...touch.values()], len = Math.hypot(a[0] - b[0], a[1] - b[1]), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (pinch) { const s = scale(); cx -= (mid[0] - pinch.mid[0]) / s; cy -= (mid[1] - pinch.mid[1]) / s; zoomAt(zoom + Math.log2(len / pinch.len), ...mid); } pinch = { len, mid }; return; }
      drag += Math.abs(now[0] - was[0]) + Math.abs(now[1] - was[1]); const s = scale(); cx -= (now[0] - was[0]) / s; cy -= (now[1] - was[1]) / s; redraw(); });
    /** The city name under a finger. The tap area is 44 px high. */
    const nameAt = (x, y) => names.filter((n) => Math.abs(n.x - x) < n.a && Math.abs(n.y - y) < 22).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]?.q;
    const up = (e) => { if (!touch.delete(e.pointerId)) return; pinch = null; if (e.type === "pointerup" && !touch.size && drag < 6) { const [x, y] = at(e); let best = null; for (const q of spots) { const d = Math.hypot(q.x - x, q.y - y); if (d < 16 && (!best || d < best.d)) best = { d, q: q.q }; } if (best) return shop(best.q); const town = nameAt(x, y); town ? city(town) : shop(null); } };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    box.addEventListener("wheel", (e) => { if (e.target.closest(".over")) return; e.preventDefault(); zoomAt(zoom - Math.max(-1, Math.min(1, (e.deltaMode ? e.deltaY * 20 : e.deltaY) / 240)), ...at(e)); }, { passive: false });
    cv.addEventListener("dblclick", (e) => zoomAt(zoom + 1, ...at(e)));
    box.addEventListener("keydown", (e) => { if (e.target !== box) return; const k = { ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] }[e.key]; if (k) { cx += k[0] / scale(); cy += k[1] / scale(); redraw(); } else if (e.key === "+" || e.key === "=") zoomAt(zoom + 0.7); else if (e.key === "-") zoomAt(zoom - 0.7); else return; e.preventDefault(); });
    const fitBox = () => { const r = box.getBoundingClientRect(); w = Math.max(1, r.width); h = Math.max(1, r.height); redraw(); }; new ResizeObserver(fitBox).observe(box); fitBox();
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", redraw); new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return {
      base(d) { base = { land: d.land.map(shape), lakes: d.lakes.map(shape), states: d.states.map(shape), cities: d.cities.map(([name, region, country, lon, lat, size]) => ({ name, region, country, lon, lat, size, x: X(lon), y: Y(lat) })) }; redraw(); },
      detail(d) { const [a, b, c, e] = d.box; details.push({ b: [X(a), Y(e), X(c), Y(b)], water: d.water.flat().map(shape), roads: d.roads.map(([rank, name, lines]) => ({ rank, name, lines: lines.map(shape) })) }); redraw(); },
      ground(d) { ground = { buildings: d.buildings.map(shape), green: d.green.flat().map(shape) }; redraw(); },
      /** Shows how big one property is: its building outline, and a square to scale when only part of the building is for sale. Returns the outline's area in sq ft. */
      size(p) {
        size = null; if (!p || p.lat == null || p.exact === false) { redraw(); return null; } const x = X(p.lon), y = Y(p.lat), k = 40075016.7 * Math.cos((p.lat * Math.PI) / 180);
        const inside = (q) => { let on = false; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if (q[i + 1] > y !== q[j + 1] > y && x < ((q[j] - q[i]) * (y - q[i + 1])) / (q[j + 1] - q[i + 1]) + q[i]) on = !on; return on; }, area = (q) => { let a = 0; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) a += q[j] * q[i + 1] - q[i] * q[j + 1]; return Math.abs(a / 2) * k * k * 10.7639; };
        const gap = (b) => Math.hypot(Math.max(b.b[0] - x, 0, x - b.b[2]), Math.max(b.b[1] - y, 0, y - b.b[3])) * k, list = ground ? ground.buildings.filter((b) => gap(b) < 18) : [], hit = list.find((b) => inside(b.p)) || list.sort((a, b) => gap(a) - gap(b) || area(b.p) - area(a.p))[0], foot = hit ? area(hit.p) : null;
        size = { lat: p.lat, x: hit ? (hit.b[0] + hit.b[2]) / 2 : x, y: hit ? (hit.b[1] + hit.b[3]) / 2 : y, shape: hit || null, square: p.sf && (!foot || p.sf < foot * 0.8) ? Math.sqrt(p.sf * 0.092903) : null }; redraw(); return foot;
      },
      pins(list) { pins = list.map((q) => ({ ...q, x: X(q.lon), y: Y(q.lat) })); redraw(); },
      links(list) { links = list.map((l) => ({ by: l.by, a: [X(l.from.lon), Y(l.from.lat)], b: [X(l.to.lon), Y(l.to.lat)] })); redraw(); },
      shops(list) { shops = list.map((q) => ({ ...q, x: X(q.lon), y: Y(q.lat) })); redraw(); },
      view() { const s = scale(), a = w / 2 / s, b = h / 2 / s; return { west: lonOf(cx - a), east: lonOf(cx + a), north: latOf(cy - b), south: latOf(cy + b), lon: lonOf(cx), lat: latOf(cy), zoom }; },
      go, fit, zoomBy: (n) => zoomAt(zoom + n), redraw,
    };
  }
  const api = { create, group, X, Y, lonOf, latOf, shape };
  if (typeof module !== "undefined") module.exports = api; else root.WorldMap = api;
})(globalThis);
