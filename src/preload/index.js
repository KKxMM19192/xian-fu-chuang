// contextBridge用于安全暴露API，ipcRenderer用于和主进程通信。
import { contextBridge, ipcRenderer } from 'electron'

// 只向页面暴露少量明确能力，不把ipcRenderer或Node API直接交给Vue页面
contextBridge.exposeInMainWorld('floatingWindow', {
  // 控制透明区域是否允许鼠标穿透
  setMousePassthrough: (shouldIgnore) =>
    ipcRenderer.send('window:set-mouse-passthrough', shouldIgnore),

  // 由主进程调用 Windows 原生窗口拖动。
  startDrag: () => ipcRenderer.invoke('window:drag-start'),

  // 主进程检测到鼠标松开后通知界面恢复交互状态。
  onDragFinished: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('window:drag-finished', listener)
    return () => ipcRenderer.removeListener('window:drag-finished', listener)
  },

  // 打开悬浮窗原生右键菜单。
  showContextMenu: () => ipcRenderer.send('window:show-context-menu'),

  // 右键菜单选择“更换图片”后，通知 Vue 页面打开文件选择框。
  onRequestImagePicker: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('window:request-image', listener)
    return () => ipcRenderer.removeListener('window:request-image', listener)
  },

  // 启动指定按钮：QQ/微信走 URL Scheme，视频/音乐走本机快捷方式。
  launchShortcut: (slot) => ipcRenderer.invoke('shortcut:launch', slot),

  // 更新指定按钮的快捷方式绑定。
  rebindShortcut: (slot) => ipcRenderer.invoke('shortcut:rebind', slot),

  // 清除指定按钮的快捷方式绑定。
  unbindShortcut: (slot) => ipcRenderer.invoke('shortcut:unbind', slot),

  // 获取视频和音乐当前的快捷方式绑定状态。
  getShortcutBindings: () => ipcRenderer.invoke('shortcut:get-bindings'),

  // 右键单个扇形时打开快捷方式管理菜单。
  showShortcutMenu: (slot) => ipcRenderer.send('shortcut:show-menu', slot),

  // 监听快捷方式绑定状态变化。
  onShortcutsChanged: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('shortcuts:changed', listener)
    return () => ipcRenderer.removeListener('shortcuts:changed', listener)
  }
})
