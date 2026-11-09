import { useRef, type HTMLAttributes } from "react";
import { cn } from "../../lib/utils";
import { useGlassLight } from "./useGlassLight";

type Props = HTMLAttributes<HTMLElement> & { as?: "div" | "li" | "section" | "article" };

/** A milky glass surface whose rim catches the pointer's light. Must sit inside `.hl-night`. */
export function NightGlass({ as: Tag = "div", className, ...rest }: Props) {
  const ref = useRef<HTMLElement>(null);
  useGlassLight(ref);
  return <Tag ref={ref as never} className={cn("hl-glass", className)} {...rest} />;
}
