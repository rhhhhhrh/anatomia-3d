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

## 鲤鱼实拍与体表材质

[实拍目录](public/assets/atlas/study/optics/)中的四份照片均由 Sam Stukel 为美国鱼类及野生动物管理局（USFWS）拍摄，来源标为公共领域（Public Domain）。署名按原始记录保留。照片经过 sRGB 色彩转换和无损 WebP 编码。

- [高清近照](https://www.fws.gov/media/common-carp-10)对应 `carp-detail.webp`。用于头部、鳞片、鳍与鱼须的纹理取样。
- [完整侧面](https://commons.wikimedia.org/wiki/File:Common_Carp_(Cyprinus_carpio)_(2)_(51222524751).jpg)对应 `carp-broadside.webp`。用于尾部、各鳍与体表轮廓。
- [反侧全身照](https://commons.wikimedia.org/wiki/File:Common_Carp_(Cyprinus_carpio)_(51022534501).jpg)对应 `carp-reverse.webp`。使用 1024 × 512 的公开照片，拟合弯尾姿态、反侧鳃盖、鳞片及鳍。
- [异角度验证照](https://commons.wikimedia.org/wiki/File:Common_Carp_(Cyprinus_carpio)_(1)_(51222524826).jpg)对应 `carp-held-out.webp`。独立保留用于比较和机位对齐。
- `carp-flank-mounted.webp` 和初版 `carp-flank.webp` 是 ANATOMIA 依据前两张公共领域照片生成的教学模型材质图集，含推算补齐的区域。新版依据闭合鳍膜和体表的三维位置生成。原片校验值和新版生成程序见 [carpSurvey.mjs](work/atlas/carpSurvey.mjs)。初版生成程序见 [初版源码](https://github.com/rhhhhhrh/anatomia-3d/blob/05c1260ec0eaa9bb7cf7a214473cad193b41a840/work/atlas/carpSurvey.mjs)。

室内照明和组织色调另参考 [Cahyandika 等，SEET Journal，2026，图 1 与图 3](https://seetjournal.id/index.php/seetj/article/view/1) 中的鲤鱼照片。原文及图版以 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 发布。项目从局部区域统计明暗与色彩，仅作相对参考。未将论文照片打包进模型。

## 其他资源

- 实验台原有占位资产、模型转换记录与路径资料见 [模型清单](LICENSES-3D-ASSETS.md) 和 [路径清单](LICENSES-FLOW-PATHS.md)。[工具预览资源](public/assets/models/tools)各目录内保留对应的来源及许可文件。
- [Draco](https://github.com/google/draco) 的 JavaScript 与 WebAssembly 编解码组件按 [Apache 2.0](public/assets/draco/LICENSE.txt) 分发。
- [MediaPipe](https://github.com/google-ai-edge/mediapipe) Tasks Vision 和手部模型保留[资源清单](public/assets/vision/ASSET_MANIFEST.json)、[许可文本](public/assets/vision/hand-landmarker-v1/LICENSE_APACHE_2.txt)与[模型说明](public/assets/vision/hand-landmarker-v1/MODEL_CARD.pdf)。
- npm 依赖版本由 [package-lock.json](package-lock.json) 固定，授权条件见各软件包。
