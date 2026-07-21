# 词笺技术路线与二次开发

本文面向准备编译或继续开发词笺的开发者。普通用户请回到项目根目录阅读 [README](../README.md)。

## 1. 产品边界

词笺是一款本地优先的 Android 英语阅读工具，核心流程是：

1. 用户选择一个自建单词本。
2. 用户阅读内置文章，或粘贴自己的英文材料。
3. 点按不认识的词，先查本地中英词库，再用在线词典补充。
4. 查询成功后自动把词加入当前单词本，并记录来源和遇见次数。
5. 用户继续做高亮、笔记、掌握状态管理和导出。

项目刻意不包含账号、服务器、云同步、OCR、课程系统和强制学习目标。二次开发时如果加入这些能力，建议保持现有本地数据可迁移，并明确新的隐私边界。

## 2. 总体架构

~~~mermaid
flowchart LR
  UI[React 页面与手势交互] --> STATE[App 状态与业务动作]
  STATE --> LOCAL[localStorage 本地学习数据]
  STATE --> DICT[词典服务]
  DICT --> SQLITE[Android SQLite / ECDICT]
  DICT --> ONLINE[Free Dictionary API 在线补充]
  STATE --> AUDIO[发音服务]
  AUDIO --> RECORDING[在线标准录音]
  AUDIO --> TTS[Android 原生 TTS]
  STATE --> EXPORT[导出服务]
  EXPORT --> FILES[Capacitor Filesystem + Share]
  WEB[Vite Web 构建] --> CAP[Capacitor Android]
  CAP --> APK[Android APK]
~~~

前端是一套 React 单页应用，Capacitor 负责把网页资源装进 Android WebView，并提供文件、分享、应用生命周期和 SQLite 桥接。发音有一个自定义 Android 插件，用来更可靠地选择 en-US 或 en-GB TTS voice。

## 3. 技术栈

| 层 | 方案 | 作用 |
| --- | --- | --- |
| UI | React 19 + TypeScript | 页面、状态和交互 |
| 构建 | Vite 8 | Web 开发与生产构建 |
| 图标 | Lucide React | 应用内图标 |
| Android 容器 | Capacitor 8 | WebView、生命周期和原生插件 |
| 本地词库 | SQLite + FTS5 | 77 万级词目、前缀与模糊检索 |
| 数据持久化 | localStorage | 单词本、文章、笔记、设置和统计 |
| 文件导出 | Capacitor Filesystem / Share | TXT、Markdown、JSON、PDF 分享 |
| 发音 | 在线录音 + Android TTS | 美音、英音与降级播放 |
| 静态检查 | TypeScript + Oxlint | 构建前检查 |

Android 当前配置：minSdk 24、targetSdk 36、compileSdk 36，Java 构建建议使用 Android Studio 随附的 JBR 21。

## 4. 目录结构

~~~text
src/
  App.tsx                       主要页面、业务状态和交互入口
  App.css                       完整界面与动效样式
  ProfileIdentity.tsx           昵称与头像编辑
  components/
    MotionPresence.tsx          弹层和页面进退场
    SwipePager.tsx              可中断、跟手的主页面滑动状态机
  hooks/useLocalStorage.ts      本地 JSON 状态封装
  services/
    dictionary.ts               SQLite、模糊搜索、在线词典
    pronunciation.ts            在线录音与 TTS 降级链
    articleExport.ts            文章与笔记导出
    wordbookExport.ts           单词本 TXT 导出
scripts/
  build_dictionary_db.py        ECDICT CSV -> SQLite/FTS5
  copy-dictionary-db.mjs        将数据库复制进 Android assets
  generate-android-assets.ps1   生成 Android 图标和启动资源
android/
  app/src/main/java/com/shici/english/
    MainActivity.java
    PronunciationPlugin.java    Android 原生 TTS 插件
docs/
  DEVELOPMENT.md                本文
  images/                       README 真机截图
~~~

## 5. 状态与本地数据

当前没有业务服务器。除只读词典数据库外，用户数据都以 JSON 存在 WebView 的 localStorage 中。

| Key | 内容 |
| --- | --- |
| shici-saved-words | 已收藏单词、来源、遇见次数、掌握状态 |
| shici-word-books | 自建单词本 |
| shici-active-word-book | 当前自动收词目标 |
| shici-recent-searches | 最近查询 |
| shici-reading-progress | 每篇文章阅读进度 |
| shici-study-stats-v2 | 每日与累计学习时长 |
| shici-pronunciation-accent | 美音或英音偏好 |
| shici-online-dictionary | 最近在线查询缓存，最多 250 条 |
| shici-custom-articles | 用户导入的文章 |
| shici-reading-notes | 高亮和笔记 |
| shici-user-profile | 昵称与头像 |

修改结构时应增加 schemaVersion 或在 App 启动时做兼容迁移。不要直接更名或清空现有 Key，否则覆盖安装后会丢失用户数据。

## 6. 词典路线

### 6.1 查询顺序

1. Android 上先打开打包在 assets 中的 dictionary.db。
2. 英文查询先走 FTS5 前缀匹配，再用 LIKE 补充模糊结果并去重。
3. 中文查询匹配 translation 和 definition。
4. 本地没有有效结果时，读取最近在线缓存。
5. 仍未命中时请求 dictionaryapi.dev，并把结果放入有限缓存。
6. 浏览器开发模式没有原生 SQLite，会使用 src/data.ts 中的小型演示词表。

### 6.2 为什么仓库不直接提交完整数据库

当前 SQLite 文件约 165 MB，超过 GitHub 单文件限制；原始 ECDICT CSV 也很大。它们不会进入 Git 历史，但正式 APK 会包含构建后的完整词库。

