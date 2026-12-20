// Accent derivation for user-selected theme colours.
// One colour becomes a light and a dark token set. Every foreground and
// background pair is checked against WCAG contrast instead of assuming white
// text, so bright accents such as amber or lime get a dark label.
// Pure functions only: no Vue, Pinia or DOM dependencies.

export const ACCENT_STYLE_ID = 'reviva-accent'

const DEFAULT_ACCENT = '#4a6cff'
const WHITE = '#ffffff'
const LABEL_CONTRAST = 4.6
const MODE_LIGHTNESS = Object.freeze({ light: [0.25, 0.82], dark: [0.5, 0.86] })
const DEFAULT_SURFACES = Object.freeze({
  light: Object.freeze({ page: '#f8f7f6', side: '#f1f0ef', panel: '#ffffff' }),
  dark: Object.freeze({ page: '#0e0e12', side: '#171720', panel: '#252530' }),
})
const SOFT_ALPHA = Object.freeze({
  light: Object.freeze({ soft: 0.1, strong: 0.16, border: 0.38 }),
  dark: Object.freeze({ soft: 0.14, strong: 0.22, border: 0.45 }),
})
const TINT_AMOUNT = Object.freeze({
  light: Object.freeze({ 50: 0.93, 100: 0.85, 200: 0.7, 300: 0.45 }),
  dark: Object.freeze({ 50: 0.86, 100: 0.76, 200: 0.6, 300: 0.35 }),
})
const SCALE_STEPS = Object.freeze([50, 100, 200, 300, 400, 500, 600])

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const toLinear = channel => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
const toGamma = channel => (channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055)

export function normalizeHex(value) {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String(value || '').trim())
  if (!match) return null
  let digits = match[1].toLowerCase()
  if (digits.length === 3) digits = [...digits].map(digit => digit + digit).join('')
  return `#${digits.slice(0, 6)}`
}

function hexToChannels(hex) {
  const digits = hex.slice(1)
  return [0, 2, 4].map(index => parseInt(digits.slice(index, index + 2), 16) / 255)
}

function channelsToHex(channels) {
  return '#' + channels.map(channel => Math.round(clamp(channel, 0, 1) * 255).toString(16).padStart(2, '0')).join('')
}

export function rgbTriplet(hex) {
  return hexToChannels(hex).map(channel => Math.round(channel * 255)).join(', ')
}

