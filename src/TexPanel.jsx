// সমীকরণ অংশ: MathDialog-এর ভেতরে বসে। সংকেত লিখুন, নিচে সাথে সাথে দেখুন,
// আর চিহ্ন/ছাঁচের বাটন থেকে বসান। বাটনে "@" থাকলে কার্সর সেখানে যায় (যেমন \frac{@}{}).
import { useMemo, useRef, useState } from 'react';
import katex from 'katex';
import { gridArrays } from './texMath.js';
import './texDialog.css';

const GROUPS = [
  {
    title: 'ভগ্নাংশ ও মূল',
    items: [
      ['\\frac{a}{b}', '\\frac{@}{}'],
      ['\\dfrac{a}{b}', '\\dfrac{@}{}'],
      ['\\sqrt{x}', '\\sqrt{@}'],
      ['\\sqrt[n]{x}', '\\sqrt[@]{}'],
      ['\\frac{1}{x}', '\\frac{1}{@}'],
    ],
  },
  {
    title: 'ঘাত ও নিচের সংখ্যা',
    items: [
      ['x^{2}', '^{@}'],
      ['x_{1}', '_{@}'],
      ['x_{1}^{2}', '_{@}^{}'],
      ['x^{\\prime}', '^{\\prime}'],
      ['10^{-3}', '10^{@}'],
    ],
  },
  {
    title: 'বড় চিহ্ন ও সীমা',
    items: [
      ['\\int_{a}^{b}', '\\int_{@}^{}'],
      ['\\iint', '\\iint'],
      ['\\oint', '\\oint'],
      ['\\sum_{i=1}^{n}', '\\sum_{@}^{}'],
      ['\\prod_{i=1}^{n}', '\\prod_{@}^{}'],
      ['\\lim_{x\\to a}', '\\lim_{@ \\to }'],
      ['\\frac{d}{dx}', '\\frac{d@}{dx}'],
      ['\\frac{\\partial}{\\partial x}', '\\frac{\\partial @}{\\partial x}'],
    ],
  },
  {
    title: 'ভেক্টর ও দাগ',
    items: [
      ['\\vec{a}', '\\vec{@}'],
      ['\\hat{a}', '\\hat{@}'],
      ['\\bar{a}', '\\bar{@}'],
      ['\\dot{x}', '\\dot{@}'],
      ['\\ddot{x}', '\\ddot{@}'],
      ['\\overline{AB}', '\\overline{@}'],
      ['\\overrightarrow{AB}', '\\overrightarrow{@}'],
      ['\\underline{x}', '\\underline{@}'],
    ],
  },
  {
    title: 'তীর (রাসায়নিক বিক্রিয়াসহ)',
    items: [
      ['\\rightarrow', '\\rightarrow'],
      ['\\leftarrow', '\\leftarrow'],
      ['\\leftrightarrow', '\\leftrightarrow'],
      ['\\Rightarrow', '\\Rightarrow'],
      ['\\Leftrightarrow', '\\Leftrightarrow'],
      ['\\longrightarrow', '\\longrightarrow'],
      ['\\longleftarrow', '\\longleftarrow'],
      ['\\xrightarrow{\\Delta}', '\\xrightarrow{@}'],
      ['\\rightleftharpoons', '\\rightleftharpoons'],
      ['\\uparrow', '\\uparrow'],
      ['\\downarrow', '\\downarrow'],
    ],
  },
  {
    title: 'বন্ধনী ও শর্ত',
    items: [
      ['( )', '\\left( @ \\right)'],
      ['[ ]', '\\left[ @ \\right]'],
      ['\\{ \\}', '\\left\\{ @ \\right\\}'],
      ['| |', '\\left| @ \\right|'],
      ['\\langle \\rangle', '\\langle @ \\rangle'],
      ['( )', '( @ )'],
      ['\\begin{cases} a \\\\ b \\end{cases}', '\\begin{cases} @ \\\\  \\end{cases}'],
      ['\\begin{aligned} a &= b \\\\ &= c \\end{aligned}', '\\begin{aligned} @ &=  \\\\ &=  \\end{aligned}'],
    ],
  },
  {
    title: 'ছক (ম্যাট্রিক্স)',
    items: [
      ['2×2 ()', '\\begin{pmatrix} @ & \\\\ & \\end{pmatrix}'],
      ['2×2 []', '\\begin{bmatrix} @ & \\\\ & \\end{bmatrix}'],
      ['2×2 ||', '\\begin{vmatrix} @ & \\\\ & \\end{vmatrix}'],
      ['ছক (রেখাসহ)', '\\begin{array}{|c|c|} \\hline @ & \\\\ \\hline & \\\\ \\hline \\end{array}'],
      ['৩ সারি ছক', '\\begin{array}{|c|c|c|} \\hline @ & & \\\\ \\hline & & \\\\ \\hline & & \\\\ \\hline \\end{array}'],
    ],
  },
  {
    title: 'গ্রিক অক্ষর',
    items: [
      ['\\alpha', '\\alpha'], ['\\beta', '\\beta'], ['\\gamma', '\\gamma'], ['\\delta', '\\delta'],
      ['\\epsilon', '\\epsilon'], ['\\theta', '\\theta'], ['\\lambda', '\\lambda'], ['\\mu', '\\mu'],
      ['\\pi', '\\pi'], ['\\rho', '\\rho'], ['\\sigma', '\\sigma'], ['\\tau', '\\tau'],
      ['\\phi', '\\phi'], ['\\omega', '\\omega'], ['\\Delta', '\\Delta'], ['\\Omega', '\\Omega'],
      ['\\Sigma', '\\Sigma'], ['\\Pi', '\\Pi'], ['\\Theta', '\\Theta'], ['\\Lambda', '\\Lambda'],
    ],
  },
  {
    title: 'গাণিতিক চিহ্ন',
    items: [
      ['\\pm', '\\pm'], ['\\mp', '\\mp'], ['\\times', '\\times'], ['\\div', '\\div'],
      ['\\cdot', '\\cdot'], ['\\leq', '\\leq'], ['\\geq', '\\geq'], ['\\neq', '\\neq'],
      ['\\approx', '\\approx'], ['\\equiv', '\\equiv'], ['\\infty', '\\infty'], ['\\propto', '\\propto'],
      ['\\degree', '\\degree'], ['\\angle', '\\angle'], ['\\perp', '\\perp'], ['\\parallel', '\\parallel'],
      ['\\triangle', '\\triangle'], ['\\therefore', '\\therefore'], ['\\because', '\\because'], ['\\sim', '\\sim'],
      ['\\ll', '\\ll'], ['\\gg', '\\gg'], ['\\%', '\\%'], ['\\circ', '\\circ'],
    ],
  },
  {
    title: 'রোমান সংখ্যা (ছোট)',
    items: [
      ['\\mathrm{i}', '\\mathrm{i}'], ['\\mathrm{ii}', '\\mathrm{ii}'], ['\\mathrm{iii}', '\\mathrm{iii}'],
      ['\\mathrm{iv}', '\\mathrm{iv}'], ['\\mathrm{v}', '\\mathrm{v}'], ['\\mathrm{vi}', '\\mathrm{vi}'],
      ['\\mathrm{vii}', '\\mathrm{vii}'], ['\\mathrm{viii}', '\\mathrm{viii}'], ['\\mathrm{ix}', '\\mathrm{ix}'],
      ['\\mathrm{x}', '\\mathrm{x}'], ['\\mathrm{xi}', '\\mathrm{xi}'], ['\\mathrm{xii}', '\\mathrm{xii}'],
    ],
  },
  {
    title: 'ফাংশন',
    items: [
      ['\\sin', '\\sin '], ['\\cos', '\\cos '], ['\\tan', '\\tan '], ['\\cot', '\\cot '],
      ['\\sec', '\\sec '], ['\\csc', '\\csc '], ['\\sinh', '\\sinh '], ['\\cosh', '\\cosh '],
      ['\\log', '\\log '], ['\\ln', '\\ln '], ['\\exp', '\\exp '], ['\\max', '\\max '],
      ['\\min', '\\min '], ['\\det', '\\det '], ['\\arg', '\\arg '], ['\\operatorname{rad}', '\\operatorname{@}'],
    ],
  },
  {
    title: 'সেট ও যুক্তি',
    items: [
      ['\\in', '\\in'], ['\\notin', '\\notin'], ['\\subset', '\\subset'], ['\\subseteq', '\\subseteq'],
      ['\\cup', '\\cup'], ['\\cap', '\\cap'], ['\\emptyset', '\\emptyset'], ['\\forall', '\\forall'],
      ['\\exists', '\\exists'], ['\\neg', '\\neg'], ['\\land', '\\land'], ['\\lor', '\\lor'],
      ['\\mathbb{R}', '\\mathbb{@}'], ['\\mathbb{N}', '\\mathbb{N}'], ['\\mathbb{Z}', '\\mathbb{Z}'], ['\\mathbb{Q}', '\\mathbb{Q}'],
    ],
  },
  {
    title: 'লেখা, একক ও ফাঁক',
    items: [
      ['\\text{লেখা}', '\\text{@}'],
      ['\\mathrm{m/s}', '\\mathrm{@}'],
      ['\\text{ m/s}', '\\text{ m/s}'],
      ['\\text{ মি./সে.}', '\\text{ মি./সে.}'],
      ['\\text{ সেমি}', '\\text{ সেমি}'],
      ['\\text{ kg}', '\\text{ kg}'],
      ['\\text{ J}', '\\text{ J}'],
      ['\\,', '\\,'],
      ['\\quad', '\\quad'],
      ['\\\\', '\\\\'],
    ],
  },
];

