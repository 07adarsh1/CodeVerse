# CodeVerse living city implementation report

This is a historical phase report. See the [checkpoint review](CHECKPOINT.md) for later fixes, verification and benchmark results.


## Result

Every selectable building still represents one repository file. Geometry is generated from deterministic file and folder metadata. Roads, street furniture, pedestrians, vehicles and boats are independent scenery and never contribute to repository analytics. The opening repository, **atlas/horizon**, is a synthetic demonstration.

[Previous sunset view](images/city/before.png) · [Updated sunset view](images/city/aerial-sunset.png) · [Walking along the avenue](images/city/walking.png) · [Aerial tour](images/city/tour.png)

| Local scene time | Aerial | Street |
| --- | --- | --- |
| 07:07 | [Sunrise](images/city/aerial-sunrise.png) | [Sunrise](images/city/street-sunrise.png) |
| 12:30 | [Day](images/city/aerial-day.png) | [Day](images/city/street-day.png) |
| 18:30 | [Sunset](images/city/aerial-sunset.png) | [Sunset](images/city/street-sunset.png) |
| 00:00 | [Night](images/city/aerial-night.png) | [Night](images/city/street-night.png) |

These are Chrome screenshots of the live renderer at 1440 × 900. The comparison uses the existing preview captured before this upgrade. The previous build did not have a walking camera.

## Implementation and file guide

| Files in `src/` | Changes and decisions |
| --- | --- |
| `model.ts`, `architecture.ts` | The height curve gives smaller files a lower profile while keeping height monotonic with bytes. Seeded language, path and height determine 11 profiles. They include framed offices, cylindrical drums, stepped blocks, curtain-wall towers, garden terraces, fluted towers, apartments, paired courtyard wings, low galleries, retail podiums and spires. Each pickable section carries the original file reference. |
| `urban.ts`, `streets.ts` | Shared street and river coordinates connect the block grid, paving, crosswalks, bridge decks, park paths and map. Reduced woodland, waterfront steps, bus shelters, benches, lane markings, signals, signs and parking bays leave space for movement. |
| `City.tsx`, `materials.ts`, `Atmosphere.tsx` | Lower and smoother terrain, atmospheric perspective, animated clouds, sun-dependent lighting, procedural glass, tiled pavement and animated planar reflections. Shared geometries, spatial batches, culling, lower-detail distant meshes and adaptive resolution reduce rendering cost. Shadow and reflection resolutions follow the selected preset. |
| `mobility.ts` | Clockwise circuits around one or two blocks reserve each side of the roadway. Smooth tangent turns, following gaps, braking, amber and all-red phases manage intersections. The time schedule varies demand independently from the physical simulation clock. |
| `walkers.ts` | Pedestrians follow reserved paths with local spacing checks. Their activities include crossings, office visits, sitting, waterfront walks and plaza stops. Entering a building hides the agent until its return trip. |
| `Life.tsx` | Cars, SUVs, taxis, buses, vans, boats and articulated people share reusable instance buffers. The simulation runs outside React, advancing at 20 or 40 fixed steps per second. Off-screen entities retain simulation state while visual detail depends on proximity. Draw resources are released when a city is replaced. |
| `navigation.ts`, `World.tsx` | A spatial index of generated solids supports walking and drone collision checks. Ground queries handle road elevations, river boundaries, bridge slopes and plaza steps. The tour interpolates between district landmarks. |
| `App.tsx`, `state.ts`, `Overview.tsx`, `style.css` | Walk and Drone have drag look, WASD and touch movement. F opens a nearby file. Settings control movement speed, sensitivity, population, boats, foliage, shadows, reflections, rain and graphics quality. The map shows the camera heading and focus. District labels fade based on distance, bounds and overlap. |

The GitHub client and source inspector were left intact. The root README now links to this report and describes the controls. Added verification files are `tests/unit/city.mjs`, `tests/browser/explore.js`, `tests/performance/views.js` and `tests/performance/benchmark.js`.

## Measurements

The table compares the original production bundle with the upgraded production bundle. Each pair is **before → after**. [Baseline JSON](benchmarks/before.json) · [Final JSON](benchmarks/after.json)

| Files | FPS | Frame time, ms | Draw calls/frame | Triangles/frame | JS heap, MiB | Import, ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 32 | 67.87 → 121.15 | 14.73 → 8.25 | 62 → 66 | 1,566,250 → 364,666 | 56 → 47 | 547 → 512 |
| 576 | 32.73 → 56.43 | 30.55 → 17.72 | 62 → 66 | 5,310,230 → 2,298,878 | 62 → 55 | 536 → 527 |
| 2,400 | 29.15 → 38.14 | 34.30 → 26.22 | 537 → 225 | 6,680,642 → 4,365,802 | 93 → 87 | 729 → 634 |

