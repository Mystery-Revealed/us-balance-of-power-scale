/*
 * gen-map.mjs — builds tools/mapdata.json for "The Balance of Power Scale"
 * ===========================================================================
 * The app draws a small inset map on which the 36°30' Missouri Compromise line
 * is drawn in 1820 and burned away in 1854.  Everything in mapdata.json is
 * derived from real published boundary data — nothing is hand-drawn.
 *
 * SOURCES (all public domain, cached in ./data, re-downloaded if absent)
 *   1. US Census TIGER cartographic state boundaries, 1:10,000,000, via the
 *      `us-atlas` v3 TopoJSON build (states-10m.json).  Because the Mississippi,
 *      Ohio, Sabine, Red and Pearl rivers are still modern state lines, and
 *      because the Missouri/Arkansas state line WAS surveyed on 36°30', these
 *      give us historically exact geometry for free.
 *   2. Natural Earth 10m rivers + lake centerlines — for the two river reaches
 *      that are NOT modern state lines: the Arkansas (the Adams-Onis line above
 *      100°W) and the Missouri (the east boundary of Nebraska Territory).
 *   3. USGS Watershed Boundary Dataset HUC2 regions, via The National Map's
 *      ArcGIS service.  The Continental Divide is the boundary between the
 *      Pacific/Gulf-of-California-draining regions (14 Upper Colorado,
 *      15 Lower Colorado, 16 Great Basin, 17 Pacific Northwest, 18 California)
 *      and everything east of them.  This is a real watershed divide, not a
 *      state-line approximation.
 *
 * METHOD
 *   - Regions are assembled from whole modern states wherever possible, and cut
 *     with COMPLEMENTARY BOOLEANS (piece B = state - piece A) so that every
 *     shared seam is literally the same arc and overlap is exactly zero.
 *   - Booleans run in lon/lat, where a "straight" segment along a parallel IS
 *     the parallel.  Treaty cut lines are pre-densified (0.15°) so that they
 *     still have vertices to curve through after projection.
 *   - Projection is geoConicEqualArea (NOT geoAlbersUsa, which returns null
 *     outside its composite and silently corrupts clipped polygons).  Every
 *     boundary is adaptively subdivided to a 0.12 px chord tolerance while
 *     projecting, so parallels and meridians bow the way they should.
 *   - Equal-area projection => projected px² is exactly proportional to real
 *     area, so every region is cross-checked against published square mileage.
 *
 * JUDGMENT CALLS are all listed in the `notes` array of the output and in
 * tools/README.md.
 *
 * Run:  npm install && node gen-map.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as topojson from 'topojson-client';
import { presimplify, simplify } from 'topojson-simplify';
import { geoConicEqualArea } from 'd3-geo';
import polygonClipping from 'polygon-clipping';
import polylabel from 'polylabel';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, 'data');
const P = (f) => path.join(HERE, f);
const D = (f) => path.join(DATA, f);

// ───────────────────────────────────────────────────────── source downloads ──
const SOURCES = [
  ['states-10m.json',
    'https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/states-10m.json'],
  ['ne_10m_rivers.geojson',
    'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_rivers_lake_centerlines.geojson'],
  ['huc2.geojson',
    'https://hydro.nationalmap.gov/arcgis/rest/services/wbd/MapServer/1/query' +
    '?where=1%3D1&outFields=huc2,name&returnGeometry=true' +
    '&geometryPrecision=4&maxAllowableOffset=0.005&f=geojson'],
];
fs.mkdirSync(DATA, { recursive: true });
for (const [file, url] of SOURCES) {
  if (fs.existsSync(D(file))) continue;
  console.log('downloading', file, '…');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed ${res.status} ${url}`);
  fs.writeFileSync(D(file), Buffer.from(await res.arrayBuffer()));
}

// ─────────────────────────────────────────────────────────────── projection ──
// viewBox is fixed by the app's inset slot.  SCALE/TRANSLATE are solved below
// so the lower 48 fill it with PAD px of margin, then rounded and re-applied so
// the emitted projection parameters exactly reproduce the emitted paths.
const VIEW_W = 520, VIEW_H = 330, PAD = 10;
const PARALLELS = [29.5, 45.5];
const ROTATE = [96, 0];
const CENTER = [-0.6, 38.7];

let SCALE = 1000, TRANSLATE = [0, 0];
let projection = mkProj();
function mkProj() {
  return geoConicEqualArea()
    .parallels(PARALLELS).rotate(ROTATE).center(CENTER)
    .scale(SCALE).translate(TRANSLATE);
}

const R_EARTH = 6371.0088;                                    // km, IUGG mean
const SQMI_PER_KM2 = 0.38610215854245;
// equal-area conic: 1 px² is a constant number of km² for a given scale
const px2ToSqMi = (a) => a * ((R_EARTH * R_EARTH) / (SCALE * SCALE)) * SQMI_PER_KM2;

// ──────────────────────────────────────────────────────── geometry plumbing ──
const SIMPLIFY_MIN_WEIGHT = 6e-5;   // deg² — drops only sub-pixel wiggle
const PROJ_TOL = 0.12;              // px — adaptive densification tolerance
const CUT_STEP = 0.15;              // deg — pre-densify straight treaty lines
const MIN_RING_PX2 = 0.5;           // px² — drop invisible specks

function densifyLine(pts, step = CUT_STEP) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let k = 0; k < n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function toMP(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  throw new Error('unexpected geometry ' + geom.type);
}
const union = (...a) => (a.length ? polygonClipping.union(a[0], ...a.slice(1)) : []);
const inter = (a, b) => (a.length && b.length ? polygonClipping.intersection(a, b) : []);
const diff = (a, b) => (a.length ? (b.length ? polygonClipping.difference(a, b) : a) : []);

function projectRingAdaptive(ring) {
  const out = [];
  const push = (p) => {
    const n = out.length;
    if (n === 0 || Math.abs(p[0] - out[n - 1][0]) > 1e-9 || Math.abs(p[1] - out[n - 1][1]) > 1e-9) out.push(p);
  };
  const rec = (a, b, pa, pb, depth) => {
    if (depth > 6) return;
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const pm = projection(m);
    if (!pm) return;
    const dx = pb[0] - pa[0], dy = pb[1] - pa[1];
    const L = Math.hypot(dx, dy);
    const d = L < 1e-9
      ? Math.hypot(pm[0] - pa[0], pm[1] - pa[1])
      : Math.abs(dy * (pm[0] - pa[0]) - dx * (pm[1] - pa[1])) / L;
    if (d > PROJ_TOL) { rec(a, m, pa, pm, depth + 1); push(pm); rec(m, b, pm, pb, depth + 1); }
  };
  for (let i = 0; i < ring.length - 1; i++) {
    const pa = projection(ring[i]), pb = projection(ring[i + 1]);
    if (!pa || !pb) continue;
    push(pa);
    rec(ring[i], ring[i + 1], pa, pb, 0);
  }
  const last = projection(ring[ring.length - 1]);
  if (last) push(last);
  return out;
}
const projectMP = (mp) => mp.map((poly) => poly.map(projectRingAdaptive));

function ringArea(r) {                        // signed planar shoelace
  let s = 0;
  for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}
function mpAreaPx(pmp) {
  let s = 0;
  for (const poly of pmp) for (let i = 0; i < poly.length; i++) s += (i === 0 ? 1 : -1) * Math.abs(ringArea(poly[i]));
  return s;
}
const areaPx = (mp) => mpAreaPx(projectMP(mp));
const areaSqMi = (mp) => px2ToSqMi(areaPx(mp));

// ───────────────────────────────────────────────────────────── path emission ──
const rnd = (v) => Math.round(v * 10) / 10;
let droppedRings = 0, droppedRingPx = 0;
function ringToPath(r) {
  const pts = [];
  for (const p of r) {
    const q = [rnd(p[0]), rnd(p[1])];
    const n = pts.length;
    if (n && q[0] === pts[n - 1][0] && q[1] === pts[n - 1][1]) continue;
    pts.push(q);
  }
  while (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 3) return '';
  return 'M' + pts.map((p) => p[0] + ' ' + p[1]).join('L') + 'Z';
}
function mpToPath(pmp) {
  let d = '';
  for (const poly of pmp) {
    const outerA = Math.abs(ringArea(poly[0]));
    if (outerA < MIN_RING_PX2) { droppedRings++; droppedRingPx += outerA; continue; }
    d += ringToPath(poly[0]);
    for (let i = 1; i < poly.length; i++) {
      const a = Math.abs(ringArea(poly[i]));
      if (a < MIN_RING_PX2) { droppedRings++; continue; }
      d += ringToPath(poly[i]);
    }
  }
  return d;
}
function lineToPath(pl) {
  const pts = [];
  for (const p of pl) {
    const q = [rnd(p[0]), rnd(p[1])];
    const n = pts.length;
    if (n && q[0] === pts[n - 1][0] && q[1] === pts[n - 1][1]) continue;
    pts.push(q);
  }
  if (pts.length < 2) return '';
  return 'M' + pts.map((p) => p[0] + ' ' + p[1]).join('L');
}

// ══════════════════════════════════════════════════════════ 1. base topology ══
console.log('loading us-atlas states-10m …');
const rawTopo = JSON.parse(fs.readFileSync(D('states-10m.json'), 'utf8'));
const topo = simplify(presimplify(rawTopo), SIMPLIFY_MIN_WEIGHT);
const SKIP = new Set(['02', '15', '72', '60', '66', '69', '78']);  // AK HI PR AS GU MP VI
const statesFC = topojson.feature(topo, topo.objects.states);
const lower48 = statesFC.features.filter((f) => !SKIP.has(f.id));
const stateMP = new Map(lower48.map((f) => [f.id, toMP(f.geometry)]));
const S = (id) => {
  const g = stateMP.get(id);
  if (!g) throw new Error('missing state ' + id);
  return g;
};
const CONUS = toMP(topojson.merge(topo, topo.objects.states.geometries.filter((g) => !SKIP.has(g.id))));
console.log('  lower-48 features:', lower48.length);

// the Missouri/Arkansas state line — used to verify the 36°30' line
const MO_AR_MESH = topojson.mesh(topo, topo.objects.states,
  (a, b) => (a.id === '29' && b.id === '05') || (a.id === '05' && b.id === '29'));

// ══════════════════════════════════════════════════════════════ 2. rivers ════
console.log('loading Natural Earth rivers …');
const neRivers = JSON.parse(fs.readFileSync(D('ne_10m_rivers.geojson'), 'utf8'));
const near = (a, b, eps) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= eps;
function chainSegments(segs, epsList = [0, 0.02, 0.09]) {
  const chains = segs.map((s) => s.slice());
  for (const eps of epsList) {
    let changed = true;
    while (changed) {
      changed = false;
      outer:
      for (let i = 0; i < chains.length; i++) {
        for (let j = i + 1; j < chains.length; j++) {
          const A = chains[i], B = chains[j];
          const a0 = A[0], a1 = A[A.length - 1], b0 = B[0], b1 = B[B.length - 1];
          let m = null;
          if (near(a1, b0, eps)) m = A.concat(B.slice(1));
          else if (near(a1, b1, eps)) m = A.concat(B.slice().reverse().slice(1));
          else if (near(a0, b1, eps)) m = B.concat(A.slice(1));
          else if (near(a0, b0, eps)) m = B.slice().reverse().concat(A.slice(1));
          if (m) { chains.splice(j, 1); chains[i] = m; changed = true; break outer; }
        }
      }
    }
  }
  return chains;
}
const lineLen = (l) => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], (l[i][1] - l[i - 1][1]) * 1.3); return s; };
function mainStem(name) {
  const segs = [];
  for (const f of neRivers.features) {
    if ((f.properties.name || '') !== name) continue;
    const g = f.geometry;
    const parts = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    for (const p of parts) if (p.length >= 2) segs.push(p.map((c) => [c[0], c[1]]));
  }
  const chains = chainSegments(segs).sort((a, b) => lineLen(b) - lineLen(a));
  if (!chains.length) throw new Error('river not found: ' + name);
  return chains[0];
}
const ARKANSAS = mainStem('Arkansas');
const MISSOURI_R = mainStem('Missouri');
const orientNorthFirst = (l) => (l[0][1] < l[l.length - 1][1] ? l.slice().reverse() : l.slice());
const orientWestFirst = (l) => (l[0][0] > l[l.length - 1][0] ? l.slice().reverse() : l.slice());
const cutAt = (line, pred) => { const o = []; for (const p of line) { o.push(p); if (pred(p)) break; } return o; };
console.log(`  Arkansas ${ARKANSAS.length} pts, Missouri ${MISSOURI_R.length} pts`);

// ═════════════════════════════════════════════════ 3. the Continental Divide ══
// Union of every HUC2 region that drains to the Pacific or the Gulf of
// California.  Its eastern edge IS the Continental Divide.
console.log('loading USGS HUC2 watersheds …');
const huc2 = JSON.parse(fs.readFileSync(D('huc2.geojson'), 'utf8'));
const PACIFIC_HUCS = ['14', '15', '16', '17', '18'];
const PACIFIC = union(...PACIFIC_HUCS.map((h) => {
  const f = huc2.features.find((x) => x.properties.huc2 === h);
  if (!f) throw new Error('missing HUC2 ' + h);
  return toMP(f.geometry);
}));
const eastOfDivide = (mp) => diff(mp, PACIFIC);

// ═════════════════════════════════════════════════════ 4. treaty cut shapes ══
const BOX = { w: -132, e: -58, s: 18, n: 56 };
/** everything east of a south→north path, inside BOX */
function eastOf(pathPts) {
  const p = densifyLine(pathPts);
  return [[[...p, [BOX.e, p[p.length - 1][1]], [BOX.e, BOX.s - 1], [p[0][0], BOX.s - 1], p[0]]]];
}
/** everything west of a south→north path, inside BOX */
function westOf(pathPts) {
  const p = densifyLine(pathPts);
  return [[[...p, [BOX.w, p[p.length - 1][1]], [BOX.w, BOX.s - 1], [p[0][0], BOX.s - 1], p[0]]]];
}
function latBand(lo, hi) {
  const top = densifyLine([[BOX.w, hi], [BOX.e, hi]]);
  const bot = densifyLine([[BOX.e, lo], [BOX.w, lo]]);
  return [[[...top, ...bot, top[0]]]];
}
const eastOfMeridian = (lon) => [[[[lon, BOX.s - 1], [lon, BOX.n], [BOX.e, BOX.n], [BOX.e, BOX.s - 1], [lon, BOX.s - 1]]]][0];

