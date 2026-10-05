import { test, expect, type Page, type Route } from '@playwright/test';

/**
 * Tests for the <doi-citations> web component.
 *
 * Both upstream APIs (EDS at www.bodc.ac.uk and DataCite at api.datacite.org)
 * are mocked with page.route, so these tests are deterministic and never reach
 * the live services. We load the dev page once to register the custom element,
 * then mount controlled instances per test and assert on their shadow DOM.
 */

const VALID_DOI = '10.5285/bad1514f-119e-44a4-8e1e-442735bb9797';

interface CitationOverrides {
  citationText?: string;
  doiUrl?: string;
}

function cite(label: string, doiUrl: string, extra: CitationOverrides = {}) {
  return {
    publication: {
      doi: `10.1/${label}`,
      type: 'JournalArticle',
      title: label,
      citationText: label,
      doiUrl,
      date: '2020-01-01',
      year: 2020,
      pubPublisher: 'Test Publisher',
      dateAdded: '2020-01-02',
      ...extra,
    },
    centre: {
      doi: VALID_DOI,
      name: 'Test Centre',
      shortName: 'TC',
      title: 'Dataset',
      authors: ['Author'],
      doiUrl: `https://doi.org/${VALID_DOI}`,
    },
    centrePublicationRelationship: 'isCitedBy',
    citationSource: 'DataCite',
  };
}

type CountConfig = { status?: number; body?: unknown };
type ListConfig = { status?: number; pages?: ReturnType<typeof cite>[][]; total?: number };

async function mockEds(page: Page, opts: { count?: CountConfig; list?: ListConfig }): Promise<void> {
  await page.route('https://www.bodc.ac.uk/**', async (route: Route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/count')) {
      if (opts.count?.status) return route.fulfill({ status: opts.count.status });
      return route.fulfill({ json: opts.count?.body ?? { count: 0 } });
    }
    // list endpoint
    if (opts.list?.status) return route.fulfill({ status: opts.list.status });
    const pages = opts.list?.pages ?? [[]];
    const pageIndex = Number(url.searchParams.get('page') ?? '0');
    const data = pages[pageIndex] ?? [];
    const total = opts.list?.total ?? pages.reduce((n, p) => n + p.length, 0);
    return route.fulfill({
      json: {
        metadata: { totalCitations: total, currentPage: pageIndex, pages: pages.length, prev: null, next: null },
        data,
      },
    });
  });
}

type DataCiteConfig =
  | 'fail'
  | { citationCount?: number; viewCount?: number; downloadCount?: number };

async function mockDataCite(page: Page, dc: DataCiteConfig): Promise<void> {
  await page.route('https://api.datacite.org/**', async (route: Route) => {
    if (dc === 'fail') return route.fulfill({ status: 500 });
    return route.fulfill({ json: { data: { id: VALID_DOI, attributes: dc } } });
  });
}

async function mount(
  page: Page,
  text: string,
  attrs: Record<string, string> = {},
): Promise<string> {
  const id = 'w-' + Math.random().toString(36).slice(2);
  await page.evaluate(
    ({ id, text, attrs }) => {
      const el = document.createElement('doi-citations');
      el.id = id;
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      el.textContent = text;
      document.body.appendChild(el);
    },
    { id, text, attrs },
  );
  return id;
}

