import { describe, expect, it } from 'vitest'
import {
  type MarkerType,
  collectLineSubtree,
  canStartCordFromMarker,
  getCordType,
  lineLengthFt,
  getActivePdfCategoryTitles,
  getEdgeDistances,
  getMarkerShapeNumber,
  migrateMarkerType,
  getMarkerColor,
  getDefaultAmp,
  getAmpOptions,
  getValidAmp,
  getMarkerName,
  getMarkerQuantity,
  isValidQuantity,
  markerOptions,
  summarizeServices,
  type UtilityMarker,
  markerColors,
} from './plannerUtils'

describe('getMarkerColor', () => {
  it('recomputes the 120V color when switching between all three amperages', () => {
    const ratings = ['10A', '5A', '20A', '5A', '10A'] as const
    expect(ratings.map((amps) => getMarkerColor({ type: '120v', amps })))
      .toEqual(['#15803d', '#795400', '#2563eb', '#795400', '#15803d'])
  })

  it('uses the same pink for WiFi, Hardline, and legacy Internet defaults', () => {
    expect(getMarkerColor({ type: 'wifi', internetType: 'WiFi' })).toBe('#db2777')
    expect(getMarkerColor({ type: 'wifi' })).toBe('#db2777')
    expect(getMarkerColor({ type: 'wifi', internetType: 'Hardline' })).toBe('#db2777')
    expect(getMarkerColor({ type: '120v' })).toBe('#15803d')
  })

  it('preserves the base palette and all other utility colors', () => {
    for (const type of ['208v_single_phase', '208v_three_phase', '480v_three_phase', 'hanging_sign', 'custom_drop'] as const) {
      expect(getMarkerColor({ type })).toBe(markerColors[type])
    }
    expect(markerColors['120v']).toBe('#2563eb')
    expect(markerColors.wifi).toBe('#2563eb')
  })
})

describe('optional 120V / 5A service', () => {
  it('lists 5A first under 120V while defaulting to 10A', () => {
    expect(markerOptions.map(({ type }) => type)).not.toContain('120v_5a')
    expect(getAmpOptions('120v')).toEqual(['5A', '10A', '20A'])
    expect(getDefaultAmp('120v')).toBe('10A')
    expect(getValidAmp('120v', undefined)).toBe('10A')
    expect(getValidAmp('120v', '30A')).toBe('10A')
    expect(getValidAmp('120v', '5A')).toBe('5A')
    expect(getAmpOptions('208v_single_phase')).toEqual(['30A', '60A'])
  })

  it('uses a color distinct from all other placed markers and base colors', () => {
    const color = getMarkerColor({ type: '120v', amps: '5A' })
    expect(color).toBe('#795400')
    for (const { type } of markerOptions) {
      expect(color).not.toBe(markerColors[type])
      expect(color).not.toBe(getMarkerColor({ type }))
    }
    expect(color).not.toBe(getMarkerColor({ type: '120v', amps: '20A' }))
  })
})

