// Pure helpers and shared data model. Everything here is free of React, jsPDF,
// and DOM dependencies so it can be imported by App.tsx, the PDF module, and tests.

// ---------------------------------------------------------------------------
// Booth configuration constants and derived types
// ---------------------------------------------------------------------------

export const BOOTH_TYPES = ['Inline', 'Corner', 'Peninsula', 'End Cap', 'Island'] as const
export type BoothType = (typeof BOOTH_TYPES)[number]

export const FLOORING_OPTIONS = [
  'Choose Flooring',
  'Flooring Ordered',
  'No Flooring Ordered',
  'Unknown / Not Provided',
] as const
export type FlooringValue = (typeof FLOORING_OPTIONS)[number]
export const DEFAULT_FLOORING: FlooringValue = 'Choose Flooring'

// ---------------------------------------------------------------------------
// General-purpose math utility
// ---------------------------------------------------------------------------

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

// ---------------------------------------------------------------------------
// Marker types
// ---------------------------------------------------------------------------

export type MarkerType =
  | '120v'
  | '208v_single_phase'
  | '208v_three_phase'
  | '480v_three_phase'
  | 'wifi'
  | 'hanging_sign'
  | 'custom_drop'

export type ElectricalMarkerType = Exclude<MarkerType, 'wifi' | 'hanging_sign' | 'custom_drop'>

export type AmpValue = '5A' | '10A' | '20A' | '30A' | '60A' | '100A' | '200A' | '400A' | ''

// Placement snap interval in feet (0.5 ft). Shared by grid coordinate rounding,
// MeasurementGuides threshold, and any other placement logic.
export const SNAP_FEET = 0.5

// Amp options per electrical drop type. Used by amp helpers and the UI.
export const ampOptionsByType: Record<ElectricalMarkerType, AmpValue[]> = {
  '120v': ['5A', '10A', '20A'],
  '208v_single_phase': ['30A', '60A'],
  '208v_three_phase': ['20A', '30A', '60A', '100A', '200A', '400A'],
  '480v_three_phase': ['30A', '60A', '100A', '200A', '400A'],
}

export function getAmpOptions(type: MarkerType): AmpValue[] {
  return isElectrical(type) ? ampOptionsByType[type] : []
}

export function getDefaultAmp(type: MarkerType): AmpValue | undefined {
  return type === '120v' ? '10A' : getAmpOptions(type)[0]
}

export function getValidAmp(type: MarkerType, amps: unknown): AmpValue | undefined {
  const options = getAmpOptions(type)
  return options.includes(amps as AmpValue) ? (amps as AmpValue) : getDefaultAmp(type)
}

export type HangingSignPower = {
  required: boolean
  type: ElectricalMarkerType
  amps?: AmpValue
  quantity: number
  notes: string
}

export const defaultHangingSignPower: Readonly<HangingSignPower> = {
  required: false,
  type: '120v',
  amps: getDefaultAmp('120v'),
  quantity: 1,
  notes: '',
}

export const customMarkerSwatches = [
  { id: 'slate', label: 'Slate', hex: '#52525b', ink: undefined },
  { id: 'gold', label: 'Gold', hex: '#eac426', ink: '#594300' },
  { id: 'mint', label: 'Mint', hex: '#70ddb5', ink: '#154f3b' },
  { id: 'lilac', label: 'Lilac', hex: '#d59df0', ink: '#502363' },
] as const

export type CustomMarkerColor = (typeof customMarkerSwatches)[number]['id']
export const DEFAULT_CUSTOM_MARKER_COLOR = customMarkerSwatches[0].id

export function getCustomMarkerSwatch(color: unknown) {
  return customMarkerSwatches.find(({ id }) => id === color) ?? customMarkerSwatches[0]
}

export type UtilityMarker = {
  id: string
  label: string
  type: MarkerType
  x: number
  y: number
  amps?: AmpValue
  internetType?: 'WiFi' | 'Hardline'
  speed?: string
  is24Hour?: boolean
  addPowerStrip?: boolean
  hangingSignHeight?: string
  isRotating?: boolean
  hangingSignPower?: HangingSignPower
  name?: string
  customColor?: CustomMarkerColor
  quantity?: number
  notes?: string
}

export type CordType = 'extension' | 'ethernet'

export type UtilityLine = {
  cordType?: CordType // absent in legacy plans means Extension Cord
  id: string
  fromMarkerId?: string   // set when line starts from a marker/drop
  fromLineId?: string     // set when line starts from another line's endpoint
  toX: number
  toY: number
  label?: string
  notes?: string
  addPowerStrip?: boolean
}

// Structural sub-types used by helpers that only need a subset of fields.
// The full UtilityMarker / UtilityLine types are structurally compatible,
// but keeping narrower parameter types lets tests pass minimal fixtures.
interface MarkerLike { id: string; type: MarkerType }
interface LineLike { cordType?: CordType; id: string; fromMarkerId?: string; fromLineId?: string }

// ---------------------------------------------------------------------------
// Marker metadata
// ---------------------------------------------------------------------------

