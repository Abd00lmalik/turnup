import { useEffect, useRef } from "react";

/**
 * Hero canvas — drifting check-in pins.
 *
 * Lightweight decorative animation: soft orange pins float upward over the
 * cream canvas with a gentle parallax. Rendered with 2D canvas (no WebGL, no
 * 3D library) so it stays smooth on ordinary Android devices. Disabled
 * entirely when the user prefers reduced motion.
 */
export function HeroCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mql.matches) return; /* static fallback: plain CSS gradient stays */

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let running = true;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    interface Pin {
      x: number;
      y: number;
      r: number;
      speed: number;
      sway: number;
      phase: number;
      alpha: number;
      checked: boolean;
    }

    let pins: Pin[] = [];
    let w = 0;
    let h = 0;

    const seed = () => {
      const count = Math.max(10, Math.round((w * h) / 42000));
      pins = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 6 + Math.random() * 16,
        speed: 8 + Math.random() * 14, /* px per second */
        sway: 6 + Math.random() * 18,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.06 + Math.random() * 0.1,
        checked: Math.random() > 0.6,
      }));
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    };

    const drawPin = (p: Pin, t: number) => {
      const x = p.x + Math.sin(t / 1400 + p.phase) * p.sway;
      const y = p.y;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(x, y);
      /* pin */
      ctx.beginPath();
      ctx.moveTo(0, -p.r * 0.85);
      ctx.bezierCurveTo(p.r * 0.9, -p.r * 0.85, p.r, p.r * 0.05, 0, p.r);
      ctx.bezierCurveTo(-p.r, p.r * 0.05, -p.r * 0.9, -p.r * 0.85, 0, -p.r * 0.85);
      ctx.fillStyle = "#EA7137";
      ctx.fill();
      if (p.checked) {
        /* check inside */
        ctx.beginPath();
        ctx.moveTo(-p.r * 0.32, -p.r * 0.1);
        ctx.lineTo(-p.r * 0.05, p.r * 0.16);
        ctx.lineTo(p.r * 0.38, -p.r * 0.32);
        ctx.lineWidth = Math.max(1.6, p.r * 0.16);
        ctx.strokeStyle = "#FFF7ED";
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, -p.r * 0.08, p.r * 0.22, 0, Math.PI * 2);
        ctx.fillStyle = "#FFF7ED";
        ctx.fill();
      }
      ctx.restore();
    };

    let last = performance.now();
    const loop = (t: number) => {
      if (!running) return;
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (const p of pins) {
        p.y -= p.speed * dt;
        if (p.y < -p.r * 1.5) {
          p.y = h + p.r * 1.5;
          p.x = Math.random() * w;
        }
        drawPin(p, t);
      }
      raf = requestAnimationFrame(loop);
    };

    resize();
    raf = requestAnimationFrame(loop);

    const onResize = () => resize();
    window.addEventListener("resize", onResize);
    /* Pause when off-screen / hidden to save battery. */
    const io = new IntersectionObserver((entries) => {
      const visible = entries[0]?.isIntersecting ?? true;
      if (visible && !running) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(loop);
      } else if (!visible && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
    });
    io.observe(canvas);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      io.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
