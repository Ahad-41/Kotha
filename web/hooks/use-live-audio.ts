"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const SAMPLE_RATE = 16000;

interface UseLiveAudioOptions {
  /** Called with each ~20 ms PCM16 mono frame captured from the mic. */
  onFrame: (frame: ArrayBuffer) => void;
}

/** Mic capture -> AudioWorklet -> 16 kHz PCM16 frames out, and the reverse
 * path (playFrame) for enhanced audio coming back, through a small jitter
 * buffer running inside a second AudioWorklet (see
 * public/worklets/live-*-processor.js — an AudioContext created with
 * `sampleRate: 16000` makes the browser resample both directions for us, so
 * no manual resampling is needed here or in the worklets). */
export function useLiveAudio({ onFrame }: UseLiveAudioOptions) {
  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const captureNodeRef = useRef<AudioWorkletNode | null>(null);
  const playbackNodeRef = useRef<AudioWorkletNode | null>(null);
  const [isMuted, setIsMuted] = useState(false);

  const onFrameRef = useRef(onFrame);
  useEffect(() => {
    onFrameRef.current = onFrame;
  }, [onFrame]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      streamRef.current?.getAudioTracks().forEach((track) => {
        track.enabled = !next;
      });
      return next;
    });
  }, []);

  const start = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    streamRef.current = stream;
    setIsMuted(false);

    const audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });
    audioContextRef.current = audioContext;
    await Promise.all([
      audioContext.audioWorklet.addModule("/worklets/live-capture-processor.js"),
      audioContext.audioWorklet.addModule("/worklets/live-playback-processor.js"),
    ]);

    const source = audioContext.createMediaStreamSource(stream);
    // numberOfOutputs: 0 is the standard "sink" pattern for a capture-only
    // worklet — it still gets process() calls from its active input without
    // needing to connect to the destination (which would echo the mic back).
    const captureNode = new AudioWorkletNode(audioContext, "live-capture-processor", {
      numberOfInputs: 1,
      numberOfOutputs: 0,
    });
    captureNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => onFrameRef.current(event.data);
    source.connect(captureNode);
    captureNodeRef.current = captureNode;

    const playbackNode = new AudioWorkletNode(audioContext, "live-playback-processor", {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    });
    playbackNode.connect(audioContext.destination);
    playbackNodeRef.current = playbackNode;
  }, []);

  const playFrame = useCallback((frame: ArrayBuffer) => {
    playbackNodeRef.current?.port.postMessage(frame, [frame]);
  }, []);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setIsMuted(false);
    captureNodeRef.current?.disconnect();
    captureNodeRef.current = null;
    playbackNodeRef.current?.disconnect();
    playbackNodeRef.current = null;
    void audioContextRef.current?.close();
    audioContextRef.current = null;
  }, []);

  return { start, stop, playFrame, isMuted, toggleMute };
}
