# 王彦同个人学术主页

## 本地预览

解压后直接打开根目录的 `index.html`。顶部的 English 或「中文」链接会打开当前页面的对应语言版本。

主页、简历、项目页和围棋试玩都是静态文件。围棋试玩随站点附带 G1410 擂主的 ONNX 推理权重和 ONNX Runtime Web，可在浏览器本地运行。浏览器版 PUCT 使用较低搜索预算。完整训练看板另行部署。

## 发布到 GitHub Pages

1. 在 GitHub 创建一个公开仓库，仓库名为 `你的GitHub用户名.github.io`，可先用 README 初始化。
2. 将压缩包解压，把里面的文件和文件夹上传到仓库根目录，保留目录结构。首页应位于仓库根目录的 `index.html`。
3. 打开仓库的 **Settings → Pages**。在 **Source** 选择 **Deploy from a branch**，将分支和目录设为 **main** 和 **/(root)**，保存。
4. 等待部署完成，从 **Settings → Pages** 打开 **Visit site**。用无痕窗口测试中英文切换、项目页和邮件链接。

[GitHub Pages 官方发布指南](https://docs.github.com/en/pages/quickstart)

## 后续更新

- 中文主页和简历分别在 `index.html`、`cv.html`，英文版在 `en/`。同名项目文件是对应的中文和英文页面。
- 阵风研究的中英文页面分别为 `third-order-pressure.html` 和 `en/third-order-pressure.html`。首页压差图与详情页交互图使用原项目的单频压差系数。首页 U-XFOIL 升力时程来自 k = 0.30 的 B 组及同攻角时程的准定常结果。
- 公式渲染库和字体在 `assets/katex/`，页面可以离线查看。中英文完整推导都在各自的研究页面正文。
- 发布前请核对学校邮箱、头像、项目摘要和围棋试玩源码的公开范围。不可压缩模型的完整推导与结果图已收入本版，可压缩研究以模型边界和进展摘要呈现。