// Visible text of the rendered widget, excluding the <style> block.
async function shadowText(page: Page, id: string): Promise<string> {
  return page.evaluate((id) => {
    const root = document.getElementById(id)?.shadowRoot;
    if (!root) return '';
    return Array.from(root.childNodes)
      .filter((n) => !(n.nodeType === 1 && (n as Element).tagName === 'STYLE'))
      .map((n) => n.textContent ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }, id);
}

async function stateOf(page: Page, id: string): Promise<string | null> {
  return page.evaluate((id) => document.getElementById(id)?.getAttribute('state') ?? null, id);
}

async function settled(page: Page, id: string): Promise<string> {
  await expect.poll(() => shadowText(page, id)).not.toContain('Loading');
  return shadowText(page, id);
}

test.beforeEach(async ({ page }) => {
  // Default hermetic mocks; individual tests override these as needed.
  await mockEds(page, { count: { body: { count: 0 } } });
  await mockDataCite(page, 'fail');
  await page.goto('/');
  await page.waitForFunction(() => Boolean(customElements.get('doi-citations')));
});

test('renders a message when no DOI is supplied', async ({ page }) => {
  const id = await mount(page, '');
  expect(await settled(page, id)).toContain('No DOI provided.');
  expect(await stateOf(page, id)).toBe('error');
});

test('renders a message for an invalid DOI', async ({ page }) => {
  const id = await mount(page, '123-ABC');
  expect(await settled(page, id)).toContain('Not a valid DOI: 123-ABC');
  expect(await stateOf(page, id)).toBe('error');
});

test('count mode shows the citation count', async ({ page }) => {
  await mockEds(page, { count: { body: { count: 6 } } });
  const id = await mount(page, VALID_DOI);
  expect(await settled(page, id)).toContain('6 citations');
});

test('count mode accepts a bare-number /count response', async ({ page }) => {
  await mockEds(page, { count: { body: 7 } });
  const id = await mount(page, VALID_DOI);
  expect(await settled(page, id)).toContain('7 citations');
});

test('count mode shows "unavailable" for an API error', async ({ page }) => {
  await mockEds(page, { count: { status: 500 } });
  const id = await mount(page, VALID_DOI);
  const text = await settled(page, id);
  expect(text).toContain('Citation information is currently unavailable.');
  expect(text).toContain('Try again');
  expect(text).not.toContain('HTTP');
  expect(await stateOf(page, id)).toBe('error');
});

test('show-list renders the list of citing works as links', async ({ page }) => {
  await mockEds(page, {
    list: { pages: [[cite('Paper A', 'https://doi.org/10.1/a'), cite('Paper B', 'https://doi.org/10.1/b')]] },
  });
  const id = await mount(page, VALID_DOI, { 'show-list': '' });
  const text = await settled(page, id);
  expect(text).toContain('2 citations');
  expect(text).toContain('Paper A');
  expect(text).toContain('Paper B');

  const hrefs = await page.evaluate((id) => {
    const root = document.getElementById(id)!.shadowRoot!;
    return Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'));
  }, id);
  expect(hrefs).toContain('https://doi.org/10.1/a');
  expect(hrefs).toContain('https://doi.org/10.1/b');
});

test('show-list follows pagination across pages', async ({ page }) => {
  await mockEds(page, {
    list: { total: 2, pages: [[cite('First', 'https://doi.org/10.1/1')], [cite('Second', 'https://doi.org/10.1/2')]] },
  });
  const id = await mount(page, VALID_DOI, { 'show-list': '' });
  const text = await settled(page, id);
  expect(text).toContain('First');
  expect(text).toContain('Second');

  const itemCount = await page.evaluate((id) => {
    return document.getElementById(id)!.shadowRoot!.querySelectorAll('ol.citations li').length;
  }, id);
  expect(itemCount).toBe(2);
});

test('datacite adds usage metrics without changing the EDS count', async ({ page }) => {
  await mockEds(page, { count: { body: { count: 6 } } });
  await mockDataCite(page, { citationCount: 9, viewCount: 100, downloadCount: 50 });
  const id = await mount(page, VALID_DOI, { datacite: '' });
  const text = await settled(page, id);
  expect(text).toContain('6 citations');
  expect(text).not.toContain('9 citations');
  expect(text).toContain('100 views');
  expect(text).toContain('50 downloads');
});

test('datacite count matches a plain widget for the same DOI', async ({ page }) => {
  await mockEds(page, { count: { body: { count: 10 } } });
  await mockDataCite(page, { citationCount: 4, viewCount: 12, downloadCount: 3 });
  const plain = await mount(page, VALID_DOI);
  const withDc = await mount(page, VALID_DOI, { datacite: '' });
  expect(await settled(page, plain)).toContain('10 citations');
  expect(await settled(page, withDc)).toContain('10 citations');
});

test('show-list heading matches the list when DataCite reports more citations', async ({ page }) => {
  await mockEds(page, {
    list: { pages: [[cite('Paper A', 'https://doi.org/10.1/a'), cite('Paper B', 'https://doi.org/10.1/b')]] },
  });
  await mockDataCite(page, { citationCount: 9, viewCount: 100, downloadCount: 50 });
  const id = await mount(page, VALID_DOI, { 'show-list': '', datacite: '' });
  const text = await settled(page, id);
  expect(text).toContain('2 citations');
  expect(text).not.toContain('9 citations');
  expect(text).toContain('100 views');
  const itemCount = await page.evaluate(
    (id) => document.getElementById(id)!.shadowRoot!.querySelectorAll('ol.citations li').length,
    id,
  );
  expect(itemCount).toBe(2);
});

test('datacite only requests usage fields', async ({ page }) => {
  await mockEds(page, { count: { body: { count: 1 } } });
  const requested: string[] = [];
  await page.route('https://api.datacite.org/**', async (route) => {
    requested.push(decodeURIComponent(route.request().url()));
    return route.fulfill({ json: { data: { id: VALID_DOI, attributes: { viewCount: 1, downloadCount: 1 } } } });
  });
  const id = await mount(page, VALID_DOI, { datacite: '' });
  await settled(page, id);
  expect(requested).toHaveLength(1);
  expect(requested[0]).toContain('fields[dois]=viewCount,downloadCount');
  expect(requested[0]).not.toContain('citationCount');
});

test('datacite failure degrades gracefully to the EDS result', async ({ page }) => {
  await mockEds(page, { count: { body: { count: 6 } } });
  await mockDataCite(page, 'fail');
  const id = await mount(page, VALID_DOI, { datacite: '' });
  const text = await settled(page, id);
  expect(text).toContain('6 citations');
  expect(text).not.toContain('views');
  expect(text).not.toContain('unavailable');
  expect(await stateOf(page, id)).toBe('ready');
});

// --- doi attribute ------------------------------------------------------------

const OTHER_DOI = '10.5285/0000aaaa-1111-2222-3333-444455556666';

// EDS /count mock that answers per DOI and records every request path.
async function mockCountsByDoi(
  page: Page,
  counts: Record<string, number>,
  delays: Record<string, number> = {},
): Promise<string[]> {
  const seen: string[] = [];
  await page.route('https://www.bodc.ac.uk/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    seen.push(path);
    const doi = Object.keys(counts).find((d) => path.includes(d));
    if (doi && delays[doi]) await new Promise((r) => setTimeout(r, delays[doi]));
    return route.fulfill({ json: { count: doi ? counts[doi] : 0 } }).catch(() => undefined);
  });
  return seen;
}

