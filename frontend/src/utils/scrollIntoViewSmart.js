/**
 * Finds the nearest vertically scrollable ancestor (e.g. inside a Modal),
 * or returns null when the document window is the scroll container.
 */
function findScrollContainer(el) {
  let node = el?.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 4) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

/**
 * Estimates the final expanded height of an element even on frame 1 of a CSS
 * grid-template-rows (0fr -> 1fr) animation, so scrolling starts immediately
 * instead of waiting until the animating bottom edge crosses the viewport.
 */
function getProjectedHeight(el, currentRectHeight) {
  let extra = 0;
  const expandingInners = el.querySelectorAll(
    '.profile-accordion-open > *, .payment-history-collapse > *'
  );
  for (const inner of expandingInners) {
    const diff = inner.scrollHeight - inner.clientHeight;
    if (diff > 1) {
      extra += diff;
    }
  }
  return currentRectHeight + extra;
}

/**
 * Computes the desired scrollTop for the window or nearest scroll container
 * so the element is fully visible between the sticky header and bottom nav bar.
 */
function computeTargetScrollTop(el, container) {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;

  const projectedHeight = getProjectedHeight(el, rect.height);
  const projectedBottom = rect.top + projectedHeight;

  if (container) {
    const cRect = container.getBoundingClientRect();
    const topPad = 14;
    const bottomPad = 18;
    const visibleHeight = cRect.height - topPad - bottomPad;
    const relTop = rect.top - cRect.top;
    const relBottom = projectedBottom - cRect.top;

    if (projectedHeight >= visibleHeight || relTop < topPad) {
      return Math.max(0, container.scrollTop + relTop - topPad);
    }
    if (relBottom > cRect.height - bottomPad) {
      return Math.max(0, container.scrollTop + (relBottom - (cRect.height - bottomPad)));
    }
    return null;
  }

  const headerEl = document.querySelector('.app-header');
  const bottomNavEl = document.querySelector('.app-bottom-nav');
  const headerBottom = headerEl ? headerEl.getBoundingClientRect().bottom : 64;
  const bottomNavTop =
    bottomNavEl && !document.documentElement.classList.contains('keyboard-open')
      ? bottomNavEl.getBoundingClientRect().top
      : window.innerHeight;

  const topLimit = headerBottom + 12;
  const bottomLimit = Math.min(window.innerHeight, bottomNavTop) - 14;
  const visibleHeight = Math.max(120, bottomLimit - topLimit);

  if (projectedHeight >= visibleHeight || rect.top < topLimit) {
    return Math.max(0, window.scrollY + rect.top - topLimit);
  }
  if (projectedBottom > bottomLimit) {
    return Math.max(0, window.scrollY + (projectedBottom - bottomLimit));
  }
  return null;
}

/**
 * Continuously glides scroll position at 60fps alongside a CSS expand transition:
 * - Starts immediately on frame 1 (0ms wait)
 * - Tracks the growing document height smoothly without clamping or stop-start
 * - Cancels immediately if the user starts manually scrolling/touching
 */
export function scheduleScrollExpandedIntoView(el, durationMs = 460) {
  if (!el || typeof window === 'undefined') return () => {};

  const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const container = findScrollContainer(el);

  if (prefersReducedMotion) {
    const rafId = window.requestAnimationFrame(() => {
      const target = computeTargetScrollTop(el, container);
      if (target === null) return;
      if (container) container.scrollTop = target;
      else window.scrollTo(0, target);
    });
    return () => window.cancelAnimationFrame(rafId);
  }

  let rafId = 0;
  let cancelled = false;
  const startTime = performance.now();

  const stop = () => {
    cancelled = true;
    window.cancelAnimationFrame(rafId);
    window.removeEventListener('touchstart', stop);
    window.removeEventListener('wheel', stop);
  };

  window.addEventListener('touchstart', stop, { passive: true });
  window.addEventListener('wheel', stop, { passive: true });

  const step = (now) => {
    if (cancelled) return;
    const elapsed = now - startTime;

    const target = computeTargetScrollTop(el, container);
    if (target !== null) {
      const current = container ? container.scrollTop : window.scrollY;
      const diff = target - current;
      if (Math.abs(diff) > 0.5) {
        const next = elapsed >= durationMs - 20 ? target : current + diff * 0.28;
        if (container) {
          container.scrollTo({ top: next, behavior: 'instant' });
        } else {
          window.scrollTo({ top: next, behavior: 'instant' });
        }
      }
    }

    if (elapsed < durationMs) {
      rafId = window.requestAnimationFrame(step);
    } else {
      stop();
    }
  };

  rafId = window.requestAnimationFrame(step);
  return stop;
}
