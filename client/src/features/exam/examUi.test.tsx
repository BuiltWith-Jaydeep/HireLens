// Exam UI end to end on the recruiter board: controls only on exam stages,
// the import preview (nothing stored before confirm), resolving a
// Needs-review row, the confirmed result on the card, and persistence
// across a re-render. Plus the exam toggle in the Pipeline Builder.

import { EXAM_ELIGIBILITY_LABEL } from "@shared/types";
import { choose } from "../../test/select";
import { describe, expect, it } from "vitest";
import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import KanbanBoard from "../../pages/recruiter/KanbanBoard";
import { PipelineBuilder } from "../jobs/PipelineBuilder";
import { renderApp } from "../../test/render";
import { getExamResults } from "../../lib/api";
import { sorted, validatePipeline } from "@shared/pipeline";
import { GLOBAL_TEMPLATES, fromTemplate } from "../../test/fixtures";
import { getApplications } from "../../test/hiring";
import type { PipelineStage } from "@shared/types";

const board = (jobId: string) =>
  renderApp(<KanbanBoard />, { as: "recruiter", route: `/recruiter/jobs/${jobId}/board`, path: "/recruiter/jobs/:id/board" });

const column = async (stageId: string) => {
  const boardEl = await screen.findByLabelText("Pipeline board");
  return boardEl.querySelector(`[data-stage-id="${stageId}"]`) as HTMLElement;
};

const csv = (text: string, name = "exam1.csv") => new File([text], name, { type: "text/csv" });

async function openImport(stageName: string, file: File) {
  await userEvent.click(await screen.findByRole("button", { name: `Import results for ${stageName}` }));
  const dialog = await screen.findByRole("dialog", { name: `Import exam results — ${stageName}` });
  await userEvent.upload(within(dialog).getByLabelText("Choose a results file"), file);
  await within(dialog).findByText("Detected columns");
  return dialog;
}

