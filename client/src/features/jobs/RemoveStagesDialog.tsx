// Shown when a pipeline edit removes stages that still hold candidates.
// Nothing is saved until every removed stage has a destination — the app
// never silently drops or orphans an application (see updateJob).

import { Select } from "../../components/ui/Select";
import { useMemo, useState } from "react";
import { Button, Modal } from "../../components/ui";
import { WarningIcon } from "../../components/ui/icons";
import { sorted, stageInfo } from "@shared/pipeline";
import type { PipelineStage, StageMoves } from "@shared/types";

interface RemoveStagesDialogProps {
  open: boolean;
  removed: { stageId: string; name: string; count: number }[];
  /** The pipeline as it will be after saving. */
  nextPipeline: PipelineStage[];
  onCancel: () => void;
  onConfirm: (moves: StageMoves) => void;
  loading?: boolean;
}

export function RemoveStagesDialog({
  open,
  removed,
  nextPipeline,
  onCancel,
  onConfirm,
  loading,
}: RemoveStagesDialogProps) {
  // Only open stages are valid destinations — never the final stage (that
  // would silently "hire" people) and never an outcome.
  const targets = useMemo(
    () =>
      sorted(nextPipeline).filter((s) => {
        const kind = stageInfo(nextPipeline, s.id).kind;
        return kind === "applied" || kind === "active";
      }),
    [nextPipeline]
  );
  const [moves, setMoves] = useState<StageMoves>({});
  const complete = removed.every((r) => moves[r.stageId]);
  const total = removed.reduce((n, r) => n + r.count, 0);

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title="Move candidates before removing stages"
      description={`${total} candidate${total === 1 ? " is" : "s are"} still in the stage${removed.length === 1 ? "" : "s"} you removed. Choose where each group goes.`}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            Back to editing
          </Button>
          <Button onClick={() => onConfirm(moves)} disabled={!complete} loading={loading}>
            Move candidates & save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {removed.map((r) => (
          <div key={r.stageId} className="glass-subtle flex flex-col gap-2 rounded-xl p-4">
            <p className="text-sm text-[var(--ink)]">
              <strong>{r.name}</strong> · {r.count} candidate{r.count === 1 ? "" : "s"}
            </p>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-xs font-medium text-[var(--ink-2)]">Move them to</span>
              <Select
                className="hl-select"
                value={moves[r.stageId] ?? ""}
                onChange={(e) => setMoves((m) => ({ ...m, [r.stageId]: e.target.value }))}
              >
                <option value="" disabled>
                  Choose a stage…
                </option>
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </label>
          </div>
        ))}
        <p className="flex items-start gap-2 text-xs text-[var(--ink-2)]">
          <span className="mt-0.5 shrink-0" style={{ color: "var(--warning)" }}>
            <WarningIcon size={14} aria-hidden />
          </span>
          Moved candidates keep their history and are notified of their new
          stage, like any other move.
        </p>
      </div>
    </Modal>
  );
}
