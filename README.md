# WhatsApp Web PDF Print

A small Chrome extension that lets you **print PDFs straight from WhatsApp Web**, the way Gmail does, without downloading them first.

## What it does

- Adds a **🖨 Print** button next to Download in WhatsApp Web's PDF viewer.
- **Ctrl+P** while a PDF is open prints the PDF, not the WhatsApp page.
- Nothing is saved to your Downloads folder.
- Mixed portrait and landscape pages each print at their own size.

## Install

1. Download this repo (**Code → Download ZIP**) and unzip it, or `git clone` it.
2. Open `chrome://extensions` in Chrome and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the folder that contains `manifest.json`.
4. Reload WhatsApp Web.

Keep the folder: Chrome runs the extension from it.

## How it works

Chrome's built-in PDF viewer runs in a frame a web page can't control, so a page can't simply call `print()` on a PDF. Instead:

1. `main.js` runs in the WhatsApp page. When you press Print, it presses WhatsApp's own Download button, catches the decrypted PDF WhatsApp produces, and cancels the download.
2. `render.js` draws each page with [pdf.js](https://github.com/mozilla/pdf.js) at about 180 dpi and prints the pages from a hidden frame on the same page.

Everything happens locally in your browser. The extension makes no network requests and needs no permissions beyond running on `web.whatsapp.com`.

## Limitations

- WhatsApp must be set to **English**: the extension finds the viewer's buttons by their labels ("Edit PDF", "Download").
- Pages print as high-resolution images, so text isn't quite as crisp as the original vector PDF.
- If WhatsApp changes its viewer, the button may stop appearing until the extension is updated.

## License

MIT for this extension's code (see `LICENSE`). pdf.js, in `lib/`, is © Mozilla and licensed under Apache 2.0 (see `lib/PDFJS-LICENSE`).
