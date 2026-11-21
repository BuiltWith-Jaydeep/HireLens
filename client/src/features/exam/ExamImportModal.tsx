// Import Exam Results — one exam stage of one job.
//
//   choose file → read (progress) → parse → map columns + preview → confirm
//
// Nothing is written until the recruiter presses Import: the preview shows
// detected columns and their mapping (editable), and every row as Ready /
// Needs review / Unmatched / Invalid / Excluded, with per-row fixes. Only
// Ready rows are sent, and the server re-checks each one. Importing never
// moves a candidate.
//
// A spreadsheet is read in the browser and uploaded when Import is pressed; a
// PDF is uploaded first and read on the server (OCR for a scan). Either way
// the file is kept with the import until the job closes.

import { Select } from "../../components/ui/Select";
import { useMemo, useState } from "react";
import { useCommitExamImport } from "../../hooks/useExams";
import { discardUpload, uploadExamFile } from "../../lib/api/upload";
import { formatDateTime } from "../../lib/utils/format";
import { toast } from "../../stores/uiStore";
import { Badge, Banner, Button, ConfirmModal, Modal, Progress, humanizeError } from "../../components/ui";
import { UploadProgress } from "../upload/UploadProgress";
import { ExamIcon, ScanIcon, SpreadsheetIcon, UploadIcon, WarningIcon } from "../../components/ui/icons";
import { EXAM_FIELDS, FIELD_LABEL, type ColumnMapping, type ExamField, type MappingConflict } from "@shared/exam/columns";
import {
  ACCEPTED_EXAM_ACCEPT,
  ExamFileError,
  extractExamFile,
  validateExamFile,
  type Extracted,
} from "../../lib/exam/extract";
import {
  buildPreview,
  initialMapping,
  matchCandidates,
  tableFromSheet,
  type PreviewRow,
  type PreviewStatus,
  type RowDecision,
} from "@shared/exam/preview";
import { formatMarks } from "@shared/exam/scoring";
import { cn } from "../../lib/utils";
import type { Application, ExamConfig, ExamImport, ExamResult, Job, PipelineStage } from "@shared/types";
import { EXAM_ELIGIBILITY_LABEL, EXAM_SOURCE_LABEL } from "@shared/types";
import { PassBadge } from "./ExamBits";
import { playCue } from "../../lib/sound";

interface ExamImportModalProps {
  open: boolean;
  onClose: () => void;
  job: Pick<Job, "id" | "title" | "pipeline">;
  stage: PipelineStage & { exam: ExamConfig };
  /** THIS job's applications. */
  apps: Application[];
  /** THIS job's stored results (to number new attempts). */
  existing: ExamResult[];
  /** THIS job's earlier imports (to recognise the same file again). */
  imports?: ExamImport[];
}

type Step = "choose" | "reading" | "parsing" | "review" | "done";

const STATUS_LABEL: Record<PreviewStatus, string> = {
  ready: "Ready",
  "needs-review": "Needs review",
  unmatched: "Unmatched",
  invalid: "Invalid",
  excluded: "Excluded",
};
const STATUS_COLOR: Record<PreviewStatus, string> = {
  ready: "var(--success)",
  "needs-review": "var(--warning)",
  unmatched: "var(--danger)",
  invalid: "var(--danger)",
  excluded: "var(--ink-muted)",
};
const FILTERS: (PreviewStatus | "all")[] = ["all", "ready", "needs-review", "unmatched", "invalid", "excluded"];

export function ExamImportModal(props: ExamImportModalProps) {
  // Remount per open so every import starts from a clean slate.
  if (!props.open) return null;
  return <ImportFlow {...props} />;
}