const LAT_3630 = 36.5;                       // 36°30' N exactly
const NORTH_OF_3630 = latBand(LAT_3630, BOX.n);
const SOUTH_OF_31 = latBand(BOX.s, 31.0);
const NORTH_OF_42 = latBand(42.0, BOX.n);
const EAST_OF_103 = eastOfMeridian(-103.0);  // east boundary of New Mexico Terr.

// --- Mississippi River + the 1818 Lake-of-the-Woods meridian, for Minnesota ---
const MISSISSIPPI = mainStem('Mississippi');
const LOW_MERIDIAN = -95.16;                 // NW point of the Lake of the Woods
{
  var missToMN = cutAt(orientNorthFirst(MISSISSIPPI), (p) => p[1] <= 43.50);
  let k = 0;
  for (let i = 0; i < Math.min(80, missToMN.length); i++) if (missToMN[i][0] < LOW_MERIDIAN) k = i + 1;
  missToMN = missToMN.slice(k);
}
const MISS_MN_PATH = [
  [LOW_MERIDIAN, BOX.n],
  [LOW_MERIDIAN, missToMN[0][1]],
  ...missToMN,
  [missToMN[missToMN.length - 1][0], BOX.s - 1],
].reverse();
const EAST_OF_MISS_MN = eastOf(MISS_MN_PATH);

