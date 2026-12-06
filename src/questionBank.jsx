// প্রশ্ন ব্যাংক: GitHub থেকে একাধিক JSON ফাইল (Eight-01.json .. SSC-04.json) লোড করে
// প্রশ্ন বেছে পেপারে যোগ করা বা বদলানো।
// দুটি কাজ:
//   insert  — "+" (প্রথমবার, সাধারণ প্রশ্নে): বাছাই করা প্রশ্নগুলো ওই বক্সের নিচে বসবে।
//   replace — "+" (ব্যাংকের প্রশ্নে আবার): একটি প্রশ্ন বেছে ওই বক্সের জায়গায় বসবে।
// শেষ বাছাই করা শ্রেণি/বিষয়/অধ্যায়/টপিক/ধরন/খোঁজ ব্রাউজারে মনে রাখা হয়, পরের বার খুললে সেগুলোই আসবে।
// ডেটার কাঠামো: শ্রেণি (class) -> বিষয় (sub) -> chapters -> অধ্যায় (Chap) -> topics -> টপিক (topic) -> questions
//   প্রশ্ন: no, type, "question text", images, options, answer, solution
import { useEffect, useMemo, useState } from 'react';
import { Modal } from './ui.jsx';
import { q, esc } from './templates.js';
import katex from 'katex';
import 'katex/dist/katex.min.css'; // KaTeX-এর স্টাইল (ছকের লাইন, ভগ্নাংশ) সরাসরি বান্ডিলে যাবে

export const BANK_BASE = [
  'https://raw.githubusercontent.com/MuhammadAshikurRahman/question-bank/main/Eight-01.json',
  'https://raw.githubusercontent.com/MuhammadAshikurRahman/question-bank/main/Eight-02.json',
  'https://raw.githubusercontent.com/MuhammadAshikurRahman/question-bank/main/SSC-01.json',
  'https://raw.githubusercontent.com/MuhammadAshikurRahman/question-bank/main/SSC-02.json',
  'https://raw.githubusercontent.com/MuhammadAshikurRahman/question-bank/main/SSC-03.json',
  'https://raw.githubusercontent.com/MuhammadAshikurRahman/question-bank/main/SSC-04.json',
];

const PAGE_SIZE = 50;
const FILTER_KEY = 'qgen-bank-filter';
const FILTER_MAP_KEY = 'qgen-bank-filter-map';
const cache = {}; // url -> ডেটা (একবার আনলেই হয়)

function fileNameFromUrl(url) {
  try {
    const clean = String(url).split('?')[0];
    return clean.substring(clean.lastIndexOf('/') + 1) || clean;
  } catch {
    return String(url);
  }
}

// ব্রাউজারে সংরক্ষণ: ব্যর্থ হলেও অ্যাপ চলবে (private window ইত্যাদি)
function readFilter() {
  try {
    return JSON.parse(localStorage.getItem(FILTER_KEY)) || {};
  } catch {
    return {};
  }
}
function saveFilter(f) {
  try {
    localStorage.setItem(FILTER_KEY, JSON.stringify(f));
  } catch {
    /* ignore */
  }
}

// প্রতিটি প্রশ্ন-বক্সের (bank id) নিজের শেষ ফিল্টার: { [id]: filter }
function readFilterMap() {
  try {
    return JSON.parse(localStorage.getItem(FILTER_MAP_KEY)) || {};
  } catch {
    return {};
  }
}
function saveFilterFor(ids, f) {
  try {
    const m = readFilterMap();
    ids.forEach((id) => {
      m[id] = f;
    });
    localStorage.setItem(FILTER_MAP_KEY, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}

async function loadFileByUrl(url) {
  if (!cache[url]) {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`${fileNameFromUrl(url)} (${res.status})`);
    }
    cache[url] = await res.json();
  }
  return cache[url];
}

const imgUrl = (im) => {
  const u = typeof im === 'string' ? im : im && (im.url || im.src);
  return typeof u === 'string' && /^https?:\/\//i.test(u) ? u : '';
};

// প্রশ্নের লেখা থেকে ওয়েবসাইট/বইয়ের নাম বাদ (ছোট-বড় হাতের অক্ষর আলাদা নয়)
const NOISE =
  /\(?\s*(?:dari\s*koma\s*\.\s*com|dari\s*koma\s*special|dari\s*koma|দাঁড়ি\s*কমা\s*স্পেশাল|দাঁড়ি\s*কমা|দাড়ি\s*কমা\s*স্পেশাল|দাড়ি\s*কমা|বোর্ড\s*বই|\[ছবি\])\s*\)?/giu;
