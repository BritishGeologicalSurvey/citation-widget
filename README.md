# citation-widget
NERC EDS Citation API Widget

A lightweight, framework-free **Web Component** for displaying DOI citations.  

Utilises the [British Oceanographic Data Centre](https://www.bodc.ac.uk/) [`eds-citations`](https://www.bodc.ac.uk/eds-citation/docs) API.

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

Edit src/doi-citation.js and see changes live.

### 3. Build for production
```
pnpm run build
```

Outputs compiled files to dist/:

- doi-citation.es.js (ES module)
- doi-citation.umd.js (UMD for &lt;script&gt; tags)

## Usage

### Development (Vite)
```html
<script type="module" src="/src/doi-citations.js"></script>
<doi-citation>123-ABC-789</doi-citation>
```

```html
<script src="dist/doi-citation.umd.jsi-citation">
<doi-citation>123-ABC-789</doi-citation>
```

## Scripts

- `pnpm run start` → Start dev server
- `pnpm run build` → Build ES + UMD bundles

## License

MIT

