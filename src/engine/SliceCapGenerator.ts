import * as THREE from 'three'

interface Point2 {
  x: number
  z: number
  u: number
  v: number
}

interface IntersectionPoint {
  position: THREE.Vector3
  uv: THREE.Vector2
}

interface Contour {
  points: Point2[]
  area: number
  parent: number | null
  depth: number
}

function polygonArea(points: Point2[]) {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const current = points[i]
    const next = points[(i + 1) % points.length]
    area += current.x * next.z - next.x * current.z
  }
  return area / 2
}

function containsPoint(polygon: Point2[], point: Point2) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]
    const b = polygon[j]
    if ((a.z > point.z) !== (b.z > point.z) &&
      point.x < ((b.x - a.x) * (point.z - a.z)) / (b.z - a.z) + a.x) {
      inside = !inside
    }
  }
  return inside
}

function getBaseColorMap(material: THREE.Material): THREE.Texture | null {
  if (
    material instanceof THREE.MeshBasicMaterial ||
    material instanceof THREE.MeshLambertMaterial ||
    material instanceof THREE.MeshPhongMaterial ||
    material instanceof THREE.MeshStandardMaterial ||
    material instanceof THREE.MeshToonMaterial ||
    material instanceof THREE.MeshMatcapMaterial
  ) return material.map
  return null
}

function interpolateUv(
  first: THREE.Vector2,
  second: THREE.Vector2,
  amount: number,
  texture: THREE.Texture | null,
) {
  let deltaU = second.x - first.x
  let deltaV = second.y - first.y
  if (texture?.wrapS === THREE.RepeatWrapping) {
    if (deltaU > 0.5) deltaU -= 1
    else if (deltaU < -0.5) deltaU += 1
  }
  if (texture?.wrapT === THREE.RepeatWrapping) {
    if (deltaV > 0.5) deltaV -= 1
    else if (deltaV < -0.5) deltaV += 1
  }
  return new THREE.Vector2(first.x + deltaU * amount, first.y + deltaV * amount)
}

type MaterialWithClipping = THREE.Material & {
  clippingPlanes: THREE.Plane[] | null
  clipIntersection: boolean
  clipShadows: boolean
}

function hasClippingProperties(material: THREE.Material): material is MaterialWithClipping {
  return 'clippingPlanes' in material
}

