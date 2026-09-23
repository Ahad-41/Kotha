"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const SAMPLE_RATE = 16000;

interface UseLiveAudioOptions {
  /** Called with each ~20 ms PCM16 mono frame captured from the mic. */
  onFrame: (frame: ArrayBuffer) => void;
}

/** Mic capture -> AudioWorklet -> 16 kHz PCM16 frames out, and the reverse
 * path (playFrame) for enhanced audio coming back, through a small jitter
 * buffer running inside a second AudioWorklet. Exposes real-time audio levels
 * (0..100) for local mic and remote peer speech indicators. */
export function useLiveAudio({ onFrame }: UseLiveAudioOptions) {
  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const captureNodeRef = useRef<AudioWorkletNode | null>(null);
  const playbackNodeRef = useRef<AudioWorkletNode | null>(null);
  const localAnalyserRef = useRef<AnalyserNode | null>(null);
  const remoteAnalyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);

  const [isMuted, setIsMuted] = useState(false);
  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [remoteAudioLevel, setRemoteAudioLevel] = useState(0);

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
      if (next) {
        setLocalAudioLevel(0);
      }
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
    
    // Analyser for local voice activity meter
    const localAnalyser = audioContext.createAnalyser();
    localAnalyser.fftSize = 64;
    localAnalyser.smoothingTimeConstant = 0.4;
    source.connect(localAnalyser);
    localAnalyserRef.current = localAnalyser;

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

    // Analyser for remote peer voice activity meter
    const remoteAnalyser = audioContext.createAnalyser();
    remoteAnalyser.fftSize = 64;
    remoteAnalyser.smoothingTimeConstant = 0.4;
    playbackNode.connect(remoteAnalyser);
    remoteAnalyser.connect(audioContext.destination);
    remoteAnalyserRef.current = remoteAnalyser;
    playbackNodeRef.current = playbackNode;

    // RAF loop to calculate smoothed 0..100 volume levels
    const localData = new Uint8Array(localAnalyser.frequencyBinCount);
    const remoteData = new Uint8Array(remoteAnalyser.frequencyBinCount);

    const updateLevels = () => {
      if (localAnalyserRef.current) {
        localAnalyserRef.current.getByteFrequencyData(localData);
        let sum = 0;
        for (let i = 0; i < localData.length; i++) sum += localData[i];
        const avg = sum / localData.length;
        setLocalAudioLevel((current) => {
          const target = Math.min(100, Math.round((avg / 120) * 100));
          return Math.round(current * 0.7 + target * 0.3);
        });
      }

      if (remoteAnalyserRef.current) {
        remoteAnalyserRef.current.getByteFrequencyData(remoteData);
        let sum = 0;
        for (let i = 0; i < remoteData.length; i++) sum += remoteData[i];
        const avg = sum / remoteData.length;
        setRemoteAudioLevel((current) => {
          const target = Math.min(100, Math.round((avg / 120) * 100));
          return Math.round(current * 0.7 + target * 0.3);
        });
      }

      animFrameRef.current = requestAnimationFrame(updateLevels);
    };

    animFrameRef.current = requestAnimationFrame(updateLevels);
  }, []);

  const playFrame = useCallback((frame: ArrayBuffer) => {
    playbackNodeRef.current?.port.postMessage(frame, [frame]);
  }, []);

  const stop = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    localAnalyserRef.current?.disconnect();
    localAnalyserRef.current = null;
    remoteAnalyserRef.current?.disconnect();
    remoteAnalyserRef.current = null;

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setIsMuted(false);
    setLocalAudioLevel(0);
    setRemoteAudioLevel(0);
    captureNodeRef.current?.disconnect();
    captureNodeRef.current = null;
    playbackNodeRef.current?.disconnect();
    playbackNodeRef.current = null;
    void audioContextRef.current?.close();
    audioContextRef.current = null;
  }, []);

  return { start, stop, playFrame, isMuted, toggleMute, localAudioLevel, remoteAudioLevel };
}
