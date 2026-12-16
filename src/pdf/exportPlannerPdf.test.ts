import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { jsPDF } from 'jspdf'
import { defaultState, type PlannerState } from '../lib/plannerConfig'
import { createFadedImageDataUrl } from '../utils/cropImage'
import { exportPlannerPdf } from './exportPlannerPdf'
import { getPdfExportErrorMessage, PdfExportError } from './PdfExportError'

vi.mock('../utils/cropImage', () => ({ createFadedImageDataUrl: vi.fn() }))
vi.mock('jspdf', async (importOriginal) => {
  const original = await importOriginal<typeof import('jspdf')>()
  return {
    jsPDF: vi.fn(function () {
      const doc = new original.jsPDF({ unit: 'pt', format: 'letter' })
      vi.spyOn(doc, 'addImage').mockReturnValue(doc)
      vi.spyOn(doc, 'save').mockReturnValue(doc)
      vi.spyOn(doc, 'setFillColor')
      vi.spyOn(doc, 'text')
      return doc
    }),
  }
})

const planner: PlannerState = {
  ...defaultState,
  markers: [
    { id: 'power', type: '120v' as const, x: 5, y: 5, label: 'E1', amps: '10A' },
    { id: 'wifi', type: 'wifi' as const, x: 8, y: 8, label: 'W1' },
  ],
}
const renderImage = {
  dataUrl: 'data:image/png;base64,test', fileName: 'booth.png',
  width: 1800, height: 1800, opacity: 0.32, wasCropped: false,
}

