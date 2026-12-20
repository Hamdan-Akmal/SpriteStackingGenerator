# StackForge

StackForge converts GLB, GLTF, OBJ, and FBX models into transparent horizontal sprite stacks in the browser. Model loading, rendering, pixel processing, and PNG/JSON/ZIP export stay local.

## Run locally

```sh
npm install
npm run dev
```

Use **Import Model**, configure the settings, then click **Generate Spritesheet**. StackForge first renders the original viewport plus the first, middle, and last raw slices. Inspect the render and alpha previews; full generation remains blocked if a diagnostic slice is empty or the diagnostic images are identical. Continue from that dialog to render and pack every layer.

## Camera and directional generation

The **Camera Projection** setting supports Top-Down, Isometric, and Custom Angle views. Top-Down keeps the single-direction workflow. Isometric and Custom Angle also allow generating one selected direction or all eight horizontal directions. The viewport and camera settings stay synchronized: orbit or zoom in the viewport to update the settings, or change azimuth, elevation, or zoom in the settings to update the viewport. Reset Camera returns to the selected projection's default view.

The default direction convention uses +Z as North at 0°, with azimuth increasing toward +X. Choose another model forward axis if its facing direction differs. Directional results can be browsed and reconstructed independently; the combined atlas is a separate export containing one spritesheet group per direction. PNG, JSON metadata, and ZIP exports include the generated directional outputs and camera information.

## Slice rendering

The loader wraps the imported scene in a normalization root, applies the selected source up-axis, updates world matrices, and computes bounds with `THREE.Box3.setFromObject`. Each slice uses world-space Y bounds and two world-space clipping planes. Their positive half-spaces represent `y >= bottom` and `y <= top`; union clipping discards geometry outside either boundary. The same fixed orthographic camera looks straight down Y for previews and every slice. It is centered above the model and frames the transformed X/Z footprint, with a configurable margin that is independent of model height. Viewport grid and axis helpers are hidden during slice capture.

Oblique directional captures preserve the same horizontal world-Y slicing planes and shared frame extent; only the camera azimuth changes between directions. Reconstructed directional previews use camera-matrix-projected layer offsets so oblique stacks are not aligned with the top-down offset rule.

The reconstruction quality controls keep nominal slice centers and spacing fixed while optionally expanding each clipping interval symmetrically (1.05× by default) to reduce raster seams. Supersampling selects a 1×, 2×, or 4× intermediate render relative to the final tile size, subject to the configured minimum render resolution and the 2048-pixel limit. Optional pixel snapping rounds absolute projected offsets against one shared model-center origin; it never accumulates per-layer rounding. Reconstruction smoothing affects only the preview; exported sheets use the selected nearest-neighbour option regardless of whether pixel palette reduction is enabled.

The layer diagnostics compare consecutive slices, show each alpha mask and projected offset, and composite the pair with candidate enclosed transparent pixels highlighted in orange. These are inspection marks only: the final output does not fill transparent pixels, and genuine openings remain transparent. Reconstruction preserves partial edge alpha and composites transparent layers without depth-writing those edges.

The renderer generates caps by intersecting transformed mesh triangles with the two horizontal slice boundaries, joining the resulting contours, and triangulating the closed sections. Original mesh materials and textures remain in use for the model surfaces; cap faces use the source material's base color (without reusing its UV texture map). Skinned models render their current pose; GLTF animation clips are not played during generation.

The diagnostics show the original model from the viewport, top-down and side cameras, plus first/quarter/middle/three-quarter/last slice renders with alpha, boundary-plane values, world bounds, camera bounds and render-target dimensions. Full generation is blocked for empty or identical diagnostic output and warns when slice coverage is unusually low.

## Checks

```sh
npm run build
```

## Production build and GitHub Pages

Install the locked dependencies and run the local development server:

```sh
npm ci
npm run dev
```

Create a production build with `npm run build`. The build runs the TypeScript project checks and writes the static site to `dist/`. Its base path is derived from `GITHUB_REPOSITORY` in GitHub Actions; local builds use this repository's `SpriteaStackingGenerator` Pages path. ZIP packaging is loaded only when a ZIP export is requested.

The included GitHub Actions workflow deploys pushes to `main` and can also be started manually from the Actions tab. In the repository's **Settings → Pages**, set the build and deployment source to **GitHub Actions**. The first deployment will be available at `https://hamdan-akmal.github.io/SpriteaStackingGenerator/`.

StackForge processes imported models in the browser and does not require a backend. Use a current Chrome, Edge, or Firefox release with WebGL enabled; hardware acceleration is recommended. GLTF models that reference external files should be imported with their companion files selected together.

The primary regression model `old_man_psx.glb` is imported locally from the workspace owner's Downloads folder during browser verification; it is not copied into the project.
