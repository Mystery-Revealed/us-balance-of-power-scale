# Inset-map geometry

`gen-map.mjs` regenerates `mapdata.json` — the SVG paths for the app's 36°30′ inset map — from
real geodata. The generated paths are then inlined into `index.html`, so the app stays a single
self-contained file and still works from a `file://` open.

```bash
cd tools
npm install
node gen-map.mjs        # rewrites mapdata.json deterministically
```

Source data downloads into `tools/data/` (gitignored). Re-inline into `index.html` after
regenerating — the app reads the inlined copy, not this file.

## Projection

`geoConicEqualArea().parallels([29.5, 45.5]).rotate([96, 0]).center([-0.6, 38.7])`,
scale `678.9`, translate `[259.9, 162.5]`, into a `0 0 520 330` viewBox.

**Not `geoAlbersUsa()`** — that returns `null` outside its composite and silently corrupts
clipped polygons. Output is identical for the lower 48.

Every boundary is densified to 0.05° and adaptively subdivided to a 0.12 px chord tolerance
*before* projecting. Without this, parallels and meridians render as straight lines. The 36°30′
line visibly bows about 2 px across its 98.6 px span — that bow is the quick visual proof the
densification ran.

Because the projection is equal-area, projected px² is proportional to real area, so pixel areas
cross-validate against published square-mile figures for free (see `areaCheck` in the JSON).

## Sources

- **State topology:** us-atlas `states-10m` (TIGER-derived).
- **Rivers:** Natural Earth 10m centrelines (Arkansas River, Missouri River).
- **Continental Divide:** the eastern edge of the union of USGS HUC2 watershed regions 14, 15,
  16, 17 and 18 — every region draining to the Pacific or the Gulf of California. Real watershed
  geometry, not a state-line approximation.
- **Kansas Territory boundary:** the statute, 10 Stat. 277 §19.

## Judgment calls

- **Florida Parishes** (Louisiana east of the Mississippi, below 31°N) are drawn as **Louisiana
  Purchase**, matching the USGS/National Atlas territorial-acquisitions map. West Florida is
  therefore taken as the land east of the Pearl River below 31°N. They are consequently *not*
  part of `us1820East`, so the two regions tile with zero overlap.
- **`us1820East`** is the 1783 United States east of the Mississippi: all modern states east of
  the river except Florida and Louisiana, cut at 31°N across Alabama and Mississippi (the 1783
  southern boundary) and at the Mississippi River plus the 1818 Lake-of-the-Woods meridian
  (95°09′W) across Minnesota. The 1819 West Florida strip along the Gulf is excluded.
- **The 1818 British (Convention of 1818) Cession is folded into `louisianaPurchase`**, as on the
  USGS map — whole modern North Dakota, South Dakota and western Minnesota are used, so the
  Purchase runs to the 49th parallel. This is the entire reason `louisianaPurchase` reads +5.97%
  against the published 828,000 sq mi. The script measures the folded-in cession (the US part of
  HUC2 region 09, the Hudson Bay drainage) at 47,024 sq mi; subtract it and the Purchase lands at
  **830,367 sq mi, +0.29%** — which is the real accuracy of this polygon.
- **Adams-Onís western boundary** is exact where it is still a modern line (the Sabine and the Red
  are state borders, so they come free with the state polygons), and is built from real geodata
  west of there: 100°W north to the Arkansas River, the Natural Earth Arkansas River centreline up
  to its source, then due north from the source to 42°N.
- **`line3630`** is drawn at exactly 36.5°N. Its span is computed by clipping the parallel to the
  `louisianaPurchase` polygon, so it runs from the Mississippi River (through the Missouri
  Bootheel) west to the Adams-Onís line at 100°W.
- **`missouri`** is the modern state. Its only difference from the 1821 state is the 1836 Platte
  Purchase, which added the six north-western counties between the old 94°37′W boundary and the
  Missouri River. The app's inset is too small for that to read.
- **`kansasTerritory`** follows the statute *including the notch*: between 37°N and 38°N it stops
  at 103°W, the east boundary of New Mexico Territory, and only between 38°N and 40°N does it run
  west to the Continental Divide.
  **⚑ Flagged for override.** The statutory shape measures 117,169 sq mi; the un-notched
  37–40°N band measures 132,176. The commonly quoted 126,000 sq mi matches *neither*, so it
  cannot arbitrate, and the statute was allowed to win. If the teaching goal is better served by a
  clean rectangle, delete the two `EAST_OF_103` terms in `gen-map.mjs` and the notch disappears.
