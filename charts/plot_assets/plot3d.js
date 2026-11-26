/* SOURCE OF TRUTH: <repo>/webpages/plot_assets/plot3d.js -- the copy beside the `ss` binary is
   written at build time (ss/CMakeLists.txt) and is overwritten on every build.

   plot3d.html: the F_p-synthetic Adams-Novikov E_2-page in three dimensions.

       x = n   stem
       y = s   F_p-Adams filtration  (Adams-Novikov filtration + algebraic Novikov weight)
       z = -f  Adams-Novikov filtration, f = 0 nearest the viewer so that the front view is the
               2D synE2 chart (n to the right, s up)

   Data file <diagram>/<name>syn3d.js (algnov5/stage2/synthetic.py, write_chart3d):
       pos  [n,s,f, ...]   one lattice point per element of the a_0-towers
       w    weight per element; tex: LaTeX name; mod: index into mods, the module of its bidegree
       a0   [i,j, ...]     red  lines, a_0 x = y      (s rises by one)
       lam  [i,j, ...]     blue lines, lambda x = y   (s drops by one; y may stand for p y)
       lam_arrows [i, ...] blue arrow in -s at a lambda-free element that is not a_0-divisible:
                           its lambda-tower, not drawn out
       a0_arrows  [i, ...] red arrow in +s: the a_0-tower runs off the computed weight range
   Elements sharing a lattice point are spread on a small circle in the n-f plane.

   synss charts (synss/chart.cpp) add p0/p1 (each dot's pages), pages (the page groups), diffs [i,j,r,k,...]
   (from the source generator to the target generator: the front view shows the Adams length k+1, the top view
   the ANSS d_r), nds [i,r,...] (unknown d_r), info (per dot, text with $TeX$) and twin2d.

   URL: ?diagram=algnov&data=S0syn3d[&stem_min=..&stem_max=..][&focus=n,s[,f]][&page=r][&theme=dark|light]
   Keys: arrows pan, shift+up/down move into/out of the page, a / n the Adams / Adams-Novikov
   perspective, r reset, 1/2/3 toggle a_0 lines / lambda lines / arrows, g grid, d theme, Esc.
   Reads theme.js's globals (current_theme, on_toggle_theme) and the css tokens of main.css.

   This is a classic script, not an ES module: the charts are routinely opened over file://, where
   Chrome refuses to load a local module script.  plot3d.html imports three.js and its addons from
   the CDN in a small inline module (allowed on file://) and hands them to plot3d_main. */
"use strict";

globalThis.plot3d_main = function ({ THREE, OrbitControls, CSS2DRenderer, CSS2DObject }) {

const URL_PARAMS = new URLSearchParams(window.location.search);
const DIAGRAM = URL_PARAMS.get("diagram") || "algnov";
const DATA_NAME = URL_PARAMS.get("data") || "S0syn3d";

const CFG = {
    dot_radius: 0.13,
    spread_radius: 0.2,          // several elements at one lattice point
    line_offset: 0.08,           // red at x - offset, blue at x + offset: antiparallel pairs stay visible
    s_scale: 1.5,                // scene units per step of s: lattice steps in s are wider than in n, f
    arrow_len: 0.55,             // shaft; shaft + cone stay well inside one s-step, so an arrow never
    cone_radius: 0.1,            // reaches the next dot (that looked like lambda x = y)
    cone_height: 0.25,
    x_max_init: 80,              // stems shown by the initial view, as the 2D viewer (CONFIG.x_max_init)
    focus_dist: 14,
};

/* ----------------------------------------------------------------- state */
let DATA = null;
let WINDOW = { min: numParam("stem_min"), max: numParam("stem_max") };
let renderer, labelRenderer, scene, camera, controls, raycaster;
let group = null;                 // everything rebuilt per stem window
let dots = null, inst2dot = null, dotPos = null;
let linesA0, linesLam, shaftsA0, shaftsLam, conesA0, conesLam, selected, axesGroup;
let hemi;
let needRender = false;
let show = { a0: true, lam: true, arrows: true, grid: true, diffs: true, nds: true, allDiffs: true, prod: false };
let PAGE = null;                  // the selected page, for charts with page intervals (synss); null: none
let graphGroup = null;            // the Graph panel's surfaces, rebuilt on their own (graph.js parses the formulas)
const SURF = { rows: [], nextId: 0 };
let linesDiff = null, linesND = null, linesProd = null;   /* synss charts: products (DATA.prod = [i, j, factor, lambda-power, ...]) */

/* the colour of a d_r, as main.js draws it (g_diff_lines, DIFF_COLORS_LONG) */
const DIFF_SHORT = ["#000000", "#0000ff", "#00bfff", "#ff0000", "#008000", "#0000ff", "#ff69b4", "#a855f7", "#008080", "#ffa500", "#b0c4de"];
const DIFF_LONG = ["#e55551", "#b4820a", "#8b9511", "#4ea423", "#03a762", "#05a481", "#17a193", "#19a09f", "#189ea9", "#0c9db3",
    "#0a9cbc", "#149ac4", "#1198ce", "#0396da", "#0893e6", "#0d8ff4", "#328bf6", "#4588f7", "#5485f8", "#5f82f8", "#697ff8", "#727cf7",
    "#7a7af5", "#8178f4", "#8775f2", "#8d73f0", "#9371ee", "#986feb", "#9c6ee9", "#a16ce6", "#a56ae3", "#a969e0", "#ac67dd", "#b066da",
    "#b364d7", "#b663d4", "#b962d1", "#bc61cd", "#be60ca", "#c15fc7"];
function diffColor(r) { return r <= 10 ? DIFF_SHORT[Math.max(0, r)] : DIFF_LONG[Math.min(r, 50) - 11]; }
/* a dot of a chart with page intervals is shown on pages p0..p1 */
function onPage(i) {
    if (PAGE === null || !DATA.p0) return true;
    return DATA.p0[i] <= PAGE && PAGE <= DATA.p1[i];
}
let selectedDot = null;

function numParam(key) {
    const v = URL_PARAMS.get(key);
    if (v === null || v === "" || isNaN(Number(v))) return null;
    return Number(v);
}

/* ----------------------------------------------------------------- loading */
function loadScript(path, on_load, on_error) {
    const el = document.createElement("script");
    el.src = path;
    el.onload = on_load;
    el.onerror = on_error;
    document.head.appendChild(el);
}

function fail(msg) {
    document.getElementById("status").textContent = msg;
    console.error(msg);
}

function init() {
    loadScript(`${DIAGRAM}/${DATA_NAME}.js`, () => {
        DATA = globalThis["DATA_JSON_" + DATA_NAME];
        if (!DATA || DATA.type !== "syn3d") {
            fail(`${DIAGRAM}/${DATA_NAME}.js is not a syn3d chart; run algnov5/stage2/synthetic.py to write one.`);
            return;
        }
        document.getElementById("title").textContent = `${DATA.spectrum}: ${DATA.title || "synthetic ANSS E2"} (3D)`;
        setupScene();
        build();
        resetView();
        applySceneTheme();
        wireUI();
    }, () => fail(`cannot load ${DIAGRAM}/${DATA_NAME}.js`));
}

/* ----------------------------------------------------------------- scene */
function setupScene() {
    const canvas = document.getElementById("canvas3d");
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);

    labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(window.innerWidth, window.innerHeight);
    document.getElementById("labels").appendChild(labelRenderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 10000);
    hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.4);
    scene.add(hemi);
    scene.add(new THREE.AmbientLight(0xffffff, 0.5));

    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = false;
    controls.screenSpacePanning = true;
    controls.addEventListener("change", requestRender);

    raycaster = new THREE.Raycaster();

    window.addEventListener("resize", () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
        labelRenderer.setSize(window.innerWidth, window.innerHeight);
        requestRender();
    });
}

