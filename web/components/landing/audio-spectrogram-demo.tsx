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
    <div className="flex flex-col justify-between bg-[#0A0809] p-6">
      <div>
        <div className="mb-4">
          <span className="font-code-sm text-code-sm uppercase tracking-wider text-outline">
            Hear the difference
          </span>
        </div>

        {/* Top Waveform: Raw Noisy Input */}
        <div className="mb-5 rounded border border-[#1F1F24] bg-[#0D0B0C] p-3 transition-colors hover:border-[#393333]">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-code-sm text-code-sm font-semibold text-amber-500">
              <span className="inline-block h-1.5 w-1.5 rounded-none bg-amber-500" />
              BEFORE
            </span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => togglePlay("raw")}
                className={`flex items-center gap-1 rounded border px-2 py-0.5 font-code-sm text-code-sm transition-all ${
                  activeTrack === "raw"
                    ? "border-amber-500 bg-amber-500/20 text-amber-400"
                    : "border-[#262626] bg-[#141113] text-neutral-300 hover:border-amber-600 hover:text-white"
                }`}
                title="Play the noisy recording"
              >
                {activeTrack === "raw" ? (
                  <>
                    <Pause className="h-3 w-3" />
                    <span>PAUSE</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" />
                    <span>PLAY</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Monotone Waveform with artifacts */}
          <div className="flex h-16 w-full items-center justify-between gap-[2px]">
            {RAW_BARS.map((bar, idx) => {
              const isPassed = activeTrack === "raw" && idx <= activeBarIndex;
              const isCurrent = activeTrack === "raw" && idx === activeBarIndex;
              return (
                <div
                  key={idx}
                  className={`w-[2px] ${bar.h} ${
                    isCurrent
                      ? "bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.8)]"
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
        <div className="rounded border border-primary-container bg-[#0D0B0C] p-3 transition-colors hover:border-[#8e1528]">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-code-sm text-code-sm font-semibold text-primary">
              <span className="inline-block h-1.5 w-1.5 rounded-none bg-primary-container" />
              AFTER
            </span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => togglePlay("enhanced")}
                className={`flex items-center gap-1 rounded border px-2 py-0.5 font-code-sm text-code-sm transition-all ${
                  activeTrack === "enhanced"
                    ? "border-primary-container bg-primary-container/30 text-white"
                    : "border-[#262626] bg-[#141113] text-neutral-300 hover:border-primary-container hover:text-white"
                }`}
                title="Play the enhanced recording"
              >
                {activeTrack === "enhanced" ? (
                  <>
                    <Pause className="h-3 w-3" />
                    <span>PAUSE</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3 text-primary" />
                    <span className="text-white">PLAY</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Clean sharp voice envelopes */}
          <div className="flex h-16 w-full items-center justify-between gap-[2px]">
            {ENHANCED_BARS.map((bar, idx) => {
              const isPassed = activeTrack === "enhanced" && idx <= activeBarIndex;
              const isCurrent = activeTrack === "enhanced" && idx === activeBarIndex;
              return (
                <div
                  key={idx}
                  className={`w-[2px] ${bar.h} ${
                    isCurrent
                      ? "bg-primary-container shadow-[0_0_8px_rgba(255,179,180,0.8)]"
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
