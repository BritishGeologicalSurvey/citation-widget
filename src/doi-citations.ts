
class DoiCitations extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  async connectedCallback(): Promise<void> {
    const doi = this.textContent?.trim();
    
    if (!doi) {
      this.renderError('No DOI provided');
      return;
    }
    
    if(! (/^10\.\d{4,9}\/[-._;()/:A-Z0-9]+$/i.test(doi))) {
      this.renderError('Invalid DOI provided');
      return;
    }

 
    try {
          // Fetch citation data from API
          const response = await fetch(`https://www.bodc.ac.uk/eds-citation/doi/${doi}/count`);
          if (!response.ok) throw new Error('Failed to fetch citation');
          const data = await response.json();

          this.render(doi, data.count);
        } catch (error) {
          this.renderError(error instanceof Error ? error.message : 'Unknown error');
        }
  }

  private render(doi: string, citationCount: number): void {
    if (!this.shadowRoot) return;
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          font-family: sans-serif;
          padding: 10px;
          border: 1px solid #ccc;
          background: #f9f9f9;
        }
      </style>
      <h3>Citations for ${doi}</h3>
      ${citationCount} citations
    `;
  }

  
  private renderError(message: string): void {
    this.shadowRoot!.innerHTML = `
      <style>
        :host {
          display: block;
          font-family: sans-serif;
          padding: 10px;
          border: 1px solid #ccc;
          background: #f9a1a1;
        }
      </style>
      <h3>Error: ${message}</h3>
    `;
  }

}

customElements.define('doi-citations', DoiCitations);
