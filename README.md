# 云朵账本

一个可以直接部署到 GitHub Pages 的记账网站前端，登录与账本同步使用 Supabase。

## 这版包含什么

- GitHub Pages 托管前端
- Supabase Auth 邮箱密码登录/注册
- Supabase Postgres 存储账本
- Row Level Security 确保每个账号只能访问自己的数据
- 移动端优先的单页应用：记账 / 总览 / 周报 / 月报四个视图
- 一句话速记自动识别金额、日期、分类与用途，并在原话上框选标注
- 编辑、删除、CSV 导出、JSON 备份导入导出、手动刷新
- Supabase Realtime 实时同步与跨标签页同步

## 目录

- `index.html`：主应用（右上角登录 / 账号与数据管理，底部四视图导航）
- `ledger.html` / `weekly.html` / `monthly.html`：旧链接兼容跳转
- `styles.css`：移动端设计系统样式
- `app.js`：一句话识别、行内标注、账目管理与同步逻辑
- `config.js`：你的 Supabase 配置（需要自己填写）
- `supabase/schema.sql`：账本表和 RLS 策略（创建 `public.natural_ledger_records`）

## 第一步：创建 Supabase 项目

1. 在 Supabase 创建项目。
2. 打开 SQL Editor，执行 `supabase/schema.sql`。脚本会创建新的账本表 `public.natural_ledger_records`，并把它加入 Supabase Realtime 发布。
3. 进入 `Authentication -> URL Configuration`。
4. 配置：
   - `Site URL`：你的 GitHub Pages 正式地址
   - `Redirect URLs`：同样加入你的 GitHub Pages 地址

例如：

```text
https://你的用户名.github.io/仓库名/
```

## 第二步：填写前端配置

编辑 `config.js`：

```js
window.APP_CONFIG = {
  supabaseUrl: "https://YOUR-PROJECT.supabase.co",
  supabaseAnonKey: "YOUR_SUPABASE_PUBLISHABLE_KEY"
};
```

注意：

- 这里应该填写 **publishable key / anon key**，不要填写 `service_role` key
- `service_role` 绝不能放进前端仓库

## 第三步：部署到 GitHub Pages

1. 新建 GitHub 仓库并上传整个目录。
2. 进入 `Settings -> Pages`。
3. 选择从分支部署，分支选 `main`，目录选根目录。
4. 等待 GitHub Pages 发布。

## 使用说明

- 右上角「登录」：邮箱登录/注册；登录后点账号按钮可刷新数据、导出 CSV、JSON 备份与导入、退出登录
- 记账：输入一句话点「自动识别」，可手动微调后保存；点总览里的记录可编辑或删除
- 总览：月结余、近 7 日收支趋势与按日流水
- 周报 / 月报：按周、按月查看收支与分类排行

## 说明


- 如果你之前已经建过旧表 `public.ledger_entries`，这版前端将不再读取它；新数据会写入 `public.natural_ledger_records`。
- 未配置 `config.js` 或 Supabase SDK 加载失败时，记账与登录不可用，请先按上面步骤完成配置
- 登录后，账本数据保存在 Supabase，不再存 localStorage
- 同一账号在不同设备登录，会看到同一份账本
- 这版已加入实时同步、跨标签页同步和“刷新数据”按钮；如果你是从旧版本升级，请重新执行一次 `supabase/schema.sql`，确保 Realtime 已对 `public.natural_ledger_records` 生效
