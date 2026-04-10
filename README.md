# YLTI 饮料人格测试

这是一个可直接部署到 GitHub Pages 的静态人格测试网页，基于当前目录中的题库文档和人格解读文案制作。

## 目录说明

- `index.html`: 页面入口
- `data.js`: 由当前目录源文件生成的前端内嵌数据，支持直接双击打开
- `build-data.ps1`: 从 `prompt.md` 和人格结果 JSON 重新生成 `data.js`
- `styles.css`: 页面样式与移动端适配
- `script.js`: 答题流程、计分逻辑、结果页渲染、进度保存
- `prompt.md`: 35 道题目源数据，页面会自动解析其中的 JSON 代码块
- `人格解读.json`: 12 种饮料人格的结果文案

## GitHub Pages 部署

1. 将整个目录上传到 GitHub 仓库根目录。
2. 进入仓库 `Settings` -> `Pages`。
3. 在 `Build and deployment` 中选择 `Deploy from a branch`。
4. 选择你的分支和根目录 `/ (root)`，保存。
5. 等待 GitHub Pages 构建完成后即可访问。

## 本地预览

现在可以直接双击 `index.html` 打开。

如果你希望用本地静态服务器预览，也可以：

```powershell
python -m http.server 8000
```

然后访问 `http://localhost:8000`。

## 可改内容

- 想改题目：编辑 `prompt.md` 中的题库 JSON 代码块
- 想改结果文案：编辑 `人格解读.json`
- 改完源文件后，运行 `.\build-data.ps1` 重新生成 `data.js`
- 想改视觉风格：编辑 `styles.css`