async function setAttr(page: Page, id: string, name: string, value: string | null): Promise<void> {
  await page.evaluate(
    ({ id, name, value }) => {
      const el = document.getElementById(id)!;
      if (value === null) el.removeAttribute(name);
      else el.setAttribute(name, value);
    },
    { id, name, value },
  );
}

test('doi attribute supplies the DOI', async ({ page }) => {
  await mockCountsByDoi(page, { [VALID_DOI]: 3 });
  const id = await mount(page, '', { doi: VALID_DOI });
  expect(await settled(page, id)).toContain('3 citations');
});

test('doi attribute takes precedence over text content', async ({ page }) => {
  await mockCountsByDoi(page, { [VALID_DOI]: 3, [OTHER_DOI]: 8 });
  const id = await mount(page, OTHER_DOI, { doi: VALID_DOI });
  expect(await settled(page, id)).toContain('3 citations');
});

test('doi attribute accepts doi: and doi.org URL forms', async ({ page }) => {
  await mockCountsByDoi(page, { [VALID_DOI]: 3 });
  const a = await mount(page, '', { doi: `https://doi.org/${VALID_DOI}` });
  const b = await mount(page, '', { doi: `doi:${VALID_DOI}` });
  expect(await settled(page, a)).toContain('3 citations');
  expect(await settled(page, b)).toContain('3 citations');
});

test('changing the doi attribute re-fetches', async ({ page }) => {
  const seen = await mockCountsByDoi(page, { [VALID_DOI]: 3, [OTHER_DOI]: 8 });
  const id = await mount(page, '', { doi: VALID_DOI });
  expect(await settled(page, id)).toContain('3 citations');
  await setAttr(page, id, 'doi', OTHER_DOI);
  await expect.poll(() => shadowText(page, id)).toContain('8 citations');
  expect(seen.filter((p) => p.includes(OTHER_DOI))).toHaveLength(1);
});

test('a superseded response never overwrites the newer DOI', async ({ page }) => {
  // The first DOI answers slowly; switch to the second before it lands.
  await mockCountsByDoi(page, { [VALID_DOI]: 3, [OTHER_DOI]: 8 }, { [VALID_DOI]: 800 });
  const id = await mount(page, '', { doi: VALID_DOI });
  await setAttr(page, id, 'doi', OTHER_DOI);
  await expect.poll(() => shadowText(page, id)).toContain('8 citations');
  await page.waitForTimeout(1000);
  expect(await shadowText(page, id)).toContain('8 citations');
});