// --- the 1819 Adams-Onis line west of the Red River --------------------------
//     100°W north to the Arkansas River, up the Arkansas to its source, then
//     due north from the source to 42°N.  (South and east of here the treaty
//     line runs up the Sabine and the Red, both of which are still modern state
//     lines, so those reaches come free with the state polygons.)
const arkW2E = orientWestFirst(ARKANSAS);
const ARK_SOURCE = arkW2E[0];
const arkTo100 = cutAt(arkW2E, (p) => p[0] >= -100.0);
if (Math.min(...arkTo100.map((p) => p[0])) < ARK_SOURCE[0] - 1e-9) throw new Error('Arkansas source is not its westernmost point');
const AO_PATH = [
  [-100.0, BOX.s - 1],
  [-100.0, arkTo100[arkTo100.length - 1][1]],
  ...arkTo100.slice().reverse(),
  [ARK_SOURCE[0], BOX.n],
];
const EAST_OF_AO = eastOf(AO_PATH);

// --- east boundary of Nebraska Territory: the Missouri River, then the west ---
//     boundary of Minnesota Territory (up the White Earth River, then due north)
const WHITE_EARTH_MOUTH = [-102.735, 48.147];   // GNIS; now under Lake Sakakawea
const WHITE_EARTH_HEAD = [-103.18, 48.63];      // near Wildrose, Divide Co., ND
{
  const mo2src = orientNorthFirst(MISSOURI_R.slice().reverse());  // ensure mouth→source
  const m2s = mo2src[0][1] > mo2src[mo2src.length - 1][1] ? mo2src.slice().reverse() : mo2src;
  // m2s now runs south(mouth)→north(source); trim to [40°N crossing … White Earth]
  let i0 = 0;
  for (let i = 0; i < m2s.length; i++) if (m2s[i][1] < 40.0) i0 = i;
  let i1 = i0, best = Infinity;
  for (let i = i0; i < m2s.length; i++) {
    const d = Math.hypot(m2s[i][0] - WHITE_EARTH_MOUTH[0], m2s[i][1] - WHITE_EARTH_MOUTH[1]);
    if (d < best) { best = d; i1 = i; }
  }
  if (best > 0.15) throw new Error('Missouri R. does not pass near the White Earth mouth: ' + best.toFixed(3));
  var NT_EAST_PATH = [
    [m2s[i0 + 1][0], 40.0],
    ...m2s.slice(i0 + 1, i1 + 1),
    WHITE_EARTH_HEAD,
    [WHITE_EARTH_HEAD[0], BOX.n],
  ];
}
const WEST_OF_NT_EAST = westOf(NT_EAST_PATH);

