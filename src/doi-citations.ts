/**
 * <doi-citations> — a framework-free Web Component for the NERC EDS Citation API.
 *
 * Usage:
 *   Count only (default — cheap, ideal for catalogue listing pages):
 *     <doi-citations doi="10.5285/<uuid>"></doi-citations>
 *     <doi-citations>10.5285/<uuid></doi-citations>        (text content also works)
 *
 *   Full citation list (opt in — ideal for a single record page):
 *     <doi-citations show-list doi="10.5285/<uuid>"></doi-citations>
 *
 * Attributes (all observed — changing any of them re-renders the widget):
 *   doi            string   -> the DOI to look up. Takes precedence over text
 *                              content. Accepts a bare DOI, "doi:10.…" or a
 *                              https://doi.org/10.… URL. An unresolved template
 *                              placeholder such as "{{…}}" is treated as "not
 *                              ready yet" and shows the loading state.
 *   show-list      present  -> also fetch and render the list of citing works
 *   page-size      integer  -> page size used when fetching the list (default 100)
 *   api-base       string   -> override the EDS API base URL
 *   datacite       present  -> also query DataCite for view/download counts.
 *                              Never changes the citation count, which always
 *                              comes from EDS so the heading matches the list.
 *   datacite-base  string   -> override the DataCite API base URL
 *
 * Data sources:
 *   EDS Citation API  https://www.bodc.ac.uk/eds-citation/docs
 *   DataCite REST API https://support.datacite.org/docs/api
 *   See README.md ("Data sources and licensing") for terms of use.
 */

interface CitationPublication {
  doi: string;
  type: string;
  title: string;
  citationText: string;
  doiUrl: string;
  date: string;
  year: number | null;
  pubPublisher: string;
}

interface ApiCitation {
  publication: CitationPublication;
  centrePublicationRelationship: string;
  citationSource: string;
}

interface CitationMetadata {
  totalCitations: number;
  currentPage: number;
  pages: number;
  prev: string | null;
  next: string | null;
}

interface PagedCitations {
  metadata: CitationMetadata;
  data: ApiCitation[];
}

// Subset of DataCite's /dois/{id} response attributes that we consume.
// DataCite's citationCount is deliberately not used: EDS already harvests
// DataCite citations, and EDS is the only source that returns the citing
// works, so EDS is the single source of truth for the citation count.
interface UsageMetrics {
  views: number | null;
  downloads: number | null;
}

const DOI_PATTERN = /^10\.\d{4,9}\/[-._;()/:A-Z0-9]+$/i;
const DEFAULT_API_BASE = 'https://www.bodc.ac.uk/eds-citation';
const DEFAULT_DATACITE_BASE = 'https://api.datacite.org';
const DEFAULT_PAGE_SIZE = 100;
// Safety cap so a pathological record can never spin forever fetching pages.
const MAX_PAGES = 50;
// Prefixes stripped from the doi attribute / text content before validation.
const DOI_PREFIX = /^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)/i;
// An attribute bound by a template engine before it has been interpolated,
// e.g. AngularJS / GeoNetwork "{{md.doi}}". Treated as "not ready yet".
const UNRESOLVED_TEMPLATE = /\{\{.*\}\}|\$\{.*\}/;

const OBSERVED_ATTRIBUTES = [
  'doi',
  'show-list',
  'datacite',
  'page-size',
  'api-base',
  'datacite-base',
] as const;

const STYLES = `
  :host {
    display: block;
    font-family: sans-serif;
    padding: 10px;
    border: 1px solid #ccc;
    background: #f9f9f9;
  }
  :host([hidden]) { display: none; }
  .count { font-weight: 700; }
  .heading { margin: 0 0 0.5em; font-size: 1rem; }
  .metrics { color: #555; font-size: 0.85rem; margin: 0.25em 0 0; }
  .loading { color: #555; font-style: italic; }
  .empty { color: #555; }
  ol.citations { margin: 0.5em 0 0; padding-left: 1.25em; }
  ol.citations li { margin-bottom: 0.6em; line-height: 1.35; }
  ol.citations a { color: #1a5276; text-decoration: none; }
  ol.citations a:hover { text-decoration: underline; }
  .meta { display: block; color: #666; font-size: 0.8rem; margin-top: 0.15em; }
  .truncated { color: #666; font-size: 0.85rem; margin-top: 0.5em; }
  .error { color: #7a1f1f; }
  :host(.error-state) { background: #f9a1a1; }
`;

