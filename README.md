# citation-widget
NERC EDS Citation API Widget

A lightweight, framework-free **Web Component** for displaying DOI citations.  

Utilises the [British Oceanographic Data Centre](https://www.bodc.ac.uk/) [`eds-citation`](https://www.bodc.ac.uk/eds-citation/docs) API, and optionally the [DataCite REST API](https://support.datacite.org/docs/api) for usage metrics. See [Data sources and licensing](#data-sources-and-licensing).

Built with **TypeScript** and **Vite**, packaged as ES and UMD bundles for easy integration.

---

## Features
- ✅ Vanilla Web Component (no frameworks)
- ✅ Citation **count** by default — lightweight enough to drop many on a single listing page
- ✅ Optional full **citation list** via the `show-list` attribute, for record pages
- ✅ Optional **DataCite** enrichment via the `datacite` attribute — view and download counts
- ✅ **Framework-friendly**: a reactive `doi` attribute — bind it from a template and the widget re-fetches when it changes
- ✅ Loading state and graceful error handling (neutral messages, retry, timeout; see [Errors and states](#errors-and-states))


## Development Setup

### 1. Install dependencies
```bash
pnpm install
```

### 2. Start local dev server
```
pnpm run start
```

This runs Vite's dev server at http://localhost:5173

Edit `src/doi-citations.ts` and see changes live.

### 3. Build for production
```
pnpm run build
```

Outputs compiled files to dist/:

- `doi-citations.es.js` (ES module)
- `doi-citations.umd.js` (UMD for &lt;script&gt; tags)

## Usage

The component is registered as the custom element `<doi-citations>`. Pass the
DOI in the `doi` attribute (preferred) or as the element's text content. It
must match the standard DOI form (`10.<registrant>/<suffix>`); a leading
`doi:` or `https://doi.org/` is stripped first. Anything else renders a
validation error. If both are given, the `doi` attribute wins.

First load the component, either as an ES module in development or as the
built UMD bundle in production:

```html
<!-- Development (Vite) -->
<script type="module" src="/src/doi-citations.ts"></script>

<!-- Production (UMD bundle) -->
<script src="dist/doi-citations.umd.js"></script>
```

### Count only (default)

The default renders just the citation count. It makes a single request to the
API's `/count` endpoint, so it is cheap to place many widgets on one page —
for example next to each record in a catalogue listing:

```html
<doi-citations doi="10.5285/bad1514f-119e-44a4-8e1e-442735bb9797"></doi-citations>

<!-- Equivalent, using text content -->
<doi-citations>10.5285/bad1514f-119e-44a4-8e1e-442735bb9797</doi-citations>
```

### Full citation list (`show-list`)

Add the `show-list` attribute to also render the list of citing works. This
fetches the richer `/doi/{doi}` endpoint (paginated automatically) and shows
the count as a heading followed by each citation, linked to its DOI — suited
to a single record page:

```html
<doi-citations show-list doi="10.5285/bad1514f-119e-44a4-8e1e-442735bb9797"></doi-citations>
```

### DataCite enrichment (`datacite`)

Add the `datacite` attribute to also query [DataCite](https://datacite.org/)
for the same DOI and show **view** and **download** counts, which the EDS API
does not expose. The DataCite request runs in parallel with the EDS request
and is a secondary source: if it fails, the widget still renders the EDS result
without metrics.

```html
<doi-citations show-list datacite doi="10.5285/bad1514f-119e-44a4-8e1e-442735bb9797"></doi-citations>
```

`datacite` can be combined with either mode (count-only or `show-list`).

**`datacite` never changes the citation count.** The count always comes from
EDS, the only source that returns the citing works, so in `show-list` mode the
heading always agrees with the list beneath it. A widget with `datacite` shows
the same count as one without it, so the two can be mixed freely across a site
(for example plain counts on a listing page, `show-list datacite` on the record
page). EDS already harvests DataCite citation events, so DataCite's own
`citationCount` is not requested.

> Earlier versions (≤ 1.4.x) showed the larger of the EDS and DataCite counts,
> which could make the heading disagree with the list. That reconciliation has
> been removed.

### Using it from a framework or template (`doi` attribute)

Every attribute is observed. Changing `doi`, `show-list`, `datacite`,
`page-size`, `api-base` or `datacite-base` re-renders the widget, so a
template engine can simply bind the attribute:

```html
<!-- AngularJS / GeoNetwork record view -->
<doi-citations show-list datacite doi="{{mdView.current.record.doi}}"></doi-citations>

<!-- Vue -->
<doi-citations show-list :doi="record.doi"></doi-citations>
```

Behaviour that matters when the value is bound:

- **Unresolved placeholders wait.** A value that still contains a template
  placeholder (`{{…}}` or `${…}`) shows the loading state and makes no request
  until it is interpolated, rather than flashing "Invalid DOI".
- **Bursts coalesce.** Several attribute changes in the same tick (e.g. one
  AngularJS digest) produce a single fetch.
- **Superseded requests are cancelled.** If the DOI changes while a request is
  in flight, that request is aborted and its response is never rendered.
- **No redundant fetches.** Re-setting the same value, or moving the element
  within the DOM, does not re-fetch.
- **Empty means no DOI.** An empty `doi=""` renders "No DOI provided". If the
  DOI can be missing, guard the element (`ng-if`, `v-if`) rather than binding
  an empty string.
- Text content is read when the widget loads but is **not** observed; use the
  `doi` attribute when the value can change.

### Attributes

| Attribute       | Type    | Default                                | Description                                                                       |
|-----------------|---------|----------------------------------------|-----------------------------------------------------------------------------------|
| `doi`           | string  | element text content                   | The DOI to look up. Bare, `doi:`-prefixed or `https://doi.org/` form. Observed.   |
| `show-list`     | boolean | absent                                 | When present, also fetch and render the full list of citing works.                |
| `datacite`      | boolean | absent                                 | When present, also show DataCite view/download counts. Does not affect the count. |
| `page-size`     | integer | `100`                                  | Page size used when fetching the list (list mode only).                           |
| `api-base`      | string  | `https://www.bodc.ac.uk/eds-citation`  | Override the EDS API base URL (useful for testing or staging).                    |
| `datacite-base` | string  | `https://api.datacite.org`             | Override the DataCite API base URL.                                               |
| `timeout`       | integer | `20000`                                | Milliseconds to wait for the EDS API before showing "unavailable".                |

All attributes except `timeout` are observed: changing any of them re-renders the widget.

### Errors and states

The widget never shows a raw error to visitors:

| Situation | What the visitor sees |
|-----------|-----------------------|
| DOI has no citation record (EDS returns 404) | `0 citations`: not an error |
| No DOI, or not a valid DOI | A short neutral message, e.g. `Not a valid DOI: 123-ABC` |
| Network failure, response blocked by CORS, HTTP error, or no answer within `timeout` | `Citation information is currently unavailable.` with a **Try again** button |
| A later page of the citation list fails | The citations already loaded, with `Showing the first N of M citations.` |

The technical reason goes to the browser console (`console.warn`, prefixed `[doi-citations]`)
and to a `citations-error` event, which bubbles out of the widget:

```js
document.addEventListener('citations-error', (e) => {
  // e.detail = { doi, kind: 'invalid' | 'unavailable', reason }
  console.log(e.detail);
});
```

The widget also reflects its state as an attribute: `state="loading"`, `"ready"` or `"error"`.
To show nothing at all rather than a message when citations can't be shown:

```css
doi-citations[state="error"] { display: none; }
```

> **CORS on error responses.** If the citation API sends `Access-Control-Allow-Origin` on
> successful responses but not on 404s, browsers hide the 404 from the page, so a DOI with
> no citations shows as "unavailable" instead of `0 citations`. The fix is server-side
> (in nginx, `add_header Access-Control-Allow-Origin * always;`), or serve the API from the
> same origin as the page and point `api-base` at it.

### Citing works without a DOI

Some citing works (policy documents, web pages) are identified by a URL rather than a DOI,
and upstream harvesters can fill missing fields with placeholders such as `not a doi`.
The widget ignores those placeholders: it shows the title (or, failing that, the URL), and
links to the URL.

## Data sources and licensing

The widget calls the following APIs directly from the visitor's browser. It
does not cache, store or redistribute their responses; it displays them.

### NERC EDS Citation API (BODC)

- **Documentation:** <https://www.bodc.ac.uk/eds-citation/docs>
  (OpenAPI: <https://www.bodc.ac.uk/eds-citation/openapi.json>)
- **Licence:** *none published.* Neither the documentation nor the OpenAPI
  `info` block (no `license` or `termsOfService`) states terms for the API or
  its data.
- **Working assumption (unconfirmed):** use is covered by the
  [NERC EDS terms and conditions](https://eds.ukri.org/terms), and the citation
  metadata is reusable under the
  [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
  - Caveat: the EDS terms do not mention the OGL or APIs. They restrict
    reproduction of website content "without the prior written permission of
    UKRI" except for "academic, personal or other non-commercial purposes".
  - If OGL v3 does apply, it requires attribution, e.g. *"Contains public
    sector information licensed under the Open Government Licence v3.0"*
    alongside the source (NERC EDS).
  - **Action:** get written confirmation of the API's licence from BODC/EDS.

### DataCite REST API (only with `datacite`)

- **Documentation:** <https://support.datacite.org/docs/api>
- **Licence:** DataCite metadata is dedicated to the public domain under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). DataCite
  "does not impose any conditions on access to and use of" it, but *requests*
  attribution to DataCite as the source. There is no legal attribution
  obligation. See the
  [DataCite Data File Use Policy](https://support.datacite.org/docs/datacite-data-file-use-policy).
  - The [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) notice on
    support.datacite.org covers DataCite's **documentation**, not the metadata
    returned by the API.
  - The widget gives the requested attribution with a "Usage data from
    DataCite" tooltip on the metrics line.

## Scripts

- `pnpm run start` → Start dev server
- `pnpm run build` → Build ES + UMD bundles
- `pnpm test` → Run the Playwright tests (both APIs are mocked)

## License

MIT