import { ArrowLeft } from "lucide-react";
import Ask from "./Ask";

/** A form in the place of the chosen record. `state` comes from `useRecordForm`. */
export default function RecordForm({ state, kicker = "", title, save, onSubmit, onClose, children, after }) {
  const { root, leave, busy } = state;
  return (
    <>
      <form
        className="record record-form"
        ref={root}
        noValidate
        aria-label={`${kicker} ${title}`.trim()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) onSubmit();
        }}
      >
        <header>
          <button type="button" className="icon-btn" onClick={() => leave.guard(onClose)} aria-label="Back">
            <ArrowLeft size={20} />
          </button>
          <div>
            {kicker && <p className="muted">{kicker}</p>}
            <h2>{title}</h2>
          </div>
        </header>
        {children}
        <div className="record-actions">
          <button type="submit" className="btn btn-primary" disabled={Boolean(busy)}>
            {busy === "save" ? "Saving…" : save}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => leave.guard(onClose)}>
            Cancel
          </button>
        </div>
        {after}
      </form>
      <Ask
        open={leave.asking}
        title="Leave this form?"
        yes="Discard changes"
        no="Keep editing"
        onYes={leave.leave}
        onNo={leave.stay}
      >
        What you have entered has not been saved, and will be lost.
      </Ask>
    </>
  );
}
