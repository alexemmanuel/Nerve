import React, { useEffect, useRef, useState, useCallback } from 'react';

interface ChamberedWorkflowViewportProps {
  children: React.ReactNode;
  maxHeightClass?: string;
  className?: string;
  contentKey?: string | number;
}

/**
 * Fixed-height workflow viewport featuring silent top and bottom inlet chambers.
 * As the user scrolls, overflowing upper and lower outputs tuck cleanly into the
 * recessed top/bottom edge chambers without displaying counts or causing infinite scrolling.
 */
export const ChamberedWorkflowViewport: React.FC<ChamberedWorkflowViewportProps> = ({
  children,
  maxHeightClass = 'max-h-[340px]',
  className = '',
  contentKey,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [hasTopChamber, setHasTopChamber] = useState(false);
  const [hasBottomChamber, setHasBottomChamber] = useState(false);

  const syncChambers = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const { scrollTop, clientHeight, scrollHeight } = el;
    setHasTopChamber(scrollTop > 4);
    setHasBottomChamber(scrollTop + clientHeight < scrollHeight - 4);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    const inner = innerRef.current;
    if (!el) return;
    syncChambers();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        syncChambers();
      });
      observer.observe(el);
      if (inner) observer.observe(inner);
    }
    return () => {
      observer?.disconnect();
    };
  }, [syncChambers, contentKey]);

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {/* Silent Top Inlet Chamber */}
      <button
        type="button"
        aria-label="Scroll up into upper chamber"
        tabIndex={hasTopChamber ? 0 : -1}
        onClick={() => scrollRef.current?.scrollBy({ top: -160, behavior: 'smooth' })}
        className={`absolute inset-x-0 top-0 z-10 h-4 border-b transition-opacity duration-150 cursor-pointer ${
          hasTopChamber
            ? 'opacity-100 border-[#d0d7de] dark:border-[#30363d] bg-gradient-to-b from-black/15 via-black/5 to-transparent dark:from-white/15 dark:via-white/5 dark:to-transparent shadow-[inset_0_4px_6px_rgba(0,0,0,0.12)]'
            : 'opacity-0 pointer-events-none border-transparent'
        }`}
      />

      <div
        ref={scrollRef}
        onScroll={syncChambers}
        className={`${maxHeightClass} overflow-y-auto pr-1 scroll-smooth`}
      >
        <div ref={innerRef}>{children}</div>
      </div>

      {/* Silent Bottom Inlet Chamber */}
      <button
        type="button"
        aria-label="Scroll down into lower chamber"
        tabIndex={hasBottomChamber ? 0 : -1}
        onClick={() => scrollRef.current?.scrollBy({ top: 160, behavior: 'smooth' })}
        className={`absolute inset-x-0 bottom-0 z-10 h-4 border-t transition-opacity duration-150 cursor-pointer ${
          hasBottomChamber
            ? 'opacity-100 border-[#d0d7de] dark:border-[#30363d] bg-gradient-to-t from-black/15 via-black/5 to-transparent dark:from-white/15 dark:via-white/5 dark:to-transparent shadow-[inset_0_-4px_6px_rgba(0,0,0,0.12)]'
            : 'opacity-0 pointer-events-none border-transparent'
        }`}
      />
    </div>
  );
};
