"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(SplitText);

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Headline whose words rise into place one after another (GSAP SplitText). Static under reduced motion. */
export function SplitReveal({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced()) return;
    const split = SplitText.create(el, { type: "words", mask: "words" });
    const tw = gsap.from(split.words, { yPercent: 110, opacity: 0, duration: 0.9, ease: "power4.out", stagger: 0.07, delay });
    return () => { tw.kill(); split.revert(); };
  }, [text, delay]);
  return <h1 ref={ref} className={className}>{text}</h1>;
}

/** Number that counts up from 0 when it first appears (GSAP tween on a plain object). */
export function CountUp({ value, format, duration = 1.4, delay = 0 }: { value: number; format: (n: number) => string; duration?: number; delay?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced()) return;
    const o = { v: 0 };
    el.textContent = format(0);
    const tw = gsap.to(o, { v: value, duration, delay, ease: "power3.out", onUpdate: () => { el.textContent = format(o.v); } });
    return () => { tw.kill(); el.textContent = format(value); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- format is an inline formatter; restart only when the value changes
  }, [value, duration, delay]);
  return <span ref={ref} className="tabular">{format(value)}</span>;
}

/** Container whose [data-grow] children grow from 0 to their CSS width/height, staggered (bars, columns). */
export function Grow({ children, className, axis = "x", stagger = 0.08 }: { children: React.ReactNode; className?: string; axis?: "x" | "y"; stagger?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced()) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-grow]", {
        [axis === "x" ? "scaleX" : "scaleY"]: 0,
        transformOrigin: axis === "x" ? "left center" : "center bottom",
        duration: 1.1, ease: "expo.out", stagger,
      });
      gsap.from("[data-pop]", { scale: 0, opacity: 0, transformOrigin: "center", duration: 0.6, ease: "back.out(2)", stagger: 0.06, delay: 0.2 });
      gsap.from("[data-fade]", { opacity: 0, y: 6, duration: 0.6, ease: "power2.out", stagger: 0.05, delay: 0.35 });
    }, el);
    return () => ctx.revert();
  }, [axis, stagger]);
  return <div ref={ref} className={className}>{children}</div>;
}
