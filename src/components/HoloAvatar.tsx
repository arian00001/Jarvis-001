import { useEffect, useRef, useState } from "react";
import { LiveStatus } from "../types";

interface HoloAvatarProps {
  liveStatus: LiveStatus;
  audioLevel: number;
}

const AVATAR_VIDEO_URL =
  "https://raw.githubusercontent.com/arian00001/3d/main/her-waves-960-CFQY8AUe.mp4";

export function HoloAvatar({ liveStatus, audioLevel }: HoloAvatarProps) {
  const [videoFailed, setVideoFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(audioLevel);
  const statusRef = useRef(liveStatus);

  useEffect(() => {
    levelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    statusRef.current = liveStatus;
  }, [liveStatus]);

  // Ensure the hologram video stays smoothly playing without reloads
  useEffect(() => {
    const video = videoRef.current;
    if (!video || videoFailed) return;
    if (video.paused) {
      video.play().catch(() => {});
    }
  }, [liveStatus, videoFailed]);

  useEffect(() => {
    const video = videoRef.current;
    return () => {
      if (video) {
        video.pause();
      }
    };
  }, []);

  // Fallback animated holographic canvas only if video fails to load
  useEffect(() => {
    if (!videoFailed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;

    const render = () => {
      const width = canvas.width;
      const height = canvas.height;
      const cx = width / 2;
      const cy = height / 2;
      const baseRadius = Math.min(width, height) * 0.28;
      const level = Math.min(1, levelRef.current * 4.5);
      const status = statusRef.current;

      ctx.clearRect(0, 0, width, height);

      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, baseRadius * 1.9);
      const primaryColor =
        status === "listening"
          ? "rgba(16, 185, 129, 0.38)"
          : status === "speaking"
            ? "rgba(34, 211, 238, 0.48)"
            : status === "error"
              ? "rgba(244, 63, 94, 0.32)"
              : "rgba(34, 211, 238, 0.24)";
      grad.addColorStop(0, primaryColor);
      grad.addColorStop(1, "rgba(3, 9, 8, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      for (let ring = 0; ring < 3; ring++) {
        ctx.beginPath();
        const points = 72;
        const ringRadius = baseRadius * (0.72 + ring * 0.22);
        const amp = 4 + level * 18 + (status === "speaking" ? 6 : 0);

        for (let i = 0; i <= points; i++) {
          const angle = (i / points) * Math.PI * 2;
          const wave =
            Math.sin(angle * (3 + ring) + phase * (1.4 + ring * 0.3)) * amp * 0.6 +
            Math.cos(angle * 5 - phase * 1.1) * amp * 0.4;
          const r = ringRadius + wave;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle =
          status === "listening"
            ? `rgba(52, 211, 153, ${0.85 - ring * 0.22})`
            : status === "error"
              ? `rgba(251, 113, 133, ${0.85 - ring * 0.22})`
              : `rgba(34, 211, 238, ${0.85 - ring * 0.22})`;
        ctx.lineWidth = 2 - ring * 0.35;
        ctx.stroke();
      }

      phase += status === "idle" ? 0.025 : 0.065;
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [videoFailed]);

  const borderGradientClass =
    liveStatus === "listening"
      ? "bg-gradient-to-br from-emerald-300/90 via-cyan-400/45 to-emerald-400/85 shadow-[0_0_36px_rgba(16,185,129,0.28)]"
      : liveStatus === "speaking"
        ? "bg-gradient-to-br from-cyan-300/95 via-teal-300/55 to-cyan-400/90 shadow-[0_0_42px_rgba(34,211,238,0.34)]"
        : liveStatus === "thinking"
          ? "bg-gradient-to-br from-amber-300/80 via-cyan-400/40 to-emerald-400/75 shadow-[0_0_32px_rgba(251,191,36,0.24)]"
          : liveStatus === "connecting"
            ? "bg-gradient-to-br from-amber-300/85 via-cyan-400/40 to-amber-500/80 shadow-[0_0_32px_rgba(251,191,36,0.24)]"
            : liveStatus === "error"
              ? "bg-gradient-to-br from-rose-400/85 via-rose-500/35 to-rose-500/80 shadow-[0_0_32px_rgba(244,63,94,0.24)]"
              : "bg-gradient-to-br from-cyan-300/80 via-teal-500/30 to-cyan-400/75 shadow-[0_0_30px_rgba(34,211,238,0.18)]";

  const dynamicScale =
    liveStatus === "listening" || liveStatus === "speaking"
      ? 1.03 + Math.min(0.1, audioLevel * 0.45)
      : 1.03;

  return (
    <div className="relative w-full">
      {/* Precision outer corner brackets aligned with octagonal bezel */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-1 -left-1 w-3.5 h-3.5 border-t-2 border-l-2 border-cyan-300/85 z-30"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-1 -right-1 w-3.5 h-3.5 border-t-2 border-r-2 border-cyan-300/85 z-30"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-1 -left-1 w-3.5 h-3.5 border-b-2 border-l-2 border-cyan-300/85 z-30"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-1 -right-1 w-3.5 h-3.5 border-b-2 border-r-2 border-cyan-300/85 z-30"
      />

      {/* Double-bevel Octagonal Viewport */}
      <div
        className={`hex-viewport w-full aspect-[1/1.08] transition-all duration-200 ${borderGradientClass}`}
      >
        <div className="hex-viewport-inner relative w-full h-full overflow-hidden flex items-center justify-center bg-[#020809]">
          {/* Ambient Cyan Aura */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(34,211,238,0.22)_0%,transparent_72%)] z-10" />

          {/* Video-Only Hologram */}
          {!videoFailed ? (
            <video
              ref={videoRef}
              src={AVATAR_VIDEO_URL}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              onError={() => setVideoFailed(true)}
              style={{ transform: `scale(${dynamicScale})` }}
              className={`absolute inset-0 w-full h-full object-cover mix-blend-screen contrast-125 saturate-140 transition-all duration-200 ${
                liveStatus === "speaking" ? "brightness-130" : "brightness-115"
              }`}
            />
          ) : (
            <canvas
              ref={canvasRef}
              width={360}
              height={390}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}

          {/* Edge vignette */}
          <div
            className="pointer-events-none absolute inset-0 z-20"
            style={{ boxShadow: "inset 0 0 24px 10px #020809" }}
          />
        </div>
      </div>
    </div>
  );
}
