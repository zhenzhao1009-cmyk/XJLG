# 校园三维预览

本地运行的交互式校园预览项目，供教学展示/作业使用。

单人游览支持全校鸟瞰、步行、跑步和骑车。按 Tab 或点右上角小地图，打开从当前场景生成的北向正俯视图。点地标、道路或室外空地进入漫游。

东区操场在原有跑道轮廓上补了 8 道跑道、内场标线和场边绿化。从桃源餐厅西侧沿步道可到南入口，也可以在地图上选择「东区操场」直接抵达。新增布局依据模型进行示意设计。

## 启动

```bash
cd "C:\Users\赵震\WPSDrive\1610394759\WPS云盘\123"
node serve.mjs 8080
```

浏览器访问 **http://localhost:8080/**。

## 操作

- **鸟瞰**。拖动旋转，滚轮或双指缩放，右键拖动平移。点建筑查看详情，按 R 回到全校鸟瞰。
- **漫游**。用 WASD 或方向键移动，按 E 上下车，按住 Shift 加速。点击场景后移动鼠标环视，按 Esc 释放鼠标。
- **校园地图**。按 Tab 或点右上角小地图展开，点地标或道路传送。按 Tab、Esc 或右上角关闭按钮返回。
- **手机**。建议横屏，左侧摇杆移动，拖动场景环视。

## 项目结构

| 文件 | 说明 |
|---|---|
| `index.html` / `style.css` | 页面结构与样式（已换皮为"校园预览"） |
| `*.js`（63 个模块） | 渲染引擎、移动碰撞、人物、植被、多人等完整前端代码 |
| `assets/` | 本地资产（37 个 JSON/图片 + 206 MB CDN 模型贴图，已全部本地化） |
| `vendor/` | Three.js r160 |
| `serve.mjs` | 零依赖静态服务器 |
| `localize.mjs` | CDN/本地资产切换（`--local` / `--cdn`） |
| `download-assets.mjs` | 资产下载器（如需重新下载） |
| `skin.mjs` | 换皮脚本（可重复运行，幂等） |
| `optimize-render.mjs` | 渲染优化脚本（可重复运行，幂等） |
| `screenshot.mjs` / `verify.mjs` | 浏览器截图验证工具 |
| `road-markings.js` / `road-markings-build.mjs` | 路面标线运行时加载 / 离线生成脚本 |
| `assets/road-markings.json` | 生成的中心虚线与边线几何（世界坐标） |
| `*.backup` / `*.render-backup` | 原始文件备份（可随时恢复） |

## 已做的改动

- 23 个原 CDN 资产已本地化，资源路径见 `scene-config.js`。
- 地面、湖岸步道和木桥使用贴图材质。恢复了近远草地、精细树木、灌木、荷花池围栏及外景地面，统一基础模型与贴图层的雾和阴影参数。
- 均衡及精细档启用细节植被与阴影。省电档降低像素比，缩小阴影缓冲，停用实时阴影及高开销植被。
- Tab 底图由当前 3D 场景正交投影生成。底图、地标和传送使用同一组世界坐标，湖面及越界落点会被拒绝。

## 校园路面

东北主路采用有颗粒变化的沥青材质，四条宿舍支路和南、东两处校门铺装采用错缝砖样。东区操场接入步道采用浅色砂砾铺装，路肩沿原有几何收边。路面和地图使用同一套模型坐标。

沥青行车道按示意设计绘制了路面标线：宽于 5.2 m 的路段画黄色中心虚线（3 m 线、6 m 间隔），宽于 4 m 的路段两侧画白色边线，路口与广场场院留空，分车带两侧各自成线。标线由 `road-markings-build.mjs` 从模型路面几何离线提取中心线生成，输出 `assets/road-markings.json`，运行时以独立网格叠加在路面上；道路几何调整后重新运行该脚本即可。`--png` 可输出调试图。

校界与学府路可从公开地图核对。校内铺装的材质、砖块尺寸和道路宽度以现有模型及示意设计表达。[OpenStreetMap 校界](https://www.openstreetmap.org/way/705655198) · [学府路](https://www.openstreetmap.org/way/705636632) · [校方校园航拍](https://www.xjit.edu.cn/html/1074/2024-06-06/content-11354.html)

## 恢复原始文件

```bash
cp index.html.backup index.html
cp manifest.webmanifest.backup manifest.webmanifest
cp engine.js.render-backup engine.js
cp style.css.render-backup style.css
# ... 其他 *.render-backup 文件同理
node localize.mjs --cdn   # 恢复 CDN 地址（需联网）
```

## 注意事项

- 场景资产版权归原作者。人物（Rocketbox）MIT、Three.js MIT、枫树 CC BY 4.0、草 CC0；校园模型为原站自制。**仅限本地学习/展示，请勿公开部署或商用。**
- 校园预览采用纯单人模式，模型和贴图由本地静态服务器提供。
- 需要 Node.js 18+ 和支持 WebGL 的浏览器。
