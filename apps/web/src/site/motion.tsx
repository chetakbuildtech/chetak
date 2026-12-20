"use client";
import { animate, AnimatePresence, motion, MotionConfig, useInView, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, type Variants } from "framer-motion";
import { Fragment, useEffect, useRef, useState, type ElementType, type ReactNode, type PointerEvent } from "react";

const EASE = [0.16, 1, 0.3, 1] as const;

/** Honours the visitor's "reduce motion" setting everywhere below. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** Fades and lifts content into view once. */
export function Reveal({ children, delay = 0, y = 28, className, amount = 0.2 }: { children: ReactNode; delay?: number; y?: number; className?: string; amount?: number }) {
  return <motion.div className={className} initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount }} transition={{ duration: 0.9, ease: EASE, delay }}>{children}</motion.div>;
}

const container: Variants = { hidden: {}, show: (s: number = 0.08) => ({ transition: { staggerChildren: s } }) };
const item: Variants = { hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0, transition: { duration: 0.8, ease: EASE } } };

/** Reveals its StaggerItem children one after another. */
export function Stagger({ children, className, stagger = 0.08 }: { children: ReactNode; className?: string; stagger?: number }) {
  return <motion.div className={className} variants={container} custom={stagger} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.12 }}>{children}</motion.div>;
}
export function StaggerItem({ children }: { children: ReactNode }) {
  return <motion.div className="sx-si" variants={item}>{children}</motion.div>;
}

/** Heading whose words rise out of a mask. */
export function SplitHeading({ text, as = "h2", className, immediate = false, delay = 0 }: { text: string; as?: "h1" | "h2"; className?: string; immediate?: boolean; delay?: number }) {
  const Tag = as as ElementType;
  const words = text.split(/\s+/);
  const trigger = immediate ? { animate: "show" } : { whileInView: "show", viewport: { once: true, amount: 0.6 } };
  return (
    <Tag className={className} aria-label={text}>
      <motion.span aria-hidden="true" style={{ display: "block" }} initial="hidden" {...trigger}>
        {words.map((w, i) => (
          <Fragment key={i}><span className="sx-word"><motion.span variants={{ hidden: { y: "130%" }, show: { y: "0%", transition: { duration: 1, ease: EASE, delay: delay + i * 0.06 } } }}>{w}</motion.span></span>{" "}</Fragment>
        ))}
      </motion.span>
    </Tag>
  );
}

/** Counts a number up when it scrolls into view: "500+" counts 0 to 500 and keeps the "+". */
export function Counter({ value }: { value: string }) {
  const m = value.match(/^(\D*)(\d[\d,]*)(.*)$/);
  const ref = useRef<HTMLElement>(null);
  const seen = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const target = m ? Number(m[2].replace(/,/g, "")) : 0;
  // the server renders the real number, so search engines and slow connections never see a 0
  const [n, setN] = useState(target);
  useEffect(() => {
    if (!m || !seen || reduce) return;
    const c = animate(0, target, { duration: 1.6, ease: EASE, onUpdate: (v) => setN(Math.round(v)) });
    return () => c.stop();
  }, [seen, reduce, target]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!m) return <b>{value}</b>;
  return <b ref={ref}>{m[1]}{n.toLocaleString("en-IN")}{m[3]}</b>;
}

/** Hero picture and text drift at different speeds while scrolling. */
export function HeroParallax({ children, image }: { children: ReactNode; image?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const imgY = useTransform(scrollYProgress, [0, 1], reduce ? ["0%", "0%"] : ["0%", "16%"]);
  const textY = useTransform(scrollYProgress, [0, 1], reduce ? ["0%", "0%"] : ["0%", "-8%"]);
  return (
    <div ref={ref} className="sx-wrap sx-hero-grid">
      <motion.div style={{ y: textY }}>{children}</motion.div>
      {image && <motion.div style={{ y: imgY }} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.2, ease: EASE, delay: 0.2 }}>{image}</motion.div>}
    </div>
  );
}

