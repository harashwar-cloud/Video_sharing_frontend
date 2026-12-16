import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SectionHeader } from './SectionHeader';

interface HorizontalMediaScrollerProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
  ariaLabel?: string;
  children: React.ReactNode;
}

export const HorizontalMediaScroller: React.FC<HorizontalMediaScrollerProps> = ({
  title,
  subtitle,
  actionLabel,
  actionTo,
  onAction,
  ariaLabel,
  children,
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollPrev(el.scrollLeft > 4);
    setCanScrollNext(maxScrollLeft - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateScrollButtons();

    const ro = new ResizeObserver(() => updateScrollButtons());
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateScrollButtons, children]);

  const scrollByPage = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(280, Math.round(el.clientWidth * 0.78));
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({
      left: direction * step,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  };

  return (
    <section aria-label={ariaLabel || title}>
      <SectionHeader
        title={title}
        subtitle={subtitle}
        actionLabel={actionLabel}
        actionTo={actionTo}
        onAction={onAction}
        rightSlot={
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollByPage(-1)}
              disabled={!canScrollPrev}
              aria-label={`Scroll ${title} left`}
              className="h-8 w-8 rounded-full border border-white/[0.08] bg-[#181B24] flex items-center justify-center text-[#A1A1AA] hover:text-white hover:bg-[#20232D] disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollByPage(1)}
              disabled={!canScrollNext}
              aria-label={`Scroll ${title} right`}
              className="h-8 w-8 rounded-full border border-white/[0.08] bg-[#181B24] flex items-center justify-center text-[#A1A1AA] hover:text-white hover:bg-[#20232D] disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        }
      />

      <div
        ref={scrollerRef}
        onScroll={updateScrollButtons}
        className="mb-scroller flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory"
      >
        {children}
      </div>
    </section>
  );
};
