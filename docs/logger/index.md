# 错误码与警告码参考

MotaJS 3.0 通过 `@motajs/common` 提供的命名空间日志机制（`createLogger(scope, messages)`）由各模块自持错误码与警告码，不再集中写入底层公共表。

## 控制台格式与文档锚点

- **错误码**：`[ERROR <scope>:<code>] ... See /_docs/logger/<scope>.html#error-<code>`
- **警告码**：`[WARNING <scope>:<code>] ... See /_docs/logger/<scope>.html#warn-<code>`

占位符 `\$1`、`\$2` 等按参数顺序替换。自定义扩展或插件只需调用 `createLogger('my-plugin', { error: {...}, warn: {...} })` 即可侧载自己的日志空间，并自动纳入全局 `logger.catch()` 与 `logger.addSink()` 管线。

### 在测试与脚本中捕获日志

```ts
import { logger } from '@motajs/common';

const { ret, info } = logger.catch(() => {
    // 捕获期间所有子 Logger 产生的错误与警告（含 scope、code、level、message）
});
```

## 各模块错误码导航

| 模块 | 命名空间 | 错误码数 | 警告码数 | 文档页 |
| --- | --- | ---: | ---: | --- |
| `src/client` | `client` | 1 | 2 | [查看](./client.md) |
| `src/data` | `data` | 11 | 8 | [查看](./data.md) |
| `@user/client-base` | `client-base` | 12 | 31 | [查看](./client-base.md) |
| `@user/client-modules` | `client-modules` | 5 | 2 | [查看](./client-modules.md) |
| `@user/data-base` | `data-base` | 6 | 31 | [查看](./data-base.md) |
| `@user/data-common` | `data-common` | 5 | 21 | [查看](./data-common.md) |
| `@user/data-state` | `data-state` | 8 | 4 | [查看](./data-state.md) |
| `@user/data-system` | `data-system` | 0 | 21 | [查看](./data-system.md) |
| `@motajs/animate` | `animate` | 5 | 1 | [查看](./animate.md) |
| `@motajs/layout` | `layout` | 0 | 2 | [查看](./layout.md) |
| `@motajs/render` | `render` | 9 | 16 | [查看](./render.md) |
| `@motajs/render-anim` | `render-anim` | 15 | 0 | [查看](./render-anim.md) |
| `@motajs/render-vue` | `render-vue` | 0 | 2 | [查看](./render-vue.md) |
| `@motajs/system` | `system` | 1 | 7 | [查看](./system.md) |
| `@motajs/audio` | `audio` | 2 | 8 | [查看](./audio.md) |
| `@motajs/common` | `common` | 1 | 0 | [查看](./common.md) |
| `@motajs/loader` | `loader` | 2 | 2 | [查看](./loader.md) |