- **Great Divide Basin.** Around this closed basin in southern Wyoming the Continental Divide
  splits into two branches enclosing land that drains to neither ocean. The USGS assigns the basin
  to region 14, so the Divide is effectively drawn along its **eastern** rim and the basin falls
  outside Nebraska Territory — the usual cartographic convention, and a few pixels at this scale.
- **`nebraskaTerritory`**'s eastern boundary is the Natural Earth Missouri River centreline from
  40°N up to the mouth of the White Earth River, which was the western boundary of Minnesota
  Territory. Eastern Dakota is therefore excluded, as on standard 1854 maps.
- **Approximation:** the White Earth River is below Natural Earth's 10m resolution, so its reach is
  drawn as a straight line from its mouth (102°44′W, 48°09′N) to its head near Wildrose, North
  Dakota (103°11′W, 48°38′N), then due north to the 49th parallel — the convention published maps
  use, since the river does not actually reach 49°N.
- **`contextLand`** is the union of the lower 48 only. It is drawn from cartographic boundaries
  that clip at the shoreline, so its area falls short of the Census 3,119,885 sq mi *total-area*
  figure, which counts the U.S. share of the Great Lakes and coastal waters. The same shoreline
  clipping explains the −3% on `us1820East`.

## Verification

Every check below is an assertion inside `gen-map.mjs`; a bad run exits non-zero rather than
emitting a wrong map. Current results:

| check | result |
|---|---|
| `line3630` lies on the Missouri/Arkansas state border | **max 0.035 px**, mean 0.024 px, over 226 sampled points from −94.619° to −90.151° |
| the line spans the Purchase | −100.000°W (Adams-Onís) to −89.542°W (Mississippi), and bows **2.07 px** |
| `lpNorthOfLine ∪ lpSouthOfLine == louisianaPurchase` | overlap **0**, gap **0**, spill **0**, coverage **100.000000%** |
| Kansas + Nebraska Territories north of 36°30′ | **100%** and **100%** |
| every path non-empty, starts with `M`, no `NaN` | pass (`line3630` open, the other eight closed) |
| every label point inside its own polygon | pass (5/5) |
| `contextLand` between Census land and total area | 3,012,942 — between 2,959,064 and 3,119,885 |

Areas (equal-area projection, so px² is proportional to real area):

| region | computed sq mi | published | error |
|---|---|---|---|
| `contextLand` | 3,012,942 | 3,119,885 | −3.43% (shoreline clipping) |
| `us1820East` | 838,525 | 864,746 | −3.03% (shoreline clipping) |
| `louisianaPurchase` | 877,391 | 828,000 | +5.97% → **+0.29%** less the 1818 cession |
| `missouri` | 69,652 | 69,707 | **−0.08%** |
| `kansasTerritory` | 117,169 | 126,000 | −7.01% (see the notch note above) |
| `nebraskaTerritory` | 348,523 | — | — |
| `lpNorthOfLine` / `lpSouthOfLine` | 721,453 / 155,938 | — | sums exactly to the Purchase |

Kansas and Nebraska Territories overlap by 17.4 sq mi (0.015% of Kansas) along their shared 40°N
edge, where the statutory parallel meets the surveyed TIGER state line — about 0.04 miles wide,
well under half a pixel. 142 sub-pixel islands totalling 540 sq mi are dropped so the app never
renders invisible specks.

The generator is deterministic: run from two different working directories it produced
byte-identical `paths`, `labelPoints` and `projection`.

## Complementary booleans

`lpNorthOfLine` and `lpSouthOfLine` are built as complements (`south = purchase − north`) rather
than as independently clipped polygons, so every shared seam is literally the same arc in both.
Overlap is exactly 0 and coverage exactly 100% — not "within tolerance." Verified in-browser:
`lpNorthOfLine` bottom and `lpSouthOfLine` top are both `188.8`.

**Missouri is deliberately *not* carved out of `lpNorthOfLine`.** It sits north of the line but
entered as a slave state — that exception is the point the app teaches, so `missouri` is a
separate path drawn on top.
