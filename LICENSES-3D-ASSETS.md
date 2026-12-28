# 3D 模型授权记录

下列占位文件均由项目本地脚本 `work/generate-anatomy-placeholder.mjs` 生成，仅用于技术验证，不代表真实医学结构。来源与作者为本项目，原始地址不适用，允许修改和商业使用，无署名要求；导入日期为 2026-08-05，未进行外部模型压缩或改造。

| 文件名 | 来源 | 作者/组织 | 原始地址 | 许可证 | 可修改 | 可商用 | 需署名 | 是否压缩/修改 | 导入日期 | Placeholder |
|---|---|---|---|---|---|---|---|---|---|---|
| skin_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |
| superficial_muscles_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |
| deep_muscles_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |
| skeleton_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |
| organs_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |
| heart_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |
| arteries_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |
| veins_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |
| respiratory_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |
| digestive_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |
| nervous_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |
| urinary_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |
| lymphatic_placeholder.glb | 本地生成脚本 | ANATOMIA 项目 | 不适用 | 项目自有 | 是 | 是 | 否 | 脚本生成 | 2026-08-05 | 是 |

没有完整来源、许可证、修改权和商用权信息的正式模型不得加入生产清单。

## BodyParts3D skeleton candidate

- Files: `bodyparts3d_skeleton_smoke_candidate.glb`, `bodyparts3d_skeleton_candidate.glb`
- Source: BodyParts3D Release 4.0, polygon reduction rate 99%
- Publisher: The Database Center for Life Science, Research Organization of Information and Systems
- License: Creative Commons Attribution 4.0 International (CC BY 4.0)
- Attribution: BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.
- Asset level: `candidate`; technical smoke test only, not medically reviewed or production-approved.
- Conversion: official OBJ element files converted to GLB with Blender 5.2.0 LTS; uniform millimeter-to-meter scale `0.001`; original shared coordinates preserved.

## BodyParts3D multi-system candidates

The same CC BY 4.0 source, attribution, conversion transform, and `candidate` restriction apply to:

- `bodyparts3d_skin_candidate.glb`
- `bodyparts3d_superficial_muscles_candidate.glb`
- `bodyparts3d_deep_muscles_candidate.glb`
- `bodyparts3d_organs_candidate.glb`
- `bodyparts3d_heart_candidate.glb`
- `bodyparts3d_arteries_candidate.glb`
- `bodyparts3d_veins_candidate.glb`
- `bodyparts3d_respiratory_candidate.glb`
- `bodyparts3d_digestive_candidate.glb`
- `bodyparts3d_nervous_candidate.glb`
- `bodyparts3d_urinary_candidate.glb`
- `bodyparts3d_lymphatic_candidate.glb`

These files are engineering candidates, not medically reviewed assets. Conservative automated classification leaves uncertain source objects in the intake `unclassified` report.
# NIH 3D Frog Dissection Kit

- Entry: 3DPX-000268, version 2
- Creator: Meghan McCarthy
- Source: https://3d.nih.gov/entries/3DPX-000268
- License: CC BY
- Imported files: `frog_body_candidate.glb`, `frog_organs_candidate.glb`
- Product status: technical `candidate`, completeness `partial`
- Modifications: node names and metadata added; source geometry and shared coordinates preserved; common millimetre-to-metre root scale is applied at runtime.
- Limitation: body shell plus one combined six-organ assembly only; no skeleton, muscles, circulation, or nervous system.

# NIH 3D Rat Skeleton

- Entry: 3DPX-000361, version 2
- Creator: rednasnai
- Source: https://3d.nih.gov/entries/3dpx-000361
- License: CC BY
- Imported file: `rat_skeleton_candidate.glb`
- Product status: technical `candidate`, completeness `partial`, skeleton-only
- Modifications: repaired the active scene reference and added a structure name, species namespace, capability metadata, and attribution; source geometry, material, node transform, and coordinates are unchanged; millimetre-to-metre root scale is applied once at runtime.
- Limitation: one connected Skeleton Mesh with no authoritative per-bone names; no skin, muscle, organ, circulation, or nervous-system assets are included.
