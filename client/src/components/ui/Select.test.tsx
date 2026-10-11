// The site's own dropdown: opens a glass list, picks by click and keyboard,
// and Escape closes the list without closing the dialog around it.
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Modal } from "./Modal";
import { NumberInput } from "./NumberInput";
import { Select } from "./Select";

function Demo() {
  const [v, setV] = useState("b");
  return (
    <Select aria-label="Pick" value={v} onChange={(e) => setV(e.target.value)}>
      <option value="a">Apple</option>
      <option value="b">Banana</option>
      <option value="c" disabled>
        Cherry
      </option>
      <option value="d">Date</option>
    </Select>
  );
}

describe("Select", () => {
  it("shows the chosen label, opens a listbox and picks with a click", async () => {
    render(<Demo />);
    const box = screen.getByRole("combobox", { name: "Pick" });
    expect(box).toHaveTextContent("Banana");
    await userEvent.click(box);
    expect(await screen.findByRole("listbox")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("option", { name: "Apple" }));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(box).toHaveTextContent("Apple");
  });

  it("moves with the arrows, skips a disabled option and picks with Enter", async () => {
    render(<Demo />);
    const box = screen.getByRole("combobox", { name: "Pick" });
    box.focus();
    await userEvent.keyboard("{ArrowDown}"); // opens on Banana
    await userEvent.keyboard("{ArrowDown}"); // Cherry is disabled → Date
    await userEvent.keyboard("{Enter}");
    expect(box).toHaveTextContent("Date");
  });

  it("Escape closes the list but not the dialog around it", async () => {
    render(
      <Modal open onClose={() => {}} title="A dialog">
        <Demo />
      </Modal>
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Pick" }));
    await screen.findByRole("listbox");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "A dialog" })).toBeInTheDocument();
  });
});

describe("NumberInput", () => {
  it("never takes letters, a minus or an exponent, typed or pasted", async () => {
    let last: number | null = -1;
    render(<NumberInput aria-label="Marks" value={null} onValueChange={(n) => (last = n)} />);
    const input = screen.getByLabelText("Marks");
    await userEvent.type(input, "-4e2a.5.5");
    expect(input).toHaveValue("42.55");
    await userEvent.clear(input);
    await userEvent.click(input);
    await userEvent.paste("1,2x3");
    expect(input).toHaveValue("123");
    expect(last).toBe(123);
  });
});