test('an unresolved template placeholder waits instead of erroring', async ({ page }) => {
  const seen = await mockCountsByDoi(page, { [VALID_DOI]: 3 });
  const id = await mount(page, '', { doi: '{{md.doi}}' });
  await page.waitForTimeout(200);
  const text = await shadowText(page, id);
  expect(text).toContain('Loading');
  expect(await stateOf(page, id)).toBe('loading');
  expect(seen).toHaveLength(0);
  await setAttr(page, id, 'doi', VALID_DOI);
  expect(await settled(page, id)).toContain('3 citations');
});

test('a burst of attribute changes makes one request', async ({ page }) => {
  const seen = await mockCountsByDoi(page, { [VALID_DOI]: 3, [OTHER_DOI]: 8 });
  const id = await mount(page, '', { doi: '{{md.doi}}' });
  await page.evaluate(
    ({ id, a, b }) => {
      const el = document.getElementById(id)!;
      el.setAttribute('doi', a);
      el.setAttribute('doi', b);
      el.setAttribute('datacite', '');
      el.removeAttribute('datacite');
    },
    { id, a: VALID_DOI, b: OTHER_DOI },
  );
  expect(await settled(page, id)).toContain('8 citations');
  expect(seen).toHaveLength(1);
});

test('toggling show-list switches between count and list', async ({ page }) => {
  await mockEds(page, {
    count: { body: { count: 1 } },
    list: { pages: [[cite('Paper A', 'https://doi.org/10.1/a')]] },
  });
  const id = await mount(page, '', { doi: VALID_DOI });
  expect(await settled(page, id)).toContain('1 citation');
  await setAttr(page, id, 'show-list', '');
  await expect.poll(() => shadowText(page, id)).toContain('Paper A');
  await setAttr(page, id, 'show-list', null);
  await expect.poll(() => shadowText(page, id)).not.toContain('Paper A');
});

test('moving the element in the DOM does not re-fetch', async ({ page }) => {
  const seen = await mockCountsByDoi(page, { [VALID_DOI]: 3 });
  const id = await mount(page, '', { doi: VALID_DOI });
  expect(await settled(page, id)).toContain('3 citations');
  await page.evaluate((id) => {
    const el = document.getElementById(id)!;
    const box = document.createElement('div');
    document.body.appendChild(box);
    box.appendChild(el);
  }, id);
  await page.waitForTimeout(200);
  expect(seen).toHaveLength(1);
  expect(await shadowText(page, id)).toContain('3 citations');
});

// --- error handling -----------------------------------------------------------

// Collect citations-error events fired anywhere on the page.
async function recordErrorEvents(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { citationErrors: unknown[] };
    w.citationErrors = [];
    document.addEventListener('citations-error', (e) =>
      w.citationErrors.push((e as CustomEvent).detail),
    );
  });
}

async function errorEvents(page: Page): Promise<{ doi: string; kind: string; reason: string }[]> {
  return page.evaluate(
    () => (window as unknown as { citationErrors: { doi: string; kind: string; reason: string }[] }).citationErrors,
  );
}

test('a 404 (no citation record) is zero, not an error', async ({ page }) => {
  await mockEds(page, { count: { status: 404 } });
  const id = await mount(page, '', { doi: VALID_DOI });
  expect(await settled(page, id)).toContain('0 citations');
  expect(await stateOf(page, id)).toBe('ready');
});

test('a network failure (or CORS-blocked response) shows "unavailable" and reports why', async ({ page }) => {
  await recordErrorEvents(page);
  await page.route('https://www.bodc.ac.uk/**', (route) => route.abort('failed'));
  const id = await mount(page, '', { doi: VALID_DOI });
  const text = await settled(page, id);
  expect(text).toContain('Citation information is currently unavailable.');
  expect(await stateOf(page, id)).toBe('error');
  const events = await errorEvents(page);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ doi: VALID_DOI, kind: 'unavailable' });
  expect(events[0].reason).toContain('network error or response blocked by CORS');
});

