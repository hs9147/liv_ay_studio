import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import i18n from "../../i18n";
import { ProGateScreen } from "./ProGateScreen";

describe("ProGateScreen", () => {
  it("renders the gate copy from i18n resources", async () => {
    await i18n.changeLanguage("ko");
    render(<ProGateScreen />);
    expect(screen.getByRole("heading")).toHaveTextContent(i18n.t("gate.title"));
  });

  it("switches copy per locale", async () => {
    await i18n.changeLanguage("en");
    render(<ProGateScreen />);
    expect(screen.getByRole("heading")).toHaveTextContent("Pro subscription required");
  });
});
