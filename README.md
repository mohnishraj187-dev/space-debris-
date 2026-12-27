# Space Debris — Orbital Monitoring System

[Open the dashboard](https://space-debris-five.vercel.app/) to explore satellite and debris orbits and screen a selected object for close approaches over the next 24 hours. This is an educational prototype. Its predictions are unsuitable for flight operations.

## Where do the locations come from?

**CelesTrak supplies orbital elements. The browser calculates each position.** The dashboard receives no direct GPS, radar or onboard telemetry stream. Each two-line element set (TLE) describes an orbit at a reference time called its *epoch*. The inspector displays that epoch in UTC.

### Data sources

[api/orbits.py](api/orbits.py) requests [CelesTrak General Perturbations data](https://celestrak.org/NORAD/documentation/gp-data-formats.php) in TLE format.

| Feed | What the dashboard requests |
|---|---|
| Individual objects | NORAD IDs [25544 (ISS)](https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE), [20580 (Hubble)](https://celestrak.org/NORAD/elements/gp.php?CATNR=20580&FORMAT=TLE), [46984](https://celestrak.org/NORAD/elements/gp.php?CATNR=46984&FORMAT=TLE), [39084](https://celestrak.org/NORAD/elements/gp.php?CATNR=39084&FORMAT=TLE) [47291](https://celestrak.org/NORAD/elements/gp.php?CATNR=47291&FORMAT=TLE), 62394, 57175 and 60237 |
| [Weather satellites](https://celestrak.org/NORAD/elements/gp.php?GROUP=weather&FORMAT=TLE) | Up to 110 unique objects |
| [Iridium 33 debris](https://celestrak.org/NORAD/elements/gp.php?GROUP=iridium-33-debris&FORMAT=TLE) | Up to 110 individually cataloged fragments |

The backend deduplicates NORAD IDs. The browser checks that each record can produce finite states at load time and 24 hours later. Feed outages and rejected records reduce the catalog size. As a prototype filter the dashboard skips elements more than 14 days from load time and highlights age above 72 hours. Neither threshold guarantees accuracy. The dashboard covers a subset of orbiting objects.

### Trace one object from feed to globe

1. Open the [dashboard orbit API](https://space-debris-five.vercel.app/api/orbits) and search for `NORAD-25544`. The ISS record contains `tle1`, `tle2` and `retrieved_at` (Unix seconds). Retrieval time and element epoch can differ.
2. On page load, [index.html](index.html) passes the two lines to [Satellite.js](https://github.com/shashwatak/satellite-js). SGP4 predicts position in kilometres and velocity in km/s at the requested UTC time in the Earth-centred TEME frame.
3. Three.js scales the position for display. The marker updates as time advances. The path samples 72 minutes on either side of page load at 90-second intervals. Earth orientation follows Greenwich mean sidereal time using UTC as an approximation for UT1. The inspector updates geodetic latitude, longitude and height every second. The globe is spherical and omits polar motion. Lighting and clouds are illustrative.
4. Select the ISS to run [background screening](screen-worker.js). The [encounter calculation](encounter.js) compares unscaled state vectors at matching times, starts with 30-second intervals, subdivides near passes and high relative velocity changes, and refines bracketed minima. The selector ranks up to 50 results including repeat passes. A finite search can miss encounters. The result identifies the nearest predicted pass among successfully screened objects. A window boundary minimum may fall on the way to or from a closer encounter outside the search window.

**Freshness.** The browser requests elements on page load and checks again every six hours, including when a sleeping tab returns. An active inspector keeps its snapshot until closed. Failed catalog requests retry after 15 minutes. The backend caches a nonempty response in memory for up to two hours per running instance. The deployed endpoint also allows five minutes of HTTP caching. Reloading can reuse cached elements. Animation advances the prediction without downloading new observations.

## Automatic shared history

[Collect orbital history](https://github.com/mohnishraj187-dev/space-debris-/actions/workflows/collect-orbits.yml) runs on GitHub Actions at 00:17, 06:17, 12:17 and 18:17 UTC. It works with the dashboard closed. A maintainer can also use **Run workflow** on main. [GitHub scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) can be delayed or disabled after 60 days of public repository inactivity.

The [collector](tools/collect_orbits.py) fetches the public feeds and can supplement partial responses from the deployed public API. It checks IDs, checksums and epochs, preserves usable prior records on partial outages and fails without publishing on an empty feed. It writes [history.json](https://raw.githubusercontent.com/mohnishraj187-dev/space-debris-/tle-history/history.json) to the separate [tle-history branch](https://github.com/mohnishraj187-dev/space-debris-/tree/tle-history). Each current snapshot retains up to 64 unique epochs per object in a 45-day window. Earlier Git revisions remain public. Only public orbital records enter that branch.

**Processing Pipeline** shows the last shared collection time. The browser combines the archive with local history. Refreshing an unchanged TLE does not add an independent observation. Until both objects have six comparable residuals and full-rank covariance, a pass without a matching CDM still shows demo assumptions.

## Orbital elements and checks

Open **Inspect → Orbital elements & energy** for the instantaneous two-body elements derived from TEME position and velocity. Period, specific energy and apsis heights use a point-mass approximation. Apsis heights use a 6,371 km mean radius. Undefined circular or equatorial angles display as a dash. These osculating elements differ from the mean elements in a TLE.

The Processing Pipeline tab checks Satellite.js against Vallado verification case 00005 at +360 minutes using the [verification TLE](https://github.com/brandon-rhodes/python-sgp4/blob/master/sgp4/SGP4-VER.TLE) and [reference states](https://github.com/brandon-rhodes/python-sgp4/blob/master/sgp4/tcppver.out). A pass checks implementation agreement for this state only. It gives no estimate of tracking accuracy.

## Public spacecraft telemetry

Open **Orbital Health → Spacecraft telemetry** for the latest available engineering readings from [CroCube](https://dashboard.satnogs.org/d/t8z2xsIHz/crocube) (62394), [CubeBel-2](https://dashboard.satnogs.org/d/dnpcsk94k/cubebel-2) (57175) and [GRBBeta](https://dashboard.satnogs.org/d/VvLqAFjSz/grbbeta) (60237). **View orbital trend** selects the corresponding NORAD ID when orbital elements are available.

[api/telemetry.py](api/telemetry.py) uses fixed queries against the public SatNOGS dashboards. The visible tab checks about every 15 minutes. Each channel shows its own UTC reception time. The query looks back 30 days, highlights readings older than 24 hours and preserves available cached readings during outages. Receiver gaps do not imply a failed spacecraft. The readings are independent of the orbital index and propulsion assumptions. Mission telemetry limits, state of charge, remaining fuel and command availability cannot be established from these samples.

The cards compare currents only at identical reception timestamps. GRBBeta net battery power is estimated as the magnitude of net current in amperes times the corresponding voltage. CroCube reports power-unit flow. CubeBel-2 reports a single cell current without a verified charging direction. Charts retain the last sample per 15-minute UTC bucket (up to 48 buckets from 256 recent samples). Each chart has its own range. With at least eight previous buckets, the latest reading is highlighted if it differs from their median by more than both six median absolute deviations and a display threshold of 0.1 V, 25 mA or 3 °C. These are descriptive flags, not mission safety limits.

Data from [SatNOGS contributors](https://db.satnogs.org/about/), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Displayed data are selected, converted to engineering units using the linked dashboard mappings, and rounded. Adapted readings retain the same license.

## Orbital Health and disposal comparisons

Open **Orbital Health** to sort satellites by increasing orbital stability. Debris is excluded. Switch to **Synthetic examples** to explore the interface while history accumulates. The index measures variations in the mean semi-major axis derived from SGP4 mean motion. Battery status, fuel, mission intent, communications and attitude control cannot be inferred from these changes.

[Lifecycle calculations](lifecycle.js) require six distinct nonfuture epochs spanning at least three days, with the last no older than three days. Unknowns appear last. The trend is the median pairwise slope in km/day. Scatter is the median absolute residual in km around the line with that slope and median intercept. The index starts at 100 and subtracts up to 65 points for absolute trend (saturated at 0.5 km/day) and up to 35 for scatter (saturated at 1 km). A latest residual above both 0.5 km and six times the scatter is flagged separately. These are uncalibrated display choices. A controlled reboost can reduce the score.

Select a row to compare passive monitoring, external servicing, raising the orbit, lowering LEO perigee to 120 km, near-GEO retirement or the theoretical parabolic escape threshold. The rule-based guidance uses the orbit, history and **assumed** control state. Example mass, propellant, thrust and specific impulse reset when selecting another satellite. The simulator compares a coplanar circular orbit at the mean semi-major axis using vis-viva, half-ellipse time, the ideal rocket equation and constant thrust. It rejects eccentricity above 0.02. Lowering uses one impulse. Circular transfers use two. The illustrative retirement target is 350 km above a nominal 42,164 km GEO radius.

Apsidal coast time excludes atmospheric flight. The simulator does not predict orbital lifetime, landing sites, command timing, post-transfer conjunctions or regulatory compliance. Neither a trend nor an ideal fuel budget determines whether disposal is appropriate.

## Collision probability and examples

TLEs alone provide no position covariance. For an interior closest approach, the inspector accepts both objects’ TEME position covariance matrices at that time (m²) and the sum of their hard-body radii (m). [api/probability.py](api/probability.py) projects independent Gaussian errors onto the encounter plane and integrates over the collision disk. This approximation assumes a short encounter with nearly straight relative motion.

### Automatic uncertainty sources

Selecting a pass with an interior minimum starts a calculation. Check the source next to the percentage. **Demo and TLE-based percentages are conditional scenarios, unsuitable for operational decisions.** The review rank always refers to the SGP4 pass. Automatic mode in [uncertainty.js](uncertainty.js) uses these sources in order.

1. **Imported CDM.** Open *Collision probability → Import an authorized conjunction report*. The matching rule requires the same two NORAD numbers, in either order, and a TCA within 60 seconds. Verify that this is the intended event. A match uses the report's own geometry, both RTN position covariances rotated to a shared inertial frame, and its HBR when supplied. The inspector still shows the original SGP4 encounter separately. The file stays in tab memory. The app sends derived relative state, matrices and combined radius to its probability API. Import only reports you are authorized to process this way. No private CDM service is connected.
2. **Historical TLE estimate.** The inspector combines shared history and browser records, retaining up to 64 distinct epochs per object within a 45-day window. Additional checksummed 2LE/3LE history can be loaded for this tab under *Add historical TLEs*. The app propagates older records to each newer epoch, choosing the closest forecast horizon within 35% of the current element-to-TCA interval. It compares both positions in the newer radial, transverse and normal basis. For each object, at least six comparisons with positive-definite sample covariance are required. This covariance is mapped into TEME at TCA. Correlated element sets, maneuvers and shared bias can distort this estimate. Later TLEs are proxies, not independent observations.
3. **Demo assumptions.** With insufficient history, both objects receive independent isotropic 100 m standard deviations at TCA. These are illustrative choices. Identical page reloads cannot create new history.

The assumed combined radius is 10 m unless a matched CDM provides one. The 60-second match tolerance, sample minimum, history window and comparison tolerance are prototype choices. Manual matrix and propagation modes remain available. The KVN importer supports two-object CCSDS messages with numeric IDs, UTC TCA, common EME2000, TEME or GCRF states (km, km/s), six lower-triangular RTN position covariance entries per object (m²) and optional header HBR or COMMENT HBR (m). XML and mixed frames are unsupported.

### Propagating uncertainty to closest approach

In **Inspect → Collision probability**, choose **Propagate 1σ errors from scan start**. Supply the standard deviations of X, Y, Z (m) and VX, VY, VZ (m/s) for each object at the displayed scan start, plus a combined radius (m). Use the direct matrix option instead if you already have position covariances at closest approach.

[covariance.js](covariance.js) starts with independent Cartesian errors and propagates each object's 6×6 covariance using $P(t)=\Phi P_0\Phi^T$. It integrates the linearized point-mass gravity equations along each SGP4 trajectory with fourth-order Runge–Kutta steps of at most 10 seconds. The upper-left 3×3 blocks feed the encounter-plane calculation. The model omits process noise, initial correlations, drag uncertainty and higher-order gravity effects on errors. It approximates TEME as inertial over the scan. Results depend on user assumptions and are unsuitable for operational risk assessment.

[physics.js](physics.js) independently samples 100,000 Gaussian relative positions and counts how often the line along the relative velocity intersects the collision sphere. The 95% Wilson interval describes sampling uncertainty under the same physical assumptions. Zero hits cannot establish zero probability. Use the analytic integral for rare events.

The **Probability Lab** keeps two examples separate from the current catalog.

- **NASA CARA replay.** The [archived Hubble–Diamant R/B conjunction message](https://github.com/nasa/CARA_Analysis_Tools/blob/master/DataFiles/PcTestCaseCDMs/000020580_conj_000002017_20230613_001923_20230608_063715.cdm) gives states and covariances for 13 June 2023. The replay converts each local covariance into the shared EME2000 frame. The calculated probability of 1.86223 × 10⁻⁵ agrees with the published 1.862 × 10⁻⁵ at its reported precision.
- **Synthetic example.** A zero-miss encounter with a 10 m combined radius and 10 m combined standard deviation per axis gives approximately 0.393469. These assumptions apply only to the example.

The legacy sample CSV and demo ML score remain available through `/api/events` and `/api/analyze`. Neither supplies the main catalog, the 24-hour screen or the Gaussian probability calculation.

## 🚀 Quick Start (Windows)

Simply double-click or run `start_dashboard.bat` from the terminal:

```cmd
start_dashboard.bat
```

This batch script automatically:
1. Starts the Python HTTP server on port `8000` (`python app.py`).
2. Opens `http://127.0.0.1:8000` in your default web browser.

### Manual Command Line Launch
```bash
python app.py
```
Then open `http://127.0.0.1:8000` in your web browser.

---

## Tests

The Python backend uses the standard library. The browser needs internet access for orbital elements and JavaScript dependencies. Run the backend tests with Python 3 and the encounter tests with Node.js.

```bash
python3 -B -m unittest discover -s tests
node tests/encounter.test.js
node tests/covariance.test.js
node tests/physics.test.js
node tests/uncertainty.test.js
node tests/lifecycle.test.js
node tests/telemetry-view.test.js
```

## Experimental AI review priority

The inspector ranks the selected pass against [ESA Kelvins training reports](https://kelvins.esa.int/collision-avoidance-challenge/data/). The displayed percentile is a review aid. Only the encounter-plane calculation produces a collision percentage. Recommendations are rule-based. No score authorizes a maneuver or establishes safety.

We selected the latest report per event within 24 hours of closest approach and classified whether that report's log10 risk reached −6. This differs from [ESA’s advance forecasting task](https://kelvins.esa.int/collision-avoidance-challenge/scoring/). A class-balanced logistic regression uses log(1 + miss distance in metres), relative speed in km/s and hours to encounter. The model ranks 7,557 training events using percentile cutoffs. The UI labels the top 5% high priority and the next 20% elevated. These are display choices. Boundary minima and inputs outside the training ranges receive no score.

On a seeded stratified holdout of 1,888 events (21 positives), average precision was 0.1435 versus 0.1378 for ranking by distance alone. This modest gain on selected historical reports does not establish performance on live TLE predictions. No collision outcomes or operational action labels were used. The legacy synthetic model is separate.

Rebuild the model from the [ESA training ZIP](https://kelvins.esa.int/media/public/competitions/collision-avoidance-challenge/train_data.zip) with `python3 tools/train_priority.py /path/to/train_data.zip`. Only coefficients, cutoffs and summary statistics are stored in priority-model.js.

### Conjunction Risk

Select 6, 12, 24 or 48 hours and click **Scan all pairs**. A browser worker compares each unique NORAD pair once, including debris pairs, reusing SGP4 states on the 30-second grid. The dashboard shows up to 50 pairs by smallest predicted separation. CSV includes every successful pair's minimum and the scan window. Check the failure count for incomplete coverage. Cancel stops the worker. Catalog replacement clears old results.

A window-edge minimum can fall closer outside the scan. Sampling and propagation errors can hide encounters. Distance alone cannot establish collision probability or justify a maneuver.
