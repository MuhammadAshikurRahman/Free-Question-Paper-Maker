// প্রশ্ন ব্যাংক থেকে প্রশ্ন বেছে পেপারে যোগ করার ডায়ালগ। ডেটা public/bank/ থেকে আসে (tools/export_bank.py)।
import { useEffect, useMemo, useState } from 'react';
import { BANK_BASE } from './bank.js';

const cache = {};
const PAGE_SIZE = 50;

const CSS = `
.bk-overlay { position: fixed; inset: 0; background: rgba(15, 23, 42, .45); display: flex; align-items: center; justify-content: center; z-index: 80; padding: 12px; }
.bk-box { background: #fff; color: #0f172a; width: min(760px, 100%); max-height: 90vh; display: flex; flex-direction: column; border-radius: 14px; box-shadow: 0 20px 50px rgba(0,0,0,.25); overflow: hidden; }
.bk-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-weight: 700; }
.bk-filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; padding: 12px 16px; }
.bk-filters select, .bk-filters input { font: inherit; padding: 8px; border: 1px solid #cbd5e1; border-radius: 8px; min-width: 0; }
.bk-list { overflow: auto; padding: 0 16px; flex: 1; min-height: 160px; }
.bk-item { display: flex; gap: 10px; align-items: flex-start; padding: 10px 0; border-bottom: 1px solid #f1f5f9; cursor: pointer; }
.bk-item input { margin-top: 4px; }
.bk-text { white-space: pre-wrap; line-height: 1.5; }
.bk-num { display: inline-block; min-width: 2.2em; font-weight: 700; color: #0f766e; }
.bk-meta { font-size: 12px; color: #64748b; margin-top: 2px; }
.bk-pager { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 10px 16px; border-top: 1px solid #e2e8f0; flex-wrap: wrap; }
.bk-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 16px; border-top: 1px solid #e2e8f0; flex-wrap: wrap; }
.bk-btn { font: inherit; padding: 8px 14px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; }
.bk-btn.primary { background: #0f766e; color: #fff; border-color: #0f766e; }
.bk-btn:disabled { opacity: .5; cursor: default; }
.bk-msg { padding: 16px; color: #b45309; }
`;

