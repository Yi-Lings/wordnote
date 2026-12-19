<p align="center">
  <img src="docs/images/app-icon.png" width="112" alt="词笺应用图标">
</p>

<h1 align="center">词笺</h1>

<p align="center"><strong>读英文时，遇到不会的词，点一下就查；查过的词，顺手留下来。</strong></p>

<p align="center">
  <a href="https://github.com/Yi-Lings/wordnote/releases/latest">下载 Android 版</a>
  ·
  <a href="docs/DEVELOPMENT.md">技术路线与二次开发</a>
  ·
  <a href="CHANGELOG.md">更新记录</a>
</p>

## 为什么做词笺

我做词笺的初衷很简单：复盘英文阅读时，真正打断节奏的往往不是文章本身，而是在阅读、查词、抄词和整理单词本之间来回切换。

词笺把这些动作放进了同一个界面。你可以粘贴一篇正在复盘的文章，读到不认识的词时直接点开释义和发音，词条会自动进入你提前选好的单词本。读完之后，文章、笔记、生词和学习记录还在原来的位置，下一次可以接着复盘。

它不是一套课程，也不会催你完成打卡任务。它更像一本随手可用的阅读词笺，帮你少切几个应用，把注意力留给英语本身。

## 用一句话试试

[下载 v1.0.0 APK](https://github.com/Yi-Lings/wordnote/releases/download/v1.0.0/wordnote-v1.0.0.apk)（Android 7.0+）。从测试包迁移请先看下方「下载与安装」。

1. 新建并选中单词本「晨读」，再粘贴短文 *A sparrow landed on the window sill.*
2. 点按 **sparrow** 查看释义，回到「晨读」检查自动收录的单词和来源。
3. 试着给原句加一条笔记。离线时可查本地词库，在线释义和标准发音需要网络。

## 现在能做什么

- **导入自己的阅读材料**：直接粘贴英文文本，标题可以修改，正文中的英文单词可以点按查询。
- **中英双向查词**：内置 ECDICT 离线词库，包含约 77 万条词目，支持英文模糊搜索和中文释义搜索；本地没有结果时再尝试在线词典。
- **查词自动收词**：查词前先选择或新建单词本，查到的词会自动加入。四级、六级、考研或任何自定义分类都由你自己命名。
- **英音与美音**：优先播放在线标准录音，无法播放时使用 Android TTS；英音不可用时会自动尝试美音。
- **阅读笔记**：可以给整篇文章、段落、划选句子或单词写笔记和标签，也可以添加不同颜色的高亮。
- **整理和导出**：文章可以改名、删除、导出；笔记支持 PDF、TXT、Markdown 和 JSON；整个单词本可导出为每行一个单词的 TXT。
- **掌握状态与复习记录**：生词可以在“学习中”和“已掌握”之间切换，保留遇见次数和来源文章。
- **本地学习记录**：阅读和查词时长会计入学习统计；昵称、头像、文章、笔记、进度和单词本都保存在本机。
- **手势翻页**：四个主页面支持跟手左右滑动，快速反向时可以直接接管尚未结束的翻页。

## 应用截图

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/images/home.png" alt="词笺阅读首页"><br><strong>阅读首页</strong><br>内置文章，也可以导入自己的文本</td>
    <td align="center" width="33%"><img src="docs/images/dictionary.png" alt="词笺中英查词"><br><strong>中英查词</strong><br>模糊搜索、离线释义与发音</td>
    <td align="center" width="33%"><img src="docs/images/wordbook.png" alt="词笺生词本"><br><strong>自建单词本</strong><br>学习中、已掌握和 TXT 导出</td>
  </tr>
</table>

## 下载与安装

前往 [Releases](https://github.com/Yi-Lings/wordnote/releases/latest) 下载最新 APK。词笺支持 **Android 7.0（API 24）及以上版本**。安装包约 98 MiB，主要体积来自随包提供的完整离线词库；Release 同时提供 SHA-256 校验文件。

这是一个独立发布的开源应用，没有上架应用商店。首次安装时，Android 可能会询问是否允许从当前文件管理器或浏览器安装应用，按照系统提示授权即可。使用相同签名的新版 APK 覆盖安装、且没有清除应用数据时，通常会保留本地数据；升级前仍建议导出重要的单词本和笔记。

> **从开发测试包升级：** `v1.0.0` 是首个使用项目正式签名的公开版本。安装过此前 `词笺-debug.apk` 的用户，请先导出需要保留的数据，卸载测试包后再安装一次；后续正式版本可以正常覆盖升级。

## 隐私与联网

- 不需要注册账号，没有广告，也没有云同步。
- 单词本、文章、笔记、学习时长和个人资料默认只保存在设备本地。
- 离线词库不需要联网。在线补充释义和标准发音需要网络，并会向公共词典服务发送正在查询的英文单词。
- 卸载应用前，请先导出需要保留的单词本和笔记；卸载可能会清除本机数据。

## 给开发者

如果你想自己编译、替换词库、修改数据结构、扩展导出格式或继续开发 Android 原生能力，请阅读独立文档：

> **[技术路线与二次开发指南](docs/DEVELOPMENT.md)**

网页界面可以先这样运行：

~~~bash
npm ci
npm run dev
~~~

完整 Android 构建还需要准备 ECDICT 数据库，具体步骤、目录结构和故障排查都写在开发文档中。

## 参与项目

欢迎提交 Issue 描述真实使用中的问题，也欢迎通过 Pull Request 改进阅读、词典、笔记、无障碍体验或 Android 兼容性。提交前请至少运行：

~~~bash
npm run build
npm run lint
~~~

## 开源与第三方内容

词笺代码使用 [MIT License](LICENSE) 开源。ECDICT 词库、在线词典内容、图标和图片等第三方材料仍遵循各自的许可证或使用条款，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
