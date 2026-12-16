import {
  type MarkerType, type UtilityMarker, type UtilityLine, type BoothType, type FlooringValue, type HangingSignPower,
  BOOTH_TYPES, FLOORING_OPTIONS, DEFAULT_FLOORING, clamp, isElectrical,
  markerOptions, migrateMarkerType, getValidAmp, getCordType, canStartCordFromMarker,
  collectLineSubtree, getMarkerQuantity, defaultHangingSignPower, getCustomMarkerSwatch,
} from './plannerUtils'

const DEFAULT_TOOL: MarkerType = '120v'
const DEFAULT_RENDER_OPACITY = 0.32

// Map flooring values saved before the option list was renamed onto the current options.
const LEGACY_FLOORING_MAP: Record<string, FlooringValue> = {
  Carpeted: 'Flooring Ordered',
  'Not Carpeted': 'No Flooring Ordered',
  'Unknown / Not Provided': 'Unknown / Not Provided',
}

function sanitizeFlooring(value: unknown): FlooringValue {
  if (FLOORING_OPTIONS.includes(value as FlooringValue)) {
    return value as FlooringValue
  }
  if (typeof value === 'string' && Object.hasOwn(LEGACY_FLOORING_MAP, value)) {
    return LEGACY_FLOORING_MAP[value]
  }
  return DEFAULT_FLOORING
}

export type BoothDetails = {
  name: string
  companyName: string
  email: string
  phone: string
  boothNumber: string
  showName: string
  showDate: string
  showLocation: string
  width: number
  depth: number
  boothType: BoothType
  flooring: FlooringValue
  sideLabels: {
    front: string
    back: string
    left: string
    right: string
  }
}

export type PlannerState = {
  booth: BoothDetails
  markers: UtilityMarker[]
  lines: UtilityLine[]
  selectedTool: MarkerType
  renderImage?: RenderImage
  hasCompletedSetup: boolean
}

type RenderImage = {
  dataUrl: string
  fileName: string
  opacity: number
  width: number
  height: number
  wasCropped: boolean
}

const defaultBooth: BoothDetails = {
  name: '',
  companyName: '',
  email: '',
  phone: '',
  boothNumber: '',
  showName: '',
  showDate: '',
  showLocation: '',
  width: 20,
  depth: 20,
  boothType: 'Inline',
  flooring: DEFAULT_FLOORING,
  sideLabels: {
    front: '',
    back: '',
    left: '',
    right: '',
  },
}

export const defaultState: PlannerState = {
  booth: defaultBooth,
  markers: [],
  lines: [],
  selectedTool: DEFAULT_TOOL,
  hasCompletedSetup: false,
}

export function getMarkerLabel(type: MarkerType, markers: UtilityMarker[]): string {
  const prefix = type === 'wifi' ? 'W' : type === 'hanging_sign' ? 'S' : type === 'custom_drop' ? 'C' : 'E'
  const count = markers.filter((marker) => isElectrical(type) ? isElectrical(marker.type) : marker.type === type).length
  return `${prefix}${count + 1}`
}

export function duplicateMarker(planner: PlannerState, id: string, copyId: string): PlannerState {
  const marker = planner.markers.find((candidate) => candidate.id === id)
  if (!marker) return planner
  const copy = {
    ...marker,
    id: copyId,
    label: getMarkerLabel(marker.type, planner.markers),
    quantity: getMarkerQuantity(marker),
    ...(marker.hangingSignPower && { hangingSignPower: { ...marker.hangingSignPower } }),
    x: marker.x + 1 <= planner.booth.width ? marker.x + 1 : Math.max(0, marker.x - 1),
  }
  return { ...planner, markers: [...planner.markers, copy] }
}

export function getMarkerCordIds(lines: UtilityLine[], markerId: string): Set<string> {
  return collectLineSubtree(lines, lines.filter((line) => line.fromMarkerId === markerId).map((line) => line.id))
}

export function removeMarker(planner: PlannerState, id: string): PlannerState {
  const removedLineIds = getMarkerCordIds(planner.lines, id)
  return {
    ...planner,
    markers: planner.markers.filter((marker) => marker.id !== id),
    lines: planner.lines.filter((line) => !removedLineIds.has(line.id)),
  }
}

