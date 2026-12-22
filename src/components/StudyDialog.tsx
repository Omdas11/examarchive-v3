"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

export function StudyDialog({ title, onClose, children, wide = false }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      className={`ea-study-dialog ${wide ? "ea-reader" : ""}`}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="px-4 pb-5 sm:px-6">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 py-3" style={{ background: "var(--color-surface)" }}>
          <h2 id={heading} className="min-w-0 break-words text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="grid size-11 shrink-0 place-items-center rounded-full border border-current/30 text-2xl">×</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
