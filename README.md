# Faisalabad Drive

A 3D open-world driving game set in **Faisalabad, Pakistan**, built from real
**OpenStreetMap** roads and buildings. Drive from Ghanta Ghar with a chase
camera — car on the road, buildings on both sides, steering turns the car.

This is the foundation of a realistic 3D open-world Faisalabad driving
simulator, structured for continuous development.

## ▶ Play

**https://insightreveal.github.io/faisalabad-drive/**

Best on desktop Chrome or Edge. Internet is required for live map data.

## Controls

| Key | Action |
| --- | --- |
| `W` / `↑` | Accelerate |
| `S` / `↓` | Brake / reverse |
| `A` `D` / `←` `→` | Steer |
| `Space` | Handbrake / drift |
| `R` | Reset to Ghanta Ghar |
| `C` | Camera: chase / close / hood |
| `Esc` | Pause / resume |
| Mouse drag / scroll | Rotate map / zoom |
| Touch buttons | Drive on mobile |

## What's in the project

| Path | What it is |
| --- | --- |
| `index.html` + `src/main.js` + `src/style.css` | **Main 3D game** — Three.js chase-camera driving on real OSM roads/buildings streamed from the OSM API, minimap, day lighting and shadows |
| `src/city-data.js` | OSM XML parser + projection + road graph + nearest-road logic (unit-tested) |
| `src/vehicles.js` | Named vehicle fleet with real proportions: Mehran, Alto, Cultus, Swift, Wagon R, Honda City, Corolla Grande, Mercedes E-Class, BMW 5/M5, Audi A6, Range Rover Sport, Fortuner, Land Cruiser V8, Prado, Hilux Revo, Civic EK, Lancer Evolution IX, rickshaw and bus — player garage selection + traffic fleet |
| `src/life.js` | Living city: traffic (cars/rickshaws/vans on the real road graph, left-hand traffic), pedestrians on sidewalks, traffic signals at major intersections |
| `src/physics.js` | Vehicle physics (engine taper, drag, brake/reverse, handbrake drift, speed-sensitive steering) and building collision against real OSM footprints — pure functions, unit-tested |
| `tests/physics.test.mjs` | Physics + collision tests — run with `node tests/physics.test.mjs` |
| `prototypes/three-openworld/` + `src/three-openworld/` | Experimental Three.js renderer — loads real OSM roads and building footprints via the Overpass API and extrudes them in 3D |
| `docs/ROADMAP.md` | Staged development roadmap and definition of done |
| `docs/BOUNDARY_VERIFICATION.md` | Checklist for verifying the official Municipal Corporation boundary before claiming full city coverage |
| `data/overpass_queries.txt` | Overpass API query templates for boundary, roads, buildings, POIs, parks and water |
| `LICENSE-NOTICE.txt` | Map data licence notice |

There is one main entry point (`index.html`, the 3D game). Earlier builds are
kept as clearly separated prototypes: `prototypes/three-openworld/` (first
Three.js/Overpass experiment) and `prototypes/maplibre-2d/` (legacy top-down
map build, replaced because the map rotated instead of the car).

## Run locally

```bash
git clone https://github.com/insightreveal/faisalabad-drive.git
cd faisalabad-drive
python -m http.server 8000
```

Then open `http://localhost:8000`. Use a local server rather than opening
`index.html` with `file://`, so module and map requests work correctly.

## Deployment

GitHub Pages serves the `main` branch root as a static site — no build step.
Pushing to `main` updates the live URL above.

## Map data and honest limitations

- Satellite ground imagery: Esri World Imagery. Map data is © OpenStreetMap contributors, available under the Open Database
  License (ODbL): https://www.openstreetmap.org/copyright — attribution is
  shown in-game and must remain visible.
- This is an early playable prototype, not a finished simulator: missions,
  interiors and a verified municipal boundary are future work (see
  `docs/ROADMAP.md`). Building collision is active against real mapped OSM
  footprints; unmapped buildings cannot collide. City data streams in
  ~2.3 km chunks from the OSM API as you drive.
- The Municipal Corporation boundary is **not yet verified**. Do not treat any
  OSM feature named "Faisalabad" as the legal MC boundary until the checks in
  `docs/BOUNDARY_VERIFICATION.md` are complete.
- 3D building detail and heights depend on what is mapped in OpenStreetMap;
  estimated heights are not surveyed models.
- Live tile/Overpass services can rate-limit or temporarily fail. For
  production scale, prepared regional datasets should replace live queries.

## Roadmap

1. **Authoritative map foundation** — verified MC boundary, normalized datasets
2. **Drivable city** — road-graph vehicle physics, collision, streamed tiles
3. **Open-world environment** — extruded buildings, landmarks, street detail
4. **Living city** — traffic AI, rickshaws/buses, pedestrians, weather
5. **Gameplay and release** — GPS missions, garages, saves, performance

Full detail: [`docs/ROADMAP.md`](docs/ROADMAP.md)

## Licence

Map data © OpenStreetMap contributors (ODbL). Check the licence of every 3D
model, texture, sound and other asset before bundling it. See
`LICENSE-NOTICE.txt`.
