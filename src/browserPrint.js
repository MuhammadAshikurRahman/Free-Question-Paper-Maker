// PDF = ব্রাউজারের প্রিন্ট। পেপার একটি নতুন উইন্ডোতে যায়, প্রিভিউ ও "Save as PDF" ব্রাউজারের প্রিন্ট ডায়ালগে হয়।
// ব্রাউজারই ছবি আঁকে, তাই ছবির জন্য CORS লাগে না।
//   copies 1 = একটি পেপার; 2 = একই পাতায় দুটি (পাশাপাশি বা উপর-নিচে); 4 = একই পাতায় চারটি (২×২)
//   print = { pageNumbers, footerText, watermark } (সেটিংস থেকে, সব ঐচ্ছিক)

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const cssStr = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');

// পেপারের কপি: ইনপুট ও লেখার মান (ক্লোন নিজে থেকে মান বহন করে না)
function paperCopy(sheet) {
  const copy = sheet.cloneNode(true);
  const from = sheet.querySelectorAll('input, textarea, select');
  const to = copy.querySelectorAll('input, textarea, select');
  from.forEach((el, i) => {
    const c = to[i];
    if (!c) return;
    if (el.tagName === 'INPUT') {
      c.setAttribute('value', el.value);
      if (el.checked) c.setAttribute('checked', '');
    } else if (el.tagName === 'TEXTAREA') {
      c.textContent = el.value;
    } else {
      c.value = el.value;
    }
  });
  copy.querySelectorAll('[contenteditable]').forEach((el) => el.setAttribute('contenteditable', 'false'));
  copy.querySelectorAll('.imgsel, .mathsel, .csel, .focus').forEach((el) => el.classList.remove('imgsel', 'mathsel', 'csel', 'focus'));
  return copy.outerHTML;
}

