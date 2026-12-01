"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Zoom for every uploaded picture: student and family photographs, Aadhaar
 * cards, birth certificates.
 *
 * Mounted once, it watches the whole page for images served from /api/media, so
 * a new place that shows a photo needs nothing added. Pointing at a picture
 * offers a Zoom button. Clicking or tapping a picture that is not itself a link
 * opens it too, which is how a phone, with no pointer to hover, gets there.
 */
const UPLOADED = 'img[src^="/api/media/"]:not([data-viewer])';
const SMALLEST = 24;          // anything tinier is decoration, not something to read
const MIN = 1, MAX = 6, STEP = 0.5;

const uploadedImage = (t: EventTarget | null) => {
  if (!(t instanceof HTMLImageElement) || !t.matches(UPLOADED)) return null;
  return t.clientWidth >= SMALLEST && t.naturalWidth > 0 ? t : null;
};

type Offer = { src: string; alt: string; top: number; left: number };

export default function ImageZoom() {
  const [offer, setOffer] = useState<Offer | null>(null);
  const [open, setOpen] = useState<{ src: string; alt: string } | null>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  const path = usePathname();

  const keep = () => { if (hide.current) clearTimeout(hide.current); };
  const later = () => { keep(); hide.current = setTimeout(() => setOffer(null), 250); };

  const show = useCallback((img: HTMLImageElement) => {
    setOpen({ src: img.getAttribute("src")!, alt: img.alt });
    setOffer(null);
  }, []);

  useEffect(() => { setOffer(null); setOpen(null); }, [path]);

  useEffect(() => {
    const over = (e: Event) => {
      const img = uploadedImage(e.target);
      if (!img) return;
      keep();
      const r = img.getBoundingClientRect();
      // inside the picture's corner when it has room, just beside it when small
      const roomy = r.width >= 90;
      setOffer({
        src: img.getAttribute("src")!, alt: img.alt,
        top: Math.max(4, r.top + (roomy ? 4 : (r.height - 30) / 2)),
        left: Math.min(window.innerWidth - 84, roomy ? r.right - 80 : r.right + 4),
      });
    };
    const out = (e: Event) => { if (uploadedImage(e.target)) later(); };
    const click = (e: MouseEvent) => {
      const img = uploadedImage(e.target);
      // a picture inside a link or button keeps doing what that does
      if (img && !img.closest("a, button, label")) { e.preventDefault(); show(img); }
    };
    const gone = () => setOffer(null);
    document.addEventListener("mouseover", over);
    document.addEventListener("mouseout", out);
    document.addEventListener("click", click);
    window.addEventListener("scroll", gone, true);
    return () => {
      keep();
      document.removeEventListener("mouseover", over);
      document.removeEventListener("mouseout", out);
      document.removeEventListener("click", click);
      window.removeEventListener("scroll", gone, true);
    };
  }, [show]);

  return (
    <>
      <style>{`${UPLOADED}{cursor:zoom-in}`}</style>
      {offer && !open && (
        <button type="button" onMouseEnter={keep} onMouseLeave={later}
          onClick={() => { setOpen({ src: offer.src, alt: offer.alt }); setOffer(null); }}
          style={{ top: offer.top, left: offer.left }}
          aria-label={`Zoom image ${offer.alt}`}
          className="fixed z-[90] flex h-[30px] items-center gap-1 rounded-[8px] bg-[#16162a]/90
            px-2.5 text-[12px] font-semibold text-white shadow-lg print:hidden">
          <span aria-hidden>🔍</span> Zoom
        </button>
      )}
      {open && <Viewer {...open} onClose={() => setOpen(null)} />}
    </>
  );
}

function Viewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const [scale, setScale] = useState(1);
  const [turn, setTurn] = useState(0);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const closeButton = useRef<HTMLButtonElement>(null);

  const zoom = useCallback((to: (s: number) => number) => setScale((s) => {
    const next = Math.min(MAX, Math.max(MIN, to(s)));
    if (next === MIN) setPos({ x: 0, y: 0 });
    return next;
  }), []);
  const reset = () => { setScale(1); setTurn(0); setPos({ x: 0, y: 0 }); };

  useEffect(() => {
    closeButton.current?.focus();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "+" || e.key === "=") zoom((s) => s + STEP);
      if (e.key === "-") zoom((s) => s - STEP);
    };
    // added by hand: React's wheel listener is passive and cannot stop the scroll
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoom((s) => s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); };
    const el = stage.current;
    document.addEventListener("keydown", key);
    el?.addEventListener("wheel", wheel, { passive: false });
    return () => {
      document.body.style.overflow = before;
      document.removeEventListener("keydown", key);
      el?.removeEventListener("wheel", wheel);
    };
  }, [onClose, zoom]);

  const move = (e: React.PointerEvent) => {
    const last = fingers.current.get(e.pointerId);
    if (!last) return;
    const now = { x: e.clientX, y: e.clientY };
    const other = [...fingers.current.entries()].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      // two fingers: the change in the distance between them is the zoom
      const was = Math.hypot(last.x - other.x, last.y - other.y);
      const is = Math.hypot(now.x - other.x, now.y - other.y);
      if (was > 0) zoom((s) => s * (is / was));
    } else if (scale > 1) {
      setPos((p) => ({ x: p.x + now.x - last.x, y: p.y + now.y - last.y }));
    }
    fingers.current.set(e.pointerId, now);
  };
  const lift = (e: React.PointerEvent) => { fingers.current.delete(e.pointerId); };

  const tool = "rounded-[8px] bg-white/15 px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-white/25 disabled:opacity-40";

  return (
    <div role="dialog" aria-modal="true" aria-label="Image viewer"
      className="fixed inset-0 z-[100] flex flex-col bg-black/90 print:hidden">
      <div className="flex flex-wrap items-center justify-center gap-2 px-3 py-2.5">
        <button type="button" className={tool} onClick={() => zoom((s) => s - STEP)} disabled={scale <= MIN}
          aria-label="Zoom out">−</button>
        <span className="min-w-[52px] text-center text-[13px] text-white">{Math.round(scale * 100)}%</span>
        <button type="button" className={tool} onClick={() => zoom((s) => s + STEP)} disabled={scale >= MAX}
          aria-label="Zoom in">+</button>
        <button type="button" className={tool} onClick={() => setTurn((t) => t + 90)}>↻ Rotate</button>
        <button type="button" className={tool} onClick={reset}>Reset</button>
        <a className={tool} href={src} target="_blank" rel="noreferrer">Open full size</a>
        <button ref={closeButton} type="button" className={tool} onClick={onClose}>✕ Close</button>
      </div>
      <div ref={stage}
        className="relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden"
        onClick={(e) => { if (e.target === e.currentTarget && scale === 1) onClose(); }}
        onPointerDown={(e) => {
          fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          (e.target as Element).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt || "Uploaded image"} draggable={false} data-viewer
          onDoubleClick={() => (scale > 1 ? reset() : zoom(() => 2.5))}
          className="max-h-full max-w-full object-contain"
          style={{
            transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale}) rotate(${turn}deg)`,
            cursor: scale > 1 ? "grab" : "zoom-in",
            ...(turn % 180 ? { maxHeight: "70vw", maxWidth: "70vh" } : {}),
          }} />
      </div>
      <p className="px-3 py-2 text-center text-[12px] text-white/70">
        Scroll or pinch to zoom · drag to move · double-click to zoom in or reset · Esc to close
      </p>
    </div>
  );
}
