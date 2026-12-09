"use client";

import { useEffect, useRef } from "react";

/**
 * 숫자를 0에서 목표값까지 세어 올리는 표시 (금액·건수).
 * 서버에서 받은 최종 값을 처음부터 그려 두고(검색·인쇄·스크린리더용), 화면에서만 세어 올린다.
 * 움직임 줄이기 설정이면 바로 최종 값을 보여준다.
 */
export function CountUp({ value, prefix = "", suffix = "", duration = 800, className }: {
  value: number; prefix?: string; suffix?: string; duration?: number; className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const fmt = (n: number) => `${prefix}${Math.round(n).toLocaleString("ko-KR")}${suffix}`;

  useEffect(() => {
    const el = ref.current;
    if (!el || !Number.isFinite(value) || value === 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = `${prefix}${Math.round(value * eased).toLocaleString("ko-KR")}${suffix}`;
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, prefix, suffix, duration]);

  return <span ref={ref} className={className ?? "tabular-nums"}>{fmt(value)}</span>;
}
