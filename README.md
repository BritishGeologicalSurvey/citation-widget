# citation-widget
NERC EDS Citation API Widget

A lightweight, framework-free **Web Component** for displaying DOI citations.  

Utilises the [British Oceanographic Data Centre](https://www.bodc.ac.uk/) [`eds-citation`](https://www.bodc.ac.uk/eds-citation/docs) API.

Built with **TypeScript** and **Vite**, packaged as ES and UMD bundles for easy integration.

---

## Features
- ✅ Vanilla Web Component (no frameworks)
- ✅ Citation **count** by default — lightweight enough to drop many on a single listing page
- ✅ Optional full **citation list** via the `show-list` attribute, for record pages
- ✅ Optional **DataCite** enrichment via the `datacite` attribute — view/download counts plus citation-count reconciliation
- ✅ Loading state and graceful error handling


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

The component is registered as the custom element `<doi-citations>`. Pass a
valid DOI as its text content — it must match the standard DOI form
(`10.<registrant>/<suffix>`), otherwise the widget renders a validation error.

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
<doi-citations>10.5285/bad1514f-119e-44a4-8e1e-442735bb9797</doi-citations>
```

### Full citation list (`show-list`)

Add the `show-list` attribute to also render the list of citing works. This
fetches the richer `/doi/{doi}` endpoint (paginated automatically) and shows
the count as a heading followed by each citation, linked to its DOI — suited
to a single record page:

```html
<doi-citations show-list>10.5285/bad1514f-119e-44a4-8e1e-442735bb9797</doi-citations>
```

### DataCite enrichment (`datacite`)

Add the `datacite` attribute to also query [DataCite](https://datacite.org/)
for the same DOI. This adds two things the EDS API does not expose — **view**
and **download** counts — and reconciles the citation count: where the EDS and
DataCite figures differ, the larger of the two is shown. The DataCite request
runs in parallel with the EDS request and is treated as a secondary source, so
if it is unavailable the widget still renders the EDS result without metrics.

```html
<doi-citations show-list datacite>10.5285/bad1514f-119e-44a4-8e1e-442735bb9797</doi-citations>
```

`datacite` can be combined with either mode (count-only or `show-list`).

> **Be consistent across your site.** Because `datacite` mode shows the greater
> of the EDS and DataCite citation counts, a widget *with* `datacite` may report
> a higher count than a plain `<doi-citations>` for the same DOI. To avoid
> showing two different numbers for the same dataset on different pages (for
> example a catalogue listing vs. a record page), either use `datacite` on
> **all** widgets across your site or on **none** of them — don't mix the two.

### Attributes

| Attribute       | Type    | Default                                | Description                                                                       |
|-----------------|---------|----------------------------------------|-----------------------------------------------------------------------------------|
| `show-list`     | boolean | absent                                 | When present, also fetch and render the full list of citing works.                |
| `datacite`      | boolean | absent                                 | When present, also query DataCite for view/download counts and reconcile the count. |
| `page-size`     | integer | `100`                                  | Page size used when fetching the list (list mode only).                           |
| `api-base`      | string  | `https://www.bodc.ac.uk/eds-citation`  | Override the EDS API base URL (useful for testing or staging).                    |
| `datacite-base` | string  | `https://api.datacite.org`             | Override the DataCite API base URL.                                               |

## Scripts

- `pnpm run start` → Start dev server
- `pnpm run build` → Build ES + UMD bundles

## License

MIT