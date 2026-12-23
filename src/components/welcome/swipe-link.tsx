"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type PointerEvent, useRef, useState } from "react";
import styles from "./welcome.module.css";

const OPEN_THRESHOLD = 0.75;
const DRAG_SLOP = 8;

type Drag = { id: number; startX: number; travel: number; moved: boolean };

export function SwipeLink({ href }: { href: string }) {
  const router = useRouter();
  const thumb = useRef<HTMLSpanElement>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  function start(event: PointerEvent<HTMLAnchorElement>) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    suppressClick.current = false;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !thumb.current) return;

    const track = event.currentTarget;
    const inset = thumb.current.offsetLeft;
    const travel = track.clientWidth - thumb.current.offsetWidth - 2 * inset;
    if (travel <= 0) return;

    drag.current = { id: event.pointerId, startX: event.clientX, travel, moved: false };
  }

  function move(event: PointerEvent<HTMLAnchorElement>) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;

    const delta = event.clientX - active.startX;
    if (!active.moved && Math.abs(delta) < DRAG_SLOP) return;
    if (!active.moved) {
      active.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    setOffset(Math.min(active.travel, Math.max(0, delta)));
  }

  function finish(event: PointerEvent<HTMLAnchorElement>, released: boolean) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;

    const delta = event.clientX - active.startX;
    suppressClick.current = !released || active.moved || Math.abs(delta) >= DRAG_SLOP;
    drag.current = null;
    setDragging(false);
    setOffset(0);

    if (released && delta >= active.travel * OPEN_THRESHOLD) {
      router.push(href);
    }
  }

  return (
    <div className={styles.action}>
      <Link
        href={href}
        aria-label="Swipe to open dashboard"
        aria-describedby="swipe-hint"
        className={styles.track}
        data-dragging={dragging}
        draggable={false}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={(event) => finish(event, true)}
        onPointerCancel={(event) => finish(event, false)}
        onLostPointerCapture={(event) => finish(event, false)}
        onPointerLeave={(event) => {
          if (!drag.current?.moved) finish(event, false);
        }}
        onClick={(event) => {
          if (event.detail !== 0 && suppressClick.current) event.preventDefault();
        }}
      >
        <span className={styles.trackLabel}>Swipe to open dashboard</span>
        <span ref={thumb} className={styles.thumb} style={{ translate: `${offset}px` }} aria-hidden="true">
          <ArrowRight size={22} />
        </span>
      </Link>
      <p id="swipe-hint" className={styles.hint}>Drag the arrow right, tap the bar, or press Enter.</p>
    </div>
  );
}
