# 第三方内容与许可证

词笺的源代码使用项目根目录中的 MIT License。下列数据、服务与素材不因此变更其原有许可证或使用条款。

## ECDICT

离线中英词库来自 [ECDICT](https://github.com/skywind3000/ECDICT)，作者为 Linwei / skywind3000。项目中的转换脚本会把 ECDICT CSV 生成 SQLite 数据库，正式 APK 内置该数据库。

ECDICT 随附的 MIT License 保存在 [dictionary-license.txt](dictionary-license.txt)。发布衍生数据库或 APK 时应保留该许可证及来源说明。Android 安装包内的 `assets/licenses/` 同时保留词笺、ECDICT 与第三方内容声明。

## Free Dictionary API 与 Wiktionary

在线补充释义和标准发音通过 [Free Dictionary API](https://dictionaryapi.dev/) 获取。接口返回内容可能来自 Wiktionary 等上游项目；内容许可和署名要求以服务及其上游数据源的说明为准。

词笺不把在线返回内容作为项目源码的一部分发布，仅在用户主动查询时请求并在本机保留有限缓存。

## Unsplash 图片

阅读封面中的部分风景图片来自 Unsplash CDN。原始链接记录在 src/assets/landscape-sources.txt。这些图片遵循 Unsplash 的许可条款，不由词笺的 MIT License 重新授权。

## 开源依赖

React、Vite、Capacitor、Lucide、AndroidX、SQLite 插件等依赖遵循各自许可证。准确版本见 package-lock.json、Gradle 配置和依赖生成的许可证信息。
