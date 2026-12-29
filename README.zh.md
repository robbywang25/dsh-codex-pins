# dsh-codex-pins

[English](README.md) | 中文

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 做 **Codex 那样的会话置顶**：侧边栏分成 **置顶**、**最近** 两栏，各自滚动；置顶过的会话不会再出现在「最近」里。

```
┌─ 侧边栏 ──────────────────────┐
│  新会话                       │
│                               │
│  置顶                         │
│    📌 修登录流程          3小时 │
│    📌 周报                2天  │
│  ───────────────────────────  │
│  最近                         │
│    其他会话…                  │
└───────────────────────────────┘
```

## 安装

```sh
dsh plugin --profile web add github:robbywang25/dsh-codex-pins
dsh plugin --profile desktop add github:robbywang25/dsh-codex-pins
```

重启 DeepSeek Harness（或 DSH Desktop）后：

1. 鼠标移到会话行，点图钉。
2. 或者打开会话后，点标题栏图钉。
3. 侧边栏上面是 **置顶**，下面是 **最近**。点置顶行打开；再点图钉会回到「最近」。

## 为什么自己写

社区现有的置顶插件要么把会话挤到工作区内部排序，要么藏在底栏「已置顶」面板里，还要再点一次。Codex / ChatGPT 是置顶和最近分成两栏。这个插件就做这一件事。

## 行为

- 后置顶的排在最前。
- 名单存在当前源的 `localStorage`（`dsh-codex-pins.v1`）。
- 如果以前装过 `dsh-session-pin`，会把本地置顶名单导入一次。
- 新版 Harness 用会话行标识区分同名条目。旧版只有标题时，如果同名条目无法区分，插件保留这一行。可打开目标会话，再用标题栏的图钉。若同名会话都已置顶，则一起从最近列表隐藏。
- 置顶上限为 50 条。当前窗口只显示已有的会话。刷新或切换窗口不会删除暂时看不到的置顶。满额且有看不到的条目时，可以选择用新会话替换其中最早置顶的一条。取消后保留原名单。
- 每次点击时重读本机名单，只修改选中项。若两个窗口在同一时刻写入，本机存储仍可能只保留最后一次写入。存储不可用时会提示，未保存的置顶不会隐藏原会话。
- 纯 UI：不发模型请求、不开 Host HTTP、不读会话日志、没有 install 脚本。

## 卸载

```sh
dsh plugin --profile desktop remove dsh-codex-pins
dsh plugin --profile web remove dsh-codex-pins
```

## 插件市场

直接安装使用当前仓库标识 `github:robbywang25/dsh-codex-pins`。

## 开发

`pin-store.mjs` 是置顶规范化、增删、可见性、行匹配和相对时间算法的唯一源文件。`client.entry.mjs` 导入这些函数，esbuild 生成 DSH ModuleLoader 实际加载的 `client.js`；React 仍由 DSH 在运行时提供。

```sh
npm ci
npm run build
npm run check
```

源文件和生成的 `client.js` 一起提交。CI 与打包会拒绝过期产物。测试在独立的 ModuleLoader 和内存 DOM 中载入实际分发文件，用合成会话和模拟存储检查交互。使用者无需重新构建。

## License

MIT
