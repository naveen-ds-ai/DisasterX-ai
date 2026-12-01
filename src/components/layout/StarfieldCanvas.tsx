"use client";

import React, { useEffect, useRef } from "react";

interface Star {
  x: number;
  y: number;
  r: number;
  alpha: number;
  speed: number;
  twinklePhase: number;
}

export function StarfieldCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const starCount = Math.min(110, Math.floor((width * height) / 14000));
    const stars: Star[] = Array.from({ length: starCount }, (_, i) => ({
      x: ((i * 197) % 1000) / 1000 * width,
      y: ((i * 389) % 1000) / 1000 * height,
      r: (i % 3 === 0 ? 1.5 : 0.9),
      alpha: 0.25 + ((i * 17) % 60) / 100,
      speed: 0.04 + ((i * 7) % 12) / 100,
      twinklePhase: i * 0.4,
    }));

    const drawFrame = (t: number) => {
      ctx.clearRect(0, 0, width, height);

      // Subtle nebula glow behind the telemetry panels.
      const grad = ctx.createRadialGradient(
        width * 0.78,
        height * 0.16,
        20,
        width * 0.78,
        height * 0.16,
        Math.max(width, height) * 0.55
      );
      grad.addColorStop(0, "rgba(14, 116, 144, 0.18)");
      grad.addColorStop(0.5, "rgba(29, 78, 216, 0.08)");
      grad.addColorStop(1, "rgba(3, 7, 18, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      for (const s of stars) {
        if (!prefersReducedMotion) {
          s.y += s.speed;
          if (s.y > height) {
            s.y = 0;
          }
        }
        const twinkle = prefersReducedMotion
          ? s.alpha
          : s.alpha * (0.7 + 0.3 * Math.sin(t * 0.0015 + s.twinklePhase));
        ctx.fillStyle = `rgba(186, 230, 253, ${twinkle.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (prefersReducedMotion) {
      drawFrame(0);
    } else {
      const loop = (t: number) => {
        drawFrame(t);
        animId = window.requestAnimationFrame(loop);
      };
      animId = window.requestAnimationFrame(loop);
    }

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
      if (prefersReducedMotion) drawFrame(0);
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-80"
    />
  );
}
