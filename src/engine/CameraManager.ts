import * as THREE from 'three'
import type { ProjectSettings } from '../types/project'

type CameraSettings = Pick<
  ProjectSettings,
  'projectionMode' | 'cameraAngle' | 'cameraAzimuth' | 'cameraElevation' | 'framingMargin' | 'cameraZoom'
>

export class CameraManager {
  createForSettings(bounds: THREE.Box3, settings: CameraSettings): THREE.OrthographicCamera {
    if (settings.projectionMode === 'top-down') {
      return this.createTopDownCamera(bounds, settings.cameraAngle, settings.framingMargin, settings.cameraZoom)
    }
    return this.createObliqueCamera(
      bounds,
      settings.cameraAzimuth,
      settings.cameraElevation,
      settings.framingMargin,
      settings.cameraZoom,
      settings.projectionMode,
    )
  }

  createTopDownCamera(bounds: THREE.Box3, azimuthDegrees: number, margin = 1.2, zoom = 1): THREE.OrthographicCamera {
    const size = bounds.getSize(new THREE.Vector3())
    const center = bounds.getCenter(new THREE.Vector3())
    const angle = THREE.MathUtils.degToRad(azimuthDegrees)
    const horizontalWidth = Math.abs(Math.cos(angle)) * size.x + Math.abs(Math.sin(angle)) * size.z
    const horizontalDepth = Math.abs(Math.sin(angle)) * size.x + Math.abs(Math.cos(angle)) * size.z
    const framingMargin = THREE.MathUtils.clamp(margin, 1, 3)
    const framingZoom = THREE.MathUtils.clamp(zoom, 0.5, 2)
    const extent = Math.max(horizontalWidth, horizontalDepth, 0.01) * framingMargin / framingZoom
    const distance = Math.max(size.y, extent) + 1
    const camera = new THREE.OrthographicCamera(
      -extent / 2,
      extent / 2,
      extent / 2,
      -extent / 2,
      0.01,
      distance * 2 + size.y,
    )

    camera.position.set(center.x, bounds.max.y + distance, center.z)
    camera.up.set(Math.sin(angle), 0, -Math.cos(angle))
    camera.lookAt(center)
    camera.updateMatrixWorld(true)
    camera.updateProjectionMatrix()
    camera.userData.stackForgeFraming = {
      bounds: {
        left: camera.left,
        right: camera.right,
        top: camera.top,
        bottom: camera.bottom,
        near: camera.near,
        far: camera.far,
      },
      horizontalWidth,
      horizontalDepth,
      margin: framingMargin,
      zoom: framingZoom,
      projectionMode: 'top-down',
      azimuthDegrees,
      elevationDegrees: 90,
      frameWidth: extent,
      frameHeight: extent,
      sourceBounds: bounds.clone(),
    }
    return camera
  }

  createObliqueCamera(
    bounds: THREE.Box3,
    azimuthDegrees: number,
    elevationDegrees: number,
    margin = 1.2,
    zoom = 1,
    projectionMode: 'isometric' | 'custom' = 'isometric',
    sharedFrameExtent?: number,
  ): THREE.OrthographicCamera {
    const center = bounds.getCenter(new THREE.Vector3())
    const size = bounds.getSize(new THREE.Vector3())
    const azimuth = THREE.MathUtils.degToRad(azimuthDegrees)
    const elevation = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(elevationDegrees, 1, 89))
    const direction = new THREE.Vector3(
      Math.sin(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      Math.cos(azimuth) * Math.cos(elevation),
    ).normalize()
    const distance = Math.max(size.length() * 2, 1)
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, distance * 3 + size.length())
    camera.position.copy(center).addScaledVector(direction, distance)
    camera.up.set(0, 1, 0)
    camera.lookAt(center)
    camera.updateMatrixWorld(true)

    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)
    const projectedBounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          const offset = new THREE.Vector3(x, y, z).sub(center)
          const projectedX = offset.dot(right)
          const projectedY = offset.dot(up)
          projectedBounds.minX = Math.min(projectedBounds.minX, projectedX)
          projectedBounds.maxX = Math.max(projectedBounds.maxX, projectedX)
          projectedBounds.minY = Math.min(projectedBounds.minY, projectedY)
          projectedBounds.maxY = Math.max(projectedBounds.maxY, projectedY)
        }
      }
    }

    const projectedWidth = projectedBounds.maxX - projectedBounds.minX
    const projectedHeight = projectedBounds.maxY - projectedBounds.minY
    const framingMargin = THREE.MathUtils.clamp(margin, 1, 3)
    const framingZoom = THREE.MathUtils.clamp(zoom, 0.5, 2)
    const extent = sharedFrameExtent ?? Math.max(projectedWidth, projectedHeight, 0.01) * framingMargin / framingZoom
    camera.left = -extent / 2
    camera.right = extent / 2
    camera.top = extent / 2
    camera.bottom = -extent / 2
    camera.updateProjectionMatrix()
    camera.userData.stackForgeFraming = {
      bounds: {
        left: camera.left,
        right: camera.right,
        top: camera.top,
        bottom: camera.bottom,
        near: camera.near,
        far: camera.far,
      },
      horizontalWidth: projectedWidth,
      horizontalDepth: projectedHeight,
      margin: framingMargin,
      zoom: framingZoom,
      projectionMode,
      azimuthDegrees,
      elevationDegrees: THREE.MathUtils.radToDeg(elevation),
      frameWidth: extent,
      frameHeight: extent,
      sourceBounds: bounds.clone(),
    }
    return camera
  }

  getObliqueFrameExtent(
    bounds: THREE.Box3,
    azimuths: number[],
    elevationDegrees: number,
    margin: number,
    zoom: number,
    projectionMode: 'isometric' | 'custom',
  ) {
    if (!azimuths.length) throw new Error('At least one camera azimuth is required for directional framing')
    return Math.max(...azimuths.map((azimuth) => {
      const camera = this.createObliqueCamera(bounds, azimuth, elevationDegrees, margin, zoom, projectionMode)
      return camera.right - camera.left
    }))
  }

  createSideDiagnosticCamera(bounds: THREE.Box3): THREE.OrthographicCamera {
    const size = bounds.getSize(new THREE.Vector3())
    const center = bounds.getCenter(new THREE.Vector3())
    const extent = Math.max(size.x, size.y, 0.01) * 1.12
    const camera = new THREE.OrthographicCamera(-extent / 2, extent / 2, extent / 2, -extent / 2, 0.01, Math.max(size.z, extent) * 4 + 1)
    camera.position.set(center.x, center.y, bounds.max.z + Math.max(size.z, extent))
    camera.up.set(0, 1, 0)
    camera.lookAt(center)
    camera.updateMatrixWorld(true)
    camera.updateProjectionMatrix()
    return camera
  }
}
