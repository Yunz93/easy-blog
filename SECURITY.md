# 安全指南

## 潜在风险与修复方案

### 1. Secrets 泄露风险

**风险**：GitHub Actions 日志可能泄露 Vercel Token 或 GitHub PAT

**修复**：
- 如果配置 GitHub Actions，使用 `${{ secrets.XXX }}`，不要将凭据写入仓库
- ⚠️ 不要在代码中硬编码任何 Token
- ⚠️ 定期检查 GitHub Actions 日志确认无泄露

### 2. 依赖供应链攻击

**风险**：pip 依赖可能被篡改，植入恶意代码

**已实施**：`build-requirements.txt` 固定直接与传递依赖版本，
`build-requirements.lock.txt` 保存发布包 SHA256 哈希。
`build.sh` 使用 `pip install --require-hashes` 安装锁文件，禁止未锁定或哈希不匹配的依赖。

```bash
# 在维护环境中更新 build-requirements.txt 的精确版本并核查漏洞后，重新生成锁文件
pip-compile --generate-hashes --output-file build-requirements.lock.txt build-requirements.txt
# 验证部署安装路径
bash build.sh
```

### 3. Markdown 文件代码注入

**风险**：外部 Markdown 或原始 HTML 可能含脚本、事件处理器、危险 URL 或恶意 iframe。

**已实施**：
- YAML 使用 `safe_load`，模板元数据保持 Jinja 自动转义。
- 正文、目录和 `about.md` 渲染后统一经过 `blog_builder/security.py` 的 nh3 白名单清洗。
- 移除脚本、内联事件、危险 URL、表单及不受支持的可执行嵌入。
- 保留 Markdown 排版、表格、代码示例、图片尺寸、视频和折叠内容。
- iframe 仅允许 HTTPS 的 YouTube / YouTube NoCookie 嵌入路径和哔哩哔哩播放器；移除 `srcdoc`。
- 正文内的样式只保留尺寸和文本对齐属性，不能覆盖页面定位。

`validate_post` 的长度、大小等校验不代替 HTML 清洗。
清洗发生在写出页面和搜索索引之前；不要为单篇文章绕过这条边界。

### 3.1 浏览器侧防护

- CSP 的 `script-src` 不允许 `unsafe-inline` / `unsafe-eval`，并以 `script-src-attr 'none'` 禁止内联事件。
- 主题初始化使用站内外置脚本；构建版本通过 `data-build-version` 传递，搜索结果中的日期也进行转义。
- 限制 `base-uri`、`object-src`、`frame-ancestors` 和 `form-action`。
- Giscus 使用独立的可信外部脚本和 iframe，不经过文章 HTML 清洗。
- `style-src` 保留外观所需的内联样式许可，这不允许内联 JavaScript。

这些措施不能替代仓库权限管理、发布审核或凭据保管，也不表示已完成云端账号和历史提交审计。

### 4. 文件系统安全

**风险**：`cp -r` 可能复制恶意脚本或可执行文件

**修复**：

```bash
# 只复制 .md 文件
find markdown-press/posts -name "*.md" -type f -exec cp {} posts/ \;

# 检查文件大小（防止 DoS）
find posts -name "*.md" -size +10M -exec rm {} \;
```

### 5. 构建产物安全检查

**风险**：构建产物中可能意外包含敏感信息

**修复**：添加构建后检查

```bash
# 检查敏感信息
if grep -r "AKIA\|ghp_\|sk-\|private" dist/; then
    echo "❌ 发现敏感信息"
    exit 1
fi
```

## 推荐的安全配置

### GitHub Secrets 设置

1. **VERCEL_TOKEN**：Vercel 部署令牌
   - 权限：只读项目 + 部署权限
   - 定期轮换（建议 90 天）

2. **GH_PAT**（可选）：GitHub Personal Access Token
   - 仅用于私有 markdown-press 仓库
   - 权限：只读代码（`repo:read`）
   - 不要勾选 `repo:write` 权限

3. **MARKDOWN_PRESS_REPO**（可选）：
   - 格式：`username/repo`
   - 公开仓库可留空

### 启用分支保护

```
Settings > Branches > Branch protection rules
- Require pull request reviews
- Require status checks to pass
- Restrict who can push
```

### 依赖自动更新

启用 Dependabot：

```yaml
# .github/dependabot.yml
version: 2
updates:
  - package-ecosystem: "pip"
    directory: "/"
    schedule:
      interval: "weekly"
```

## 安全最佳实践

1. **定期审计**
   - 检查 GitHub Actions 日志
   - 检查 Secrets 是否泄露（GitHub 会自动扫描）
   - 更新依赖到最新版本

2. **最小权限原则**
   - Token 只给必要权限
   - GitHub Actions 使用最小权限配置

3. **输入验证**
   - 所有外部输入（Markdown 文件）都要验证
   - 限制文件大小和数量

4. **监控告警**
   - 开启 GitHub Security alerts
   - 配置 Vercel 部署通知

## 应急处理

如果怀疑 Token 泄露：

1. **立即撤销 Token**
   - Vercel：Settings > Tokens > Revoke
   - GitHub：Settings > Developer settings > Personal access tokens

2. **轮换 Secrets**
   ```bash
   # 生成新的 Token
   # 更新 GitHub Secrets
   # 重新部署
   ```

3. **检查日志**
   - 查看最近的 GitHub Actions 运行记录
   - 确认是否有异常输出

4. **通知用户**
   - 如果涉及用户数据，按 GDPR/CCPA 要求通知
