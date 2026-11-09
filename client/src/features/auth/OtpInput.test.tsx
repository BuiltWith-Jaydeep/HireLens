import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OtpInput } from "./OtpInput";
import { codeFromText } from "./otp";

function Harness({ onComplete, status, message }: { onComplete?: (c: string) => void; status?: "idle" | "error" | "checking"; message?: string }) {
  const [v, setV] = useState("");
  return <OtpInput value={v} onChange={setV} onComplete={onComplete} status={status} message={message} />;
}

describe("OtpInput (Phase 4)", () => {
  it("fires onComplete once on the 6th digit", async () => {
    const done = vi.fn();
    render(<Harness onComplete={done} />);
    await userEvent.type(screen.getByLabelText("Digit 1"), "123456");
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith("123456");
  });

  it("a pasted '123 456' fills every box", async () => {
    const done = vi.fn();
    render(<Harness onComplete={done} />);
    await userEvent.click(screen.getByLabelText("Digit 1"));
    await userEvent.paste("123 456");
    expect(screen.getByLabelText("Digit 6")).toHaveValue("6");
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("codeFromText accepts exactly six digits", () => {
    expect(codeFromText("Your code: 123-456")).toBe("123456");
    expect(codeFromText("12345")).toBeNull();
    expect(codeFromText("1234567")).toBeNull();
  });

  it("the Paste button fills only when the clipboard holds a code", async () => {
    const read = vi.fn().mockResolvedValue("654321");
    Object.defineProperty(navigator, "clipboard", { value: { readText: read }, configurable: true });
    const done = vi.fn();
    render(<Harness onComplete={done} />);
    await userEvent.click(screen.getByRole("button", { name: /paste code/i }));
    await waitFor(() => expect(screen.getByLabelText("Digit 1")).toHaveValue("6"));
    expect(done).toHaveBeenCalledWith("654321");
  });

  it("says so when the clipboard has no code, and fills nothing", async () => {
    Object.defineProperty(navigator, "clipboard", { value: { readText: vi.fn().mockResolvedValue("hello") }, configurable: true });
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: /paste code/i }));
    expect(await screen.findByText(/No 6-digit code on your clipboard/)).toBeInTheDocument();
    expect(screen.getByLabelText("Digit 1")).toHaveValue("");
  });

  it("the Paste button is absent without the Clipboard API", () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    render(<Harness />);
    expect(screen.queryByRole("button", { name: /paste code/i })).toBeNull();
  });

  it("checking locks the boxes; error marks them and shows the message", () => {
    const { rerender } = render(<OtpInput value="" onChange={() => {}} status="checking" />);
    expect(screen.getByLabelText("Digit 1")).toBeDisabled();
    rerender(<OtpInput value="" onChange={() => {}} status="error" message="2 tries left" />);
    expect(screen.getByLabelText("Digit 1")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("2 tries left")).toBeInTheDocument();
  });
});
