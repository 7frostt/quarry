"use client";

import { useEffect, useRef } from "react";
import { animate, useMotionValue } from "framer-motion";

interface RollingNumberProps {
  value: number;
  format: (val: number) => string;
  className?: string;
}

export function RollingNumber({ value, format, className }: RollingNumberProps) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const motionVal = useMotionValue(value);
  const formatRef = useRef(format);

  useEffect(() => {
    formatRef.current = format;
  }, [format]);

  useEffect(() => {
    const controls = animate(motionVal, value, {
      duration: 0.52,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        if (spanRef.current) {
          spanRef.current.textContent = formatRef.current(latest);
        }
      },
    });
    return () => controls.stop();
  }, [value, motionVal]);

  return (
    <span ref={spanRef} className={className}>
      {format(value)}
    </span>
  );
}
