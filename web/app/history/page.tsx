"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { JobStatusBadge } from "@/components/job-status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TerminalPanel } from "@/components/ui/terminal-panel";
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
    queryFn: () => api.listAudio(accessToken as string, { page, limit: PAGE_SIZE, q: q || undefined, status }),
    enabled: Boolean(accessToken),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteAudio(accessToken as string, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["audio-list"] }),
  });

  function handleDelete(id: string) {
    if (window.confirm(t("deleteConfirmBody"))) {
      deleteMutation.mutate(id);
    }
  }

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
    <div className="dark min-h-screen bg-[#050303] px-4 py-6 text-on-surface selection:bg-primary-container selection:text-white md:px-8">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-8">
        <AppHeader user={user} />

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6">

      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <TerminalPanel path="history/recordings.log" statusLabel={`${total} RECORDS`} statusTone="idle">
        <div className="flex flex-col gap-3 border-b border-border p-5 sm:flex-row">
          <Input
            placeholder={t("searchPlaceholder")}
            value={qInput}
            onChange={(event) => setQInput(event.target.value)}
          />
          <Select
            value={status ?? ALL_STATUSES}
            onValueChange={(value) => {
              setStatus(value === ALL_STATUSES ? undefined : (value as JobItem["status"]));
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-48">
              <SelectValue>
                {(value: string) => (value === ALL_STATUSES ? t("statusAll") : tc(`status.${value}`))}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_STATUSES}>{t("statusAll")}</SelectItem>
              {STATUS_OPTIONS.map((s) => (
                <SelectItem key={s} value={s}>
                  {tc(`status.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {listQuery.isLoading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : listQuery.isError ? (
          <div className="p-5">
            <Alert variant="destructive">
              <AlertDescription className="flex items-center justify-between gap-3">
                <span>{tc("loadError")}</span>
                <Button variant="outline" size="sm" onClick={() => listQuery.refetch()}>
                  {tc("retry")}
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title={t("empty")}
            action={
              <Link href="/studio" className={buttonVariants({ variant: "outline", size: "sm" })}>
                {t("goToStudio")}
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border font-mono text-xs tracking-wider text-muted-foreground uppercase">
                  <th className="px-5 py-3 font-normal">{t("titleColumn")}</th>
                  <th className="px-5 py-3 font-normal">{t("statusColumn")}</th>
                  <th className="px-5 py-3 font-normal">{t("rtfColumn")}</th>
                  <th className="px-5 py-3 font-normal">{t("uploadedAt")}</th>
                  <th className="px-5 py-3 font-normal" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-muted/40">
                    <td className="px-5 py-3">
                      <Link href={`/history/${item.id}`} className="block min-w-0">
                        <p className="truncate font-medium">{item.title || t("untitled")}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {item.durationSec !== null ? `${item.durationSec.toFixed(1)}s` : "--"}
                        </p>
                      </Link>
                    </td>
                    <td className="px-5 py-3">
                      {item.latestJob ? <JobStatusBadge status={item.latestJob.status} /> : "--"}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-muted-foreground">
                      {item.latestJob?.rtf !== null && item.latestJob?.rtf !== undefined
                        ? item.latestJob.rtf.toFixed(3)
                        : "--"}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-muted-foreground">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Button variant="ghost" size="sm" onClick={() => handleDelete(item.id)}>
                        {t("deleteButton")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {items.length > 0 && (
          <div className="flex items-center justify-between border-t border-border p-5">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              {t("prevPage")}
            </Button>
            <p className="font-mono text-xs text-muted-foreground">{t("pageInfo", { page, totalPages })}</p>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              {t("nextPage")}
            </Button>
          </div>
        )}
      </TerminalPanel>
        </main>
      </div>
    </div>
  );
}
