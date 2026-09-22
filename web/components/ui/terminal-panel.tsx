import { cn } from "cn";

const STATUS_DOT: Record<TerminalPanelStatusTone, string> = {
  idle: "bg-muted-foreground",
  active: "bg-primary animate-pulse",
  success: "bg-primary",
  error: "bg-destructive",
};

export type TerminalPanelStatusTone = "idle" | "active" | "success" | "error";

interface TerminalPanelProps {
  /** Monospace path-style label in the chrome bar, e.g. "studio/enhance [dpdfnet2]". Left untranslated, like log/terminal output. */
  path: string;
  statusLabel: string;
  statusTone?: TerminalPanelStatusTone;
  className?: string;
  children: React.ReactNode;
}

/** Dual-panel "engineering console" chrome from docs/DESIGN.md + docs/code.html:
 * a dark bordered frame with a terminal-style header bar (traffic-light dots,
 * a monospace path, a status pill) wrapping the actual page content. */
export function TerminalPanel({ path, statusLabel, statusTone = "idle", className, children }: TerminalPanelProps) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c0808]/90 backdrop-blur-xl shadow-2xl", className)}>
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-white/[0.06] px-5 bg-white/[0.02]">
        <div className="flex items-center gap-2 overflow-hidden">
          <span className="text-xs font-medium tracking-wide text-zinc-400 capitalize">
            {path.replace("/", " · ")}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-xs font-medium text-zinc-400">
          <span className={cn("h-2 w-2 rounded-full", STATUS_DOT[statusTone])} />
          <span className="tracking-wide uppercase text-[11px] font-semibold">{statusLabel}</span>
        </div>
      </div>
      {children}
    </div>
  );
}
