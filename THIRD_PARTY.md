# 模型来源与第三方组件

[MIT 许可证](LICENSE)适用于 ANATOMIA 原创源代码。以下模型、素材、数据和第三方软件按各自条款提供。

## 人体图谱

BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International

[原始许可](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) · [许可更新记录](https://dbarchive.biosciencedbc.jp/update_histories/180) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

项目选取 BodyParts3D 4.0 的部分结构，合并网格、调整显示颜色、生成标注和预览图，并转换为 GLB。部分心肺细节为教学示意。各条目的源 ID 见 [sources.json](public/assets/atlas/study/sources.json)。

## 动物图谱

- [Rat Skeleton](https://3d.nih.gov/entries/3DPX-000361) 由 rednasnai 提供，NIH 3D 3DPX-000361 v2，CC BY。保留原始三角面，重新定向、分区、着色并生成预览图。分区边界为近似值，扫描范围不覆盖完整的尾部及后足远端。
- [Frog Dissection Kit](https://3d.nih.gov/entries/268?version=2) 由 Meghan McCarthy 提供，NIH 3D 3DPX-000268 v2，CC BY。项目重新定向、着色并制作预览图，蛙体外壳和内脏组合各自保留为单独条目。
- 鲤鱼、成蛙分层图、家鸽、蝗虫和陆正蚓为 ANATOMIA 自行编写的三维教学模型。模型做了比例、位置与细节简化。课程附有各自的参考阅读链接。

## 其他资源

- 实验台原有占位资产、模型转换记录与路径资料见 [模型清单](LICENSES-3D-ASSETS.md) 和 [路径清单](LICENSES-FLOW-PATHS.md)。[工具预览资源](public/assets/models/tools)各目录内保留对应的来源及许可文件。
- [Draco](https://github.com/google/draco) 的 JavaScript 与 WebAssembly 编解码组件按 [Apache 2.0](public/assets/draco/LICENSE.txt) 分发。
- [MediaPipe](https://github.com/google-ai-edge/mediapipe) Tasks Vision 和手部模型保留[资源清单](public/assets/vision/ASSET_MANIFEST.json)、[许可文本](public/assets/vision/hand-landmarker-v1/LICENSE_APACHE_2.txt)与[模型说明](public/assets/vision/hand-landmarker-v1/MODEL_CARD.pdf)。
- npm 依赖版本由 [package-lock.json](package-lock.json) 固定，授权条件见各软件包。
