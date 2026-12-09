# TERRA · 程序化地形

- 姓名：陈泽
- 学号：2406100305
- 班级：软件 241
- 选题：Term Project 选题 4——程序化地形
- 技术栈：Three.js + WebGL 2.0 + JavaScript（ES Modules）+ GLSL + Vite
- 对应教材：Angel & Shreiner, *Interactive Computer Graphics*, 8th ed., Ch10 程序化方法；光照复用 AP3 的 Phong 经验
- 源码仓库：https://github.com/c2-x/procedural-terrain
- 公网演示：https://c2-x.github.io/procedural-terrain/

## 1. 项目简介

TERRA 从一枚整数种子出发，实时生成可漫游的三维高度场。改进 Perlin 噪声经 fBm、山脊分形与定义域扭曲组合成山体；顶点法线由高度函数的中心差分计算。自定义 GLSL 按高度和坡度混合湖岸、草甸、森林、裸岩与积雪，并实现 Phong 光照、距离雾、程序化天空、昼夜循环和动画水面。

本项目延续三次 Assigned Project 的技术线索：

- **AP1**：算法模块与渲染模块分离；同一种子完全可复现；提供线框诊断。
- **AP2**：使用 Three.js 组织三维场景、相机与逐帧动画。
- **AP3**：手写环境光、漫反射和镜面反射组成的 Phong 着色器。

## 2. 本地运行

要求 Node.js 22 或更新版本。

```bash
npm ci
npm run dev -- --host 0.0.0.0 --port 7100
```

浏览器打开 `http://localhost:7100/`。

```bash
npm test       # 验证种子可复现、法线、网格数量
npm run build  # 生成 dist/，资源使用相对路径
npm run preview -- --host 0.0.0.0 --port 7100
```

## 3. 交互说明

| 操作 | 效果 |
|---|---|
| 鼠标拖动画面 | 环视地形 |
| “进入漫游”或 `F` | 锁定 / 释放鼠标 |
| `W` / `A` / `S` / `D` | 前后左右移动 |
| `Q` / `E` | 下降 / 上升 |
| `Shift` | 三倍加速 |
| 滚轮 | 调整飞行速度 |
| `R` | 返回群峰全景 |
| `1` / `2` | 实体 / 线框模式 |
| `3` | 开关水面 |
| “保存画面” | 导出当前 WebGL 画面为 PNG |
| 群峰全景 / 谷底漫游 / 海岸观察 | 切换相机预设 |

窄屏设备提供触屏方向按钮；拖动画面仍可环视。所有地形、环境和漫游控件均会即时生效。改变山体起伏、地貌尺度或分形层数后，松开滑条即重建网格。

## 4. 必做功能对应

### 4.1 种子化高度场

`src/noise.js` 实现改进 Perlin 噪声。构造器使用 Mulberry32 伪随机数打乱 0–255 排列表；采样时使用五次平滑曲线 `6t⁵−15t⁴+10t³` 和双线性插值。

分形高度由三部分构成：

1. **fBm**：3–8 层噪声，频率按 lacunarity=2 增长，振幅按 persistence=0.5 衰减；
2. **Ridged multifractal**：使用 `1−|noise|` 的平方形成尖锐山脊；
3. **Domain warp**：先用低频噪声扰动采样坐标，减少普通噪声的规则感。

相同种子和参数会生成逐位相同的高度。`tests/noise.test.mjs` 对该性质进行自动验证。

### 4.2 高度与坡度着色

`src/shaders.js` 的片元着色器使用：

- 水面附近的沙土色；
- 随高度过渡的草甸与森林；
- `1−N·up` 度量坡度，陡坡强制混入裸岩；
- 雪线以上的缓坡混入积雪，陡峭岩壁不积雪。

因此雪线不是简单的高度阈值，坡度和高度会共同影响最终材质。

### 4.3 法线与 Phong 光照

CPU 端对每个顶点执行中心差分：

```text
dx = [h(x+ε,z) − h(x−ε,z)] / 2ε
dz = [h(x,z+ε) − h(x,z−ε)] / 2ε
N  = normalize(−dx, 1, −dz)
```

GLSL 端复用 AP3 的 Phong 经验：

```text
I = Ia + sunColor · [baseColor · max(N·L,0) + Ks · max(R·V,0)ⁿ]
R = reflect(−L,N)
```

最后经 ACES 色调映射和输出色彩空间转换。

### 4.4 自由漫游相机

`src/controls.js` 使用 yaw/pitch 欧拉角控制观察方向，支持拖动和 Pointer Lock 两种环视方式。移动向量由相机 forward/right 构造，Q/E 添加世界竖直位移；每帧采样当前位置地形高度并保留 2.2 m 离地间距，避免穿入山体。