const EXAMPLES = [
  ['দ্বিঘাত সমীকরণ', 'x = \\frac{-b \\pm \\sqrt{b^{2}-4ac}}{2a}'],
  ['বেগ-সময়', 'v = u + at'],
  ['অবাধ পতন', 's = ut + \\frac{1}{2}gt^{2}'],
  ['পানির বিক্রিয়া', '2H_{2} + O_{2} \\rightarrow 2H_{2}O'],
  ['অ্যাসিড-ক্ষার', 'CH_{3}COOH \\rightleftharpoons CH_{3}COO^{-} + H^{+}'],
  ['ইন্টিগ্রাল', '\\int_{0}^{1} x^{2}\\,dx = \\frac{1}{3}'],
];

const PALETTE_COLORS = 6;

const GREEK_MAP = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ',
  eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
  nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ',
  upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  to: '→', rightarrow: '→', leftarrow: '←',leftrightarrow: '↔',
  Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔',
  infty: '∞', pm: '±', mp: '∓', times: '×', div: '÷', cdot: '⋅',
  leq: '≤', geq: '≥', neq: '≠', approx: '≈', equiv: '≡',
};

function normalizeTokenKey(raw) {
  const trimmed = String(raw || '').trim();
  if (/^\\(?:text|textrm|mathrm|mbox|operatorname)\s*\{([^{}]*)\}$/.test(trimmed)) {
    return trimmed
      .replace(/^\\(?:text|textrm|mathrm|mbox|operatorname)\s*\{([^{}]*)\}$/, '$1')
      .replace(/\s+/g, '');
  }
  if (/^\\[a-zA-Z]+$/.test(trimmed)) {
    const cmd = trimmed.slice(1);
    return GREEK_MAP[cmd] || cmd;
  }
  return trimmed.replace(/\s+/g, '');
}

