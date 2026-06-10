# citation-widget
NERC EDS Citation API Widget

A lightweight, framework-free **Web Component** for displaying DOI citations.  

Utilises the [British Oceanographic Data Centre](https://www.bodc.ac.uk/) [`eds-citation`](https://www.bodc.ac.uk/eds-citation/docs) API.

Built with **TypeScript** and **Vite**, packaged as ES and UMD bundles for easy integration.

---

## Features
- ✅ Vanilla Web Component (no frameworks)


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

### Development (Vite)
```html
<script type="module" src="/src/doi-citations.ts"></script>
<doi-citations>10.5285/bad1514f-119e-44a4-8e1e-442735bb9797</doi-citations>
```

### Production (UMD bundle)
```html
<script src="dist/doi-citations.umd.js"></script>
<doi-citations>10.5285/bad1514f-119e-44a4-8e1e-442735bb9797</doi-citations>
```

## Scripts

- `pnpm run start` → Start dev server
- `pnpm run build` → Build ES + UMD bundles

## License

MIT