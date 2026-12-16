import { describe, expect, it } from 'vitest'
import { defaultState, duplicateMarker, parseConfiguration, removeMarker, sanitizePlannerState, serializeConfiguration } from './plannerConfig'
import { getMarkerColor, getMarkerName, markerOptions, summarizeServices } from './plannerUtils'

function completePlan() {
  return sanitizePlannerState({
    booth: {
      name: 'Alex', companyName: 'Exhibitor', email: 'alex@example.com', phone: '555-0100',
      boothNumber: '123', showName: 'Expo', showDate: '2026-09-29', showLocation: 'Chicago',
      width: 30, depth: 20, boothType: 'Island', flooring: 'Flooring Ordered',
      sideLabels: { front: '100', back: '200', left: '300', right: '400' },
    },
    markers: markerOptions.map(({ type }, index) => ({
      id: `m${index}`, type, label: `Item ${index}`, x: index + 0.5, y: index + 1,
      amps: '60A', speed: 'High Speed', is24Hour: true,
      hangingSignHeight: '18 ft', isRotating: true, notes: `Notes for ${type}`,
    })),
    lines: [
      { id: 'cord2', fromLineId: 'cord1', toX: 12, toY: 9, label: 'Chained cord', notes: 'Under flooring' },
      { id: 'cord1', fromMarkerId: 'm0', toX: 8.5, toY: 4, label: 'Main cord', notes: 'To counter' },
    ],
    selectedTool: 'hanging_sign', hasCompletedSetup: true,
    renderImage: { dataUrl: 'data:image/png;base64,aGVsbG8=', fileName: 'booth.png', width: 1800, height: 1200, opacity: 0.45, wasCropped: true },
  })
}

