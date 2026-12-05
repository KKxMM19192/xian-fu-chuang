# Isusue 01

## 状态：已解决

## 问题

点击悬浮窗上的 QQ 按钮后，虽然能够唤起 QQ 界面，但随后出现界面卡死（无响应）的情况

### 复现步骤

1. 启动悬浮窗程序
2. 确保 QQ 处于后台运行或最小化/托盘状态
3. 点击悬浮窗上的 QQ 快捷按钮
4. 观察唤起后的界面状态

### 运行环境

- Windows 11家庭中文版
- 软件版本：v1.0
- QQ版本：9.9.27-45758 (64位)

### 解决方案

QQ和微信都改成在用户点击后直接调用各自注册的 URL Scheme：QQ使用`tencent://externalCommand?subcmd=openExternalWindow&scene=;peerUid-;chatType=;windowName=MainWindow;notNeedFuin=1`；微信使用`weixin://jump/mainframe/`直接恢复主界面。点击按钮后程序会立即通过 shell.openExternal 调用对应协议，成功即返回，失败则直接向界面返回唤起失败。
