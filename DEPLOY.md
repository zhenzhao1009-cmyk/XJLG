# 部署说明（免费静态托管）

## 部署前检查

- [ ] 已确认有权公开这些校园模型/代码（原站自制资产 + 逆向代码），或仅用于你有权发布的场景
- [ ] 单人模式已启用（`node single-player.mjs` 已执行）
- [ ] 资产已本地化（`node localize.mjs --status` 显示 0 CDN URLs）
- [ ] 换皮与渲染优化已应用

## 方案 A：Cloudflare Pages（推荐，国内可访问性较好）

1. 把本项目所有文件（除 `node_modules/`、备份文件）上传到一个新的 GitHub 仓库。
2. 登录 Cloudflare Dashboard → Workers & Pages → Create application → Pages → Connect to Git。
3. 选择仓库，构建设置：
   - Build command: 留空（纯静态）
   - Build output directory: `/`
4. 部署完成后访问分配的 `*.pages.dev` 域名。

注意 Cloudflare Pages 单文件上传上限 100 MB，本项目最大 34.9 MB，安全。

## 方案 B：Netlify

1. 同样先传到 GitHub 仓库。
2. netlify.com → Add new site → Import an existing project → 选仓库。
3. Build command 留空，Publish directory 填 `/`。
4. 部署完成。

## 方案 C：GitHub Pages

1. 仓库 Settings → Pages → Source: Deploy from a branch → main / root。
2. 由于是纯静态且无构建步骤，直接可用。
3. 访问 `https://<用户名>.github.io/<仓库名>/`。

注意：GitHub Pages 仓库上限 1 GB，本项目 237 MB，可以。但国内访问速度不稳定。

## 上传前清理

建议删除以下无需发布的文件（减小体积、避免暴露过程文件）：
```
node_modules/          # 仅截图工具依赖，约 20 MB
*.backup               # 换皮前原始文件
*.render-backup        # 优化前原始文件
*.single-backup        # 单人模式前原始文件
skin*.mjs              # 换皮脚本
optimize-render.mjs    # 优化脚本
single-player.mjs      # 单人模式脚本
screenshot.mjs         # 截图工具
verify.mjs             # 验证工具
localize.mjs           # CDN 切换工具
download-assets.mjs    # 下载工具
road-markings-build.mjs # 标线生成脚本（assets/road-markings.json 需保留）
serve.mjs              # 本地服务器脚本
DEPLOY.md              # 本文档（可选保留）
```

保留：`index.html`、`*.js`（游戏模块）、`*.css`、`assets/`、`vendor/`、`manifest.webmanifest`、`favicon*`。

## 部署后验证

1. 打开部署域名，确认加载完成（无 Failed to fetch）。
2. 检查浏览器 Console 无错误。
3. 确认无多人联机请求（单人模式）。
4. 用手机浏览器测试横屏模式。
