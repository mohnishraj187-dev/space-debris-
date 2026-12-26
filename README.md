# Space Debris — Orbital Monitoring System

[Open the dashboard](https://space-debris-five.vercel.app/) to explore satellite and debris orbits and screen a selected object for close approaches over the next 24 hours. This is an educational prototype. Its predictions are unsuitable for flight operations.

## Where do the locations come from?

**CelesTrak supplies orbital elements. The browser calculates each position.** The dashboard receives no direct GPS, radar or onboard telemetry stream. Each two-line element set (TLE) describes an orbit at a reference time called its *epoch*. The inspector displays that epoch in UTC.

### Data sources

[api/orbits.py](api/orbits.py) requests [CelesTrak General Perturbations data](https://celestrak.org/NORAD/documentation/gp-data-formats.php) in TLE format.

| Feed | What the dashboard requests |
|---|---|
| Individual objects | NORAD IDs [25544 (ISS)](https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE), [20580 (Hubble)](https://celestrak.org/NORAD/elements/gp.php?CATNR=20580&FORMAT=TLE), [46984](https://celestrak.org/NORAD/elements/gp.php?CATNR=46984&FORMAT=TLE), [39084](https://celestrak.org/NORAD/elements/gp.php?CATNR=39084&FORMAT=TLE) and [47291](https://celestrak.org/NORAD/elements/gp.php?CATNR=47291&FORMAT=TLE) |
| [Weather satellites](https://celestrak.org/NORAD/elements/gp.php?GROUP=weather&FORMAT=TLE) | Up to 110 unique objects |
| [Iridium 33 debris](https://celestrak.org/NORAD/elements/gp.php?GROUP=iridium-33-debris&FORMAT=TLE) | Up to 110 individually cataloged fragments |

The backend deduplicates NORAD IDs. The browser checks that each record can produce finite states at load time and 24 hours later. Feed outages and rejected records reduce the catalog size. The dashboard covers a subset of orbiting objects.

### Trace one object from feed to globe

1. Open the [dashboard orbit API](https://space-debris-five.vercel.app/api/orbits) and search for `NORAD-25544`. The ISS record contains `tle1`, `tle2` and `retrieved_at` (Unix seconds). Retrieval time and element epoch can differ.
2. On page load, [index.html](index.html) passes the two lines to [Satellite.js](https://github.com/shashwatak/satellite-js). SGP4 predicts position in kilometres and velocity in km/s at the requested UTC time in the Earth-centred TEME frame.
3. Three.js scales the position for display. The marker updates as time advances. The path samples 72 minutes on either side of page load at 90-second intervals. The Earth texture rotates for visual effect, so use the globe for orbital geometry rather than precise ground locations.
4. Select the ISS to run [background screening](screen-worker.js). The [encounter calculation](encounter.js) compares unscaled state vectors at matching times, samples every 30 seconds and refines candidate distance minima. The result identifies the nearest predicted pass among successfully screened objects. A window boundary minimum may fall on the way to or from a closer encounter outside the search window.

**Freshness.** The browser requests elements on page load. The backend caches a nonempty response in memory for up to two hours per running instance. The deployed endpoint also allows five minutes of HTTP caching. Reloading can reuse cached elements. Animation advances the prediction without downloading new observations.

## Collision probability and examples

TLEs alone provide no position covariance. For an interior closest approach, the inspector accepts both objects’ TEME position covariance matrices at that time (m²) and the sum of their hard-body radii (m). [api/probability.py](api/probability.py) projects independent Gaussian errors onto the encounter plane and integrates over the collision disk. This approximation assumes a short encounter with nearly straight relative motion.

### Propagating uncertainty to closest approach

In **Inspect → Collision probability**, choose **Propagate 1σ errors from scan start**. Supply the standard deviations of X, Y, Z (m) and VX, VY, VZ (m/s) for each object at the displayed scan start, plus a combined radius (m). Use the direct matrix option instead if you already have position covariances at closest approach.

[covariance.js](covariance.js) starts with independent Cartesian errors and propagates each object's 6×6 covariance using $P(t)=\Phi P_0\Phi^T$. It integrates the linearized point-mass gravity equations along each SGP4 trajectory with fourth-order Runge–Kutta steps of at most 10 seconds. The upper-left 3×3 blocks feed the encounter-plane calculation. The model omits process noise, initial correlations, drag uncertainty and higher-order gravity effects on errors. It approximates TEME as inertial over the scan. Results depend on user assumptions and are unsuitable for operational risk assessment.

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
```
