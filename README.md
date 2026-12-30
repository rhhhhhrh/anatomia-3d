# ANATOMIA · 3D 解剖图谱

一个可以旋转、拆分、对照学习的中文三维图谱。人体与动物共用同一个工作区。模型随项目提供，浏览器按需读取所选结构，无需模型服务或账号。

![鲤鱼、青蛙、家鸽、大鼠、蝗虫和蚯蚓的图鉴入口](docs/images/animals.png)

## 先看一组对照

打开**动物图鉴**，选择**飞行**。在左侧点选家鸽的初级飞羽，在右侧选择蝗虫展开的后翅。分别转动两个模型，试着观察翅面是如何受到支撑的。点击结构名旁的下拉箭头也可以选择被遮住的部位。选择**进入图谱**能继续查看这一组结构。

![家鸽与蝗虫的飞行结构对照](docs/images/compare-flight.png)

| 动物 | 可观察的内容 | 视图 | 课程 |
| --- | --- | ---: | ---: |
| 鲤鱼 | 鱼鳍、鳃丝、鳔、腹腔器官、骨骼、脑和眼 | 6 | 6 |
| 青蛙 | 四肢、心脏、肺、消化与排泄通路、组合模型 | 7 | 3 |
| 家鸽 | 折翼、展翅、飞羽、气囊、嗉囊和肌胃 | 5 | 3 |
| 大鼠 | 颅骨、颌骨、胸廓、前后肢与原始骨骼扫描 | 6 | 2 |
| 蝗虫 | 口器、足、两对翅、气门、气管和消化道 | 6 | 3 |
| 蚯蚓 | 环带、消化管、血管、神经和体壁横切面 | 5 | 3 |

图鉴有 9 个对照主题，包括呼吸、游泳、消化、心腔、前肢、胸廓、跳跃、飞行与研磨。两栏独立取景，画面大小不能用来推断两种动物的实际尺寸。

## 本机启动

推荐 Node.js 24 和现代浏览器。图谱优先用 WebGL 2，无法启动时会自动用 Canvas 2D 和本机处理器绘制三维网格。独立实验台和红笔工具仍需要 WebGL 2。项目要求 Node.js 22.13 或更新版本。在项目根目录运行以下命令。

```sh
npm ci
npm run build
npm start
```

