/** True on Apple keyboards, where a shortcut is written ⌘K instead of Ctrl K. */
export const isApple = () =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
