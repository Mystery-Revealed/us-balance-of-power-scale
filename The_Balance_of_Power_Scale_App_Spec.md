# "The Balance of Power Scale" — App Specification
### Unit 6 Interactive App · Common Build Standards apply (Pattern B — Standalone App)

**Purpose:** the single clearest visual explanation of antebellum politics a student can get — a giant brass scale that Congress keeps re-leveling until it can't.

## 1. At a Glance

| Field | Value |
|---|---|
| **TEKS** | 8.7E (provisions and effects of the Missouri Compromise, Compromise of 1850, Kansas-Nebraska Act), 8.21C (compromise in resolving conflict), 8.1A (chronology), 8.29B (interpret visual models) |
| **Type** | Interactive Senate balance widget |
| **Interaction** | A brass scale holds free states on one pan and slave states on the other. Students add states in historical order and watch the scale threaten to tip; clicking each compromise shows Congress re-leveling it — until Kansas-Nebraska erases the line and the scale breaks. |
| **Session length** | 10–15 minutes |
| **Hosting** | Single self-contained HTML → GitHub Pages → Wix iframe |

## 2. Learning Goals
After using the app a student can:
- **Identify** the provisions of the Missouri Compromise, the Compromise of 1850, and the Kansas-Nebraska Act (8.7E).
- **Explain** why the Senate's free/slave balance mattered so much that Congress rebuilt it three times (8.7E, 8.21C).
- **Sequence** the compromises and admissions from 1819 to 1856 and describe how each led to the next (8.1A).
- **Interpret** the scale as a model of Senate power — and say what was really being weighed: whether slavery would grow (8.29B).

## 3. Content Inventory

### 3.1 Opening card — "A Fire Bell in the Night"
Headline: **The Alarm Goes Off (1819).** Content: In 1819 the Senate was perfectly balanced — 11 free states, 11 slave states. Then Missouri asked to join as a slave state. Retired Thomas Jefferson wrote that the crisis woke him "like a fire bell in the night" and filled him with terror. Hook: the "Era of Good Feelings" ended over one new state.

### 3.2 The state tokens (added in order; each drops onto a pan with a short card)

| Token | Pan | Card copy (headline + facts + hook) |
|---|---|---|
| **Baseline 1819** | 11 v 11 | "Every state gets 2 senators. Equal states = equal power. One new state tips everything." |
| **Missouri (1821)** | Slave | Wanted in as a slave state — the whole fight starts here. Hook: the 1820 Census showed the North pulling away — Maine alone had about 300,000 free residents; all of Missouri held about 66,000 people. That population gap is the fear driving the next 40 years. |
| **Maine (1820)** | Free | Carved off Massachusetts and admitted free — the counterweight that made the deal work. |
| **Arkansas (1836)** | Slave | Paired admissions become the habit: one slave state… |
| **Michigan (1837)** | Free | …then one free state. The scale holds. |
| **Florida & Texas (1845)** | Slave | Two slave states in one year — Texas annexation had been delayed for years *because* it would add slave-state weight. |
| **Iowa (1846) & Wisconsin (1848)** | Free | The counterweights arrive. Balance again: 15 v 15. |
| **California (1850)** | Free | Gold Rush population exploded so fast California skipped the territory stage — and asked in **free**, with no slave-state partner anywhere in sight. The pan lurches. |

### 3.3 The compromise buttons (the re-leveling animations)

| Button | Card copy |
|---|---|
| **Missouri Compromise (1820)** | Brokered by Henry Clay. Three parts: Missouri enters slave, Maine enters free, and a line at **36°30′** splits the rest of the Louisiana Purchase — slavery allowed south of it, banned north of it. Effect: the scale holds for 30 years. |
| **The 36°30′ Line** | Tap to draw it glowing across a small inset map. Plain words: "a fence for the future — every territory already knew its answer before anyone moved in." |
| **Compromise of 1850** | Clay's last deal — his giant "omnibus" bill failed, so **Stephen A. Douglas** broke it into five separate laws and passed them one by one. California enters free; Utah and New Mexico will vote on slavery themselves; and the North pays a terrible price: a harsh new **Fugitive Slave Act**. Effect: the scale levels, but both pans are now shaking. |
| **Kansas-Nebraska Act (1854)** | Douglas wanted a transcontinental railroad running from Chicago. To win Southern votes he proposed **repealing the 36°30′ line** and letting settlers in Kansas and Nebraska vote on slavery ("popular sovereignty"). The glowing line evaporates — and the scale **cracks**. Hook: Douglas joked he could ride from Washington to Chicago by the light of his own burning effigies. |

