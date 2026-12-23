import { useEffect, useRef } from "react";
import { X } from "lucide-react";

/**
 * The browser's own dialog: it keeps focus inside, closes on Escape and gives
 * focus back afterwards. `className` picks the shape (side panel, search box).
 * Focus starts on the element marked `data-autofocus`, else on the first control.
 */
export function Dialog({ open, onClose, className = "", label, children }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (open && !el.open) {
      el.showModal();
      el.querySelector("[data-autofocus]")?.focus();
    }
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`sheet ${className}`.trim()}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open ? children : null}
    </dialog>
  );
}

/** A panel from the right edge; the full screen on a phone. */
export default function Sheet({ open, onClose, title, footer, className = "", children }) {
  return (
    <Dialog open={open} onClose={onClose} className={`sheet-side ${className}`.trim()} label={title}>
      <header className="sheet-header">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </header>
      <div className="sheet-body">{children}</div>
      {footer ? <footer className="sheet-footer">{footer}</footer> : null}
    </Dialog>
  );
}
