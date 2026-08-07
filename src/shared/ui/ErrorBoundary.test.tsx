import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ErrorBoundary } from "./ErrorBoundary";

const reported: unknown[] = [];
vi.mock("../observability/reportError", () => ({
  reportClientError: (error: unknown) => {
    reported.push(error);
    return Promise.resolve();
  },
}));

function Boom({ fail }: { fail: boolean }) {
  if (fail) throw new Error("render exploded");
  return <p>content</p>;
}

afterEach(() => {
  reported.length = 0;
  vi.restoreAllMocks();
});

describe("ErrorBoundary", () => {
  it("passes children through when nothing throws", () => {
    render(<ErrorBoundary><Boom fail={false} /></ErrorBoundary>);
    expect(screen.getByText("content")).toBeInTheDocument();
  });

  it("shows a recoverable fallback instead of a blank screen, and reports", () => {
    vi.spyOn(console, "error").mockImplementation(() => {}); // React logs the caught error
    render(<ErrorBoundary><Boom fail={true} /></ErrorBoundary>);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(reported).toHaveLength(1);
    expect((reported[0] as Error).message).toBe("render exploded");
  });

  it("lets the user retry", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rerender } = render(<ErrorBoundary><Boom fail={true} /></ErrorBoundary>);
    rerender(<ErrorBoundary><Boom fail={false} /></ErrorBoundary>);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText("content")).toBeInTheDocument();
  });
});