describe('planner configurations', () => {
  it('defaults and persists extension cord accessories without affecting connections or service totals', () => {
    const plan = sanitizePlannerState({ markers: [
      { id: 'power', type: '120v', quantity: 2 },
      { id: 'internet', type: 'wifi' },
    ], lines: [
      { id: 'legacy', fromMarkerId: 'power' },
      { id: 'checked', cordType: 'extension', fromLineId: 'legacy', addPowerStrip: true, notes: 'At counter' },
      { id: 'ethernet', cordType: 'ethernet', fromMarkerId: 'internet', addPowerStrip: true },
    ] })
    const restored = parseConfiguration(serializeConfiguration(plan))
    expect(restored.lines.map(({ id, addPowerStrip }) => [id, addPowerStrip]))
      .toEqual([['legacy', false], ['checked', true], ['ethernet', undefined]])
    expect(restored.lines[1]).toMatchObject({ fromLineId: 'legacy', notes: 'At counter' })
    expect(summarizeServices(restored.markers).total).toBe(3n)
  })

  it('preserves independent custom marker colors across duplication and configuration round trips', () => {
    const plan = sanitizePlannerState({ markers: [
      { id: 'legacy', type: 'custom_marker' },
      { id: 'gold', type: 'custom_drop', name: 'Check-in', notes: 'Leave space', customColor: 'gold' },
      { id: 'mint', type: 'custom_drop', customColor: 'mint' },
      { id: 'invalid', type: 'custom_drop', customColor: '#ff0000' },
      { id: 'electrical', type: '120v', amps: '5A', customColor: 'lilac' },
    ] })
    const restored = parseConfiguration(serializeConfiguration(duplicateMarker(plan, 'gold', 'copy')))
    expect(restored.markers.map(({ customColor }) => customColor)).toEqual(['slate', 'gold', 'mint', 'slate', undefined, 'gold'])
    expect(restored.markers.map(getMarkerColor)).toEqual(['#52525b', '#eac426', '#70ddb5', '#52525b', '#795400', '#eac426'])
    expect(restored.markers.at(-1)).toMatchObject({ name: 'Check-in', notes: 'Leave space' })
  })

  it('preserves per-marker power requests and counts only enabled sign power', () => {
    const plan = sanitizePlannerState({ markers: [
      { id: 'drop', type: '120v', amps: '10A', quantity: 2, addPowerStrip: true },
      { id: 'sign', type: 'hanging_sign', hangingSignPower: { required: true, type: '120v', amps: '10A', quantity: 3, notes: 'Overhead feed' } },
      { id: 'legacy-drop', type: '208v_single_phase' },
      { id: 'legacy-sign', type: 'hanging_sign' },
      { id: 'invalid', type: 'hanging_sign', hangingSignPower: { required: false, type: 'wifi', amps: '400A', quantity: 1.5 } },
    ] })
    expect(plan.markers[2].addPowerStrip).toBe(false)
    expect(plan.markers[3].hangingSignPower).toMatchObject({ required: false, quantity: 1 })
    expect(plan.markers[4].hangingSignPower).toEqual({ required: false, type: '120v', amps: '10A', quantity: 1, notes: '' })
    const copied = duplicateMarker(duplicateMarker(plan, 'drop', 'drop-copy'), 'sign', 'sign-copy')
    const restored = parseConfiguration(serializeConfiguration(copied))
    expect(restored.markers[5].addPowerStrip).toBe(true)
    expect(restored.markers[6].hangingSignPower).toEqual(plan.markers[1].hangingSignPower)
    expect(summarizeServices(restored.markers).counts.get('120V / 10A')).toBe(10n)
    const removed = removeMarker(restored, 'sign-copy')
    expect(summarizeServices(removed.markers).counts.get('120V / 10A')).toBe(7n)
  })

  it('restores derived marker colors from JSON and browser autosave without color fields', () => {
    const plan = sanitizePlannerState({ markers: [
      { id: '10', type: '120v', amps: '10A' },
      { id: '20', type: '120v', amps: '20A' },
      { id: 'wifi', type: 'wifi', internetType: 'WiFi' },
      { id: 'hardline', type: 'wifi', internetType: 'Hardline' },
    ] })
    const json = serializeConfiguration(plan)
    expect(json).not.toContain('color')
    const restored = parseConfiguration(json)
    const refreshed = sanitizePlannerState(JSON.parse(JSON.stringify(restored)))
    for (const state of [plan, restored, refreshed]) {
      expect(state.markers.map(getMarkerColor)).toEqual(['#15803d', '#2563eb', '#db2777', '#db2777'])
      expect(state.markers.map((marker) => [marker.amps, marker.internetType]))
        .toEqual([['10A', undefined], ['20A', undefined], [undefined, 'WiFi'], [undefined, 'Hardline']])
    }
  })

  it('round trips every persisted field, including all item details, chained cords and image', () => {
    const planner = completePlan()
    const before = structuredClone(planner)
    const json = serializeConfiguration(planner)
    expect(JSON.parse(json)).toMatchObject({ version: 1, app: 'booth-utility-planner' })
    const restored = parseConfiguration(json)
    expect(restored).toEqual(planner)
    expect(planner).toEqual(before)
    // The exact same sanitizer runs after autosave and browser refresh.
    expect(sanitizePlannerState(JSON.parse(JSON.stringify(restored)))).toEqual(planner)
  })

  it.each(['not json', '{', ''])('rejects invalid JSON: %j', (input) => {
    expect(() => parseConfiguration(input)).toThrow('not valid JSON')
  })

  it.each([null, [], {}, { app: 'other', planner: {} }, { app: 'booth-utility-planner' },
    { app: 'booth-utility-planner', planner: null }, { app: 'booth-utility-planner', planner: [] }])(
    'rejects invalid envelopes: %j', (input) => {
      expect(() => parseConfiguration(JSON.stringify(input))).toThrow('not a valid Booth Utility Planner')
    },
  )

  it('rejects unsupported versions without guessing their schema', () => {
    expect(() => parseConfiguration(JSON.stringify({ app: 'booth-utility-planner', version: 2, planner: {} }))).toThrow('version is not supported')
  })

  it('defaults missing fields and migrates older plans without requiring a version', () => {
    expect(parseConfiguration('{"app":"booth-utility-planner","planner":{}}')).toEqual(defaultState)
    const migrated = parseConfiguration(JSON.stringify({ app: 'booth-utility-planner', planner: {
      booth: { flooring: 'Carpeted', sideLabels: { front: 'Aisle' } },
      markers: [{ id: 'legacy', type: 'main_drop', x: 1, y: 2 }, { id: 'custom', type: 'custom_marker' }],
    } }))
    expect(migrated.booth.flooring).toBe('Flooring Ordered')
    expect(migrated.booth.sideLabels).toEqual({ front: 'Aisle', back: '', left: '', right: '' })
    expect(migrated.markers[0]).toMatchObject({ type: '120v', amps: '10A', notes: '', is24Hour: false })
    expect(migrated.markers.map(({ quantity }) => quantity)).toEqual([1, 1])
    expect(migrated.markers[1].type).toBe('custom_drop')
    expect(getMarkerName(migrated.markers[1])).toBe('Custom Marker')
  })

  it('migrates standalone 5A markers and retains their data through save and reload', () => {
    const legacy = {
      selectedTool: '120v_5a',
      markers: [
        { id: 'power', type: '120v_5a', x: 5, y: 8, quantity: 4, notes: 'At junction box', is24Hour: true },
        { id: 'desk', type: 'custom_drop', name: 'Registration Desk', notes: 'Confirm final location', quantity: 9 },
        { id: 'internet', type: 'wifi', quantity: 2.5, name: 'ignored' },
        { id: 'fixed-power', type: '120v_5a', amps: '20A' },
      ],
      lines: [{ id: 'cord', fromMarkerId: 'power', toX: 6, toY: 9 }],
    }
    const restored = parseConfiguration(JSON.stringify({ version: 1, app: 'booth-utility-planner', planner: legacy }))
    expect(restored.selectedTool).toBe(defaultState.selectedTool)
    expect(restored.markers[0]).toMatchObject({ id: 'power', type: '120v', amps: '5A', quantity: 4, x: 5, y: 8, notes: 'At junction box', is24Hour: true })
    expect(restored.markers[1]).toMatchObject({ name: 'Registration Desk', notes: 'Confirm final location', quantity: 1 })
    expect(restored.markers[2]).toMatchObject({ quantity: 1, name: undefined })
    expect(restored.markers[3]).toMatchObject({ type: '120v', amps: '5A' })
    expect(restored.lines).toMatchObject(legacy.lines)
    expect(sanitizePlannerState(legacy)).toEqual(restored)
    const saved = serializeConfiguration(restored)
    expect(saved).not.toContain('120v_5a')
    expect(parseConfiguration(saved)).toEqual(restored)
  })

  it('preserves quantity and marker details when duplicating and removes the full quantity on deletion', () => {
    const plan = sanitizePlannerState({
      markers: [
        { id: 'power', type: '120v', x: 20, y: 5, amps: '20A', is24Hour: true, quantity: 4, notes: 'At junction box' },
        { id: 'internet', type: 'wifi', quantity: 2 },
      ],
      lines: [{ id: 'cord', fromMarkerId: 'power' }, { id: 'branch', fromLineId: 'cord' }],
    })
    const duplicated = duplicateMarker(plan, 'power', 'copy')
    expect(duplicated.markers[2]).toEqual({ ...plan.markers[0], id: 'copy', label: 'E2', x: 19 })
    expect(duplicated.lines).toEqual(plan.lines)
    expect(summarizeServices(duplicated.markers).total).toBe(10n)
    const deleted = removeMarker(duplicated, 'power')
    expect(deleted.markers.map(({ id }) => id)).toEqual(['internet', 'copy'])
    expect(deleted.lines).toEqual([])
    expect(summarizeServices(deleted.markers).total).toBe(6n)
  })

  it('sanitizes malformed nested data and clamps locations to safe booth dimensions', () => {
    const restored = sanitizePlannerState({
      booth: { name: {}, width: 500, depth: -4, sideLabels: { front: {} }, flooring: '__proto__' },
      markers: [null, [], 'oops', { type: 'invalid' }, { id: 'm', type: 'wifi', x: 500, y: -2, notes: {}, speed: {} }, { id: 'm', type: '120v' }],
      lines: [null, { id: 'l', fromMarkerId: 'm', toX: 400, toY: 900, notes: {} }],
      selectedTool: {}, renderImage: { dataUrl: 'https://example.com/image.png' },
    })
    expect(restored.booth).toMatchObject({ name: '', width: 100, depth: 1, flooring: 'Choose Flooring', sideLabels: { front: '' } })
    expect(restored.markers).toHaveLength(1)
    expect(restored.markers[0]).toMatchObject({ x: 100, y: 0, notes: '', speed: 'Standard' })
    expect(restored.lines[0]).toMatchObject({ toX: 100, toY: 1, notes: '' })
    expect(restored.renderImage).toBeUndefined()
    expect(restored.selectedTool).toBe('120v')
  })

  it('removes dangling cord subtrees, cycles and duplicate IDs', () => {
    const planner = completePlan()
    const restored = sanitizePlannerState({ ...planner, lines: [...planner.lines,
      { id: 'missing', fromMarkerId: 'missing-marker' },
      { id: 'child', fromLineId: 'missing' },
      { id: 'cycle1', fromLineId: 'cycle2' }, { id: 'cycle2', fromLineId: 'cycle1' },
      { id: 'self', fromLineId: 'self' }, { id: 'cord1', fromMarkerId: 'm0' },
    ] })
    expect(restored.lines).toEqual(planner.lines)
  })
})


