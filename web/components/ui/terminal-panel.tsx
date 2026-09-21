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
    <div className={cn("overflow-hidden rounded-lg border border-border bg-card", className)}>
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex items-center gap-2 overflow-hidden">
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-muted-foreground/30" />
            <span className="h-2 w-2 rounded-full bg-muted-foreground/30" />
            <span className="h-2 w-2 rounded-full bg-muted-foreground/30" />
          </div>
          <span className="truncate font-mono text-xs text-muted-foreground">{path}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-muted-foreground">
          <span className={cn("h-2 w-2 rounded-full", STATUS_DOT[statusTone])} />
          {statusLabel}
        </div>
      </div>
      {children}
    </div>
  );
}