function ImportFlow({ onClose, job, stage, apps, existing, imports = [] }: ExamImportModalProps) {
  const commit = useCommitExamImport();
  const config = stage.exam;
  // The chosen file, and its checked upload once it has one.
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadPhase, setUploadPhase] = useState<"uploading" | "checking" | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);

  const [step, setStep] = useState<Step>("choose");
  const [fileError, setFileError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [fileName, setFileName] = useState("");
  const [extracted, setExtracted] = useState<Extracted | null>(null);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [conflicts, setConflicts] = useState<MappingConflict[]>([]);
  const [decisions, setDecisions] = useState<Record<number, RowDecision>>({});
  const [filter, setFilter] = useState<PreviewStatus | "all">("all");
  const [summary, setSummary] = useState<{ imported: number; newAttempts: number } | null>(null);

  const ctx = useMemo(() => ({ job, stage, apps, existing }), [job, stage, apps, existing]);
  const candidates = useMemo(() => matchCandidates(ctx), [ctx]);
  const eligible = candidates.filter((c) => c.eligibility.ok);
  const nameOf = useMemo(() => new Map(candidates.map((c) => [c.applicationId, c])), [candidates]);

  const table = useMemo(
    () => (extracted?.sheets[sheetIndex] ? tableFromSheet(extracted.sheets[sheetIndex]) : null),
    [extracted, sheetIndex]
  );
  const preview = useMemo(
    () => (table && mapping ? buildPreview(table, mapping, conflicts, ctx, decisions) : null),
    [table, mapping, conflicts, ctx, decisions]
  );

  const selectSheet = (next: Extracted, index: number) => {
    const sheet = next.sheets[index];
    const detected = initialMapping(tableFromSheet(sheet));
    setSheetIndex(index);
    setMapping(detected.mapping);
    setConflicts(detected.conflicts);
    setDecisions({});
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const problem = validateExamFile(file);
    if (problem) {
      setFileError(problem);
      return;
    }
    setFileError(null);
    setFileName(file.name);
    setFile(file);
    dropUpload();
    setProgress(0);
    setStep("reading");
    const isPdf = /\.pdf$/i.test(file.name);
    try {
      const result = await extractExamFile(file, {
        onProgress: (p) => {
          setProgress(p);
          // A spreadsheet is parsed once it is read; a PDF is then read on the server.
          if (p >= 100 && !isPdf) setStep("parsing");
        },
        onReading: () => setStep("parsing"),
      });
      setFileKey(result.fileKey);
      setExtracted(result);
      selectSheet(result, 0);
      setStep("review");
    } catch (err) {
      setFileError(
        err instanceof ExamFileError ? err.message : "We couldn't read that file. Check it opens in Excel, then try again."
      );
      setStep("choose");
    }
  };

  const decide = (index: number, decision: RowDecision | null) =>
    setDecisions((d) => {
      const next = { ...d };
      if (decision) next[index] = decision;
      else delete next[index];
      return next;
    });

  /** A held upload nobody will import (another file was chosen, or the dialog was discarded). */
  const dropUpload = () => {
    if (fileKey) void discardUpload(fileKey);
    setFileKey(null);
  };

  const onConfirm = async () => {
    if (!preview || !extracted || !file) return;
    setSaving(true);
    setUploadPhase(fileKey ? null : "uploading");
    setUploadPercent(0);
    try {
      // A spreadsheet was read here in the browser: the file goes up now, to be kept with the import.
      const key =
        fileKey ??
        (await uploadExamFile(file, (p) => {
          setUploadPercent(p);
          if (p >= 99) setUploadPhase("checking");
        }));
      setFileKey(key);
      await commit.mutateAsync({
        jobId: job.id,
        stageId: stage.id,
        fileName,
        source: extracted.source,
        fileKey: key,
        rowCount: preview.counts.detected,
        rows: preview.commitRows,
        unmatched: preview.counts.unmatched,
        needsReview: preview.counts["needs-review"],
        excluded: preview.counts.excluded,
        invalid: preview.counts.invalid,
      });
      setSummary({ imported: preview.commitRows.length, newAttempts: preview.newAttempts });
      setStep("done");
      // The upload now belongs to the import.
      setFileKey(null);
      toast.success("Exam results imported", `${preview.commitRows.length} result${preview.commitRows.length === 1 ? "" : "s"} added to ${stage.name}.`);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    } finally {
      setSaving(false);
      setUploadPhase(null);
    }
  };

  // The same file again (owner decision 2026-10-04): say so, and let a real re-test through.
  const sameFile = extracted?.sha256
    ? imports.find((i) => i.stageId === stage.id && i.fileSha256 === extracted.sha256)
    : undefined;

  // Closing at the review step throws away the mapping and row fixes.
  const [confirmClose, setConfirmClose] = useState(false);
  const requestClose = () => (step === "review" ? setConfirmClose(true) : onClose());

  const blocked = preview?.mappingIssues.some((i) => i.level === "error") ?? true;
  const readyCount = preview?.commitRows.length ?? 0;

  const footer =
    step === "review" ? (
      <>
        <Button
          variant="secondary"
          onClick={() => {
            dropUpload();
            setStep("choose");
          }}
          disabled={saving}
        >
          Choose another file
        </Button>
        <Button onClick={onConfirm} disabled={blocked || readyCount === 0} loading={saving}>
          Import {readyCount} result{readyCount === 1 ? "" : "s"}
        </Button>
      </>
    ) : step === "done" ? (
      <Button onClick={onClose}>Done</Button>
    ) : (
      <Button variant="secondary" onClick={onClose} disabled={step === "reading" || step === "parsing"}>
        Cancel
      </Button>
    );

  return (
    <>
    <Modal
      open
      onClose={step === "reading" || step === "parsing" || saving ? () => {} : requestClose}
      title={`Import exam results — ${stage.name}`}
      description={`${job.title}${config.examName ? ` · ${config.examName}` : ""}`}
      size="lg"
      footer={footer}
    >
      <div className="flex flex-col gap-5">
        <ExamContext stageName={stage.name} config={config} jobTitle={job.title} eligibleCount={eligible.length} />

        {step === "choose" && <ChooseFile error={fileError} onFile={onFile} />}

        {step === "reading" && <Progress value={progress} label={`Reading ${fileName}`} />}

        {step === "parsing" && (
          <div className="glass-subtle flex items-center gap-3 p-4 text-sm text-[var(--ink-2)]" role="status">
            <span className="h-4 w-4 hl-spin rounded-full border-2 border-[var(--role)] border-t-transparent" aria-hidden />
            {/\.pdf$/i.test(fileName)
              ? `Reading ${fileName} — a scanned PDF is read with OCR and can take up to a minute…`
              : `Parsing ${fileName} — detecting the header row and columns…`}
          </div>
        )}

        {step === "review" && extracted && table && mapping && preview && (
          <>
            {extracted.source === "ocr" && (
              <Banner tone="warning">
                <strong>Read by OCR.</strong> {extracted.notice} OCR can misread a letter or a digit — check every row against the
                file before importing.
              </Banner>
            )}
            {extracted.source !== "ocr" && (
              <p className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
                <SpreadsheetIcon size={16} aria-hidden />
                {fileName} · read as {EXAM_SOURCE_LABEL[extracted.source]} · header on row {table.headerRowNumber}
                {extracted.notice ? ` · ${extracted.notice}` : ""}
              </p>
            )}
            {sameFile && (
              <Banner tone="warning">
                <strong>This file was already imported.</strong> It is the same file as “{sameFile.fileName}”, imported into this
                stage on {formatDateTime(sameFile.createdAt)}. Importing it again adds a new attempt for every candidate in it.
              </Banner>
            )}

            {extracted.sheets.length > 1 && (
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-xs font-medium text-[var(--ink-2)]">Sheet</span>
                <Select className="hl-select" value={sheetIndex} onChange={(e) => selectSheet(extracted, Number(e.target.value))}>
                  {extracted.sheets.map((s, i) => (
                    <option key={s.name} value={i}>
                      {s.name} ({s.rows.length} rows)
                    </option>
                  ))}
                </Select>
              </label>
            )}

            <MappingEditor
              headers={table.headers}
              sample={table.rows[0] ?? []}
              mapping={mapping}
              conflicts={conflicts}
              onChange={(field, col) => {
                setMapping({ ...mapping, [field]: col });
                setDecisions({});
              }}
            />

            {preview.mappingIssues.length > 0 && (
              <ul className="flex flex-col gap-2" aria-label="Mapping problems">
                {preview.mappingIssues.map((i) => (
                  <li
                    key={i.message}
                    role={i.level === "error" ? "alert" : undefined}
                    className="flex items-start gap-2 r-sm p-3 text-xs"
                    style={{ background: i.level === "error" ? "var(--danger-soft)" : "var(--warning-soft)", color: "var(--ink)" }}
                  >
                    <WarningIcon size={16} aria-hidden className="mt-nudge shrink-0" style={{ color: i.level === "error" ? "var(--danger)" : "var(--warning)" }} />
                    {i.message}
                  </li>
                ))}
              </ul>
            )}

            {!blocked && (
              <>
                <PreviewSummary counts={preview.counts} filter={filter} onFilter={setFilter} />
                {preview.fileWarnings.map((w) => (
                  <p key={w} className="text-xs" style={{ color: "var(--warning)" }}>
                    {w}
                  </p>
                ))}
                {preview.newAttempts > 0 && (
                  <p className="text-xs text-[var(--ink-2)]">
                    {preview.newAttempts} candidate{preview.newAttempts === 1 ? " already has" : "s already have"} a result for this stage —
                    this import adds a new attempt and keeps the previous one.
                  </p>
                )}
                <PreviewTable
                  rows={preview.rows.filter((r) => filter === "all" || r.status === filter)}
                  nameOf={(id) => nameOf.get(id)}
                  eligible={eligible}
                  onDecide={decide}
                />
                {uploadPhase && <UploadProgress phase={uploadPhase} percent={uploadPercent} fileName={fileName} />}
              </>
            )}
          </>
        )}

        {step === "done" && summary && (
          <div className="glass-subtle flex flex-col gap-2 p-4 text-sm text-[var(--ink-2)]" role="status">
            <p className="font-semibold text-[var(--ink)]">
              {summary.imported} result{summary.imported === 1 ? "" : "s"} imported into {stage.name}.
            </p>
            {summary.newAttempts > 0 && <p>{summary.newAttempts} of them are new attempts; earlier attempts were kept.</p>}
            <p>No candidate was moved. Review the cards in {stage.name} and move candidates as usual.</p>
          </div>
        )}
      </div>
    </Modal>
      <ConfirmModal
        open={confirmClose}
        onClose={() => setConfirmClose(false)}
        onConfirm={() => {
          setConfirmClose(false);
          dropUpload();
          onClose();
        }}
        title="Discard this import?"
        description="Nothing has been imported yet. Your column mapping and row fixes will be lost."
        confirmLabel="Discard import"
        cancelLabel="Keep reviewing"
        destructive
      />
    </>
  );
}