// ════════════════════════════════════════════════════════ 5. build regions ═══
console.log('assembling regions …');

// --- us1820East: the 1783 United States east of the Mississippi, minus Florida
const EAST_WHOLE = ['09', '10', '11', '13', '17', '18', '21', '23', '24', '25', '26',
  '33', '34', '36', '37', '39', '42', '44', '45', '47', '50', '51', '54', '55'];
const east1820 = [];
for (const f of EAST_WHOLE) east1820.push(S(f));
const AL_MS_WEST_FLORIDA = [];                       // AL + MS below 31°N = 1819 cession
for (const f of ['01', '28']) {
  const fl = inter(S(f), SOUTH_OF_31);
  AL_MS_WEST_FLORIDA.push(fl);
  east1820.push(diff(S(f), fl));                     // complementary boolean
}
const MN_EAST = inter(S('27'), EAST_OF_MISS_MN);
east1820.push(MN_EAST);
const US_1820_EAST = union(...east1820);

// --- louisianaPurchase ------------------------------------------------------
const LP_WHOLE = ['05', '19', '22', '29', '31', '38', '46'];   // AR IA LA MO NE ND SD
const lpPieces = {};
for (const f of LP_WHOLE) lpPieces[f] = S(f);
lpPieces['27'] = diff(S('27'), MN_EAST);                         // Minnesota, west of the river
for (const f of ['20', '40']) lpPieces[f] = inter(S(f), EAST_OF_AO); // Kansas, Oklahoma
lpPieces['08'] = inter(S('08'), EAST_OF_AO);                     // Colorado
lpPieces['30'] = eastOfDivide(S('30'));                          // Montana
lpPieces['56'] = inter(eastOfDivide(S('56')), union(NORTH_OF_42, EAST_OF_AO)); // Wyoming
const LP = union(...Object.values(lpPieces));

// --- the 36°30' line, and the Purchase split by it --------------------------
const LP_NORTH = inter(LP, NORTH_OF_3630);
const LP_SOUTH = diff(LP, LP_NORTH);                            // complementary boolean

