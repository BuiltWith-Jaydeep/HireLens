import { describe, expect, it } from "vitest";
import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PipelineBuilder } from "./PipelineBuilder";
import { sorted, validatePipeline } from "../../lib/pipeline";
import { GLOBAL_TEMPLATES, fromTemplate } from "../../test/fixtures";
import type { PipelineStage } from "../../types";

function Harness({ initial = fromTemplate("standard") }: { initial?: PipelineStage[] }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <PipelineBuilder templates={GLOBAL_TEMPLATES} value={value} onChange={setValue} issues={validatePipeline(value)} />
      <output data-testid="names">{sorted(value).map((s) => s.name).join(" > ")}</output>
    </>
  );
}

const names = () => screen.getByTestId("names").textContent;

describe("PipelineBuilder", () => {
  it("applies a template", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: /Quick exam/ }));
    expect(names()).toBe("Applied > Exam > Selected");
    await userEvent.click(screen.getByRole("button", { name: /Technical/ }));
    expect(names()).toBe("Applied > Technical Interview > Coding Round > HR Interview > Selected");
  });

  it("adds a stage just before the final stage and renames it", async () => {
    render(<Harness initial={fromTemplate("quick-exam")} />);
    await userEvent.click(screen.getByRole("button", { name: "Add a stage" }));
    const input = screen.getByLabelText("Stage 3 name");
    await userEvent.type(input, "Interview");
    expect(names()).toBe("Applied > Exam > Interview > Selected");
    expect(screen.getByText(/Custom pipeline/)).toBeInTheDocument();
  });

  it("renames, reorders and removes middle stages", async () => {
    render(<Harness />);
    const screening = screen.getByLabelText("Stage 2 name");
    await userEvent.clear(screening);
    await userEvent.type(screening, "Phone Screen");
    expect(names()).toBe("Applied > Phone Screen > Interview > Offer > Hired");

    await userEvent.click(screen.getAllByRole("button", { name: "Move down" })[0]);
    expect(names()).toBe("Applied > Interview > Phone Screen > Offer > Hired");

    await userEvent.click(screen.getByRole("button", { name: "Remove Offer" }));
    expect(names()).toBe("Applied > Interview > Phone Screen > Hired");
  });

  it("keeps Applied and the final stage locked, but lets the final stage be renamed", async () => {
    render(<Harness />);
    expect(screen.queryByRole("button", { name: "Remove Applied" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove Hired" })).toBeNull();
    // The first middle stage can't move above Applied.
    expect(screen.getAllByRole("button", { name: "Move up" })[0]).toBeDisabled();

    const final = screen.getByLabelText("Final stage name");
    await userEvent.clear(final);
    await userEvent.type(final, "Selected");
    expect(names()).toBe("Applied > Screening > Interview > Offer > Selected");
  });

  it("shows an inline error for a duplicate name", async () => {
    render(<Harness />);
    const screening = screen.getByLabelText("Stage 2 name");
    await userEvent.clear(screening);
    await userEvent.type(screening, "Interview");
    expect(screen.getAllByRole("alert").some((el) => /share a name/.test(el.textContent ?? ""))).toBe(true);
  });

  it("previews the board with Rejected and Withdrawn added automatically", () => {
    render(<Harness initial={fromTemplate("quick-exam")} />);
    const preview = screen.getByRole("list", { name: "Pipeline preview" });
    expect(within(preview).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText(/added to every job automatically/)).toBeInTheDocument();
  });
});
