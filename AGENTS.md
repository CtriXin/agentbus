# AgentBus Rules

Always respond in Chinese-simplified.
Keep technical terms in English.

## Release Note Handoff Rule

每次完成一轮已落地改动后，都要把摘要追加到：

`./.ai/agent-release-notes.md`

要求：

1. 每次追加，不覆盖旧记录。
2. 至少包含：
   - 日期时间
   - Agent 名称
   - 改动文件范围
   - 改动内容摘要
   - 可复用 release note bullets
   - 验证结果

## Working Rules

1. 先保持 `agentbus` 可单独构建、可单独测试、可单独 `npm link`。
2. 优先维护跨宿主稳定性，不要把宿主特定逻辑塞进核心协议。
3. 做 CLI 改动时，同时更新文档和至少一个 CLI 测试。
