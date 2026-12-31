# 2027 工作台

一个给自己用的 2027 年个人工作台：**手机、电脑打开同一个网址，改哪边都自动同步**。
苹果风格界面（左侧导航 + 右侧内容，手机端底部标签栏），三条工作线 + 四档轻重缓急，数据自动保存。

- 🌐 在线地址：https://mst1332.github.io/workbench-2027/
- 📦 代码仓库：https://github.com/mst1332/workbench-2027
- 🧱 技术栈：原生 HTML + CSS + ES Module（零构建、零依赖） · Supabase（PostgreSQL） · GitHub Pages

## 界面预览（电脑端）

| 今天待办 | 每周复盘 |
| --- | --- |
| ![今天待办](docs/screenshots/01-today.png) | ![每周复盘](docs/screenshots/04-review.png) |

| 项目跟进 | 灵感速记 |
| --- | --- |
| ![项目跟进](docs/screenshots/03-projects.png) | ![灵感速记](docs/screenshots/02-notes.png) |

> 手机端自动切换为底部标签栏布局；截图里的内容是演示数据。

---

## 功能一览

| 模块 | 能做什么 |
| --- | --- |
| **今天待办** | 填任务、选工作线（计划工作 / 战区工作 / 临时工作）、选轻重缓急（急 / 重 / 缓 / 轻）、填截止日期；做完打勾。**过期没做的标红**；支持**一键顺延到明天**；未来的任务按日期分组展示 |
| **今天要处理的**（页面顶部） | 逾期没做完的任务 + 卡住的项目，红色置顶提醒 |
| **灵感速记** | 随手记想法，打标签，按标签筛选 / 关键词搜索 |
| **项目跟进** | 记项目名、现在到哪一步、下一步做什么、卡在哪儿；任务可以挂到项目下；项目卡片上显示关联待办的完成进度；卡点不为空 → 卡片描红 |
| **每周复盘** | 自动统计：这周做完几件、按轻重缓急分布、按工作线分布、精力花在哪些项目上、卡点汇总；还能写一段周小结 |
| **云同步** | 手机 / 电脑输入同一个「同步口令」即共用一份数据；数据本地加密（AES-GCM）后才上传 |

### 两条贯穿全局的规则

1. **自动顺延**：昨天（更早）没做完的任务，打开页面时自动挪到今天，截止日改为今天，`顺延次数 += 跨过的天数`，任务永远不会消失。手动点「顺延到明天」也会 `+1`。
2. **自动保存**：每次改动立即写入本机 `localStorage`，并触发云同步（约 1 秒内上传）。关掉页面再打开还在。

### 优先级排序规则

- 工作线：**计划工作 › 战区工作 › 临时工作**（列表按这个顺序分组）
- 轻重缓急：**急 › 重 › 缓 › 轻**
- 同一工作线内先按轻重缓急排，再按截止日期排

---

## 目录结构

```
workbench-2027/
├─ index.html                 # 页面入口（外壳由 main.js 渲染）
├─ manifest.webmanifest       # PWA 信息（可"添加到主屏幕"）
├─ assets/
│  ├─ app.css                 # 苹果风样式（变量 / 布局 / 组件 / 响应式）
│  ├─ icon.svg
│  └─ js/
│     ├─ config.js            # ⚙️ 云端配置：Supabase 地址 + anon key
│     ├─ utils.js             # 日期 / 字符串小工具
│     ├─ ui.js                # 图标、toast、弹窗
│     ├─ store.js             # 数据层：状态、增删改、自动顺延、合并
│     ├─ sync.js              # 云同步：Supabase REST + AES-GCM 加密
│     ├─ main.js              # 入口：外壳、路由、焦点保持、启动
│     └─ views/
│        ├─ today.js          # 今天待办
│        ├─ notes.js          # 灵感速记
│        ├─ projects.js       # 项目跟进
│        ├─ review.js         # 每周复盘
│        └─ settings.js       # 设置（同步 / 备份）
├─ supabase/schema.sql        # Supabase 建表脚本
├─ server.mjs                 # 本地预览服务器（零依赖）
├─ package.json
└─ README.md
```

