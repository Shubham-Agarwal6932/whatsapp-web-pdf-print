// MAIN world: adds a Print button to WhatsApp Web's PDF viewer and, when it is
// pressed (or Ctrl+P), asks WhatsApp for the decrypted PDF via its own Download
// button, cancels that download, and hands the PDF to render.js for printing.
(() => {
  if (window.__waPdfPrint) return;
  window.__waPdfPrint = true;

  const blobs = new Map(); // blob: URL -> Blob
  const origCreate = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;
  URL.createObjectURL = function (obj) {
    const url = origCreate.apply(this, arguments);
    if (obj instanceof Blob) blobs.set(url, obj);
    return url;
  };
  URL.revokeObjectURL = function (url) {
    blobs.delete(url);
    return origRevoke.apply(this, arguments);
  };

  let armedUntil = 0; // while > now, the next PDF download is turned into a print

  function pdfFrom(a) {
    if (!a || a.tagName !== 'A' || !a.hasAttribute('download')) return null;
    const href = a.href || '';
    if (!href.startsWith('blob:')) return null;
    const blob = blobs.get(href);
    const name = a.getAttribute('download') || '';
    if (!blob || !(/\.pdf$/i.test(name) || blob.type === 'application/pdf')) return null;
    return { blob, name: name || 'document.pdf' };
  }

  let armTimer;
  function disarm() {
    armedUntil = 0;
    clearTimeout(armTimer);
  }

  function takeOver(a) {
    if (Date.now() > armedUntil) return false;
    const info = pdfFrom(a);
    if (!info) return false;
    disarm();
    window.postMessage({ __waPdfPrint: 'print', blob: info.blob, name: info.name }, location.origin);
    return true;
  }

  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (takeOver(this)) return;
    return origClick.apply(this, arguments);
  };
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
    if (a && takeOver(a)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // ---- PDF viewer detection & toolbar button ----
  function viewerDownloadButton() {
    // The viewer toolbar has an "Edit PDF" button only when a PDF is open.
    // Look for the Download button inside that same toolbar, not elsewhere.
    const edit = document.querySelector('button[aria-label="Edit PDF"]');
    if (!edit) return null;
    for (let el = edit.parentElement, i = 0; el && i < 8; el = el.parentElement, i++) {
      const dl = el.querySelector('button[aria-label="Download"]');
      if (dl) return dl;
    }
    return null;
  }

  function startPrint() {
    const dl = viewerDownloadButton();
    if (!dl) return false;
    armedUntil = Date.now() + 30000;
    clearTimeout(armTimer);
    armTimer = setTimeout(() => {
      // WhatsApp never handed over the file (e.g. network problem).
      disarm();
      window.postMessage({ __waPdfPrint: 'status', text: 'Could not get the PDF from WhatsApp. Try again.', ms: 5000 }, location.origin);
    }, 30000);
    window.postMessage({ __waPdfPrint: 'status', text: 'Preparing print…' }, location.origin);
    dl.click();
    return true;
  }

  const PRINTER_PATH = 'M19 8H5c-1.66 0-3 1.34-3 3v6h4v4h12v-4h4v-6c0-1.66-1.34-3-3-3zm-3 11H8v-5h8v5zm3-7c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm-1-9H6v4h12V3z';

  // Built with DOM calls, not innerHTML: WhatsApp Web enforces Trusted Types,
  // which makes `el.innerHTML = '<svg…>'` throw, so the icon never appeared.
  function printerIcon(color) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'display:block;width:24px;height:24px;flex:none;pointer-events:none';
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', PRINTER_PATH);
    path.setAttribute('fill', color || 'currentColor');
    svg.appendChild(path);
    return svg;
  }

  // The colour WhatsApp gives its own Download icon (light or dark theme).
  // Read the computed fill of the icon's <path> (resolves currentColor); the
  // outer <svg> element itself reports the default black.
  function iconColor(dl) {
    const usable = (c) => c && c !== 'none' && !/^url\(/.test(c) &&
      !/transparent|rgba\(\d+,\s*\d+,\s*\d+,\s*0\)/.test(c);
    const path = dl.querySelector('path');
    if (path) {
      const f = getComputedStyle(path).fill;
      if (usable(f)) return f;
    }
    const c = getComputedStyle(dl).color;
    return usable(c) ? c : '#8696a0';
  }

  function ensureButton() {
    const dl = viewerDownloadButton();
    if (!dl || document.getElementById('wa-pdf-print-btn')) return;
    // Climb to the toolbar item that sits beside its siblings.
    let item = dl;
    while (item.parentElement && item.parentElement.children.length < 2) item = item.parentElement;
    const btn = document.createElement('button');
    btn.id = 'wa-pdf-print-btn';
    btn.type = 'button';
    btn.title = 'Print (Ctrl+P)';
    btn.setAttribute('aria-label', 'Print');
    btn.className = dl.className;
    btn.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;' +
      'min-width:24px;min-height:24px;background:transparent;border:0;cursor:pointer';
    btn.appendChild(printerIcon(iconColor(dl)));
    btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); startPrint(); });
    const wrap = document.createElement('div');
    wrap.className = item === dl ? '' : item.className;
    wrap.appendChild(btn);
    item.parentElement.insertBefore(wrap, item);
  }

  // WhatsApp changes the page constantly; check at most once per frame.
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; ensureButton(); });
  }).observe(document.documentElement, { childList: true, subtree: true });

  // Ctrl+P while a PDF is open in the viewer prints the PDF instead of the page.
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') {
      if (viewerDownloadButton()) { e.preventDefault(); e.stopImmediatePropagation(); startPrint(); }
    }
  }, true);
})();
