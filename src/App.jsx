import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { exportPdf, estimateCopyPercent } from './pdfExport';
import { printInBrowser } from './browserPrint';
import { Core, toBn, toAscii, SHAPES, plainMath } from './editor.js';
import { blankDoc, sampleDoc } from './templates.js';
import { getPapers, putPapers, newId, fmtDate, papersFile, readPapersFile, saveBlob, getSchoolTpl, setSchoolTpl, canSharePdf, getPrintOpts, setPrintOpts } from './papers.js';
import { Btn, Menu, Modal, MathPreview, Group } from './ui.jsx';
import { Icon } from './icons.jsx';
import { QuestionBank } from './questionBank.jsx';
import { exprHTML, exprHasContent, exprGuide } from './mathExpr.js';
import { TexPanel } from './TexPanel.jsx';

const LS = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch (e) {
      /* ignore */
    }
  },
};

const SIZES = [10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40];
const BASES = [12, 14, 15, 16, 18, 20, 22, 24, 26];

// sheet size in CSS pixels (A4 at 96 dpi): portrait 794 wide, landscape 1123 wide
const PAGE = {
  portrait: { w: '210mm', h: '297mm', px: 794 },
  landscape: { w: '297mm', h: '210mm', px: 1123 },
};

const BN_DEFAULT = '"Noto Sans Bengali", "Hind Siliguri", sans-serif';
const TIMES = '"Times New Roman", Times, serif';
const FONTS = [
  // SutonnyOMJ is a legacy font: it only shows correctly if it is installed on this computer
  // and the text was typed in its own keyboard encoding (Bijoy). Unicode Bangla shows garbled.
  { key: 'suttony', label: 'SutonnyOMJ (সুতন্নী)', css: `"SutonnyOMJ", ${BN_DEFAULT}` },
  { key: 'tiro', label: 'Tiro Bangla (তিরো বাংলা)', css: '"Tiro Bangla", serif' },
  { key: 'noto', label: 'Noto Sans Bengali', css: BN_DEFAULT },
  { key: 'hind', label: 'Hind Siliguri', css: '"Hind Siliguri", sans-serif' },
  { key: 'times', label: 'Times New Roman (English)', css: TIMES },
  { key: 'arial', label: 'Arial (English)', css: 'Arial, Helvetica, sans-serif' },
];

const SYMBOLS = [
  '×', '÷', '±', '=', '≠', '≈', '<', '>', '≤', '≥', '√', '∞', 'π', '%', '°', '′', '″', '∠', '⊥', '∥', '△', '□', '○', '∴', '∵',
  '∈', '∉', '∪', '∩', '⊂', '⊆', '∅', '→', '⇒', '⇔', '½', '¼', '¾', '²', '³', 'ⁿ', '₀', '₁', '₂', 'α', 'β', 'γ', 'θ', 'λ', 'μ', 'Δ', 'Σ',
  '৳', '।', '—', '…', '✓', '☐',
];

const SUBLISTS = [
  ['bn', 'ক.  খ.  গ.  ঘ.', 'উপ-প্রশ্ন (বাংলা)'],
  ['en', 'a.  b.  c.  d.', 'উপ-প্রশ্ন (English)'],
  ['mcq-bn', '(ক)  (খ)  (গ)  (ঘ)', 'বহুনির্বাচনী অপশন, ২ কলামে (বাংলা)'],
  ['mcq-en', '(a)  (b)  (c)  (d)', 'বহুনির্বাচনী অপশন, ২ কলামে (English)'],
];

// arrows of many kinds, inserted as text
const ARROWS = [
  '→', '←', '↑', '↓', '↔', '↕', '↗', '↘', '↖', '↙', '⇒', '⇐', '⇑', '⇓', '⇔', '⇕', '⟶', '⟵', '⟷', '➔',
  '➜', '➝', '➞', '➤', '➥', '↦', '↤', '⤴', '⤵', '↩', '↪', '↺', '↻', '⇢', '⇠', '⇨', '⇦', '➡', '⬅', '⬆', '⬇', '⬈',
];

const BLOCK_LABEL = { q: 'এই প্রশ্নটি', sec: 'এই শিরোনামটি', note: 'এই লেখাটি' };

// English paper: marks such as "১×১০ = ১০" are shown with English digits: "1×10 = 10"
const toEnDigits = (s) => toAscii(s);

// Paper zoom, one model for every device: 100% = the real A4 size (794 px wide), the same on a phone and on a computer.
// The buttons and Ctrl + mouse wheel move along ZOOM_STEPS; two fingers zoom freely inside the same range.
const ZOOM_MIN = 40;
const ZOOM_MAX = 250;
const ZOOM_STEPS = [40, 50, 60, 75, 90, 100, 125, 150, 175, 200, 250];
const clampZoom = (pct) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(pct)));

// the paper of a multi-copy print, the same on every device: 2 copies "one above the other" on portrait A4,
// everything else on landscape A4
const copyPaper = (copies, stack) => (copies === 2 && stack ? 'portrait' : 'landscape');

// save a preference and update its state in one go
const pref = (setter, key, value) => {
  setter(value);
  LS.set(key, String(value));
};

// সারিবদ্ধ করার আইকন (বামে / মাঝে / ডানে): তিনটি দাগ
function AlignIcon({ kind }) {
  const widths = [14, 10, 14];
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      {widths.map((w, i) => {
        const x = kind === 'left' ? 2 : kind === 'right' ? 16 - w : (18 - w) / 2;
        return <rect key={i} x={x} y={3 + i * 4} width={w} height="2" rx="1" fill="currentColor" />;
      })}
    </svg>
  );
}

