import { useEffect, useRef, type ReactNode } from 'react';

export interface NotesText { problem: ReactNode; evidence: { say: string; from: string; href: string }[]; others: ReactNode; helps: ReactNode; limits: ReactNode[]; credit: ReactNode }

/** What stands behind a page: the problem, who measured it, who else works on it, and what is guessed. */
export function Notes({ open, onClose, text }: { open: boolean; onClose: () => void; text: NotesText }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = box.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={box} className="notes" onClose={onClose} onClick={(e) => { if (e.target === box.current) onClose(); }} aria-label="Why this page exists">
      <div>
        <button className="shut" onClick={onClose}>Close</button>
        <h2>The problem</h2><p>{text.problem}</p>
        <ul>{text.evidence.map((e) => <li key={e.href + e.say}>{e.say} <a href={e.href} target="_blank" rel="noreferrer">{e.from}</a></li>)}</ul>
        <h2>Who already helps</h2><p>{text.others}</p>
        <h2>How much this helps</h2><p>{text.helps}</p>
        <h2>What is estimated (*)</h2><ul>{text.limits.map((l, i) => <li key={i}>{l}</li>)}</ul>
        <p className="made">{text.credit}</p>
      </div>
    </dialog>
  );
}
