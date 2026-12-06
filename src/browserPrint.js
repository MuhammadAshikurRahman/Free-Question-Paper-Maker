// PDF = ব্রাউজারের প্রিন্ট। পেপারের কপি এই পেজের শেষে একটি লুকানো ব্লকে বসে; প্রিন্টের সময় শুধু সেটিই দেখায়।
// লুকানো ফ্রেম (iframe) আর ব্যবহার হয় না: কয়েকটি ব্রাউজারে (Firefox, মোবাইল) তাতে পেপার খালি ছাপা হতো
// আর ফন্ট ও ফাইলের নামও ঠিক আসত না। এখানে পেজের নিজের স্টাইল ও ফন্টই ব্যবহার হয়, তাই আলাদা করে কপি করতে হয় না।
// ছবি পেজের নিজের ছবি হিসেবেই ছাপা হয়, তাই CORS লাগে না।
//   copies 1 = একটি পেপার; 2 = একই পাতায় দুটি (পাশাপাশি বা উপর-নিচে); 4 = একই পাতায় চারটি (২×২)
//   print = { pageNumbers, footerText, watermark } (সেটিংস থেকে, সব ঐচ্ছিক)
//   title = ফাইলের নাম (Save as PDF-এর ডিফল্ট নাম)

const BOX_ID = 'bp-print';
const STYLE_ID = 'bp-print-style';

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

// প্রিন্টের সময় শুধু পেপারের ব্লক দেখায়; স্ক্রিনে ব্লকটি লুকানো থাকে
const printCss = (pageRule) =>
  `${pageRule}` +
  `#${BOX_ID} { display: none; }` +
  `@media print {` +
  ` body.bp-printing > *:not(#${BOX_ID}) { display: none !important; }` +
  ` body.bp-printing #${BOX_ID} { display: block !important; }` +
  `}` +
  `#${BOX_ID} .bp-grid { display: grid; width: 100%; height: 100vh; }` +
  `#${BOX_ID} .bp-grid-cols { grid-template-columns: 1fr 1fr; }` +
  `#${BOX_ID} .bp-grid-rows { grid-template-rows: 1fr 1fr; }` +
  `#${BOX_ID} .bp-grid-4 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; }` +
  `#${BOX_ID} .bp-cell { overflow: hidden; min-width: 0; min-height: 0; padding: 4mm; box-sizing: border-box; }` +
  `#${BOX_ID} .bp-grid-cols .bp-cell + .bp-cell { border-left: 1px dashed #000; }` +
  `#${BOX_ID} .bp-grid-rows .bp-cell + .bp-cell { border-top: 1px dashed #000; }` +
  `#${BOX_ID} .bp-grid-4 .bp-cell:nth-child(2n) { border-left: 1px dashed #000; }` +
  `#${BOX_ID} .bp-grid-4 .bp-cell:nth-child(n+3) { border-top: 1px dashed #000; }` +
  `#${BOX_ID} .bp-wm { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-30deg);` +
  ` font-size: 64px; color: rgba(0,0,0,.08); white-space: nowrap; pointer-events: none; }`;

// পেপার বসিয়ে প্রিন্ট ডায়ালগ খোলে; ছবি ও ফন্ট আসার পর, আর অপেক্ষার সীমা সহ
function printNow(box, style, title) {
  // Save as PDF-এর ডিফল্ট নাম এই পেজের শিরোনাম থেকে আসে; প্রিন্টের পর আগের শিরোনাম ফেরানো হয়
  const oldTitle = document.title;
  document.title = title || ' ';
  document.body.classList.add('bp-printing');

  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    document.body.classList.remove('bp-printing');
    document.title = oldTitle;
    box.remove();
    style.remove();
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  setTimeout(cleanup, 300000); // যদি afterprint না আসে (অনেক পরে, যাতে ডায়ালগ খোলা থাকলেও পেপার না সরে)

  const imgs = Array.from(box.querySelectorAll('img'));
  const imgsReady = Promise.all(
    imgs.map((im) =>
      im.complete
        ? Promise.resolve()
        : new Promise((ok) => {
            im.onload = ok;
            im.onerror = ok;
          })
    )
  );
  const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  const limit = new Promise((ok) => setTimeout(ok, 8000));

  Promise.race([Promise.all([imgsReady, fontsReady]), limit]).then(() => {
    // একটু সময় দিয়ে লেআউট শেষ হতে দেওয়া, তারপর প্রিন্ট
    setTimeout(() => window.print(), 80);
  });
}

export function printInBrowser({ sheet, landscape, margins, copies = 1, stacked = false, print = {}, title = '' }) {
  if (!sheet) return;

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
  const pageRule = `@page { size: A4 ${paper}; margin: ${margin}; ${footer} }`;
  // জল-চিহ্ন: প্রতিটি ছাপা পাতায় আসে
  const wm = print.watermark ? `<div class="bp-wm">${esc(print.watermark)}</div>` : '';

  // আগের বাক্স বা স্টাইল থাকলে সরানো
  document.getElementById(BOX_ID)?.remove();
  document.getElementById(STYLE_ID)?.remove();

  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = printCss(pageRule);
  document.head.appendChild(style);

  const box = document.createElement('div');
  box.id = BOX_ID;
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `${body}${wm}`;
  document.body.appendChild(box);

  printNow(box, style, title);
}