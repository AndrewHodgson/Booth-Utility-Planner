# PDF export investigation

## Confirmed root cause

Reproduced on https://sourceoneevents.com/wp-content/booth-planner/ in an isolated
Chrome session, with a utility marker and **no booth image**.

The exporter fetched `/SourceOne-Logo-RGB.svg` relative to the site root. That URL
returned **404**, with a WordPress HTML page (`text/html`). The actual asset at
`/wp-content/booth-planner/SourceOne-Logo-RGB.svg` returned **200 image/svg+xml**.
The exporter did not check the HTTP response; it wrapped the HTML in an SVG Blob
and attempted to decode it as an image. Image decoding rejected with a browser
Event, before background processing or jsPDF image insertion.

Original console output:

```text
Failed to load resource: the server responded with a status of 404 (Not Found)
Event { type: "error", target: IMG, ... }
```

The IMG source was a `blob:https://sourceoneevents.com/...` URL. The rejection was
an Event, not an Error with a message or stack. This was a logo asset-path failure,
not a booth-image, jsPDF, or cross-origin failure. The fetch was same-origin.

## Targeted changes

- `src/pdf/exportPlannerPdf.ts`: bundle the existing logo SVG as raw text, removing
  the PDF's root-relative fetch. Preserve logo rasterization size and PDF layout.
  Wrap logo/background rasterization and jsPDF insertion errors with stage and cause.
- `src/assets/SourceOne-Logo-RGB.svg`: identical copy of the public logo for Vite
  bundling. The public asset remains available to existing UI consumers.
- `src/pdf/PdfExportError.ts`: provide friendly messages for logo and booth-image
  failures; retain a generic message for unexpected failures.
- `src/App.tsx`: log `console.error('PDF export failed:', error)` and use the
  friendly message. No technical stacks are rendered in the UI.
- `src/utils/cropImage.ts`: convert image decode Events into descriptive Errors;
  reject invalid output dimensions and unusable canvas `data:,` output.
- `src/pdf/exportPlannerPdf.test.ts`: regressions for category pages, both image
  states, network-independent logo loading, error causes, and friendly messages.

Existing unrelated working-tree changes were preserved. No layout, marker,
extension-cord, toolbar, or right-panel behavior was changed.

## Verification

Ran Chrome against both Vite development and a production build served locally
under `/wp-content/booth-planner/`. Production checks used the actual Export PDF
button, image-upload inputs, crop/rotate controls, removal control, and JSON import.

| Scenario | Result |
| --- | --- |
| No booth image | Downloaded valid PDF |
| Valid uploaded PNG | Downloaded valid PDF |
| Large 6000 × 6000 PNG | Downloaded valid PDF (normal upload downsampling) |
| Cropped image, rotated 90° | Downloaded valid PDF |
| Remove image, then export | Downloaded valid PDF |
| Reload saved localStorage | Downloaded valid PDF |
| Import configuration with valid image | Downloaded valid PDF |
| Corrupt image in saved state / imported configuration | Specific remove/re-upload message; no download |
| Root logo URL unavailable | Fixed export succeeds using bundled SVG |

Each successful production scenario generated a PDF with all four expected
category pages. Corrupt image logging now identifies `booth image
decoding/rasterizing` with cause `Unable to decode image data.`.

- `npm test`: **49 passed**, 3 files.
- `npm run lint`: **passed**.
- `npm run build`: **passed**.
- Additional production build with `--base=/wp-content/booth-planner/`: **passed**
  (non-blocking bundle-size warning).

The source fix has not been deployed. The existing WordPress ZIP was not replaced.