### 4.5 雾与天空

地形和水面共享雾颜色、近远平面；雾因子由相机到片元的距离计算。天空是反面渲染的球体，使用方向向量混合地平线色和天顶色，并生成太阳盘、日晕和夜间星点。天空球跟随相机，不会露出边缘。

## 5. 选做扩展

- **动态水面**：三层不同方向、频率和速度的正弦波位移；片元中用 `dFdx/dFdy` 重建波纹法线；Fresnel 混合天空反射近似、透明混合与太阳高光。
- **昼夜循环**：0–24 h 时间驱动太阳高度角、光色、环境光、天空和雾；夜间切换为低强度月光。
- **网格精度切换**：96 / 128 / 192 / 256 四档索引网格，默认 73,728 个三角形，可按设备性能调整。

## 6. 源码结构

```text
app/
├── index.html                  # 语义化界面、参数面板、帮助窗口
├── src/
│   ├── noise.js                # Perlin / fBm / 山脊分形、高度场、中心差分法线
│   ├── shaders.js              # 地形 Phong / 雾、水面、天空 GLSL
│   ├── controls.js             # 飞行相机、键鼠和触屏输入
│   ├── main.js                 # Three.js 场景、状态、UI 和渲染循环
│   └── style.css               # 响应式界面
├── tests/noise.test.mjs         # 算法单元测试
├── .github/workflows/deploy.yml# GitHub Pages 自动构建与部署
└── vite.config.js              # 相对资源路径，兼容仓库子路径
```

## 7. 演示截图与验证

| 群峰全景 | 线框拓扑 |
|---|---|
| ![群峰全景](https://c2-x.github.io/procedural-terrain/screenshots/01-overview.png) | ![线框拓扑](https://c2-x.github.io/procedural-terrain/screenshots/02-wireframe.png) |

| 午夜光照 | 移动端参数面板 |
|---|---|
| ![午夜光照](https://c2-x.github.io/procedural-terrain/screenshots/03-night.png) | ![移动端参数面板](https://c2-x.github.io/procedural-terrain/screenshots/04-mobile.png) |

已在 Microsoft Edge / Chromium 的真实 WebGL 2.0 环境完成生产构建验收：默认网格数量、种子 42 精确复现、种子 43 改变高度、线框、水面开关、午夜状态、W 键移动、离地碰撞、R 重置、帮助窗口、PNG 导出、桌面和 390 px 移动布局均通过；控制台错误 0，失败请求 / 404 为 0。无头 SwiftShader 软件渲染仅用于正确性验收，其帧率不代表真实 GPU 性能。

## 8. 分工

| 成员 | 分工 |
|---|---|
| 陈泽 | 噪声与高度场、几何与法线、着色器、漫游交互、UI、测试与文档 |

## 9. 实现中的关键问题

1. **三角形绕序**：网格 XZ 平面若沿用屏幕二维绕序会得到朝下法线；索引采用 `(a,c,b)` 与 `(b,c,d)` 保证正面朝上。
2. **同一种子的复现**：所有噪声排列只来自种子化 PRNG，不在生成过程中使用 `Math.random()`；随机换种子仅发生在用户主动点击时。
3. **法线不随精度失真**：直接从连续高度函数做中心差分，而不是只平均相邻三角形面法线；切换网格精度后仍能得到稳定光照。
4. **雪线与岩壁**：只按高度着色会让垂直崖面也铺满雪，因此用 `normal.y` 计算坡度并共同控制材质混合。
5. **水面法线**：顶点位移后未额外维护法线属性，而是在片元着色器中对世界坐标求屏幕空间导数，保证波纹与光照同步。
6. **GitHub Pages 子路径**：Vite 设置 `base: './'`，避免部署到 `/<repository>/` 后资源仍从域名根目录请求。

## 10. 引用与素材

- Three.js：MIT License，https://threejs.org/ 。
- Perlin 噪声思想参考 Ken Perlin 的 Improved Noise；本项目排列、二维梯度、fBm、山脊分形、定义域扭曲及几何生成代码均在 `src/noise.js` 中独立实现，未复制第三方噪声库。
- 地形、天空、水面与全部界面图形均由程序生成；无第三方模型、照片或贴图。
- 字体使用 Google Fonts 的 DM Sans 与 Noto Serif SC（SIL Open Font License），通过 Google Fonts CSS 加载；字体不可用时回退到本机中文字体。

详细机器验收结果见 `screenshots/verification.json`；构建与运行以当前源码为准。