function getColorForKey(key, keyColorMap) {
  if (!key) return null;
  if (!keyColorMap.has(key)) {
    keyColorMap.set(key, keyColorMap.size % PALETTE_COLORS);
  }
  return keyColorMap.get(key);
}

// একই আইটেম (যেমন x, 2, a, \to, \infty) সবসময় একই রঙে দেখায়
function splitLinkedParts(input) {
  const str = String(input || '');
  const re =
    /(\\(?:text|textrm|mathrm|mbox|operatorname)\s*\{[^{}]*\}|\\(?:begin|end)\s*\{[^{}]*\}|\\(?:frac|dfrac|tfrac|sqrt|vec|hat|bar|dot|ddot|overline|overrightarrow|underline|left|right)\b|\\[a-zA-Z]+|[A-Za-z0-9]|[+\-=<>*/]+)/g;
  const parts = [];
  const keyColorMap = new Map();
  let last = 0;

  str.replace(re, (match, _g, offset) => {
    if (offset > last) {
      parts.push({ text: str.slice(last, offset), color: null, key: null });
    }
    const isStructuralCmd =
      /^\\(?:begin|end)\s*\{[^{}]*\}$/.test(match) ||
      /^\\(?:frac|dfrac|tfrac|sqrt|vec|hat|bar|dot|ddot|overline|overrightarrow|underline|left|right)$/.test(match);

    if (isStructuralCmd) {
      parts.push({ text: match, color: null, key: null });
    } else {
      const key = normalizeTokenKey(match);
      const color = getColorForKey(key, keyColorMap);
      parts.push({ text: match, color, key });
    }
    last = offset + match.length;
    return match;
  });

  if (last < str.length) {
    parts.push({ text: str.slice(last), color: null, key: null });
  }
  return parts;
}