export const markerOptions: Array<{
  type: MarkerType
  label: string
  short: string
}> = [
  { type: '120v', label: '120 Volt Single Phase', short: '120V' },
  { type: '208v_single_phase', label: '208 Volt Single Phase', short: '208 1P' },
  { type: '208v_three_phase', label: '208 Volt Three Phase', short: '208 3P' },
  { type: '480v_three_phase', label: '480 Volt Three Phase', short: '480 3P' },
  { type: 'wifi', label: 'Internet', short: 'Internet' },
  { type: 'hanging_sign', label: 'Hanging Sign', short: 'Sign' },
  { type: 'custom_drop', label: 'Custom Marker', short: 'Custom' },
]

export const markerColors: Record<MarkerType, string> = {
  '120v': '#2563eb',
  '208v_single_phase': '#7c3aed',
  '208v_three_phase': '#f97316',
  '480v_three_phase': '#be123c',
  wifi: '#2563eb',
  hanging_sign: '#0891b2',
  custom_drop: customMarkerSwatches[0].hex,
}

// Placed-marker colors depend on saved settings. Keep the base palette above
// unchanged for toolbar/panel icons and cords.
export function getMarkerColor(marker: Pick<UtilityMarker, 'type' | 'amps' | 'internetType' | 'customColor'>): string {
  if (marker.type === 'custom_drop') return getCustomMarkerSwatch(marker.customColor).hex
  if (marker.type === '120v') {
    const amps = getValidAmp(marker.type, marker.amps)
    if (amps === '5A') return '#795400'
    if (amps === '10A') return '#15803d'
  }
  if (marker.type === 'wifi') {
    return '#db2777'
  }
  return markerColors[marker.type]
}

export function getMarkerInk(marker: Pick<UtilityMarker, 'type' | 'customColor'>) {
  return marker.type === 'custom_drop' ? getCustomMarkerSwatch(marker.customColor).ink : undefined
}

// ---------------------------------------------------------------------------
// Pure formatting helpers
// ---------------------------------------------------------------------------

export function formatFeet(value: number) {
  return Number.isInteger(value) ? `${value}` : value.toFixed(1)
}

export function formatAmps(amps: string | undefined): string {
  return amps ? amps.replace(/A$/, 'AMP') : '-'
}

export function markerDisplay(type: MarkerType) {
  return markerOptions.find((option) => option.type === type) ?? markerOptions[0]
}

export function getMarkerName(marker: Pick<UtilityMarker, 'type' | 'name'>): string {
  return (marker.type === 'custom_drop' && marker.name?.trim()) || markerDisplay(marker.type).label
}

export function supportsMarkerQuantity(type: MarkerType): boolean {
  return isElectrical(type) || type === 'wifi'
}

export function isValidQuantity(quantity: unknown): quantity is number {
  return typeof quantity === 'number' && Number.isSafeInteger(quantity) && quantity >= 1
}

export function getMarkerQuantity(marker: { type: MarkerType; quantity?: unknown }): number {
  return supportsMarkerQuantity(marker.type) && isValidQuantity(marker.quantity) ? marker.quantity : 1
}

export function getServiceLabel(marker: Pick<UtilityMarker, 'type' | 'amps' | 'internetType'>): string | undefined {
  if (!supportsMarkerQuantity(marker.type)) return undefined
  switch (marker.type) {
    case '120v': return `120V / ${getValidAmp(marker.type, marker.amps)}`
    case 'wifi': return `Internet / ${marker.internetType || 'WiFi'}`
    default: return `${markerDisplay(marker.type).label} / ${getValidAmp(marker.type, marker.amps)}`
  }
}

export function summarizeServices(markers: UtilityMarker[]) {
  const counts = new Map<string, bigint>()
  let total = 0n
  for (const marker of markers) {
    const power = marker.type === 'hanging_sign' && marker.hangingSignPower?.required ? marker.hangingSignPower : undefined
    const service = power ?? marker
    const label = getServiceLabel(service)
    if (!label) continue
    const quantity = BigInt(getMarkerQuantity(service))
    counts.set(label, (counts.get(label) ?? 0n) + quantity)
    total += quantity
  }
  return { counts, total }
}

// ---------------------------------------------------------------------------
// Line / extension cord helpers
// ---------------------------------------------------------------------------

export function getCordType(line: { cordType?: CordType }): CordType {
  return line.cordType === 'ethernet' ? 'ethernet' : 'extension'
}

export function getCordName(line: { cordType?: CordType }): string {
  return getCordType(line) === 'ethernet' ? 'Ethernet Cord' : 'Extension Cord'
}

export function canStartCordFromMarker(cordType: CordType, type: MarkerType): boolean {
  return cordType === 'ethernet' ? type === 'wifi' : isElectrical(type)
}

