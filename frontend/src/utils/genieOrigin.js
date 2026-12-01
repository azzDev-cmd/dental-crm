/**
 * Extract viewport bounding box from a React/DOM event, DOM element, or plain rect.
 * Returns null when no valid rect is available so modals gracefully fall back.
 */
export function getTriggerRect(source) {
  if (!source) return null;

  let rect = null;
  if (typeof source.getBoundingClientRect === 'function') {
    rect = source.getBoundingClientRect();
  } else if (source.currentTarget && typeof source.currentTarget.getBoundingClientRect === 'function') {
    rect = source.currentTarget.getBoundingClientRect();
  } else if (
    typeof source.left === 'number'
    && typeof source.top === 'number'
    && typeof source.width === 'number'
    && typeof source.height === 'number'
  ) {
    rect = source;
  }

  if (!rect || (rect.width === 0 && rect.height === 0)) {
    return null;
  }

  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
}
