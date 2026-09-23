"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:4000/ws";

// No TURN server is configured (out of scope for this pass) — calls work
// direct/STUN-reachable peers only, which is fine for the demo/course setup.
const ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

export type CallStatus =
  | "idle"
  | "connecting"
  | "waiting"
  | "negotiating"
  | "active"
  | "ended";

export interface CallStats {
  latencyMs: number;
  rtf: number;
  queueMs: number;
}

export interface CallWarning {
  code: "SLOW_SERVER" | "DROPPED_FRAMES";
  message: string;
}

interface AckError {
  error?: { code: string; message: string };
}

interface UseCallOptions {
  accessToken: string | null;
  roomId: string;
  /** Streaming-capable model id used for the FR-LIVE-5 enhanced-audio pipe. */
  modelId: string | undefined;
  /** Whether to capture local video stream. Defaults to true. */
  video?: boolean;
  /** Enhanced audio arriving from the other participant — this is what gets
   * played back, not the (video-only) WebRTC connection's audio. */
  onEnhancedAudioFrame: (frame: ArrayBuffer) => void;
}

/** Two-user video call (FR-LIVE-7) built on the `/ws` gateway's `call.*`
 * signaling relay: one Socket.IO connection carries both the opaque
 * WebRTC SDP/ICE signaling *and* the `live.start`/`live.audio`/`live.stop`
 * enhanced-audio pipe (FR-LIVE-5), because the backend keys the audio relay
 * off `client.data.roomId`, set by `call.join` on this same socket
 * (backend/src/live/live.gateway.ts). Video goes peer-to-peer over WebRTC;
 * audio the user actually hears is the server-enhanced stream, so the local
 * media only ever captures video (PROJECT.md §2.6.2). */
