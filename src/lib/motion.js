import { useEffect } from 'react'

// Section boxes glide up into place as they scroll into view, settle just under the sticky header
// (CSS scroll snap) and fade back once they have mostly slid behind it. Same motion as the PPA risk engine.
export function useSectionMotion(page) {
  useEffect(() => {
    const root = document.documentElement
    const boxes = () => [...document.querySelectorAll('.page .card')].filter((c) => !c.parentElement.closest('.card'))
    const header = () => {
      const bar = document.querySelector('.inputs')
      const steps = document.querySelector('.steps')?.offsetHeight ?? 0
      return steps + (bar && getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0)
    }

    let raf = 0
    const markPast = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const H = header()
        root.style.scrollPaddingTop = `${H + 16}px`
        for (const c of boxes()) {
          // Boxes with controls never fade: they stay fully readable while in use.
          if (c.querySelector('input, select, .seg')) { c.classList.remove('past'); continue }
          const r = c.getBoundingClientRect()
          c.classList.toggle('past', H - r.top > Math.min(r.height * 0.4, 220))
        }
      })
    }

    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) }
    }), { rootMargin: '0px 0px -6% 0px', threshold: 0.04 })
    boxes().forEach((c) => { c.classList.add('reveal'); io.observe(c) })
    markPast()

    addEventListener('scroll', markPast, { passive: true })
    addEventListener('resize', markPast)
    return () => {
      cancelAnimationFrame(raf); io.disconnect()
      removeEventListener('scroll', markPast); removeEventListener('resize', markPast)
    }
  }, [page])
}
