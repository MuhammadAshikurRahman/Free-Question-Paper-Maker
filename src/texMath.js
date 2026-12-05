// গণিত ও বিজ্ঞানের সমীকরণ: LaTeX লিখে KaTeX দিয়ে আঁকা।
// প্রশ্ন ব্যাংক ও পেপারের সম্পাদক দুটোই এই ফাইল ব্যবহার করে, যাতে একই রকম দেখায়।
// সমীকরণ-বাক্সের ভেতরে সরাসরি লেখা হয় না; ডাবল-ক্লিকে/ক্লিকে সম্পাদক খোলে, আর LaTeX-টি data-tex-এ থাকে।
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { esc } from './templates.js';

// ছক (array) যদি \hline ছাড়া থাকে, প্রতি সারির পর অনুভূমিক লাইন যোগ করে যাতে পুরো ঘর-কাঠামো আঁকা হয়
export function gridArrays(tex) {
  return tex.replace(/\\begin\{array\}\{([^}]*)\}([\s\S]*?)\\end\{array\}/g, (m, spec, body) => {
    if (/\\hline/.test(body)) return m;
    const rows = body
      .split(/\\\\/)
      .map((r) => r.trim())
      .filter(Boolean);
    if (!rows.length) return m;
    return `\\begin{array}{${spec}}\\hline ${rows.join(' \\\\ \\hline ')} \\\\ \\hline\\end{array}`;
  });
}

// একটি LaTeX সমীকরণ -> সমীকরণ-বাক্স (HTML)। ভুল LaTeX হলে লাল লেখা দেখায়, পেপার ভাঙে না।
export function texSpan(src) {
  const tex = gridArrays(String(src || '').trim());
  if (!tex) return '';
  const html = katex.renderToString(tex, { throwOnError: false, displayMode: false, output: 'html' });
  return `<span class="mi kx" contenteditable="false" data-kind="kx" data-tex="${esc(tex)}">${html}</span>`;
}

// শুধু প্রিভিউয়ের জন্য HTML
export function texPreview(src) {
  const tex = gridArrays(String(src || '').trim());
  if (!tex) return '';
  return katex.renderToString(tex, { throwOnError: false, displayMode: true, output: 'html' });
}