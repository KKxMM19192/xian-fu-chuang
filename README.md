# 闲得慌の悬浮窗

闲浮窗 v1.0.2 是一个基于 Electron + Vue 的 Windows 桌面圆形悬浮窗。

## 功能

- 点击圆形展开视频、QQ、微信、音乐四个扇形按钮
- QQ 和微信分别通过 `tencent://`、`weixin://` URL Scheme 直接唤醒
- 视频和音乐通过绑定本机 `.lnk`、`.exe` 或 `.url` 快捷方式启动
- 已绑定的视频或音乐程序运行时优先唤醒现有窗口
- 右键视频或音乐扇形可重新选择或清除快捷方式
- 右键中心圆可更换图片、切换置顶状态、最小化到托盘或退出
- 单击托盘图标可隐藏或恢复悬浮窗，恢复时不抢占输入焦点
- 右键托盘图标可显示或隐藏悬浮窗、切换置顶状态或退出应用
- 上传的图片自动裁切并保存在本地

## 使用

QQ 和微信无需绑定快捷方式；首次点击视频或音乐时，选择对应的本机快捷方式或程序。

快捷方式和图片配置保存在：

```text
%APPDATA%\orbit-float
```

## 开发

```powershell
npm install
npm run dev
```

## 打包

生成安装版和便携版：

```powershell
npm run dist
```

生成未压缩运行目录：

```powershell
npm run pack
```

文件输出到 `dist/`。

## 自定义图标

将自己的 Windows 图标放到：

```text
build/icon.ico
```

Electron Builder 会在打包时自动使用该图标

## 环境

- Windows 10 / 11
- Node.js 22 或更高版本
