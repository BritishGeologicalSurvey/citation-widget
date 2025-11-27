class DoiCitations extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `<div style="padding:10px;border:1px solid #ccc;">
      <h3>Doi Citation Component works!</h3>
    </div>`;
  }
}

customElements.define('doi-citations', DoiCitations);