test('an invalid DOI reports kind "invalid"', async ({ page }) => {
  await recordErrorEvents(page);
  const id = await mount(page, '', { doi: '123-ABC' });
  await settled(page, id);
  expect(await errorEvents(page)).toMatchObject([{ doi: '123-ABC', kind: 'invalid' }]);
});

test('Try again re-fetches and recovers', async ({ page }) => {
  let calls = 0;
  await page.route('https://www.bodc.ac.uk/**', (route) => {
    calls += 1;
    return calls === 1 ? route.abort('failed') : route.fulfill({ json: { count: 4 } });
  });
  const id = await mount(page, '', { doi: VALID_DOI });
  expect(await settled(page, id)).toContain('currently unavailable');
  await page.locator(`#${id} button`).click();
  expect(await settled(page, id)).toContain('4 citations');
  expect(calls).toBe(2);
  expect(await stateOf(page, id)).toBe('ready');
});

test('a request that never answers times out as "unavailable"', async ({ page }) => {
  await recordErrorEvents(page);
  // Never fulfil: simulates a proxy that silently drops the connection.
  await page.route('https://www.bodc.ac.uk/**', () => undefined);
  const id = await mount(page, '', { doi: VALID_DOI, timeout: '300' });
  await expect.poll(() => shadowText(page, id), { timeout: 3000 }).toContain('currently unavailable');
  expect((await errorEvents(page))[0].reason).toContain('within 300 ms');
});

test('show-list keeps the citations already loaded when a later page fails', async ({ page }) => {
  await page.route('https://www.bodc.ac.uk/**', (route) => {
    const pageIndex = Number(new URL(route.request().url()).searchParams.get('page') ?? '0');
    if (pageIndex > 0) return route.fulfill({ status: 500 });
    return route.fulfill({
      json: {
        metadata: { totalCitations: 4, currentPage: 0, pages: 2, prev: null, next: null },
        data: [cite('Paper A', 'https://doi.org/10.1/a'), cite('Paper B', 'https://doi.org/10.1/b')],
      },
    });
  });
  const id = await mount(page, '', { doi: VALID_DOI, 'show-list': '', 'page-size': '2' });
  const text = await settled(page, id);
  expect(text).toContain('4 citations');
  expect(text).toContain('Paper A');
  expect(text).toContain('Showing the first 2 of 4 citations.');
  expect(await stateOf(page, id)).toBe('ready');
});

test('show-list shows "unavailable" when the first page fails', async ({ page }) => {
  await mockEds(page, { list: { status: 503 } });
  const id = await mount(page, '', { doi: VALID_DOI, 'show-list': '' });
  expect(await settled(page, id)).toContain('currently unavailable');
});

test('placeholder values such as "not a doi" are skipped in citation entries', async ({ page }) => {
  // Shape of a real EDS response for a citing work identified by a URL (Overton).
  const titled = cite('ignored', 'ignored');
  Object.assign(titled.publication, {
    doi: 'https://example.org/report/365-days/',
    doiUrl: 'https://example.org/report/365-days/',
    title: '365 Days on a Warming Planet',
    citationText: 'not a doi',
    type: 'Publication',
    pubPublisher: 'Klimatyczna Baza Wiedzy (KBW)',
  });
  // Worst case from the harvester: every text field is a placeholder.
  const bare = cite('ignored2', 'ignored');
  Object.assign(bare.publication, {
    doi: 'https://peerj.com/manuscripts/29426',
    doiUrl: 'https://doi.org/https://peerj.com/manuscripts/29426',
    title: 'not a doi',
    citationText: 'not a doi',
    type: 'not a doi',
    pubPublisher: 'not a doi',
    year: null,
  });
  await mockEds(page, { list: { pages: [[titled, bare]] } });
  const id = await mount(page, '', { doi: VALID_DOI, 'show-list': '' });
  const text = await settled(page, id);
  expect(text).not.toContain('not a doi');
  expect(text).toContain('365 Days on a Warming Planet');
  expect(text).toContain('Publication · 2020 · Klimatyczna Baza Wiedzy (KBW)');
  expect(text).toContain('peerj.com/manuscripts/29426');

  const hrefs = await page.evaluate((id) => {
    const root = document.getElementById(id)!.shadowRoot!;
    return Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'));
  }, id);
  expect(hrefs).toEqual(['https://example.org/report/365-days/', 'https://peerj.com/manuscripts/29426']);
});