// ---------------------------------------------------------------- pieces ---

function ExamContext({
  stageName,
  config,
  jobTitle,
  eligibleCount,
}: {
  stageName: string;
  config: ExamConfig;
  jobTitle: string;
  eligibleCount: number;
}) {
  const facts = [
    ["Job", jobTitle],
    ["Exam stage", `${stageName}${config.examName ? ` (${config.examName})` : ""}`],
    ["Results accepted for", `${EXAM_ELIGIBILITY_LABEL[config.eligibility]} · ${eligibleCount} candidate${eligibleCount === 1 ? "" : "s"}`],
    ["Maximum marks", config.maxMarks != null ? String(config.maxMarks) : "From the file's Total column"],
    ["Pass mark", config.passPercent != null ? `${config.passPercent}%` : "From the file's Result column, if any"],
  ];
  return (
    <dl className="grid gap-x-4 gap-y-1 r-md p-3 text-xs sm:grid-cols-2" style={{ background: "var(--role-soft)" }}>
      {facts.map(([k, v]) => (
        <div key={k} className="flex gap-2">
          <dt className="shrink-0 text-[var(--ink-muted)]">{k}:</dt>
          <dd className="min-w-0 truncate font-medium text-[var(--ink)]" title={v}>
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ChooseFile({ error, onFile }: { error: string | null; onFile: (f: File | undefined) => void }) {
  const [over, setOver] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor="exam-file"
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          playCue("drop");
          onFile(e.dataTransfer.files[0]);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 r-md border-2 border-dashed p-6 text-center transition-colors",
          over ? "border-[var(--role)] bg-wash-3" : "border-[var(--glass-border)] hover:bg-wash-1"
        )}
      >
        <span className="grid h-11 w-11 place-items-center r-md" style={{ background: "var(--role-soft)", color: "var(--role)" }} aria-hidden>
          <UploadIcon size={20} />
        </span>
        <span className="text-sm font-semibold text-[var(--ink)]">Choose a results file or drop it here</span>
        <span className="text-xs text-[var(--ink-muted)]">
          Excel (.xlsx, .xls) or CSV exported by the exam software · up to 10 MB
        </span>
        <span className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
          <ScanIcon size={16} aria-hidden /> PDFs work too — a scanned one (up to 3 pages) is read with OCR
        </span>
        <input
          id="exam-file"
          type="file"
          accept={ACCEPTED_EXAM_ACCEPT}
          className="sr-only"
          aria-label="Choose a results file"
          onChange={(e) => {
            onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
    </div>
  );
}

/** Fields always shown in the mapping editor; the rest only when detected. */
const CORE_FIELDS: ExamField[] = ["applicationId", "candidateId", "rollNo", "name", "email", "obtained", "total", "percentage", "result"];

function MappingEditor({
  headers,
  sample,
  mapping,
  conflicts,
  onChange,
}: {
  headers: string[];
  sample: string[];
  mapping: ColumnMapping;
  conflicts: MappingConflict[];
  onChange: (field: ExamField, column: number | null) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const conflicted = new Set(conflicts.map((c) => c.field));
  const fields = EXAM_FIELDS.map((f) => f.field).filter(
    (f) => showAll || CORE_FIELDS.includes(f) || mapping[f] != null || conflicted.has(f)
  );
  const colLabel = (i: number) => headers[i] || `Column ${i + 1}`;

  return (
    <section className="flex flex-col gap-2" aria-label="Column mapping">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--ink)]">Detected columns</h3>
        <button type="button" className="text-xs font-medium underline-offset-2 hover:underline" style={{ color: "var(--role)" }} onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show fewer fields" : "Show all fields"}
        </button>
      </div>
      <div className="hl-scroll overflow-x-auto">
        <table className="w-full min-w-[32rem] text-left text-xs">
          <thead className="text-[var(--ink-muted)]">
            <tr>
              <th className="py-1 pr-2 font-medium">Field</th>
              <th className="py-1 pr-2 font-medium">Column in the file</th>
              <th className="py-1 font-medium">First value</th>
            </tr>
          </thead>
          <tbody>
            {fields.map((f) => {
              const col = mapping[f];
              return (
                <tr key={f} className="border-t border-[var(--glass-border-soft)]">
                  <td className="py-2 pr-2 font-medium text-[var(--ink)]">{FIELD_LABEL[f]}</td>
                  <td className="py-2 pr-2">
                    <Select
                      aria-label={`Column for ${FIELD_LABEL[f]}`}
                      className={cn("hl-select min-h-8 py-1 text-xs", conflicted.has(f) && col == null && "ring-2 ring-[var(--danger)]")}
                      value={col ?? ""}
                      onChange={(e) => onChange(f, e.target.value === "" ? null : Number(e.target.value))}
                    >
                      <option value="">Not in file</option>
                      {headers.map((_, i) => (
                        <option key={i} value={i}>
                          {colLabel(i)}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="max-w-[12rem] truncate py-2 text-[var(--ink-2)]">{col != null ? sample[col] || "—" : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-[var(--ink-muted)]">
        Columns not used: {headers.map((_, i) => (Object.values(mapping).includes(i) ? null : colLabel(i))).filter(Boolean).join(", ") || "none"}
      </p>
    </section>
  );
}

function PreviewSummary({
  counts,
  filter,
  onFilter,
}: {
  counts: Record<PreviewStatus, number> & { detected: number };
  filter: PreviewStatus | "all";
  onFilter: (f: PreviewStatus | "all") => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
        <ExamIcon size={16} aria-hidden style={{ color: "var(--role)" }} />
        Import preview
      </h3>
      <div role="radiogroup" aria-label="Filter rows" className="hl-scroll flex gap-1 overflow-x-auto pb-1">
        {FILTERS.map((f) => {
          const n = f === "all" ? counts.detected : counts[f];
          const active = f === filter;
          return (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onFilter(f)}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 r-sm px-3 py-2 text-xs font-semibold",
                active ? "text-ink-invert" : "bg-wash-2 text-[var(--ink-2)] hover:bg-surface-solid/80"
              )}
              style={active ? { background: "var(--role)" } : undefined}
            >
              {f === "all" ? "Detected" : f === "ready" ? "Matched" : STATUS_LABEL[f]}
              <span className={cn("rounded-full px-1 tabular-nums", active ? "bg-surface-solid/25" : "bg-shade-1")}>{n}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PreviewTable({
  rows,
  nameOf,
  eligible,
  onDecide,
}: {
  rows: PreviewRow[];
  nameOf: (id: string) => { name: string; email: string; stageName: string } | undefined;
  eligible: { applicationId: string; name: string; email: string }[];
  onDecide: (index: number, d: RowDecision | null) => void;
}) {
  if (!rows.length) {
    return <p className="glass-subtle p-4 text-center text-sm text-[var(--ink-muted)]">No rows in this group.</p>;
  }
  return (
    <div className="hl-scroll max-h-[26rem] overflow-auto">
      <table className="w-full min-w-[40rem] text-left text-xs">
        <thead className="sticky top-0 bg-[var(--glass-bg-strong)] text-[var(--ink-muted)] backdrop-blur">
          <tr>
            <th className="py-2 pr-2 font-medium">Row</th>
            <th className="py-2 pr-2 font-medium">In the file</th>
            <th className="py-2 pr-2 font-medium">Candidate</th>
            <th className="py-2 pr-2 font-medium">Score</th>
            <th className="py-2 pr-2 font-medium">Category</th>
            <th className="py-2 pr-2 font-medium">Status</th>
            <th className="py-2 font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const who = r.applicationId ? nameOf(r.applicationId) : undefined;
            const fileWho = r.parsed.name || r.parsed.email || r.parsed.ids[0] || "—";
            const notes = [...r.problems, ...(r.match.reason && r.status !== "ready" ? [r.match.reason] : []), ...r.warnings];
            return (
              <tr key={r.parsed.index} data-row={r.parsed.rowNumber} className="border-t border-[var(--glass-border-soft)] align-top">
                <td className="py-2 pr-2 tabular-nums text-[var(--ink-muted)]">{r.parsed.rowNumber}</td>
                <td className="py-2 pr-2">
                  <p className="font-medium text-[var(--ink)]">{fileWho}</p>
                  {r.parsed.email && r.parsed.name && <p className="text-[var(--ink-muted)]">{r.parsed.email}</p>}
                </td>
                <td className="py-2 pr-2">
                  {who ? (
                    <>
                      <p className="font-medium text-[var(--ink)]">{who.name}</p>
                      <p className="text-[var(--ink-muted)]">
                        {r.matchedBy === "manual" ? "assigned by you" : `by ${r.matchedBy}`}
                        {r.attempt && r.attempt > 1 ? ` · attempt ${r.attempt}` : ""}
                      </p>
                    </>
                  ) : (
                    <span className="text-[var(--ink-muted)]">—</span>
                  )}
                </td>
                <td className="py-2 pr-2 tabular-nums">
                  {r.parsed.absent ? "Absent" : r.score.error ? "—" : formatMarks({ absent: false, ...r.score })}
                </td>
                <td className="py-2 pr-2">
                  <span className="flex flex-wrap gap-1">
                    {r.category ?? <span className="text-[var(--ink-muted)]">—</span>}
                    <PassBadge pass={r.pass} />
                  </span>
                </td>
                <td className="py-2 pr-2">
                  <Badge size="sm" color={STATUS_COLOR[r.status]}>
                    {STATUS_LABEL[r.status]}
                  </Badge>
                  {notes.length > 0 && (
                    <ul className="mt-1 flex max-w-[16rem] flex-col gap-1 text-micro text-[var(--ink-2)]">
                      {notes.map((n) => (
                        <li key={n}>{n}</li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="py-2">
                  <RowAction row={r} eligible={eligible} onDecide={onDecide} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RowAction({
  row,
  eligible,
  onDecide,
}: {
  row: PreviewRow;
  eligible: { applicationId: string; name: string; email: string }[];
  onDecide: (index: number, d: RowDecision | null) => void;
}) {
  const i = row.parsed.index;
  if (row.status === "excluded") {
    return (
      <button type="button" className="text-xs font-medium underline" style={{ color: "var(--role)" }} onClick={() => onDecide(i, null)}>
        Include
      </button>
    );
  }
  // Needs review → pick among the candidates it could be; unmatched → any
  // eligible applicant of this job.
  const choices =
    row.status === "needs-review"
      ? eligible.filter((e) => row.match.options.includes(e.applicationId))
      : row.status === "unmatched"
        ? eligible
        : [];
  const label = `${row.status === "needs-review" ? "Choose applicant" : "Assign"} for row ${row.parsed.rowNumber}`;
  return (
    <div className="flex flex-col gap-1">
      {choices.length > 0 && (
        <Select
          aria-label={label}
          className="hl-select min-h-8 w-40 py-1 text-xs"
          value=""
          onChange={(e) => e.target.value && onDecide(i, { kind: "assign", applicationId: e.target.value })}
        >
          <option value="">{row.status === "needs-review" ? "Choose applicant…" : "Assign to…"}</option>
          {choices.map((c) => (
            <option key={c.applicationId} value={c.applicationId}>
              {c.name} · {c.email}
            </option>
          ))}
        </Select>
      )}
      {row.matchedBy === "manual" && (
        <button type="button" className="text-left text-xs font-medium underline" style={{ color: "var(--role)" }} onClick={() => onDecide(i, null)}>
          Undo assignment
        </button>
      )}
      <button type="button" className="text-left text-xs font-medium text-[var(--ink-2)] underline" onClick={() => onDecide(i, { kind: "exclude" })} aria-label={`Exclude row ${row.parsed.rowNumber}`}>
        Exclude
      </button>
    </div>
  );
}
