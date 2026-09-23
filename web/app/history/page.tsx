"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { JobStatusBadge } from "@/components/job-status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { api, type JobItem } from "@/lib/api";

const PAGE_SIZE = 10;
const ALL_STATUSES = "__all__";
const STATUS_OPTIONS: JobItem["status"][] = ["queued", "processing", "done", "failed", "canceled"];

export default function HistoryPage() {
  const t = useTranslations("history");
  const tc = useTranslations("common");
  const router = useRouter();
  const { accessToken, user, isLoading } = useAuthBootstrap();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<JobItem["status"] | undefined>(undefined);

  useEffect(() => {
    if (!isLoading && !accessToken) {
      router.replace("/login");
    }
  }, [isLoading, accessToken, router]);

  // Small debounce so search doesn't refetch on every keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(qInput);
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [qInput]);

  const listQuery = useQuery({
    queryKey: ["audio-list", accessToken, page, q, status],
    queryFn: () =>
      api.listAudio(accessToken as string, {
        page,
        limit: PAGE_SIZE,
        q: q || undefined,
        status,
      }),
    enabled: Boolean(accessToken),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteAudio(accessToken as string, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["audio-list"] }),
  });

  function handleDelete(id: string, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDeleteTargetId(id);
  }

  const statusItems = useMemo(
    () => ({
      [ALL_STATUSES]: t("statusAll"),
      queued: tc("status.queued"),
      processing: tc("status.processing"),
      done: tc("status.done"),
      failed: tc("status.failed"),
      canceled: tc("status.canceled"),
    }),
    [t, tc],
  );

  if (isLoading || !accessToken) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p className="text-muted-foreground">{tc("loading")}</p>
      </main>
    );
  }

  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="min-h-screen bg-background px-3 pt-3 pb-8 text-on-surface selection:bg-primary-container selection:text-white md:px-6 transition-colors duration-300">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <AppHeader user={user} />

        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6">
          {/* Header */}
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">{t("title")}</h1>
              <p className="text-xs sm:text-sm text-muted-foreground">{t("subtitle")}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-surface-container px-3 py-1 text-xs font-mono text-muted-foreground border border-border">
                {total} {total === 1 ? "record" : "records"}
              </span>
            </div>
          </div>

          {/* Minimalist History Container */}
          <div className="overflow-hidden rounded-2xl border border-border bg-card/90 dark:bg-[#0c0808]/90 backdrop-blur-xl shadow-2xl">
            {/* Top Filter Bar */}
            <div className="flex flex-col gap-3 border-b border-border p-4 bg-surface-container-low sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-sm">
                <input
                  type="text"
                  placeholder={t("searchPlaceholder")}
                  value={qInput}
                  onChange={(event) => setQInput(event.target.value)}
                  className="w-full h-9 rounded-xl border border-border bg-surface-container px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                />
                {qInput && (
                  <button
                    onClick={() => setQInput("")}
                    className="absolute right-2.5 top-2.5 text-xs text-muted-foreground hover:text-foreground"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="w-full sm:w-44">
                <Select
                  items={statusItems}
                  value={status ?? ALL_STATUSES}
                  onValueChange={(value) => {
                    setStatus(value === ALL_STATUSES ? undefined : (value as JobItem["status"]));
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-full h-9 rounded-xl border border-border bg-surface-container text-xs text-foreground">
                    <SelectValue placeholder={t("statusAll")} />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border border-border bg-popover text-popover-foreground text-xs">
                    <SelectItem value={ALL_STATUSES} className="text-xs hover:bg-surface-container">
                      {t("statusAll")}
                    </SelectItem>
                    {STATUS_OPTIONS.map((s) => (
                      <SelectItem key={s} value={s} className="text-xs hover:bg-surface-container">
                        {tc(`status.${s}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* List Content */}
            {listQuery.isLoading ? (
              <div className="space-y-3 p-5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full rounded-xl bg-surface-container" />
                ))}
              </div>
            ) : listQuery.isError ? (
              <div className="p-5">
                <Alert variant="destructive">
                  <AlertDescription className="flex items-center justify-between gap-3 text-xs">
                    <span>{tc("loadError")}</span>
                    <Button variant="outline" size="sm" onClick={() => listQuery.refetch()}>
                      {tc("retry")}
                    </Button>
                  </AlertDescription>
                </Alert>
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-container text-2xl mb-3 border border-border">
                  🎵
                </div>
                <p className="text-sm font-semibold text-foreground">{t("empty")}</p>
                <p className="text-xs text-muted-foreground mt-1 mb-4">No audio files matching current filter.</p>
                <Link href="/studio" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  {t("goToStudio")} →
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {items.map((item) => (
                  <Link
                    key={item.id}
                    href={`/history/${item.id}`}
                    className="group flex items-center justify-between p-3 sm:p-4 hover:bg-surface-container/60 hover:pl-5 transition-all duration-200"
                  >
                    <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                      <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-surface-container group-hover:bg-primary/20 group-hover:scale-110 text-foreground group-hover:text-primary transition-all duration-200 text-base border border-border group-hover:border-primary/40">
                        🎧
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 sm:gap-2">
                          <p className="truncate text-xs sm:text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                            {item.title || t("untitled")}
                          </p>
                          {item.durationSec !== null && (
                            <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-container text-muted-foreground">
                              {item.durationSec.toFixed(1)}s
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <span>{new Date(item.createdAt).toLocaleDateString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                          {item.latestJob?.rtf !== null && item.latestJob?.rtf !== undefined && (
                            <>
                              <span className="hidden xs:inline">•</span>
                              <span className="font-mono text-muted-foreground">RTF {item.latestJob.rtf.toFixed(2)}x</span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-3 shrink-0 ml-2 sm:ml-4">
                      {item.latestJob && <JobStatusBadge status={item.latestJob.status} />}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => handleDelete(item.id, e)}
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors"
                        title={t("deleteButton")}
                      >
                        ✕
                      </Button>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            {/* Pagination */}
            {items.length > 0 && (
              <div className="flex items-center justify-between border-t border-border p-3 sm:p-4 bg-surface-container-low">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="h-8 rounded-xl border-border bg-surface-container hover:bg-surface-container-high text-foreground text-xs"
                >
                  {t("prevPage")}
                </Button>
                <p className="font-mono text-xs text-muted-foreground">
                  {t("pageInfo", { page, totalPages })}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="h-8 rounded-xl border-border bg-surface-container hover:bg-surface-container-high text-foreground text-xs"
                >
                  {t("nextPage")}
                </Button>
              </div>
            )}
          </div>
        </main>
      </div>

      <ConfirmModal
        isOpen={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) {
            deleteMutation.mutate(deleteTargetId);
            setDeleteTargetId(null);
          }
        }}
        title="Delete Audio?"
        description={t("deleteConfirmBody")}
        confirmText={tc("delete")}
        cancelText={tc("cancel")}
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
