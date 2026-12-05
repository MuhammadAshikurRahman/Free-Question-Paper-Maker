// PDF = ব্রাউজারের প্রিন্ট। পেপার এই পেজের ভেতরের একটি লুকানো ফ্রেমে সাজানো হয়, তারপর প্রিন্ট ডায়ালগ খোলে।
// নতুন উইন্ডো খোলে না, তাই পপ-আপ ব্লকের সমস্যা হয় না। ব্রাউজারই ছবি আঁকে, তাই CORS লাগে না।
//   copies 1 = একটি পেপার; 2 = একই পাতায় দুটি (পাশাপাশি বা উপর-নিচে); 4 = একই পাতায় চারটি (২×২)
//   print = { pageNumbers, footerText, watermark } (সেটিংস থেকে, সব ঐচ্ছিক)
//   title = ফাইলের নাম (Save as PDF-এর ডিফল্ট নাম)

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

// লুকানো ফ্রেমে পেপার বসিয়ে প্রিন্ট ডায়ালগ খোলে; ছবি আসার পর, আর অপেক্ষার সীমা সহ
function printFrame(html, title) {
  const f = document.createElement('iframe');
  Object.assign(f.style, {
    position: 'fixed', right: '0', bottom: '0', width: '1px', height: '1px', border: '0', opacity: '0',
  });
  document.body.appendChild(f);
  const d = f.contentDocument;
  d.open();
  d.write(html);
  d.close();

  // Save as PDF-এর ডিফল্ট নাম এই পেজের শিরোনাম থেকে আসে; প্রিন্টের পর আগের শিরোনাম ফেরানো হয়
  const oldTitle = document.title;
  document.title = title || ' ';
  let done = false;
  const cleanup = () => {
    document.title = oldTitle;
    setTimeout(() => f.remove(), 500);
  };
  const go = () => {
    if (done) return;
    done = true;
    const win = f.contentWindow;
    win.onafterprint = cleanup;
    win.focus();
    win.print();
    setTimeout(cleanup, 60000); // যদি afterprint না আসে
  };
  const imgs = Array.from(d.images);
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

export function printInBrowser({ sheet, landscape, margins, copies = 1, stacked = false, print = {}, title = '' }) {
  if (!sheet) return;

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
  if (n === 1 && print.pageNumbers) footerParts.push('counter(page) " / " counter(pages)');
  if (n === 1 && print.footerText) footerParts.push(`"${cssStr(print.footerText)}"`);
  const footer = footerParts.length
    ? `@bottom-center { content: ${footerParts.join(' "     " ')}; font-size: 11px; color: #333; }`
    : '';
  const margin = n === 1 ? `${m.t}cm ${m.r}cm ${m.b}cm ${m.l}cm` : '0';
  // জল-চিহ্ন: ঠিক করা (fixed) উপাদান প্রতিটি ছাপা পাতায় আসে
  const wm = print.watermark ? `<div class="bp-wm">${esc(print.watermark)}</div>` : '';

  const html =
    `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>${esc(title || ' ')}</title>${links}` +
    `<style>${css}</style>` +
    `<style>` +
    `@page { size: A4 ${paper}; margin: ${margin}; ${footer} }` +
    `body { background: #fff !important; }` +
    `.bp-grid { display: grid; width: 100%; height: 100vh; }` +
    `.bp-grid-cols { grid-template-columns: 1fr 1fr; }` +
    `.bp-grid-rows { grid-template-rows: 1fr 1fr; }` +
    `.bp-grid-4 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; }` +
    `.bp-cell { overflow: hidden; min-width: 0; min-height: 0; padding: 4mm; box-sizing: border-box; }` +
    `.bp-grid-cols .bp-cell + .bp-cell { border-left: 1px dashed #000; }` +
    `.bp-grid-rows .bp-cell + .bp-cell { border-top: 1px dashed #000; }` +
    `.bp-grid-4 .bp-cell:nth-child(2n) { border-left: 1px dashed #000; }` +
    `.bp-grid-4 .bp-cell:nth-child(n+3) { border-top: 1px dashed #000; }` +
    `.bp-wm { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-30deg);` +
    ` font-size: 64px; color: rgba(0,0,0,.08); white-space: nowrap; pointer-events: none; }` +
    `</style></head>` +
    `<body>${body}${wm}</body></html>`;

  printFrame(html, title);
}