const INVIS = /[\u00AD\u200B-\u200D\uFEFF]/g;

function cleanNoise(t) {
  return String(t || '')
    .normalize('NFC')
    .replace(INVIS, '')
    .replace(NOISE, ' ')
    .replace(/\(\s*\)/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([।,?.])/g, '$1')
    .replace(/^\s*[:।,\-–]\s*/, '')
    .trim();
}

// ধরনের নাম এক রকম করা: cq = সৃজনশীল, mcq = বহুনির্বাচনী (ডেটার বানান যা-ই হোক)
function canonType(t) {
  const v = String(t || '')
    .normalize('NFC')
    .replace(INVIS, '')
    .trim();
  if (/mcq|বহুনির্বাচন/i.test(v)) return 'বহুনির্বাচনী প্রশ্ন';
  if (/\bcq\b|সৃজনশীল/i.test(v)) return 'সৃজনশীল প্রশ্ন';
  return v;
}

// নেস্টেড ডেটাকে সমতল প্রশ্নের তালিকায় বদলায়। id স্থির থাকে (file + ক্রম), তাই প্রশ্নটি আবার খুঁজে পাওয়া যায়
function flatten(file, blocks) {
  const out = [];
  let n = 0;
  (Array.isArray(blocks) ? blocks : [blocks]).forEach((b) => {
    if (!b || typeof b !== 'object') return;
    (b.chapters || []).forEach((ch) => {
      if (!ch || typeof ch !== 'object') return;
      (ch.topics || []).forEach((tp) => {
        if (!tp || typeof tp !== 'object') return;
        (tp.questions || []).forEach((qq) => {
          if (!qq || typeof qq !== 'object') return;
          const text = cleanNoise(qq['question text'] || '');
          if (!text) return;
          out.push({
            id: `${file}|${n++}`,
            cls: String(b.class || ''),
            sub: cleanNoise(b.sub || ''),
            chap: cleanNoise(ch.Chap || '(অধ্যায় নেই)'),
            topic: cleanNoise(tp.topic || ''),
            type: canonType(qq.type),
            source: cleanNoise(qq.source || qq.book || b.source || b.book || ''),
            num: qq.no != null ? String(qq.no) : '',
            text,
            options: (qq.options || []).map((o) => cleanNoise(o)).filter((o) => o.trim()),
            images: (qq.images || []).map(imgUrl).filter(Boolean),
          });
        });
      });
    });
  });
  return out;
}

// ---------- লেখা থেকে ক/খ/গ/ঘ ও গণিত ----------
const LBL = '[কখগঘঙচছজঝঞটঠ]{1,2}';
function stripLabel(s) {
  return String(s)
    .replace(new RegExp(`^\\s*\\(\\s*${LBL}\\s*\\)\\s*`), '')
    .replace(new RegExp(`^\\s*${LBL}\\s*[.।)]\\s*`), '');
}

const MATH_RE = /\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;

function gridArrays(tex) {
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

function mathSpan(src) {
  const tex = gridArrays(String(src).trim());
  if (!/[\\^_{}]/.test(tex)) return esc(tex);
  const html = katex.renderToString(tex, { throwOnError: false, displayMode: false, output: 'html' });
  return `<span class="mi kx" contenteditable="false" data-kind="kx" data-tex="${esc(tex)}">${html}</span>`;
}

function inlineHTML(text) {
  let out = '';
  let last = 0;
  text.replace(MATH_RE, (m, a, b, c, d, off) => {
    out += esc(text.slice(last, off)) + mathSpan(a ?? b ?? c ?? d ?? '');
    last = off + m.length;
    return m;
  });
  return out + esc(text.slice(last));
}

const TEXT_CMD = /\\(?:text|textrm|mathrm|mbox)\{([^{}]*)\}/g;
const BOLD_CMD = /\\(?:textbf|mathbf)\{([^{}]*)\}/g;
function cellHTML(raw) {
  const s = String(raw).trim().replace(BOLD_CMD, '**$1**').replace(TEXT_CMD, '$1');
  return s
    .split('**')
    .map((part, i) => (i % 2 ? `<b>${inlineHTML(part)}</b>` : inlineHTML(part)))
    .join('');
}
function arrayTable(body) {
  const rows = body
    .replace(/\\hline/g, '')
    .split(/\\\\/)
    .map((r) => r.trim())
    .filter((r) => r.length);
  if (!rows.length) return '';
  const grid = rows.map((r) => r.split('&').map((c) => c.trim()));
  const w = Math.max(...grid.map((r) => r.length));
  const head = /\\textbf|\\mathbf/.test(rows[0]);
  const tr = (r, i) =>
    `<tr>${Array.from({ length: w }, (_, j) => {
      const tag = head && i === 0 ? 'th' : 'td';
      return `<${tag}>${cellHTML(r[j] ?? '')}</${tag}>`;
    }).join('')}</tr>`;
  return `<table class="t" style="width:100%;table-layout:auto"><tbody>${grid.map(tr).join('')}</tbody></table>`;
}
const ARR_LINE = /^\s*\\\(\s*\\begin\{array\}\{[^}]*\}([\s\S]*?)\\end\{array\}\s*\\\)\s*$/;