function sanitizeRenderImage(renderImage: unknown): RenderImage | undefined {
  if (!renderImage || typeof renderImage !== 'object') {
    return undefined
  }

  const candidate = renderImage as Partial<RenderImage>
  if (
    typeof candidate.dataUrl !== 'string' ||
    !candidate.dataUrl.startsWith('data:image/') ||
    typeof candidate.fileName !== 'string'
  ) {
    return undefined
  }

  const width = clamp(Number(candidate.width) || 1200, 1, 2400)
  const height = clamp(Number(candidate.height) || 1200, 1, 2400)

  return {
    dataUrl: candidate.dataUrl,
    fileName: candidate.fileName,
    opacity: clamp(Number(candidate.opacity) || DEFAULT_RENDER_OPACITY, 0.05, 0.6),
    width,
    height,
    wasCropped: Boolean(candidate.wasCropped),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function sanitizeHangingSignPower(value: unknown): HangingSignPower {
  if (!isRecord(value)) return { ...defaultHangingSignPower }
  const service = migrateMarkerType(text(value.type))
  const type = service && isElectrical(service) ? service : defaultHangingSignPower.type
  return {
    required: value.required === true,
    type,
    amps: getValidAmp(type, value.amps),
    quantity: getMarkerQuantity({ type, quantity: value.quantity }),
    notes: text(value.notes),
  }
}

// Shared by localStorage restore and uploaded configurations. Only known, safe
// fields reach React; older plans retain the existing type/flooring migrations.
export function sanitizePlannerState(value: unknown): PlannerState {
  if (!isRecord(value)) throw new Error('The planner must be an object.')
  const source = isRecord(value.booth) ? value.booth : {}
  const sides = isRecord(source.sideLabels) ? source.sideLabels : {}
  const booth: BoothDetails = {
    name: text(source.name), companyName: text(source.companyName),
    email: text(source.email), phone: text(source.phone),
    boothNumber: text(source.boothNumber), showName: text(source.showName),
    showDate: text(source.showDate), showLocation: text(source.showLocation),
    width: clamp(Number(source.width) || 20, 1, 100),
    depth: clamp(Number(source.depth) || 20, 1, 100),
    boothType: BOOTH_TYPES.includes(source.boothType as BoothType) ? source.boothType as BoothType : 'Inline',
    flooring: sanitizeFlooring(source.flooring),
    sideLabels: { front: text(sides.front), back: text(sides.back), left: text(sides.left), right: text(sides.right) },
  }
  const markerIds = new Set<string>()
  const markers: UtilityMarker[] = []
  for (const marker of Array.isArray(value.markers) ? value.markers : []) {
    if (!isRecord(marker)) continue
    const type = migrateMarkerType(text(marker.type))
    if (!type) continue
    const id = text(marker.id) || crypto.randomUUID()
    if (markerIds.has(id)) continue
    markerIds.add(id)
    markers.push({
      id, type, label: text(marker.label),
      x: clamp(Number(marker.x) || 0, 0, booth.width),
      y: clamp(Number(marker.y) || 0, 0, booth.depth),
      amps: marker.type === '120v_5a' ? '5A' : getValidAmp(type, marker.amps),
      internetType: type === 'wifi' ? (marker.internetType === 'Hardline' ? 'Hardline' : 'WiFi') : undefined,
      speed: type === 'wifi' ? text(marker.speed, 'Standard') || 'Standard' : undefined,
      is24Hour: isElectrical(type) ? Boolean(marker.is24Hour) : false,
      addPowerStrip: isElectrical(type) ? marker.addPowerStrip === true : undefined,
      hangingSignHeight: type === 'hanging_sign'
        ? (typeof marker.hangingSignHeight === 'number' ? String(marker.hangingSignHeight) : text(marker.hangingSignHeight))
        : undefined,
      isRotating: type === 'hanging_sign' ? Boolean(marker.isRotating) : false,
      hangingSignPower: type === 'hanging_sign' ? sanitizeHangingSignPower(marker.hangingSignPower) : undefined,
      name: type === 'custom_drop' ? text(marker.name) || undefined : undefined,
      customColor: type === 'custom_drop' ? getCustomMarkerSwatch(marker.customColor).id : undefined,
      quantity: getMarkerQuantity({ type, quantity: marker.quantity }),
      notes: text(marker.notes),
    })
  }
  const lineIds = new Set<string>()
  const candidates: UtilityLine[] = []
  for (const line of Array.isArray(value.lines) ? value.lines : []) {
    if (!isRecord(line)) continue
    const id = text(line.id) || crypto.randomUUID()
    if (lineIds.has(id)) continue
    lineIds.add(id)
    const cordType = line.cordType === 'ethernet' || line.cordType === 'extension' ? line.cordType : undefined
    candidates.push({
      id,
      ...(cordType ? { cordType } : {}),
      ...(getCordType({ cordType }) === 'extension' ? { addPowerStrip: line.addPowerStrip === true } : {}),
      ...(line.fromMarkerId ? { fromMarkerId: text(line.fromMarkerId) } : { fromLineId: text(line.fromLineId) }),
      toX: clamp(Number(line.toX) || 0, 0, booth.width),
      toY: clamp(Number(line.toY) || 0, 0, booth.depth),
      label: text(line.label, `L${candidates.length + 1}`), notes: text(line.notes),
    })
  }
  // Accept only cords whose ancestry reaches a restored marker. This removes
  // dangling references and cycles while preserving original order and IDs.
  // Untyped legacy Extension Cords retain their original roots; new Ethernet
  // must reach Internet, and chained cords must have the same cord type.
  const connected = new Set<string>()
  let added: boolean
  do {
    added = false
    for (const line of candidates) {
      if (!connected.has(line.id) && (line.fromMarkerId
        ? markers.some((marker) => marker.id === line.fromMarkerId && (getCordType(line) === 'extension' || canStartCordFromMarker('ethernet', marker.type)))
        : connected.has(line.fromLineId || '') && candidates.some((source) => source.id === line.fromLineId && getCordType(source) === getCordType(line)))) {
        connected.add(line.id)
        added = true
      }
    }
  } while (added)
  return {
    booth, markers, lines: candidates.filter((line) => connected.has(line.id)),
    selectedTool: markerOptions.find(({ type }) => type === value.selectedTool)?.type ?? DEFAULT_TOOL,
    renderImage: sanitizeRenderImage(value.renderImage),
    hasCompletedSetup: Boolean(value.hasCompletedSetup),
  }
}

export function serializeConfiguration(planner: PlannerState): string {
  return JSON.stringify({ version: 1, app: 'booth-utility-planner', planner }, null, 2)
}

export function parseConfiguration(contents: string): PlannerState {
  let config: unknown
  try {
    config = JSON.parse(contents)
  } catch {
    throw new Error('This file is not valid JSON. Please choose a downloaded planner configuration (.json).')
  }
  if (!isRecord(config) || config.app !== 'booth-utility-planner' || !isRecord(config.planner)) {
    throw new Error('This is not a valid Booth Utility Planner configuration.')
  }
  // Versionless configurations use the same migrations as existing autosaves.
  if (config.version !== undefined && config.version !== 1) {
    throw new Error('This configuration version is not supported. Please use a version 1 configuration.')
  }
  return sanitizePlannerState(config.planner)
}