export default function App() {
  const rootRef = useRef(null);
  const sheetRef = useRef(null);
  const printMultiRef = useRef(null);
  const coreRef = useRef(null);
  const [printCopies, setPrintCopies] = useState(1);
  const [printStack, setPrintStack] = useState(false); // 2 copies: false = side by side, true = one above the other
  const [busy, setBusy] = useState(false); // the PDF is being made

  // The phone's keyboard covers the bottom of the page. --kb is the keyboard's height, --vvh the visible height:
  // the floating bar (dock) rises above the keyboard and comes back down when the keyboard goes away (CSS animates it).
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const root = document.documentElement;
    let frame = 0;
    let moveTimer = 0;
    let typingTimer = 0;
    // Measures the keyboard and puts the bar on the bottom edge of what the person can see.
    //  - --kb is the height of the area the keyboard covers (0 when there is none); it only gives the page its end space.
    //  - The bar is placed by its top edge: visible bottom = vv.offsetTop + vv.height, measured from the top of the page.
    //    This works for every case: keyboard open, the visible area panned inside the page while scrolling, the address
    //    bar showing or hiding. There is no limit below which it is "not a keyboard", so there is no spot where it hangs.
    // Returns true while the bar has to be followed on every frame.
    const measure = () => {
      const covered = Math.round(window.innerHeight - vv.height);
      const keyboard = covered > 100;
      root.style.setProperty('--kb', `${keyboard ? covered : 0}px`);
      root.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
      const gap = Math.round(window.innerHeight - (vv.offsetTop + vv.height)); // visible bottom to the page's bottom
      const dock = document.querySelector('.dock-wrap');
      if (dock) {
        if (gap > 1) {
          dock.style.bottom = 'auto';
          dock.style.top = `${Math.round(vv.offsetTop + vv.height - dock.offsetHeight - 8)}px`;
        } else {
          // the visible area reaches the page's bottom: the CSS place (a few px above the bottom) is the right one
          dock.style.bottom = '';
          dock.style.top = '';
        }
      }
      return keyboard || gap > 1;
    };
    // while the keyboard is open it is measured on every frame: some browsers do not send visualViewport events
    // while the page scrolls, and then the bar would be left behind
    const frameLoop = () => {
      frame = measure() ? requestAnimationFrame(frameLoop) : 0;
    };
    const update = () => {
      if (!frame && measure()) frame = requestAnimationFrame(frameLoop);
    };
    // while the page moves, the bar is not eased, so it stays right on the keyboard's edge
    const onScroll = () => {
      root.classList.add('dock-moving');
      clearTimeout(moveTimer);
      moveTimer = setTimeout(() => root.classList.remove('dock-moving'), 250);
      update();
    };
    // a text field being focused means the keyboard is about to open (or close, when focus leaves it)
    const onFocusIn = () => {
      clearTimeout(typingTimer);
      update();
    };
    const onFocusOut = () => {
      clearTimeout(typingTimer);
      typingTimer = setTimeout(update, 300);
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('orientationchange', update);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    update();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      clearTimeout(moveTimer);
      clearTimeout(typingTimer);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('orientationchange', update);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      root.classList.remove('dock-moving');
      root.style.removeProperty('--kb');
      root.style.removeProperty('--vvh');
    };
  }, []);

  const [lang, setLang] = useState(() => LS.get('qgen-lang') || 'bn');
  const [st, setSt] = useState({});
  const [stats, setStats] = useState({ q: 0, sum: 0, declared: null });
  const [dlg, setDlg] = useState(null);
  const [notice, setNotice] = useState('');
  // the small align bar that appears only while some text is selected (where the selection is)
  const [scale, setScale] = useState(1);
  const [help, setHelp] = useState(() => LS.get('qgen-help') !== 'off');
  // tool panel: open (wide) or slim rail on desktop, drawer on phones. Groups = the open sections.
  const [side, setSide] = useState(() => window.innerWidth >= 1180 && LS.get('qgen-side') !== 'rail');
  const [groups, setGroups] = useState(() => {
    try {
      const v = JSON.parse(LS.get('qgen-groups') || 'null');
      if (Array.isArray(v)) return v;
    } catch (e) {
      /* ignore */
    }
    return window.innerWidth >= 1180 ? ['insert', 'text'] : ['insert'];
  });
  const [font, setFont] = useState(() => LS.get('qgen-font') || 'suttony');
  const [base, setBase] = useState(() => Number(LS.get('qgen-base')) || 16);
  const [orient, setOrient] = useState(() => (LS.get('qgen-orient') === 'landscape' ? 'landscape' : 'portrait'));
  
  // whole paper: 'one' column | 'two' (two equal columns, heading included) | 'twoNoHead' (heading full width, questions in 2 equal columns)
  const [pageMode, setPageMode] = useState(() => {
    let v = LS.get('qgen-pagemode');
    if (v === 'balance') v = 'two';
    if (['seq', 'seqRev', 'strict', 'strictRev', 'flow'].includes(v)) v = 'one'; // fallback for old saved flow mode
    return ['one', 'two', 'twoNoHead'].includes(v) ? v : 'one';
  });

  const [qgap, setQgap] = useState(() => (LS.get('qgen-qgap') !== null ? Number(LS.get('qgen-qgap')) : 4));
  const [lh, setLh] = useState(() => (LS.get('qgen-lh') !== null ? Number(LS.get('qgen-lh')) : 1));
  // page margins in cm, one value for each side (default 0.2 cm on every side)
  const [margins, setMargins] = useState(() => {
    try {
      const v = JSON.parse(LS.get('qgen-margins2') || 'null');
      if (v && ['t', 'r', 'b', 'l'].every((k) => typeof v[k] === 'number')) return v;
    } catch (e) {
      /* ignore */
    }
    return { t: 0.5, r: 1, b: 0.3, l: 1 };
  });
  const setMargin = (k, delta) => {
    const next = { ...margins, [k]: Math.min(5, Math.max(0, Math.round((margins[k] + delta) * 10) / 10)) };
    setMargins(next);
    LS.set('qgen-margins2', JSON.stringify(next));
  };
  const mCss = (v) => `${v}cm`;

  const fileRef = useRef(null);
  const core = () => coreRef.current;
  const D = (n) => (lang === 'en' ? String(n) : toBn(n));
  const page = PAGE[orient];
  // print options (page numbers, footer, watermark) are also shown on the paper, as the PDF will have them
  const [popts, setPopts] = useState(() => getPrintOpts());
  const [paperH, setPaperH] = useState(0);
  useEffect(() => {
    const el = sheetRef.current;
    if (el) setPaperH(el.offsetHeight);
  }, [st, orient, lang, popts, margins, pageMode]);
  const pageHpx = orient === 'landscape' ? 794 : 1123; // one A4 page at 96 px per inch
  const pageCount = Math.max(1, Math.ceil(paperH / pageHpx));
  const BN_DIG = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const digitsOf = (n) => (lang === 'en' ? String(n) : String(n).replace(/\d/g, (d) => BN_DIG[+d]));

  // font: the chosen one, or the default for the paper language
  const fontCss =
    (FONTS.find((f) => f.key === font) || {}).css || (lang === 'bn' ? BN_DEFAULT : TIMES);

  // the marks boxes follow the paper's digits: English digits on the English paper, Bangla digits on the Bangla and Math papers
  const convertMarks = useCallback((to) => {
    if (!sheetRef.current) return;
    const conv = to === 'en' ? toEnDigits : toBn;
    sheetRef.current.querySelectorAll('.qmark').forEach((i) => {
      const v = conv(i.value);
      if (v !== i.value) {
        i.value = v;
        i.setAttribute('value', v);
      }
    });
  }, []);

  

  // ---------- start the editor ----------
  useLayoutEffect(() => {
    const c = new Core(rootRef.current, {
      onState: setSt,
      onStats: setStats,
      onNotice: setNotice,
      // the "+" at the top-left of a question box: the bank opens, and the picked questions go under that box
      // a question that came from the bank, or an empty question box: the bank opens in "replace" mode,
      // so the chosen question goes INTO this box (same place), not under it
      onBankAdd: (blk) => {
        const body = blk.querySelector('.qbody');
        const empty = !(body && body.textContent.trim()) && !(body && body.querySelector('img'));
        setDlg({ type: 'bank', anchor: blk, replace: !!blk.dataset.bank || empty });
      },
      onMathEdit: (el) =>
        setDlg({
          type: 'math',
          el,
          init: {
            kind: el.dataset.kind === 'kx' ? 'tex' : el.dataset.kind || 'frac',
            tex: el.dataset.tex || '',
            whole: el.dataset.whole || '',
            num: el.dataset.num || '',
            den: el.dataset.den || '',
            val: el.dataset.val || '',
            src: el.dataset.src || '',
            npow: el.dataset.npow || '',
            dpow: el.dataset.dpow || '',
            nsub: el.dataset.nsub || '',
            dsub: el.dataset.dsub || '',
            mark: el.dataset.mark || 'hat',
            lines: el.dataset.n || '1',
          },
        }),
    });
    c.init(Core.saved() || blankDoc());
    coreRef.current = c;
    return () => {
      c.destroy();
      coreRef.current = null;
    };
  }, []);

  useEffect(() => {
    LS.set('qgen-lang', lang);
    if (coreRef.current) coreRef.current.setLang(lang);
    convertMarks(lang);
  }, [lang, convertMarks]);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(''), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  // fit the A4 sheet to the width of the work area (never above 100%, never below the minimum zoom)
  useEffect(() => {
    const fit = () => {
      const ap = document.querySelector('.app');
      let avail = window.innerWidth - 16;
      if (ap) {
        const cs = window.getComputedStyle(ap);
        // on a phone the layout width can grow to fit the wide sheet, so the real screen width caps it
        const full = Math.min(ap.clientWidth, window.screen.width || ap.clientWidth);
        avail = full - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      }
      setScale(Math.max(ZOOM_MIN / 100, Math.min(1, avail / page.px)));
    };
    fit();
    window.addEventListener('resize', fit);
    const ap = document.querySelector('.app');
    const ro = typeof ResizeObserver !== 'undefined' && ap ? new ResizeObserver(fit) : null;
    if (ro) ro.observe(ap);
    return () => { window.removeEventListener('resize', fit); if (ro) ro.disconnect(); };
  }, [page.px]);
  

  // paper zoom: 0 = fit the screen width (the default); otherwise a percentage the teacher chose
  const [zoomPct, setZoomPct] = useState(() => {
    try {
      return Number(localStorage.getItem('qgen-zoom')) || 0;
    } catch (e) {
      return 0;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('qgen-zoom', String(zoomPct));
    } catch (e) {
      /* private mode: the zoom just is not remembered */
    }
  }, [zoomPct]);
  const zoomNow = zoomPct ? zoomPct / 100 : scale;

  // every page is a sheet of its own: the text runs on to the next page when the page is full,
  // 1 column = one wide column per page, the two-column modes = left column, then right, then the next page
  useEffect(() => {
    if (!coreRef.current) return;
    const cmPx = 37.795;
    coreRef.current.setFlow('lr', {
      cols: pageMode === 'one' ? 1 : 2,
      pageH: orient === 'landscape' ? 794 : 1123,
      mt: margins.t * cmPx,
      mb: margins.b * cmPx,
      split: true,
      headInCols: pageMode === 'two',
    });
  }, [pageMode, orient, margins, base, lh, qgap, font, lang]);
  // dir > 0: the next bigger step, dir < 0: the next smaller step (from any zoom, even the fitted one)
  const zoomStep = (dir) => {
    const cur = Math.round(zoomNow * 100);
    const next = dir > 0 ? ZOOM_STEPS.find((z) => z > cur) : [...ZOOM_STEPS].reverse().find((z) => z < cur);
    setZoomPct(clampZoom(next === undefined ? cur : next));
  };

  // two fingers on the paper zoom it in / out, centred between the fingers (pinch)
  const zoomRef = useRef(zoomNow);
  zoomRef.current = zoomNow;
  const [pinching, setPinching] = useState(false);
  useEffect(() => {
    const touches = new Map();
    let start = null;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const app = () => document.querySelector('.app');
    const wrap = () => document.querySelector('.sheet-wrap');
    const down = (e) => {
      if (e.pointerType !== 'touch') return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        start = { d: dist(a, b), z: zoomRef.current };
        window.qgenPinch = true; // the editor leaves the paper alone while the fingers zoom it
        setPinching(true);
      }
    };
    const move = (e) => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size !== 2 || !start || !start.d) return;
      const [a, b] = [...touches.values()];
      const m = mid(a, b);
      const zOld = zoomRef.current;
      const zNew = clampZoom(start.z * (dist(a, b) / start.d) * 100) / 100;
      if (Math.abs(zNew - zOld) < 0.005) return;
      // keep the point under the fingers where it is: remember it in paper units first
      const ap = app();
      const w = wrap();
      const ar = ap ? ap.getBoundingClientRect() : null;
      const wr = w ? w.getBoundingClientRect() : null;
      const cx = ar ? (ap.scrollLeft + (m.x - ar.left)) / zOld : 0;
      const cy = wr ? (window.scrollY + m.y - (wr.top + window.scrollY)) / zOld : 0;
      setZoomPct(Math.round(zNew * 100));
      requestAnimationFrame(() => {
        const ap2 = app();
        if (ap2 && ar) ap2.scrollLeft = cx * zNew - (m.x - ar.left);
        if (wr) window.scrollTo(0, wr.top + window.scrollY + cy * zNew - m.y);
      });
    };
    const up = (e) => {
      touches.delete(e.pointerId);
      if (touches.size < 2) {
        start = null;
        window.qgenPinch = false;
        setPinching(false);
      }
    };
    // Ctrl + mouse wheel (or a trackpad pinch) zooms the paper along the same steps as the buttons
    const wheel = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const cur = Math.round(zoomRef.current * 100);
      const next = e.deltaY < 0 ? ZOOM_STEPS.find((z) => z > cur) : [...ZOOM_STEPS].reverse().find((z) => z < cur);
      if (next !== undefined) setZoomPct(clampZoom(next));
    };
    window.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('wheel', wheel);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.qgenPinch = false;
    };
  }, []);

  // a click on empty paper (not on text, a number, a picture, a table or a button) drops the picks,
  // so the small action row (line delete, block move, picture...) goes away too
  useEffect(() => {
    const blank = (e) => {
      const t = e.target;
      if (!(t instanceof Element) || !t.closest('.pm') || !coreRef.current) return;
      if (t.closest('.host, .qno, .qmark, .ctxdock, .dock-wrap, .ansrow, .omr, .tbox, .mi, img, .shape, table, button, input, select, textarea, a')) return;
      e.preventDefault();
      const sel = window.getSelection();
      if (sel) sel.removeAllRanges();
      coreRef.current.clearPicks();
    };
    window.addEventListener('mousedown', blank);
    return () => window.removeEventListener('mousedown', blank);
  }, []);

  // ---------- actions ----------
  // The PDF is drawn inside the app at a fixed A4 size (pdfExport.js), so it is the same on a phone and on a computer.
  const layoutRef = useRef(null);
  layoutRef.current = { orient, margins };
  // the PDF's file name, from the paper's header: the short subject and class, e.g. "বাংলা-৬ষ্ঠ.pdf"
  const pdfFileName = () => {
    const field = (label) => {
      const row = Array.from(sheetRef.current?.querySelectorAll('.mrow') || []).find((r) => r.querySelector('.lb.en')?.textContent.trim().startsWith(label));
      return row?.querySelector('.val')?.textContent.trim() || '';
    };
    const subject = field('Subject').split(/\s+/)[0] || '';
    const cls = field('Class').replace(/শ্রেণি|Class|class/gi, '').replace(/\s+/g, '');
    const base = [subject, cls].filter(Boolean).join('-').replace(/[\\/:*?"<>|]/g, '') || 'question-paper';
    return `${base}.pdf`;
  };
  // PDF = ব্রাউজারের প্রিন্ট (প্রিভিউ ও "Save as PDF" ব্রাউজারের প্রিন্ট ডায়ালগে)
  const doPrint = useCallback((copies = 1, stack = false) => {
    const stacked = copies === 2 && stack;
    setPrintCopies(copies);
    setPrintStack(stacked);
    setDlg(null);
    core() && core().flush();
    const { orient: o, margins: m } = layoutRef.current;
    printInBrowser({
      sheet: sheetRef.current,
      landscape: o === 'landscape',
      margins: m,
      copies,
      stacked,
      print: getPrintOpts(),
      title: pdfFileName().replace(/\.pdf$/, ''), // the saved file's name: class and subject
    });
  }, []);

  // how big each copy will print (for the warning in the print dialog)
  const estimateCopies = useCallback(
    (copies, stack) =>
      estimateCopyPercent({
        sheet: sheetRef.current,
        host: printMultiRef.current,
        copies,
        stacked: copies === 2 && stack,
        margins: layoutRef.current.margins,
      }),
    [],
  );

  // open a saved paper in the editor (its own text, and its language)
  const openPaper = (rec) => {
    if (!window.confirm(`এখনকার পেপারের লেখা বদলে "${rec.name}" খুলবে। চালিয়ে যাবেন?`)) return;
    core().load(rec.html);
    setLang(rec.lang);
    convertMarks(rec.lang);
    setDlg(null);
  };

  const askPrint = () => setDlg({ type: 'print' });

  // back to the default settings: font, sizes, page, margins and gaps. The paper's own text is not changed.
  const resetSettings = () => {
    if (!window.confirm('সব সেটিং ডিফল্টে ফিরবে: ফন্ট, মাপ, পেজ, মার্জিন ও ফাঁক। লেখা বদলাবে না। চালিয়ে যাবেন?')) return;
    pref(setFont, 'qgen-font', 'suttony');
    pref(setBase, 'qgen-base', 16);
    pref(setOrient, 'qgen-orient', 'portrait');
    pref(setPageMode, 'qgen-pagemode', 'one');
    pref(setQgap, 'qgen-qgap', 4);
    pref(setLh, 'qgen-lh', 1);
    setZoomPct(0);
    const d = { t: 0.5, r: 1, b: 0.3, l: 1 };
    setMargins(d);
    LS.set('qgen-margins2', JSON.stringify(d));
    if (core()) core().styleHeader('fontSize', '20px');
  };

  const newPaper = () => {
    if (window.confirm('সব লেখা মুছে নতুন খালি পেপার শুরু করবেন?')) {
      core().load(blankDoc());
      convertMarks(lang);
    }
  };

  const loadSample = () => {
    if (window.confirm('উদাহরণ পেপার লোড করলে এখনকার লেখা বদলে যাবে। চালিয়ে যাবেন?')) {
      core().load(sampleDoc());
      convertMarks(lang);
    }
  };

  const setHelpOn = (on) => {
    setHelp(on);
    LS.set('qgen-help', on ? 'on' : 'off');
  };
  const closeHelp = () => setHelpOn(false);
  const toggleHelp = () => setHelpOn(!help);

  const mismatch = stats.declared != null && stats.sum > 0 && stats.declared !== stats.sum;

  const onSheetInput = (e) => {
    const t = e.target;
    if (!(t.classList && t.classList.contains('qmark'))) return;
    const conv = lang === 'en' ? toEnDigits : toBn;
    const v = conv(t.value);
    if (v !== t.value) {
      const pos = t.selectionStart;
      t.value = v;
      try { t.setSelectionRange(pos, pos); } catch (err) { /* keep the caret at the end */ }
    }
    t.setAttribute('value', v);
  };

  // the small box inside the left edge of a heading line picks it (for the heading style menu)
  const onSheetClick = (e) => {
    const line = e.target.closest && e.target.closest('.hdr > .line');
    if (!line) return;
    const r = line.getBoundingClientRect();
    if (e.clientX >= r.left + 3 && e.clientX <= r.left + 19) line.classList.toggle('picked');
  };

  // small − / + control used for gaps
  const Step = ({ label, text, onDec, onInc }) => (
    <span className="step">
      <span className="tb-label">{label}</span>
      <Btn className="small" title="কমান" onClick={onDec}>−</Btn>
      <span className="step-val">{text}</span>
      <Btn className="small" title="বাড়ান" onClick={onInc}>+</Btn>
    </span>
  );

  // the font and size of the selected text, shown in the two drop-downs.
  // one font / size = that one; several = "মিশ্র" with the list of them
  const fontOf = (name) => FONTS.find((f) => f.css.split(',')[0].replace(/["']/g, '').trim() === name);
  const selFontInfo = (() => {
    const names = st.selFonts || [];
    if (!names.length) return { value: '', note: null };
    if (names.length > 1) return { value: 'mixed', note: { v: 'mixed', t: `মিশ্র: ${names.join(', ')}` } };
    const f = fontOf(names[0]);
    if (f) return { value: f.css, note: null };
    return { value: 'other', note: { v: 'other', t: names[0] } };
  })();
  const selFontValue = selFontInfo.value;
  const selSizeInfo = (() => {
    const list = st.selSizes || [];
    if (!list.length) return { value: '', note: null };
    if (list.length > 1) return { value: 'mixed', note: { v: 'mixed', t: `মিশ্র: ${list.map((n) => D(n)).join(', ')}` } };
    const n = list[0];
    if (SIZES.includes(n)) return { value: String(n), note: null };
    return { value: 'other', note: { v: 'other', t: `${D(n)}` } };
  })();

  // ---------- tool panel (layout only, no editor logic) ----------
  // the panels keep the caret in the paper: a press on a button must not take the focus away
  const keepCaret = (e) => {
    const t = e.target;
    if (t.scrollHeight > t.clientHeight && e.nativeEvent.offsetX >= t.clientWidth) return; // scrollbar
    if (!['INPUT', 'SELECT', 'TEXTAREA', 'OPTION'].includes(t.tagName)) e.preventDefault();
  };
  const changeSide = (v) => {
    setSide(v);
    if (window.innerWidth >= 1180) LS.set('qgen-side', v ? 'open' : 'rail');
  };
  const toggleGroup = (id) => {
    const has = groups.includes(id);
    const phone = window.innerWidth < 1180;
    const next = phone ? (has ? [] : [id]) : !side ? (has ? groups : [...groups, id]) : has ? groups.filter((g) => g !== id) : [...groups, id];
    setGroups(next);
    LS.set('qgen-groups', JSON.stringify(next));
    if (!side) changeSide(true); // from the slim rail: open the panel on that group
  };
  // phones: the panel is a drawer, so it closes after a big action button (not after a drop-down item)
  const autoClose = (e) => {
    if (window.innerWidth < 1180 && e.target.closest('.tile') && !e.target.closest('.menu')) setSide(false);
  };
  // the action row and the question's own highlight go together: both only while the teacher works in the paper
  const hasCtx =
    !!(st.inPaper || st.img) &&
    !!(st.blk || st.tbox || st.img || st.math || st.inTable || st.hdr);

  return (
    <div className={`app ${side ? 'side-open' : 'side-rail'}`}>
      {/* the browser print dialog uses this page size */}
      <style>{`@page { size: A4 ${printCopies > 1 ? copyPaper(printCopies, printStack) : orient}; margin: ${printCopies > 1 ? '0' : `${mCss(margins.t)} ${mCss(margins.r)} ${mCss(margins.b)} ${mCss(margins.l)}`}; }`}</style>

      <header className="topbar" onMouseDown={keepCaret}>
        <button
          type="button"
          className="icon-btn"
          title={side ? 'টুলবার ছোট করুন' : 'টুলবার খুলুন'}
          aria-label={side ? 'টুলবার ছোট করুন' : 'টুলবার খুলুন'}
          aria-expanded={side}
          onClick={() => changeSide(!side)}
        >
          <Icon name="panel" size={20} />
        </button>
        <div className="brand">
          <span className="brand-mark">
            <Icon name="doc" size={18} />
          </span>
          <div className="brand-t">
            <h1>প্রশ্নপত্র তৈরি</h1>
            <span className="top-sub">A4 পেপারে সরাসরি লিখুন, শেষে PDF করুন</span>
          </div>
        </div>

        <div className="status" role="status">
          <span className="chip">
            <span className="lg">মোট </span>প্রশ্ন <b>{D(stats.q)}টি</b>
          </span>
          <span className="chip sum-chip">
            নম্বর <span className="lg">যোগফল </span>
            <b>{D(stats.sum)}</b>
          </span>
          {mismatch && (
            <span className="chip warn-chip">⚠ পূর্ণমান {D(stats.declared)} লেখা আছে, কিন্তু যোগফল {D(stats.sum)}</span>
          )}
          {stats.sum > 0 && (stats.declared == null || mismatch) && (
            <Btn className="small total-fix" title="পূর্ণমানের ঘরে যোগফল বসান" onClick={() => core().setTotal(D(stats.sum))}>
              পূর্ণমান {D(stats.sum)} করুন
            </Btn>
          )}
        </div>

        <div className="top-actions">
          <Btn title="আগের অবস্থায় ফিরুন (Ctrl+Z)" onClick={() => core().undo()}>
            <Icon name="undo" />
            <span className="lbl">ফিরুন</span>
          </Btn>
          <Btn title="আবার করুন (Ctrl+Y)" onClick={() => core().redo()}>
            <Icon name="redo" />
            <span className="lbl">আবার</span>
          </Btn>
          <span className="sep" />
          <Btn className="primary" title="PDF বানান বা প্রিন্ট করুন" onClick={askPrint}>
            <Icon name="print" />
            <span className="lbl">PDF / প্রিন্ট</span>
          </Btn>
        </div>
      </header>

      <div className={`scrim ${side ? 'show' : ''}`} onClick={() => changeSide(false)} />

      <aside className={`side ${side ? 'open' : 'rail'}`} aria-label="টুলবার" onMouseDown={keepCaret} onClick={autoClose}>
        <div className="side-head">
          <b>টুলবার</b>
          <button type="button" className="tbtn" onClick={() => changeSide(false)}>বন্ধ</button>
        </div>
        <div className="side-scroll">
          <Group title="যোগ করুন" icon="plusSquare" open={groups.includes('insert')} onToggle={() => toggleGroup('insert')}>
            <div className="tiles">
              <Btn className="tile accent big" title="নতুন প্রশ্ন যোগ করুন" onClick={() => core().addBlock('q')}>
                <Icon name="plus" />
                <span>প্রশ্ন যোগ</span>
              </Btn>
              <Btn className="tile" title="উদ্দীপকসহ সৃজনশীল প্রশ্ন (ক, খ, গ, ঘ)" onClick={() => core().addBlock('cq')}>
                <Icon name="list" />
                <span>সৃজনশীল</span>
              </Btn>
              <Btn className="tile set-btn" title="ক / খ সেট চালু বা বন্ধ করুন" onClick={() => core().toggleSets()}>
                <Icon name="frame" />
                <span>সেট</span>
              </Btn>
              <Btn className="tile sheet-btn" title="সময়, পূর্ণমান ও নিচের দাগ মুছে ফেলে নতুন শীট; আবার চাপলে ফিরে আসবে" onClick={() => core().toggleSheetMeta()}>
                <Icon name="plus" />
                <span>শীট</span>
              </Btn>
              <Btn className="tile" title="বিভাগের শিরোনাম (যেমন: ক বিভাগ)" onClick={() => core().addBlock('sec')}>
                <Icon name="heading" />
                <span>বিভাগ</span>
              </Btn>
              <Btn className="tile" title="MCQ এর বৃত্ত শীট: রোল, রেজিস্ট্রেশন নম্বর ও উত্তরের বৃত্ত" onClick={() => setDlg({ type: 'omr' })}>
                <Icon name="frame" />
                <span>OMR শীট</span>
              </Btn>
              <Btn className="tile" title="নির্দেশনা বা যেকোনো লেখা" onClick={() => core().addBlock('note')}>
                <Icon name="note" />
                <span>লেখা</span>
              </Btn>
              <Menu stay label={<><Icon name="list" /><span>ক. খ. গ.</span></>} title="উপ-প্রশ্ন বা MCQ অপশন">
                {(close) => (
                  <>
                    <div className="menu-hint">প্রশ্নের ভেতরে ক্লিক করে বাছুন। আবার বাছলে বন্ধ হবে।</div>
                    {SUBLISTS.map(([k, ex, desc]) => (
                      <button
                        key={k}
                        type="button"
                        className="menu-item"
                        // the style the caret's list already has stays marked; choosing it again takes the list away
                        style={st.subKind === k ? { background: 'var(--accent-soft)', fontWeight: 700 } : undefined}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          core().subList(k);
                          close();
                        }}
                      >
                        <b>{ex}</b>
                        <small>{desc}</small>
                      </button>
                    ))}
                  </>
                )}
              </Menu>
              <Menu label={<><Icon name="list" /><span>অপশন কলাম</span></>} title="অপশনের তালিকা ১ কলাম না ২ কলামে">
                {(close) => (
                  <>
                    <div className="menu-hint">যে অপশনের তালিকায় ক্লিক করবেন, সেটি এই কলাম-সংখ্যায় সাজবে।</div>
                    {[1, 2].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className="menu-item"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          core().olCols(n);
                          close();
                        }}
                      >
                        <b>{n === 1 ? '১ কলাম' : '২ কলাম'}</b>
                        <small>{n === 1 ? 'উপর-নিচে এক সারিতে' : 'বাঁ-ডান, দুই কলামে'}</small>
                      </button>
                    ))}
                  </>
                )}
              </Menu>
            </div>
            <div className="sub">গণিত ও চিহ্ন</div>
            <div className="tiles c2">
              <Btn
                className="tile"
                title="ভগ্নাংশ বা বর্গমূল"
                onClick={() => setDlg({ type: 'math', el: null, init: { kind: 'tex', tex: '', whole: '', num: '', den: '', val: '' } })}
              >
                <Icon name="fraction" />
                <span>ভগ্নাংশ / √</span>
              </Btn>
              <Menu label={<><Icon name="omega" /><span>চিহ্ন</span></>} title="গণিত ও বিশেষ চিহ্ন" wide>
                {() => (
                  <div className="symgrid">
                    {SYMBOLS.map((s) => (
                      <button key={s} type="button" className="sym" onClick={() => core().insertText(s)}>
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </Menu>
              <Btn className="tile" title="শূন্যস্থান ………" onClick={() => core().insertText('………')}>
                <Icon name="dots" />
                <span>শূন্যস্থান</span>
              </Btn>
              <Menu label={<><Icon name="arrow" /><span>অ্যারো ও আকার</span></>} title="অ্যারো, আকার বা রেখা বসান (বড়-ছোট করা যায়)" wide>
                {() => (
                  <div>
                    <div className="symhead">অক্ষরের অ্যারো (লেখার ভিতরে)</div>
                    <div className="symgrid">
                      {ARROWS.map((a) => (
                        <button key={a} type="button" className="sym" onClick={() => core().insertText(a)}>
                          {a}
                        </button>
                      ))}
                    </div>
                    <div className="symhead">আকার ও আঁকা অ্যারো (বড়-ছোট করা যায়)</div>
                    <div className="shapegrid">
                      {SHAPES.map((s) => (
                        <button
                          key={s.key}
                          type="button"
                          className="sym shapebtn"
                          title={s.label}
                          aria-label={s.label}
                          onClick={() => core().insertShape(s.key)}
                        >
                          <span
                            className="shico"
                            style={{
                              width: `${Math.round((26 * s.w) / Math.max(s.w, s.h))}px`,
                              height: `${Math.round((26 * s.h) / Math.max(s.w, s.h))}px`,
                            }}
                            dangerouslySetInnerHTML={{
                              __html: `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${s.svg}</svg>`,
                            }}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </Menu>
            </div>
            <div className="sub">টেবিল ও ছবি</div>
            <div className="tiles">
              <Btn className="tile" title="টেবিল যোগ করুন" onClick={() => core() && (core().ensureSel(), setDlg({ type: 'table' }))}>
                <Icon name="table" />
                <span>টেবিল</span>
              </Btn>
              <Btn className="tile" title="টেক্সট বক্স: শেষ ক্লিক বা লেখার কার্সার যেখানে ছিল সেখানে বসবে" onClick={() => core().armTextBox()}>
                <Icon name="textbox" />
                <span>টেক্সট বক্স</span>
              </Btn>
              <Btn
                className="tile"
                title="ছবি বসান (প্রশ্ন, লেখা বা টেবিলের ঘরে)"
                onClick={() => {
                  if (core().rememberCaret() && fileRef.current) fileRef.current.click();
                }}
              >
                <Icon name="image" />
                <span>ছবি</span>
              </Btn>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files && e.target.files[0];
                e.target.value = '';
                if (f) core().addImage(f);
              }}
            />
          </Group>

          <Group title="লেখা" icon="type" open={groups.includes('text')} onToggle={() => toggleGroup('text')}>
            <div className="stack">
              <select
                className="fontsel"
                value={font}
                onChange={(e) => pref(setFont, 'qgen-font', e.target.value)}
                title="পুরো পেপারের ফন্ট"
              >
                <option value="">ফন্ট: ডিফল্ট</option>
                {FONTS.map((f) => (
                  <option key={f.key} value={f.key}>{f.label}</option>
                ))}
              </select>
              <select
                className="basesel"
                value={base}
                onChange={(e) => pref(setBase, 'qgen-base', Number(e.target.value))}
                title="পুরো পেপারের মূল লেখার মাপ"
              >
                {BASES.map((s) => (
                  <option key={s} value={s}>মূল মাপ {D(s)}</option>
                ))}
              </select>
              <Menu label={<><Icon name="heading" /><span>হেডার</span></>} title="শিরোনামের লাইনগুলো (স্কুল, সেকশন, পরীক্ষা) একসাথে বদলান">
                {() => (
                  <>
                    <div className="menu-hint">
                      কারসর যে শিরোনাম লাইনে থাকবে শুধু সেটি বদলাবে। একসাথে সব লাইন বদলাতে "সব লাইন বাছুন" চাপুন।
                    </div>
                    <div className="menu-row">
                      <button type="button" className="tbtn small" onClick={() => core().selectHeader(true)}>সব লাইন বাছুন</button>
                      <button type="button" className="tbtn small" onClick={() => core().selectHeader(false)}>বাছাই তুলুন</button>
                    </div>
                    <div className="menu-row">
                      <Btn title="বামে" onClick={() => core().styleHeader('textAlign', 'left')}>⇤ বাম</Btn>
                      <Btn title="মাঝে" onClick={() => core().styleHeader('textAlign', 'center')}>↔ মাঝ</Btn>
                      <Btn title="ডানে" onClick={() => core().styleHeader('textAlign', 'right')}>⇥ ডান</Btn>
                      <Btn title="বোল্ড বা সাধারণ" onClick={() => core().headerBold()}><b>B</b></Btn>
                    </div>
                    <div className="menu-row">
                      <select
                        className="sizesel"
                        value=""
                        onChange={(e) => e.target.value && core().styleHeader('fontSize', `${e.target.value}px`)}
                        title="শিরোনামের লেখার মাপ"
                      >
                        <option value="">লেখার মাপ বাছুন</option>
                        {SIZES.map((s) => (
                          <option key={s} value={s}>{D(s)}</option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </Menu>
            </div>
            <div className="sub">নির্বাচিত লেখা</div>
            <div className="seg fill">
                <Btn title="বোল্ড (Ctrl+B)" active={st.bold} onClick={() => core().exec('bold')}><b>B</b></Btn>
                <Btn title="ইটালিক (Ctrl+I)" active={st.italic} onClick={() => core().exec('italic')}><i>I</i></Btn>
                <Btn title="আন্ডারলাইন (Ctrl+U)" active={st.underline} onClick={() => core().exec('underline')}><u>U</u></Btn>
                <Btn title="ঘাত / উপরে ছোট (x²)" active={st.sup} onClick={() => core().exec('superscript')}>x<sup>২</sup></Btn>
                <Btn title="নিচে ছোট (H₂O)" active={st.sub} onClick={() => core().exec('subscript')}>x<sub>২</sub></Btn>
            </div>
            <div className="stack">
              <span className="pick">
                <span className="tb-label" title="সিলেক্ট করা লেখার মাপ">তোমার সিলেক্ট করা লেখার মাপঃ</span>
                <select
                  className="sizesel"
                  value={selSizeInfo.value}
                  onChange={(e) => e.target.value && core().fontSize(`${e.target.value}px`)}
                  title="লেখার মাপ (লেখা সিলেক্ট করে বদলান)"
                >
                  <option value="">সিলেক্ট করা লেখার মাপ</option>
                  {selSizeInfo.note && <option value={selSizeInfo.note.v} disabled>{selSizeInfo.note.t}</option>}
                  {SIZES.map((s) => (
                    <option key={s} value={s}>{D(s)}</option>
                  ))}
                </select>
              </span>
              <span className="pick">
                <span className="tb-label" title="সিলেক্ট করা লেখার ফন্ট">তোমার সিলেক্ট করা লেখার ফন্টঃ</span>
                <select
                  className="fontsel"
                  value={selFontValue}
                  onChange={(e) => e.target.value && core().fontFace(e.target.value)}
                  title="সিলেক্ট করা লেখার ফন্ট (বাংলা বা ইংরেজি অংশ আলাদা ফন্টে লেখা যায়)"
                >
                  <option value="">সিলেক্ট করা লেখার ফন্ট</option>
                  {selFontInfo.note && <option value={selFontInfo.note.v} disabled>{selFontInfo.note.t}</option>}
                  <option value="inherit">পেপারের ডিফল্ট ফন্ট</option>
                  {FONTS.map((f) => (
                    <option key={f.key} value={f.css}>{f.label}</option>
                  ))}
                </select>
              </span>
            </div>
            <div className="fld">
              <span className="fld-l">লাইনের ফাঁক</span>
              <div className="seg fill">
                <Btn title="লাইনের ফাঁক কমান (সিলেক্ট করা লেখা)" onClick={() => core().lineHeight(-0.1)}>↕ কম</Btn>
                <Btn title="লাইনের ফাঁক বাড়ান (সিলেক্ট করা লেখা)" onClick={() => core().lineHeight(0.1)}>↕ বেশি</Btn>
              </div>
            </div>
          </Group>

          <Group title="পেজ" icon="page" open={groups.includes('page')} onToggle={() => toggleGroup('page')}>
            <div className="fld">
              <span className="fld-l">দিক</span>
              <div className="seg fill">
                <Btn
                  active={orient === 'portrait'}
                  title="লম্বা পেজ (পোর্ট্রেট)"
                  onClick={() => pref(setOrient, 'qgen-orient', 'portrait')}
                >
                  লম্বা
                </Btn>
                <Btn
                  active={orient === 'landscape'}
                  title="আড়াআড়ি পেজ (ল্যান্ডস্কেপ)"
                  onClick={() => pref(setOrient, 'qgen-orient', 'landscape')}
                >
                  আড়াআড়ি
                </Btn>
              </div>
            </div>
            <div className="fld">
              <span className="fld-l">জুম</span>
              <div className="ctl-row">
                <div className="seg">
                  <Btn title="কাগজ ছোট করুন" onClick={() => zoomStep(-1)}>−</Btn>
                  <span className="tb-hint">{Math.round(zoomNow * 100)}%</span>
                  <Btn title="কাগজ বড় করুন, মোবাইলে লেখা ও বস্তু বাছাই সহজ হবে" onClick={() => zoomStep(1)}>+</Btn>
                </div>
                <Btn active={!zoomPct} title="পর্দার চওড়া অনুযায়ী কাগজ মানানসই করুন" onClick={() => setZoomPct(0)}>মানানসই</Btn>
              </div>
            </div>
            <div className="ctl-row">
              <Menu label={<><Icon name="columns" /><span>কলাম</span></>} title="পুরো পেপার কত কলামে সাজানো হবে">
                {(close) => {
                  const pick = (mode) => {
                    pref(setPageMode, 'qgen-pagemode', mode);
                    close();
                  };
                  const item = (mode, title) => (
                    <button type="button" className={`menu-item ${pageMode === mode ? 'on' : ''}`} onClick={() => pick(mode)}>
                      <b>{title}</b>
                    </button>
                  );
                  return (
                    <>
                      {item('one', '১ কলাম')}
                      <button type="button" className="menu-item" onClick={() => { core().selCols(2); close(); }}>
                        <b>২ কলাম (সিলেক্টেড লেখা)</b>
                        <small>লেখা সিলেক্ট করে বাছুন, শুধু ওই অংশ ২ কলামে যাবে</small>
                      </button>
                      <button type="button" className="menu-item" onClick={() => { core().selCols(1); close(); }}>
                        <b>সিলেক্টেড লেখা ১ কলামে</b>
                        <small>২ কলামে বসানো লেখাটি আবার সাধারণ হবে</small>
                      </button>
                      {item('two', 'শিরোনামসহ ২ কলাম')}
                      {item('twoNoHead', 'শিরোনাম ছাড়া ২ কলাম')}
                    </>
                  );
                }}
              </Menu>
              <Menu label={<><Icon name="frame" /><span>মার্জিন</span></>} title="পেজের চার দিকের ফাঁক (সেমি)">
                {() => (
                  <>
                    <div className="menu-hint">
                      প্রতি দিকে সেমি। প্রিন্টার অনেক সময় খুব কম ফাঁক (০.২ সেমি) কেটে দেয়। ছাপার আগে প্রিভিউতে দেখে নিন।
                    </div>
                    <div className="margin-grid">
                      {[['t', 'উপর'], ['b', 'নিচ'], ['l', 'বাম'], ['r', 'ডান']].map(([k, lb]) => (
                        <span key={k} className="margin-cell">
                          <span className="tb-label">{lb}</span>
                          <Btn className="small" title="কমান" onClick={() => setMargin(k, -0.1)}>−</Btn>
                          <span className="step-val">{D(margins[k].toFixed(1))}</span>
                          <Btn className="small" title="বাড়ান" onClick={() => setMargin(k, 0.1)}>+</Btn>
                        </span>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="menu-item"
                      onClick={() => {
                        const d = { t: 0.4, r: 1, b: 0.2, l: 1 };
                        setMargins(d);
                        LS.set('qgen-margins2', JSON.stringify(d));
                      }}
                    >
                      <b>ডিফল্ট: উপর ০.৪ - নিচ ০.২, ডান-বাম ১ সেমি</b>
                      <small>চার দিকে সমান ফাঁক</small>
                    </button>
                  </>
                )}
              </Menu>
            </div>
            <div className="stack">
              <Step
                label="প্রশ্নের ফাঁক"
                text={`${D(qgap)} px`}
                onDec={() => pref(setQgap, 'qgen-qgap', Math.max(0, qgap - 2))}
                onInc={() => pref(setQgap, 'qgen-qgap', Math.min(40, qgap + 2))}
              />
              <Step
                label="লাইনের ফাঁক"
                text={D(lh.toFixed(1))}
                onDec={() => pref(setLh, 'qgen-lh', Math.max(1.2, Number((lh - 0.1).toFixed(1))))}
                onInc={() => pref(setLh, 'qgen-lh', Math.min(2.6, Number((lh + 0.1).toFixed(1))))}
              />
            </div>
          </Group>

          <Group title="ফাইল ও ভাষা" icon="doc" open={groups.includes('file')} onToggle={() => toggleGroup('file')}>
            <div className="tiles c2">
              <Btn className="tile" title="নতুন খালি পেপার" onClick={newPaper}>
                <Icon name="filePlus" />
                <span>নতুন পেপার</span>
              </Btn>
              <Btn className="tile" title="উদাহরণ পেপার দেখুন" onClick={loadSample}>
                <Icon name="doc" />
                <span>উদাহরণ</span>
              </Btn>
              <Btn
                className="tile"
                title="পেপার সেভ করে রাখুন, আবার খুলুন, অথবা ফাইলে নিন বা ফাইল থেকে আনুন"
                onClick={() => setDlg({ type: 'papers', name: pdfFileName().replace(/\.pdf$/, '') })}
              >
                <Icon name="copy" />
                <span>সেভ করা পেপার</span>
              </Btn>
              <Btn
                className="tile"
                title="স্কুলের নাম ও ঠিকানা সেভ করে রাখুন, এক ক্লিকে শিরোনামে বসান"
                onClick={() => setDlg({ type: 'school', current: core().headerInfo() })}
              >
                <Icon name="heading" />
                <span>স্কুলের টেমপ্লেট</span>
              </Btn>
              <Btn
                className="tile"
                title="পেজ নম্বর, ফুটার, ওয়াটারমার্ক এবং উত্তরপত্রের নাম/রোল/শাখার ঘর"
                onClick={() => setDlg({ type: 'printopts', answerFields: core().hasAnswerFields() })}
              >
                <Icon name="panel" />
                <span>ছাপার অপশন</span>
              </Btn>
            </div>
            <div className="fld">
              <span className="fld-l">পেপারের ভাষা</span>
              <select
                className="langsel"
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                title="পেপারের ভাষা: প্রশ্ন নম্বর ও ফন্ট বদলাবে"
              >
                <option value="bn">বাংলা পেপার (১। ২। ৩।)</option>
                <option value="en">English Paper (1. 2. 3.)</option>
                <option value="math">গণিত (বাংলা নম্বর, Times ফন্ট)</option>
              </select>
            </div>
            <div className="stack">
              <Btn className="wide" title="সব সেটিং ডিফল্টে ফিরবে (ফন্ট, মাপ, পেজ, মার্জিন). লেখা বদলাবে না" onClick={resetSettings}>
                <Icon name="reset" />
                <span>ডিফল্ট সেটিং</span>
              </Btn>
              <Btn className="wide" title="কিভাবে ব্যবহার করবেন, দেখান বা লুকান" active={help} onClick={toggleHelp}>
                <Icon name="help" />
                <span>নির্দেশনা</span>
              </Btn>
            </div>
          </Group>
        </div>
      </aside>

      {hasCtx && (
        <div className="dock-wrap">
          <div className="ctxdock" onMouseDown={keepCaret}>
            {st.hdr && !st.blk && (
              <div className="ctx-row">
                <span className="tb-label">শিরোনাম:</span>
                <Btn className="danger" title="বাছাই করা শিরোনাম লাইন (বা যেখানে কারসর) মুছুন" onClick={() => core().headerDelete()}>✕ লাইন মুছুন</Btn>
              </div>
            )}
            {st.blk && (
              <div className="ctx-row">
                <span className="tb-label">{BLOCK_LABEL[st.blk] || 'এই অংশটি'}:</span>
                <Btn title="উপরে সরান" onClick={() => core().moveBlock(-1)}>↑ উপরে</Btn>
                <Btn title="নিচে সরান" onClick={() => core().moveBlock(1)}>↓ নিচে</Btn>
                <Btn title="কপি করুন" onClick={() => core().duplicateBlock()}>⧉ কপি</Btn>
                <Btn className="danger" title="মুছে ফেলুন" onClick={() => core().deleteBlock()}>✕ মুছুন</Btn>
              </div>
            )}
            {st.blk && (
              <div className="ctx-row">
                <span className="tb-label">আগে / পরে ফাঁক:</span>
                <Btn title="উপরের ফাঁক কমান" onClick={() => core().spaceBlock('top', -4)}>উপরে −</Btn>
                <Btn title="উপরের ফাঁক বাড়ান" onClick={() => core().spaceBlock('top', 4)}>উপরে +</Btn>
                <Btn title="নিচের ফাঁক কমান" onClick={() => core().spaceBlock('bottom', -4)}>নিচে −</Btn>
                <Btn title="নিচের ফাঁক বাড়ান" onClick={() => core().spaceBlock('bottom', 4)}>নিচে +</Btn>
              </div>
            )}
            {st.blk && ['q', 'sec', 'note'].includes(st.blk) && (
              <div className="ctx-row align-row" role="group" aria-label="লেখা সারিবদ্ধ করুন">
                {['left', 'center', 'right'].map((dir) => (
                  <Btn
                    key={dir}
                    title={dir === 'left' ? 'বামে সাজান' : dir === 'center' ? 'মাঝখানে সাজান' : 'ডানে সাজান'}
                    onClick={() => {
                      const sel = window.getSelection();
                      const node = (sel && sel.anchorNode) || document.activeElement;
                      const el = node instanceof Element ? node : node?.parentElement;
                      const blk = el?.closest?.('.blk');
                      if (core()?.alignBlock) core().alignBlock(dir);
                      if (blk) {
                        blk.setAttribute('data-align', dir);
                        blk.style.textAlign = dir;
                        const target = blk.querySelector('.qbody, .host');
                        if (target) {
                          target.style.textAlign = dir;
                          target.querySelectorAll('p, div, ol, ul').forEach((ch) => {
                            ch.style.textAlign = dir;
                          });
                        }
                        if (core()?.flush) core().flush();
                      }
                    }}
                  >
                    <AlignIcon kind={dir} />
                  </Btn>
                ))}
              </div>
            )}
            {st.tbox && (
              <div className="ctx-row">
                <span className="tb-label">টেক্সট বক্স:</span>
                <Btn active={st.boxStyle === 'box'} title="চারদিকে বর্ডার" onClick={() => core().tboxStyle('box')}>▢ বর্ডার</Btn>
                <Btn active={st.boxStyle === 'line'} title="শুধু নিচে দাগ" onClick={() => core().tboxStyle('line')}>▁ শুধু লাইন</Btn>
                <Btn active={st.boxStyle === 'none'} title="কোনো দাগ নেই" onClick={() => core().tboxStyle('none')}>◻ দাগ নেই</Btn>
                <Btn title="বক্স চওড়া করুন" onClick={() => core().tboxWidth(20)}>↔ +</Btn>
                <Btn title="বক্স সরু করুন" onClick={() => core().tboxWidth(-20)}>↔ −</Btn>
                <Btn className="danger" title="এই টেক্সট বক্সটি মুছুন" onClick={() => core().tboxDelete()}>✕ বক্স মুছুন</Btn>
                <span className={`tb-ok${st.boxRot % 360 === 0 ? '' : ' warn'}`} title="বক্সটি সোজা আছে কি না">
                  {st.boxRot % 360 === 0 ? '✓ সোজা আছে' : `↻ ${st.boxRot}° ঘোরানো (সোজা করতে "সোজা" চাপুন)`}
                </span>
                <label className="tb-deg" title="ঘোরানোর কোণ, যত ডিগ্রি দরকার লিখে Enter চাপুন">
                  কোণ
                  <input
                    key={st.boxRot}
                    type="number"
                    step="1"
                    defaultValue={st.boxRot}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        core().tboxSetRot(Number(e.currentTarget.value));
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={(e) => {
                      if (e.currentTarget.value !== String(st.boxRot)) core().tboxSetRot(Number(e.currentTarget.value));
                    }}
                  />
                  °
                </label>
              </div>
            )}
            {st.img && !st.shape && (
              <div className="ctx-row">
                <span className="tb-label">ছবি:</span>
                <Btn title="ছবি ছোট করুন" onClick={() => core().imgResize(-20)}>− ছোট</Btn>
                <Btn title="ছবি বড় করুন" onClick={() => core().imgResize(20)}>+ বড়</Btn>
                {st.picBox && <Btn title="ছবি আগের মতো সোজা করুন" onClick={() => core().picStraight()}>সোজা</Btn>}
                <span className={`tb-ok${st.picRot % 360 === 0 ? '' : ' warn'}`} title="ছবিটি সোজা আছে কি না">
                  {st.picRot % 360 === 0 ? '✓ সোজা আছে' : `↻ ${st.picRot}° ঘোরানো`}
                </span>
                <span className="tb-hint">উপরের গ্রিপ টেনে সরান, ডান পাশের হাতল টেনে বড়-ছোট করুন</span>
                <Btn className="danger" title="ছবিটি মুছুন" onClick={() => core().imgDelete()}>✕ ছবি মুছুন</Btn>
              </div>
            )}
            {st.img && st.shape && (
              <div className="ctx-row">
                <span className="tb-label">আকার:</span>
                <Btn title="আকার ছোট করুন" onClick={() => core().imgResize(-6)}>− ছোট</Btn>
                <Btn title="আকার বড় করুন" onClick={() => core().imgResize(6)}>+ বড়</Btn>
                <Btn title="দাগ সরু করুন" onClick={() => core().shapeThick(-1)}>সরু −</Btn>
                <Btn title="দাগ মোটা করুন" onClick={() => core().shapeThick(1)}>মোটা +</Btn>
                {st.shape === 'line' && <Btn title="লাইন পুরো চওড়ায় টানুন" onClick={() => core().lineFull()}>↔ পুরো লাইন</Btn>}
                <span className="tb-hint">নীল কোণা টেনে বড়-ছোট ও মোটা-সরু করুন</span>
                <Btn className="danger" title="আকারটি মুছুন" onClick={() => core().imgDelete()}>✕ আকার মুছুন</Btn>
              </div>
            )}
            {st.inTable && (
              <div className="ctx-row">
                <span className="tb-label">টেবিল ডিজাইন:</span>
                <Btn title="পুরো টেবিল বেছে নিন" onClick={() => core().selectTable()}>▣ পুরো টেবিল</Btn>
                <Btn title="ডানের ঘরের সাথে মার্জ করুন" onClick={() => core().tableMergeRight()}>→ ডানে মেলান</Btn>
                <Btn title="বামের ঘরের সাথে মার্জ করুন" onClick={() => core().tableMergeLeft()}>← বামে মেলান</Btn>
                <Btn title="উপরের ঘরের সাথে মার্জ করুন" onClick={() => core().tableMergeUp()}>↑ উপরে মেলান</Btn>
                <Btn title="নিচের ঘরের সাথে মার্জ করুন" onClick={() => core().tableMergeDown()}>↓ নিচে মেলান</Btn>
                <Btn title="মার্জ করা ঘর আবার ভাগ করুন" onClick={() => core().tableSplit()}>⊟ ঘর ভাগ</Btn>
                <Btn title="মাউস দিয়ে টেনে বাছা ঘরগুলো এক ঘর করুন" onClick={() => core().tableMerge()}>⊞ ঘর মেলান</Btn>
                <span className="sep" />
                <Btn title="কলাম চওড়া করুন" onClick={() => core().tableCol(12)}>↔ কলাম +</Btn>
                <Btn title="কলাম সরু করুন" onClick={() => core().tableCol(-12)}>↔ কলাম −</Btn>
                <Btn title="সারি উঁচু করুন" onClick={() => core().tableRow(10)}>↕ সারি +</Btn>
                <Btn title="সারি নিচু করুন" onClick={() => core().tableRow(-10)}>↕ সারি −</Btn>
                <Btn title="টেবিল বড় করুন" onClick={() => core().tableWidth(10)}>⤢ টেবিল +</Btn>
                <Btn title="টেবিল ছোট করুন" onClick={() => core().tableWidth(-10)}>⤡ টেবিল −</Btn>
                <span className="sep" />
                <Btn title="টেবিল বামে" onClick={() => core().tableAlign('left')}>⇤ বামে</Btn>
                <Btn title="টেবিল মাঝে" onClick={() => core().tableAlign('center')}>↔ মাঝে</Btn>
                <Btn title="টেবিল ডানে" onClick={() => core().tableAlign('right')}>⇥ ডানে</Btn>
                <span className="sep" />
                <Btn title="সারি মুছুন" onClick={() => core().tableRowDelete()}>✕ সারি মুছুন</Btn>
                <Btn title="সারি যোগ করুন" onClick={() => core().tableRowInsert()}>＋ সারি যোগ</Btn>
                <Btn title="কলাম মুছুন" onClick={() => core().tableColDelete()}>✕ কলাম মুছুন</Btn>
                <Btn title="কলাম যোগ করুন" onClick={() => core().tableColInsert()}>＋ কলাম যোগ</Btn>
                <span className="sep" />
                <Btn className="danger" title="টেবিল মুছুন" onClick={() => core().tableDelete()}>✕ টেবিল মুছুন</Btn>
              </div>
            )}
          </div>
        </div>
      )}

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}

      {help && (
        <div className="help">
          <button className="help-x" onClick={closeHelp} aria-label="বন্ধ করুন">✕</button>
          <b>কিভাবে ব্যবহার করবেন</b>
          <ol>
            <li>নিচের A4 পেপারে যেকোনো ঘরে ক্লিক করে সরাসরি লিখুন। শিরোনামে Enter চাপলে নতুন লাইন হবে।</li>
            <li><b>＋ প্রশ্ন</b> চাপুন। প্রশ্ন লিখুন, ডানদিকের ছোট ঘরে নম্বর দিন (যেমন ১০ বা ১ বয়স ১০ = ১০)। English পেপারে নম্বর ইংরেজি সংখ্যায় দেখাবে।</li>
            <li>উপ-প্রশ্ন (ক. খ. গ.), টেবিল, ভগ্নাংশ লাগলে প্রশ্নের ভেতরে ক্লিক করে ওপরের বোতাম চাপুন।</li>
            <li>পেজ ঘরে লম্বা/আড়াআড়ি ও ফাঁক বদলান। “কলাম” মেনু থেকে ১ কলাম, শিরোনামসহ বা শিরোনাম ছাড়া ২ কলাম বাছা যায়। প্রতি পেজ আলাদা পাতা হিসেবে দেখায়।</li>
            <li>পেপারের ভাষা বদলালে লেবেল, নম্বর ও ইঙ্গিত লেখা সেই ভাষায় বদলে যায়। আপনি যা লিখবেন তা যেকোনো ভাষায় হতে পারে।</li>
            <li>প্রশ্নের নম্বরে (১।) ক্লিক করে একাধিক প্রশ্ন বাছা যায়।</li>
            <li><b>🖼️ ছবি</b> চাপলে কম্পিউটার থেকে ছবি বাছা যায়। ছবিটি পেপারে টেনে যেকোনো জায়গায় নেওয়া যায়। ছবিতে ক্লিক করলে বড়-ছোট ও সরানোর বোতাম আসে।</li>
            <li>টেবিলের ঘরগুলো মাউস দিয়ে টেনে বাছলে “ঘর মেলান” কাজ করবে। ঘরের ডান বা নিচের দাগ টেনে কলাম বা সারি বড় করা যায়।</li>
            <li>শেষে <b>🖨️ PDF / প্রিন্ট</b> চেপে PDF হিসেবে সেভ করুন।</li>
          </ol>
          <button className="linkbtn" onClick={loadSample}>📄 উদাহরণ পেপার দেখুন</button>
        </div>
      )}

      {busy && <div className="pdf-busy" role="status">PDF বানানো হচ্ছে…</div>}
      {pinching && <div className="pinch-badge">জুম {Math.round(zoomNow * 100)}%</div>}
      <div
        className="sheet-wrap"
        style={{ zoom: String(zoomNow), '--pw': page.w, '--ph': page.h, '--zi': String(1 / zoomNow) }}
      >
        {(popts.pageNumbers || popts.footerText || popts.watermark) && (
          <div className="paper-marks" aria-hidden="true" style={{ height: `${pageCount * pageHpx}px` }}>
            {Array.from({ length: pageCount }, (_, k) => {
              const parts = [];
              if (popts.pageNumbers) parts.push(`${digitsOf(k + 1)}/${digitsOf(pageCount)}`);
              if (popts.footerText) parts.push(popts.footerText);
              return (
                <div key={k} className="pm-page" style={{ top: `${k * pageHpx}px`, height: `${pageHpx}px` }}>
                  {popts.watermark && <div className="pm-wm">{popts.watermark}</div>}
                  {parts.length > 0 && <div className="pm-foot">{parts.join('     ')}</div>}
                </div>
              );
            })}
          </div>
        )}
        <div
          ref={sheetRef}
          className={`sheet lang-${lang} ${orient}`}
          style={{
            '--ff': fontCss,
            '--fs': `${base}px`,
            '--lh': String(lh),
            '--qgap': `${qgap}px`,
            '--pc': String(pageMode === 'two' ? 2 : 1),
            '--mt': mCss(margins.t),
            '--mr': mCss(margins.r),
            '--mb': mCss(margins.b),
            '--ml': mCss(margins.l),
          }}
          onInput={onSheetInput}
          onClick={onSheetClick}
        >
          <div ref={rootRef} className={`pm ${pageMode === 'twoNoHead' ? 'nohead' : ''}`} spellCheck={false} />
        </div>
      </div>
      <div ref={printMultiRef} className="print-multi" aria-hidden="true" />
      <p className="seam-note">ধূসর রেখা মোটামুটি পৃষ্ঠার সীমা দেখায়। প্রিন্টের সময় সামান্য ভিন্ন হতে পারে।</p>

      {dlg && dlg.type === 'table' && (
        <TableDialog
          onClose={() => setDlg(null)}
          onApply={(r, c, h) => {
            core().insertTable(r, c, h);
            setDlg(null);
          }}
        />
      )}
      {dlg && dlg.type === 'math' && (
        <MathDialog
          init={dlg.init}
          editing={!!dlg.el}
          onClose={() => setDlg(null)}
          onApply={(a) => {
            // close the dialog first, so its own text box no longer has the focus,
            // then put the formula back in the paper at the saved caret
            const target = dlg.el;
            setDlg(null);
            setTimeout(() => {
              if (a.kind === 'tex') {
                if (target && target.isConnected) core().replaceTex(target, a.tex);
                else core().insertTex(a.tex);
              } else if (target) core().replaceMath(target, a);
              else core().insertMath(a);
            }, 0);
          }}
        />
      )}
      {dlg && dlg.type === 'print' && <PrintDialog onClose={() => setDlg(null)} onPrint={doPrint} onEstimate={estimateCopies} />}
      {dlg && dlg.type === 'papers' && (
        <PapersDialog
          onClose={() => setDlg(null)}
          currentName={dlg.name}
          takeCurrent={() => {
            core().flush();
            return { html: core().cleanHTML(), lang };
          }}
          onOpen={openPaper}
        />
      )}
      {dlg && dlg.type === 'school' && (
        <SchoolDialog
          onClose={() => setDlg(null)}
          current={dlg.current}
          onApply={(v) => {
            core().setHeaderInfo(v);
            setDlg(null);
          }}
        />
      )}
      {dlg && dlg.type === 'printopts' && (
        <PrintOptsDialog
          onClose={() => setDlg(null)}
          answerFields={dlg.answerFields}
          onApply={(opts, answer) => {
            setPrintOpts(opts);
            setPopts(opts);
            core().setAnswerFields(answer);
            setDlg(null);
          }}
        />
      )}
      {dlg && dlg.type === 'bank' && (
        <QuestionBank
          onClose={() => setDlg(null)}
          replace={!!dlg.replace}
          currentKey={dlg.replace && dlg.anchor ? dlg.anchor.dataset.bank || '' : ''}
          onAdd={(items) => {
            if (dlg.replace) core().replaceBankBlock(dlg.anchor, items[0]);
            else core().addBankBlocks(items, dlg.anchor);
            setDlg(null);
          }}
        />
      )}
      {dlg && dlg.type === 'omr' && (
        <OmrDialog
          onClose={() => setDlg(null)}
          onMake={(opts) => {
            core().addBlock('omr', opts);
            setDlg(null);
          }}
        />
      )}
    </div>
  );
}

// ---------- dialogs ----------
function TableDialog({ onClose, onApply }) {
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [header, setHeader] = useState(true);
  const clamp = (v, max) => Math.max(1, Math.min(max, Number(v) || 1));

  return (
    <Modal
      title="টেবিল যোগ করুন"
      onClose={onClose}
      actions={
        <>
          <button className="tbtn" onClick={onClose}>বাতিল</button>
          <button className="tbtn primary" onClick={() => onApply(rows, cols, header)}>টেবিল বসান</button>
        </>
      }
    >
      <p className="muted">টেবিলটি যে প্রশ্নের ভেতরে ক্লিক করেছিলেন সেখানে বসবে।</p>
      <div className="form-row">
        <label>
          সারি (আড়াআড়ি)
          <input type="number" min="1" max="30" value={rows} onChange={(e) => setRows(clamp(e.target.value, 30))} />
        </label>
        <label>
          কলাম (লম্বালম্বি)
          <input type="number" min="1" max="10" value={cols} onChange={(e) => setCols(clamp(e.target.value, 10))} />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} />
        প্রথম সারি শিরোনাম (বোল্ড) হবে
      </label>
      <div className="tbl-prev" style={{ gridTemplateColumns: `repeat(${Math.min(cols, 10)}, 1fr)` }}>
        {Array.from({ length: Math.min(rows, 6) * Math.min(cols, 10) }).map((_, i) => (
          <span key={i} className={header && i < cols ? 'h' : ''} />
        ))}
      </div>
    </Modal>
  );
}

// a small editable part of a fraction / root (keeps x² and x₂ as HTML)
function RichField({ value, onChange, onActive, placeholder, autoFocus, onEnter }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.innerHTML = value || '';
      if (autoFocus) ref.current.focus();
    }
    // only the first value is loaded; after that the field is the source of truth
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      ref={ref}
      className="rich"
      contentEditable
      suppressContentEditableWarning
      data-ph={placeholder}
      onFocus={() => onActive({ ref, set: onChange })}
      onInput={(e) => onChange(e.currentTarget.innerHTML)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && onEnter) {
          e.preventDefault();
          onEnter();
        }
      }}
    />
  );
}

// accent marks and the underbar for the accent kind (value = name used in the paper)
// The equation box: a text box, buttons that put a template in it, and a live preview.
// Templates: "|" is where the cursor goes (or where the selected text is put).
const EXPR_TEMPLATES = [
  { t: 'ভগ্নাংশ', tip: 'উপরের { } এ লব, নিচের { } এ হর', v: '{|}/{}' },
  { t: '√ মূল', tip: 'বর্গমূল: √ এর পরের { } এর ভেতরে লিখুন', v: '√{|}' },
  { t: 'ⁿ√ মূল', tip: 'ঘনমূল ইত্যাদি: [ ] এর ভেতরে মূলের সংখ্যা', v: '√[|]{}' },
  { t: '( ) বন্ধনী', tip: 'বন্ধনী', v: '(|)' },
  { t: '( )² বন্ধনীর ঘাত', tip: 'বন্ধনীর ওপরে ঘাত', v: '(|)^{}' },
  { t: 'x² ঘাত', tip: 'আগের অক্ষর বা বন্ধনীর ওপরে ছোট সংখ্যা', v: '^{|}' },
  { t: 'x₂ নিচে', tip: 'নিচের ছোট সংখ্যা', v: '_{|}' },
  { t: 'ওপরে দাগ', tip: 'অক্ষরের ওপরে দাগ', v: '‾{|}' },
  { t: 'ভেক্টর →', tip: 'ওপরে তীর', v: '→{|}' },
  { t: '∑ যোগ', tip: 'সীমাসহ যোগফল', v: '∑_{|}^{}' },
  { t: '∫ ইন্টিগ্রাল', tip: 'সীমাসহ ইন্টিগ্রাল', v: '∫_{|}^{}' },
  { t: 'lim', tip: 'লিমিট', v: 'lim_{|}' },
];
const EXPR_SYMBOLS = ['×', '÷', '±', '=', '≠', '≈', '≤', '≥', '<', '>', 'π', 'θ', 'α', 'β', '∞', '°', '∠', '△', '∴', '∵'];
const EXPR_EXAMPLES = [
  { t: '(a+b)² ÷ c', v: '{(a+b)^2}/{c}' },
  { t: 'মূলের ভেতর ভগ্নাংশ', v: '√{{a}/{b}}' },
  { t: 'বন্ধনীর ভেতর ভগ্নাংশ', v: '({a}/{b}+c)^2' },
  { t: 'লব-হরে মূল ও ঘাত', v: '{√{x^2+y^2}}/{(p+q)^3}' },
];

function ExprBox({ src, setSrc, onEnter }) {
  const ref = useRef(null);
  const [picked, setPicked] = useState(null); // the button pressed last: it stays highlighted
  const caretAt = useRef(null); // where the cursor goes after a button has put its text in

  // runs after every render: when a button has set caretAt, the cursor goes there once the new text is shown
  useEffect(() => {
    const c = caretAt.current;
    if (c == null || !ref.current) return;
    caretAt.current = null;
    ref.current.setSelectionRange(c, c);
  });

  // The text box is focused inside the tap itself. A focus that waits (requestAnimationFrame, a timer) is no longer
  // part of the tap, so the phone keyboard does not open.
  const put = (tpl, key) => {
    const ta = ref.current;
    const s = ta ? ta.selectionStart : src.length;
    const e = ta ? ta.selectionEnd : src.length;
    const sel = src.slice(s, e);
    const at = tpl.indexOf('|');
    const body = at < 0 ? tpl : tpl.replace('|', sel);
    caretAt.current = at < 0 ? s + body.length : s + at + sel.length;
    setSrc(src.slice(0, s) + body + src.slice(e));
    setPicked(key);
    if (ta) ta.focus();
  };
  const show = (latex, key) => {
    caretAt.current = latex.length;
    setSrc(latex);
    setPicked(key);
    if (ref.current) ref.current.focus();
  };
  const keep = (e) => e.preventDefault(); // pressing a button must not take the cursor out of the box
  const guide = exprGuide(src);
  const on = (key) => (picked === key ? ' on' : '');

  return (
    <>
      <div className="expr-tools">
        {EXPR_TEMPLATES.map((b) => (
          <button
            key={b.t}
            type="button"
            className={`tbtn small${on('t:' + b.t)}`}
            title={b.tip}
            onMouseDown={keep}
            onClick={() => put(b.v, 't:' + b.t)}
          >
            {b.t}
          </button>
        ))}
      </div>
      <div className="expr-tools sym">
        {EXPR_SYMBOLS.map((c) => (
          <button key={c} type="button" className={`tbtn small${on('s:' + c)}`} onMouseDown={keep} onClick={() => put(c, 's:' + c)}>
            {c}
          </button>
        ))}
      </div>
      <textarea
        ref={ref}
        className="expr-in"
        rows={3}
        dir="ltr"
        spellCheck={false}
        value={src}
        placeholder="বোতাম চেপে ঘর বসান, তারপর ঘরের ভেতরে লিখুন"
        onChange={(e) => setSrc(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onEnter();
        }}
      />
      <p className="muted">
        ঘরের ভেতরে আবার ঘর বসানো যায়: যেমন ভগ্নাংশের লবে বন্ধনী, বন্ধনীর ভেতরে আরেকটি ভগ্নাংশ, পুরোটার ওপরে মূল। প্রথমে লেখা সিলেক্ট করে বোতাম চাপলে সেই লেখা ঘরের ভেতরে ঢুকে যায়।
        ঘাত একাধিক চিহ্নের হলে <b>{'{ }'}</b> এর ভেতরে লিখুন, যেমন <b>x^{'{n+1}'}</b>। ছোট ঘাত শুধু অঙ্ক হলে সোজা <b>x^10</b> লিখলেই হয়।
      </p>
      <div className="expr-tools">
        <span className="tb-label">উদাহরণ:</span>
        {EXPR_EXAMPLES.map((x) => (
          <button key={x.t} type="button" className={`tbtn small${on('e:' + x.t)}`} onMouseDown={keep} onClick={() => show(x.v, 'e:' + x.t)}>
            {x.t}
          </button>
        ))}
      </div>
    </>
  );
}

function MathDialog({ init, editing, onClose, onApply }) {
  // an old accent mark opens as an underbar with its text as the first line
  const [kind, setKind] = useState(init.kind === 'acc' ? 'ubar' : init.kind);
  const [whole, setWhole] = useState(init.whole);
  const [num, setNum] = useState(init.num);
  const [den, setDen] = useState(init.den);
  const [val, setVal] = useState(init.val);
  const [src, setSrc] = useState(init.src || ''); // equation text (kind 'expr')
  const [tex, setTex] = useState(init.tex || ''); // LaTeX equation (kind 'tex')
  // underbar: one text box per line (the bar goes under the last line)
  const [rows, setRows] = useState(() =>
    (init.kind === 'ubar' || init.kind === 'acc') && init.val ? String(init.val).split('\n') : ['', '', '']
  );
  const focusNew = useRef(false);
  useEffect(() => {
    if (!focusNew.current) return;
    focusNew.current = false;
    const ins = document.querySelectorAll('.ub-line input');
    if (ins.length) ins[ins.length - 1].focus();
  }, [rows.length]);
  const rowsClean = rows.map((r) => r.trim()).filter((r) => r !== '');
  const [npow, setNpow] = useState(init.npow || '');
  const [dpow, setDpow] = useState(init.dpow || '');
  const [nsub, setNsub] = useState(init.nsub || '');
  const [dsub, setDsub] = useState(init.dsub || '');
  // where the small text goes: 'normal' (default), 'sup' (ঘাত) or 'sub' (নিচে). It opens the matching boxes.
  const [pos, setPos] = useState(() => (init.npow || init.dpow ? 'sup' : init.nsub || init.dsub ? 'sub' : 'normal'));
  const active = useRef(null); // the field the teacher is typing in

  const fill = (v) => (plainMath(v) ? v : '□');
  const a = {
    kind,
    src,
    whole: plainMath(whole) ? whole : '',
    num: fill(num),
    den: fill(den),
    val: kind === 'ubar' ? rowsClean.join('\n') : fill(val),
    // only the boxes of the chosen position are used
    npow: pos === 'sup' && plainMath(npow) ? npow.trim() : '',
    dpow: pos === 'sup' && plainMath(dpow) ? dpow.trim() : '',
    nsub: pos === 'sub' && plainMath(nsub) ? nsub.trim() : '',
    dsub: pos === 'sub' && plainMath(dsub) ? dsub.trim() : '',
  };
  // 'plain' (সাধারণ) is the default: nothing can be inserted until a kind is chosen
  const ok =
    kind === 'tex'
      ? tex.trim() !== ''
      : kind === 'frac'
      ? plainMath(num) && plainMath(den)
      : kind === 'sqrt'
        ? plainMath(val)
        : kind === 'ubar'
          ? rowsClean.length > 0
          : kind === 'expr'
            ? exprHasContent(src)
            : false;
  const submit = () =>
    ok && onApply({ ...a, num, den, val: kind === 'ubar' ? a.val : val, whole, tex: tex.trim() });

  // superscript / subscript / normal on the field the teacher is in
  const style = (cmd) => {
    const f = active.current;
    if (!f || !f.ref.current) return;
    f.ref.current.focus();
    document.execCommand(cmd, false, null);
    f.set(f.ref.current.innerHTML);
  };

  // choose where the small text goes: ঘাত / নিচে opens its boxes, সাধারণ closes them
  // (the small text boxes below take the power / subscript; the field's own text is only changed when it is selected)
  const choose = (mode, cmd) => {
    setPos(mode);
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) style(cmd);
  };

  return (
    <Modal
      title={
        kind === 'tex'
          ? editing ? 'সমীকরণ পরিবর্তন' : 'সমীকরণ যোগ করুন'
          : kind === 'expr' ? (editing ? 'সমীকরণ পরিবর্তন' : 'সমীকরণ বানান') : editing ? 'ভগ্নাংশ / মূল পরিবর্তন' : 'ভগ্নাংশ / বর্গমূল যোগ করুন'
      }
      onClose={onClose}
      actions={
        <>
          <button className="tbtn" onClick={onClose}>বাতিল</button>
          <button className="tbtn primary" disabled={!ok} onClick={submit}>
            {editing ? 'বদলান' : 'বসান'}
          </button>
        </>
      }
    >
      <div className="form-row">
        <label>
          ধরন বাছুন
          <select className="sizesel" value={kind} onChange={(e) => setKind(e.target.value)} style={{ width: '100%', marginTop: 4 }}>
            <option value="tex">সমীকরণ (গণিত ও বিজ্ঞান, সব চিহ্ন ও ছাঁচ)</option>
            <option value="ubar">নিচে দাগ (আন্ডারবার)</option>
            {!['tex', 'ubar'].includes(kind) && (
              // পুরনো সমীকরণ (ভগ্নাংশ/বর্গমূল/পুরনো সমীকরণ) খুললে শুধু তার ধরনটি দেখাবে
              <option value={kind}>
                {{ frac: 'ভগ্নাংশ', sqrt: 'বর্গমূল √', expr: 'সমীকরণ (পুরনো)', plain: 'সাধারণ' }[kind] || kind}
              </option>
            )}
          </select>
        </label>
      </div>

      {kind === 'plain' && (
        <p className="muted">উপরের তালিকা থেকে সমীকরণ, ভগ্নাংশ বা বর্গমূল বাছুন। তারপর সেই ঘর খুলবে।</p>
      )}

      {kind !== 'plain' && kind !== 'ubar' && kind !== 'expr' && kind !== 'tex' && (
        <div className="mathbar" onMouseDown={(e) => e.preventDefault()}>
          <span className="tb-label">লেখা কোথায়:</span>
          <Btn active={pos === 'normal'} title="সাধারণ লেখা (ঘাত বা নিচে নয়)" onClick={() => choose('normal', 'removeFormat')}>সাধারণ</Btn>
          <Btn active={pos === 'sup'} title="ঘাত: উপরের ছোট সংখ্যা (x²)" onClick={() => choose('sup', 'superscript')}>x<sup>²</sup> ঘাত</Btn>
          <Btn active={pos === 'sub'} title="নিচের ছোট সংখ্যা (x₂)" onClick={() => choose('sub', 'subscript')}>x<sub>₂</sub> নিচে</Btn>
        </div>
      )}

      {kind === 'tex' && <TexPanel tex={tex} setTex={setTex} />}

      {kind === 'expr' && <ExprBox src={src} setSrc={setSrc} onEnter={submit} />}

      {kind === 'frac' && (
        <>
        {pos === 'sup' && (
          <div className="form-row">
            <label>
              লবের ঘাত (উপরের ছোট)
              <input value={npow} onChange={(e) => setNpow(e.target.value)} placeholder="যেমন: ২" onKeyDown={(e) => e.key === 'Enter' && submit()} />
            </label>
            <label>
              হরের ঘাত (উপরের ছোট)
              <input value={dpow} onChange={(e) => setDpow(e.target.value)} placeholder="যেমন: ২" onKeyDown={(e) => e.key === 'Enter' && submit()} />
            </label>
          </div>
        )}
        {pos === 'sub' && (
          <div className="form-row">
            <label>
              লবের নিচের সংখ্যা
              <input value={nsub} onChange={(e) => setNsub(e.target.value)} placeholder="যেমন: ১" onKeyDown={(e) => e.key === 'Enter' && submit()} />
            </label>
            <label>
              হরের নিচের সংখ্যা
              <input value={dsub} onChange={(e) => setDsub(e.target.value)} placeholder="যেমন: ১" onKeyDown={(e) => e.key === 'Enter' && submit()} />
            </label>
          </div>
        )}
        <div className="form-row">
          <label>
            পূর্ণ সংখ্যা (থাকলে)
            <RichField value={init.whole} onChange={setWhole} onActive={(f) => (active.current = f)} placeholder="যেমন: ২" onEnter={submit} />
          </label>
          <label>
            লব (উপরে)
            <RichField value={init.num} onChange={setNum} onActive={(f) => (active.current = f)} placeholder="যেমন: ৩" autoFocus onEnter={submit} />
          </label>
          <label>
            হর (নিচে)
            <RichField value={init.den} onChange={setDen} onActive={(f) => (active.current = f)} placeholder="যেমন: ৪" onEnter={submit} />
          </label>
        </div>
        </>
      )}
      {kind === 'sqrt' && (
        <div className="form-row">
          <label>
            মূলের ভেতরের সংখ্যা বা রাশি
            <RichField value={init.val} onChange={setVal} onActive={(f) => (active.current = f)} placeholder="যেমন: ১৬" autoFocus onEnter={submit} />
          </label>
        </div>
      )}
      {kind === 'ubar' && (
        <div className="form-row">
          <p className="muted">লাইন লিখুন, প্রতি লাইনের পর Enter। সবচেয়ে নিচের লাইনের নিচে দাগ পড়বে (যেমন: ৬৭ / ৭৮ / +৮৯)।</p>
          {rows.map((r, i) => (
            <div key={i} className="ub-line">
              <input
                className="sizesel"
                value={r}
                placeholder={`লাইন ${i + 1}`}
                onChange={(e) => setRows(rows.map((x, j) => (j === i ? e.target.value : x)))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (i === rows.length - 1) {
                      focusNew.current = true;
                      setRows([...rows, '']);
                    }
                  }
                }}
              />
              {rows.length > 1 && (
                <button type="button" className="tbtn small" title="এই লাইন মুছুন" onClick={() => setRows(rows.filter((_, j) => j !== i))}>✕</button>
              )}
            </div>
          ))}
          <button
            type="button"
            className="tbtn small"
            onClick={() => {
              focusNew.current = true;
              setRows([...rows, '']);
            }}
          >
            ＋ লাইন যোগ
          </button>
        </div>
      )}

      {kind === 'ubar' && <p className="muted">প্রতি লাইনের পর Enter। সবচেয়ে নিচের লাইনের নিচে দাগ পড়বে।</p>}
    </Modal>
  );
}

// the warning under the copy choice: how big each copy will print, and what that means for the text
function CopySizeNote({ pct, normal }) {
  let verdict;
  if (pct === null) verdict = <span>কপির মাপ হিসাব হচ্ছে…</span>;
  else if (pct >= normal * 0.9) verdict = <span>লেখা স্বাভাবিক আকারে থাকবে ও সহজে পড়া যাবে।</span>;
  else if (pct >= normal * 0.7) verdict = <span>লেখা একটু ছোট হবে। লেখা কিছু কম হলে আরও ভালো দেখাবে।</span>;
  else verdict = <span className="warn">⚠ লেখা অনেক বেশি, তাই প্রতি কপি খুব ছোট হবে এবং পড়তে কষ্ট হবে। ২ কপি বা ১ কপি নিন, অথবা লেখা কিছুটা কমান।</span>;
  return (
    <div className="copy-note" role="status">
      {pct !== null && <b>প্রতি কপি আনুমানিক {pct}% আকারে বসবে।</b>}
      {verdict}
      <small>লেখা কম থাকলে কপি স্বাভাবিক আকারে বসে। লেখা বেশি হলে কপিটি ছোট হয়ে তার ঘরের ভেতরে ধরে যায়।</small>
    </div>
  );
}

// ---------- saved papers: keep them, open one, delete, or move them to a .json file ----------
function PapersDialog({ onClose, currentName, takeCurrent, onOpen }) {
  const [list, setList] = useState(() => getPapers());
  const [name, setName] = useState(currentName || '');
  const [msg, setMsg] = useState('');
  const fileRef = useRef(null);
  const stamp = new Date().toISOString().slice(0, 10);

  // returns true when the list was saved
  const write = (next) => {
    if (!putPapers(next)) {
      setMsg('ব্রাউজারে আর জায়গা নেই। পেপার ফাইলে সেভ করে রাখুন, তারপর পুরনো কিছু মুছুন।');
      return false;
    }
    setList(next);
    return true;
  };

  const save = () => {
    const clean = name.trim();
    if (!clean) return setMsg('পেপারের নাম লিখুন।');
    const cur = takeCurrent();
    if (!cur.html) return setMsg('পেপার পাওয়া যায়নি।');
    const rec = { id: newId(), name: clean, lang: cur.lang, html: cur.html, savedAt: new Date().toISOString() };
    const same = list.find((p) => p.name === clean);
    let next;
    if (same) {
      if (!window.confirm(`"${clean}" নামে আগে একটি পেপার সেভ করা আছে। সেটা এই পেপার দিয়ে বদলাবে?`)) return undefined;
      next = list.map((p) => (p.name === clean ? { ...rec, id: p.id } : p));
    } else {
      next = [rec, ...list];
    }
    if (write(next)) setMsg(`"${clean}" সেভ হয়েছে।`);
    return undefined;
  };

  const remove = (p) => {
    if (!window.confirm(`"${p.name}" মুছে যাবে। চালিয়ে যাবেন?`)) return;
    if (write(list.filter((x) => x.id !== p.id))) setMsg(`"${p.name}" মুছে গেছে।`);
  };

  const download = (items, fileName) => {
    saveBlob(new Blob([papersFile(items)], { type: 'application/json' }), fileName);
  };

  const onFile = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    let text;
    try {
      text = await f.text();
    } catch (err) {
      setMsg('ফাইলটি পড়া যায়নি।');
      return;
    }
    const { papers, error } = readPapersFile(text);
    if (error) return setMsg(error);
    if (write([...papers, ...list])) setMsg(`${toBn(String(papers.length))} টি পেপার ইমপোর্ট হয়েছে।`);
    return undefined;
  };

  return (
    <Modal title="সেভ করা পেপার" onClose={onClose} actions={<button type="button" className="tbtn" onClick={onClose}>বন্ধ</button>}>
      <div className="pp-sec">
        <b>এই পেপার সেভ করুন</b>
        <div className="pp-row-in">
          <input
            className="pp-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="পেপারের নাম, যেমন: বাংলা তৃতীয় শ্রেণি"
            aria-label="পেপারের নাম"
          />
          <button className="tbtn primary" onClick={save}><Icon name="save" /><span>সেভ</span></button>
        </div>
      </div>

      <div className="pp-sec">
        <b>সেভ করা পেপার ({toBn(String(list.length))})</b>
        {list.length === 0 && <p className="pp-empty">এখনো কোনো পেপার সেভ হয়নি।</p>}
        <ul className="pp-list">
          {list.map((p) => (
            <li key={p.id} className="pp-item">
              <div className="pp-meta">
                <b>{p.name}</b>
                <small>{fmtDate(p.savedAt)}</small>
              </div>
              <div className="pp-btns">
                <button className="tbtn" onClick={() => onOpen(p)}><Icon name="open" /><span>খুলুন</span></button>
                <button className="tbtn" onClick={() => download([p], `${p.name}.json`)}><Icon name="download" /><span>Json ফাইল ডাউনলোড</span></button>
                <button className="tbtn" onClick={() => remove(p)}><Icon name="trash" /><span>মুছুন</span></button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="pp-sec">
        <b>ফাইল হিসেবে</b>
        <p className="pp-hint">
          পেপার ফাইলে সেভ করে WhatsApp বা Messenger-এ পাঠালে অন্য ফোন বা কম্পিউটারে ইমপোর্ট করা যাবে।
        </p>
        <div className="pp-btns">
          <button className="tbtn" disabled={!list.length} onClick={() => download(list, `papers-${stamp}.json`)}>
            সব পেপার ফাইলে সেভ
          </button>
          <button className="tbtn" onClick={() => fileRef.current && fileRef.current.click()}>ফাইল থেকে ইমপোর্ট</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={onFile} />
        </div>
      </div>

      {msg && <p className="pp-msg" role="status">{msg}</p>}
    </Modal>
  );
}

// ---------- school header template: the school name and the address, put into the header with one click ----------
function SchoolDialog({ onClose, current, onApply }) {
  const saved = getSchoolTpl();
  const [school, setSchool] = useState(saved ? saved.school : current.school);
  const [address, setAddress] = useState(saved ? saved.address : current.address);
  const [msg, setMsg] = useState('');
  const [hasSaved, setHasSaved] = useState(!!saved);

  const save = () => {
    const tpl = { school: school.trim(), address: address.trim() };
    if (setSchoolTpl(tpl)) {
      setHasSaved(true);
      setMsg('টেমপ্লেট সেভ হয়েছে।');
    } else {
      setMsg('সেভ করা যায়নি।');
    }
  };

  const forget = () => {
    if (!window.confirm('সেভ করা স্কুলের টেমপ্লেট মুছে যাবে। চালিয়ে যাবেন?')) return;
    setSchoolTpl(null);
    setHasSaved(false);
    setMsg('টেমপ্লেট মুছে গেছে।');
  };

  return (
    <Modal
      title="স্কুলের টেমপ্লেট"
      onClose={onClose}
      actions={
        <>
          <button className="tbtn" onClick={onClose}>বাতিল</button>
          <button className="tbtn" onClick={save}>টেমপ্লেট সেভ</button>
          <button className="tbtn primary" onClick={() => onApply({ school: school.trim(), address: address.trim() })}>
            পেপারে বসান
          </button>
        </>
      }
    >
      <label className="pp-field">
        <span>স্কুলের নাম</span>
        <input className="pp-input" value={school} onChange={(e) => setSchool(e.target.value)} />
      </label>
      <label className="pp-field">
        <span>ঠিকানা</span>
        <input className="pp-input" value={address} onChange={(e) => setAddress(e.target.value)} />
      </label>
      <p className="pp-hint">
        ঠিকানা শিরোনামের নিচের লাইনে (সেকশন / শাখার ঘরে) বসবে। বাকি শিরোনাম, বিষয় ও সময় বদলাবে না।
      </p>
      {hasSaved && (
        <button className="linkbtn" onClick={forget}>সেভ করা টেমপ্লেট মুছুন</button>
      )}
      {msg && <p className="pp-msg" role="status">{msg}</p>}
    </Modal>
  );
}

// ---------- ছাপার অপশন: পেজ নম্বর, ফুটার, ওয়াটারমার্ক, উত্তরপত্রের ঘর ----------
function PrintOptsDialog({ onClose, answerFields, onApply }) {
  const saved = getPrintOpts();
  const [pageNumbers, setPageNumbers] = useState(saved.pageNumbers);
  const [footerText, setFooterText] = useState(saved.footerText);
  const [watermark, setWatermark] = useState(saved.watermark);
  const [answer, setAnswer] = useState(!!answerFields);

  return (
    <Modal
      title="ছাপার অপশন"
      onClose={onClose}
      actions={
        <>
          <button className="tbtn" onClick={onClose}>বাতিল</button>
          <button
            className="tbtn primary"
            onClick={() => onApply({ pageNumbers, footerText: footerText.trim(), watermark: watermark.trim() }, answer)}
          >
            ঠিক আছে
          </button>
        </>
      }
    >
      <label className="pp-check">
        <input type="checkbox" checked={pageNumbers} onChange={(e) => setPageNumbers(e.target.checked)} />
        <span>পৃষ্ঠা নম্বর দেখাও (পৃষ্ঠা ১/২)</span>
      </label>
      <label className="pp-field">
        <span>ফুটার লেখা (প্রতি পাতার নিচে, ঐচ্ছিক)</span>
        <input className="pp-input" value={footerText} onChange={(e) => setFooterText(e.target.value)} placeholder="যেমন: স্কুলের নাম বা পরীক্ষার নাম" />
      </label>
      <label className="pp-field">
        <span>ওয়াটারমার্ক (প্রতি পাতায় হালকা লেখা, ঐচ্ছিক)</span>
        <input className="pp-input" value={watermark} onChange={(e) => setWatermark(e.target.value)} placeholder="যেমন: নমুনা বা গোপনীয়" />
      </label>
      <label className="pp-check">
        <input type="checkbox" checked={answer} onChange={(e) => setAnswer(e.target.checked)} />
        <span>উত্তরপত্রের ঘর দেখাও (নাম, রোল, শাখা)</span>
      </label>
      <p className="pp-hint">এই অপশনগুলো ছাপা PDF-এ যাবে। প্রিভিউতেও দেখা যাবে।</p>
    </Modal>
  );
}

// ---------- OMR শীট: কয়টি প্রশ্ন, কয়টি অপশন, রোল ও রেজিস্ট্রেশনের অঙ্ক ----------
function OmrDialog({ onClose, onMake }) {
  const [q, setQ] = useState('20');
  const [roll, setRoll] = useState('6');
  const [reg, setReg] = useState('8');
  const num = (v, min, max) => Math.min(max, Math.max(min, parseInt(v, 10) || min));

  return (
    <Modal
      title="OMR বৃত্ত শীট"
      onClose={onClose}
      actions={
        <>
          <button className="tbtn" onClick={onClose}>বাতিল</button>
          <button
            className="tbtn primary"
            onClick={() => onMake({ q: num(q, 1, 100), roll: num(roll, 1, 10), reg: num(reg, 1, 12) })}
          >
            শীট বানাও
          </button>
        </>
      }
    >
      <label className="pp-field">
        <span>প্রশ্ন সংখ্যা (১ থেকে ১০০)</span>
        <input className="pp-input" type="number" min="1" max="100" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <label className="pp-field">
        <span>রোল নম্বরের অঙ্ক সংখ্যা</span>
        <input className="pp-input" type="number" min="1" max="10" value={roll} onChange={(e) => setRoll(e.target.value)} />
      </label>
      <label className="pp-field">
        <span>রেজিস্ট্রেশন নম্বরের অঙ্ক সংখ্যা</span>
        <input className="pp-input" type="number" min="1" max="12" value={reg} onChange={(e) => setReg(e.target.value)} />
      </label>
      <p className="pp-hint">প্রতি প্রশ্নে ক, খ, গ, ঘ — চারটি বৃত্ত থাকবে। শীটটি হেডারের নিচে যোগ হবে। প্রশ্ন বা অপশন বদলাতে হলে শীটটি মুছে নতুনটি যোগ করুন।</p>
    </Modal>
  );
}

function PrintDialog({ onClose, onPrint, onEstimate }) {
  const [copies, setCopies] = useState(1);
  const [stack, setStack] = useState(false); // 2 copies: side by side or one above the other
  const [pct, setPct] = useState(null); // how big each copy will print, in percent of its real size
  useEffect(() => {
    let alive = true;
    setPct(null);
    if (copies > 1) {
      onEstimate(copies, stack)
        .then((p) => { if (alive) setPct(p); })
        .catch(() => { if (alive) setPct(null); });
    }
    return () => { alive = false; };
  }, [copies, stack, onEstimate]);
  // the size a copy can reach when its text is short: 4 copies is about half a page, 2 copies about 70%
  const normal = copies === 4 ? 50 : 70;
  return (
    <Modal
      title="PDF / প্রিন্ট সেটিংস"
      onClose={onClose}
      actions={
        <>
          <button className="tbtn" onClick={onClose}>বাতিল</button>
          <button
            className="tbtn primary"
            onClick={() => onPrint(copies, stack)}
          >
            PDF
          </button>
        </>
      }
    >
      <p className="print-copy-intro">একটি A4 পৃষ্ঠায় কতটি একই প্রশ্নপত্র রাখতে চান?</p>
      {copies > 1 && <div className="eco-badge"><span aria-hidden="true">🌿</span> পৃষ্ঠা সাশ্রয়ী মোড</div>}
      <div className="print-copy-options" role="radiogroup" aria-label="প্রতি পাতায় কপি">
        {[{ n: 1, title: '১ কপি', desc: 'সাধারণ প্রিন্ট' }, { n: 2, title: '২ কপি', desc: 'এক পাতায় দুটি' }, { n: 4, title: '৪ কপি', desc: 'ল্যান্ডস্কেপ, ২ × ২' }].map((item) => (
          <button key={item.n} type="button" className={`print-copy-option ${copies === item.n ? 'on' : ''}`} onClick={() => setCopies(item.n)} aria-pressed={copies === item.n}>
            <b>{item.title}</b><span>{item.desc}</span>
          </button>
        ))}
      </div>
      {copies === 2 && (
        <>
          <p className="print-copy-intro">দুটি কপি কীভাবে বসবে?</p>
          <div className="print-copy-options two" role="radiogroup" aria-label="দুই কপির বিন্যাস">
            {[{ v: false, title: 'পাশাপাশি', desc: 'ল্যান্ডস্কেপ পাতা' }, { v: true, title: 'উপর-নিচে', desc: 'সোজা কপি, পোর্ট্রেট' }].map((item) => (
              <button key={item.title} type="button" className={`print-copy-option ${stack === item.v ? 'on' : ''}`} onClick={() => setStack(item.v)} aria-pressed={stack === item.v}>
                <b>{item.title}</b><span>{item.desc}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {copies > 1 && (
        <div className="copy-note" role="status">
          <b>{copies === 2 ? '২' : '৪'} কপি: প্রতিটি কপি পেজের মার্জিন অনুযায়ী নিজের ঘরে বসবে।</b>
          <span>লেখা ঘরের মাপে না ধরলে বাকি লেখা পরের পাতায় চলে যাবে।</span>
        </div>
      )}
      {copies === 1 && (
        <div className="copy-note" role="status">
          <b>১ কপি: আসল A4 মাপে বসবে।</b>
          <span>লেখা ও মার্জিন পেপারে যেমন দেখছেন, তেমনই থাকবে। লেখা এক পাতার বেশি হলে পরের পাতায় চলে যাবে।</span>
          <small>পরামর্শ: একসাথে অনেক জনকে দিতে হলে ২ বা ৪ কপি বেছে পৃষ্ঠা বাঁচাতে পারেন।</small>
        </div>
      )}
      <ol className="steps">
        <li>প্রতিটি কপিতে স্কুলের নাম, পরীক্ষার তথ্য ও প্রশ্নসহ সম্পূর্ণ একই লেখা থাকবে।</li>
        <li>পাশাপাশি ও ৪ কপিতে পেজ A4 Landscape, উপর-নিচে বাছলে A4 Portrait। ফোন ও কম্পিউটারে এই বিন্যাস একই থাকে।</li>
        <li>"PDF" চাপলে প্রিন্ট উইন্ডো খুলবে। সেখানে প্রিভিউ দেখে "Save as PDF" বা "PDF হিসেবে সেভ" বাছুন। ফাইলের নাম শ্রেণি ও বিষয় অনুযায়ী আসবে।</li>
        <li>প্রিন্ট বা বাতিল করার পর এই ট্যাব নিজে বন্ধ হয়ে মূল পেজে ফিরবে।</li>
      </ol>
    </Modal>
  );
}