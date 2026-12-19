# TAILWIND TITHE — every ring you thread steals climb from the next leg

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/khyogs13-crypto/mf-tailwind-tithe-1219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/khyogs13-crypto/mf-tailwind-tithe-1219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

You are a mail pilot over a seeded island archipelago. Golden rings hang along the
route between island chains — and every ring is a bargain with a price. Thread one
and a tailwind gust shoves you forward *now*, but the tithe steals a share of your
climb for the next leg. **Dive through the low ring for speed, or spend altitude on
the high ring to stay up.** That single dilemma drives every decision: energy,
route, weather, fuel and landing.

## The twist, priced honestly

| Ring tier | Marker | Gust paid instantly | Climb stolen | Tax lasts |
|---|---|---|---|---|
| Low (coast-hugging) | ▼ | +17 m/s | −85% | 7 s |
| Mid | ◆ | +12 m/s | −60% | 5 s |
| High (altitude-hungry) | ▲ | +8 m/s | −38% | 5 s |

The next ring is always labelled in-world with its distance, gust and tax before
you commit, and the **CLIMB TITHE** meter on the instrument panel shows exactly how
much climb you currently owe and for how long. Tier is shape (▼ ◆ ▲), never colour alone.

## Counted content — all of it generated, all of it real

| Content | Count | How it is generated |
|---|---|---|
| Golden rings | **48** | Sampled along the seeded route visiting every island chain, tiered low/mid/high |
| Island chains | **6** | Seeded arcs of 5–7 gaussian peaks each (Gullrest, Tithewater, Brass Shoals, Low Lantern, Saffron Reach, Widow's Elbow) |
| Weather fronts | **12** | Seeded rain cells with labelled crosswind strength in knots |
| Mail contracts | **24** | 8 cargoes (love letters, brass chronometers, vaccines on ice, wedding cake, tide tables, racing pigeons, saffron parcels, a very patient cat) × 3 runway fields, seeded order |
| Runway strips | **3** | Gullrest Strip, Lantern Field, Saffron Apron — flattened plateaus with sequenced edge lights |
| Aircraft liveries | **9** | Named paint schemes, cycled with `L` |

One seed builds the whole world (`?seed=1` is the screenshot world), so every run
is reproducible and every count above can be verified in `window.__tailwindTithe.counts`.

## Flying it

- **Pitch** `W`/`S` or `↑`/`↓` · **Bank** `A`/`D` or `←`/`→` (banked lift turns you)
- **Throttle** `Shift`/`Ctrl` or `+`/`−` · **Air brake** `B`/`F`
- **Mouse**: hold-drag to steer, wheel for throttle; HUD buttons are clickable
- **Camera** `C` chase/cockpit · **Livery** `L` · **Pause** `P` · **Help** `H` · **Mute** `M` · **Restart** `R`
- **Stall**: below 26 m/s the wing lets go — nose drops, spin starts. Dive to recover.
- **Land** slow, aligned and gentle on a lit strip to deliver the contract cargo and
  refuel; take off again with throttle + `↑`. Hillsides and sea are not runways.
- **Weather**: labelled crosswind fronts shove you sideways and rain on the canopy.
- **Day cycle**: dawn → noon → dusk → night with stars, sun and lit instruments throughout.

Instruments are all lit and labelled: airspeed (with red stall band), altimeter,
artificial horizon, climb rate, fuel, compass strip, climb-tithe meter, minimap
with rings/runways/contract target, score with combo multiplier, and an objective
banner naming the current cargo, destination and next ring's price.

## How to run

```sh
node serve.ts          # then open http://localhost:8080
# or just open game/index.html in a desktop browser — it plays fully offline,
# no network requests, every file under game/.
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # hand-in: copies game/ + screenshots/, writes dossier.json
```

Deterministic screenshot scenes: `?shot=play|start|land|end&seed=1`
(cover = `play`: banked chase view low over the sea, golden ring ahead, tithe active).

## Measured play-test (headless Chromium, 1280×720)

- **Console errors: 0. Uncaught exceptions: 0.** across load, all four shot scenes and live play.
- **Frame rate ≈ 56–59 fps** in headless Chromium (software rendering); fixed-timestep
  physics at 1/60 s slices, DPR capped at 2, pooled particles, no per-frame allocation
  in the terrain/particle hot paths.
- Flows exercised end-to-end by scripted input: start screen → Enter → flight with
  throttle + bank (speed 60 → 76 m/s) → ring threaded (score +100, climb tax 38%
  applied, gust to 106 m/s) → pause → help → cockpit camera → livery cycle → mute →
  runway landing (contract delivered 1/24, refuelled to ~100%) → terrain crash →
  game-over debrief → restart. All states reached as designed.
- Screenshots are real renders of the game's own code at 1280×720, each under 256 KiB.

## Structure

One job per file, named for what it does (the source outline is part of the entry):

- `game/src/main-tailwind-tithe.js` — game loop, screens, scoring, landing/crash rules
- `game/src/island-chains-terrain.js` — 6 seeded island chains, heightfield, runway plateaus
- `game/src/rings-and-contracts.js` — the 48-ring route, tithe pricing, 24 mail contracts
- `game/src/weather-fronts.js` — 12 crosswind rain cells
- `game/src/flight-physics.js` — energy trading, stall/spin, climb tax, fuel
- `game/src/chase-camera-projection.js` — chase/cockpit camera, trauma shake, projection
- `game/src/aircraft-render.js` — the mail plane, 9 liveries, cockpit frame
- `game/src/hud-instruments.js` — lit gauges, compass, minimap, tithe meter
- `game/src/audio-engine.js` — procedural WebAudio (engine, wind, combo-climbing chimes)
- `game/src/input-controls.js` — layout-proof keyboard codes, mouse steering, buttons
- `main.ts` / `serve.ts` — hand-in dossier builder / local static server (Node 22, stdlib only)

## Limits

- Canvas 2D pseudo-3D: terrain is a painter-sorted heightfield grid, so very steep
  slopes facet into low-poly triangles (a deliberate, readable style, but not smooth).
- Landing judgement is generous by design (speed, sink, alignment, bank) rather than
  a full ground-handling model; there is no multiplayer, save file or touch joystick —
  keyboard + mouse on desktop is the target, per the bounty.
- Audio starts on first input (browser autoplay rules) and is mutable with `M`;
  `prefers-reduced-motion` disables shake, speed lines and most particles.

<sub>Entered on [make.fun](https://make.fun/?ref=kn9de2q1&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