beforeEach(() => {
  vi.stubGlobal('Image', class {
    width = 912
    height = 207
    onload = () => {}
    set src(_value: string) { this.onload() }
  })
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ({ drawImage: vi.fn() }),
      toDataURL: () => 'data:image/png;base64,logo',
    }),
  })
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Network must not be used for the PDF logo') }))
  vi.mocked(createFadedImageDataUrl).mockResolvedValue('data:image/jpeg;base64,booth')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('PDF export', () => {
  it('puts an extension cord power strip on its own detail row and keeps notes separate', async () => {
    await exportPlannerPdf({ ...planner, lines: [
      { id: 'checked', cordType: 'extension', fromMarkerId: 'power', toX: 10, toY: 8, label: 'Main', notes: 'At counter', addPowerStrip: true },
      { id: 'unchecked', cordType: 'extension', fromLineId: 'checked', toX: 13, toY: 13, label: 'Chain', notes: 'Along wall' },
      { id: 'ethernet', cordType: 'ethernet', fromMarkerId: 'wifi', toX: 14, toY: 12, notes: 'Network', addPowerStrip: true },
    ] })
    const doc = vi.mocked(jsPDF).mock.results.at(-1)!.value as jsPDF
    const calls = vi.mocked(doc.text).mock.calls
    const cells = (text: string) => calls.filter(([label]) => Array.isArray(label) && label.join(' ') === text)
    const [accessory] = cells('Power Strip')
    expect(cells('Power Strip')).toHaveLength(1)
    expect(accessory[2]).toBe(cells('Main')[0][2])
    expect(accessory[2]).toBe(cells('At counter')[0][2])
    expect(accessory[1]).toBeLessThan(cells('At counter')[0][1])
    expect(accessory[2]).not.toBe(cells('Chain')[0][2])
  })

  it('draws each custom color in the grid and lists it once in the legend', async () => {
    await exportPlannerPdf({ ...planner, markers: [planner.markers[0],
      { id: 'desk', type: 'custom_drop', x: 9, y: 9, label: 'C1', customColor: 'gold', name: 'Registration Desk', notes: 'Confirm final location' },
      { id: 'desk-copy', type: 'custom_drop', x: 10, y: 10, label: 'C2', customColor: 'gold' },
      { id: 'lounge', type: 'custom_drop', x: 12, y: 12, label: 'C3', customColor: 'mint' },
      { id: 'legacy', type: 'custom_drop', x: 4, y: 4, label: 'C4' },
    ] })
    const doc = vi.mocked(jsPDF).mock.results.at(-1)!.value as jsPDF
    const fills = vi.mocked(doc.setFillColor).mock.calls
    expect(fills.filter((args) => JSON.stringify(args) === '[234,196,38]')).toHaveLength(3)
    expect(fills.filter((args) => JSON.stringify(args) === '[112,221,181]')).toHaveLength(2)
    expect(fills.filter((args) => JSON.stringify(args) === '[82,82,91]')).toHaveLength(2)
    const calls = vi.mocked(doc.text).mock.calls
    expect(calls.map(([label]) => label).filter((label) => typeof label === 'string' && label.startsWith('Custom Marker / ')))
      .toEqual(['Custom Marker / Gold', 'Custom Marker / Mint', 'Custom Marker / Slate'])
  })

  it.each([true, false])('prints sign power once in the service summary with a standalone drop present: %s', async (includeDrop) => {
    await exportPlannerPdf({ ...planner, markers: [
      ...(includeDrop ? [{ ...planner.markers[0], is24Hour: true, addPowerStrip: true, quantity: 2 }] : []),
      { id: 'sign', type: 'hanging_sign', x: 12, y: 12, label: 'S1', notes: 'General sign note',
        hangingSignPower: { required: true, type: '120v', amps: '10A', quantity: 3, notes: 'Overhead feed' } },
      { id: 'unpowered', type: 'hanging_sign', x: 16, y: 16, label: 'S2',
        hangingSignPower: { required: false, type: '120v', amps: '10A', quantity: 9, notes: 'Hidden power note' } },
    ] })
    const doc = vi.mocked(jsPDF).mock.results.at(-1)!.value as jsPDF
    const pages = doc.internal.pages as unknown as string[][]
    const calls = vi.mocked(doc.text).mock.calls
    const summaryRows = calls.filter(([label]) => Array.isArray(label) && label[0] === '120V / 10A')
    // The same service appears in the sign details and in one summary row.
    expect(summaryRows).toHaveLength(2)
    const totalRow = calls.find(([label]) => Array.isArray(label) && label[0] === 'Total utility services (project)')!
    expect(calls).toContainEqual([[includeDrop ? '5' : '3'], expect.any(Number), totalRow[2]])
    const signPage = pages.at(-1)!.join('\n')
    for (const label of ['Power Service', 'Power Notes', 'Overhead feed', 'General sign note']) expect(signPage).toContain(label)
    expect(signPage).not.toContain('Hidden power note')
    if (includeDrop) {
      expect(pages[1].join('\n')).toContain('Power Strip')
      expect(calls.some(([label]) => Array.isArray(label) && label.join(' ') === '24-hour power Power Strip')).toBe(true)
      expect(signPage).not.toContain('Utility Summary')
    }
  })

  it('draws 5A markers and service quantities, and exports custom names and notes separately', async () => {
    await exportPlannerPdf({ ...planner, markers: [
      { id: '5a', type: '120v', amps: '5A', x: 20, y: 20, label: 'E1', quantity: 4 },
      { id: '20a', type: '120v', amps: '20A', x: 3, y: 3, label: 'E2' },
      { id: 'wifi', type: 'wifi', x: 6, y: 6, label: 'W1', internetType: 'Hardline', quantity: 2 },
      { id: 'desk', type: 'custom_drop', x: 9, y: 9, label: 'C1', name: 'Registration Desk', notes: 'Confirm final location' },
      { id: 'fallback', type: 'custom_drop', x: 12, y: 12, label: 'C2' },
    ] })
    const doc = vi.mocked(jsPDF).mock.results.at(-1)!.value as jsPDF
    const pages = doc.internal.pages as unknown as string[][]
    const fills = vi.mocked(doc.setFillColor).mock.calls
    const calls = vi.mocked(doc.text).mock.calls
    expect(fills.filter((args) => JSON.stringify(args) === '[121,84,0]')).toHaveLength(2)
    expect(pages[1].join('\n')).toContain('120 Volt Single Phase / 5AMP')
    const fiveAmpSummaryRow = calls.find(([label]) => Array.isArray(label) && label[0] === '120V / 5A')!
    expect(calls).toContainEqual([['4'], expect.any(Number), fiveAmpSummaryRow[2]])
    expect(calls.filter(([label]) => typeof label === 'string' && label.startsWith('\u00d7')).map(([label]) => label))
      .toEqual(['\u00d74', '\u00d72'])
    expect(pages[1].join('\n')).toContain('Total utility services')
    const totalRow = calls.find(([label]) => Array.isArray(label) && label[0] === 'Total utility services (project)')!
    expect(calls).toContainEqual([['7'], expect.any(Number), totalRow[2]])
    expect(pages[2].join('\n')).toContain('Internet / Hardline')
    const custom = pages[3].join('\n')
    for (const label of ['Marker Name', 'Notes', 'Registration Desk', 'Confirm final location', 'Custom Marker']) {
      expect(custom).toContain(label)
    }
  })

  it('continues an unusually long custom name on additional pages', async () => {
    await exportPlannerPdf({ ...planner, markers: [
      { id: 'desk', type: 'custom_drop', x: 10, y: 10, label: 'C1', name: `${'Registration Desk '.repeat(270)}EndOfName` },
    ] })
    const doc = vi.mocked(jsPDF).mock.results.at(-1)!.value as jsPDF
    expect(doc.getNumberOfPages()).toBeGreaterThan(2)
    const pages = doc.internal.pages as unknown as string[][]
    expect(pages.at(-1)!.join('\n')).toContain('EndOfName')
  })

  it('uses matching variant colors for grid markers and distinct legend entries', async () => {
    await exportPlannerPdf({ ...planner, markers: [
      { id: '10', type: '120v', x: 3, y: 3, label: 'E1', amps: '10A' },
      { id: '20', type: '120v', x: 6, y: 6, label: 'E2', amps: '20A' },
      { id: 'wifi', type: 'wifi', x: 9, y: 9, label: 'W1', internetType: 'WiFi' },
      { id: 'hardline', type: 'wifi', x: 12, y: 12, label: 'W2', internetType: 'Hardline' },
    ] })
    const doc = vi.mocked(jsPDF).mock.results.at(-1)!.value as jsPDF
    const fills = vi.mocked(doc.setFillColor).mock.calls
    // Each color is used by its grid marker and its legend swatch.
    expect(fills.filter((args) => JSON.stringify(args) === '[21,128,61]')).toHaveLength(2)
    expect(fills.filter((args) => JSON.stringify(args) === '[219,39,119]')).toHaveLength(4)
    expect(fills.filter((args) => JSON.stringify(args) === '[37,99,235]')).toHaveLength(2)
    const pages = doc.internal.pages as unknown as string[][]
    expect(pages[1].join('\n')).toContain('120 Volt Single Phase / 10AMP')
    expect(pages[1].join('\n')).toContain('120 Volt Single Phase / 20AMP')
    expect(pages[2].join('\n')).toContain('Internet / WiFi')
    expect(pages[2].join('\n')).toContain('Internet / Hardline')
    expect(doc.getNumberOfPages()).toBe(2)
  })

  it.each([undefined, renderImage])('preserves category pages and saves with image %s', async (image) => {
    await exportPlannerPdf({ ...planner, renderImage: image })
    const doc = vi.mocked(jsPDF).mock.results.at(-1)!.value as jsPDF
    expect(doc.getNumberOfPages()).toBe(2)
    expect(doc.save).toHaveBeenCalledWith('booth-utility-plan.pdf')
    expect(fetch).not.toHaveBeenCalled()
    expect(doc.addImage).toHaveBeenCalledTimes(image ? 4 : 2)
  })

  it('reports booth image processing failures with the underlying cause', async () => {
    const cause = new Error('Unable to decode image data.')
    vi.mocked(createFadedImageDataUrl).mockRejectedValueOnce(cause)
    const error = await exportPlannerPdf({ ...planner, renderImage }).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(PdfExportError)
    expect(error).toHaveProperty('cause', cause)
    expect(getPdfExportErrorMessage(error)).toContain('Please remove and re-upload the booth image.')
    const doc = vi.mocked(jsPDF).mock.results.at(-1)!.value as jsPDF
    expect(doc.save).not.toHaveBeenCalled()
  })

  it('identifies logo decoding failures separately', async () => {
    vi.stubGlobal('Image', class {
      onerror: (event: Event) => void = () => {}
      set src(_value: string) { this.onerror(new Event('error')) }
    })
    const error = await exportPlannerPdf(planner).catch((error: unknown) => error)
    expect(error).toHaveProperty('cause.message', 'Unable to decode SourceOne logo SVG.')
    expect(getPdfExportErrorMessage(error)).toContain('SourceOne logo could not be processed')
  })

  it('keeps unexpected error details out of the user-facing message', () => {
    expect(getPdfExportErrorMessage(new Error('internal technical details')))
      .toBe('PDF export failed. Please try again.')
  })
})


