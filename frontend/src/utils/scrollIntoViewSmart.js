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
 * Smoothly scrolls the window (or nearest modal scroll container) so an expanded
 * section, accordion, or inline editor is completely visible without clipping
 * under the sticky top header or bottom floating navigation bar.
 */
export function scrollExpandedElementIntoView(el, { behavior = 'smooth' } = {}) {
  if (!el || typeof window === 'undefined') return;
  const rect = el.getBoundingClientRect();
  if (rect.height === 0 && rect.width === 0) return;

  const container = findScrollContainer(el);
  if (container) {
    const cRect = container.getBoundingClientRect();
    const topPad = 14;
    const bottomPad = 18;
    const visibleHeight = cRect.height - topPad - bottomPad;
    const relTop = rect.top - cRect.top;
    const relBottom = rect.bottom - cRect.top;

    if (rect.height >= visibleHeight || relTop < topPad) {
      container.scrollTo({
        top: Math.max(0, container.scrollTop + relTop - topPad),
        behavior,
      });
    } else if (relBottom > cRect.height - bottomPad) {
      container.scrollTo({
        top: Math.max(0, container.scrollTop + (relBottom - (cRect.height - bottomPad))),
        behavior,
      });
    }
    return;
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

  if (rect.height >= visibleHeight || rect.top < topLimit) {
    const targetTop = Math.max(0, window.scrollY + rect.top - topLimit);
    window.scrollTo({ top: targetTop, behavior });
  } else if (rect.bottom > bottomLimit) {
    const delta = rect.bottom - bottomLimit;
    window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior });
  }
}

/**
 * Schedules smart scroll passes after an expand animation starts and settles.
 * Returns a cleanup function that cancels pending timers.
 */
export function scheduleScrollExpandedIntoView(el, delays = [140, 360]) {
  if (!el || typeof window === 'undefined') return () => {};
  const timers = delays.map((ms) =>
    window.setTimeout(() => {
      scrollExpandedElementIntoView(el);
    }, ms)
  );
  return () => {
    timers.forEach((id) => window.clearTimeout(id));
  };
}
