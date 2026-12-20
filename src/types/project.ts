export type UpAxis = 'Y' | 'Z' | 'X'
export type SliceOrder = 'bottom_to_top' | 'top_to_bottom'
export type PaletteMode = 'original' | '16' | '32' | '64' | 'custom'
export type ProjectionMode = 'top-down' | 'isometric' | 'custom'
export type GenerationMode = 'single' | 'eight-directions'
export type SpriteDirection = 'north' | 'north_east' | 'east' | 'south_east' | 'south' | 'south_west' | 'west' | 'north_west'
export type ModelForwardAxis = '+Z' | '-Z' | '+X' | '-X'

export interface ModelInfo {
  filename: string
  format: string
  width: number
  height: number
  depth: number
  polygonCount: number
  objectCount: number
}

export interface ProjectSettings {
  upAxis: UpAxis
  sliceCount: number
  sliceThickness: number
  sliceOverlap: number
  verticalOffset: number
  order: SliceOrder
  renderResolution: number
  supersampling: 1 | 2 | 4
  pixelSnapping: boolean
  reconstructionSmoothing: boolean
  layerAlignmentCorrection: boolean
  projectionMode: ProjectionMode
  generationMode: GenerationMode
  cameraAngle: number
  cameraAzimuth: number
  cameraElevation: number
  framingMargin: number
  cameraZoom: number
  startingDirection: SpriteDirection
  modelForwardAxis: ModelForwardAxis
  directionGroupColumns: number
  orthographic: boolean
  lightingIntensity: number
  ambientIntensity: number
  exposure: number
  shadows: boolean
  transparentBackground: boolean
  backgroundColor: string
  pixelResolution: number
  pixelationEnabled: boolean
  paletteMode: PaletteMode
  paletteSize: number
  dithering: boolean
  nearestNeighbor: boolean
  pixelSharpness: number
  columns: number
  rows: number
  padding: number
  tileWidth: number
  tileHeight: number
  modelPosition: { x: number; y: number; z: number }
  modelScale: number
}

export interface GeneratedSlice {
  index: number
  bottom: number
  top: number
  nominalBottom: number
  nominalTop: number
  overlapFactor: number
  verticalOffset: number
  canvas: HTMLCanvasElement
  width: number
  height: number
  alphaCoverage: number
  renderTargetWidth: number
  renderTargetHeight: number
  drawingBufferWidth: number
  drawingBufferHeight: number
  pixelRatio: number
  clipping: {
    lowerNormal: { x: number; y: number; z: number }
    lowerConstant: number
    upperNormal: { x: number; y: number; z: number }
    upperConstant: number
    coordinateSpace: 'world'
  }
  boundsIntersection: boolean
  capMeshCount: number
  capTriangleCount: number
  frameWidth: number
  frameHeight: number
  frameCenterX: number
  frameCenterY: number
  frameCenterZ: number
  frameAngle: number
  stackVerticalPosition: number
  projectionMode: ProjectionMode
  normalizedAroundSlice: boolean
  cameraQuaternion: { x: number; y: number; z: number; w: number }
  projectedLayerOffset: { x: number; y: number }
  cameraDepthOffset: number
}

export interface SliceDiagnosticReport {
  modelPreview: HTMLCanvasElement
  topPreview: HTMLCanvasElement
  sidePreview: HTMLCanvasElement
  slices: GeneratedSlice[]
  bounds: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }
  dimensions: { width: number; height: number; depth: number; center: { x: number; y: number; z: number } }
  camera: {
    projectionMode: ProjectionMode
    azimuthDegrees: number
    elevationDegrees: number
    position: { x: number; y: number; z: number }
    up: { x: number; y: number; z: number }
    direction: { x: number; y: number; z: number }
    orthographicBounds: { left: number; right: number; top: number; bottom: number; near: number; far: number }
    horizontalWidth: number
    horizontalDepth: number
    margin: number
    zoom: number
    renderTarget: { width: number; height: number; pixelRatio: number; drawingBufferWidth: number; drawingBufferHeight: number; canvasWidth: number; canvasHeight: number }
  }
  warnings: string[]
  canContinue: boolean
}

export interface SheetAsset {
  url: string
  blob: Blob
  columns: number
  rows: number
  width: number
  height: number
}

export interface DirectionalOutput {
  direction: SpriteDirection
  label: string
  azimuth: number
  slices: GeneratedSlice[]
  sheet: SheetAsset
  comparisonPreview: HTMLCanvasElement
}

export interface OrbitCameraState {
  azimuth: number
  elevation: number
  zoom: number
}
