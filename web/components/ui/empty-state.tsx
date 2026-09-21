import * as React from "react"
import { cn } from "cn"

interface EmptyStateProps extends React.ComponentProps<"div"> {
  title: string
  description?: string
  action?: React.ReactNode
}

function EmptyState({ title, description, action, className, ...props }: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn("flex flex-col items-center gap-3 p-10 text-center", className)}
      {...props}
    >
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="text-xs text-muted-foreground">{description}</p>}
      {action}
    </div>
  )
}

export { EmptyState }