// Sample the parallel at 0.001° and keep the run that lies inside the Purchase.
function pointInMPLL(mp, pt) {
  let inside = false;
  for (const poly of mp) {
    let c = false;
    for (let ri = 0; ri < poly.length; ri++) {
      const ring = poly[ri];
      let hit = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
        if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) hit = !hit;
      }
      if (ri === 0) c = hit; else if (hit) c = false;
    }
    if (c) inside = true;
  }
  return inside;
}
let bestRun = null;
{
  const STEP = 0.001, EPS = 1e-6;
  let run = null;
  for (let lon = -106; lon <= -85; lon += STEP) {
    const on = pointInMPLL(LP, [lon, LAT_3630 - EPS]) || pointInMPLL(LP, [lon, LAT_3630 + EPS]);
    if (on) { if (!run) run = [lon, lon]; else run[1] = lon; }
    else { if (run && (!bestRun || run[1] - run[0] > bestRun[1] - bestRun[0])) bestRun = run; run = null; }
  }
  if (run && (!bestRun || run[1] - run[0] > bestRun[1] - bestRun[0])) bestRun = run;
  if (!bestRun) throw new Error('36°30\' line found no span inside the Purchase');
}
const LINE_3630_LL = densifyLine([[bestRun[0], LAT_3630], [bestRun[1], LAT_3630]], 0.05);

// --- Missouri ---------------------------------------------------------------
const MISSOURI = S('29');

// --- Kansas Territory, 1854 (10 Stat. 277 §19) ------------------------------
//     37°N from Missouri west to 103°W; north on 103°W to 38°N; west on 38°N to
//     the summit of the Rockies; north on the summit to 40°N; east to Missouri.
const KANSAS_TERR = union(
  S('20'),                                                        // all of Kansas
  eastOfDivide(inter(S('08'), latBand(38, 40))),                   // CO, 38–40°N
  inter(inter(S('08'), latBand(37, 38)), EAST_OF_103),             // CO, 37–38°N east of 103°W
);

// --- Nebraska Territory, 1854 (10 Stat. 277 §1) -----------------------------
const NEBRASKA_TERR = eastOfDivide(inter(inter(latBand(40, 49), WEST_OF_NT_EAST), CONUS));

// ════════════════════════════════════ 6. solve scale/translate for the viewBox ══
{
  SCALE = 1000; TRANSLATE = [0, 0]; projection = mkProj();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const poly of projectMP(CONUS)) for (const p of poly[0]) {
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
  }
  const s = Math.min((VIEW_W - 2 * PAD) / (x1 - x0), (VIEW_H - 2 * PAD) / (y1 - y0)) * 1000;
  SCALE = Math.round(s * 10) / 10;
  TRANSLATE = [
    Math.round((VIEW_W / 2 - (SCALE / 1000) * (x0 + x1) / 2) * 10) / 10,
    Math.round((VIEW_H / 2 - (SCALE / 1000) * (y0 + y1) / 2) * 10) / 10,
  ];
  projection = mkProj();
  console.log(`  scale ${SCALE}  translate [${TRANSLATE}]`);
}

// ══════════════════════════════════════════════════════════ 7. project + emit ══
const REGIONS = {
  contextLand: CONUS,
  us1820East: US_1820_EAST,
  louisianaPurchase: LP,
  lpNorthOfLine: LP_NORTH,
  lpSouthOfLine: LP_SOUTH,
  missouri: MISSOURI,
  kansasTerritory: KANSAS_TERR,
  nebraskaTerritory: NEBRASKA_TERR,
};
const fail = [];
const paths = {};
const projected = {};
for (const [k, mp] of Object.entries(REGIONS)) {
  projected[k] = projectMP(mp);
  paths[k] = mpToPath(projected[k]);
}
const LINE_3630_PX = projectRingAdaptive(LINE_3630_LL);
paths.line3630 = lineToPath(LINE_3630_PX);

// emit in the order the schema asks for
const ORDER = ['contextLand', 'us1820East', 'louisianaPurchase', 'lpNorthOfLine',
  'lpSouthOfLine', 'line3630', 'missouri', 'kansasTerritory', 'nebraskaTerritory'];
const outPaths = {};
for (const k of ORDER) outPaths[k] = paths[k];

// ─────────────────────────────────────────────────────────────── label points ──
function poleOf(pmp) {
  let best = null, bestA = -1;
  for (const poly of pmp) { const a = Math.abs(ringArea(poly[0])); if (a > bestA) { bestA = a; best = poly; } }
  const lp2 = polylabel(best, 0.5);
  return [Math.round(lp2[0] * 10) / 10, Math.round(lp2[1] * 10) / 10];
}
const labelPoints = {
  missouri: poleOf(projected.missouri),
  lpNorth: poleOf(projected.lpNorthOfLine),
  lpSouth: poleOf(projected.lpSouthOfLine),
  kansas: poleOf(projected.kansasTerritory),
  nebraska: poleOf(projected.nebraskaTerritory),
  lineLabelStart: [rnd(LINE_3630_PX[0][0]), rnd(LINE_3630_PX[0][1])],
  lineLabelEnd: [rnd(LINE_3630_PX[LINE_3630_PX.length - 1][0]), rnd(LINE_3630_PX[LINE_3630_PX.length - 1][1])],
};

// ═══════════════════════════════════════════════════════════ 8. verification ══
const checks = {};

