"use client";

import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { api, type JobItem } from "@/lib/api";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:4000/ws";

interface JobUpdatedPayload {
  jobId: string;
  status: JobItem["status"];
  error: string | null;
}

const TERMINAL_STATUSES: JobItem["status"][] = ["done", "failed", "canceled"];

/** Tracks a job's status via the job.updated socket event, with a polling fallback. */
export function useJobStatus(
  jobId: string | null,
  accessToken: string | null,
  initialJob: JobItem | null,
): JobItem | null {
  const [job, setJob] = useState<JobItem | null>(initialJob);
  // Reset local state when a new initialJob comes in (e.g. a fresh upload),
  // adjusting during render instead of in an effect — see
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const [trackedInitialJob, setTrackedInitialJob] = useState(initialJob);
  if (initialJob !== trackedInitialJob) {
    setTrackedInitialJob(initialJob);
    setJob(initialJob);
  }

  useEffect(() => {
    if (!jobId || !accessToken) return undefined;

    let stopped = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    const socket = io(WS_URL, { auth: { token: accessToken } });

    function finish(latest: JobItem) {
      setJob(latest);
      if (TERMINAL_STATUSES.includes(latest.status)) {
        stopped = true;
        socket.disconnect();
        if (pollTimer) clearInterval(pollTimer);
      }
    }

    socket.on("job.updated", (payload: JobUpdatedPayload) => {
      if (stopped || payload.jobId !== jobId) return;
      setJob((prev) => (prev ? { ...prev, status: payload.status, error: payload.error } : prev));
      if (TERMINAL_STATUSES.includes(payload.status)) {
        stopped = true;
        socket.disconnect();
        if (pollTimer) clearInterval(pollTimer);
      }
    });

    pollTimer = setInterval(async () => {
      if (stopped) return;
      try {
        const latest = await api.getJob(accessToken, jobId);
        if (!stopped) finish(latest);
      } catch {
        // transient poll error; socket or the next poll will catch up
      }
    }, 2000);

    return () => {
      stopped = true;
      socket.disconnect();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [jobId, accessToken]);

  return job;
}