export function printInBrowser({ sheet, landscape, margins, copies = 1, stacked = false, print = {}, title = '' }) {
  if (!sheet) return;
  const w = window.open('', '_blank');
  if (!w) {
    window.alert('প্রিন্ট উইন্ডো খোলা যায়নি। ব্রাউজারের পপ-আপ ব্লক বন্ধ করে আবার চেষ্টা করুন।');
    return;
  }

  // অ্যাপের স্টাইল (প্রিন্ট নিয়মসহ) ও ফন্ট লিংক
  let css = '';
  for (const s of Array.from(document.styleSheets)) {
    try {
      css += Array.from(s.cssRules).map((r) => r.cssText).join('\n');
    } catch {
      /* বাইরের যে স্টাইল পড়া যায় না, তা বাদ */
    }
  }
  const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
    .map((l) => l.outerHTML)
    .join('');

  const n = copies > 1 ? copies : 1;
  const paper = n === 1 ? (landscape ? 'landscape' : 'portrait') : n === 2 && stacked ? 'portrait' : 'landscape';
  const m = margins || { t: 1, r: 1, b: 1, l: 1 };
  const one = paperCopy(sheet);

  // একাধিক কপি: একই পাতায় সমান ঘরে ভাগ, ঘরের মাঝে কাটার দাগ
  let body;
  if (n === 1) {
    body = `<div class="sheet-wrap">${one}</div>`;
  } else {
    const cells = Array.from({ length: n }, () => `<div class="bp-cell"><div class="sheet-wrap">${one}</div></div>`).join('');
    const grid = n === 2 && stacked ? 'bp-grid-rows' : n === 2 ? 'bp-grid-cols' : 'bp-grid-4';
    body = `<div class="bp-grid ${grid}">${cells}</div>`;
  }

  // পেজ নম্বর ও নিচের লেখা: ব্রাউজারের পেজ-মার্জিনে (একক কপিতে)
  const footerParts = [];
  if (print.pageNumbers) footerParts.push('counter(page) " / " counter(pages)');
  if (print.footerText) footerParts.push(`"${cssStr(print.footerText)}"`);
  const footer = footerParts.length
    ? `@bottom-center { content: ${footerParts.join(' "     " ')}; font-size: 11px; color: #333; }`
    : '';
  const margin = `${m.t}cm ${m.r}cm ${m.b}cm ${m.l}cm`;
  // জল-চিহ্ন: ঠিক করা (fixed) উপাদান প্রতিটি ছাপা পাতায় আসে
  const wm = print.watermark ? `<div class="bp-wm">${esc(print.watermark)}</div>` : '';

  w.document.open();
  w.document.write(
    `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>${esc(title || ' ')}</title>${links}` +
      `<style>${css}</style>` +
      `<style>` +
      `@page { size: A4 ${paper}; margin: ${margin}; ${footer} }` +
      `body { background: #fff !important; }` +
      `.bp-grid { display: grid; width: 100%; }` +
      `.bp-grid-cols { grid-template-columns: 1fr 1fr; }` +
      `.bp-grid-rows { grid-template-rows: 1fr 1fr; }` +
      `.bp-grid-4 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; }` +
      `.bp-cell { min-width: 0; padding: 0 3mm; box-sizing: border-box; }` +
      `.bp-grid-rows .bp-cell, .bp-grid-4 .bp-cell { padding: 0 3mm; }` +
      `.bp-cell .sheet-wrap, .bp-cell .sheet { width: 100% !important; max-width: 100% !important; min-width: 0 !important; zoom: 1 !important; transform: none !important; }` +
      `.bp-grid-cols .bp-cell + .bp-cell { border-left: 0.35mm dashed #000; }` +
      `.bp-grid-rows .bp-cell + .bp-cell { border-top: 0.35mm dashed #000; padding-top: 3mm; }` +
      `.bp-grid-4 .bp-cell:nth-child(2n) { border-left: 0.35mm dashed #000; }` +
      `.bp-grid-4 .bp-cell:nth-child(n+3) { border-top: 0.35mm dashed #000; padding-top: 3mm; }` +
      `.bp-wm { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-30deg);` +
      ` font-size: 64px; color: rgba(0,0,0,.08); white-space: nowrap; pointer-events: none; }` +
      `</style></head>` +
      `<body>${body}${wm}</body></html>`
  );
  w.document.close();

  // একাধিক কপি: প্রিন্ট ডায়ালগ খোলার ঠিক আগে (ছাপার লেআউটে) লেখা ঘরে না ধরলে কপিটি ছোট হয়ে ঘরের মাপে বসে
  if (n > 1) {
    w.addEventListener('beforeprint', () => {
      w.document.querySelectorAll('.bp-cell').forEach((cell) => {
        const wrap = cell.querySelector('.sheet-wrap');
        if (!wrap) return;
        const cs = w.getComputedStyle(cell);
        const avail = cell.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
        wrap.style.zoom = '1';
        const h = wrap.scrollHeight;
        if (h > 0 && avail > 0 && h > avail) wrap.style.zoom = String(Math.max(0.3, (avail / h) * 0.98));
      });
    });
  }

  // প্রিন্ট বা বাতিল হওয়ার পর এই নতুন ট্যাব নিজে বন্ধ হবে, আর মূল পেজে ফিরে যাওয়া যাবে
  w.addEventListener('afterprint', () => {
    try {
      if (window.opener) window.opener.focus();
    } catch {
      /* ignore */
    }
    w.close();
  });

  // ছবি আসার পর প্রিন্ট ডায়ালগ (অপেক্ষার সীমা সহ, যাতে কোনো ছবি আটকে থাকলে তবু খোলে)
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    w.focus();
    w.print();
  };
  const imgs = Array.from(w.document.images);
  Promise.all(
    imgs.map((im) =>
      im.complete
        ? Promise.resolve()
        : new Promise((ok) => {
            im.onload = ok;
            im.onerror = ok;
          })
    )
  ).then(go);
  setTimeout(go, 8000);
}