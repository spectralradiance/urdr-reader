/** Whether a key pressed there is writing, and not for the page to act on. */
export const isTyping = (target: EventTarget | null) =>
  target instanceof Element && target.closest('input, select, textarea, [contenteditable]') !== null
