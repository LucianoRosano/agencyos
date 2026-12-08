"use client";

import { useEffect, useRef } from "react";

/** Lleva la pestaña activa a la vista cuando la barra tiene más pestañas de las que entran (sin mover la página). */
export function TabsScroll() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const nav = ref.current?.parentElement;
    const cur = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !cur) return;
    const left = cur.offsetLeft - nav.offsetLeft;
    if (left < nav.scrollLeft || left + cur.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = Math.max(0, left - (nav.clientWidth - cur.offsetWidth) / 2);
    }
  }, []);
  return <span ref={ref} hidden />;
}