function tableHTML(rows) {
  const w = Math.max(...rows.map((r) => r.length));
  const row = (r, tag) =>
    `<tr>${Array.from({ length: w }, (_, j) => `<${tag}>${inlineHTML(r[j] ?? '')}</${tag}>`).join('')}</tr>`;
  return `<table class="t"><tbody>${rows.map((r, i) => row(r, i === 0 ? 'th' : 'td')).join('')}</tbody></table>`;
}

const CELL_SEP = /\t|\\t|\s{2,}|\s*\|\s*/;

function joinMathLines(rawLines) {
  const count = (str, re) => (str.match(re) || []).length;
  const out = [];
  let buf = null;
  rawLines.forEach((raw) => {
    if (buf !== null) {
      buf += '\n' + raw;
      if (count(buf, /\\\(/g) <= count(buf, /\\\)/g)) {
        out.push(buf);
        buf = null;
      }
      return;
    }
    if (count(raw, /\\\(/g) > count(raw, /\\\)/g)) buf = raw;
    else out.push(raw);
  });
  if (buf !== null) out.push(buf);
  return out;
}

function textHTML(text, keep = false) {
  let out = '';
  let rows = null;
  const flush = () => {
    if (rows) out += tableHTML(rows);
    rows = null;
  };
  joinMathLines(text.split('\n')).forEach((raw) => {
    const l = raw.replace(/\s+$/, '');
    if (!l.trim()) return flush();
    const arr = l.match(ARR_LINE);
    if (arr) {
      flush();
      out += arrayTable(arr[1]);
      return;
    }
    const hasMath = /\\\(|\\\[|\$/.test(l);
    const cells = hasMath ? [l] : l.split(CELL_SEP).map((c) => c.trim());
    if (cells.length > 1) {
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      (rows = rows || []).push(cells);
      return;
    }
    flush();
    out += `<p>${inlineHTML(keep ? l.trim() : stripLabel(l.trim()))}</p>`;
  });
  flush();
  return out;
}

const normType = (t) =>
  String(t || '')
    .normalize('NFC')
    .replace(INVIS, '')
    .trim();
const isMcq = (it) => {
  const t = normType(it.type);
  return /mcq/i.test(t) || (t.includes('বহু') && t.includes('বাচ'));
};

function splitMcq(text) {
  const MARK = /\(\s*[কখগঘঙ]\s*\)/g;
  const idx = [...text.matchAll(MARK)];
  if (idx.length >= 2) {
    const stem = text.slice(0, idx[0].index).trim();
    const opts = idx
      .map((m, i) => text.slice(m.index + m[0].length, i + 1 < idx.length ? idx[i + 1].index : undefined).trim())
      .filter(Boolean);
    return { stem, opts };
  }
  const lines = text.split('\n');
  const isOpt = (l) => /^\s*\(\s*[কখগঘঙ]\s*\)|^\s*[কখগঘঙ]\s*[.।)]\s/.test(l);
  const opts = lines.filter(isOpt);
  if (opts.length >= 2) {
    return { stem: lines.filter((l) => !isOpt(l)).join('\n').trim(), opts: opts.map((l) => l.trim()) };
  }
  return null;
}

function splitOptions(list) {
  const MK = /\(\s*[কখগঘঙ]\s*\)/g;
  return list.flatMap((o) => {
    const idx = [...String(o).matchAll(MK)];
    if (idx.length < 2) return [o];
    return idx.map((m, i) => String(o).slice(m.index, i + 1 < idx.length ? idx[i + 1].index : undefined).trim());
  });
}

const MATH_STRIP = /\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|\$[^$\n]*\$|\\[a-zA-Z]+/g;
export function isEnglishItem(it) {
  const prose = [it.text || '', ...(it.options || [])].join(' ').replace(MATH_STRIP, ' ');
  const en = (prose.match(/[A-Za-z]/g) || []).length;
  const bn = (prose.match(/[ঀ-৿]/g) || []).length;
  return en >= 8 && bn * 8 <= en;
}

export function bodyHTML(it, preview = false) {
  let body = '';
  let text = it.text;
  let options = splitOptions(it.options);
  if (isMcq(it) && !options.length) {
    const sp = splitMcq(text);
    if (sp) {
      text = sp.stem;
      options = sp.opts;
    }
  }
  it.images.forEach((u) => {
    body += `<p><img class="pimg" src="${esc(u)}" alt="" style="max-width:50%;max-height:35mm;height:auto"></p>`;
  });
  body += textHTML(text.replace(/^\s*[0-9০-৯]+\s*[.।)]\s+/, ''), preview);
  if (options.length) {
    const opts = options.map((o) => inlineHTML(preview ? o.trim() : stripLabel(o.trim())));
    const mcq = isMcq(it);
    const cls = mcq ? 'mcq-bn' : 'cq-bn';
    const en = isEnglishItem(it);
    const marker = en ? 'list-style-type:none;padding-left:0;margin-left:0;' : 'list-style-type:none;';
    const list =
      `<ol class="ol-${cls}${en ? ' ol-en' : ''}" data-kind="${cls}" style="column-count:auto;display:block;${marker}">` +
      opts.map((o) => `<li>${o}</li>`).join('') +
      '</ol>';
    body += mcq ? `<div class="cols" style="--n:2">${list}</div>` : list;
  }
  return body;
}

