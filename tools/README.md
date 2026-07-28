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
  Purchase runs to the 49th parallel.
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

## Complementary booleans

`lpNorthOfLine` and `lpSouthOfLine` are built as complements (`south = purchase − north`) rather
than as independently clipped polygons, so every shared seam is literally the same arc in both.
Overlap is exactly 0 and coverage exactly 100% — not "within tolerance." Verified in-browser:
`lpNorthOfLine` bottom and `lpSouthOfLine` top are both `188.8`.

**Missouri is deliberately *not* carved out of `lpNorthOfLine`.** It sits north of the line but
entered as a slave state — that exception is the point the app teaches, so `missouri` is a
separate path drawn on top.
