// src/components/LoadError.tsx
// a failed fetch ends here, with a way to try again, instead of an endless spinner
// or a page that wrongly says the thing does not exist

import { IconAlert } from "./icons";

export const LoadError = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <div className="content-error" role="alert">
    <p><IconAlert size={15} /> {message}</p>
    <button type="button" className="btn-secondary" onClick={onRetry}>Retry</button>
  </div>
);

// the same for a whole page, when the page itself is what failed
export const PageLoadError = ({ what, onRetry }: { what: string; onRetry: () => void }) => (
  <div className="page">
    <h1 className="page-title">{what} could not load</h1>
    <LoadError message={`${what} could not load right now. Check your connection and try again in a moment.`} onRetry={onRetry} />
  </div>
);