export class SliceCapGenerator {
  createBoundaryCaps(object: THREE.Object3D, y: number, epsilon: number): THREE.Mesh[] {
    object.updateMatrixWorld(true)
    const caps: THREE.Mesh[] = []

    object.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      if (node instanceof THREE.SkinnedMesh) node.skeleton.update()
      const geometry = node.geometry
      const position = geometry.getAttribute('position')
      const uvAttribute = geometry.getAttribute('uv')
      if (!position || position.count < 3) return
      const index = geometry.getIndex()
      const sourceMaterial = Array.isArray(node.material) ? node.material[0] : node.material
      const texture = getBaseColorMap(sourceMaterial)
      const vertexCount = index ? index.count : position.count
      const world = new Array<THREE.Vector3>(position.count)
      const local = new THREE.Vector3()
      for (let vertex = 0; vertex < position.count; vertex++) {
        node.getVertexPosition(vertex, local)
        world[vertex] = local.clone().applyMatrix4(node.matrixWorld)
      }

      const segments: Array<[Point2, Point2]> = []
      const a = new THREE.Vector3()
      const b = new THREE.Vector3()
      const intersectionPoints: IntersectionPoint[] = []
      const getVertexUv = (vertexIndex: number) => uvAttribute
        ? new THREE.Vector2(uvAttribute.getX(vertexIndex), uvAttribute.getY(vertexIndex))
        : new THREE.Vector2()
      for (let offset = 0; offset + 2 < vertexCount; offset += 3) {
        const ai = index ? index.getX(offset) : offset
        const bi = index ? index.getX(offset + 1) : offset + 1
        const ci = index ? index.getX(offset + 2) : offset + 2
        const triangle = [world[ai], world[bi], world[ci]]
        const triangleIndices = [ai, bi, ci]
        intersectionPoints.length = 0
        for (let edge = 0; edge < 3; edge++) {
          const first = triangle[edge]
          const second = triangle[(edge + 1) % 3]
          const firstIndex = triangleIndices[edge]
          const secondIndex = triangleIndices[(edge + 1) % 3]
          const firstDistance = first.y - y
          const secondDistance = second.y - y
          if (Math.abs(firstDistance) <= epsilon) {
            intersectionPoints.push({ position: first, uv: getVertexUv(firstIndex) })
          }
          if ((firstDistance < -epsilon && secondDistance > epsilon) ||
            (firstDistance > epsilon && secondDistance < -epsilon)) {
            const t = firstDistance / (firstDistance - secondDistance)
            intersectionPoints.push({
              position: a.copy(first).lerp(b.copy(second), t).clone(),
              uv: interpolateUv(getVertexUv(firstIndex), getVertexUv(secondIndex), t, texture),
            })
          }
        }

        const unique: IntersectionPoint[] = []
        for (const point of intersectionPoints) {
          if (!unique.some((candidate) => candidate.position.distanceToSquared(point.position) <= epsilon * epsilon)) {
            unique.push(point)
          }
        }
        if (unique.length >= 2) {
          let farthestA = unique[0]
          let farthestB = unique[1]
          let farthestDistance = farthestA.position.distanceToSquared(farthestB.position)
          for (let i = 0; i < unique.length; i++) {
            for (let j = i + 1; j < unique.length; j++) {
              const distance = unique[i].position.distanceToSquared(unique[j].position)
              if (distance > farthestDistance) {
                farthestDistance = distance
                farthestA = unique[i]
                farthestB = unique[j]
              }
            }
          }
          if (farthestDistance > epsilon * epsilon) {
            segments.push([
              { x: farthestA.position.x, z: farthestA.position.z, u: farthestA.uv.x, v: farthestA.uv.y },
              { x: farthestB.position.x, z: farthestB.position.z, u: farthestB.uv.x, v: farthestB.uv.y },
            ])
          }
        }
      }

      if (!segments.length) return
      const quantize = (point: Point2) => `${Math.round(point.x / epsilon)},${Math.round(point.z / epsilon)}`
      const points = new Map<string, Point2>()
      const adjacency = new Map<string, Set<string>>()
      const edgeKeys = new Set<string>()
      for (const [first, second] of segments) {
        const firstKey = quantize(first)
        const secondKey = quantize(second)
        if (firstKey === secondKey) continue
        if (!points.has(firstKey)) points.set(firstKey, first)
        if (!points.has(secondKey)) points.set(secondKey, second)
        if (!adjacency.has(firstKey)) adjacency.set(firstKey, new Set())
        if (!adjacency.has(secondKey)) adjacency.set(secondKey, new Set())
        adjacency.get(firstKey)?.add(secondKey)
        adjacency.get(secondKey)?.add(firstKey)
        edgeKeys.add(firstKey < secondKey ? `${firstKey}|${secondKey}` : `${secondKey}|${firstKey}`)
      }

      const contours: Contour[] = []
      while (edgeKeys.size) {
        const edge = edgeKeys.values().next().value as string | undefined
        if (!edge) break
        const [start, next] = edge.split('|')
        edgeKeys.delete(edge)
        const contourKeys = [start, next]
        let previous = start
        let current = next
        for (let steps = 0; steps < segments.length + 2; steps++) {
          if (current === start) break
          const neighbor = [...(adjacency.get(current) ?? [])].find((candidate) => candidate !== previous &&
            edgeKeys.has(current < candidate ? `${current}|${candidate}` : `${candidate}|${current}`))
          if (!neighbor) break
          edgeKeys.delete(current < neighbor ? `${current}|${neighbor}` : `${neighbor}|${current}`)
          previous = current
          current = neighbor
          contourKeys.push(current)
        }
        if (current !== start || contourKeys.length < 4) continue
        contourKeys.pop()
        const contourPoints = contourKeys.map((key) => points.get(key)).filter((point): point is Point2 => point !== undefined)
        const area = polygonArea(contourPoints)
        if (contourPoints.length >= 3 && Math.abs(area) > epsilon * epsilon) {
          contours.push({ points: contourPoints, area, parent: null, depth: 0 })
        }
      }

      if (!contours.length) return
      contours.sort((left, right) => Math.abs(right.area) - Math.abs(left.area))
      for (let i = 0; i < contours.length; i++) {
        let parent: number | null = null
        for (let candidate = 0; candidate < i; candidate++) {
          if (!containsPoint(contours[candidate].points, contours[i].points[0])) continue
          if (parent === null || Math.abs(contours[candidate].area) < Math.abs(contours[parent].area)) parent = candidate
        }
        contours[i].parent = parent
        contours[i].depth = parent === null ? 0 : contours[parent].depth + 1
      }

      const vertices: number[] = []
      const uvs: number[] = []
      const faceIndices: number[] = []
      for (let i = 0; i < contours.length; i++) {
        const outer = contours[i]
        if (outer.depth % 2 !== 0) continue
        const holes = contours.filter((contour) => contour.parent === i && contour.depth === outer.depth + 1)
        const outerPoints = outer.points.map((point) => new THREE.Vector2(point.x, point.z))
        const holePoints = holes.map((hole) => hole.points.map((point) => new THREE.Vector2(point.x, point.z)))
        const faces = THREE.ShapeUtils.triangulateShape(outerPoints, holePoints)
        const allPoints = [outer.points, ...holes.map((hole) => hole.points)].flat()
        const base = vertices.length / 3
        allPoints.forEach((point) => {
          vertices.push(point.x, y, point.z)
          uvs.push(point.u, point.v)
        })
        for (const face of faces) {
          const p0 = allPoints[face[0]]
          const p1 = allPoints[face[1]]
          const p2 = allPoints[face[2]]
          const normalY = (p1.z - p0.z) * (p2.x - p0.x) - (p1.x - p0.x) * (p2.z - p0.z)
          const [i0, i1, i2] = normalY > 0
            ? [face[0], face[1], face[2]]
            : [face[0], face[2], face[1]]
          faceIndices.push(base + i0, base + i1, base + i2)
        }
      }

      if (!faceIndices.length) return
      const capGeometry = new THREE.BufferGeometry()
      capGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
      capGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
      capGeometry.setIndex(faceIndices)
      capGeometry.computeVertexNormals()
      const capMaterial = this.createCapMaterial(sourceMaterial)
      const cap = new THREE.Mesh(capGeometry, capMaterial)
      cap.frustumCulled = false
      cap.renderOrder = 1
      cap.userData.stackForgeSliceCap = true
      caps.push(cap)
    })

    return caps
  }

  private createCapMaterial(source: THREE.Material): THREE.Material {
    const material = source.clone()
    material.side = THREE.DoubleSide
    if (material instanceof THREE.MeshStandardMaterial) {
      material.normalMap = null
      material.vertexColors = false
    }
    if (hasClippingProperties(material)) {
      material.clippingPlanes = null
      material.clipIntersection = false
      material.clipShadows = false
    }
    material.needsUpdate = true
    return material
  }
}
