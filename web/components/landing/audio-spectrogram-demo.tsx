"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

// Heights for the 32 bars matching docs/code.html exact specs:
const RAW_BARS = [
  { h: "h-3", color: "bg-[#52525B]" },
  { h: "h-6", color: "bg-amber-800" },
  { h: "h-8", color: "bg-amber-700" },
  { h: "h-12", color: "bg-amber-600" },
  { h: "h-9", color: "bg-amber-800" },
  { h: "h-5", color: "bg-[#52525B]" },
  { h: "h-7", color: "bg-amber-700" },
  { h: "h-14", color: "bg-amber-600" },
  { h: "h-11", color: "bg-amber-700" },
  { h: "h-4", color: "bg-[#52525B]" },
  { h: "h-10", color: "bg-amber-700" },
  { h: "h-16", color: "bg-amber-500" },
  { h: "h-13", color: "bg-amber-600" },
  { h: "h-7", color: "bg-amber-800" },
  { h: "h-4", color: "bg-[#52525B]" },
  { h: "h-6", color: "bg-[#52525B]" },
  { h: "h-11", color: "bg-amber-700" },
  { h: "h-15", color: "bg-amber-500" },
  { h: "h-12", color: "bg-amber-600" },
  { h: "h-5", color: "bg-[#52525B]" },
  { h: "h-8", color: "bg-amber-800" },
  { h: "h-13", color: "bg-amber-600" },
  { h: "h-9", color: "bg-amber-700" },
  { h: "h-3", color: "bg-[#52525B]" },
  { h: "h-14", color: "bg-amber-600" },
  { h: "h-16", color: "bg-amber-500" },
  { h: "h-10", color: "bg-amber-700" },
  { h: "h-4", color: "bg-[#52525B]" },
  { h: "h-6", color: "bg-[#52525B]" },
  { h: "h-12", color: "bg-amber-600" },
  { h: "h-7", color: "bg-amber-800" },
  { h: "h-3", color: "bg-[#52525B]" },
];

const ENHANCED_BARS = [
  { h: "h-1", color: "bg-[#1F1F24]" },
  { h: "h-2", color: "bg-[#1F1F24]" },
  { h: "h-10", color: "bg-primary-container" },
  { h: "h-16", color: "bg-white" },
  { h: "h-11", color: "bg-primary-container" },
  { h: "h-1", color: "bg-[#1F1F24]" },
  { h: "h-2", color: "bg-[#1F1F24]" },
  { h: "h-14", color: "bg-white" },
  { h: "h-12", color: "bg-primary-container" },
  { h: "h-1", color: "bg-[#1F1F24]" },
  { h: "h-8", color: "bg-primary-container" },
  { h: "h-16", color: "bg-white" },
  { h: "h-14", color: "bg-white" },
  { h: "h-3", color: "bg-primary-container" },
  { h: "h-1", color: "bg-[#1F1F24]" },
  { h: "h-1", color: "bg-[#1F1F24]" },
  { h: "h-9", color: "bg-primary-container" },
  { h: "h-15", color: "bg-white" },
  { h: "h-11", color: "bg-primary-container" },
  { h: "h-1", color: "bg-[#1F1F24]" },
  { h: "h-2", color: "bg-[#1F1F24]" },
  { h: "h-13", color: "bg-white" },
  { h: "h-8", color: "bg-primary-container" },
  { h: "h-1", color: "bg-[#1F1F24]" },
  { h: "h-15", color: "bg-white" },
  { h: "h-16", color: "bg-white" },
  { h: "h-9", color: "bg-primary-container" },
  { h: "h-1", color: "bg-[#1F1F24]" },
  { h: "h-1", color: "bg-[#1F1F24]" },
  { h: "h-10", color: "bg-white" },
  { h: "h-4", color: "bg-primary-container" },
  { h: "h-1", color: "bg-[#1F1F24]" },
];