describe('placed marker details', () => {
  it('displays a renamed custom marker and restores the default when the name is cleared', () => {
    const custom: UtilityMarker = { id: 'custom', label: 'C1', type: 'custom_drop', x: 0, y: 0, notes: 'Keep clear' }
    expect(getMarkerName({ ...custom, name: ' Registration Desk ' })).toBe('Registration Desk')
    expect(getMarkerName({ ...custom, name: 'Check-in' })).toBe('Check-in')
    expect(getMarkerName({ ...custom, name: '  ' })).toBe('Custom Marker')
    expect(getMarkerName(custom)).toBe('Custom Marker')
  })

  it.each([undefined, null, '2', 0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'defaults an invalid or missing quantity (%s) to one', (quantity) => {
      expect(isValidQuantity(quantity)).toBe(false)
      expect(getMarkerQuantity({ type: 'wifi', quantity })).toBe(1)
    },
  )

  it('totals quantities per service without treating signs or custom markers as service drops', () => {
    const base = { id: 'drop', label: 'Drop', x: 0, y: 0 }
    const power: UtilityMarker[] = [
      { ...base, type: '120v', amps: '20A', quantity: 4 },
      { ...base, type: '120v', amps: '20A', quantity: 2 },
      { ...base, type: '120v', amps: '5A' },
    ]
    expect(summarizeServices(power)).toEqual({ counts: new Map([['120V / 20A', 6n], ['120V / 5A', 1n]]), total: 7n })
    expect(summarizeServices([
      ...power,
      { ...base, type: 'wifi', internetType: 'Hardline', quantity: 3 },
      { ...base, type: 'hanging_sign', quantity: 3 },
      { ...base, type: 'custom_drop', quantity: 3 },
    ])).toEqual({ counts: new Map([['120V / 20A', 6n], ['120V / 5A', 1n], ['Internet / Hardline', 3n]]), total: 10n })
  })
})

// ---------------------------------------------------------------------------
// Helpers to build minimal test fixtures
// ---------------------------------------------------------------------------

function marker(id: string, type: MarkerType) {
  return { id, type }
}

function lineFromMarker(id: string, fromMarkerId: string) {
  return { id, fromMarkerId }
}

function lineFromLine(id: string, fromLineId: string) {
  return { id, fromLineId }
}

// ---------------------------------------------------------------------------
// PDF category selection
// ---------------------------------------------------------------------------

describe('getActivePdfCategoryTitles', () => {
  it('returns empty array when there are no markers or lines', () => {
    expect(getActivePdfCategoryTitles([], [])).toEqual([])
  })

  it('includes Electrical page when a power drop exists', () => {
    expect(getActivePdfCategoryTitles([marker('m1', '120v')], [])).toContain(
      'Electrical + Extension Cords',
    )
  })

  it('includes Electrical page for every electrical type', () => {
    const types: MarkerType[] = [
      '120v',
      '208v_single_phase',
      '208v_three_phase',
      '480v_three_phase',
    ]
    for (const type of types) {
      expect(getActivePdfCategoryTitles([marker('m', type)], [])).toContain(
        'Electrical + Extension Cords',
      )
    }
  })

  it('includes Electrical page when only extension cords exist (no power drops)', () => {
    expect(
      getActivePdfCategoryTitles([], [lineFromMarker('l1', 'm1')]),
    ).toContain('Electrical + Extension Cords')
  })

  it('includes WiFi page only when a WiFi marker exists', () => {
    expect(getActivePdfCategoryTitles([marker('m1', 'wifi')], [])).toContain('Internet')
    expect(getActivePdfCategoryTitles([marker('m1', '120v')], [])).not.toContain('Internet')
  })

  it('includes Hanging Sign page only when a hanging sign exists', () => {
    expect(getActivePdfCategoryTitles([marker('m1', 'hanging_sign')], [])).toContain(
      'Hanging Sign',
    )
    expect(getActivePdfCategoryTitles([marker('m1', 'wifi')], [])).not.toContain(
      'Hanging Sign',
    )
  })

  it('includes Custom Marker page only when a custom marker exists', () => {
    expect(getActivePdfCategoryTitles([marker('m1', 'custom_drop')], [])).toContain(
      'Custom Marker',
    )
    expect(getActivePdfCategoryTitles([marker('m1', '120v')], [])).not.toContain(
      'Custom Marker',
    )
  })

  it('does not include Electrical page for WiFi/Sign/Custom without power drops or cords', () => {
    const markers = [
      marker('m1', 'wifi'),
      marker('m2', 'hanging_sign'),
      marker('m3', 'custom_drop'),
    ]
    expect(getActivePdfCategoryTitles(markers, [])).not.toContain(
      'Electrical + Extension Cords',
    )
  })

  it('returns all four category titles when every marker type is present', () => {
    const markers = [
      marker('m1', '120v'),
      marker('m2', 'wifi'),
      marker('m3', 'hanging_sign'),
      marker('m4', 'custom_drop'),
    ]
    expect(getActivePdfCategoryTitles(markers, [])).toEqual([
      'Electrical + Extension Cords',
      'Internet',
      'Hanging Sign',
      'Custom Marker',
    ])
  })
})

// ---------------------------------------------------------------------------
// Marker numbering
// ---------------------------------------------------------------------------

describe('getMarkerShapeNumber', () => {
  it('numbers electrical drops as a single category regardless of type mix', () => {
    const markers = [
      marker('m1', '120v'),
      marker('m2', 'wifi'),            // interspersed, different category
      marker('m3', '208v_single_phase'),
      marker('m4', '120v'),
    ]
    expect(getMarkerShapeNumber(markers[0], markers)).toBe(1)
    expect(getMarkerShapeNumber(markers[2], markers)).toBe(2)
    expect(getMarkerShapeNumber(markers[3], markers)).toBe(3)
  })

  it('returns undefined for WiFi (displayed as icon, no shape number)', () => {
    const markers = [marker('m1', 'wifi'), marker('m2', 'wifi')]
    expect(getMarkerShapeNumber(markers[0], markers)).toBeUndefined()
    expect(getMarkerShapeNumber(markers[1], markers)).toBeUndefined()
  })

  it('numbers Hanging Signs in their own independent sequence', () => {
    const markers = [
      marker('m1', '120v'),
      marker('m2', 'hanging_sign'),
      marker('m3', 'hanging_sign'),
    ]
    expect(getMarkerShapeNumber(markers[1], markers)).toBe(1)
    expect(getMarkerShapeNumber(markers[2], markers)).toBe(2)
  })

  it('numbers Custom Markers in their own independent sequence', () => {
    const markers = [marker('m1', 'custom_drop'), marker('m2', 'custom_drop')]
    expect(getMarkerShapeNumber(markers[0], markers)).toBe(1)
    expect(getMarkerShapeNumber(markers[1], markers)).toBe(2)
  })

  it('electrical and Hanging Sign sequences are independent of each other', () => {
    const markers = [marker('m1', 'hanging_sign'), marker('m2', '120v')]
    expect(getMarkerShapeNumber(markers[0], markers)).toBe(1) // Hanging Sign #1
    expect(getMarkerShapeNumber(markers[1], markers)).toBe(1) // Electrical #1
  })
})

// ---------------------------------------------------------------------------
// Extension cord deletion cascade
// ---------------------------------------------------------------------------

describe('collectLineSubtree', () => {
  it('returns empty set for empty root list', () => {
    const lines = [lineFromMarker('l1', 'm1')]
    expect(collectLineSubtree(lines, [])).toEqual(new Set())
  })

  it('includes the root line IDs themselves', () => {
    const lines = [lineFromMarker('l1', 'm1')]
    expect(collectLineSubtree(lines, ['l1']).has('l1')).toBe(true)
  })

  it('collects all descendants recursively (4-level chain)', () => {
    const lines = [
      lineFromMarker('l1', 'm1'),
      lineFromLine('l2', 'l1'),
      lineFromLine('l3', 'l2'),
      lineFromLine('l4', 'l3'),
    ]
    expect(collectLineSubtree(lines, ['l1'])).toEqual(new Set(['l1', 'l2', 'l3', 'l4']))
  })

  it('deleting a mid-chain cord removes it and its descendants but not siblings', () => {
    const lines = [
      lineFromMarker('l1', 'm1'),
      lineFromLine('l2', 'l1'),   // to be deleted
      lineFromLine('l2b', 'l1'),  // sibling of l2, must survive
      lineFromLine('l3', 'l2'),   // child of deleted l2, must go
    ]
    const removed = collectLineSubtree(lines, ['l2'])
    expect(removed.has('l2')).toBe(true)
    expect(removed.has('l3')).toBe(true)
    expect(removed.has('l1')).toBe(false)
    expect(removed.has('l2b')).toBe(false)
  })

  it('removing a marker root removes all cords in the tree', () => {
    const lines = [
      lineFromMarker('l1', 'm1'),
      lineFromLine('l2', 'l1'),
      lineFromLine('l3', 'l2'),
      lineFromLine('l3b', 'l2'), // second branch of l2
    ]
    // Simulate deleteMarker: roots are the cords directly attached to the marker
    const removed = collectLineSubtree(lines, ['l1'])
    expect(removed).toEqual(new Set(['l1', 'l2', 'l3', 'l3b']))
  })
})

// ---------------------------------------------------------------------------
// Persistence / migration
// ---------------------------------------------------------------------------

describe('migrateMarkerType', () => {
  it('maps legacy main_drop to 120v', () => {
    expect(migrateMarkerType('main_drop')).toBe('120v')
  })

  it('maps legacy custom_marker to custom_drop', () => {
    expect(migrateMarkerType('custom_marker')).toBe('custom_drop')
  })

  it('passes through all current valid types unchanged', () => {
    const types: MarkerType[] = [
      '120v',
      '208v_single_phase',
      '208v_three_phase',
      '480v_three_phase',
      'wifi',
      'hanging_sign',
      'custom_drop',
    ]
    for (const type of types) {
      expect(migrateMarkerType(type)).toBe(type)
    }
  })

  it('returns null for unrecognised or garbage type strings', () => {
    expect(migrateMarkerType('garbage')).toBeNull()
    expect(migrateMarkerType('')).toBeNull()
    expect(migrateMarkerType('main_drop_old')).toBeNull()
    expect(migrateMarkerType('WIFI')).toBeNull() // case-sensitive
  })
})

// ---------------------------------------------------------------------------
// Edge distances
// ---------------------------------------------------------------------------

describe('getEdgeDistances', () => {
  const booth = { width: 20, depth: 10 }

  it('reports left and front when marker is closer to those edges', () => {
    const result = getEdgeDistances(3, 2, booth)
    expect(result.horizontalSide).toBe('left')
    expect(result.horizontalDistance).toBe(3)
    expect(result.verticalSide).toBe('front')
    expect(result.verticalDistance).toBe(2)
  })

  it('reports right and back when marker is closer to those edges', () => {
    const result = getEdgeDistances(16, 8, booth)
    expect(result.horizontalSide).toBe('right')
    expect(result.horizontalDistance).toBe(4)   // 20 - 16
    expect(result.verticalSide).toBe('back')
    expect(result.verticalDistance).toBe(2)      // 10 - 8
  })

  it('prefers left when equidistant horizontally', () => {
    // x == width - x  →  x = 10  →  left wins (x <= rightDistance)
    const result = getEdgeDistances(10, 3, booth)
    expect(result.horizontalSide).toBe('left')
    expect(result.horizontalDistance).toBe(10)
  })

  it('prefers front when equidistant vertically', () => {
    // y == depth - y  →  y = 5  →  front wins (y <= backDistance)
    const result = getEdgeDistances(3, 5, booth)
    expect(result.verticalSide).toBe('front')
    expect(result.verticalDistance).toBe(5)
  })

  it('handles a marker at the origin (0, 0) — left and front with zero distance', () => {
    const result = getEdgeDistances(0, 0, booth)
    expect(result.horizontalSide).toBe('left')
    expect(result.horizontalDistance).toBe(0)
    expect(result.verticalSide).toBe('front')
    expect(result.verticalDistance).toBe(0)
  })

  it('handles a marker at the far corner (width, depth) — right and back', () => {
    const result = getEdgeDistances(20, 10, booth)
    expect(result.horizontalSide).toBe('right')
    expect(result.horizontalDistance).toBe(0)
    expect(result.verticalSide).toBe('back')
    expect(result.verticalDistance).toBe(0)
  })
})


describe('Ethernet Cords', () => {
  it('restricts each cord tool to its utility', () => {
    expect(canStartCordFromMarker('ethernet', 'wifi')).toBe(true)
    expect(canStartCordFromMarker('extension', 'wifi')).toBe(false)
    for (const type of ['120v', '208v_single_phase', '208v_three_phase', '480v_three_phase'] as const) {
      expect(canStartCordFromMarker('extension', type)).toBe(true)
      expect(canStartCordFromMarker('ethernet', type)).toBe(false)
    }
    expect(canStartCordFromMarker('ethernet', 'custom_drop')).toBe(false)
    expect(canStartCordFromMarker('extension', 'hanging_sign')).toBe(false)
    expect(getCordType({})).toBe('extension')
  })

  it('assigns Ethernet to Internet pages and Extension Cords to Electrical pages', () => {
    const ethernet = { id: 'network', cordType: 'ethernet' as const }
    expect(getActivePdfCategoryTitles([], [ethernet])).toEqual(['Internet'])
    expect(getActivePdfCategoryTitles([marker('internet', 'wifi')], [ethernet, { id: 'power' }]))
      .toEqual(['Electrical + Extension Cords', 'Internet'])
  })

  it('updates root and chained lengths when endpoints move and cascades deletion', () => {
    const markers = [{ id: 'internet', type: 'wifi' as const, label: 'W1', x: 0, y: 0 }]
    const root = { id: 'root', cordType: 'ethernet' as const, fromMarkerId: 'internet', toX: 3, toY: 4 }
    const child = { id: 'child', cordType: 'ethernet' as const, fromLineId: 'root', toX: 6, toY: 8 }
    expect(lineLengthFt(root, markers, [root, child])).toBe(5)
    expect(lineLengthFt(child, markers, [root, child])).toBe(5)
    const moved = { ...root, toX: 0, toY: 8 }
    expect(lineLengthFt(moved, markers, [moved, child])).toBe(8)
    expect(lineLengthFt(child, markers, [moved, child])).toBe(6)
    expect(collectLineSubtree([root, child], ['root'])).toEqual(new Set(['root', 'child']))
  })
})
