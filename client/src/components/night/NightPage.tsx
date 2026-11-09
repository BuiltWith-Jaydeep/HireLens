import type { ReactNode } from "react";
import { NightSky, type NightTint } from "./NightSky";

export type NightRole = "candidate" | "recruiter" | "company" | "superadmin";

/** The night page: the sky behind, the content in front. `role` sets the accent and, by default, the sky's tint. */
export function NightPage({ role, tint, className, children }: { role?: NightRole; tint?: NightTint; className?: string; children: ReactNode }) {
  return (
    <div className={`hl-night ${className ?? ""}`.trim()} data-role={role}>
      <NightSky tint={tint ?? role ?? "brand"} />
      <div className="hl-page">{children}</div>
    </div>
  );
}
