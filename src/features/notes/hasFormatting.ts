/** Whether some Markdown may be drawn as anything but its own words. */
export const hasFormatting = (text: string) =>
  /[*_`~[\]|<\\]|https?:|^ {4}|^\t|^\s*(#{1,6}\s|>|[-+]\s|\d+[.)]\s|={3,}\s*$|-{3,}\s*$)/m.test(
    text,
  )
