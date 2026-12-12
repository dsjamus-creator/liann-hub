// After a re-render, put the element matching `selector` back where it was on screen, so deciding on a
// clip does not throw the reader back to the top of a long list.
export function keepInView(selector) {
 const find = () => document.querySelector(selector)
 const before = find()?.getBoundingClientRect().top
 return () => {
  const el = find(); if (!el || before == null) return
  const delta = el.getBoundingClientRect().top - before; if (!delta) return
  let s = el.parentElement
  while (s && !(s.scrollHeight > s.clientHeight && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement
  ;(s || document.scrollingElement || document.documentElement).scrollTop += delta
 }
}