从源码构建完整 Android 版本时，先获取 [ECDICT](https://github.com/skywind3000/ECDICT) 的 ecdict.csv，放到 data/ecdict.csv，然后运行：

~~~bash
python scripts/build_dictionary_db.py \
  data/ecdict.csv \
  public/assets/databases/dictionary.db
~~~

Windows PowerShell 可以直接写成一行：

~~~powershell
python .\scripts\build_dictionary_db.py .\data\ecdict.csv .\public\assets\databases\dictionary.db
~~~

生成脚本会创建 entries 表、唯一索引和无内容 FTS5 表 entries_fts。如果替换词库，请保留 word、phonetic、definition、translation、part_of_speech、detail、audio 这些字段，或同步修改 src/services/dictionary.ts。

### 6.3 Capacitor 资源复制顺序

vite.config.ts 设置了 publicDir: false，避免 Web 构建阶段反复复制 165 MB 数据库。npm run android:sync 的顺序是：

1. npm run build
2. cap sync android
3. npm run dictionary:sync

第三步必须放在 cap sync 之后，因为 Capacitor 会重建 android/app/src/main/assets/public。如果交换顺序，数据库会被清掉，APK 虽然能安装，但离线词典不可用。

## 7. 发音路线

发音按以下顺序执行：

1. 查找所选口音对应的在线标准录音。
2. 没有录音或播放失败时，调用 Android 原生 PronunciationPlugin。
3. 原生插件优先选择设备上已安装的精确 en-US 或 en-GB voice，再退到同地区语言配置。
4. 用户选择英音但英音链路不可用时，业务层自动尝试美音。
5. 新的发音请求会取消旧请求，避免连续点按产生叠音。

Android 设备是否真正拥有英音或美音仍取决于系统 TTS 引擎和已下载 voice。开发时不要把“调用成功”等同于“已经出声”，原生插件对英音额外检查了音频回调。

## 8. 阅读、笔记和导出

- 导入文本按空行拆成段落，生成本地 Article。
- 点词时携带文章 ID、标题和段落序号，便于保存来源和定位笔记。
- 笔记支持 highlight、text、word、article 四种类型。
- Web 开发模式使用浏览器下载；Android 使用 Filesystem 写入缓存，再调用系统 Share Sheet。
- PDF 用于直接分享；JSON 是结构化备份，适合后续增加导入恢复。

## 9. 手势与动效

SwipePager.tsx 使用单一像素 offset 驱动所有主页面，四页常驻，手指移动时直接更新 DOM transform。松手后的吸附用 requestAnimationFrame 逐帧推进。

吸附动画可以被下一次手势立即接管：新的 pointer down 会冻结当前 offset，以第一次的目标页重新建立坐标，并重新采样速度。Android touch 使用浏览器隐式 pointer capture；根节点不会强行夺取 touch capture，并会忽略从子元素冒泡的 lostpointercapture，否则真机会在刚开始拖动时把手势误判为取消。

底部导航是独立路径。点击导航会原子取消横向状态，只保留轻微向上进入动画。

修改手势后至少验证：

- 单次左滑、右滑和首尾回弹。
- 第一次吸附进行到早、中、晚阶段时立即反向。
- 连续左右交替 10 次，不允许卡死、错页或残留 transform。
- 深度滚动后横滑，目标页仍从顶部显示。
- 输入框、分段控件和弹层不触发主页面滑动。
- Android 真机或模拟器触摸，不要只测桌面鼠标。

## 10. 开发与构建

### 10.1 环境

- Node.js 22.12 或更高版本
- npm
- Python 3（生成完整词典时需要）
- Android Studio / Android SDK 36
- JDK 21（可直接使用 Android Studio JBR）

### 10.2 Web 开发

~~~bash
npm ci
npm run dev
npm run build
npm run lint
~~~

### 10.3 Android

确保 public/assets/databases/dictionary.db 已生成，然后执行：

~~~bash
npm run android:sync
npm run android:open
~~~

或直接构建调试 APK：

~~~powershell
$env:JAVA_HOME='C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_SDK_ROOT="$env:LOCALAPPDATA\Android\Sdk"
cd android
.\gradlew.bat assembleDebug
~~~

输出位于 android/app/build/outputs/apk/debug/app-debug.apk。正式发行请使用自己的 release keystore，并通过环境变量或 CI Secret 管理密码；不要把 keystore、签名密码或 local.properties 提交到仓库。签名密钥决定 Android 的升级身份，发布后必须长期备份并保持一致；更换或丢失密钥会导致用户无法直接覆盖安装后续版本。

## 11. 二次开发入口

- 新增主页面：扩展 Tab、navItems、renderMainTab，并检查 SwipePager 的顺序。
- 新增笔记类型：扩展 NoteType、编辑器、列表渲染和导出序列化。
- 更换词典：优先保持 SQLite schema；需要更强检索时可替换 FTS tokenizer。
- 增加备份恢复：基于现有 JSON 导出定义版本化导入，不要直接覆盖 localStorage。
- 增加云同步：先定义冲突策略、端到端加密与用户撤回机制，再接入账号系统。
- 增加 OCR：建议作为独立导入适配器，只输出纯文本给现有文章流程。

## 12. 提交前检查

~~~bash
npm run build
npm run lint
~~~

涉及 Android、SQLite、TTS、文件分享或触摸手势的修改，还应在至少一台 Android 设备或模拟器上走完对应流程。仓库不会提交完整数据库、APK、构建缓存、调试密钥、浏览器测试资料或本机 SDK 路径。