export function BankDialog({ onClose, onAdd }) {
  const [index, setIndex] = useState(null);
  const [err, setErr] = useState('');
  const [cls, setCls] = useState('');
  const [subj, setSubj] = useState('');
  const [chap, setChap] = useState('');
  const [topic, setTopic] = useState('');
  const [qtype, setQtype] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [picked, setPicked] = useState(() => new Map());

  useEffect(() => {
    let live = true;
    fetch(BANK_BASE + 'index.json')
      .then((r) => {
        if (!r.ok) throw new Error('index');
        return r.json();
      })
      .then((d) => live && setIndex(d))
      .catch(() => live && setErr('প্রশ্ন ব্যাংক পাওয়া যায়নি।'));
    return () => {
      live = false;
    };
  }, []);

  const classes = useMemo(() => (index ? [...new Set(index.groups.map((g) => g.class))] : []), [index]);
  const subjects = useMemo(
    () => (index && cls ? index.groups.filter((g) => g.class === cls).map((g) => g.subject) : []),
    [index, cls]
  );
  const group = index && cls && subj ? index.groups.find((g) => g.class === cls && g.subject === subj) : null;
  const file = group ? group.file : '';

  useEffect(() => {
    if (!file) {
      setItems([]);
      return;
    }
    let live = true;
    const load = cache[file]
      ? Promise.resolve(cache[file])
      : fetch(BANK_BASE + file).then((r) => r.json());
    load
      .then((d) => {
        cache[file] = d;
        if (live) setItems(d);
      })
      .catch(() => live && setErr('এই অংশটি লোড হয়নি।'));
    return () => {
      live = false;
    };
  }, [file]);

  // টপিক ও ধরনের তালিকা: বাছা অধ্যায়ের ভেতরের
  const topics = useMemo(
    () => [...new Set(items.filter((it) => !chap || it.chapter === chap).map((it) => it.topic).filter(Boolean))],
    [items, chap]
  );
  const qtypes = useMemo(
    () => [...new Set(items.filter((it) => (!chap || it.chapter === chap) && (!topic || it.topic === topic)).map((it) => it.qtype).filter(Boolean))],
    [items, chap, topic]
  );

  // সব মিলে যাওয়া প্রশ্ন (পাতায় ভাগ হবে)
  const matched = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter(
      (it) =>
        (!chap || it.chapter === chap) &&
        (!topic || it.topic === topic) &&
        (!qtype || it.qtype === qtype) &&
        (!needle || (it.text || '').toLowerCase().includes(needle))
    );
  }, [items, chap, topic, qtype, query]);

  const pages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown = useMemo(
    () => matched.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE),
    [matched, current]
  );

  // ফিল্টার বদলালে প্রথম পাতায় ফিরে যাবে
  const resetPage = () => setPage(1);

  const toggle = (it) => {
    setPicked((prev) => {
      const next = new Map(prev);
      if (next.has(it.id)) next.delete(it.id);
      else next.set(it.id, it);
      return next;
    });
  };
  const pickShown = () => {
    setPicked((prev) => {
      const next = new Map(prev);
      shown.forEach((it) => next.set(it.id, it));
      return next;
    });
  };

  return (
    <div className="bk-overlay" role="dialog" aria-modal="true" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <style>{CSS}</style>
      <div className="bk-box">
        <div className="bk-head">
          <span>প্রশ্ন ব্যাংক</span>
          <button type="button" className="bk-btn" onClick={onClose}>বন্ধ</button>
        </div>

        {err && <div className="bk-msg">{err}</div>}
        {!err && !index && <div className="bk-msg">লোড হচ্ছে…</div>}

        {index && (
          <>
            <div className="bk-filters">
              <select value={cls} onChange={(e) => { setCls(e.target.value); setSubj(''); setChap(''); setTopic(''); setQtype(''); resetPage(); }}>
                <option value="">শ্রেণি বাছুন</option>
                {classes.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={subj} disabled={!cls} onChange={(e) => { setSubj(e.target.value); setChap(''); setTopic(''); setQtype(''); resetPage(); }}>
                <option value="">বিষয় বাছুন</option>
                {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={chap} disabled={!group} onChange={(e) => { setChap(e.target.value); setTopic(''); setQtype(''); resetPage(); }}>
                <option value="">সব অধ্যায়</option>
                {(group ? group.chapters : []).map((c) => (
                  <option key={c.name} value={c.name}>{c.name} ({c.count})</option>
                ))}
              </select>
              <select value={topic} disabled={!group} onChange={(e) => { setTopic(e.target.value); setQtype(''); resetPage(); }}>
                <option value="">সকল টপিক</option>
                {topics.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <select value={qtype} disabled={!group} onChange={(e) => { setQtype(e.target.value); resetPage(); }}>
                <option value="">সকল ধরন</option>
                {qtypes.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <input
                placeholder="প্রশ্নে খুঁজুন"
                value={query}
                onChange={(e) => { setQuery(e.target.value); resetPage(); }}
              />
            </div>

            <div className="bk-list">
              {!group && <div className="bk-msg" style={{ color: '#64748b' }}>উপরে শ্রেণি ও বিষয় বাছুন।</div>}
              {group && matched.length === 0 && <div className="bk-msg" style={{ color: '#64748b' }}>কোনো প্রশ্ন পাওয়া যায়নি।</div>}
              {shown.map((it) => (
                <label key={it.id} className="bk-item">
                  <input type="checkbox" checked={picked.has(it.id)} onChange={() => toggle(it)} />
                  <div>
                    <div className="bk-text">
                      {it.num && <span className="bk-num">{it.num}.</span>} {it.text}
                    </div>
                    <div className="bk-meta">
                      {it.chapter || ''}{it.topic ? ` · ${it.topic}` : ''}{it.qtype ? ` · ${it.qtype}` : ''}
                    </div>
                  </div>
                </label>
              ))}
            </div>

            {group && matched.length > 0 && (
              <div className="bk-pager">
                <button type="button" className="bk-btn" disabled={current <= 1} onClick={() => setPage(current - 1)}>
                  ‹ আগে
                </button>
                <span className="bk-meta">
                  পাতা {current} / {pages} · মোট {matched.length}টি প্রশ্ন ({PAGE_SIZE}টি করে)
                </span>
                <button type="button" className="bk-btn" disabled={current >= pages} onClick={() => setPage(current + 1)}>
                  পরে ›
                </button>
              </div>
            )}

            <div className="bk-foot">
              <button type="button" className="bk-btn" disabled={!shown.length} onClick={pickShown}>
                এই পাতার সব বাছুন
              </button>
              <span className="bk-meta">বাছাই করা: {picked.size}</span>
              <button
                type="button"
                className="bk-btn primary"
                disabled={!picked.size}
                onClick={() => onAdd(Array.from(picked.values()))}
              >
                পেপারে যোগ করুন
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}