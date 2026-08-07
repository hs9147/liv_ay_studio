import { Component, type ErrorInfo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { reportClientError } from "../observability/reportError";

function ErrorFallback({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" style={{ padding: "2rem" }}>
      <h2>{t("error.title")}</h2>
      <p>{t("error.description")}</p>
      <button onClick={onRetry}>{t("common.retry")}</button>
    </div>
  );
}

/**
 * 렌더 중 던져진 오류는 React가 트리 전체를 언마운트해 흰 화면만 남는다.
 * 여기서 붙잡아 사용자에게는 복구 수단을, 서버에는 보고를 준다.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void reportClientError(error, { stack: info.componentStack ?? undefined });
  }

  render() {
    if (this.state.failed) {
      return <ErrorFallback onRetry={() => this.setState({ failed: false })} />;
    }
    return this.props.children;
  }
}
