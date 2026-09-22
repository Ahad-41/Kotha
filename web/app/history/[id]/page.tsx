"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { StudioNavbar } from "@/components/studio-navbar";
import { JobStatusBadge } from "@/components/job-status-badge";
import { AudioCompare } from "@/components/studio/audio-compare";
import { QualityCard } from "@/components/audio/quality-card";
import { TranscriptViewer } from "@/components/audio/transcript-viewer";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/confirm-modal";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { useJobStatus } from "@/hooks/use-job-status";
import { api } from "@/lib/api";

export default function HistoryDetailPage() {
  const t = useTranslations("history");
  const tc = useTranslations("common");
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const { accessToken, user, isLoading } = useAuthBootstrap();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isLoading && !accessToken) {
      router.replace("/login");
    }
  }, [isLoading, accessToken, router]);

  const audioQuery = useQuery({
    queryKey: ["audio", accessToken, id],
    queryFn: () => api.getAudio(accessToken as string, id),
    enabled: Boolean(accessToken) && Boolean(id),
  });

  const liveJob = useJobStatus(
    audioQuery.data?.latestJob?.id ?? null,
    accessToken,
    audioQuery.data?.latestJob ?? null,
  );

  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteAudio(accessToken as string, id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["audio-list"] });
      router.push("/history");
    },
    onError: () => setDeleteError(t("deleteError")),
  });

  function handleDelete() {
    setIsDeleteModalOpen(true);
  }

  if (isLoading || !accessToken) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p className="text-muted-foreground">{tc("loading")}</p>
      </main>
    );
  }

  return (
    <div className="dark min-h-screen bg-[#050303] px-3 pt-3 pb-8 text-on-surface selection:bg-primary-container selection:text-white md:px-6">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <AppHeader user={user} />
        <StudioNavbar />

        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6">

      <Link href="/history" className="text-sm text-muted-foreground underline underline-offset-4">
        {t("backToHistory")}
      </Link>

      {audioQuery.isLoading && <p className="text-sm text-muted-foreground">{tc("loading")}</p>}

      {audioQuery.isError && (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">{t("notFound")}</p>
          </CardContent>
        </Card>
      )}

      {audioQuery.data && (
        <Card>
          <CardHeader>
            <CardTitle>{audioQuery.data.title || t("untitled")}</CardTitle>
            <CardDescription>
              {t("uploadedAt")}: {new Date(audioQuery.data.createdAt).toLocaleString()}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {liveJob && (
              <div className="text-sm">
                <JobStatusBadge status={liveJob.status} />
              </div>
            )}

            <AudioCompare
              audioId={audioQuery.data.id}
              accessToken={accessToken}
              enhancedReady={liveJob?.status === "done"}
            />

            <QualityCard audioId={audioQuery.data.id} accessToken={accessToken} />

            <TranscriptViewer audioId={audioQuery.data.id} accessToken={accessToken} />

            {deleteError && (
              <Alert variant="destructive">
                <AlertDescription>{deleteError}</AlertDescription>
              </Alert>
            )}

            <Button variant="destructive" className="w-full" onClick={handleDelete}>
              {t("deleteButton")}
            </Button>
          </CardContent>
        </Card>
      )}

        </main>
      </div>

      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={() => {
          setDeleteError(null);
          deleteMutation.mutate();
          setIsDeleteModalOpen(false);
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
