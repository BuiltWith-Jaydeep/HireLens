// Dev inbox — DEMO MODE ONLY (IS_MOCK_API). There is no backend yet, so no
// email really leaves the browser. This floating panel shows every email the
// backend WOULD send (verification codes, approvals, rejections…), newest
// first, so testers can finish a signup. Removed with the mock layer.

import { useState } from "react";
import { Copy, Inbox, X } from "lucide-react";
import { useOutbox } from "../../hooks/usePlatform";
import { IS_MOCK_API } from "../../lib/config";
import { timeAgo } from "../../lib/utils/format";

export function DevInbox() {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(0);
  const outbox = useOutbox(IS_MOCK_API);
  if (!IS_MOCK_API) return null;

  const mails = outbox.data ?? [];
  const unseen = Math.max(0, mails.length - seen);

  return (
    <div className="fixed bottom-4 left-4 z-[60] font-sans">
      {open ? (
        <section
          aria-label="Dev inbox"
          className="flex max-h-[70vh] w-[min(92vw,380px)] flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-950/95 text-neutral-100 shadow-[0_20px_60px_rgba(0,0,0,0.5)] backdrop-blur-xl"
        >
          <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div>
              <p className="text-sm font-bold">Dev inbox</p>
              <p className="text-[11px] text-neutral-400">Emails the backend would send · demo only</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close dev inbox" className="rounded-lg p-1.5 hover:bg-white/10">
              <X className="h-4 w-4" />
            </button>
          </header>
          <ul className="flex-1 divide-y divide-white/5 overflow-y-auto">
            {mails.length === 0 && (
              <li className="px-4 py-8 text-center text-xs text-neutral-400">No emails yet. Sign up or log in to receive one.</li>
            )}
            {mails.map((m) => {
              const code = m.subject.match(/\b(\d{6})\b/)?.[1];
              return (
                <li key={m.id} className="px-4 py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-xs text-neutral-400">To {m.to}</p>
                    <p className="shrink-0 text-[10px] text-neutral-500">{timeAgo(m.createdAt)}</p>
                  </div>
                  <p className="mt-0.5 text-sm font-semibold">{m.subject}</p>
                  {code && (
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard?.writeText(code)}
                      className="mt-2 inline-flex items-center gap-2 rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-1.5 font-mono text-lg font-bold tracking-[0.3em] text-cyan-200 hover:bg-cyan-400/20"
                      title="Copy code"
                    >
                      {code}
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-neutral-300">{m.text}</p>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setSeen(mails.length);
          }}
          className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-slate-950/85 px-3.5 py-2 text-xs font-semibold text-neutral-100 shadow-lg backdrop-blur-md hover:bg-slate-900"
        >
          <Inbox className="h-4 w-4 text-cyan-300" />
          Dev inbox
          {unseen > 0 && (
            <span className="rounded-full bg-cyan-400 px-1.5 text-[10px] font-bold text-slate-950">{unseen}</span>
          )}
        </button>
      )}
    </div>
  );
}