export function useCall({ accessToken, roomId, modelId, video = true, onEnhancedAudioFrame }: UseCallOptions) {
  const socketRef = useRef<Socket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);

  const [status, setStatus] = useState<CallStatus>("idle");
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isRemoteVideoActive, setIsRemoteVideoActive] = useState(false);
  const [stats, setStats] = useState<CallStats | null>(null);
  const [warning, setWarning] = useState<CallWarning | null>(null);
  const [endedReason, setEndedReason] = useState<string | null>(null);
  const [isVideoMuted, setIsVideoMuted] = useState(!video);
  const [isScreenSharing, setIsScreenSharing] = useState(false);

  const onEnhancedAudioFrameRef = useRef(onEnhancedAudioFrame);
  useEffect(() => {
    onEnhancedAudioFrameRef.current = onEnhancedAudioFrame;
  }, [onEnhancedAudioFrame]);

  const cleanupMedia = useCallback(() => {
    pcRef.current?.close();
    pcRef.current = null;

    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;

    screenStreamRef.current?.getTracks().forEach((track) => track.stop());
    screenStreamRef.current = null;

    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;

    setIsVideoMuted(true);
    setIsScreenSharing(false);
    setIsRemoteVideoActive(false);
    setLocalStream(null);
    setRemoteStream(null);
  }, []);

  const ensurePeerConnection = useCallback((socket: Socket): RTCPeerConnection => {
    if (pcRef.current) return pcRef.current;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    const activeStream = screenStreamRef.current ?? cameraStreamRef.current ?? localStreamRef.current;
    activeStream?.getVideoTracks().forEach((track) => {
      pc.addTrack(track, activeStream);
    });

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit("call.ice-candidate", { roomId, candidate: event.candidate.toJSON() });
      }
    };

    pc.ontrack = (event) => {
      const incomingStream = event.streams[0] ?? new MediaStream([event.track]);
      setRemoteStream(incomingStream);
      setIsRemoteVideoActive(event.track.enabled && !event.track.muted);

      event.track.onmute = () => setIsRemoteVideoActive(false);
      event.track.onunmute = () => setIsRemoteVideoActive(true);
      event.track.onended = () => {
        setIsRemoteVideoActive(false);
        setRemoteStream(null);
      };
    };

    pcRef.current = pc;
    return pc;
  }, [roomId]);

  const toggleVideo = useCallback(async () => {
    const pc = pcRef.current;
    const socket = socketRef.current;

    // Case 1: Camera track already exists -> toggle mute state
    const existingCamTrack = cameraStreamRef.current?.getVideoTracks()[0];
    if (existingCamTrack) {
      const willMute = existingCamTrack.enabled;
      existingCamTrack.enabled = !willMute;
      setIsVideoMuted(willMute);
      return;
    }

    // Case 2: Camera not yet acquired (e.g. started as audio-only call) -> turn on
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      cameraStreamRef.current = camStream;
      const newTrack = camStream.getVideoTracks()[0];

      if (!isScreenSharing) {
        localStreamRef.current = camStream;
        setLocalStream(camStream);
      }
      setIsVideoMuted(false);

      if (pc) {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (videoSender) {
          await videoSender.replaceTrack(newTrack);
        } else {
          pc.addTrack(newTrack, camStream);
          if (socket) {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket.emit("call.offer", { roomId, sdp: offer });
          }
        }
      }
    } catch {
      // Permission denied or camera unavailable
    }
  }, [isScreenSharing, roomId]);

  const stopScreenShare = useCallback(async () => {
    screenStreamRef.current?.getTracks().forEach((track) => track.stop());
    screenStreamRef.current = null;
    setIsScreenSharing(false);

    const pc = pcRef.current;
    const camTrack = cameraStreamRef.current?.getVideoTracks()[0];

    if (camTrack && camTrack.readyState === "live") {
      localStreamRef.current = cameraStreamRef.current;
      setLocalStream(cameraStreamRef.current);
      if (pc) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender) {
          await sender.replaceTrack(camTrack);
        }
      }
    } else {
      localStreamRef.current = null;
      setLocalStream(null);
      if (pc) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender) {
          await sender.replaceTrack(null);
        }
      }
    }
  }, []);

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      await stopScreenShare();
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = displayStream;
      setIsScreenSharing(true);
      setLocalStream(displayStream);

      const screenTrack = displayStream.getVideoTracks()[0];
      screenTrack.onended = () => {
        void stopScreenShare();
      };

      const pc = pcRef.current;
      const socket = socketRef.current;

      if (pc) {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (videoSender) {
          await videoSender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, displayStream);
          if (socket) {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket.emit("call.offer", { roomId, sdp: offer });
          }
        }
      }
    } catch {
      // User cancelled screen picker
    }
  }, [isScreenSharing, stopScreenShare, roomId]);

  const join = useCallback(async () => {
    if (!accessToken || !modelId) throw new Error("Not ready");
    setStatus("connecting");
    setEndedReason(null);
    setWarning(null);

    let stream: MediaStream | null = null;
    if (video) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        cameraStreamRef.current = stream;
        setIsVideoMuted(false);
      } catch {
        // Fallback to audio-only if camera access fails or is unavailable
        setIsVideoMuted(true);
      }
    } else {
      setIsVideoMuted(true);
    }
    localStreamRef.current = stream;
    setLocalStream(stream);

    const socket = io(WS_URL, { auth: { token: accessToken }, transports: ["websocket"] });
    socketRef.current = socket;

    socket.on("live.audio", (frame: ArrayBuffer) => onEnhancedAudioFrameRef.current(frame));
    socket.on("live.stats", (payload: CallStats) => setStats(payload));
    socket.on("live.warning", (payload: CallWarning) => setWarning(payload));

    socket.on("call.peer-joined", () => {
      setStatus("negotiating");
      void (async () => {
        const pc = ensurePeerConnection(socket);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit("call.offer", { roomId, sdp: offer });
      })();
    });

    socket.on("call.offer", (payload: { sdp: RTCSessionDescriptionInit }) => {
      setStatus("negotiating");
      void (async () => {
        const pc = ensurePeerConnection(socket);
        await pc.setRemoteDescription(payload.sdp);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("call.answer", { roomId, sdp: answer });
        setStatus("active");
      })();
    });

    socket.on("call.answer", (payload: { sdp: RTCSessionDescriptionInit }) => {
      void pcRef.current?.setRemoteDescription(payload.sdp).then(() => setStatus("active"));
    });

    socket.on("call.ice-candidate", (payload: { candidate: RTCIceCandidateInit }) => {
      void pcRef.current?.addIceCandidate(payload.candidate).catch(() => {
        // Late/duplicate candidates are expected and harmless to drop.
      });
    });

    socket.on("call.ended", (payload: { reason: string }) => {
      setEndedReason(payload.reason);
      setStatus("ended");
      cleanupMedia();
      socket.disconnect();
      socketRef.current = null;
    });

    await new Promise<void>((resolve, reject) => {
      socket.once("connect", () => resolve());
      socket.once("connect_error", (err: Error) => reject(err));
    });

    const joinAck = await new Promise<AckError>((resolve) => {
      socket.emit("call.join", { roomId }, resolve);
    });
    if (joinAck.error) {
      throw new Error(joinAck.error.message);
    }

    const startAck = await new Promise<{ sessionId?: string } & AckError>((resolve) => {
      socket.emit("live.start", { modelId, strength: 100, sampleRate: 16000 }, resolve);
    });
    if (startAck.error || !startAck.sessionId) {
      throw new Error(startAck.error?.message ?? "Could not start the call's audio session");
    }

    setStatus((current) => (current === "connecting" ? "waiting" : current));
  }, [accessToken, modelId, roomId, cleanupMedia, video, ensurePeerConnection]);

  const sendFrame = useCallback((frame: ArrayBuffer) => {
    socketRef.current?.emit("live.audio", frame);
  }, []);

  const leave = useCallback(async () => {
    const socket = socketRef.current;
    if (!socket) {
      cleanupMedia();
      setStatus("idle");
      return;
    }
    socket.emit("call.leave", { roomId });
    await new Promise<void>((resolve) => {
      socket.emit("live.stop", { save: false }, () => resolve());
    });
    cleanupMedia();
    socket.disconnect();
    socketRef.current = null;
    setStatus("idle");
  }, [roomId, cleanupMedia]);

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
      cleanupMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup only, on unmount
  }, []);

  return {
    status,
    localStream,
    remoteStream,
    isRemoteVideoActive,
    stats,
    warning,
    endedReason,
    isVideoMuted,
    isScreenSharing,
    toggleVideo,
    toggleScreenShare,
    join,
    sendFrame,
    leave,
  };
}