打开 [主站](http://127.0.0.1:3058/) · [动物图鉴](http://127.0.0.1:3058/?animals=1) · [心腔对照](http://127.0.0.1:3058/?compare=chambers) · [手部骨骼](http://127.0.0.1:3058/?view=hand) 。

在 Windows 上完成首次构建后，也可以双击 `打开3D解剖.cmd`。启动器会检查正在运行的版本，不会接管其他服务占用的端口。开发时可单独运行 `npm run dev`。开发与正式服务默认都使用本机 3058 端口，请一次只运行其中一个。

## 虚拟解剖

打开主站顶部的**虚拟解剖**，也可以直接进入[心室肌壁](http://127.0.0.1:3058/?dissect=heart)。操作只使用鼠标或触屏，无需连接设备。

1. 拖动标本旋转，滚轮对着想看的部位缩放，触屏上用双指缩放或平移。双击外壁可围绕该点近看。金线标出贯穿标本的平面，可调方向和位置，也可用**画切线**自行划一条直线。
2. 点**切开标本**。两半展开后可拖动角度，点 **A** 或 **B** 单独观察一侧，再用**切面特写**查看局部。选**对照切面**能同时看两面。
3. 单击切面标出两半相接的同一点。用**切面特写**和 **A 面**、**B 面**比较同一位置，也可双击内壁，转到侧面看前后遮挡。标记被遮住时会隐去。点空白处清除标记。
4. **复原标本**会恢复切开前的取景，保留切面设置以便微调。每次只支持一个切面。更换标本会清除上一次操作。

![心室肌壁展开后，切面保留两个心室腔的位置和表面血管](docs/images/dissection.png)

可选 14 个标本。人体部分有心室肌壁、右肺上叶、左肾、左胸小肌、左腰大肌、右手舟骨、左距骨、左股骨和左肱骨。动物部分可查看[鲤鱼背侧肌节](http://127.0.0.1:3058/?dissect=fish-muscle)、[家鸽胸大肌局部](http://127.0.0.1:3058/?dissect=bird-breast)、[蝗虫飞行肌束](http://127.0.0.1:3058/?dissect=locust-muscle)、[青蛙肝脏单叶](http://127.0.0.1:3058/?dissect=frog-liver)和蚯蚓纵肌。局部取自图谱已有模型，只显示分离出的那一块。

试试[右手舟骨](http://127.0.0.1:3058/?dissect=scaphoid-r&look=cinema&projection=perspective&surface=tissue)。切开后点底部立方体 **单色查看立体结构**。倾斜标本时，骨孔近侧的边缘会挡住远侧，恢复材质后仍在同一位置。用光影菜单切换透视和平行投影，可以比较近大远小的差别。

![右手舟骨在单色模式下保留立体切缘和内部孔隙](docs/images/bone-geometry.png)

切面边缘由几何相交确定。切口附近按模型内的三维位置采样，生成带深度的局部网格，让两半在同一位置显示互相对应的起伏。几何预算随设备和模型变化。切面过薄、无法容纳起伏时会使用平滑切面，无法闭合时需微调位置或方向。

心室腔由独立网格界定，心肌外壁含教学补绘。表面血管在露出的断口附近有模拟的管壁厚度。相邻开口轻微重叠时会局部挤压，重叠过深则保留原轮廓和交界颜色。整条血管的内壁未重建。心肌走向、骨小梁、肺泡状孔隙等细节是程序生成的教学示意。立体细节只在外表和当前切面附近生成，不能用作组织测量或推断标本内部的真实微观结构。

### 看清切口后面的空间

打开[左肾](http://127.0.0.1:3058/?dissect=kidney-l&look=cinema&projection=perspective&surface=tissue)或[右肺上叶](http://127.0.0.1:3058/?dissect=lung-r-upper&look=cinema&projection=perspective&surface=tissue)，保留默认的**分支斜切**。点**切开标本**，把鼠标指向一个开口，滚动放大并慢慢旋转。近侧的切缘会逐渐挡住后方管壁。点击管壁可以选中它，点击旁边的切面能看到两半对应的组织位置。

![左肾沿分支斜切，两侧切面能看到放射状纹理和向内延伸的开口](docs/images/kidney.png)

点**查看内腔**会隐藏外层，把切成两半的内壁重新合拢。拖动铸型，可分辨交叠的分支。点**返回切面**恢复查看前的取景、展开角度和对应点。[心室肌壁](http://127.0.0.1:3058/?dissect=heart&look=cinema&projection=perspective&surface=tissue)也支持这种观察方式。

![右肺上叶内的支气管腔铸型，转动可观察分支的前后关系](docs/images/airway.png)

观察[心室肌壁](http://127.0.0.1:3058/?dissect=heart&look=cinema&projection=perspective&surface=tissue)时，保留默认位置，点**切开标本**，再点**血管断口**。拖动模型，从斜侧看近处的管壁怎样挡住远处的内壁。点 **A 面**和 **B 面**可以对照同一断口。点**单看血管**隐藏心肌和其他组的血管，再用**上一个断口**和**下一个断口**切换观察位置。点**返回切面**恢复原来的视角。自选切面没有露出清晰管口时，界面会隐藏这个入口。

![心肌旁的右冠状动脉断口，转动视角可看见管壁厚度和管腔](docs/images/vessel-mouth.png)

试着在[左股骨](http://127.0.0.1:3058/?dissect=femur-l&look=cinema&projection=perspective&surface=tissue)或[左肱骨](http://127.0.0.1:3058/?dissect=humerus-l&look=cinema&projection=perspective&surface=tissue)上先切骨端，再点**复原标本**，选择**骨干中段**。切开后点**切面特写**。比较两处外圈的厚度和中心的形态，也可以沿长轴画切线看髓腔的走向。

![左股骨骨干中段的模拟黄骨髓和骨皮质](docs/images/marrow.png)

肾内分支和支气管由图谱中同一坐标系的 BodyParts3D 输尿管与支气管模型裁到器官内部，再向内收缩得到模拟内壁。省略肾门外的连接后，左肾铸型显示为两段。右肺上叶仅展示主要分支。长骨髓腔沿骨干弯曲，形状由骨干轮廓推算。管壁厚度、肾内分区和骨髓分布均为教学示意。可对照 OpenStax 的[肾脏](https://openstax.org/books/anatomy-and-physiology-2e/pages/25-3-gross-anatomy-of-the-kidney)、[肺](https://openstax.org/books/anatomy-and-physiology-2e/pages/22-2-the-lungs)和[长骨结构](https://openstax.org/books/biology-ap-courses/pages/29-2-bone)插图学习。

## 观察光影和结构

![电影光影下的心脏组合模型，可在主站旋转查看](docs/images/heart.png)

打开[电影光影下的心脏特写](http://127.0.0.1:3058/?view=heart&part=heart&solo=1&focus=1&look=cinema&projection=perspective&surface=tissue)或[眼部模型](http://127.0.0.1:3058/?view=eye&look=studio)。用右上角的太阳图标切换写实、电影和图解。移动光源，观察同一个结构上亮部与暗部的位置变化。按 `L` 切换标注，按 `M` 收起或恢复两侧面板。显示风格、光源方向和亮度保存在当前浏览器。

**旋转和缩放时保持清晰。** 运动帧和静止帧使用相同的画布分辨率。电影模式默认关闭背景虚化。在支持这个选项的设备上，调高**背景虚化**后，点选模型上的一个位置就可以让远处虚化。拖动、滚轮缩放和双指缩放时暂停该效果，停稳后再恢复。电影模式的多帧采样只合成同一个静止姿态。放大血管时，阴影的边缘会随光源和模型连续变化。

![同一姿态的原尺寸画面对照，展示图谱与切面在操作中和停稳后的细节](docs/images/motion-clarity.png)

写实与电影模式根据模型空间的位置生成表面细节，旋转模型时纹理随结构一起移动。近看心脏时，冠脉旁的组织起伏来自相邻血管的位置。升主动脉和主动脉弓同时完整显示时，两侧的管壁在交界处平滑衔接。仍可分别点选两段。隐藏任意一段、调低透明度或启用剖面时，模型恢复各自原始的封口。切开心室肌壁可以看到呈弧形的模拟肌束。点**单色查看立体结构**，从侧面观察切面本身的起伏。肝脏特写会用原有分块网格拟合一层连续外表，切回图解或开启剖面即可观察原始分块。

虹膜色素、组织光泽和纤维纹理均为教学模拟。动物体表按模型区分羽枝、鱼鳞、蛙的斑纹和蝗虫的外骨骼。选择晶状体或打开剖面时，瞳孔区域会恢复结构色。近景会根据结构和设备预算细分可用的网格，保留薄壁、开口和独立结构。观察和虚拟解剖都在运行时处理，原始模型文件保持不变。

图谱的三维兼容模式支持旋转、缩放、点选、手指演示与剖面。处理器按设备能力并行绘制同一画面，等整帧完成后再一起显示。静止后补上接触阴影。兼容模式的画布上限约为 180 万像素，较大的窗口和复杂切面的帧率会低于显卡模式。重叠的透明表面只合成前两层与不透明底层。遇到遮挡时可选中目标，点击“单独查看”。显卡连接中断后可在光影设置中重试加速。

## 学习与操作

- 拖动旋转，滚轮缩放。点击轮廓、标注或结构列表查看对应内容。按 `Ctrl+K` 搜索中文名、英文名或已有的 FMA 编号。
- 可单独查看、隐藏和调整透明度。剖面工具只改变可见范围，原始网格保持不变。
- 共有 50 个预设视图和 634 个可选条目。其中人体 419 项，动物 215 项。条目包括组合结构、区域和不同观察姿态。
- 学习课程有 11 节人体课和 20 节动物课。按物种筛选后会在同一分类内继续。收藏、学习笔记和完成进度保存在当前浏览器中。
- 手部支持左右手切换、五指调节和预设姿势。可选的 XIAO 手腕板只提供相对转动。[设备说明](docs/hand-tracking.md)介绍了现有能力和更完整的动捕方案。
- [红笔预览](http://127.0.0.1:3058/camera-color-pen)需要手动开启相机。单目色块用于平面跟随，不测真实深度。手腕与红笔预览都不会触发切割。进入图谱或图鉴不会申请相机或串口权限。

![人体图谱和结构详情](docs/images/overview.png)

## 检查

```sh
npm test
npm run typecheck
npm run lint
```

浏览器检查需保持站点运行，并在另一个终端设置目标端口。下面以 PowerShell 为例。

```powershell
$env:ATLAS_PORT = '3058'
npm run test:animals
npm run test:study
npm run test:controls
node work/atlas/studio-check.mjs ordinary
node work/atlas/studio-check.mjs no-webgl
node work/atlas/studio-check.mjs swiftshader
node work/atlas/dissection-check.mjs ordinary
node work/atlas/dissection-check.mjs no-webgl
node work/atlas/dissection-check.mjs swiftshader
node work/atlas/spatial-check.mjs ordinary
node work/atlas/spatial-check.mjs no-webgl
node work/atlas/clarity-check.mjs ordinary
node work/atlas/clarity-check.mjs no-webgl
```

脚本调用本机 Chrome。安装位置不同可用 `ANATOMIA_CHROME` 指定可执行文件，临时配置目录用 `ANATOMIA_E2E_TEMP_ROOT` 指定。测试使用隔离的浏览器环境，串口场景通过模拟输入验证，不能据此认定实际佩戴精度。

`clarity-check.mjs` 在浏览器提交绘制的当帧读取图谱和心室切面，检查拖动、滚轮、双指缩放以及屏幕像素密度变化。它对比同一姿态在运动和停稳时的细节，避免用松手后的补帧代替交互画面。它还会延迟交付细化网格，确认松手后后台完成的模型更新不会让景深反复开关。兼容模式还会检查手机宽度和后台线程不可用时的实际绘制结果。可用 `ANATOMIA_SCREEN_DIR` 指定输出目录。

## 模型与数据

常规启动使用 [已生成的图谱资源](public/assets/atlas/study)。仅在需要重新生成模型时，才需要准备 [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/) 的 4.0 版 part-of 数据。在 `BODY_PARTS_3D` 目录下放置 `original/partof_element_parts.txt` 和 `extracted/partof_BP3D_4.0_obj_99/*.obj`。单独指定 `ATLAS_CACHE` 作为几何缓存，再运行 `npm run build:atlas`、`npm test` 和 `npm run build`。生成脚本在 [work/atlas](work/atlas)，图谱与交互在 [app/atlas](app/atlas)。

图谱用于教学观察。器官比例、解剖分区、色彩和动作有简化，部分扫描不完整。课程按观察问题组织，尚未逐页对应指定教材，也未经临床审核。模型与素材来源见 [署名与授权](THIRD_PARTY.md)。