// (1) does the projected 36°30' line sit on the Missouri/Arkansas state line?
{
  const segs = [];
  for (let i = 0; i < LINE_3630_PX.length - 1; i++) segs.push([LINE_3630_PX[i], LINE_3630_PX[i + 1]]);
  const distToLine = (p) => {
    let best = Infinity;
    for (const [a, b] of segs) {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const L2 = dx * dx + dy * dy;
      let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0;
      t = Math.max(0, Math.min(1, t));
      best = Math.min(best, Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)));
    }
    return best;
  };
  let maxDev = 0, n = 0, sum = 0, lonLo = Infinity, lonHi = -Infinity, latLo = Infinity, latHi = -Infinity;
  for (const seg of MO_AR_MESH.coordinates) {
    for (const ll of densifyLine(seg, 0.02)) {
      // keep only the surveyed-parallel reach; skip the Bootheel's meridian legs.
      // The survey itself sits up to 0.003° south of a true 36.5°, hence 0.005.
      if (Math.abs(ll[1] - LAT_3630) > 0.005) continue;
      const d = distToLine(projection(ll));
      maxDev = Math.max(maxDev, d); sum += d; n++;
      lonLo = Math.min(lonLo, ll[0]); lonHi = Math.max(lonHi, ll[0]);
      latLo = Math.min(latLo, ll[1]); latHi = Math.max(latHi, ll[1]);
    }
  }
  checks.line3630OnMissouriArkansasBorder = {
    samples: n,
    maxDeviationPx: +maxDev.toFixed(4),
    meanDeviationPx: +(sum / n).toFixed(4),
    borderLonRange: [+lonLo.toFixed(3), +lonHi.toFixed(3)],
    borderLatRange: [+latLo.toFixed(5), +latHi.toFixed(5)],
  };
  if (!(n > 20)) fail.push('MO/AR border check sampled too few points');
  if (maxDev > 0.5) fail.push(`36°30' line deviates ${maxDev.toFixed(3)} px from the MO/AR border`);
}

// (1b) the line must span the full width of the Purchase at that latitude
checks.line3630Span = {
  latitude: LAT_3630,
  westEndLon: +bestRun[0].toFixed(3),
  eastEndLon: +bestRun[1].toFixed(3),
  note: 'west end should be the Adams-Onis line at 100°W; east end the Mississippi through the Missouri Bootheel',
  bowPx: +(Math.max(...LINE_3630_PX.map((p) => p[1])) - Math.min(...LINE_3630_PX.map((p) => p[1]))).toFixed(2),
};
if (bestRun[0] > -99.9 || bestRun[1] < -90.0) fail.push('36°30\' line does not span the Purchase');
if (checks.line3630Span.bowPx < 0.5) fail.push('36°30\' line is flat — densification failed');

// (2) lpNorthOfLine ∪ lpSouthOfLine === louisianaPurchase
{
  const u = union(LP_NORTH, LP_SOUTH);
  const lpArea = areaSqMi(LP);
  const overlap = areaSqMi(inter(LP_NORTH, LP_SOUTH));
  const gap = areaSqMi(diff(LP, u));
  const spill = areaSqMi(diff(u, LP));
  checks.lpSplitIsExact = {
    louisianaPurchaseSqMi: Math.round(lpArea),
    northSqMi: Math.round(areaSqMi(LP_NORTH)),
    southSqMi: Math.round(areaSqMi(LP_SOUTH)),
    overlapSqMi: +overlap.toFixed(4),
    gapSqMi: +gap.toFixed(4),
    spillSqMi: +spill.toFixed(4),
    coveragePct: +((1 - gap / lpArea) * 100).toFixed(6),
  };
  if (overlap > 1) fail.push(`LP split overlaps by ${overlap.toFixed(2)} sq mi`);
  if (gap > 1 || spill > 1) fail.push(`LP split does not tile (gap ${gap.toFixed(2)}, spill ${spill.toFixed(2)})`);
}

// (3) area cross-check against published figures
const PUBLISHED = {
  contextLand: 3119885,        // contiguous US, total area (Census)
  us1820East: 864746,          // 1783 cession east of the Mississippi (USGS)
  louisianaPurchase: 828000,   // 1803 Louisiana Purchase (USGS/National Atlas)
  missouri: 69707,             // State of Missouri, total area (Census)
  kansasTerritory: 126000,     // Kansas Territory 1854–61
};
// Tolerances are per-region, and each one has a stated reason, so that a real
// geometry regression still trips the gate.
const TOLERANCE = {
  contextLand: [5, 'cartographic boundaries clip at the shoreline; the published total-area figure counts the US share of the Great Lakes and coastal waters'],
  us1820East: [5, 'same Great Lakes/coastal-water exclusion'],
  louisianaPurchase: [8, 'the 1818 British Cession is folded in per the USGS map, which the 828,000 sq mi figure excludes — see britishCession1818SqMi'],
  missouri: [1, 'modern state, should be near-exact'],
  kansasTerritory: [8, 'the 126,000 sq mi figure appears to omit the New Mexico Territory notch below 38°N — see kansasTerritoryVariants'],
};
const areaCheck = {};
for (const [k, mp] of Object.entries(REGIONS)) {
  const pxA = areaPx(mp);
  const sqmi = px2ToSqMi(pxA);
  const pub = PUBLISHED[k];
  areaCheck[k] = {
    pxArea: +pxA.toFixed(1),
    impliedSqMi: Math.round(sqmi),
    publishedSqMi: pub ?? null,
    pctError: pub ? +(((sqmi - pub) / pub) * 100).toFixed(2) : null,
  };
  if (pub && Math.abs(areaCheck[k].pctError) > TOLERANCE[k][0]) {
    fail.push(`AREA ${k}: ${Math.round(sqmi)} vs ${pub} (${areaCheck[k].pctError}%, tolerance ${TOLERANCE[k][0]}%)`);
  }
}
checks.areaTolerances = Object.fromEntries(Object.entries(TOLERANCE).map(([k, v]) => [k, `${v[0]}% — ${v[1]}`]));

