import { useRef, type HTMLAttributes } from "react";
import { cn } from "../../lib/utils";
import { useGlassLight } from "./useGlassLight";

/** A milky glass surface whose rim catches the pointer's light. Must sit inside `.hl-night`. */
export function NightGlass({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  useGlassLight(ref);
  return <div ref={ref} className={cn("hl-glass", className)} {...rest} />;
}
