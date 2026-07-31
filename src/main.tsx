import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./app/App";
import { installGlobalErrorHandlers } from "./shared/observability/reportError";
import { ErrorBoundary } from "./shared/ui/ErrorBoundary";
import "./i18n";
import "./index.css";

// try/catch 밖에서 죽는 오류까지 서버 로그로 올린다 (관측).
installGlobalErrorHandlers();

const queryClient = new QueryClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
