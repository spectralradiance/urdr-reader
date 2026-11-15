import DOMPurify from 'dompurify'

// External links open in a new tab; internal ones (#id) are left to the page.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A' && /^https?:/i.test(node.getAttribute('href') ?? '')) {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noreferrer')
  }
})

/** DOMPurify with the app's link hook registered. Import it from here, not from 'dompurify'. */
export { DOMPurify }
