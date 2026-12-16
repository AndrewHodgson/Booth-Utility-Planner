export const MAX_RENDER_UPLOAD_MB = 10

export type CropPixels = {
  x: number
  y: number
  width: number
  height: number
}

export type ImageOutputSize = {
  width: number
  height: number
}

function getRadianAngle(degrees: number) {
  return (degrees * Math.PI) / 180
}

function getRotatedSize(width: number, height: number, rotation: number) {
  const radians = getRadianAngle(rotation)

  return {
    width: Math.abs(Math.cos(radians) * width) + Math.abs(Math.sin(radians) * height),
    height: Math.abs(Math.sin(radians) * width) + Math.abs(Math.cos(radians) * height),
  }
}

function loadImage(imageSrc: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()

    image.addEventListener('load', () => resolve(image), { once: true })
    image.addEventListener('error', (event) => {
      reject(new Error('Unable to decode image data.', { cause: event }))
    }, { once: true })
    image.src = imageSrc
  })
}

export async function createCroppedImageDataUrl(
  imageSrc: string,
  cropPixels: CropPixels,
  outputSize: ImageOutputSize,
  rotation = 0,
) {
  const image = await loadImage(imageSrc)
  const { naturalWidth, naturalHeight } = image
  const rotatedSize = getRotatedSize(naturalWidth, naturalHeight, rotation)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')

  if (!context || cropPixels.width < 1 || cropPixels.height < 1) {
    throw new Error('Unable to crop image.')
  }

  canvas.width = outputSize.width
  canvas.height = outputSize.height
  // Crop in the rotated image's coordinates without allocating a full-size second canvas.
  context.scale(canvas.width / cropPixels.width, canvas.height / cropPixels.height)
  context.translate(rotatedSize.width / 2 - cropPixels.x, rotatedSize.height / 2 - cropPixels.y)
  context.rotate(getRadianAngle(rotation))
  context.drawImage(image, -naturalWidth / 2, -naturalHeight / 2)

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92)
  if (dataUrl === 'data:,') {
    throw new Error('Unable to encode cropped background image.')
  }
  return dataUrl
}

export async function createFadedImageDataUrl(
  imageSrc: string,
  opacity: number,
  outputSize: ImageOutputSize,
) {
  if (!Number.isFinite(outputSize.width) || !Number.isFinite(outputSize.height) ||
    outputSize.width < 1 || outputSize.height < 1) {
    throw new Error('Invalid background image output dimensions.')
  }
  const image = await loadImage(imageSrc)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')

  if (!context) {
    throw new Error('Unable to prepare background image.')
  }

  canvas.width = outputSize.width
  canvas.height = outputSize.height
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.globalAlpha = opacity
  context.drawImage(image, 0, 0, canvas.width, canvas.height)

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92)
  if (dataUrl === 'data:,') {
    throw new Error('Unable to encode background image: canvas size is unsupported.')
  }
  return dataUrl
}
