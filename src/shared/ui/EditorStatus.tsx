import { createContext, Dispatch, ReactNode, SetStateAction, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

export interface EditorStatus {
  state: "saved" | "dirty" | "saving" | "error" | "conflict";
  version?: number;
  faults?: number;
}

const Status = createContext<EditorStatus | null>(null);
const SetStatus = createContext<Dispatch<SetStateAction<EditorStatus | null>> | null>(null);

export function EditorStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<EditorStatus | null>(null);
  return <SetStatus.Provider value={setStatus}><Status.Provider value={status}>{children}</Status.Provider></SetStatus.Provider>;
}

export function useEditorStatus(state: EditorStatus["state"] | null, version?: number, faults?: number) {
  const setStatus = useContext(SetStatus);
  useEffect(() => {
    setStatus?.(state ? { state, version, faults } : null);
    return () => setStatus?.(null);
  }, [setStatus, state, version, faults]);
}

export function EditorStatusReadout() {
  const { t } = useTranslation();
  const status = useContext(Status);
  return (
    <span role="status" aria-live="polite">
      {status ? t(`status.${status.state}`) : t("common.ready")}
      {status?.version != null && ` · ${t("nodes.version", { version: status.version })}`}
      {status?.faults != null && ` · ${t("status.faults", { count: status.faults })}`}
    </span>
  );
}
