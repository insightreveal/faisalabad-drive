# Faisalabad Drive — Development Roadmap

## Current playable foundation

The root `index.html` is the main 3D game: a Three.js chase-camera driving
experience built from real OpenStreetMap data streamed from the OSM API in
~2.3 km chunks. Roads are rendered as asphalt ribbons with lane markings,
buildings are extruded footprints with facades, and the car drives on the
road with buildings on both sides. It includes vehicle physics (engine
taper, drag, brake/reverse, handbrake drift, speed-sensitive steering),
building collision, off-road resistance, a heading-up minimap, three camera
modes, trees, streetlights and a Ghanta Ghar landmark.

Earlier prototypes are preserved separately and are not the main entry point:
`prototypes/three-openworld/` (first Three.js/Overpass experiment) and
`prototypes/maplibre-2d/` (legacy top-down map build — replaced after user
feedback that the map rotated instead of the car turning).

Neither build is a finished open-world driving game yet.

## Development resources in this repository

- `data/overpass_queries.txt` — Overpass query templates for
  administrative-boundary discovery, roads, buildings, points of interest,
  parks and water.
- `docs/BOUNDARY_VERIFICATION.md` — boundary verification checklist to prevent
  confusing Municipal Corporation limits with district or planning-area limits.
- This staged development plan.

## Roadmap / definition of done

### Stage 1 — authoritative map foundation
- Obtain and verify the official Municipal Corporation boundary polygon.
- Resolve and document OSM relation / administrative-level candidates.
- Extract and normalize roads, buildings, POIs, parks, water and land use.
- Save versioned local datasets and preserve OSM attribution.

### Stage 2 — drivable city
- Replace free camera/map scrolling with a vehicle controller that follows a road graph.
- Implement road snapping / lane following, acceleration, braking, reverse, steering, collision and suspension.
- Add a chase camera and cockpit camera.
- Add spatially streamed city tiles.

### Stage 3 — open-world environment
- Extrude real building footprints using mapped heights where available.
- Use licensed 3D assets for landmark buildings where accurate 3D models are unavailable.
- Add sidewalks, street furniture, streetlights, trees, road markings and signs.
- Use procedural fallback only when labelled as estimated.

### Stage 4 — living city
- Traffic AI that follows the road graph and obeys signals.
- Motorcycles, rickshaws, buses and trucks.
- Pedestrian navigation on sidewalks and crossings.
- Time-of-day and weather systems.

### Stage 5 — gameplay and release
- GPS destinations, missions, parking, fuel and garages.
- Vehicle selection and upgrades.
- Save game / settings.
- Performance profiling on target PC hardware.
- Browser deployment to one stable URL with continuous updates.

## Hosting

The project is a static site deployed with GitHub Pages from the `main` branch
of this repository. Every push to `main` updates the same stable URL:
https://insightreveal.github.io/faisalabad-drive/

## Legal / attribution

OpenStreetMap data © OpenStreetMap contributors, ODbL:
https://www.openstreetmap.org/copyright

Check the licence of every 3D model, texture, sound and other asset before
bundling it.