class DoiCitations extends HTMLElement {
  static get observedAttributes(): readonly string[] {
    return OBSERVED_ATTRIBUTES;
  }

  // Controller for the request currently in flight, and the configuration
  // ("key") it is loading. Used to drop superseded responses.
  private inflight: AbortController | null = null;
  private inflightKey: string | null = null;
  // Key of the configuration currently rendered; lets a DOM move or a no-op
  // attribute write skip a redundant re-fetch.
  private renderedKey: string | null = null;
  private loadQueued = false;
  private waitingForParse = false;

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    this.scheduleLoad();
  }

  disconnectedCallback(): void {
    this.cancelInflight();
  }

  attributeChangedCallback(_name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue) return;
    // Attribute callbacks also fire for the initial attributes before the
    // element is connected; connectedCallback handles that first load.
    if (this.isConnected) this.scheduleLoad();
  }

  // Coalesce bursts of attribute changes (a framework setting doi, show-list
  // and datacite in one digest) into a single load on the next microtask.
  private scheduleLoad(): void {
    if (this.loadQueued) return;
    this.loadQueued = true;
    queueMicrotask(() => {
      this.loadQueued = false;
      if (!this.isConnected) return;
      // If an in-head/synchronous script upgrades this element during parsing,
      // its child text (the DOI) may not exist yet. Wait for parsing to finish
      // before reading it. Not needed when the DOI comes from the attribute.
      if (!this.hasAttribute('doi') && this.ownerDocument.readyState === 'loading') {
        if (!this.waitingForParse) {
          this.waitingForParse = true;
          this.ownerDocument.addEventListener(
            'DOMContentLoaded',
            () => {
              this.waitingForParse = false;
              this.scheduleLoad();
            },
            { once: true },
          );
        }
        return;
      }
      void this.load();
    });
  }

  private cancelInflight(): void {
    this.inflight?.abort();
    this.inflight = null;
    this.inflightKey = null;
  }

  // The DOI from the doi attribute (preferred) or the element's text content,
  // with any doi: / doi.org URL prefix removed.
  private get rawDoi(): string {
    const source = this.getAttribute('doi') ?? this.textContent ?? '';
    return source.trim().replace(DOI_PREFIX, '').trim();
  }

  private async load(): Promise<void> {
    const doi = this.rawDoi;
    const showList = this.hasAttribute('show-list');
    const useDataCite = this.hasAttribute('datacite');
    const key = JSON.stringify([
      doi,
      showList,
      useDataCite,
      showList ? this.pageSize : null,
      this.apiBase,
      useDataCite ? this.dataCiteBase : null,
    ]);

    // Already loading, or already showing, exactly this configuration.
    if (key === this.inflightKey) return;
    if (this.inflightKey === null && key === this.renderedKey) return;
    this.cancelInflight();

    if (UNRESOLVED_TEMPLATE.test(doi)) {
      // Wait for the template engine to interpolate the attribute.
      this.renderLoading();
      this.renderedKey = null;
      return;
    }
    if (!doi) {
      this.renderError('No DOI provided');
      this.renderedKey = key;
      return;
    }
    if (!DOI_PATTERN.test(doi)) {
      this.renderError('Invalid DOI provided');
      this.renderedKey = key;
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    this.inflight = controller;
    this.inflightKey = key;
    this.renderedKey = null;
    this.renderLoading();

    try {
      // DataCite is an optional, secondary source: it never rejects the widget
      // and never affects the citation count.
      const metricsPromise: Promise<UsageMetrics | null> = useDataCite
        ? this.fetchDataCite(doi, signal)
        : Promise.resolve(null);

      if (showList) {
        const [eds, metrics] = await Promise.all([this.fetchCitations(doi, signal), metricsPromise]);
        if (signal.aborted) return;
        this.renderList(eds.total, eds.items, eds.truncated, metrics);
      } else {
        const [count, metrics] = await Promise.all([this.fetchCount(doi, signal), metricsPromise]);
        if (signal.aborted) return;
        this.renderCount(count, metrics);
      }
      this.renderedKey = key;
    } catch (error) {
      // A superseded or disconnected load: a newer load owns the DOM now.
      if (signal.aborted) return;
      this.renderError(error instanceof Error ? error.message : 'Unknown error');
    } finally {
      if (this.inflight === controller) {
        this.inflight = null;
        this.inflightKey = null;
      }
    }
  }

  private get apiBase(): string {
    return (this.getAttribute('api-base') ?? DEFAULT_API_BASE).replace(/\/+$/, '');
  }

  private get pageSize(): number {
    const raw = Number.parseInt(this.getAttribute('page-size') ?? '', 10);
    return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_PAGE_SIZE;
  }

  private get dataCiteBase(): string {
    return (this.getAttribute('datacite-base') ?? DEFAULT_DATACITE_BASE).replace(/\/+$/, '');
  }

  // --- data ---------------------------------------------------------------

  // A revalidated response can surface to fetch() as 304 when the browser
  // cannot rebuild the body from its cache (behind a shared proxy cache, or
  // with devtools "disable cache"). Re-fetch once, bypassing the cache, so a
  // body is always available to parse.
  private async fetchFresh(url: string, init?: RequestInit): Promise<Response> {
    const response = await fetch(url, init);
    if (response.status === 304) {
      return fetch(url, { ...init, cache: 'reload' });
    }
    return response;
  }

  private async fetchCount(doi: string, signal: AbortSignal): Promise<number> {
    const response = await this.fetchFresh(`${this.apiBase}/doi/${doi}/count`, { signal });
    // The API returns 404 for a DOI with no citation record; treat that as zero.
    if (response.status === 404) return 0;
    if (!response.ok) {
      throw new Error(`Failed to fetch citation count (HTTP ${response.status})`);
    }
    return this.normaliseCount((await response.json()) as unknown);
  }

  // The /count response is untyped in the API spec, so accept a bare number
  // or an object that carries the total under a sensible key.
  private normaliseCount(body: unknown): number {
    if (typeof body === 'number') return body;
    if (body && typeof body === 'object') {
      const obj = body as Record<string, unknown>;
      for (const key of ['count', 'totalCitations', 'total']) {
        if (typeof obj[key] === 'number') return obj[key] as number;
      }
    }
    return 0;
  }

  private async fetchCitations(
    doi: string,
    signal: AbortSignal,
  ): Promise<{ total: number; items: ApiCitation[]; truncated: boolean }> {
    const items: ApiCitation[] = [];
    let page = 0;
    let pages = 1;
    let total = 0;

    do {
      const url = `${this.apiBase}/doi/${doi}?page=${page}&page_size=${this.pageSize}`;
      const response = await this.fetchFresh(url, { signal });
      // No citation record for this DOI: render an empty list rather than error.
      if (response.status === 404) {
        return { total, items, truncated: false };
      }
      if (!response.ok) {
        throw new Error(`Failed to fetch citations (HTTP ${response.status})`);
      }
      const payload = (await response.json()) as PagedCitations;
      total = payload.metadata?.totalCitations ?? items.length;
      pages = payload.metadata?.pages ?? 1;
      items.push(...(payload.data ?? []));
      page += 1;
    } while (page < pages && page < MAX_PAGES);

    return { total, items, truncated: page < pages };
  }

  // DataCite is a secondary source used only for usage metrics; any failure
  // resolves to null so the EDS result is still shown. DOIs are lower-cased to
  // match DataCite's storage.
  private async fetchDataCite(doi: string, signal: AbortSignal): Promise<UsageMetrics | null> {
    try {
      const url =
        `${this.dataCiteBase}/dois/${doi.toLowerCase()}` + `?fields[dois]=viewCount,downloadCount`;
      const response = await this.fetchFresh(url, {
        headers: { Accept: 'application/vnd.api+json' },
        signal,
      });
      if (!response.ok) return null;
      const body = (await response.json()) as { data?: { attributes?: Record<string, unknown> } };
      const attrs = body.data?.attributes ?? {};
      return {
        views: this.numOrNull(attrs.viewCount),
        downloads: this.numOrNull(attrs.downloadCount),
      };
    } catch {
      return null;
    }
  }

  private numOrNull(value: unknown): number | null {
    return typeof value === 'number' ? value : null;
  }

  // --- rendering ----------------------------------------------------------

  private resetRoot(errorState = false): ShadowRoot {
    const root = this.shadowRoot!;
    this.classList.toggle('error-state', errorState);
    root.replaceChildren();
    const style = document.createElement('style');
    style.textContent = STYLES;
    root.appendChild(style);
    return root;
  }

  private renderLoading(): void {
    const root = this.resetRoot();
    this.setAttribute('aria-busy', 'true');
    const p = document.createElement('p');
    p.className = 'loading';
    p.textContent = 'Loading citations…';
    root.appendChild(p);
  }

  private renderCount(count: number, metrics: UsageMetrics | null = null): void {
    const root = this.resetRoot();
    this.removeAttribute('aria-busy');
    const p = document.createElement('p');
    const strong = document.createElement('span');
    strong.className = 'count';
    strong.textContent = String(count);
    p.append(strong, document.createTextNode(` ${count === 1 ? 'citation' : 'citations'}`));
    root.appendChild(p);
    this.renderMetrics(root, metrics);
  }

  private renderList(
    total: number,
    items: ApiCitation[],
    truncated: boolean,
    metrics: UsageMetrics | null = null,
  ): void {
    const root = this.resetRoot();
    this.removeAttribute('aria-busy');

    const heading = document.createElement('h3');
    heading.className = 'heading';
    heading.textContent = `${total} ${total === 1 ? 'citation' : 'citations'}`;
    root.appendChild(heading);
    this.renderMetrics(root, metrics);

    if (items.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      // EDS reported a non-zero total but returned no citing works (e.g. the
      // list endpoint lagging the count). The heading already shows the total,
      // so say the details are unavailable rather than implying there are none.
      empty.textContent =
        total > 0
          ? 'Citation details are not currently available.'
          : 'No citations recorded yet.';
      root.appendChild(empty);
      return;
    }

    const list = document.createElement('ol');
    list.className = 'citations';
    for (const citation of items) {
      list.appendChild(this.renderCitationItem(citation));
    }
    root.appendChild(list);

    if (truncated) {
      const note = document.createElement('p');
      note.className = 'truncated';
      note.textContent = `Showing the first ${items.length} of ${total} citations.`;
      root.appendChild(note);
    }
  }

  private renderCitationItem(citation: ApiCitation): HTMLLIElement {
    const pub = citation.publication;
    const li = document.createElement('li');

    const label = pub.citationText?.trim() || pub.title?.trim() || pub.doi;
    const href = this.safeUrl(pub.doiUrl || (pub.doi ? `https://doi.org/${pub.doi}` : ''));

    if (href) {
      const a = document.createElement('a');
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = label;
      li.appendChild(a);
    } else {
      li.appendChild(document.createTextNode(label));
    }

    const metaParts = [pub.type, pub.year ? String(pub.year) : '', pub.pubPublisher]
      .map((s) => (s ?? '').trim())
      .filter(Boolean);
    if (metaParts.length > 0) {
      const meta = document.createElement('small');
      meta.className = 'meta';
      meta.textContent = metaParts.join(' · ');
      li.appendChild(meta);
    }

    return li;
  }

  // Only allow http(s) links to reach the DOM.
  private safeUrl(url: string): string {
    return /^https?:\/\//i.test(url) ? url : '';
  }

  private renderMetrics(root: ShadowRoot, metrics: UsageMetrics | null): void {
    if (!metrics) return;
    const parts: string[] = [];
    if (metrics.views != null) parts.push(`${metrics.views.toLocaleString()} views`);
    if (metrics.downloads != null) parts.push(`${metrics.downloads.toLocaleString()} downloads`);
    if (parts.length === 0) return;
    const p = document.createElement('p');
    p.className = 'metrics';
    p.title = 'Usage data from DataCite';
    p.textContent = parts.join(' · ');
    root.appendChild(p);
  }

  private renderError(message: string): void {
    const root = this.resetRoot(true);
    this.removeAttribute('aria-busy');
    const h3 = document.createElement('h3');
    h3.className = 'error';
    h3.textContent = `Error: ${message}`;
    root.appendChild(h3);
  }
}

customElements.define('doi-citations', DoiCitations);