function toOklch(hex) {
  const [r, g, b] = hexToChannels(hex).map(toLinear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return { L, C: Math.hypot(A, B), H: Math.atan2(B, A) }
}

function oklchToChannels({ L, C, H }) {
  const A = C * Math.cos(H)
  const B = C * Math.sin(H)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(toGamma)
}

// Reduce chroma until the colour fits sRGB, keeping lightness and hue.
function fromOklch(color) {
  const inGamut = channels => channels.every(channel => channel >= -0.0005 && channel <= 1.0005)
  const direct = oklchToChannels(color)
  if (inGamut(direct)) return channelsToHex(direct)
  let low = 0
  let high = color.C
  for (let step = 0; step < 24; step++) {
    const mid = (low + high) / 2
    if (inGamut(oklchToChannels({ ...color, C: mid }))) low = mid
    else high = mid
  }
  return channelsToHex(oklchToChannels({ ...color, C: low }))
}

function luminance(hex) {
  const [r, g, b] = hexToChannels(hex).map(toLinear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(first, second) {
  const a = luminance(first)
  const b = luminance(second)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function mixSrgb(hex, target, amountOfTarget) {
  const source = hexToChannels(hex)
  const goal = hexToChannels(target)
  return channelsToHex(source.map((channel, index) => channel * (1 - amountOfTarget) + goal[index] * amountOfTarget))
}

export function compositeOver(hex, alpha, backdrop) {
  return mixSrgb(backdrop, hex, alpha)
}

function rgba(hex, alpha) {
  return `rgba(${rgbTriplet(hex)}, ${alpha})`
}

function minContrast(hex, backdrops) {
  return Math.min(...backdrops.map(backdrop => contrastRatio(hex, backdrop)))
}

// Move lightness in one direction until the colour reaches the target against every backdrop.
function shiftLightness(color, backdrops, direction, target = LABEL_CONTRAST) {
  let current = { ...color }
  let moved = 0
  while (moved < 0.6 && minContrast(fromOklch(current), backdrops) < target) {
    current = { ...current, L: clamp(current.L + direction * 0.005, 0, 1) }
    moved += 0.005
  }
  return { color: current, moved, reached: minContrast(fromOklch(current), backdrops) >= target }
}

function resolveSurfaces(mode, surfaces = {}) {
  const fallback = DEFAULT_SURFACES[mode]
  const page = normalizeHex(surfaces.page) || fallback.page
  const side = normalizeHex(surfaces.side) || (normalizeHex(surfaces.page) ? page : fallback.side)
  const panel = normalizeHex(surfaces.panel) || (normalizeHex(surfaces.page) ? page : fallback.panel)
  return { page, list: [page, side, panel] }
}

/**
 * @param {string} hex accent chosen by the user or the theme
 * @param {'light'|'dark'} mode
 * @param {{page?: string, side?: string, panel?: string}} surfaces theme surfaces the accent sits on
 */
export function deriveAccent(hex, mode = 'light', surfaces = {}) {
  const colorMode = mode === 'dark' ? 'dark' : 'light'
  const isDark = colorMode === 'dark'
  const { page, list } = resolveSurfaces(colorMode, surfaces)
  const source = toOklch(normalizeHex(hex) || DEFAULT_ACCENT)
  const [minL, maxL] = MODE_LIGHTNESS[colorMode]
  const base = { ...source, L: clamp(source.L, minL, maxL) }
  const ink = fromOklch({ L: 0.2, C: Math.min(source.C * 0.25, 0.03), H: source.H })

  // White labels stay when a small darkening is enough (indigo, rose, pink);
  // otherwise the fill keeps its colour and takes a dark label (amber, lime).
  const withWhite = shiftLightness(base, [WHITE], -1)
  const withInk = shiftLightness(base, [ink], 1)
  const useWhite = withWhite.reached && (withWhite.moved <= 0.08 || !withInk.reached || withWhite.moved <= withInk.moved)
  const fillColor = useWhite ? withWhite.color : withInk.color
  const fill = fromOklch(fillColor)
  const onAccent = useWhite ? WHITE : ink

  const towardEmphasis = isDark ? 1 : -1
  const towardLabel = useWhite ? -1 : 1
  const shade = amount => {
    const preferred = fromOklch({ ...fillColor, L: clamp(fillColor.L + towardEmphasis * amount, 0, 1) })
    if (contrastRatio(onAccent, preferred) >= 4.5) return preferred
    return fromOklch({ ...fillColor, L: clamp(fillColor.L + towardLabel * amount, 0, 1) })
  }
  const hover = shade(0.045)
  const pressed = shade(0.09)

  const textDirection = isDark ? 1 : -1
  const text = fromOklch(shiftLightness(fillColor, list, textDirection).color)
  const alpha = SOFT_ALPHA[colorMode]
  const softStrongBackdrops = list.map(surface => compositeOver(fill, alpha.strong, surface))
  const softText = fromOklch(shiftLightness(toOklch(text), softStrongBackdrops, textDirection).color)

  const tintTarget = isDark ? page : WHITE
  const scale = {
    400: isDark ? text : mixSrgb(fill, WHITE, 0.18),
    500: fill,
    600: hover,
  }
  for (const [step, amount] of Object.entries(TINT_AMOUNT[colorMode])) scale[step] = mixSrgb(fill, tintTarget, amount)

  return {
    mode: colorMode,
    fill,
    hover,
    pressed,
    onAccent,
    text,
    soft: rgba(fill, alpha.soft),
    softStrong: rgba(fill, alpha.strong),
    softBorder: rgba(fill, alpha.border),
    softText,
    ring: text,
    alpha,
    scale: Object.fromEntries(SCALE_STEPS.map(step => [step, scale[step]])),
  }
}

export function accentDeclarations(tokens) {
  return [
    ...SCALE_STEPS.flatMap(step => [
      [`--ui-brand-${step}`, tokens.scale[step]],
      [`--ui-brand-${step}-rgb`, rgbTriplet(tokens.scale[step])],
    ]),
    ['--brand', tokens.fill],
    ['--brand-hover', tokens.hover],
    ['--brand-rgb', rgbTriplet(tokens.fill)],
    ['--ui-accent', tokens.fill],
    ['--ui-accent-hover', tokens.hover],
    ['--ui-accent-pressed', tokens.pressed],
    ['--ui-on-accent', tokens.onAccent],
    ['--ui-on-accent-rgb', rgbTriplet(tokens.onAccent)],
    ['--ui-accent-text', tokens.text],
    ['--ui-accent-soft', tokens.soft],
    ['--ui-accent-soft-strong', tokens.softStrong],
    ['--ui-accent-soft-border', tokens.softBorder],
    ['--ui-accent-soft-text', tokens.softText],
    ['--ui-focus-ring', tokens.ring],
  ]
}

// The override is !important so it wins over theme files and wrappers that
// re-apply `.theme-<id>.theme-<mode>`, as the previous inline styles did.
// Custom CSS loads after this stylesheet, so its own !important declarations still win.
export function buildAccentCss(hex, surfacesByMode = {}) {
  return ['light', 'dark'].map(mode => {
    const declarations = accentDeclarations(deriveAccent(hex, mode, surfacesByMode[mode]))
    return `.theme-${mode} {\n${declarations.map(([name, value]) => `  ${name}: ${value} !important;`).join('\n')}\n}`
  }).join('\n\n')
}
