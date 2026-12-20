// Reveal only a changed view or phase. Updating elapsed time, source counts or
// form fields keeps the same DOM and does not restart its animation.
const motions = new WeakMap()
const stop = state => {
  state?.animation?.cancel()
  if (state) state.animation = null
}

export const vLearningReveal = {
  mounted(element) {
    const preference = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
    const state = { preference, animation: null, changed: null }
    state.changed = () => { if (preference.matches) stop(state) }
    preference?.addEventListener('change', state.changed)
    motions.set(element, state)
  },
  updated(element, { value, oldValue }) {
    const configured = value?.axis === 'x' && Object.hasOwn(value, 'key')
    const previousConfigured = oldValue?.axis === 'x' && Object.hasOwn(oldValue, 'key')
    if ((configured ? value.key : value) === (previousConfigured ? oldValue.key : oldValue)) return
    const state = motions.get(element)
    if (!state) return
    stop(state)
    if (state.preference?.matches || typeof element.animate !== 'function') return
    const offset = configured ? `translateX(${value.direction < 0 ? -10 : 10}px)` : 'translateY(6px)'
    const animation = element.animate([
      { opacity: .35, transform: offset },
      { opacity: 1, transform: configured ? 'translateX(0)' : 'translateY(0)' },
    ], { duration: 220, easing: 'cubic-bezier(.25, 1, .5, 1)' })
    state.animation = animation
    animation.onfinish = () => { if (state.animation === animation) state.animation = null }
  },
  beforeUnmount(element) {
    const state = motions.get(element)
    stop(state)
    state?.preference?.removeEventListener('change', state.changed)
    motions.delete(element)
  },
}