// Returns which booth edge is nearest to (x, y) and the distance to it.
// Used by both the canvas measurement guides and the PDF grid dashed lines so
// they always report the same nearest edges and distances.
export function getEdgeDistances(x: number, y: number, booth: { width: number; depth: number }) {
  const rightDistance = booth.width - x
  const backDistance = booth.depth - y
  const horizontalSide: 'left' | 'right' = x <= rightDistance ? 'left' : 'right'
  const verticalSide: 'front' | 'back' = y <= backDistance ? 'front' : 'back'
  return {
    horizontalSide,
    verticalSide,
    horizontalDistance: horizontalSide === 'left' ? x : rightDistance,
    verticalDistance: verticalSide === 'front' ? y : backDistance,
  }
}

export function getLineLabel(line: UtilityLine, index: number) {
  return line.label?.trim() || `L${index + 1}`
}

export function lineLocation(line: UtilityLine) {
  return `${formatFeet(line.toX)}ft from left, ${formatFeet(line.toY)}ft from front`
}

export function getLineStartCoords(
  line: UtilityLine,
  markers: UtilityMarker[],
  lines: UtilityLine[],
): { x: number; y: number } | null {
  if (line.fromMarkerId) {
    const marker = markers.find((m) => m.id === line.fromMarkerId)
    return marker ? { x: marker.x, y: marker.y } : null
  }
  if (line.fromLineId) {
    const source = lines.find((l) => l.id === line.fromLineId)
    return source ? { x: source.toX, y: source.toY } : null
  }
  return null
}

export function lineLengthFt(
  line: UtilityLine,
  markers: UtilityMarker[],
  lines: UtilityLine[],
): number | null {
  const start = getLineStartCoords(line, markers, lines)
  if (!start) return null
  const dx = line.toX - start.x
  const dy = line.toY - start.y
  return Math.sqrt(dx * dx + dy * dy)
}

// ---------------------------------------------------------------------------
// Marker type helpers
// ---------------------------------------------------------------------------

export function isElectrical(type: MarkerType): type is ElectricalMarkerType {
  return (
    type === '120v' ||
    type === '208v_single_phase' ||
    type === '208v_three_phase' ||
    type === '480v_three_phase'
  )
}

function shouldNumberMarkerShape(type: MarkerType): boolean {
  return isElectrical(type) || type === 'hanging_sign' || type === 'custom_drop'
}

export function getMarkerShapeNumber(
  marker: MarkerLike,
  markers: MarkerLike[],
): number | undefined {
  if (!shouldNumberMarkerShape(marker.type)) {
    return undefined
  }
  // Number within the same PDF/details category so the on-screen shape number
  // matches the marker ID used on the PDF grid and in the detail tables.
  // Electrical drops share one category; sign/custom are each their own type.
  const sameCategory = markers.filter((candidate) =>
    isElectrical(marker.type) ? isElectrical(candidate.type) : candidate.type === marker.type,
  )
  return sameCategory.findIndex((candidate) => candidate.id === marker.id) + 1
}

// ---------------------------------------------------------------------------
// Cascade deletion
// ---------------------------------------------------------------------------

// Given a set of extension cords being removed, expand it to include every cord
// that descends from them (cords whose fromLineId chains back to a removed cord),
// so deleting a source removes the whole branch instead of leaving orphan endpoints.
export function collectLineSubtree(
  lines: LineLike[],
  rootLineIds: Iterable<string>,
): Set<string> {
  const removed = new Set<string>(rootLineIds)
  let changed = true
  while (changed) {
    changed = false
    for (const line of lines) {
      if (!removed.has(line.id) && line.fromLineId && removed.has(line.fromLineId)) {
        removed.add(line.id)
        changed = true
      }
    }
  }
  return removed
}

// ---------------------------------------------------------------------------
// PDF page selection (testable proxy for getPdfCategories filter logic)
// ---------------------------------------------------------------------------

// Returns the title of each PDF category page that would be generated for the
// given markers/lines. Mirrors the filter condition in getPdfCategories without
// requiring jsPDF types, so this logic can be exercised in pure-function tests.
export function getActivePdfCategoryTitles(
  markers: MarkerLike[],
  lines: LineLike[],
): string[] {
  const titles: string[] = []
  if (markers.some((m) => isElectrical(m.type)) || lines.some((line) => getCordType(line) === 'extension')) {
    titles.push('Electrical + Extension Cords')
  }
  if (markers.some((m) => m.type === 'wifi') || lines.some((line) => getCordType(line) === 'ethernet')) titles.push('Internet')
  if (markers.some((m) => m.type === 'hanging_sign')) titles.push('Hanging Sign')
  if (markers.some((m) => m.type === 'custom_drop')) titles.push('Custom Marker')
  return titles
}

// ---------------------------------------------------------------------------
// Persistence / migration
// ---------------------------------------------------------------------------

// Maps legacy saved marker types to current types.
// Returns null if the result is not a recognised MarkerType.
export function migrateMarkerType(legacyType: string): MarkerType | null {
  const mapped =
    legacyType === 'main_drop' || legacyType === '120v_5a' ? '120v'
    : legacyType === 'custom_marker' ? 'custom_drop'
    : legacyType
  return markerOptions.find(({ type }) => type === mapped)?.type ?? null
}
