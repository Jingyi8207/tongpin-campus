# 同频校园

面向对外经济贸易大学学生的校园找搭子桌面应用。用户通过校园邮箱验证码注册，发布最多两条找搭子需求，由 AI 计算单需求匹配度；双方接受邀请后可以聊天、发起共同约定，并使用 AI 破冰和联网地点推荐。

## 核心功能

- 校园邮箱验证码注册与登录状态恢复
- 昵称、专业、年级、性别和自定义头像
- AI 访谈生成需求，也支持手动填写、删除需求
- 基于活动内容、时间、地点及相处条件的 AI 单需求评分
- 针对具体需求发出、撤销、接受邀请及解除配对
- 本地持久化聊天、未读提醒和双窗口实时演示
- 双方共同约定及接受／拒绝流程
- AI 破冰话题与对外经济贸易大学附近的联网地点推荐

## 技术架构

- **界面：** React、TypeScript、Vite、Tailwind CSS
- **桌面容器：** Electron，使用 IPC 调用本地服务
- **服务端：** Node.js、Express
- **数据库：** SQLite（Node.js `node:sqlite`）
- **实时消息：** WebSocket
- **邮件：** Nodemailer + SMTP
- **AI：** 兼容 OpenAI 格式的模型 API；地点推荐使用模型联网检索能力，不依赖地图服务

Electron 主进程负责窗口、IPC 和后端生命周期；Express 处理认证、业务数据与 AI 请求；SQLite 保存用户、需求、邀请、配对、消息和约定。当前多个演示窗口共享同一台电脑上的数据库与后端服务。

## 本地开发

要求：macOS（Apple 芯片）、Node.js 24+。

```bash
npm install
cp .env.example .env
```

在本机 `.env` 中填写 SMTP 和 AI 配置：

```dotenv
SMTP_HOST=smtp.qq.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=你的发件邮箱
SMTP_PASS=你的SMTP授权码
FROM_NAME=同频校园

AI_API_KEY=你的模型API密钥
AI_BASE_URL=https://api.moonshot.cn/v1
AI_MODEL=你的模型名称
```

启动开发环境：

```bash
npm run dev:desktop
```

也可以分别启动：

```bash
npm run server
npm run dev
```

## 测试与构建

```bash
node test-ai-card.cjs
node test-match-scoring.cjs
node test-avatar.cjs
node test-request-matches.cjs
node test-plans.cjs
node test-venue-search.cjs
node test-venue-validation.cjs
npm run build
npm run build:desktop
```

安装包输出到 `release/`，目标为 Apple 芯片 macOS。当前未配置 Apple 开发者签名。

## 数据与安全

- `.env` 已被 Git 忽略，不得提交真实邮箱授权码或 AI 密钥。
- 本地数据库、备份、聊天记录、构建产物和开发依赖均不进入仓库。
- 邮件验证码仅保存哈希，具有有效期、重发间隔和错误次数限制。
- 学号邮箱验证证明用户能接收对应邮箱的邮件，不等同于学校官方学籍接口认证。
- AI 请求由后端发起，密钥不直接交给页面；访谈和需求内容会发送给所配置的模型服务。
- 构建或分发安装包前，应确认真实凭据不会随安装包外发。

## 当前边界

当前版本定位于本机演示与小范围功能验证，不是开箱即用的多人商用系统。不同电脑默认使用不同的本地数据库，不能直接互相匹配或聊天。

正式跨电脑使用需要统一部署 Express 服务和共享数据库，将文件头像迁移到对象存储，并完善 HTTPS、账号安全、邮件服务、AI 成本控制、内容治理、隐私政策、备份和监控。
