import type { ProjectSettings } from '../types/project'

export function getEffectiveRenderResolution(settings: ProjectSettings) {
  const finalResolution = Math.max(settings.pixelResolution, settings.tileWidth, settings.tileHeight)
  const supersampling = settings.supersampling || 1
  const requestedResolution = Math.max(settings.renderResolution, finalResolution * supersampling)
  return Math.max(64, Math.min(2048, Math.floor(requestedResolution)))
}