### 3.4 Closing card — "Bleeding Kansas"
When the scale breaks, the final card: with the line gone, both sides raced to fill Kansas with voters. Pro-slavery "Border Ruffians" crossed from Missouri to vote illegally; abolitionists shipped anti-slavery settlers rifles in crates labeled "Bibles" ("Beecher's Bibles"). Kansas bled, the Whig Party died, the Republican Party was born — and no compromise ever fixed the scale again. Last line: *the scale was never weighing land. It was weighing whether slavery would grow.*

## 4. Screens & Interaction Design
- **Layout:** scale center-stage (SVG, animated tilt physics); a horizontal token tray beneath in date order; the four compromise buttons on a rail at right (locked until the scale tips, so cause precedes cure); card panel slides up from the bottom.
- **States:** token default → hover lift → drop animation onto its pan with an audible *clink* and a live tilt; compromise button pulses when the scale passes the "tipping" angle; opened cards get a check mark. A counter tracks cards opened.
- **Money moment:** clicking Kansas-Nebraska. The 36°30′ line burns away, the beam snaps at the fulcrum with a crack, both pans hit the floor, and the Bleeding Kansas card rises out of the wreckage. Unmissable, un-forgettable, and exactly the history.
- **Responsive:** at 360 px the tray becomes a swipeable strip; the scale scales to 80% width; cards go full-screen.
- **Union Blue:** page in Cool paper white `#F5F7FA`; cards White `#FFFFFF`; header and scale frame Federal navy `#1B2A4A`; the 36°30′ line and active buttons Steel blue `#2E74B5`; the crack and Bleeding Kansas accents Union crimson `#B23A48`; Brass gold `#C9A227` only on the scale's metal. **No tan/parchment UI** — parchment may appear inside the Jefferson-letter illustration only.

## 5. Data Structure
```js
const tokens = [ { id:'missouri', year:1821, pan:'slave', weight:1,
  card:{ headline:'', facts:[], hook:'' } }, /* ... */ ];
const compromises = [ { id:'mo1820', unlocksAfter:'missouri', relevels:true,
  lineEffect:'draw', card:{...} },
  { id:'kansasNebraska', relevels:false, lineEffect:'erase', breaksScale:true, card:{...} } ];
// state in memory only: { placed:[], opened:[], scaleAngle:0, broken:false }
```

## 6. Challenge Mode (ungraded)
**"Keep It Level"** — 6 quick prompts after the scale breaks: e.g., "Missouri wants in as a slave state. What re-levels the scale?" (tap Maine); "Which deal erased the 36°30′ line?"; "Put these in order: 1820 → 1850 → 1854." Instant feedback only; nothing recorded.

## 7. Visual Assets (Higgsfield MCP)
**Art direction:** *Semi-realistic cinematic historical illustration, cool natural light, 1820–1856 America, dignified, no text or logos, 16:9.* Cool-graded per Standards Section 6.

| # | Asset | Prompt sketch |
|---|---|---|
| 1 | Hero | "A monumental brass balance scale standing in the U.S. Senate chamber, 1820s, cool morning light through tall windows." |
| 2 | Jefferson card | "An elderly statesman at Monticello reading a letter by candlelight, night outside the window, somber mood." |
| 3 | Clay / 1820 card | "Henry Clay speaking in the old Senate chamber, senators leaning in, engraved-style dignity." |
| 4 | 1850 card | "Five separate document stacks on a Senate desk, quill and ink, tense clerks in the background." |
| 5 | Kansas card | "A vast Kansas prairie under a gathering storm, two distant wagon trains approaching from opposite horizons." |

## 8. Model Workflow
**Fable** writes all card copy at the 5th-grade level (the hooks above must survive intact) → **Opus** only for the SVG tilt/snap physics → **Sonnet** builds screens, Union Blue styling, responsiveness → **Higgsfield** art per Section 7.

## 9. Build Checklist (delta)
- [ ] Tokens drop in correct historical order and tilt the scale proportionally
- [ ] Compromise buttons stay locked until the scale actually tips (cause → cure)
- [ ] 36°30′ line draws in 1820 and burns away in 1854; scale-break animation fires once
- [ ] Jefferson "fire bell" opens; Bleeding Kansas closes; census hook (300k vs 66k) present
- [ ] Challenge Mode gives feedback only — nothing stored or transmitted
- [ ] Palette check: zero brown/tan surfaces; gold only on the scale metal

## 10. Sensitivity Notes
The scale is a model of Senate arithmetic, but the copy must never let the metaphor hide the stakes: the final card says plainly that what Congress was weighing was **whether slavery — the ownership of human beings — would spread** (Standards §10.2). Enslaved people are never tokens, weights, or props in the art or the copy. "Bleeding Kansas" is conveyed by storm imagery and honest text, not violence on screen.

---
*Companion to Two Americas, Reformers' Hall of Fame, The Fugitive Slave Acts app, The Compromiser, North to Freedom, Tariff Tug-of-War, and Road to Disunion. Union Blue palette, same GitHub → Pages → Wix workflow.*