describe("exam stages on the board", () => {
  it("a job with no exam stage shows no exam controls (scenario 1)", async () => {
    board("job-1");
    const boardEl = await screen.findByLabelText("Pipeline board");
    expect(within(boardEl).queryByRole("button", { name: /Import results/ })).toBeNull();
    expect(within(boardEl).queryByTitle("Exam stage")).toBeNull();
  });

  it("each exam stage of a multi-exam job gets its own Import action (scenarios 2 + 3)", async () => {
    board("job-8");
    expect(await screen.findByRole("button", { name: "Import results for Exam 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import results for Exam 2" })).toBeInTheDocument();
    const exam1 = await column("exam-1");
    expect(within(exam1).getByLabelText("Exam 1 exam summary")).toHaveTextContent(/0 results.*5 awaiting/);
    expect(within(exam1).getAllByText("Awaiting result")).toHaveLength(5);
  });

  it("previews, resolves Needs review, imports on confirm, and keeps results on re-render (scenarios 9, 10, 13, 14, 15)", async () => {
    const view = board("job-8");
    const dialog = await openImport(
      "Exam 1",
      csv(
        [
          "Student Name,Email Address,Marks Obtained,Result",
          "Rohan Mehta,rohan@example.com,45,Pass",
          "Ananya Rao,,15,Pass",
          "Aarav Kumar,,30,Pass",
          "Ghost Person,ghost@example.com,40,Pass",
          "Sneha Reddy,sneha@example.com,35,Pass",
        ].join("\n")
      )
    );

    // Max marks 50 comes from the stage (no Total column); pass mark 40%.
    const filters = within(dialog).getByRole("radiogroup", { name: "Filter rows" });
    expect(within(filters).getByRole("radio", { name: /Detected\s*5/ })).toBeInTheDocument();
    expect(within(filters).getByRole("radio", { name: /Matched\s*3/ })).toBeInTheDocument();
    expect(within(filters).getByRole("radio", { name: /Needs review\s*1/ })).toBeInTheDocument();
    expect(within(filters).getByRole("radio", { name: /Unmatched\s*1/ })).toBeInTheDocument();

    // Nothing is written before confirming.
    expect(await getExamResults("job-8")).toEqual([]);

    // The ambiguous "Aarav Kumar" is resolved by the recruiter, not guessed.
    await choose(within(dialog).getByLabelText("Choose applicant for row 4"), "app-44");
    expect(within(filters).getByRole("radio", { name: /Matched\s*4/ })).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: "Import 4 results" }));
    expect(await within(dialog).findByText(/4 results imported into Exam 1/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Done" }));

    const stored = await getExamResults("job-8");
    expect(stored.map((r) => r.applicationId).sort()).toEqual(["app-40", "app-41", "app-44", "app-45"]);
    // Sneha is past Exam 1 in Technical Interview — her card didn't move.
    expect((await getApplications("job-8")).find((a) => a.id === "app-45")?.stageId).toBe("tech");

    const rohanCard = async () => {
      const exam1 = await column("exam-1");
      const card = within(exam1).getByText("Rohan Mehta").closest("[data-app-id]") as HTMLElement;
      return within(card).findByTestId("exam-result");
    };
    await waitFor(async () => expect(await rohanCard()).toHaveTextContent("45/50 · 90%"));
    expect(await rohanCard()).toHaveTextContent(/Excellent.*Passed/);
    // Stage pass mark (40%) wins over the file's "Pass" for Ananya (30%).
    const exam1 = await column("exam-1");
    const ananya = within(exam1).getByText("Ananya Rao").closest("[data-app-id]") as HTMLElement;
    expect(within(ananya).getByTestId("exam-result")).toHaveTextContent(/15\/50 · 30%.*Low.*Failed/);

    // Re-render from scratch: the results come back from the mock store.
    view.unmount();
    board("job-8");
    await waitFor(async () => expect(await rohanCard()).toHaveTextContent("45/50 · 90%"));
  });

  it("missing columns block the import with a clear message (scenario 8)", async () => {
    board("job-8");
    const dialog = await openImport("Exam 1", csv("Name,Email\nRohan Mehta,rohan@example.com"));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(/No marks column found/);
    expect(within(dialog).getByRole("button", { name: /Import 0 results/ })).toBeDisabled();
  });

  it("a remapped column fixes an ambiguous header", async () => {
    board("job-8");
    const dialog = await openImport("Exam 1", csv("Name,Marks,Score\nRohan Mehta,45,90"));
    expect(within(dialog).getAllByRole("alert").map((a) => a.textContent).join(" ")).toMatch(/both look like Obtained marks/);
    await choose(within(dialog).getByLabelText("Column for Obtained marks"), "1");
    expect(within(dialog).getByRole("button", { name: "Import 1 result" })).toBeEnabled();
  });

  it("a scanned PDF is read by the server and the preview says it was OCR (scenario 11)", async () => {
    board("job-8");
    const dialog = await openImport("Exam 1", new File(["%PDF-1.4 scan"], "scan.pdf", { type: "application/pdf" }));
    expect(within(dialog).getByText("Read by OCR.")).toBeInTheDocument();
    // A digit read as the letter O is caught, an unreadable name stays unmatched — nothing is guessed.
    const filters = within(dialog).getByRole("radiogroup", { name: "Filter rows" });
    expect(within(filters).getByRole("radio", { name: /Matched\s*1/ })).toBeInTheDocument();
    expect(within(filters).getByRole("radio", { name: /Invalid\s*1/ })).toBeInTheDocument();
    expect(within(filters).getByRole("radio", { name: /Unmatched\s*1/ })).toBeInTheDocument();
  });

  it("lists an import under the board and lets the owner remove it, after a confirm", async () => {
    board("job-8");
    const dialog = await openImport("Exam 1", csv("Name,Email,Marks\nRohan Mehta,rohan@example.com,45"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Import 1 result" }));
    await userEvent.click(await within(dialog).findByRole("button", { name: "Done" }));

    const history = await screen.findByRole("region", { name: "Exam imports" });
    expect(within(history).getByText("exam1.csv")).toBeInTheDocument();
    expect(within(history).getByText(/1 result imported/)).toBeInTheDocument();
    expect(within(history).getByRole("button", { name: "Download exam1.csv" })).toBeInTheDocument();

    await userEvent.click(within(history).getByRole("button", { name: "Remove the import of exam1.csv" }));
    const confirm = await screen.findByRole("dialog", { name: "Remove this import?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Remove import" }));
    // Gone from the screen at once; the results are deleted when the 5 s Undo window ends.
    await waitFor(() => expect(screen.queryByRole("region", { name: "Exam imports" })).not.toBeInTheDocument());
    await waitFor(async () => expect(await getExamResults("job-8")).toEqual([]), { timeout: 9000 });
  }, 20_000);

  it("Undo brings a removed import back, and nothing was deleted", async () => {
    board("job-8");
    const dialog = await openImport("Exam 1", csv("Name,Email,Marks\nRohan Mehta,rohan@example.com,45"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Import 1 result" }));
    await userEvent.click(await within(dialog).findByRole("button", { name: "Done" }));
    const history = await screen.findByRole("region", { name: "Exam imports" });
    await userEvent.click(within(history).getByRole("button", { name: "Remove the import of exam1.csv" }));
    const confirm = await screen.findByRole("dialog", { name: "Remove this import?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Remove import" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Exam imports" })).not.toBeInTheDocument());

    await userEvent.click(await screen.findByRole("button", { name: /undo/i }));
    expect(await screen.findByRole("region", { name: "Exam imports" })).toBeInTheDocument();
    expect(await getExamResults("job-8")).toHaveLength(1);
  });

  it("an unsupported file is refused before reading", async () => {
    board("job-8");
    await userEvent.click(await screen.findByRole("button", { name: "Import results for Exam 1" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.upload(within(dialog).getByLabelText("Choose a results file"), new File(["x"], "scan.png", { type: "image/png" }), {
      applyAccept: false,
    });
    expect(within(dialog).getByRole("alert")).toHaveTextContent(/isn't supported/);
  });
});

// ------------------------------------------------------------ builder ---

function Harness({ initial, resultCounts }: { initial: PipelineStage[]; resultCounts?: Record<string, number> }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <PipelineBuilder templates={GLOBAL_TEMPLATES} value={value} onChange={setValue} issues={validatePipeline(value)} resultCounts={resultCounts} />
      <output data-testid="types">{sorted(value).map((s) => `${s.name}:${s.type ?? "normal"}`).join(" > ")}</output>
    </>
  );
}

describe("Pipeline Builder exam stages", () => {
  it("the Quick exam template creates an exam stage with editable settings", () => {
    render(<Harness initial={fromTemplate("quick-exam")} />);
    expect(screen.getByTestId("types")).toHaveTextContent("Applied:normal > Exam:exam > Selected:normal");
    const settings = screen.getByRole("group", { name: "Exam settings" });
    expect(within(settings).getByLabelText("Who can receive results")).toHaveTextContent(EXAM_ELIGIBILITY_LABEL["in-stage"]);
    expect(within(settings).getAllByLabelText("Category name").map((i) => (i as HTMLInputElement).value)).toEqual([
      "Excellent",
      "Good",
      "Average",
      "Low",
    ]);
  });

  it("toggles a normal stage into an exam stage and back", async () => {
    render(<Harness initial={fromTemplate("standard")} />);
    await userEvent.click(screen.getByRole("button", { name: "Exam stage: Screening" }));
    expect(screen.getByTestId("types")).toHaveTextContent("Screening:exam");
    await userEvent.type(screen.getByLabelText("Pass mark % (optional)"), "150");
    expect(screen.getAllByRole("alert").some((a) => /between 0 and 100/.test(a.textContent ?? ""))).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Exam stage: Screening" }));
    expect(screen.getByTestId("types")).toHaveTextContent("Screening:normal");
  });

  it("locks an exam stage that already has results", () => {
    const initial = fromTemplate("quick-exam");
    render(<Harness initial={initial} resultCounts={{ [initial[1].id]: 3 }} />);
    expect(screen.getByRole("button", { name: "Exam stage: Exam" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove Exam" })).toBeDisabled();
    expect(screen.getByText(/3 exam results are stored/)).toBeInTheDocument();
  });
});