export function questionHTML(it) {
  return q(bodyHTML(it), '');
}

const CSS = `
.qb-filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; margin-bottom: 10px; }
.qb-filters select, .qb-filters input { font: inherit; padding: 8px; border: 1px solid #cbd5e1; border-radius: 8px; min-width: 0; width: 100%; box-sizing: border-box; }
.qb-list { max-height: 50vh; overflow: auto; border: 1px solid #e2e8f0; border-radius: 10px; }
.qb-item { display: flex; gap: 10px; align-items: flex-start; padding: 10px; border-bottom: 1px solid #f1f5f9; cursor: pointer; }
.qb-item input { margin-top: 4px; }
.qb-text { line-height: 1.5; }
.qb-preview { font-family: var(--ff, "Nikosh", "Noto Sans Bengali", sans-serif); font-size: 16px; }
.qb-preview p { margin: 0 0 .2em; }
.qb-preview table.t { border-collapse: collapse; width: 85%; margin: 4px auto; table-layout: fixed; }
.qb-preview table.t th, .qb-preview table.t td { border: 1px solid #000; padding: 3px 7px; }
.qb-preview .mi.kx { display: inline-block; max-width: 100%; vertical-align: middle; }
.qb-preview .mi.kx .katex, .qb-preview .mi.kx .katex .text { font-family: inherit !important; font-style: normal !important; }
.qb-num { font-weight: 700; color: #0f766e; margin-right: 4px; }
.qb-meta { font-size: 12px; color: #64748b; margin-top: 2px; }
.qb-tag { font-size: 11px; color: #b45309; background: #fffbeb; border-radius: 4px; padding: 0 4px; margin-left: 6px; }
.qb-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.qb-msg { padding: 14px; color: #b45309; }
`;