/** Pulls a button gently toward the pointer. */
export function Magnetic({ children, strength = 0.25 }: { children: ReactNode; strength?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const x = useMotionValue(0), y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 220, damping: 18, mass: 0.4 }), sy = useSpring(y, { stiffness: 220, damping: 18, mass: 0.4 });
  const move = (e: PointerEvent<HTMLSpanElement>) => {
    if (reduce || e.pointerType !== "mouse" || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    x.set((e.clientX - (r.left + r.width / 2)) * strength); y.set((e.clientY - (r.top + r.height / 2)) * strength);
  };
  return <motion.span ref={ref} style={{ x: sx, y: sy, display: "inline-flex" }} onPointerMove={move} onPointerLeave={() => { x.set(0); y.set(0); }}>{children}</motion.span>;
}

/** Soft ring that follows a mouse and grows over anything marked data-cursor="View". Never hides the real cursor; off on touch. */
export function Cursor() {
  const [on, setOn] = useState(false), [label, setLabel] = useState<string | null>(null), [grow, setGrow] = useState(false);
  const x = useMotionValue(-100), y = useMotionValue(-100);
  const sx = useSpring(x, { stiffness: 500, damping: 40, mass: 0.5 }), sy = useSpring(y, { stiffness: 500, damping: 40, mass: 0.5 });
  useEffect(() => {
    const fine = matchMedia("(pointer: fine) and (hover: hover)"), calm = matchMedia("(prefers-reduced-motion: reduce)");
    const u = () => setOn(fine.matches && !calm.matches); u();
    fine.addEventListener("change", u); calm.addEventListener("change", u);
    return () => { fine.removeEventListener("change", u); calm.removeEventListener("change", u); };
  }, []);
  useEffect(() => {
    if (!on) return;
    const move = (e: globalThis.PointerEvent) => {
      x.set(e.clientX); y.set(e.clientY);
      const t = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-cursor]");
      setGrow(!!t); setLabel(t?.dataset.cursor || null);
    };
    addEventListener("pointermove", move, { passive: true });
    return () => removeEventListener("pointermove", move);
  }, [on, x, y]);
  if (!on) return null;
  return (
    <motion.div aria-hidden="true" style={{ x: sx, y: sy, position: "fixed", left: 0, top: 0, zIndex: 999, pointerEvents: "none", translateX: "-50%", translateY: "-50%" }}>
      <motion.div className="sx-ring" animate={{ width: grow ? 84 : 12, height: grow ? 84 : 12, opacity: grow ? 1 : 0.55 }} transition={{ type: "spring", stiffness: 300, damping: 28 }}>{grow && label}</motion.div>
    </motion.div>
  );
}

/** Thin progress line under the header and a header that gains a shadow once the page scrolls. */
export function ScrollBar() {
  const { scrollYProgress } = useScroll();
  const w = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const f = () => { setStuck(scrollY > 8); document.querySelector(".sx-header")?.classList.toggle("is-stuck", scrollY > 8); };
    f(); addEventListener("scroll", f, { passive: true });
    return () => removeEventListener("scroll", f);
  }, []);
  return <motion.div aria-hidden="true" className="sx-progress" style={{ scaleX: w, opacity: stuck ? 1 : 0 }} />;
}

let first = false;
/** Colour curtain that wipes away on moving between pages (never on the first load). */
export function PageCurtain({ children }: { children: ReactNode }) {
  const [play] = useState(() => typeof window !== "undefined" && first);
  useEffect(() => { first = true; }, []);
  return (
    <>
      <AnimatePresence>{play && <motion.div aria-hidden="true" className="sx-curtain" initial={{ scaleY: 1 }} animate={{ scaleY: 0 }} transition={{ duration: 0.8, ease: [0.65, 0, 0.35, 1] }} />}</AnimatePresence>
      {children}
    </>
  );
}
