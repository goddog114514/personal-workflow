# CI 发布工作流

`release.yml` 是 `.github/workflows/release.yml` 的副本/模板：

- 若你使用的 GitHub Token 带 `workflow` 权限：把本文件复制回仓库根 `.github/workflows/release.yml` 并推送即可；
- 若 Token 只有 `repo` 权限：打开 GitHub 网页 → 仓库 **Add file → Create new file** → 文件名 `.github/workflows/release.yml` → 粘贴 `release.yml` 内容并提交；
- 之后推送 `v*` 标签（或 Actions 页面手动触发并填版本号）会自动构建并发布 Release，
  应用内「检查更新」即可发现新版本并下载安装。
