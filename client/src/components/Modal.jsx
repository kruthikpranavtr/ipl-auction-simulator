import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

export default function Modal({ open, onClose, title, children, wide }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`panel max-h-[88vh] w-full overflow-y-auto scrollbar-thin ${wide ? 'max-w-5xl' : 'max-w-lg'}`}
            initial={{ scale: 0.95, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 10 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/5 bg-night-900/95 px-5 py-4 backdrop-blur">
              <h3 className="font-display text-xl uppercase tracking-wide">{title}</h3>
              <button onClick={onClose} className="rounded-lg px-2 text-2xl leading-none text-slate-400 hover:text-white" aria-label="Close">×</button>
            </div>
            <div className="p-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Yes/no question inside the page (window.confirm is blocked when the site is embedded). ask: { title, text, yes } */
export function Confirm({ ask, onClose, onYes, no = 'Keep playing' }) {
  return (
    <Modal open={Boolean(ask)} onClose={onClose} title={ask?.title}>
      <p className="text-slate-300">{ask?.text}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-ghost" onClick={onClose}>{no}</button>
        <button className="btn-primary" onClick={() => { onClose(); onYes(); }}>{ask?.yes}</button>
      </div>
    </Modal>
  );
}
