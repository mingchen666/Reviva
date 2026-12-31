export const DEFAULT_LOGO_VARIANT = 'classic-ink'

export const LOGO_VARIANTS = Object.freeze([
  {
    id: 'classic-ink',
    nameKey: 'classicInk',
    markStyle: 'solid',
    light: { background: '#F7F7F5', primary: '#161616', accent: '#161616' },
    dark: { background: '#0E0E12', primary: '#F4F4F2', accent: '#F4F4F2' },
  },
  {
    id: 'indigo-sky',
    nameKey: 'indigoSky',
    markStyle: 'roundedFrame',
    light: { background: '#F6F8FF', primary: '#4A6CFF', accent: '#0EA5E9' },
    dark: { background: '#0E1224', primary: '#8DA2FF', accent: '#38BDF8' },
  },
  {
    id: 'pine-mint',
    nameKey: 'pineMint',
    markStyle: 'mintSplit',
    light: { background: '#F3FBF7', primary: '#0F766E', accent: '#10B981' },
    dark: { background: '#0E1B18', primary: '#34D399', accent: '#5EEAD4' },
  },
  {
    id: 'violet-blue',
    nameKey: 'violetBlue',
    markStyle: 'wideGap',
    light: { background: '#FAF8FF', primary: '#6D28D9', accent: '#4F46E5' },
    dark: { background: '#151022', primary: '#A78BFA', accent: '#818CF8' },
  },
  {
    id: 'amber-brown',
    nameKey: 'amberBrown',
    markStyle: 'chamferFrame',
    light: { background: '#FFF9EF', primary: '#B45309', accent: '#D97706' },
    dark: { background: '#1D140B', primary: '#FBBF24', accent: '#FDBA8C' },
  },
  {
    id: 'navy-ice',
    nameKey: 'navyIce',
    markStyle: 'staggered',
    light: { background: '#F2F7FB', primary: '#164E63', accent: '#38BDF8' },
    dark: { background: '#0B1720', primary: '#67E8F9', accent: '#60A5FA' },
  },
  {
    id: 'vermilion-coral',
    nameKey: 'vermilionCoral',
    markStyle: 'cornerTabs',
    light: { background: '#FFF6F2', primary: '#C2413B', accent: '#F97360' },
    dark: { background: '#211313', primary: '#FB7185', accent: '#FDBA8C' },
  },
  {
    id: 'rose-lilac',
    nameKey: 'roseLilac',
    markStyle: 'roseFrame',
    light: { background: '#FFF7FA', primary: '#B93B6C', accent: '#7C4DCA' },
    dark: { background: '#1C1420', primary: '#E995B8', accent: '#C1A2F3' },
  },
])

const LOGO_VARIANT_IDS = new Set(LOGO_VARIANTS.map(variant => variant.id))

export function isLogoVariant(value) {
  return typeof value === 'string' && LOGO_VARIANT_IDS.has(value)
}

export function resolveLogoVariant(value) {
  return isLogoVariant(value) ? value : DEFAULT_LOGO_VARIANT
}

export function getLogoAssetPath(variant, display = 'full', mode = 'light') {
  const logoVariant = resolveLogoVariant(variant)
  const resolvedDisplay = display === 'mark' ? 'mark' : 'full'
  const resolvedMode = mode === 'dark' ? 'dark' : 'light'
  return `./branding/${logoVariant}/${resolvedDisplay}-${resolvedMode}.svg`
}
