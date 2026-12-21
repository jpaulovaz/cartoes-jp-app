/* Shared browser-native receipt renderer for /share and /whatsapp.
 * Uses SVG foreignObject with a data URL (not blob:), limited to receipt CSS.
 * If unsupported, callers fall back to the existing html2canvas capture.
 */
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const XHTML_NS = 'http://www.w3.org/1999/xhtml';

  function receiptStyles() {
    const chunks = [];
    const selectRules = (rules) => {
      const matches = [];
      for (const rule of rules) {
        if (rule.type === 1 && typeof rule.selectorText === 'string') {
          if (rule.selectorText.includes('.share-summary-card--v5') ||
              rule.selectorText.includes('.share-receipt')) {
            matches.push(rule.cssText);
          }
        } else if (rule.type === 4 && rule.cssRules) {
          const nested = selectRules(rule.cssRules);
          if (nested) matches.push('@media ' + rule.conditionText + ' {' + nested + '}');
        } else if (rule.type === 12 && rule.cssRules) {
          const nested = selectRules(rule.cssRules);
          if (nested) matches.push('@supports ' + rule.conditionText + ' {' + nested + '}');
        }
      }
      return matches.join('\n');
    };

    for (const sheet of document.styleSheets) {
      try {
        const selected = selectRules(sheet.cssRules);
        if (selected) chunks.push(selected);
      } catch (_) {
        // Cross-origin stylesheets are not needed for the self-contained receipt.
      }
    }
    const css = chunks.join('\n');
    if (!css.includes('.share-receipt__due') || !css.includes('.share-receipt__pix')) {
      throw new Error('Receipt styles are not available for native capture.');
    }
    return css;
  }

  function inlineImages(original, cloned) {
    const sources = Array.from(original.querySelectorAll('img'));
    const targets = Array.from(cloned.querySelectorAll('img'));
    if (sources.length !== targets.length) {
      throw new Error('Receipt image elements could not be matched.');
    }
    for (let i = 0; i < sources.length; i += 1) {
      const source = sources[i];
      const target = targets[i];
      const url = source.currentSrc || source.src || '';
      if (url.startsWith('data:')) {
        target.setAttribute('src', url);
        continue;
      }
      if (!source.complete || source.naturalWidth <= 0 || source.naturalHeight <= 0) {
        throw new Error('Receipt image has not finished loading.');
      }
      const canvas = document.createElement('canvas');
      canvas.width = source.naturalWidth;
      canvas.height = source.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Image conversion unavailable.');
      ctx.drawImage(source, 0, 0);
      // Same-origin logo. If an image is cross-origin and taints the canvas,
      // the entire native path is rejected and html2canvas remains available.
      target.setAttribute('src', canvas.toDataURL('image/png'));
    }
  }

  async function render(element, options) {
    if (!element || !element.classList.contains('share-summary-card--v5')) {
      throw new Error('Invalid receipt for native capture.');
    }
    const width = Math.ceil(Number(options && options.width));
    const height = Math.ceil(Number(options && options.height));
    const scale = Number(options && options.scale);
    if (!Number.isFinite(width) || !Number.isFinite(height) ||
        !Number.isFinite(scale) || width <= 0 || height <= 0 || scale <= 0 ||
        width * height * scale * scale > 24000000 + 10000) {
      throw new Error('Unsupported receipt dimensions.');
    }

    const clonedReceipt = element.cloneNode(true);
    clonedReceipt.classList.add('share-summary-card--export');
    clonedReceipt.style.setProperty('width', width + 'px');
    clonedReceipt.style.setProperty('min-width', width + 'px');
    clonedReceipt.style.setProperty('max-width', width + 'px');
    clonedReceipt.style.setProperty('background', '#ffffff');
    clonedReceipt.style.setProperty('color-scheme', 'light');
    clonedReceipt.style.setProperty('animation', 'none');
    clonedReceipt.style.setProperty('transition', 'none');
    inlineImages(element, clonedReceipt);

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);

    const foreign = document.createElementNS(SVG_NS, 'foreignObject');
    foreign.setAttribute('x', '0');
    foreign.setAttribute('y', '0');
    foreign.setAttribute('width', '100%');
    foreign.setAttribute('height', '100%');

    const wrapper = document.createElementNS(XHTML_NS, 'div');
    wrapper.setAttribute('style', 'display:block;width:' + width + 'px;height:' + height + 'px;' +
      'margin:0;padding:0;background:#ffffff;box-sizing:border-box;color-scheme:light;');
    const style = document.createElementNS(XHTML_NS, 'style');
    style.textContent = receiptStyles();
    wrapper.appendChild(style);
    wrapper.appendChild(clonedReceipt);
    foreign.appendChild(wrapper);
    svg.appendChild(foreign);

    const serialized = new XMLSerializer().serializeToString(svg);
    const uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialized);
    const image = new Image();
    image.decoding = 'sync';
    image.src = uri;
    await image.decode();

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('PNG canvas unavailable.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    // A data: SVG containing foreignObject is readable in supported browsers.
    // This also detects security restrictions before the image is sent or saved.
    context.getImageData(0, 0, 1, 1);
    return canvas;
  }

  window.AcReceiptNativeCapture = Object.freeze({ render });
})();