// KaTeX DOM-এর মধ্যে সংশ্লিষ্ট টেক্সট নোডে একই রঙের ক্লাস বসায়
function colorizeRenderedHtml(html, parts) {
  if (!html || !parts.some((p) => p.color !== null)) return html;
  const container = document.createElement('div');
  container.innerHTML = html;

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  let n;
  while ((n = walker.nextNode())) {
    if (n.nodeValue && n.nodeValue.trim()) {
      textNodes.push(n);
    }
  }

  const coloredParts = parts.filter((p) => p.color !== null && p.key);
  coloredParts.forEach((tok) => {
    const clean = tok.key.replace(/\s+/g, '');
    if (!clean) return;

    textNodes.forEach((node) => {
      if (node.nodeValue.replace(/\s+/g, '').includes(clean)) {
        const targetEl = node.parentElement;
        if (targetEl && !targetEl.classList.contains('katex-html')) {
          targetEl.classList.add(`tok-c-${tok.color}`);
        }
      }
    });
  });

  return container.innerHTML;
}

function render(tex, display) {
  try {
    return katex.renderToString(gridArrays(tex), { throwOnError: false, displayMode: display, output: 'html' });
  } catch (e) {
    return '';
  }
}

function esc0(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

export function TexPanel({ tex, setTex }) {
  const taRef = useRef(null);
  const overlayRef = useRef(null);
  const [open, setOpen] = useState(null);

  const parts = useMemo(() => splitLinkedParts(tex), [tex]);
  const preview = useMemo(() => {
    if (!tex.trim()) return '';
    const raw = render(tex, true);
    return colorizeRenderedHtml(raw, parts);
  }, [tex, parts]);

  const palette = useMemo(
    () => GROUPS.map((g) => ({ ...g, html: g.items.map(([show]) => render(show, false)) })),
    []
  );

  const syncScroll = () => {
    if (taRef.current && overlayRef.current) {
      overlayRef.current.scrollTop = taRef.current.scrollTop;
      overlayRef.current.scrollLeft = taRef.current.scrollLeft;
    }
  };

  const insert = (snip) => {
    const ta = taRef.current;
    const s = ta ? ta.selectionStart : tex.length;
    const e = ta ? ta.selectionEnd : tex.length;
    const at = snip.indexOf('@');
    const text = snip.replace('@', '');
    setTex(tex.slice(0, s) + text + tex.slice(e));
    const pos = s + (at < 0 ? text.length : at);
    setTimeout(() => {
      if (!taRef.current) return;
      taRef.current.focus();
      taRef.current.setSelectionRange(pos, pos);
    }, 0);
  };

  return (
    <div className="tex-dlg">
      <div className="tex-main">
        <label className="tex-lbl">
          সমীকরণ লিখুন — যেমন <code>\frac{'{a}'}{'{b}'}</code>, <code>x^{'{2}'}</code>, <code>H_{'{2}'}O</code> এবং{' '}
          <kbd className="tex-brace-badge">{'{ }'}</kbd> এর ভিতরে টাইপ করুন।
        </label>

        <div className="tex-in-wrap">
          <div ref={overlayRef} className="tex-hi" aria-hidden="true">
            {parts.map((p, idx) =>
              p.color !== null ? (
                <span key={idx} className={`tok-c-${p.color}`}>
                  {p.text}
                </span>
              ) : (
                <span key={idx}>{p.text}</span>
              )
            )}
          </div>
          <textarea
            ref={taRef}
            className="tex-ta"
            value={tex}
            rows={3}
            spellCheck={false}
            placeholder="এখানে লিখুন, অথবা নিচের বাটন থেকে চিহ্ন বসান"
            onScroll={syncScroll}
            onChange={(e) => setTex(e.target.value)}
          />
        </div>

        <div className="tex-prev" aria-label="পূর্বরূপ">
          {preview ? (
            <div dangerouslySetInnerHTML={{ __html: preview }} />
          ) : (
            <span className="tex-empty">পূর্বরূপ এখানে দেখাবে</span>
          )}
        </div>

        <div className="tex-ex">
          <span>উদাহরণ:</span>
          {EXAMPLES.map(([name, t]) => (
            <button key={name} type="button" className="tbtn" onClick={() => setTex(t)}>
              {name}
            </button>
          ))}
        </div>
      </div>

      <div className="tex-pal">
        {palette.map((g) => (
          <div key={g.title} className="tex-grp">
            <button
              type="button"
              className="tex-gtitle"
              onClick={() => setOpen(open === g.title ? null : g.title)}
              aria-expanded={open === g.title}
            >
              {open === g.title ? '▾' : '▸'} {g.title}
            </button>
            {open === g.title && (
              <div className="tex-btns">
                {g.items.map(([show, snip], i) => (
                  <button
                    key={snip + i}
                    type="button"
                    className="tex-sym"
                    title={snip}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insert(snip)}
                    dangerouslySetInnerHTML={{ __html: g.html[i] || esc0(show) }}
                  />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}