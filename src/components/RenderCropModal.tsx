import { useState } from 'react'
import Cropper from 'react-easy-crop'
import type { Area } from 'react-easy-crop'
import { RotateCcw, RotateCw } from 'lucide-react'
import { createCroppedImageDataUrl } from '../utils/cropImage'
import type { RenderCropRequest } from '../App'

export function RenderCropModal({
  cropRequest,
  onApply,
  onCancel,
}: {
  cropRequest: RenderCropRequest
  onApply: (dataUrl: string, wasCropped: boolean) => void
  onCancel: () => void
}) {
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null)
  const [isApplying, setIsApplying] = useState(false)
  const [error, setError] = useState('')

  async function applyCrop() {
    if (!croppedAreaPixels) {
      return
    }

    setIsApplying(true)
    setError('')

    try {
      const dataUrl = await createCroppedImageDataUrl(
        cropRequest.imageSrc,
        croppedAreaPixels,
        {
          width: cropRequest.outputWidth,
          height: cropRequest.outputHeight,
        },
        rotation,
      )

      const { x, y, width, height } = croppedAreaPixels
      const wasCropped = rotation !== 0 || x !== 0 || y !== 0 ||
        width !== cropRequest.width || height !== cropRequest.height
      onApply(dataUrl, wasCropped)
    } catch {
      setError('Unable to prepare that image. Please try a different file.')
    } finally {
      setIsApplying(false)
    }
  }

  return (
    <div className="modal-backdrop crop-modal-backdrop" role="presentation">
      <section
        className="crop-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="crop-modal-title"
      >
        <div className="modal-heading crop-modal-heading">
          <p className="eyebrow">Booth Image Upload</p>
          <h1 id="crop-modal-title">Crop and rotate background image</h1>
          <p>
            The crop fits your {cropRequest.boothWidth} ft x {cropRequest.boothDepth} ft booth grid.
            Reposition, zoom, or rotate if needed, then choose Use Image.
          </p>
        </div>

        <div className="crop-stage" inert={isApplying}>
          <Cropper
            image={cropRequest.imageSrc}
            crop={crop}
            zoom={zoom}
            rotation={rotation}
            aspect={cropRequest.aspect}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropAreaChange={(_, nextCroppedAreaPixels) =>
              setCroppedAreaPixels(nextCroppedAreaPixels)
            }
          />
        </div>

        <label className="zoom-control">
          <span>Zoom</span>
          <input
            type="range"
            min="1"
            max="3"
            step="0.01"
            value={zoom}
            disabled={isApplying}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
        </label>

        {error && <p className="upload-error" role="alert">{error}</p>}

        <div className="modal-actions crop-modal-actions">
          <div className="crop-action-group" aria-label="Image rotation controls">
            <button
              type="button"
              className="secondary-button"
              disabled={isApplying}
              onClick={() => setRotation((current) => (current + 270) % 360)}
            >
              <RotateCcw size={15} />
              Rotate Left
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={isApplying}
              onClick={() => setRotation((current) => (current + 90) % 360)}
            >
              <RotateCw size={15} />
              Rotate Right
            </button>
          </div>
          <div className="crop-action-group">
            <button
              type="button"
              className="primary-button"
              onClick={applyCrop}
              disabled={isApplying || !croppedAreaPixels}
            >
              {isApplying ? 'Applying...' : 'Use Image'}
            </button>
            <button type="button" className="secondary-button" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
