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
 * Computes the element's final expanded height immediately on frame 1,
 * even while a CSS grid-template-rows accordion transition is still starting.
 */
function getExpandedHeight(el) {
  const rect = el.getBoundingClientRect();
  const accordionBody = el.querySelector?.('.profile-accordion-body');
  if (accordionBody) {
    const triggerBtn = el.firstElementChild;
    const headerH = triggerBtn ? triggerBtn.getBoundingClientRect().height : 64;
    return Math.max(rect.height, headerH + accordionBody.scrollHeight);
  }
  return Math.max(rect.height, el.scrollHeight || 0);
}

/**
 * Smoothly scrolls the window (or nearest modal scroll container) so an expanded
 * section, accordion, or inline editor is completely visible without clipping
 * under the sticky top header or bottom floating navigation bar.
 */
export function scrollExpandedElementIntoView(el, { behavior = 'smooth' } = {}) {
  if (!el || typeof window === 'undefined') return;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0) return;

  const finalHeight = getExpandedHeight(el);
  if (finalHeight === 0) return;
  const finalBottom = rect.top + finalHeight;

  const container = findScrollContainer(el);
  if (container) {
    const cRect = container.getBoundingClientRect();
    const topPad = 14;
    const bottomPad = 18;
    const visibleHeight = cRect.height - topPad - bottomPad;
    const relTop = rect.top - cRect.top;
    const relBottom = finalBottom - cRect.top;

    if (finalHeight >= visibleHeight || relTop < topPad) {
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

  if (finalHeight >= visibleHeight || rect.top < topLimit) {
    const targetTop = Math.max(0, window.scrollY + rect.top - topLimit);
    window.scrollTo({ top: targetTop, behavior });
  } else if (finalBottom > bottomLimit) {
    const delta = finalBottom - bottomLimit;
    window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior });
  }
}

/**
 * Starts a single uninterrupted smooth scroll immediately on the next animation frame
 * (0ms wait) using the element's exact final expanded height.
 */
export function scheduleScrollExpandedIntoView(el) {
  if (!el || typeof window === 'undefined') return () => {};
  const rafId = window.requestAnimationFrame(() => {
    scrollExpandedElementIntoView(el, { behavior: 'smooth' });
  });
  return () => {
    window.cancelAnimationFrame(rafId);
  };
}
