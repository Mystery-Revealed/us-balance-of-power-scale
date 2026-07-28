# The Balance of Power Scale

An interactive Senate balance scale for 8th Grade U.S. History (Unit 6: Sectionalism).

**Live:** https://apps.mysteryrevealededresources.com/us-balance-of-power-scale/

Students add states to a brass scale in historical order (1819–1850) and watch the Senate's
free/slave balance tip. Compromise buttons stay locked until the scale actually tips, so cause
comes before cure. The Missouri Compromise draws the 36°30′ line on an inset map; the
Kansas-Nebraska Act burns it away and the beam snaps at the fulcrum.

**TEKS:** 8.7E, 8.21C, 8.1A, 8.29B

## Build

Pattern B standalone app per `US_History_Common_Build_Standards.md`:

- One self-contained `index.html` (inline CSS/JS, map geometry inlined), images in `assets/`.
- **No server, no login, no storage.** All state is in memory — nothing is recorded or transmitted,
  including in the ungraded "Keep It Level" challenge.
- Union Blue palette. Brass gold appears only on the scale's metal.
- Works from a plain file open; hosted on GitHub Pages and embedded in Wix by iframe.

## Contents

| Path | What it is |
|---|---|
| `index.html` | The whole app |
| `assets/` | Five Higgsfield illustrations |
| `fable-copy.json` | Source of truth for all student-facing copy (inlined into `index.html`) |
| `tools/gen-map.mjs` | Regenerates the inset-map geometry from real geodata |
| `tools/mapdata.json` | Generated map paths (inlined into `index.html`) |
| `tools/README.md` | Map sources, projection, and judgment calls |

If you change `fable-copy.json` or `tools/mapdata.json`, re-inline them into `index.html` —
the app reads the inlined copies so it still works from a `file://` open.

## The scale physics

The beam is a damped spring (`K = 26`, `C = 5.2`) driven toward
`12° × tanh(diff / 1.6)`, where `diff = slaveStates − freeStates`. Pans hang from the beam ends
and stay level; each has its own bob spring so a dropped state lands with weight. After the
Compromise of 1850 the target is damped to 34% with a continuous tremble — the Senate went to
16 free / 15 slave, so the scale steadied without ever truly re-leveling. On the Kansas-Nebraska
Act the beam splits into two halves that fall under gravity until the pans reach the floor.

Honors `prefers-reduced-motion`: the beam snaps to its target and the shake is skipped.
