# Species Asset Import Pipeline

This package audits a species resource bundle before anything is admitted to the runtime `SpeciesManifest`. It deliberately produces suggestions rather than changing the live application.

## Input package

Place source files under `incoming-anatomy-assets/<species-id>/`. Supported model formats are OBJ, FBX, GLB, GLTF, STL, and PLY. Use system-based names such as `skeleton.obj`, `organs.glb`, `skin.fbx`, `arteries.ply`, or `superficial_muscles.gltf`.

Every package must also contain:

- `SOURCE.txt`: `Source URL`, `Author`, and `Institution` fields.
- `LICENSE.txt`: `License`, `Modification Permission`, and `Redistribution Permission` fields.
- `ATTRIBUTION.txt`: the attribution text required by the source.

Missing or incomplete license evidence results in `candidate-blocked`.

## Run an inspection

```text
npm run import:species -- <species-id> [input-root]
```

The command creates `<input-root>/<species-id>/reports/` containing technical, coordinate, conversion, license, manifest-suggestion, capability-suggestion, and Markdown import reports. It never writes or overwrites the runtime `SpeciesManifest`.

## Conversion gate

`CoordinateAnalyzer` does not infer anatomical direction from shape. Unknown up axis, forward axis, handedness, or unit scale is marked `review-required`. `BlenderConverter` only accepts a reviewed coordinate report, applies one common root conversion, preserves relative structure positions, and never centers meshes separately. Until that review occurs, `conversion-report.json` records `not-run` rather than pretending that a candidate GLB was created.

The Blender 5.2 worker is `work/blender-species-convert.py`. Converted GLBs must pass `GLBValidator` before manual promotion to the candidate directory.

## Promotion levels

- `blocked`: licensing or technical defect.
- `candidate`: technically usable and licensed, not medically reviewed.
- `reviewed`: structures reviewed by a human.
- `production`: explicitly approved for release.

Generated capability and manifest files are review proposals only. A reviewer must verify medical structure mapping and approve any runtime manifest change.
