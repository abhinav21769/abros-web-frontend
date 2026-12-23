import { Dialog } from "./Sheet";

/** A question before something that cannot be undone. The safe answer has the focus. */
export default function Ask({ open, title, label = title, yes, no = "Keep it", danger, onYes, onNo, children }) {
  return (
    <Dialog open={open} onClose={onNo} className="ask" label={label}>
      <h2>{title}</h2>
      <p>{children}</p>
      <div className="ask-actions">
        <button type="button" className={`btn ${danger ? "btn-danger" : "btn-secondary"}`} onClick={onYes}>
          {yes}
        </button>
        <button type="button" className="btn btn-primary" onClick={onNo} data-autofocus>
          {no}
        </button>
      </div>
    </Dialog>
  );
}