describe('Internet and Ethernet persistence', () => {
  it('defaults legacy WiFi markers and preserves legacy Extension Cords', () => {
    const restored = sanitizePlannerState({
      markers: [{ id: 'internet', type: 'wifi', speed: 'High Speed', notes: 'Legacy' }, { id: 'power', type: '120v' }],
      lines: [{ id: 'legacy', fromMarkerId: 'power', toX: 3, toY: 4 }],
    })
    expect(restored.markers[0]).toMatchObject({ type: 'wifi', internetType: 'WiFi', speed: 'High Speed', notes: 'Legacy' })
    expect(restored.lines).toHaveLength(1)
    expect(restored.lines[0].cordType).toBeUndefined()
  })

  it('round trips Hardline markers and Ethernet chains through configuration and autosave', () => {
    const restored = sanitizePlannerState({
      markers: [{ id: 'internet', type: 'wifi', internetType: 'Hardline', speed: 'Custom', notes: 'Desk' }],
      lines: [
        { id: 'child', cordType: 'ethernet', fromLineId: 'root', toX: 6, toY: 8, notes: 'Chained' },
        { id: 'root', cordType: 'ethernet', fromMarkerId: 'internet', toX: 3, toY: 4, label: 'Network' },
      ],
    })
    expect(restored.lines).toHaveLength(2)
    expect(restored.markers[0].internetType).toBe('Hardline')
    expect(parseConfiguration(serializeConfiguration(restored))).toEqual(restored)
    expect(sanitizePlannerState(JSON.parse(JSON.stringify(restored)))).toEqual(restored)
  })

  it('rejects Ethernet rooted at power and mixed cord chains without discarding legacy cords', () => {
    const restored = sanitizePlannerState({
      markers: [{ id: 'internet', type: 'wifi', internetType: 'invalid' }, { id: 'power', type: '120v' }],
      lines: [
        { id: 'power-cord', fromMarkerId: 'power' },
        { id: 'bad', cordType: 'ethernet', fromMarkerId: 'power' },
        { id: 'bad-child', cordType: 'ethernet', fromLineId: 'bad' },
        { id: 'mixed', cordType: 'ethernet', fromLineId: 'power-cord' },
        { id: 'network', cordType: 'ethernet', fromMarkerId: 'internet' },
        { id: 'mixed-extension', fromLineId: 'network' },
      ],
    })
    expect(restored.markers[0].internetType).toBe('WiFi')
    expect(restored.lines.map((line) => line.id)).toEqual(['power-cord', 'network'])
  })
})