**Startup cost increased.** The first frame containing WebGL draw calls for the initial demo took 3,261 ms before and 3,422 ms after. The four extra calls per frame on smaller cities accompany a substantial reduction in triangles. On the large fixture, wider batching regions reduced redundant draw submissions. The renderer remains a large lazy-loaded chunk, approximately 1,012 kB minified and 275 kB gzip. Vite reports its size advisory.

### Conditions and interpretation

- Windows, Intel Core i7-12650H, approximately 15.6 GiB system memory. Chrome 159.0.8154.108 reported **ANGLE Intel UHD Graphics, Direct3D 11**. The laptop also has an RTX 3050, which was not the reported renderer.
- Local Vite production preview, headless Chrome at 1024 × 720, scale factor 1, High quality, default sunset camera. Three synthetic GitHub REST fixtures with the same seeded file paths and sizes were loaded in order. Public network latency is excluded. Imported files exercise the same layout and rendering path as live imports.
- Import measures wall time from initiating the dialog action until two animation callbacks after it closes. A three-second settling interval precedes 25 sampled render callbacks, giving 24 intervals. WebGL draw wrappers count submissions, including instanced triangles, shadows and reflections. Heap is a single browser JS heap sample, excluding GPU allocations.
- This is one short run per version. Results vary with scheduling, camera placement, thermals and garbage collection. The runs compare the full experiences, including changed geometry and active simulation. No claim is made about sustained frame rates, physical phones or 6,000-file stress conditions.

## Verification

All nine Node tests passed. They include deterministic layout, input validation, API error handling, source commit pinning, import resolution, facade ownership, route clearance, time-of-day activity and a 110-second peak-demand overlap test on the small fixture. The latter uses oriented vehicle footprints and approximate pedestrian bounds. A separate 67.5-second local run on the demo also observed zero vehicle-to-vehicle and vehicle-to-pedestrian overlaps.

TypeScript, ESLint and Vite production build passed. The existing browser smoke suite passed with live GitHub access, including importing `octocat/Hello-World`, inspecting its README, direct building selection, demo search and import navigation. The extra browser checks passed for walking after touching the clock, mouse look, entering a building, Drone and Tour movement, all quality options, effect switches and mobile navigation width.

Visual checks prompted corrections to a route that clipped a facade on curved blocks, bridge ground collision, pedestrian clearance at red lights, keyboard focus after time adjustment, the vehicle silhouette, street contact shadows and overly sharp horizon bands.

### Reproduction with installed Chrome

Run from the project root using PowerShell after `npm ci`.

```powershell
npm test
npm run typecheck
npm run lint
npm run build
$env:CHROME_CHANNEL = "chrome"
$env:LIVE_GITHUB = "1"
npm run smoke
node tests/browser/explore.js
node tests/performance/views.js
node tests/performance/benchmark.js repeat
```

The last two scripts write captures under `test-results/views/` and create `test-results/benchmarks/repeat.json`. The saved baseline came from the earlier production build. Running the benchmark against the current build measures the current version only.

## Assets and licenses

All new city meshes, vehicles, characters, props, procedural surface patterns and animations were authored in code for this project. No third-party 3D models, photographs, texture packs, motion clips or HDR environments were added. The supplied reference was used for visual direction. Project code is covered by the root MIT license.

- Inter, bundled through Fontsource, uses the [SIL Open Font License 1.1](../licenses/Inter-LICENSE.txt).
- Lucide icons use the [ISC license and included MIT notices for Feather-derived artwork](../licenses/Lucide-LICENSE.txt).
- The existing GitHub mark identifies GitHub and remains its owner's trademark. Imported repository contents retain their respective licenses.

## Remaining limitations

- Traffic follows a finite set of one- and two-block circuits. The bridges are pedestrian routes. There is no arbitrary citywide routing or physical crash solver. Parked cars are stationary. Population changes can activate or retire actors in view. Collision checks cover sampled scenarios and cannot guarantee every generated layout.
- People are original, simplified articulated figures. They have short activity paths, approximate obstacle avoidance and scripted entry at doors. Buildings have no modeled interiors. Some foreground details, including signs, are intentionally simplified.
- Camera collision uses conservative bounds and a walkable surface map. Thin details, moving actors, fly-through transitions and terrain outside the city have incomplete collision coverage. The minimap clamps off-map camera positions to the map edge.
- Facade reflections and ambient occlusion use a coarse height field. Water uses a planar reflected camera. Atmospheric lighting is procedural. The daylight schedule is artistic and independent of latitude or date.
- The city caps active routes and pedestrian sites on larger trees. Auto quality steps down under sustained slow frames. Selecting a manual preset overrides it. Full performance at the importer limit remains unverified.