export function AudioSpectrogramDemo() {
  const [activeTrack, setActiveTrack] = useState<"raw" | "enhanced" | null>(null);
  const [progress, setProgress] = useState(0); // 0 to 1
  const audioRef = useRef<HTMLAudioElement | null>(null);

  function togglePlay(track: "raw" | "enhanced") {
    if (activeTrack === track) {
      audioRef.current?.pause();
      setActiveTrack(null);
      return;
    }

    if (!audioRef.current) {
      audioRef.current = new Audio();
    }

    const audio = audioRef.current;
    const src = track === "raw" ? "/samples/noisy_lecture.wav" : "/samples/clean_speech.wav";
    audio.src = src;
    audio.currentTime = 0;
    audio.play().catch(() => {
      // autoplay or permission restriction
    });
    setActiveTrack(track);
  }

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTimeUpdate = () => {
      if (audio.duration) {
        setProgress(audio.currentTime / audio.duration);
      }
    };

    const handleEnded = () => {
      setActiveTrack(null);
      setProgress(0);
    };

    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("ended", handleEnded);

    return () => {
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("ended", handleEnded);
    };
  }, [activeTrack]);

  const activeBarIndex = Math.floor(progress * 32);

  return (
    <div className="flex flex-col justify-between bg-[#0A0809] p-5 sm:p-6">
      <div>
        <div className="mb-4 flex items-center justify-between">
          <span className="font-code-sm text-xs font-medium text-neutral-300">
            Acoustic Comparison
          </span>
          <span className="font-code-sm text-[11px] text-neutral-500">
            {activeTrack ? (activeTrack === "raw" ? "Playing Noisy Sample" : "Playing Clean Sample") : "Click Play to Preview"}
          </span>
        </div>

        {/* Top Waveform: Raw Noisy Input */}
        <div
          className={`mb-4 rounded-xl border p-3.5 transition-all ${
            activeTrack === "raw"
              ? "border-amber-500/60 bg-[#120e0f]"
              : "border-[#1F1F24] bg-[#0D0B0C] hover:border-[#393333]"
          }`}
        >
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 font-code-sm text-xs font-semibold text-amber-500">
                <span className="inline-block h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                Original (Noisy)
              </span>
              <span className="rounded bg-amber-500/10 px-1.5 py-0.5 font-code-sm text-[10px] text-amber-400 border border-amber-500/20">
                SNR: -4.8 dB
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => togglePlay("raw")}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 font-code-sm text-xs transition-all ${
                  activeTrack === "raw"
                    ? "border border-amber-500 bg-amber-500 text-black font-semibold shadow-lg shadow-amber-500/20"
                    : "border border-[#262626] bg-[#141113] text-neutral-300 hover:border-amber-600 hover:text-white"
                }`}
                title="Play the noisy recording"
              >
                {activeTrack === "raw" ? (
                  <>
                    <Pause className="h-3 w-3" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3 fill-current" />
                    <span>Play</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Monotone Waveform with artifacts */}
          <div className="flex h-16 w-full items-center justify-between gap-1">
            {RAW_BARS.map((bar, idx) => {
              const isPassed = activeTrack === "raw" && idx <= activeBarIndex;
              const isCurrent = activeTrack === "raw" && idx === activeBarIndex;
              return (
                <div
                  key={idx}
                  className={`flex-1 max-w-[6px] min-w-[2px] rounded-full ${bar.h} ${
                    isCurrent
                      ? "bg-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.9)]"
                      : isPassed
                      ? "bg-amber-400"
                      : bar.color
                  } transition-all duration-75`}
                />
              );
            })}
          </div>
        </div>

        {/* Bottom Waveform: DPDFNet Enhanced */}
        <div
          className={`rounded-xl border p-3.5 transition-all ${
            activeTrack === "enhanced"
              ? "border-primary-container bg-[#15090b]"
              : "border-primary-container/40 bg-[#0D0B0C] hover:border-primary-container"
          }`}
        >
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 font-code-sm text-xs font-semibold text-primary">
                <span className="inline-block h-2 w-2 rounded-full bg-primary animate-pulse" />
                Enhanced (DPDFNet)
              </span>
              <span className="rounded bg-primary/20 px-1.5 py-0.5 font-code-sm text-[10px] text-primary-foreground border border-primary/40 font-medium">
                SNR: +27.4 dB
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => togglePlay("enhanced")}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 font-code-sm text-xs transition-all ${
                  activeTrack === "enhanced"
                    ? "border border-primary-container bg-primary-container text-white font-semibold shadow-lg shadow-primary/30"
                    : "border border-primary-container/60 bg-[#141113] text-white hover:border-primary-container hover:bg-primary-container/20"
                }`}
                title="Play the enhanced recording"
              >
                {activeTrack === "enhanced" ? (
                  <>
                    <Pause className="h-3 w-3" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3 fill-current text-white" />
                    <span>Play</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Clean sharp voice envelopes */}
          <div className="flex h-16 w-full items-center justify-between gap-1">
            {ENHANCED_BARS.map((bar, idx) => {
              const isPassed = activeTrack === "enhanced" && idx <= activeBarIndex;
              const isCurrent = activeTrack === "enhanced" && idx === activeBarIndex;
              return (
                <div
                  key={idx}
                  className={`flex-1 max-w-[6px] min-w-[2px] rounded-full ${bar.h} ${
                    isCurrent
                      ? "bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)]"
                      : isPassed
                      ? "bg-primary-container"
                      : bar.color
                  } transition-all duration-75`}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
