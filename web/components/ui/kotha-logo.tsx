"use client";

import React from "react";

export interface KothaLogoProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  variant?: "icon" | "full";
  showSquircle?: boolean;
  label?: string;
}

const SIZE_MAP = {
  xs: { iconSize: 22, textClass: "text-base tracking-wider", gap: "gap-2" },
  sm: { iconSize: 28, textClass: "text-lg tracking-wider", gap: "gap-2.5" },
  md: { iconSize: 36, textClass: "text-xl tracking-wider", gap: "gap-3" },
  lg: { iconSize: 48, textClass: "text-2xl tracking-widest", gap: "gap-3.5" },
  xl: { iconSize: 64, textClass: "text-3xl tracking-widest", gap: "gap-4" },
};

export function KothaLogo({
  size = "sm",
  variant = "full",
  showSquircle = true,
  label,
  className = "",
  ...props
}: KothaLogoProps) {
  const { iconSize, textClass, gap } = SIZE_MAP[size];

  return (
    <div
      className={`group inline-flex items-center select-none ${gap} ${className}`}
      {...props}
    >
      {/* Icon Mark */}
      <div
        className="relative flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-105"
        style={{ width: iconSize, height: iconSize }}
      >
        <svg
          viewBox="0 0 512 512"
          width="100%"
          height="100%"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="drop-shadow-[0_0_12px_rgba(225,29,72,0.35)]"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="kotha-bg-grad" cx="50%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#1E070B" />
              <stop offset="60%" stopColor="#0E0709" />
              <stop offset="100%" stopColor="#040203" />
            </radialGradient>

            <linearGradient id="kotha-crimson-core" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FF5266" />
              <stop offset="45%" stopColor="#E11D48" />
              <stop offset="100%" stopColor="#880E24" />
            </linearGradient>

            <linearGradient id="kotha-wave-accent" x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stopColor="#FF4D6D" stopOpacity="0.95" />
              <stop offset="50%" stopColor="#FFA8B8" />
              <stop offset="100%" stopColor="#FF3355" stopOpacity="0.95" />
            </linearGradient>

            <linearGradient id="kotha-rim-light" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.25" />
              <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#780F20" stopOpacity="0.45" />
            </linearGradient>

            <filter id="kotha-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="14" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Squircle Housing */}
          {showSquircle && (
            <>
              <rect
                x="16"
                y="16"
                width="480"
                height="480"
                rx="108"
                fill="url(#kotha-bg-grad)"
              />
              <rect
                x="16"
                y="16"
                width="480"
                height="480"
                rx="108"
                stroke="url(#kotha-rim-light)"
                strokeWidth="3"
              />
            </>
          )}

          {/* Ambient Glow */}
          <circle
            cx="260"
            cy="256"
            r="130"
            fill="#780F20"
            opacity="0.32"
            filter="url(#kotha-glow)"
          />

          {/* Geometric Soundwave Glyph forming K */}
          <g filter="url(#kotha-glow)">
            {/* Main K vertical stem */}
            <rect
              x="124"
              y="116"
              width="44"
              height="280"
              rx="22"
              fill="url(#kotha-crimson-core)"
            />

            {/* Left Soundwave Frequency Bars */}
            <rect
              x="86"
              y="216"
              width="16"
              height="80"
              rx="8"
              fill="url(#kotha-crimson-core)"
              opacity="0.5"
            />
            <rect
              x="56"
              y="236"
              width="12"
              height="40"
              rx="6"
              fill="url(#kotha-crimson-core)"
              opacity="0.3"
            />

            {/* Upper Diagonal Arm */}
            <path
              d="M152 232 L294 136 C306 128 322 136 322 152 C322 158 318 165 312 169 L198 256 Z"
              fill="url(#kotha-crimson-core)"
            />

            {/* Lower Diagonal Arm */}
            <path
              d="M184 246 L308 344 C318 352 322 364 316 376 C310 386 296 390 286 382 L152 278 Z"
              fill="url(#kotha-crimson-core)"
            />

            {/* Right Soundwave Frequency Bars */}
            <rect
              x="348"
              y="196"
              width="16"
              height="120"
              rx="8"
              fill="url(#kotha-crimson-core)"
              opacity="0.85"
            />
            <rect
              x="382"
              y="220"
              width="14"
              height="72"
              rx="7"
              fill="url(#kotha-crimson-core)"
              opacity="0.6"
            />
            <rect
              x="412"
              y="238"
              width="12"
              height="36"
              rx="6"
              fill="url(#kotha-crimson-core)"
              opacity="0.35"
            />
          </g>

          {/* Dynamic Acoustic Purification Wave Line */}
          <path
            d="M46 256 C78 256, 92 232, 114 232 C136 232, 142 276, 168 276 C194 276, 202 216, 228 216 C254 216, 264 296, 290 296 C316 296, 330 240, 352 240 C374 240, 386 270, 410 270 C434 270, 448 256, 466 256"
            stroke="url(#kotha-wave-accent)"
            strokeWidth="8"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />

          {/* Wave Nodes */}
          <circle cx="228" cy="216" r="5" fill="#FFFFFF" />
          <circle cx="290" cy="296" r="5" fill="#FFFFFF" />
        </svg>
      </div>

      {/* Wordmark */}
      {variant === "full" && (
        <div className="flex items-center">
          <span
            className={`font-heading font-extrabold uppercase tracking-tight text-white transition-colors group-hover:text-neutral-100 ${textClass}`}
          >
            {label ?? "KOTHA"}
          </span>
          <span className="ml-1.5 h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
        </div>
      )}
    </div>
  );
}
