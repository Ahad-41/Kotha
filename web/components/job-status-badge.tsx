"use client";

import { useTranslations } from "next-intl";
import type { JobItem } from "@/lib/api";

const STYLES: Record<JobItem["status"], string> = {
  queued: "bg-muted text-muted-foreground",
  processing: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  done: "bg-green-500/10 text-green-600 dark:text-green-400",
  failed: "bg-destructive/10 text-destructive",
  canceled: "bg-muted text-muted-foreground",
};

export function JobStatusBadge({ status }: { status: JobItem["status"] }) {
  const t = useTranslations("common.status");
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STYLES[status]}`}>
      {t(status)}
    </span>
  );
}
