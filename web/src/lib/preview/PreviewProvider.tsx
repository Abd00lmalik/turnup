import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

/**
 * Preview mode - an independent, explicitly opt-in design preview.
 *
 * Rules (owner requirement):
 *  - default OFF; only the Profile toggle turns it on;
 *  - while ON, discovery surfaces show the labeled sample dataset and a
 *    permanent banner makes it unmistakable;
 *  - it is NEVER a fallback: a failed Onyx read shows an error + Retry,
 *    never sample data; live mode never reads the preview dataset;
 *  - the wallet stays real-only (Adena); preview mode touches no wallet
 *    and no transactions.
 */

const STORAGE_KEY = "turnup:preview-mode";

export interface PreviewApi {
  preview: boolean;
  setPreview: (on: boolean) => void;
  toggle: () => void;
}

const PreviewContext = createContext<PreviewApi | null>(null);

function readInitial(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function PreviewProvider({ children }: { children: ReactNode }) {
  const [preview, setPreviewState] = useState<boolean>(readInitial);

  const setPreview = useCallback((on: boolean) => {
    setPreviewState(on);
    try {
      window.localStorage.setItem(STORAGE_KEY, on ? "1" : "0");
    } catch {
      /* private mode: preview just won't persist */
    }
  }, []);

  const toggle = useCallback(() => setPreview(!preview), [preview, setPreview]);

  /* Reflect preview mode on <html> so it is visible to tooling/tests. */
  useEffect(() => {
    if (preview) document.documentElement.dataset.preview = "1";
    else delete document.documentElement.dataset.preview;
  }, [preview]);

  const value = useMemo<PreviewApi>(
    () => ({ preview, setPreview, toggle }),
    [preview, setPreview, toggle],
  );

  return (
    <PreviewContext.Provider value={value}>{children}</PreviewContext.Provider>
  );
}

export function usePreviewMode(): PreviewApi {
  const ctx = useContext(PreviewContext);
  if (!ctx) throw new Error("usePreviewMode must be used within <PreviewProvider>");
  return ctx;
}

/** The unmistakable banner shown on every app page while preview is on. */
export function PreviewBanner() {
  const { preview, toggle } = usePreviewMode();
  if (!preview) return null;
  return (
    <div
      role="status"
      className="bg-accent-strong px-4 py-2 text-center text-[13px] font-semibold text-white"
    >
      Preview mode · sample data, not the blockchain ·{" "}
      <button
        type="button"
        onClick={toggle}
        className="font-bold underline underline-offset-2"
      >
        turn off
      </button>
    </div>
  );
}
