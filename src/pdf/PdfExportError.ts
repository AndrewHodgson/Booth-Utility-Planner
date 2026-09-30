const messages = {
  'booth-image': 'PDF export failed because the booth image could not be processed. Please remove and re-upload the booth image.',
  logo: 'PDF export failed because the SourceOne logo could not be processed. Please reload the page and try again.',
}

export class PdfExportError extends Error {
  readonly userMessage: string

  constructor(kind: keyof typeof messages, stage: string, cause: unknown) {
    super(`PDF export failed during ${stage}.`, { cause })
    this.name = 'PdfExportError'
    this.userMessage = messages[kind]
  }
}

export function getPdfExportErrorMessage(error: unknown) {
  return error instanceof PdfExportError
    ? error.userMessage
    : 'PDF export failed. Please try again.'
}