export function QuestionBank({ onClose, onAdd, replace = false, currentKey = '' }) {
  const saved = useMemo(() => (currentKey && readFilterMap()[currentKey]) || readFilter(), [currentKey]);
  const [all, setAll] = useState(null);
  const [err, setErr] = useState('');
  const [cls, setCls] = useState(saved.cls || '');
  const [sub, setSub] = useState(saved.sub || '');
  const [chap, setChap] = useState(saved.chap || '');
  const [topic, setTopic] = useState(saved.topic || '');
  const [src, setSrc] = useState(saved.src || '');
  const [type, setType] = useState(saved.type || '');
  const [query, setQuery] = useState(saved.query || '');
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState(() => new Map());

  useEffect(() => {
    saveFilter({ cls, sub, src, chap, topic, type, query });
  }, [cls, sub, src, chap, topic, type, query]);

  useEffect(() => {
    let live = true;
    const urls = Array.isArray(BANK_BASE) ? BANK_BASE.filter(Boolean) : [];
    if (!urls.length) {
      setErr('প্রশ্ন ব্যাংক পাওয়া যায়নি। BANK_BASE তালিকা চেক করুন।');
      return;
    }

    Promise.allSettled(
      urls.map((u) => {
        const fname = fileNameFromUrl(u);
        return loadFileByUrl(u).then((d) => flatten(fname, d));
      })
    )
      .then((results) => {
        if (!live) return;
        const merged = [];
        const failed = [];
        results.forEach((r, idx) => {
          if (r.status === 'fulfilled') {
            merged.push(...r.value);
          } else {
            failed.push(fileNameFromUrl(urls[idx]));
          }
        });
        if (!merged.length) {
          setErr('প্রশ্ন ব্যাংক পাওয়া যায়নি। ইন্টারনেট বা ফাইল লিংক চেক করুন।');
          return;
        }
        setAll(merged);
        if (failed.length) {
          setErr(`কিছু ফাইল লোড হয়নি: ${failed.join(', ')}`);
        }
      })
      .catch(() => {
        if (live) setErr('প্রশ্ন ব্যাংক পাওয়া যায়নি। ইন্টারনেট বা ফাইল লিংক চেক করুন।');
      });

    return () => {
      live = false;
    };
  }, []);

  const classes = useMemo(() => [...new Set((all || []).map((i) => i.cls))].filter(Boolean), [all]);
  const inCls = useMemo(() => (all || []).filter((i) => i.cls === cls), [all, cls]);
  const subjects = useMemo(() => [...new Set(inCls.map((i) => i.sub))].filter(Boolean), [inCls]);
  const inSub = useMemo(() => inCls.filter((i) => i.sub === sub), [inCls, sub]);
  const srcKey = (v) => String(v || '').trim().toLowerCase();
  const sources = useMemo(() => {
    const m = new Map();
    inSub.forEach((i) => {
      const k = srcKey(i.source);
      if (k && !m.has(k)) m.set(k, i.source.trim());
    });
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [inSub]);
  const chapters = useMemo(() => [...new Set(inSub.map((i) => i.chap))], [inSub]);
  const inChap = useMemo(
    () => inSub.filter((i) => (!chap || i.chap === chap) && (!src || srcKey(i.source) === src)),
    [inSub, chap, src]
  );
  const topics = useMemo(() => [...new Set(inChap.map((i) => i.topic))].filter(Boolean), [inChap]);
  const types = useMemo(
    () => [...new Set(inChap.filter((i) => !topic || i.topic === topic).map((i) => i.type))].filter(Boolean),
    [inChap, topic]
  );
  const matched = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return inChap.filter(
      (i) =>
        (!topic || i.topic === topic) &&
        (!type || i.type === type) &&
        (!needle || i.text.toLowerCase().includes(needle))
    );
  }, [inChap, topic, type, query]);

  useEffect(() => {
    if (!all) return;
    if (cls && !classes.includes(cls)) {
      setCls('');
      setSub('');
      setSrc('');
    } else if (sub && !subjects.includes(sub)) {
      setSub('');
      setSrc('');
    } else if (src && !sources.some(([k]) => k === src)) {
      setSrc('');
    }
  }, [all, classes, subjects, sources, cls, sub, src]);

  const pages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const shown = matched.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);
  const ready = !!cls && !!sub;

  const toggle = (it) =>
    setPicked((prev) => {
      if (replace) return new Map([[it.id, it]]);
      const next = new Map(prev);
      if (next.has(it.id)) next.delete(it.id);
      else next.set(it.id, it);
      return next;
    });
  const pickShown = () =>
    setPicked((prev) => {
      const next = new Map(prev);
      shown.forEach((it) => next.set(it.id, it));
      return next;
    });

  const onCls = (v) => {
    setCls(v);
    setSub('');
    setSrc('');
    setChap('');
    setTopic('');
    setType('');
    setPage(1);
  };
  const onSub = (v) => {
    setSub(v);
    setSrc('');
    setChap('');
    setTopic('');
    setType('');
    setPage(1);
  };
  const onSrc = (v) => {
    setSrc(v);
    setChap('');
    setTopic('');
    setType('');
    setPage(1);
  };
  const onChap = (v) => {
    setChap(v);
    setTopic('');
    setType('');
    setPage(1);
  };
  const onTopic = (v) => {
    setTopic(v);
    setType('');
    setPage(1);
  };
  const onType = (v) => {
    setType(v);
    setPage(1);
  };
  const onQuery = (v) => {
    setQuery(v);
    setPage(1);
  };

  const submit = () => {
    const items = Array.from(picked.values()).map((it) => ({ key: it.id, html: questionHTML(it) }));
    const f = { cls, sub, src, chap, topic, type, query };
    saveFilterFor(items.map((i) => i.key), f);
    onAdd(items);
  };

  return (
    <Modal
      title={replace ? 'প্রশ্ন বদলান' : 'প্রশ্ন ব্যাংক'}
      onClose={onClose}
      actions={
        <>
          <button className="tbtn" onClick={onClose}>বন্ধ</button>
          <button className="tbtn primary" disabled={!picked.size} onClick={submit}>
            {replace ? 'এই প্রশ্নটি বসান' : `পেপারে যোগ করুন (${picked.size})`}
          </button>
        </>
      }
    >
      <style>{CSS}</style>
      {err && <div className="qb-msg">{err}</div>}
      {!err && !all && <div className="qb-msg">লোড হচ্ছে…</div>}

      {all && (
        <>
          <div className="qb-filters">
            <select value={cls} onChange={(e) => onCls(e.target.value)}>
              <option value="">শ্রেণি বাছুন</option>
              {classes.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={sub} disabled={!cls} onChange={(e) => onSub(e.target.value)}>
              <option value="">বিষয় বাছুন</option>
              {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            {sources.length > 0 && (
              <select value={src} disabled={!sub} onChange={(e) => onSrc(e.target.value)}>
                <option value="">সব উৎস</option>
                {sources.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            )}
            <select value={chap} disabled={!sub} onChange={(e) => onChap(e.target.value)}>
              <option value="">সব অধ্যায়</option>
              {chapters.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={topic} disabled={!sub} onChange={(e) => onTopic(e.target.value)}>
              <option value="">সব টপিক</option>
              {topics.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select value={type} disabled={!sub} onChange={(e) => onType(e.target.value)}>
              <option value="">সব ধরন</option>
              {types.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <input placeholder="প্রশ্নে খুঁজুন" value={query} onChange={(e) => onQuery(e.target.value)} />
          </div>

          <div className="qb-list">
            {!ready && <div className="qb-msg">উপরে শ্রেণি ও বিষয় বাছুন।</div>}
            {ready && matched.length === 0 && <div className="qb-msg">কোনো প্রশ্ন পাওয়া যায়নি।</div>}
            {shown.map((it) => (
              <label key={it.id} className="qb-item">
                <input
                  type={replace ? 'radio' : 'checkbox'}
                  name={replace ? 'qb-replace' : undefined}
                  checked={picked.has(it.id)}
                  onChange={() => toggle(it)}
                />
                <div>
                  <div className="qb-text">
                    {it.num && <span className="qb-num">{it.num}.</span>}
                    <div className="qb-preview" dangerouslySetInnerHTML={{ __html: bodyHTML(it, true) }} />
                    {it.id === currentKey && <span className="qb-tag">বর্তমান</span>}
                  </div>
                  <div className="qb-meta">{[it.chap, it.topic, it.type].filter(Boolean).join(' · ')}</div>
                </div>
              </label>
            ))}
          </div>

          {ready && matched.length > 0 && (
            <div className="qb-row">
              <button className="tbtn" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>‹ আগে</button>
              <span className="qb-meta">
                পাতা {cur} / {pages} · মোট {matched.length}টি ({PAGE_SIZE}টি করে)
              </span>
              <button className="tbtn" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>পরে ›</button>
            </div>
          )}

          {!replace && (
            <div className="qb-row">
              <button className="tbtn" disabled={!shown.length} onClick={pickShown}>এই পাতার সব বাছুন</button>
              <span className="qb-meta">বাছাই করা: {picked.size}</span>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}