# 发布到 GitHub

## 第一次发布

1. 在自己的 GitHub 账号创建一个公开仓库，例如 `dlsite-sync-tool`。现有目录包含 README 和 MIT LICENSE，创建仓库时不必再次生成。
2. 上传本项目目录的内容，确保仓库根目录直接包含 README、`extension/`、`tools/`、`.github/` 等。不要上传个人收藏 JSON、浏览器配置、工作历史、密钥或整个本地工作目录。
3. 推荐使用 GitHub Desktop 或 Git 提交并推送；网页上传可能不方便处理 `.github` 隐藏目录。
4. 在 Actions 中确认 CI 检查通过，再推送标签 `v2.5.0`。
5. `release.yml` 自动打包并创建正式 Release：包含安装 ZIP、`extension-update.json` 和 `SHA256SUMS.txt`。仓库地址从 `github.repository` 自动写入包内。
6. 打开 Release 页面补充介绍，下载自己发布的 ZIP，用独立浏览器配置验证安装和更新检查。B 站简介里放仓库与 Releases 链接。

示例命令（替换用户名和仓库名；不要原样照抄占位地址）：

```sh
git init -b main
git add .
git commit -m "Release open-source baseline 2.5.0"
git remote add origin https://github.com/YOUR-NAME/YOUR-REPOSITORY.git
git push -u origin main
git tag v2.5.0
git push origin v2.5.0
```

本地项目交付时尚未自动创建远程仓库或发布视频。许可证为 MIT，作者署名暂为项目贡献者，可按需修改 LICENSE 版权行。

## 发布下一个版本

1. 修改代码并测试。同步更新 `extension/manifest.json` 版本号、`extension/changelog.json` 顶部版本、两份 CHANGELOG.md、manager.html 中初始版本标签及 README 当前版本。
2. Chrome 版本号使用三段或四段数字，例如 `2.5.1`；每段不超过 65535，不使用 `-beta` 后缀。
3. 本地执行 `node --test tests/*.test.cjs` 和 `python tools/build.py --repository 用户名/仓库名`。检查 ZIP 不含私人文件。
4. 提交并推送代码；推送相同版本的 `v2.5.1` 标签。Actions 会验证标签、日志与 manifest 一致。
5. 工作流发布后，旧版用户每小时检查，或主动点“检查更新”。需要完整在线更新包，不能只发布 Source code ZIP。

不要修改已公开版本的文件而保持相同版本号。发布错误时重新递增版本；预发布 Release 不进入默认升级渠道。

## 无法运行 Actions 时

```sh
python tools/build.py --repository 用户名/仓库名 --tag v2.5.0
```

手动创建 `v2.5.0` 正式 Release，将 `dist/` 中三个文件全部作为附件上传。Release 的 tag、manifest 及在线包版本须一致。不要仅上传 ZIP，否则在线更新页会提示缺少更新包。

## 更新渠道与服务器

当前版本分发使用 GitHub API 与 Releases，不需要额外购买服务器。GitHub 的网络可达性、限流和仓库持续可用会影响检查。

真正由浏览器静默管理的安装 / 更新建议通过 Chrome Web Store 或 Edge Add-ons。上架前应移除本地目录更新器并按商店政策审查权限、远程代码规则、隐私说明及内容适宜性；GitHub 版的目录写入模式不是商店安装机制。

后续如增加共享备份、账户体系与跨设备实时同步，才需要独立后端或托管服务；不包含在本基础版内。
