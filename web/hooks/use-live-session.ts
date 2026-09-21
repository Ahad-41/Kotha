"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:4000/ws";

export interface LiveStats {
  latencyMs: number;
  rtf: number;
  queueMs: number;
}

export interface LiveWarning {
  code: "SLOW_SERVER" | "DROPPED_FRAMES";
  message: string;
}

export type LiveStatus = "idle" | "connecting" | "live" | "stopped";

interface LiveStartAck {
  sessionId?: string;
  error?: { code: string; message: string };
}

interface LiveStopAck {
  audioId?: string;
}

interface UseLiveSessionOptions {
  accessToken: string | null;
  /** Called with each enhanced audio frame (raw PCM16, 16 kHz mono) as it
   * arrives from the backend relay. */
  onAudioFrame: (frame: ArrayBuffer) => void;
}

/** Owns the `/ws` socket for one live session: `live.start`/`live.audio`/
 * `live.stop` plus the `live.stats`/`live.warning` server events
 * (docs/03-API.md §9). Mirrors the connection-lifecycle style of
 * use-job-status.ts, but for a session the caller explicitly starts/stops
 * rather than one tied to a single job id. */
export function useLiveSession({ accessToken, onAudioFrame }: UseLiveSessionOptions) {
  const socketRef = useRef<Socket | null>(null);
  const [status, setStatus] = useState<LiveStatus>("idle");
  const [stats, setStats] = useState<LiveStats | null>(null);
  const [warning, setWarning] = useState<LiveWarning | null>(null);

  const onAudioFrameRef = useRef(onAudioFrame);
  useEffect(() => {
    onAudioFrameRef.current = onAudioFrame;
  }, [onAudioFrame]);

  const start = useCallback(
    async (modelId: string, strength: number): Promise<string> => {
      if (!accessToken) {
        throw new Error("Not authenticated");
      }
      setStatus("connecting");
      setWarning(null);
      setStats(null);

      const socket = io(WS_URL, {
        auth: { token: accessToken },
        transports: ["websocket"],
      });
      socketRef.current = socket;

      socket.on("live.audio", (frame: ArrayBuffer) => onAudioFrameRef.current(frame));
      socket.on("live.stats", (payload: LiveStats) => setStats(payload));
      socket.on("live.warning", (payload: LiveWarning) => setWarning(payload));

      try {
        await new Promise<void>((resolve, reject) => {
          socket.once("connect", () => resolve());
          socket.once("connect_error", (err: Error) => reject(err));
        });

        const ack = await new Promise<LiveStartAck>((resolve) => {
          socket.emit("live.start", { modelId, strength, sampleRate: 16000 }, resolve);
        });

        if (ack.error || !ack.sessionId) {
          throw new Error(ack.error?.message ?? "Could not start the live session");
        }

        setStatus("live");
        return ack.sessionId;
      } catch (err) {
        socket.disconnect();
        socketRef.current = null;
        setStatus("idle");
        throw err;
      }
    },
    [accessToken],
  );

  const sendFrame = useCallback((frame: ArrayBuffer) => {
    socketRef.current?.emit("live.audio", frame);
  }, []);

  const stop = useCallback(async (save: boolean): Promise<LiveStopAck> => {
    const socket = socketRef.current;
    if (!socket) return {};
    const result = await new Promise<LiveStopAck>((resolve) => {
      socket.emit("live.stop", { save }, resolve);
    });
    socket.disconnect();
    socketRef.current = null;
    setStatus("stopped");
    return result;
  }, []);

  return { status, stats, warning, start, sendFrame, stop };
}
