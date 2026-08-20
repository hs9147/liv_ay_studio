import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../../i18n";
import { LoginScreen } from "./LoginScreen";

const { loginWithEmail, loginWithGoogle } = vi.hoisted(() => ({
  loginWithEmail: vi.fn(),
  loginWithGoogle: vi.fn(),
}));

vi.mock("./useAuth", () => ({ loginWithEmail, loginWithGoogle }));

/** 작가가 폼을 채우고 제출하는 한 번의 동작. */
function signIn(email: string, password: string) {
  fireEvent.change(screen.getByLabelText(i18n.t("auth.email")), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(i18n.t("auth.password")), { target: { value: password } });
  fireEvent.click(screen.getByText(i18n.t("auth.loginWithEmail")));
}

describe("LoginScreen", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    loginWithEmail.mockResolvedValue(undefined);
    await i18n.changeLanguage("ko");
  });

  it("offers email and password, not just Google", () => {
    render(<LoginScreen />);
    expect(screen.getByLabelText(i18n.t("auth.email"))).toHaveAttribute("type", "email");
    expect(screen.getByLabelText(i18n.t("auth.password"))).toHaveAttribute("type", "password");
  });

  it("signs in with what the author typed", async () => {
    render(<LoginScreen />);
    signIn("author@liv-ay.com", "hunter2");
    await waitFor(() => expect(loginWithEmail).toHaveBeenCalledWith("author@liv-ay.com", "hunter2"));
  });

  it("says so when the credentials are refused", async () => {
    loginWithEmail.mockRejectedValue(new Error("auth/wrong-password"));
    render(<LoginScreen />);
    signIn("author@liv-ay.com", "wrong");
    expect(await screen.findByRole("alert")).toHaveTextContent(i18n.t("auth.loginError"));
  });

  it("switches copy per locale", async () => {
    await i18n.changeLanguage("en");
    render(<LoginScreen />);
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });
});
