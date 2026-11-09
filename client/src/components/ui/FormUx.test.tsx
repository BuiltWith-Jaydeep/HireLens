import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormUx } from "./FormUx";
import { TextField } from "./Field";
import { FORM_MODE, errorNames, reportInvalid } from "../../lib/formUx";
import { useUiStore } from "../../stores/uiStore";

const schema = z.object({ title: z.string().min(3, "Title needs 3 letters."), city: z.string().min(2, "City needs 2 letters.") });

function Demo() {
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(schema), ...FORM_MODE, defaultValues: { title: "", city: "" } });
  return (
    <FormUx errors={errors}>
      <form noValidate onSubmit={handleSubmit(() => {}, reportInvalid)}>
        <TextField label="Title" error={errors.title?.message} {...register("title")} />
        <TextField label="City" error={errors.city?.message} {...register("city")} />
        <button type="submit">Save</button>
      </form>
    </FormUx>
  );
}

describe("FormUx / FORM_MODE (BUG-001)", () => {
  it("shows no error while typing the first time, shows it on leaving the field", async () => {
    render(<Demo />);
    const title = screen.getByLabelText("Title");
    await userEvent.type(title, "ab");
    expect(screen.queryByText("Title needs 3 letters.")).toBeNull();
    await userEvent.tab();
    expect(await screen.findByText("Title needs 3 letters.")).toBeInTheDocument();
  });

  it("a fixed field turns green (Fixed) as soon as it is right", async () => {
    render(<Demo />);
    const title = screen.getByLabelText("Title");
    await userEvent.type(title, "ab");
    await userEvent.tab();
    await screen.findByText("Title needs 3 letters.");
    await userEvent.type(title, "c");
    expect(await screen.findByText("Fixed")).toBeInTheDocument();
    expect(screen.queryByText("Title needs 3 letters.")).toBeNull();
    expect(title).toHaveAttribute("data-fixed", "true");
  });

  it("submit stays clickable, counts the gaps and puts the cursor on the first", async () => {
    useUiStore.setState({ toasts: [] } as never);
    render(<Demo />);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Title needs 3 letters.")).toBeInTheDocument();
    expect(screen.getByText("City needs 2 letters.")).toBeInTheDocument();
    const toasts = JSON.stringify(useUiStore.getState());
    expect(toasts).toContain("2 fields need attention");
    expect(toasts).toContain("Start with Title");
  });

  it("errorNames walks nested errors", () => {
    expect(errorNames({ a: { type: "x", message: "m" }, b: { c: { type: "y", message: "n" } } } as never)).toEqual(["a", "b.c"]);
  });
});
