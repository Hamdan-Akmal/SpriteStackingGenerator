import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import type { ModelInfo, UpAxis } from '../types/project'

export interface LoadedModel {
  object: THREE.Object3D
  info: ModelInfo
  box: THREE.Box3
}

function countModel(object: THREE.Object3D) {
  let polygons = 0
  let objects = 0
  object.traverse((node) => {
    objects++
    if (node instanceof THREE.Mesh) {
      const geometry = node.geometry
      const position = geometry.getAttribute('position')
      const index = geometry.getIndex()
      polygons += index ? index.count / 3 : position ? position.count / 3 : 0
    }
  })
  return { polygons: Math.round(polygons), objects }
}

function orientAndNormalize(object: THREE.Object3D, upAxis: UpAxis) {
  const root = new THREE.Group()
  root.name = 'StackForgeModelRoot'
  root.add(object)
  if (upAxis === 'Z') root.rotation.x = -Math.PI / 2
  if (upAxis === 'X') root.rotation.z = Math.PI / 2
  root.updateMatrixWorld(true)

  const worldBox = new THREE.Box3().setFromObject(root)
  const center = worldBox.getCenter(new THREE.Vector3())
  root.position.sub(center)
  root.updateMatrixWorld(true)

  const centeredBox = new THREE.Box3().setFromObject(root)
  const normalizedSize = centeredBox.getSize(new THREE.Vector3())
  const longest = Math.max(normalizedSize.x, normalizedSize.y, normalizedSize.z)
  if (longest > 0) root.scale.setScalar(4 / longest)
  root.updateMatrixWorld(true)
  return root
}

export class ModelLoader {
  private readonly loadedModels = new Set<THREE.Object3D>()

  async load(files: File[], upAxis: UpAxis): Promise<LoadedModel> {
    if (!files.length) throw new Error('No model file selected')
    const primary = files.find((file) => /\.(glb|gltf|obj|fbx)$/i.test(file.name))
    if (!primary) throw new Error('Unsupported format. Accepted formats: GLB, GLTF, OBJ, and FBX.')

    const extension = primary.name.split('.').pop()?.toLowerCase()
    const url = URL.createObjectURL(primary)
    const manager = new THREE.LoadingManager()
    const objectUrls = new Map<string, string>()
    const fileUrls = new Set<string>()

    for (const file of files) {
      const fileUrl = URL.createObjectURL(file)
      fileUrls.add(fileUrl)
      objectUrls.set(file.name, fileUrl)
      objectUrls.set(file.name.replace(/^.*[\\/]/, ''), fileUrl)
    }
    manager.setURLModifier((resource) => {
      const clean = resource.replace(/^.*[\\/]/, '')
      return objectUrls.get(resource) ?? objectUrls.get(clean) ?? resource
    })

    let object: THREE.Object3D
    try {
      if (extension === 'glb' || extension === 'gltf') {
        const loader = new GLTFLoader(manager)
        const gltf = await loader.loadAsync(url)
        object = gltf.scene
      } else if (extension === 'obj') {
        object = await new OBJLoader(manager).loadAsync(url)
      } else if (extension === 'fbx') {
        object = await new FBXLoader(manager).loadAsync(url)
      } else {
        throw new Error('Unsupported format. Accepted formats: GLB, GLTF, OBJ, and FBX.')
      }
    } finally {
      URL.revokeObjectURL(url)
      fileUrls.forEach((fileUrl) => URL.revokeObjectURL(fileUrl))
    }

    object.updateMatrixWorld(true)
    const root = orientAndNormalize(object, upAxis)
    root.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(root)
    const size = box.getSize(new THREE.Vector3())
    const counts = countModel(root)
    this.loadedModels.add(root)
    return {
      object: root,
      box,
      info: {
        filename: primary.name,
        format: extension?.toUpperCase() ?? 'UNKNOWN',
        width: size.x,
        height: size.y,
        depth: size.z,
        polygonCount: counts.polygons,
        objectCount: counts.objects,
      },
    }
  }

  dispose(object: THREE.Object3D) {
    this.loadedModels.delete(object)
    object.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose()
        const materials = Array.isArray(node.material) ? node.material : [node.material]
        materials.forEach((material) => {
          Object.values(material).forEach((value) => {
            if (value instanceof THREE.Texture) value.dispose()
          })
          material.dispose()
        })
      }
    })
  }

  disposeAll() {
    for (const object of this.loadedModels) this.dispose(object)
  }
}
