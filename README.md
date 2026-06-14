# 单店版扫码点餐系统

这是一个可运行的 H5 扫码点餐原型，包含顾客点餐页、商家后台、菜单数据、订单状态流转和桌台二维码。

## 本地启动

```bash
cd /Users/xuanyuzhou/Documents/微信小程序/scan-order-prototype
/Users/xuanyuzhou/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node server.js
```

打开：

- 顾客端：http://127.0.0.1:3000/?tableId=T01
- 商家后台：http://127.0.0.1:3000/admin

后台演示账号：

```text
admin
123456
```

## 让别人访问

`127.0.0.1` 只能自己电脑访问。要给别人访问，需要部署到公网服务器，获得一个 HTTPS 地址。

推荐最快方式：Render。

1. 把 `scan-order-prototype` 上传到 GitHub 仓库。
2. 打开 https://render.com 并用 GitHub 登录。
3. New + -> Web Service。
4. 选择你的 GitHub 仓库。
5. 配置：
   - Environment: Node
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Health Check Path: `/api/health`
6. 部署成功后，Render 会给你一个类似这样的地址：

```text
https://scan-order-prototype.onrender.com
```

顾客端：

```text
https://scan-order-prototype.onrender.com/?tableId=T01
```

商家后台：

```text
https://scan-order-prototype.onrender.com/admin
```

## 注意

当前版本用 `data/store.json` 存数据，适合面试演示和原型验证。云平台重启或重新部署后，订单数据可能重置。

如果要长期真实使用，下一步建议接 PostgreSQL/MySQL 数据库，并把后台账号密码改成正式登录鉴权。