function requestRender() {
    if (needRender) return;
    needRender = true;
    requestAnimationFrame(() => {
        needRender = false;
        renderer.render(scene, camera);
        labelRenderer.render(scene, camera);
    });
}

function inWindow(n) {
    return (WINDOW.min === null || n >= WINDOW.min) && (WINDOW.max === null || n <= WINDOW.max);
}

/* Build every object for the current stem window from DATA. */
function build() {
    if (group !== null) {
        scene.remove(group);
        /* CSS2DRenderer leaves the label elements of removed objects in the page: remove them too, or the axis
         * labels of every earlier stem window or page stay on screen */
        group.traverse(o => {
            if (o.geometry) o.geometry.dispose();
            if (o.isCSS2DObject && o.element && o.element.parentNode) o.element.parentNode.removeChild(o.element);
        });
    }
    group = new THREE.Group();
    scene.add(group);

    const P = DATA.pos, N = DATA.w.length;
    const visible = new Int32Array(N).fill(-1);          // dot -> instance, or -1
    const list = [];
    for (let i = 0; i < N; ++i) {
        if (inWindow(P[3 * i]) && onPage(i)) { visible[i] = list.length; list.push(i); }
    }
    inst2dot = Int32Array.from(list);

    /* placement: elements of one lattice point on a circle in the x-z plane */
    const groups = new Map();
    for (const i of list) {
        const key = `${P[3 * i]},${P[3 * i + 1]},${P[3 * i + 2]}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(i);
    }
    dotPos = new Float32Array(3 * list.length);
    for (const members of groups.values()) {
        const m = members.length;
        members.forEach((i, k) => {
            const ang = m === 1 ? 0 : 2 * Math.PI * k / m + Math.PI / 4;
            const rad = m === 1 ? 0 : CFG.spread_radius;
            const q = 3 * visible[i];
            dotPos[q] = P[3 * i] + rad * Math.cos(ang);
            dotPos[q + 1] = P[3 * i + 1] * CFG.s_scale;
            dotPos[q + 2] = -P[3 * i + 2] + rad * Math.sin(ang);
        });
    }

    /* dots */
    const sphere = new THREE.SphereGeometry(CFG.dot_radius, 12, 9);
    dots = new THREE.InstancedMesh(sphere, new THREE.MeshLambertMaterial({ color: 0x222222 }), Math.max(list.length, 1));
    const mat = new THREE.Matrix4();
    for (let k = 0; k < list.length; ++k) {
        mat.makeTranslation(dotPos[3 * k], dotPos[3 * k + 1], dotPos[3 * k + 2]);
        dots.setMatrixAt(k, mat);
    }
    dots.count = list.length;
    dots.instanceMatrix.needsUpdate = true;
    dots.frustumCulled = false;
    group.add(dots);

    /* lines */
    const segs = (pairs, dx) => {
        const out = [];
        for (let k = 0; k + 1 < pairs.length; k += 2) {
            const a = visible[pairs[k]], b = visible[pairs[k + 1]];
            if (a < 0 || b < 0) continue;
            out.push(dotPos[3 * a] + dx, dotPos[3 * a + 1], dotPos[3 * a + 2],
                     dotPos[3 * b] + dx, dotPos[3 * b + 1], dotPos[3 * b + 2]);
        }
        return out;
    };
    const lineObj = (coords, color) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(coords, 3));
        const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color }));
        l.frustumCulled = false;
        return l;
    };
    const a0c = segs(DATA.a0, -CFG.line_offset), lamc = segs(DATA.lam, CFG.line_offset);
    linesA0 = lineObj(a0c, 0xd40000); linesLam = lineObj(lamc, 0x1f5fbf);
    group.add(linesA0, linesLam);

    /* arrows: a shaft plus an instanced cone, lambda down, a_0 up */
    const arrows = (ids, dir, color) => {
        const shaft = [], centres = [];
        for (const i of ids) {
            const a = visible[i];
            if (a < 0) continue;
            const x = dotPos[3 * a], y = dotPos[3 * a + 1], z = dotPos[3 * a + 2];
            shaft.push(x, y + dir * CFG.dot_radius, z, x, y + dir * CFG.arrow_len, z);
            centres.push(x, y + dir * (CFG.arrow_len + CFG.cone_height / 2), z);
        }
        const sh = lineObj(shaft, color);
        const cone = new THREE.ConeGeometry(CFG.cone_radius, CFG.cone_height, 10);
        const cones = new THREE.InstancedMesh(cone, new THREE.MeshBasicMaterial({ color }), Math.max(centres.length / 3, 1));
        const m = new THREE.Matrix4(), rot = new THREE.Matrix4().makeRotationX(dir < 0 ? Math.PI : 0);
        for (let k = 0; k < centres.length / 3; ++k) {
            m.makeTranslation(centres[3 * k], centres[3 * k + 1], centres[3 * k + 2]).multiply(rot);
            cones.setMatrixAt(k, m);
        }
        cones.count = centres.length / 3;
        cones.instanceMatrix.needsUpdate = true;
        cones.frustumCulled = false;
        return [sh, cones];
    };
    [shaftsLam, conesLam] = arrows(DATA.lam_arrows, -1, 0x1f5fbf);
    [shaftsA0, conesA0] = arrows(DATA.a0_arrows, +1, 0xd40000);
    group.add(shaftsLam, conesLam, shaftsA0, conesA0);

    /* products (synss charts with sanss's products): green segments from the dot of g to the dot of a generator of x . g,
       for every ring generator x (DATA.prod_names); off by default, key 5 */
    linesProd = null;
    if (Array.isArray(DATA.prod) && DATA.prod.length) {
        const pairs = [];
        for (let k = 0; k + 3 < DATA.prod.length; k += 4) pairs.push(DATA.prod[k], DATA.prod[k + 1]);
        linesProd = lineObj(segs(pairs, 0), 0x2e8b57);
        group.add(linesProd);
    }

    /* differentials (synss charts): DATA.diffs = [i, j, r, k, ...] from the source generator to the target generator,
     * coloured by r, drawn on page r -- so the front view (n, s+w) shows the Adams length k+1, the top view (n, f) the
     * ANSS d_r; DATA.nds = [i, r, ...] unknown d_r, a grey stub towards (n-1, s+w+1, f+r) */
    linesDiff = null; linesND = null;
    if (Array.isArray(DATA.diffs)) {
        const pos = [], col = [];
        const c = new THREE.Color();
        for (let q = 0; q + 3 < DATA.diffs.length; q += 4) {
            const i = DATA.diffs[q], j = DATA.diffs[q + 1], r = DATA.diffs[q + 2];
            const a = visible[i], b = visible[j];
            if (a < 0 || b < 0) continue;
            if (PAGE !== null && !(r === PAGE || (show.allDiffs && r > PAGE))) continue;
            pos.push(dotPos[3 * a], dotPos[3 * a + 1], dotPos[3 * a + 2], dotPos[3 * b], dotPos[3 * b + 1], dotPos[3 * b + 2]);
            c.set(diffColor(r));
            col.push(c.r, c.g, c.b, c.r, c.g, c.b);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
        linesDiff = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true }));
        linesDiff.frustumCulled = false;
        group.add(linesDiff);
    }
    if (Array.isArray(DATA.nds)) {
        /* a short dashed stub, one unit long, pointing at (n - 1, f + r): the target bidegree of the unknown d_r (its
         * height s + w, i.e. the Adams length, is what is unknown) */
        const pos = [];
        for (let q = 0; q + 1 < DATA.nds.length; q += 2) {
            const i = DATA.nds[q], r = DATA.nds[q + 1], a = visible[i];
            if (a < 0) continue;
            if (PAGE !== null && !(r === PAGE || (show.allDiffs && r > PAGE))) continue;
            const x = dotPos[3 * a], y = dotPos[3 * a + 1], z = dotPos[3 * a + 2];
            const L = Math.hypot(1, r);
            pos.push(x, y, z, x - 1 / L, y, z - r / L);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        linesND = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color: 0x888888, dashSize: 0.12, gapSize: 0.08 }));
        linesND.computeLineDistances();
        linesND.frustumCulled = false;
        group.add(linesND);
    }

    /* the selection marker */
    selected = new THREE.Mesh(new THREE.SphereGeometry(CFG.dot_radius * 1.8, 16, 12),
                              new THREE.MeshBasicMaterial({ color: 0xd40000, transparent: true, opacity: 0.45 }));
    selected.visible = false;
    group.add(selected);

    buildAxes();
    buildSurfaces();
    applyVisibility();

    document.getElementById("status").textContent =
        `${list.length} elements, ${a0c.length / 6} a₀ lines, ${lamc.length / 6} λ lines` +
        (linesDiff ? `, ${linesDiff.geometry.attributes.position.count / 2} differentials` : "") +
        (PAGE !== null ? ` (page ${PAGE >= 1000 ? "Einf" : PAGE})` : "") +
        (DATA.exact === false ? " [FALLBACK data]" : "");
}

/* ----------------------------------------------------------------- Graph: surfaces s = F(n, f)
 * Each row of the panel is a formula in n and f for the height s (graph.js's grammar, never eval'd), drawn as a
 * translucent sheet over the stem window and 0 <= f <= f_max, cut off where it leaves -1/2 <= s <= s_max + 2, with
 * its lines at the integer values of f so the slope reads in every view. */
function surfaceColor(k) {
    const c = typeof GRAPH_COLORS !== "undefined" ? GRAPH_COLORS : ["#ff7f0e"];
    return c[(k + 1) % c.length];   /* GRAPH_COLORS[0] is white, meant for the 2D dark theme */
}
function surfaceCompile(row, text) {
    row.expr = text;
    row.fn = null;
    row.error = null;
    const body = text.replace(/^\s*s\s*=/, "");
    if (/^\s*$/.test(body)) return;
    try {
        row.fn = graphParse(body, ["f"]);
        row.fn({ n: 1, f: 1, p: DATA.prime || 5 });
    }
    catch (err) { row.fn = null; row.error = err.message; }
}
function surfaceAdd(expr, color) {
    const row = { id: SURF.nextId++, expr: "", color: color || surfaceColor(SURF.rows.length), fn: null, error: null };
    surfaceCompile(row, expr || "");
    SURF.rows.push(row);
    return row;
}
function buildSurfaces() {
    if (graphGroup !== null) {
        scene.remove(graphGroup);
        graphGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }
    graphGroup = new THREE.Group();
    scene.add(graphGroup);
    const n0 = WINDOW.min ?? 0, n1 = WINDOW.max ?? DATA.n_max, f1 = DATA.f_max + 1, smax = DATA.s_max + 2;
    const NX = 160, NF = 60, p = DATA.prime || 5;
    const inside = s => Number.isFinite(s) && s >= -0.5 && s <= smax;
    for (const row of SURF.rows) {
        if (!row.fn) continue;
        const pos = [], idx = [], ok = [];
        for (let a = 0; a <= NX; ++a)
            for (let b = 0; b <= NF; ++b) {
                const n = n0 + (n1 - n0) * a / NX, f = f1 * b / NF, s = row.fn({ n, f, p });
                ok.push(inside(s));
                pos.push(n, (inside(s) ? s : 0) * CFG.s_scale, -f);
            }
        const at = (a, b) => a * (NF + 1) + b;
        for (let a = 0; a < NX; ++a)
            for (let b = 0; b < NF; ++b) {
                const q = [at(a, b), at(a + 1, b), at(a + 1, b + 1), at(a, b + 1)];
                if (q.every(i => ok[i])) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
            }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        const sheet = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: row.color, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
        sheet.frustumCulled = false;
        sheet.renderOrder = 2;
        const lines = [];
        for (let fi = 0; fi <= DATA.f_max; ++fi) {
            let prev = null;
            for (let a = 0; a <= NX; ++a) {
                const n = n0 + (n1 - n0) * a / NX, s = row.fn({ n, f: fi, p });
                const pt = inside(s) ? [n, s * CFG.s_scale, -fi] : null;
                if (pt && prev) lines.push(...prev, ...pt);
                prev = pt;
            }
        }
        const lg = new THREE.BufferGeometry();
        lg.setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
        const edge = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: row.color, transparent: true, opacity: 0.6 }));
        edge.frustumCulled = false;
        graphGroup.add(sheet, edge);
    }
    requestRender();
}
function renderSurfaceRows() {
    const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    document.getElementById("div_graph_list").innerHTML = SURF.rows.map(row =>
        `<div class="graph_row" data-id="${row.id}">`
        + `<input type="color" value="${row.color}" title="Colour" data-act="color">`
        + `<span class="graph_s">s =</span>`
        + `<input type="text" class="graph_expr" spellcheck="false" autocomplete="off" placeholder="F(n, f), e.g. (n + 29f + 12)/48" value="${esc(row.expr)}" data-act="expr">`
        + `<button data-act="remove" title="Remove this surface">&times;</button>`
        + `<div class="graph_err">${row.error ? esc(row.error) : ""}</div>`
        + `</div>`).join("");
}
function surfacesToURL() {
    const q = new URLSearchParams(window.location.search);
    const parts = SURF.rows.filter(r => r.fn).map(r => `${r.expr}@${r.color}`);
    parts.length ? q.set("graph", parts.join(";")) : q.delete("graph");
    history.replaceState(null, "", `${window.location.pathname}?${q}`);
}
/* the two faces of the E_2 roof of V(m), q = |v_{m+1}| = 2(p^{m+1} - 1): q s = n + (q - 7) f through the unit,
 * spanned by v_{m+1} and h_{1,0}; q s = n + (q - 19) f + 12 through h_{1,0}, spanned by v_{m+1} and b_{1,0}
 * (found on the E_2 data of V(0), V(1), V(2) at p = 5: no generator above either, hundreds on them) */
function roofFormulas() {
    const m = /^V(\d+)/.exec(DATA.spectrum || "");
    if (!m) return null;
    const p = DATA.prime || 5, q = 2 * (Math.pow(p, Number(m[1]) + 1) - 1);
    const sgn = c => c >= 0 ? `+ ${c}` : `- ${-c}`;
    return [`(n ${sgn(q - 7)}f)/${q}`, `(n ${sgn(q - 19)}f + 12)/${q}`];
}
function wireGraph() {
    const panel = document.getElementById("div_graph");
    const toggle = () => {
        const show = panel.style.visibility !== "visible";
        panel.style.visibility = show ? "visible" : "hidden";
        if (show) document.getElementById("div_factors").style.visibility = "hidden";
        if (show && SURF.rows.length === 0) { surfaceAdd(""); renderSurfaceRows(); }
    };
    document.getElementById("button_graph").onclick = toggle;
    document.getElementById("graph_close").onclick = toggle;
    document.getElementById("graph_add").onclick = () => { surfaceAdd(""); renderSurfaceRows(); };
    document.getElementById("graph_clear").onclick = () => { SURF.rows = []; surfaceAdd(""); renderSurfaceRows(); buildSurfaces(); surfacesToURL(); };
    const roof = document.getElementById("graph_roof");
    if (!roofFormulas()) roof.style.display = "none";
    roof.onclick = () => {
        SURF.rows = SURF.rows.filter(r => r.expr.trim() !== "");
        for (const fml of roofFormulas()) surfaceAdd(fml);
        renderSurfaceRows(); buildSurfaces(); surfacesToURL();
    };
    const list = document.getElementById("div_graph_list");
    const rowOf = el => SURF.rows.find(r => r.id === +el.closest(".graph_row").dataset.id);
    list.addEventListener("change", e => {
        const row = rowOf(e.target);
        if (e.target.dataset.act === "expr") {
            surfaceCompile(row, e.target.value);
            e.target.parentElement.querySelector(".graph_err").textContent = row.error || "";
        }
        else if (e.target.dataset.act === "color") row.color = e.target.value;
        buildSurfaces(); surfacesToURL();
    });
    list.addEventListener("input", e => { if (e.target.dataset.act === "color") { rowOf(e.target).color = e.target.value; buildSurfaces(); } });
    /* typing in a formula must not drive the view's keyboard shortcuts */
    list.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.dataset.act === "expr") e.target.blur(); e.stopPropagation(); });
    list.addEventListener("click", e => {
        if (e.target.dataset.act !== "remove") return;
        const row = rowOf(e.target);
        SURF.rows = SURF.rows.filter(r => r !== row);
        renderSurfaceRows(); buildSurfaces(); surfacesToURL();
    });
    /* ?graph=F1;F2@#rrggbb, as on the 2D page */
    const want = URL_PARAMS.get("graph");
    if (want) {
        for (const part of want.split(";")) {
            const at = part.lastIndexOf("@");
            const color = at >= 0 && /^#[0-9a-fA-F]{6}$/.test(part.slice(at + 1)) ? part.slice(at + 1) : null;
            surfaceAdd(color ? part.slice(0, at) : part, color);
        }
        renderSurfaceRows();
        buildSurfaces();
    }
}

/* axes with ticks and labels, and a grid in the n-f plane just below s = 0 */
function buildAxes() {
    axesGroup = new THREE.Group();
    const nmin = WINDOW.min ?? 0, nmax = WINDOW.max ?? DATA.n_max;
    const smax = DATA.s_max, fmax = DATA.f_max;
    const axis = [], ticks = [], grid = [];
    const SY = CFG.s_scale, y0 = -0.5 * SY;
    axis.push(nmin, 0, 0, nmax + 2, 0, 0,  nmin, 0, 0, nmin, (smax + 2) * SY, 0,  nmin, 0, 0, nmin, 0, -(fmax + 2));
    const label = (text, x, y, z, cls) => {
        const div = document.createElement("div");
        div.className = cls;
        div.textContent = text;
        const o = new CSS2DObject(div);
        o.position.set(x, y, z);
        axesGroup.add(o);
    };
    const nstep = (nmax - nmin) > 200 ? 50 : (nmax - nmin) > 60 ? 10 : 5;
    for (let n = Math.ceil(nmin / nstep) * nstep; n <= nmax; n += nstep) {
        ticks.push(n, 0, 0, n, -0.6, 0);
        label(String(n), n, -1.4, 0, "tick");
        grid.push(n, y0, 0, n, y0, -fmax);
    }
    const sstep = smax > 60 ? 10 : 5;
    for (let s = sstep; s <= smax; s += sstep) {
        ticks.push(nmin, s * SY, 0, nmin - 0.6, s * SY, 0);
        label(String(s), nmin - 1.6, s * SY, 0, "tick");
    }
    const fstep = fmax > 20 ? 5 : 2;
    for (let f = fstep; f <= fmax; f += fstep) {
        ticks.push(nmin, 0, -f, nmin - 0.6, 0, -f);
        label(String(f), nmin - 1.6, -0.3, -f, "tick");
    }
    for (let f = 0; f <= fmax; f += fstep) grid.push(nmin, y0, -f, nmax, y0, -f);
    label("n", nmax + 3.5, 0, 0, "axname");
    label("s", nmin, (smax + 3.5) * SY, 0, "axname");
    label("f", nmin, 0, -(fmax + 3.5), "axname");
    const mk = (coords, color, opacity) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(coords, 3));
        const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
        l.frustumCulled = false;
        return l;
    };
    axesGroup.userData.axes = mk(axis, 0x000000, 1);
    axesGroup.userData.ticks = mk(ticks, 0x000000, 1);
    axesGroup.userData.grid = mk(grid, 0xc6c6c6, 0.6);
    axesGroup.add(axesGroup.userData.axes, axesGroup.userData.ticks, axesGroup.userData.grid);
    group.add(axesGroup);
}

function applyVisibility() {
    linesA0.visible = show.a0;
    linesLam.visible = show.lam;
    if (linesDiff) linesDiff.visible = show.diffs;
    if (linesND) linesND.visible = show.diffs;
    if (linesProd) linesProd.visible = show.prod;
    document.getElementById("button_grid").classList.toggle("on", show.grid);
    for (const o of [shaftsA0, conesA0, shaftsLam, conesLam]) o.visible = show.arrows;
    axesGroup.visible = show.grid;
    for (const box of document.querySelectorAll("#div_factors_list input[data-key]"))
        box.checked = !!show[box.dataset.key];
    requestRender();
}

/* ----------------------------------------------------------------- camera */
function resetView() {
    const focus = URL_PARAMS.get("focus");
    if (focus) {
        const [n, s, f] = focus.split(",").map(Number);
        lookAt(new THREE.Vector3(n, (s || 0) * CFG.s_scale, -(f || 0)), CFG.focus_dist);
        return;
    }
    const nmin = WINDOW.min ?? 0;
    const nmax = Math.min(WINDOW.max ?? (nmin + CFG.x_max_init), DATA.n_max);
    /* the s-extent of the dots in that stem range, ignoring stem 0 (the unit's a_0-tower is as tall
     * as Wmax and would squeeze everything else into a strip at the bottom) */
    let smax = 1;
    const P = DATA.pos;
    for (let i = 0; i < DATA.w.length; ++i) {
        if (P[3 * i] >= Math.max(nmin, 1) && P[3 * i] <= nmax && P[3 * i + 1] > smax) smax = P[3 * i + 1];
    }
    const w = nmax - nmin + 4, h = (smax + 4) * CFG.s_scale;
    const target = new THREE.Vector3((nmin + nmax) / 2, h / 2 - 2 * CFG.s_scale, -DATA.f_max / 2);
    const fov = camera.fov * Math.PI / 180;
    const dist = Math.max(h / (2 * Math.tan(fov / 2)), w / (2 * Math.tan(fov / 2) * camera.aspect)) * 1.15;
    lookAt(target, dist);
}

function lookAt(target, dist) {
    const dir = new THREE.Vector3(0.25, 0.35, 1.1).normalize();
    camera.up.set(0, 1, 0);
    camera.position.copy(target).addScaledVector(dir, dist);
    controls.target.copy(target);
    controls.update();
    requestRender();
}

/* keyboard navigation: pan in the screen plane (arrow keys), move into / out of the page
 * (shift + up / down); both carry the orbit target along, so the pivot stays where you look */
function pan(dx, dy) {
    const step = camera.position.distanceTo(controls.target) * 0.08;
    const right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3();
    camera.matrixWorld.extractBasis(right, up, back);
    const d = right.multiplyScalar(dx * step).add(up.multiplyScalar(dy * step));
    camera.position.add(d);
    controls.target.add(d);
    controls.update();
    requestRender();
}

function dolly(sign) {
    const dir = new THREE.Vector3().subVectors(controls.target, camera.position);
    const step = dir.length() * 0.1 * sign;
    dir.normalize().multiplyScalar(step);
    camera.position.add(dir);
    controls.target.add(dir);
    controls.update();
    requestRender();
}

/* the two flat perspectives, keeping the current target and distance:
 *   Adams:         from the front, n to the right, s up       (the 2D synE2 chart, weight unfolded)
 *   Adams-Novikov: from above,     n to the right, f up       (the Ext chart with the weight hidden) */
function viewAdams() {
    const t = controls.target.clone(), dist = camera.position.distanceTo(t);
    camera.up.set(0, 1, 0);
    camera.position.set(t.x, t.y, t.z + dist);
    controls.update();
    requestRender();
}

function viewAdamsNovikov() {
    const t = controls.target.clone(), dist = camera.position.distanceTo(t);
    camera.up.set(0, 0, -1);
    camera.position.set(t.x, t.y + dist, t.z);
    controls.update();
    requestRender();
}

/* ----------------------------------------------------------------- theme */
function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function applySceneTheme() {
    if (!renderer) return;
    const dark = typeof current_theme === "function" && current_theme() === "dark";
    renderer.setClearColor(new THREE.Color(cssVar("--page-bg") || (dark ? "#000" : "#fff")));
    dots.material.color.set(dark ? 0xe8e8e8 : 0x222222);
    const a0 = new THREE.Color(cssVar("--line-a0") || "#d40000"), lam = new THREE.Color(cssVar("--line-lam") || "#1f5fbf");
    linesA0.material.color.copy(a0); shaftsA0.material.color.copy(a0); conesA0.material.color.copy(a0);
    linesLam.material.color.copy(lam); shaftsLam.material.color.copy(lam); conesLam.material.color.copy(lam);
    const fg = new THREE.Color(cssVar("--plot-fg") || (dark ? "#fff" : "#000"));
    axesGroup.userData.axes.material.color.copy(fg);
    axesGroup.userData.ticks.material.color.copy(fg);
    axesGroup.userData.grid.material.color.set(cssVar("--panel-border") || "#c6c6c6");
    selected.material.color.set(cssVar("--sel-ring") || "#d40000");
    requestRender();
}

document.addEventListener("ss-theme", applySceneTheme);

/* ----------------------------------------------------------------- picking and the info panel */
function pick(event) {
    const ndc = new THREE.Vector2((event.clientX / window.innerWidth) * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObject(dots, false)[0];
    if (!hit || hit.instanceId === undefined) { hideInfo(); return; }
    showInfo(inst2dot[hit.instanceId], hit.instanceId, event);
}

function kx(tex, display) {
    if (typeof katex === "undefined") return tex;
    return katex.renderToString(tex, { throwOnError: false, displayMode: !!display });
}

function showInfo(dot, inst, event) {
    selectedDot = dot;
    selected.position.set(dotPos[3 * inst], dotPos[3 * inst + 1], dotPos[3 * inst + 2]);
    selected.visible = true;
    const P = DATA.pos, n = P[3 * dot], s = P[3 * dot + 1], f = P[3 * dot + 2];
    document.getElementById("p_latex").innerHTML = `LaTeX: ${kx(DATA.tex[dot])}`;
    document.getElementById("p_deg").innerHTML = `(n, s, f) = (${n}, ${s}, ${f}) &nbsp; weight ${DATA.w[dot]}` +
        (DATA.a0_arrows.includes(dot) ? " &nbsp;(a<sub>0</sub>-tower continues beyond W<sub>max</sub>)" : "") +
        (DATA.lam_arrows.includes(dot) ? " &nbsp;(&lambda;-free)" : "") +
        (Array.isArray(DATA.prod) ? (() => { const names = DATA.prod_names || []; let h = ""; for (let k = 0; k + 3 < DATA.prod.length; k += 4) if (DATA.prod[k] === dot) h += "<br>&middot; " + (names[DATA.prod[k + 2]] ? "$" + names[DATA.prod[k + 2]] + "$" : "x_" + DATA.prod[k + 2]) + " &times; this = &lambda;<sup>" + DATA.prod[k + 3] + "</sup> &middot; " + (DATA.tex[DATA.prod[k + 1]] ? "$" + DATA.tex[DATA.prod[k + 1]] + "$" : "?") + " (+ ...)"; return h; })() : "");
    document.getElementById("p_mod").innerHTML = `Module at (${n}, ${f}): ${kx(DATA.mods[DATA.mod[dot]])}` +
        (Array.isArray(DATA.info) ? "<br>" + String(DATA.info[dot]).split("\n").map(line =>
            line.split("$").map((part, k) => k % 2 ? kx(part) : part.replace(/&/g, "&amp;").replace(/</g, "&lt;")).join("")).join("<br>") : "");
    const div = document.getElementById("div_binfo");
    div.style.visibility = "visible";
    div.style.left = `${event.clientX + 12}px`;
    div.style.top = `${event.clientY + 12}px`;
    /* keep it on screen */
    const rect = div.getBoundingClientRect();
    if (rect.right > window.innerWidth - 8) div.style.left = `${Math.max(8, window.innerWidth - rect.width - 8)}px`;
    if (rect.bottom > window.innerHeight - 8) div.style.top = `${Math.max(8, window.innerHeight - rect.height - 8)}px`;
    requestRender();
}

function hideInfo() {
    selectedDot = null;
    document.getElementById("div_binfo").style.visibility = "hidden";
    if (selected) { selected.visible = false; requestRender(); }
}

/* ----------------------------------------------------------------- UI */
function wireUI() {
    const canvas = document.getElementById("canvas3d");
    let down = null;
    canvas.addEventListener("pointerdown", e => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener("pointerup", e => {
        if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 4 && e.button === 0) pick(e);
        down = null;
    });

    const toggle = key => { show[key] = !show[key]; applyVisibility(); };
    document.getElementById("button_reset").onclick = () => resetView();
    document.getElementById("button_adams").onclick = () => viewAdams();
    document.getElementById("button_an").onclick = () => viewAdamsNovikov();
    wireGraph();
    /* the Lines panel (the 2D page's "Lines", same look) */
    const panel = document.getElementById("div_factors");
    const hasDiffs = Array.isArray(DATA.diffs);
    for (const row of document.querySelectorAll("#div_factors_list .factor_row")) {
        const k = row.dataset.key;
        if (k === "a0" && DATA.a0.length === 0 && DATA.a0_arrows.length === 0) row.style.display = "none";
        if (k === "prod" && !linesProd) row.style.display = "none";
    }
    for (const box of document.querySelectorAll("#div_factors_list input[data-key]"))
        box.onchange = () => { show[box.dataset.key] = box.checked; applyVisibility(); };
    const setAll = on => { for (const k of ["a0", "lam", "arrows", "prod"]) show[k] = on; applyVisibility(); };
    document.getElementById("button_grid").onclick = () => toggle("grid");
    document.getElementById("lines_all").onclick = () => setAll(true);
    document.getElementById("lines_none").onclick = () => setAll(false);
    const togglePanel = () => {
        panel.style.visibility = panel.style.visibility === "visible" ? "hidden" : "visible";
        if (panel.style.visibility === "visible") document.getElementById("div_graph").style.visibility = "hidden";
    };
    document.getElementById("button_lines").onclick = togglePanel;
    document.getElementById("lines_close").onclick = togglePanel;

    /* pages, one by one as on the 2D page (charts with differentials, synss): a d_r is drawn on page E_r; "All diff"
     * also draws the later differentials between classes still present */
    const sp = document.getElementById("select_page3d"), sl = document.getElementById("select_lines3d");
    if (Array.isArray(DATA.pages) && DATA.p0) {
        const last = DATA.pages[DATA.pages.length - 1];   /* nothing changes after the last group starts */
        let html = "";
        for (let r = 2; r <= last; ++r) html += `<option value="${r}">E${r}</option>`;
        html += `<option value="1000">Einf</option>`;
        sp.innerHTML = html;
        const want = numParam("page");
        PAGE = want !== null && (want === 1000 || (want >= 2 && want <= last)) ? want : 2;
        sp.value = String(PAGE);
        const rebuild = () => { hideInfo(); build(); applySceneTheme(); requestRender(); };
        sp.onchange = () => {
            PAGE = Number(sp.value);
            const q = new URLSearchParams(window.location.search);
            q.set("page", PAGE);
            history.replaceState(null, "", `${window.location.pathname}?${q}`);
            rebuild();
        };
        sl.value = !show.diffs ? "No diff" : (show.allDiffs ? "All diff" : "Current");
        sl.onchange = () => {
            show.diffs = sl.value !== "No diff";
            show.allDiffs = sl.value === "All diff";
            rebuild();
        };
        rebuild();
    }
    else {
        sp.style.display = "none";
        sl.style.display = "none";
    }
    applyVisibility();
    document.getElementById("button_2d").onclick = () => {
        const q = new URLSearchParams({ diagram: DIAGRAM, data: DATA.twin2d || DATA_NAME.replace(/syn3d$/, "synE2") });
        if (WINDOW.min !== null) q.set("stem_min", WINDOW.min);
        if (WINDOW.max !== null) q.set("stem_max", WINDOW.max);
        window.location.href = `plot.html?${q}`;
    };

    const smin = document.getElementById("stem_min"), smax = document.getElementById("stem_max");
    if (WINDOW.min !== null) smin.value = WINDOW.min;
    if (WINDOW.max !== null) smax.value = WINDOW.max;
    const applyWindow = () => {
        const a = smin.value === "" ? null : Number(smin.value), b = smax.value === "" ? null : Number(smax.value);
        if (a === WINDOW.min && b === WINDOW.max) return;
        WINDOW = { min: a, max: b };
        const q = new URLSearchParams(window.location.search);
        a === null ? q.delete("stem_min") : q.set("stem_min", a);
        b === null ? q.delete("stem_max") : q.set("stem_max", b);
        q.delete("focus");
        history.replaceState(null, "", `${window.location.pathname}?${q}`);
        URL_PARAMS.delete("focus");
        hideInfo();
        build();
        applySceneTheme();
        resetView();
    };
    for (const el of [smin, smax]) {
        el.addEventListener("change", applyWindow);
        el.addEventListener("keydown", e => { if (e.key === "Enter") { el.blur(); } });
    }

    document.addEventListener("keydown", e => {
        if (e.target.tagName === "INPUT") return;
        switch (e.key) {
            case "ArrowLeft": pan(-1, 0); e.preventDefault(); break;
            case "ArrowRight": pan(1, 0); e.preventDefault(); break;
            case "ArrowUp": if (e.shiftKey) dolly(1); else pan(0, 1); e.preventDefault(); break;
            case "ArrowDown": if (e.shiftKey) dolly(-1); else pan(0, -1); e.preventDefault(); break;
            case "a": viewAdams(); break;
            case "n": viewAdamsNovikov(); break;
            case "r": resetView(); break;
            case "1": toggle("a0"); break;
            case "2": toggle("lam"); break;
            case "3": toggle("arrows"); break;
            case "5": if (linesProd) toggle("prod"); break;
            case "4": if (Array.isArray(DATA.diffs)) { toggle("diffs"); document.getElementById("select_lines3d").value = !show.diffs ? "No diff" : (show.allDiffs ? "All diff" : "Current"); } break;
            case "g": toggle("grid"); break;
            case "d": if (typeof on_toggle_theme === "function") on_toggle_theme(); break;
            case "Escape": hideInfo(); break;
        }
    });
}

init();

};  // plot3d_main
