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
  const [activeDot, setActiveDot] = useState(0);
  const childItems = React.Children.toArray(children);
  const dotCount = Math.min(4, childItems.length);

  const updateScrollButtons = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollPrev(el.scrollLeft > 4);
    setCanScrollNext(maxScrollLeft - el.scrollLeft > 4);
    const items = Array.from(el.children) as HTMLElement[];
    if (items.length > 1) {
      let nearestIndex = 0;
      let nearestDistance = Number.POSITIVE_INFINITY;
      items.slice(0, dotCount).forEach((item, index) => {
        const distance = Math.abs(item.offsetLeft - el.scrollLeft);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestIndex = index;
        }
      });
      setActiveDot(nearestIndex);
    }
  }, [dotCount]);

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

  const scrollToDot = (index: number) => {
    const el = scrollerRef.current;
    const item = el?.children[index] as HTMLElement | undefined;
    if (!el || !item) return;
    el.scrollTo({
      left: Math.max(0, item.offsetLeft - el.offsetLeft),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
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

      {dotCount > 1 && (
        <div className="flex items-center justify-center gap-1.5 pt-1" aria-label={`${title} carousel pages`}>
          {Array.from({ length: dotCount }, (_, index) => (
            <button
              key={index}
              type="button"
              onClick={() => scrollToDot(index)}
              aria-label={`Show ${title} item ${index + 1}`}
              aria-current={activeDot === index ? 'true' : undefined}
              className={`h-1.5 rounded-full transition-all ${
                activeDot === index
                  ? 'w-5 bg-[var(--mb-accent-primary)]'
                  : 'w-1.5 bg-[var(--mb-border-strong)] hover:bg-[var(--mb-text-muted)]'
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
};