// where the Louisiana Purchase acreage actually goes, state by state
checks.lpPieceAreasSqMi = {};
{
  const NAME = {
    '05': 'Arkansas', '08': 'Colorado (E of Adams-Onis)', '19': 'Iowa', '20': 'Kansas (E of Adams-Onis)',
    '22': 'Louisiana', '27': 'Minnesota (W of the Mississippi)', '29': 'Missouri', '30': 'Montana (E of the Divide)',
    '31': 'Nebraska', '38': 'North Dakota', '40': 'Oklahoma (E of 100°W)', '46': 'South Dakota',
    '56': 'Wyoming (N of 42°N / E of Adams-Onis, E of the Divide)',
  };
  for (const [id, mp] of Object.entries(lpPieces)) checks.lpPieceAreasSqMi[NAME[id]] = Math.round(areaSqMi(mp));
}

// the 1818 British Cession folded into the Purchase = the Hudson Bay drainage
// south of 49°N, i.e. the US part of USGS HUC2 region 09 (Souris-Red-Rainy)
{
  const huc09 = toMP(huc2.features.find((x) => x.properties.huc2 === '09').geometry);
  const cession = areaSqMi(inter(LP, huc09));
  checks.britishCession1818SqMi = Math.round(cession);
  checks.louisianaPurchaseMinusBritishCessionSqMi = Math.round(areaSqMi(LP) - cession);
}

// contextLand should land BETWEEN the Census land-area and total-area figures:
// cartographic boundaries carry inland water but not the Great Lakes or the sea.
{
  const c = px2ToSqMi(areaPx(CONUS));
  checks.contextLandBracket = {
    computedSqMi: Math.round(c),
    censusLandSqMi: 2959064,
    censusTotalSqMi: 3119885,
    betweenLandAndTotal: c > 2959064 && c < 3119885,
  };
  if (!checks.contextLandBracket.betweenLandAndTotal) fail.push('contextLand area is outside the Census land/total bracket');
}

// Kansas Territory with and without the New Mexico Territory notch below 38°N,
// to show which one the published 126,000 sq mi figure corresponds to
{
  const noNotch = union(S('20'), eastOfDivide(inter(S('08'), latBand(37, 40))));
  checks.kansasTerritoryVariants = {
    statutorySqMi: Math.round(areaSqMi(KANSAS_TERR)),
    withoutNewMexicoNotchSqMi: Math.round(areaSqMi(noNotch)),
    publishedSqMi: PUBLISHED.kansasTerritory,
  };
}

// (4) every path non-empty, starts with M, no NaN
checks.pathSanity = {};
for (const [k, d] of Object.entries(outPaths)) {
  const ok = !!d && d.startsWith('M') && !/NaN|Infinity|undefined/.test(d) && /^[MLZ0-9 .-]+$/.test(d);
  const closed = k === 'line3630' ? !d.includes('Z') : d.endsWith('Z');
  checks.pathSanity[k] = { chars: d.length, subpaths: k === 'line3630' ? 1 : d.split('Z').filter(Boolean).length, ok, openOrClosedAsExpected: closed };
  if (!ok) fail.push(`BAD PATH ${k}`);
  if (!closed) fail.push(`PATH ${k}: wrong open/closed form`);
}
checks.droppedSubPixelRings = { count: droppedRings, sqMi: +px2ToSqMi(droppedRingPx).toFixed(1) };

// (5) label points must land inside their own polygon
checks.labelPointsInside = {};
for (const [k, region] of [['missouri', 'missouri'], ['lpNorth', 'lpNorthOfLine'], ['lpSouth', 'lpSouthOfLine'],
  ['kansas', 'kansasTerritory'], ['nebraska', 'nebraskaTerritory']]) {
  const ok = pointInMPLL(projected[region], labelPoints[k]);
  checks.labelPointsInside[k] = ok;
  if (!ok) fail.push(`LABEL POINT outside ${region}`);
}

// bonus: Kansas + Nebraska Territories must not overlap, and both must sit
// north of the line (that is the whole point of the Kansas-Nebraska Act)
checks.territoriesVsLine = {
  kansasNebraskaOverlapSqMi: +areaSqMi(inter(KANSAS_TERR, NEBRASKA_TERR)).toFixed(3),
  kansasNorthOf3630Pct: +((areaSqMi(inter(KANSAS_TERR, NORTH_OF_3630)) / areaSqMi(KANSAS_TERR)) * 100).toFixed(3),
  nebraskaNorthOf3630Pct: +((areaSqMi(inter(NEBRASKA_TERR, NORTH_OF_3630)) / areaSqMi(NEBRASKA_TERR)) * 100).toFixed(3),
};
if (checks.territoriesVsLine.kansasNorthOf3630Pct < 99.99) fail.push('Kansas Territory is not entirely north of 36°30\'');
if (checks.territoriesVsLine.nebraskaNorthOf3630Pct < 99.99) fail.push('Nebraska Territory is not entirely north of 36°30\'');

