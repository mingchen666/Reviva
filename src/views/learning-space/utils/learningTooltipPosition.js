let nextLearningTooltipId = 0

export function createLearningTooltipId() {
  nextLearningTooltipId += 1
  return `learning-space-tooltip-${nextLearningTooltipId}`
}

export function positionLearningTooltip(trigger, tooltip, viewport, preferredSide = 'top') {
  const gap = 8
  const margin = 12
  const aboveFits = trigger.top - gap - tooltip.height >= margin
  const belowFits = trigger.bottom + gap + tooltip.height <= viewport.height - margin
  const preferredFits = preferredSide === 'bottom' ? belowFits : aboveFits
  const alternateFits = preferredSide === 'bottom' ? aboveFits : belowFits
  const placement = preferredFits ? preferredSide : alternateFits ? (preferredSide === 'bottom' ? 'top' : 'bottom') : preferredSide
  const preferredTop = placement === 'bottom'
    ? trigger.bottom + gap
    : trigger.top - tooltip.height - gap
  const maxTop = Math.max(margin, viewport.height - tooltip.height - margin)
  const center = trigger.left + trigger.width / 2
  const halfWidth = Math.min(tooltip.width / 2, Math.max(0, viewport.width / 2 - margin))

  return {
    left: `${Math.max(margin + halfWidth, Math.min(center, viewport.width - margin - halfWidth))}px`,
    top: `${Math.max(margin, Math.min(preferredTop, maxTop))}px`,
    placement,
  }
}