---

## 本地运行

需要 Node.js（≥ 18）。

```bash
cd workbench-2027
npm start            # 等价于 node server.mjs
# → http://localhost:5173/
```

- 本机浏览器打开 `http://localhost:5173/`
- 手机想在局域网看：让手机和电脑连同一个 WiFi，用终端里打印的 `http://192.168.x.x:5173/`（注意：局域网 http 地址没有加密能力，云同步请用 GitHub Pages 的 https 地址）

---

## 云端同步配置（Supabase）

代码里的 `assets/js/config.js` 需要填两个值（已在本仓库配好；换一个 Supabase 项目时照下面步骤重做）：

1. 打开 [supabase.com](https://supabase.com) 用 GitHub 登录 → **New project**（Region 选 Singapore，数据库密码随便设一个强密码记好）
2. 等 1~2 分钟项目就绪 → 左侧 **SQL Editor** → **New query** → 粘贴 `supabase/schema.sql` 全部内容 → **Run**
3. **Project Settings → API**（新界面叫 Data API）复制两个值填进 `assets/js/config.js`：

   ```js
   window.WB_CONFIG = {
     supabaseUrl: 'https://xxxxxxxxxxxx.supabase.co',
     supabaseKey: 'sb_publishable_... 或 eyJ...（anon key）',
   };
   ```

4. 提交并 push，等 GitHub Pages 重新发布

### 开启同步

打开网站 → 左下角「设置」→ 云同步里输入一个**同步口令**（至少 4 位）→ 开启同步。
在手机上也打开同一个网址，输入**同一个口令** → 两台设备就是同一份数据了。

原理：

```
同步口令 ──sha256──▶ 房间号 room（决定读数据库里的哪一行）
同步口令 ──PBKDF2─▶ 加密钥匙 aesKey（AES-GCM 256 位，加密整份数据后上传）
```

数据库里只存密文；口令只保存在你自己的设备上。**口令忘了谁也解不开**，请记牢（忘了只能重新开一个房间）。

---

## 日常更新流程（git）

```bash
# 1. 拉最新代码
git pull

# 2. 改代码（或让我帮你改）

# 3. 看看改了啥
git status

# 4. 提交 + 推送到 GitHub
git add -A
git commit -m "feat: 这次改了什么"
git push
```

推上去后 GitHub Pages 会自动重新发布（约 1 分钟），手机电脑刷新就是新版。
想回滚：`git log` 找到之前的提交，`git revert <commit>` 再 push。

---

## 数据说明

- 本机：`localStorage` 的 `wb2027_data_v1`（一份 JSON：tasks / notes / projects / reviews）
- 云端：Supabase 表 `workbench_docs`，一行 = 一个房间，`cipher` 字段是密文
- 多设备合并：每条记录都有 `updatedAt`，同一 id 取更新的那条；删除用 `deleted: true` 墓碑标记，不会"删了又被另一台设备同步回来"
- 备份：设置页可以「导出 JSON 备份 / 从 JSON 导入」

---

## 常见问题

**Q：手机上怎么用最方便？**
用手机浏览器打开 GitHub Pages 地址 → 分享菜单里选「添加到主屏幕」，就会像一个 App 一样全屏打开。

**Q：为什么局域网 http 地址开不了云同步？**
浏览器只在 https 或 localhost 下提供加密能力（WebCrypto）。正式用请用 GitHub Pages 的 https 地址。

**Q：Supabase 里看不到我的数据明文？**
对，上传前是加密的。检查数据是否同步成功，看左下角小圆点：「云同步已开启」= 正常；「同步出错」= 点设置里「立即同步」看错误信息。