// ═══════════════════════════════════════════════════════════════ 9. write out ══
const notes = [
  "Florida Parishes (Louisiana east of the Mississippi, below 31°N) are drawn as LOUISIANA PURCHASE, matching the USGS/National Atlas territorial-acquisitions map; West Florida is therefore taken as the land east of the Pearl River below 31°N. They are consequently NOT part of us1820East, so the two regions tile with zero overlap.",
  "us1820East is the 1783 United States east of the Mississippi: all modern states east of the river except Florida and Louisiana, cut at 31°N across Alabama and Mississippi (the 1783 southern boundary) and at the Mississippi River plus the 1818 Lake-of-the-Woods meridian (95°09'W) across Minnesota. The 1819 West Florida strip along the Gulf is excluded.",
  "The 1818 British (Convention of 1818) Cession is folded into louisianaPurchase, as on the USGS map — whole modern North Dakota, South Dakota and western Minnesota are used, so the Purchase runs to the 49th parallel.",
  "The Adams-Onis western boundary is exact where it is still a modern line (the Sabine and the Red are state borders, so they come free with the state polygons) and is built from real geodata west of there: 100°W north to the Arkansas River, the Natural Earth Arkansas River centreline up to its source, then due north from the source to 42°N.",
  "line3630 is the 36°30' N parallel drawn at exactly 36.5°, densified to 0.05° and adaptively subdivided to a 0.12 px chord tolerance before projection, so it bows correctly. Its span is computed by clipping the parallel to the louisianaPurchase polygon, so it runs from the Mississippi River (through the Missouri Bootheel) west to the Adams-Onis line at 100°W.",
  "missouri is the modern state. Its only difference from the 1821 state is the 1836 Platte Purchase, which added the six north-western counties between the old 94°37'W boundary and the Missouri River; the app's inset is too small for that to read.",
  "The Continental Divide is taken as the eastern edge of the union of USGS HUC2 watershed regions 14, 15, 16, 17 and 18 — every region draining to the Pacific or the Gulf of California. This is real watershed geometry, not a state-line approximation.",
  "kansasTerritory follows the statute (10 Stat. 277 §19), including the notch: between 37°N and 38°N it stops at 103°W, the east boundary of New Mexico Territory, and only between 38°N and 40°N does it run west to the Continental Divide.",
  "nebraskaTerritory's eastern boundary is the Natural Earth Missouri River centreline from 40°N up to the mouth of the White Earth River, which was the western boundary of Minnesota Territory. Eastern Dakota is therefore excluded, as on standard 1854 maps.",
  "APPROXIMATION: the White Earth River itself is below Natural Earth's 10m resolution, so its reach is drawn as a straight line from its mouth (102°44'W, 48°09'N) to its head near Wildrose, North Dakota (103°11'W, 48°38'N), then due north to the 49th parallel — the convention published maps use, since the river does not actually reach 49°N.",
  "JUDGMENT CALL: around the Great Divide Basin in southern Wyoming the Continental Divide splits into two branches enclosing a closed basin that drains to neither ocean. The USGS puts that basin in region 14, so this build effectively draws the Divide along its EASTERN rim — the basin falls outside Nebraska Territory. That is the usual cartographic convention, and at 520 px wide the difference is a few pixels of jaggedness.",
  "contextLand is the union of the lower 48 only (Alaska, Hawaii and the territories are excluded). It is drawn from cartographic boundaries that clip at the shoreline, so its area falls short of the Census 3,119,885 sq mi total-area figure, which counts the US share of the Great Lakes and coastal waters.",
];

const out = {
  viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
  projection: {
    type: 'geoConicEqualArea',
    parallels: PARALLELS,
    rotate: ROTATE,
    center: CENTER,
    scale: SCALE,
    translate: TRANSLATE,
  },
  paths: outPaths,
  labelPoints,
  areaCheck,
  notes,
  meta: {
    generated: new Date().toISOString().slice(0, 10),
    sources: {
      states: 'US Census TIGER cartographic boundaries 1:10m via npm us-atlas@3 states-10m (public domain)',
      rivers: 'Natural Earth 10m rivers + lake centerlines v5.1.2 (public domain)',
      continentalDivide: 'USGS Watershed Boundary Dataset HUC2 regions 14/15/16/17/18 via hydro.nationalmap.gov',
      statutes: 'Kansas-Nebraska Act, 10 Stat. 277 (1854); Minnesota Organic Act (1849); Adams-Onis Treaty (1819)',
    },
    checks,
  },
};

fs.writeFileSync(P('mapdata.json'), JSON.stringify(out));
const kb = (fs.statSync(P('mapdata.json')).size / 1024).toFixed(1);

console.log('\n──────── verification ────────');
console.log(JSON.stringify({ areaCheck, ...checks }, null, 2));
console.log(`\nviewBox ${out.viewBox}   scale ${SCALE}  translate [${TRANSLATE}]   mapdata.json ${kb} KB`);
if (fail.length) { console.log('\n*** FAILED CHECKS ***'); for (const f of fail) console.log('  ' + f); process.exitCode = 1; }
else console.log('\nAll checks passed.');