it('exports Ethernet only on Internet pages with type, speed, notes, and length', async () => {
  await exportPlannerPdf({
    ...planner,
    markers: planner.markers.map((marker) => marker.type === 'wifi' ? { ...marker, internetType: 'Hardline', speed: 'High Speed', notes: 'Internet desk' } : marker),
    lines: [
      { id: 'power-cord', fromMarkerId: 'power', toX: 8, toY: 9, label: 'Power only' },
      { id: 'network', cordType: 'ethernet', fromMarkerId: 'wifi', toX: 11, toY: 12, label: 'Network only', notes: 'Blue cable' },
      { id: 'chain', cordType: 'ethernet', fromLineId: 'network', toX: 14, toY: 16, label: 'Network child' },
    ],
  })
  const doc = vi.mocked(jsPDF).mock.results.at(-1)!.value as jsPDF
  const pages = doc.internal.pages as unknown as string[][]
  const electrical = pages[1].join('\n')
  const internet = pages[2].join('\n')
  expect(doc.getNumberOfPages()).toBe(2)
  expect(electrical).toContain('Power only')
  expect(electrical).not.toContain('Network only')
  expect(electrical).not.toContain('Ethernet Cord')
  for (const text of ['Internet Details', 'Internet Type', 'Hardline', 'High Speed', 'Internet desk', 'Ethernet Cord Details', 'Length', '5 ft', 'Blue cable', 'Network only', 'Network child']) {
    expect(internet).toContain(text)
  }
  expect(internet).not.toContain('Power only')
  expect(internet).not.toContain('Extension Cord')
})
