// ISOLATED world: receives the PDF from main.js, draws each page with pdf.js,
// and prints the pages from a hidden same-origin frame. (Chrome's own PDF viewer
// runs in a cross-origin frame, so a page can't call print() on it.)
(() => {
  // ~180 dpi for normal documents; a bit lower for long ones to limit memory.
  const scaleFor = (pages) => (pages > 40 ? 1.5 : pages > 15 ? 2 : 2.5);

  let toast;
  function status(text, ms) {
    if (!toast) {
      toast = document.createElement('div');
      toast.style.cssText = 'position:fixed;z-index:2147483647;left:50%;bottom:32px;transform:translateX(-50%);' +
        'background:#202c33;color:#e9edef;border-radius:8px;padding:10px 16px;font:14px Segoe UI,sans-serif;' +
        'box-shadow:0 6px 24px rgba(0,0,0,.35);pointer-events:none';
    }
    toast.textContent = text;
    document.body.appendChild(toast);
    clearTimeout(toast._t);
    if (ms) toast._t = setTimeout(() => toast.remove(), ms);
  }

  async function printPdf(blob, name) {
    const data = new Uint8Array(await blob.arrayBuffer());
    const pdf = await pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
    const SCALE = scaleFor(pdf.numPages);
    const pages = []; // { url, w, h } with w/h in PDF points
    for (let i = 1; i <= pdf.numPages; i++) {
      status(`Preparing print… page ${i} of ${pdf.numPages}`);
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: SCALE });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const png = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      pages.push({ url: URL.createObjectURL(png), w: base.width, h: base.height });
      canvas.width = canvas.height = 0; // free canvas memory now
      page.cleanup();
    }
    pdf.destroy();

    const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    // One named @page per distinct page size, so mixed portrait/landscape
    // documents print each page at its own size and orientation.
    const sizes = [];
    const sizeName = (p) => {
      const key = `${p.w.toFixed(1)}x${p.h.toFixed(1)}`;
      let idx = sizes.findIndex((s) => s.key === key);
      if (idx < 0) { idx = sizes.length; sizes.push({ key, w: p.w, h: p.h }); }
      return 's' + idx;
    };
    const body = pages.map((p) => {
      const n = sizeName(p);
      return `<div class="pg" style="page:${n};width:${p.w}pt;height:${p.h}pt"><img src="${p.url}"></div>`;
    }).join('');
    const pageRules = sizes.map((s, i) => `@page s${i} { size: ${s.w}pt ${s.h}pt; margin: 0; }`).join('\n');
    const html = `<!DOCTYPE html><html><head><title>${esc(name)}</title><style>
      @page { margin: 0; }
      ${pageRules}
      html, body { margin: 0; padding: 0; }
      .pg { overflow: hidden; break-after: page; }
      .pg:last-child { break-after: auto; }
      img { display: block; width: 100%; height: 100%; object-fit: contain; }
    </style></head><body>${body}</body></html>`;

    document.getElementById('wa-pdf-print-frame')?.remove();
    const frame = document.createElement('iframe');
    frame.id = 'wa-pdf-print-frame';
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    frame.onload = () => {
      toast && toast.remove();
      frame.contentWindow.focus();
      frame.contentWindow.print();
      // print() returns when the dialog closes.
      setTimeout(() => { frame.remove(); pages.forEach((p) => URL.revokeObjectURL(p.url)); }, 1000);
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || !e.data.__waPdfPrint) return;
    const msg = e.data;
    if (msg.__waPdfPrint === 'status') status(msg.text, msg.ms || 30000);
    if (msg.__waPdfPrint === 'print') {
      printPdf(msg.blob, msg.name).catch((err) => {
        console.error('[WA PDF Print]', err);
        status('Could not prepare print: ' + err.message, 6000);
      });
    }
  });
})();
