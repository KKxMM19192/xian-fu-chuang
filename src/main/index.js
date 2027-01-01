import { app, BrowserWindow, dialog, ipcMain, Menu, screen, shell, Tray } from 'electron'
import koffi from 'koffi'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const __dirname = path.dirname(fileURLToPath(import.meta.url))
// 固定用户数据目录，保证开发版、安装版和便携版共用图片及快捷方式配置。
app.setPath('userData', path.join(app.getPath('appData'), 'orbit-float'))
const WINDOW_SIZE = 300
const user32 = koffi.load('user32.dll')
const POINT = koffi.struct('POINT', {
  x: 'int32_t',
  y: 'int32_t'
})
const RECT = koffi.struct('RECT', {
  left: 'int32_t',
  top: 'int32_t',
  right: 'int32_t',
  bottom: 'int32_t'
})
const GetCursorPos = user32.func('bool __stdcall GetCursorPos(_Out_ POINT *point)')
const GetWindowRect = user32.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ RECT *rect)')
const SetWindowPos = user32.func(
  'bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t insertAfter, int x, int y, int cx, int cy, uint32_t flags)'
)
const GetAsyncKeyState = user32.func('short __stdcall GetAsyncKeyState(int virtualKey)')
const ShowWindowAsync = user32.func('bool __stdcall ShowWindowAsync(intptr_t hwnd, int command)')
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(intptr_t hwnd)')
const GetForegroundWindowHandle = user32.func('intptr_t __stdcall GetForegroundWindow()')
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)')
const URL_SCHEME_ACTIVATIONS = {
  qq: 'tencent://externalCommand?subcmd=openExternalWindow&scene=;peerUid-;chatType=;windowName=MainWindow;notNeedFuin=1',
  wechat: 'weixin://jump/mainframe/'
}

let mainWindow = null
let dragTimer = null
let dragState = null
let tray = null

// 四个固定功能槽位，不允许渲染进程传入任意可执行路径。
const SHORTCUT_LABELS = {
  video: '视频',
  qq: 'QQ',
  wechat: '微信',
  music: '音乐'
}

// 常见客户端会创建多个顶层窗口；优先选择产品主窗口，避免恢复聊天/评论等次级页面。
const SHORTCUT_WINDOW_HINTS = {
  video: {},
  music: {
    preferredTitles: ['QQ音乐', 'QQMusic'],
    blockedTitles: ['评论', '评论详情', 'Comment']
  }
}

// 获取保存快捷方式绑定关系的本地文件路径。
function getShortcutStorePath() {
  return path.join(app.getPath('userData'), 'shortcuts.json')
}

// 读取快捷方式配置；文件不存在或损坏时返回空配置。
async function readShortcutBindings() {
  try {
    const content = await fs.readFile(getShortcutStorePath(), 'utf8')
    const parsed = JSON.parse(content)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

// 将快捷方式配置写回用户数据目录。
async function writeShortcutBindings(bindings) {
  await fs.mkdir(path.dirname(getShortcutStorePath()), { recursive: true })
  await fs.writeFile(getShortcutStorePath(), JSON.stringify(bindings, null, 2), 'utf8')
}

// 验证槽位名称，防止渲染进程构造未定义的快捷方式类型。
function normalizeShortcutSlot(slot) {
  return Object.hasOwn(SHORTCUT_LABELS, slot) ? slot : null
}

// 通知界面刷新视频和音乐的快捷方式绑定状态。
function notifyShortcutBindingsChanged() {
  mainWindow?.webContents.send('shortcuts:changed')
}

// 读取 Electron 窗口对应的原生 HWND。
function getMainWindowHandle() {
  if (!mainWindow) return null
  const handle = mainWindow.getNativeWindowHandle()
  return handle.length >= 8 ? handle.readBigUInt64LE(0) : BigInt(handle.readUInt32LE(0))
}

// 停止物理坐标拖动，并通知渲染进程恢复指针状态。
function stopWindowDrag(notifyRenderer = true) {
  if (dragTimer) {
    clearInterval(dragTimer)
    dragTimer = null
  }
  dragState = null
  if (notifyRenderer) {
    mainWindow?.webContents.send('window:drag-finished')
  }
}

// 通过窗口句柄显示并激活外部应用，不移动鼠标指针。
function activateWindowHandle(windowHandle) {
  mainWindow?.focus()
  ShowWindowAsync(windowHandle, 5)
  SetWindowPos(windowHandle, 0, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040)
  SetWindowPos(windowHandle, -1, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040)
  SetWindowPos(windowHandle, -2, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040)
  const foregroundSet = SetForegroundWindow(windowHandle)
  return (
    foregroundSet ||
    GetForegroundWindowHandle() === windowHandle ||
    Boolean(IsWindowVisible(windowHandle))
  )
}

// 在启动快捷方式之前，尝试激活该程序已经存在的主窗口。
async function focusExistingShortcut(shortcutPath, slot) {
  const encodedPath = Buffer.from(shortcutPath, 'utf8').toString('base64')
  const hints = SHORTCUT_WINDOW_HINTS[slot] || {}
  const encodedHints = Buffer.from(JSON.stringify(hints), 'utf8').toString('base64')
  const script = `
    $ErrorActionPreference = 'Stop'
    $shortcutPath = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedPath}'))
    $windowHints = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedHints}')) |
      ConvertFrom-Json
    $wsh = New-Object -ComObject WScript.Shell

    if ([IO.Path]::GetExtension($shortcutPath) -ieq '.lnk') {
      $targetPath = $wsh.CreateShortcut($shortcutPath).TargetPath
    } else {
      $targetPath = $shortcutPath
    }

    if ([IO.Path]::GetExtension($targetPath) -ine '.exe') {
      Write-Output 'NOT_APPLICABLE'
      exit 0
    }

    $targetPath = [IO.Path]::GetFullPath($targetPath)
    $processName = [IO.Path]::GetFileNameWithoutExtension($targetPath)
    $processes = @(
      Get-Process -Name $processName -ErrorAction SilentlyContinue |
        Where-Object {
          $processPath = $_.Path
          $processPath -and [IO.Path]::GetFullPath($processPath) -ieq $targetPath
        }
    )

    if ($processes.Count -eq 0) {
      Write-Output 'NOT_RUNNING'
      exit 0
    }

    Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Collections.Generic;

public class AppWindowActivation
{
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder text, int count);

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsWindowEnabled(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern IntPtr GetWindow(IntPtr hWnd, uint command);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
    public static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int index);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    public class WindowInfo
    {
        public IntPtr Handle;
        public uint ProcessId;
        public string Title;
        public string ClassName;
        public int Width;
        public int Height;
        public long Area;
        public bool Visible;
        public bool Enabled;
        public bool Minimized;
        public bool Owned;
        public bool ToolWindow;
        public bool IsMainHandle;
        public int Score;
    }

    private static int GetTitleScore(
        string title,
        string[] preferredTitles,
        string[] blockedTitles)
    {
        int score = 0;
        if (!String.IsNullOrWhiteSpace(title))
        {
            foreach (string preferredTitle in preferredTitles)
            {
                if (String.Equals(title, preferredTitle, StringComparison.OrdinalIgnoreCase))
                {
                    score += 1000;
                    break;
                }
                if (title.IndexOf(preferredTitle, StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    score += 450;
                }
            }

            foreach (string blockedTitle in blockedTitles)
            {
                if (title.IndexOf(blockedTitle, StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    score -= 1400;
                }
            }
        }
        return score;
    }

    public static List<WindowInfo> FindWindows(
        HashSet<uint> processIds,
        HashSet<long> mainHandles,
        string[] preferredTitles,
        string[] blockedTitles)
    {
        List<WindowInfo> windows = new List<WindowInfo>();
        EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
        {
            uint processId;
            GetWindowThreadProcessId(hWnd, out processId);
            if (!processIds.Contains(processId)) return true;

            StringBuilder title = new StringBuilder(GetWindowTextLength(hWnd) + 2);
            GetWindowText(hWnd, title, title.Capacity);
            StringBuilder className = new StringBuilder(256);
            GetClassName(hWnd, className, className.Capacity);
            RECT rect;
            GetWindowRect(hWnd, out rect);
            int width = Math.Max(0, rect.Right - rect.Left);
            int height = Math.Max(0, rect.Bottom - rect.Top);
            bool visible = IsWindowVisible(hWnd);
            bool enabled = IsWindowEnabled(hWnd);
            bool minimized = IsIconic(hWnd);
            bool owned = GetWindow(hWnd, 4) != IntPtr.Zero;
            long extendedStyle = GetWindowLongPtr(hWnd, -20).ToInt64();
            bool toolWindow = (extendedStyle & 0x00000080L) != 0;
            bool isMainHandle = mainHandles.Contains(hWnd.ToInt64());
            int score = GetTitleScore(title.ToString(), preferredTitles, blockedTitles);

            if (isMainHandle) score += 1300;
            if (visible) score += 220;
            if (minimized) score += 120;
            if (!enabled) score -= 1800;
            if (owned) score -= 500;
            if (toolWindow) score -= 1200;
            if (!visible && !minimized && !isMainHandle) score -= 300;
            score += (int)Math.Min(120, (long)width * (long)height / 20000);

            windows.Add(new WindowInfo
            {
                Handle = hWnd,
                ProcessId = processId,
                Title = title.ToString(),
                ClassName = className.ToString(),
                Width = width,
                Height = height,
                Area = (long)width * (long)height,
                Visible = visible,
                Enabled = enabled,
                Minimized = minimized,
                Owned = owned,
                ToolWindow = toolWindow,
                IsMainHandle = isMainHandle,
                Score = score
            });
            return true;
        }, IntPtr.Zero);
        return windows;
    }

}
"@

    $processIds = [Collections.Generic.HashSet[uint32]]::new()
    foreach ($process in $processes) {
      [void]$processIds.Add([uint32]$process.Id)
    }

    $mainHandles = @(
      $processes |
        Where-Object { $_.MainWindowHandle -ne 0 } |
        ForEach-Object { [int64]$_.MainWindowHandle }
    )
    $mainHandleSet = [Collections.Generic.HashSet[int64]]::new()
    foreach ($handle in $mainHandles) {
      [void]$mainHandleSet.Add([int64]$handle)
    }
    $preferredTitles = @($windowHints.preferredTitles | Where-Object { $_ })
    $blockedTitles = @($windowHints.blockedTitles | Where-Object { $_ })
    $windows = [AppWindowActivation]::FindWindows(
      $processIds,
      $mainHandleSet,
      [string[]]$preferredTitles,
      [string[]]$blockedTitles
    )

    $candidateWindows = @(
      $windows |
        Where-Object {
          $_.Enabled -and -not $_.ToolWindow -and
          ($_.Visible -or $_.Minimized -or $_.IsMainHandle -or $_.Title) -and
          $_.Width -ge 160 -and $_.Height -ge 100
        }
    )

    if ($windowHints.preferLargest) {
      $window = $candidateWindows |
        Sort-Object Area -Descending |
        Select-Object -First 1
    } else {
      $window = $candidateWindows |
        Sort-Object Score, Area -Descending |
        Select-Object -First 1
    }

    if (-not $window) {
      Write-Output 'NOT_RUNNING'
      exit 0
    }

    Write-Output ('FOUND|' + $window.Handle.ToInt64())
  `

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      {
        encoding: 'utf8',
        timeout: 10000,
        windowsHide: true
      }
    )

    const status = stdout.trim()
    if (!['NOT_APPLICABLE', 'NOT_RUNNING'].includes(status) && !status.startsWith('FOUND|')) {
      console.warn(`Unexpected shortcut focus status for ${slot}:`, status)
    }

    if (status.startsWith('FOUND|')) {
      const windowHandle = BigInt(status.slice('FOUND|'.length))
      const activated = activateWindowHandle(windowHandle)
      return {
        activated,
        windowFound: true,
        error: activated ? null : new Error('Unable to bring the existing window to the foreground')
      }
    }

    return {
      activated: false,
      windowFound: false,
      error: null
    }
  } catch (error) {
    console.error(`Shortcut focus failed for ${slot}:`, error)
    return { activated: false, windowFound: false, error }
  }
}

// 主悬浮窗
function createWindow() {
  // 默认放在主显示器工作区右下角，避免覆盖任务栏。
  const { workArea } = screen.getPrimaryDisplay()

  mainWindow = new BrowserWindow({
    width: WINDOW_SIZE,
    height: WINDOW_SIZE,
    // 将窗口初始横坐标放在工作区右侧并保留 18px 边距
    x: workArea.x + workArea.width - WINDOW_SIZE - 18,
    // 将窗口初始纵坐标放在工作区底部并保留 18px 边距
    y: workArea.y + workArea.height - WINDOW_SIZE - 18,

    frame: false,                 // 移除系统标题栏和边框
    transparent: true, 
    backgroundColor: '#00000000',
    resizable: false,             // 禁止修改窗口大小
    maximizable: false,           // 禁用最大化
    minimizable: false,           // 禁用最小化
    fullscreenable: false,        // 禁止全屏模式
    skipTaskbar: true,            // 不显示任务栏图标
    alwaysOnTop: true,            // 默认保持在其他普通窗口上方
    hasShadow: false,             // 关闭系统矩形阴影
    show: false,                  // 先隐藏窗口，等页面完成首帧后再显示

    // 渲染进程不直接接触 Node；所有系统操作都通过 preload 的白名单接口转发
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,       // 隔离页面上下文和应用上下文
      nodeIntegration: false,       // 禁止渲染进程直接使用 Node.js 的 require 和模块 API
      sandbox: true                 // 开启Chromium沙箱，限制渲染进程权限。
    }
  })

  // 悬浮层级保持在普通应用上方
  mainWindow.setAlwaysOnTop(true, 'floating')
  // 允许窗口在其他应用上方可见
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  // 页面准备好再显示
  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
    if (!tray) createTray()
  })

  // 开发环境加载 Vite 地址，构建后加载本地 HTML
  /*
    process.env 是 Node.js / Electron 主进程里用来读取环境变量的对象
    ELECTRON_RENDERER_URL是electron-vite 在开发运行（electron-vite dev）时自动注入的一个环境变量
    它的值通常类似http://localhost:5173（Vite 本地开发服务器的地址）
    在正式构建或脱离开发服务器运行时，这个变量通常不存在或为空
  */
  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)                     // 使用Vite提供的热更新页面
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))       // 生产模式加载electron-vite构建后的本地入口文件。
  }

  // 监听窗口关闭并释放主进程中的窗口引用。
  mainWindow.on('closed', () => {
    stopWindowDrag(false)
    // 释放窗口引用，允许垃圾回收并避免 IPC 处理器访问失效对象。
    mainWindow = null
  })
}

// 圆形之外的透明区域不接收鼠标事件，否则会挡住桌面上的其他窗口。
// forward: true 让鼠标移动事件仍能传回渲染进程，从而在重新进入圆形时恢复交互。
ipcMain.on('window:set-mouse-passthrough', (_event, shouldIgnore) => {
  mainWindow?.setIgnoreMouseEvents(Boolean(shouldIgnore), { forward: true })
})

// 使用 Win32 物理像素坐标移动窗口，绕开 Electron 的 DIP 坐标换算。
ipcMain.handle('window:drag-start', () => {
  if (!mainWindow) return false

  try {
    const hwnd = getMainWindowHandle()
    const cursor = {}
    const rect = {}

    if (!hwnd || !GetCursorPos(cursor) || !GetWindowRect(hwnd, rect)) {
      return false
    }

    stopWindowDrag(false)
    dragState = {
      hwnd,
      startCursorX: cursor.x,
      startCursorY: cursor.y,
      lastCursorX: cursor.x,
      lastCursorY: cursor.y,
      startWindowX: rect.left,
      startWindowY: rect.top
    }

    // 读取物理鼠标坐标，并仅在鼠标实际移动时调用 SetWindowPos。
    dragTimer = setInterval(() => {
      if (!dragState) return

      // 左键已经松开时即使页面丢失 pointerup，也能可靠结束拖动。
      if ((GetAsyncKeyState(0x01) & 0x8000) === 0) {
        stopWindowDrag()
        return
      }

      const currentCursor = {}
      if (!GetCursorPos(currentCursor)) {
        stopWindowDrag()
        return
      }

      // 静止时不做任何窗口移动，避免任何形式的反馈漂移。
      if (
        currentCursor.x === dragState.lastCursorX &&
        currentCursor.y === dragState.lastCursorY
      ) {
        return
      }

      dragState.lastCursorX = currentCursor.x
      dragState.lastCursorY = currentCursor.y

      SetWindowPos(
        dragState.hwnd,
        0,
        dragState.startWindowX + currentCursor.x - dragState.startCursorX,
        dragState.startWindowY + currentCursor.y - dragState.startCursorY,
        0,
        0,
        0x0001 | 0x0004 | 0x0010
      )
    }, 8)

    return true
  } catch (error) {
    console.error('Window drag failed:', error)
    stopWindowDrag(false)
    return false
  }
})

// 返回各槽位是否可启动，不向渲染进程暴露真实本地路径。
async function getShortcutBindingState() {
  const bindings = await readShortcutBindings()
  return Object.fromEntries(
    Object.keys(SHORTCUT_LABELS).map((slot) => [
      slot,
      Boolean(URL_SCHEME_ACTIVATIONS[slot]) || Boolean(bindings[slot])
    ])
  )
}

// 让用户为指定槽位选择一个本机快捷方式或可执行程序。
async function chooseShortcut(slot) {
  if (URL_SCHEME_ACTIVATIONS[slot]) {
    return {
      ok: false,
      error: `${SHORTCUT_LABELS[slot]}使用 URL Scheme 唤起，无需绑定快捷方式`
    }
  }

  if (!mainWindow) return { ok: false, error: '悬浮窗尚未准备好' }

  const result = await dialog.showOpenDialog(mainWindow, {
    title: `为${SHORTCUT_LABELS[slot]}选择快捷方式`,
    defaultPath: app.getPath('desktop'),
    properties: ['openFile'],
    filters: [
      {
        name: '快捷方式或程序',
        extensions: ['lnk', 'exe', 'url']
      }
    ]
  })

  if (result.canceled || !result.filePaths[0]) {
    return { ok: false, cancelled: true }
  }

  const selectedPath = result.filePaths[0]
  const extension = path.extname(selectedPath).toLowerCase()
  if (!['.lnk', '.exe', '.url'].includes(extension)) {
    return { ok: false, error: '只支持 .lnk、.exe 和 .url 文件' }
  }

  const bindings = await readShortcutBindings()
  bindings[slot] = selectedPath
  await writeShortcutBindings(bindings)
  notifyShortcutBindingsChanged()

  return { ok: true, path: selectedPath }
}

// QQ/微信直接使用 URL Scheme；视频/音乐启动已绑定快捷方式。
async function launchShortcut(slot) {
  const activationUrl = URL_SCHEME_ACTIVATIONS[slot]
  if (activationUrl) {
    try {
      await shell.openExternal(activationUrl)
      return { ok: true, focused: true }
    } catch (error) {
      console.error(`${SHORTCUT_LABELS[slot]} URL Scheme failed:`, error)
      return {
        ok: false,
        error: `${SHORTCUT_LABELS[slot]} URL Scheme 唤起失败`
      }
    }
  }

  let bindings = await readShortcutBindings()
  let shortcutPath = bindings[slot]

  if (!shortcutPath) {
    const selection = await chooseShortcut(slot)
    if (!selection.ok) return selection
    shortcutPath = selection.path
    bindings = await readShortcutBindings()
  }

  try {
    await fs.access(shortcutPath)
  } catch {
    delete bindings[slot]
    await writeShortcutBindings(bindings)
    notifyShortcutBindingsChanged()
    return { ok: false, error: '快捷方式已失效，请重新选择' }
  }

  // 视频/音乐运行时优先激活现有主窗口。
  const existingWindow = await focusExistingShortcut(shortcutPath, slot)
  if (existingWindow.activated) {
    return { ok: true, focused: true }
  }
  if (existingWindow.windowFound) {
    if (SHORTCUT_WINDOW_HINTS[slot]?.avoidRelaunch) {
      return { ok: false, error: `${SHORTCUT_LABELS[slot]}已在运行，但无法切换到主窗口` }
    }
    // 系统前台权限或客户端自身限制可能阻止直接激活；重新打开快捷方式让程序完成单实例唤醒。
    console.warn('Existing shortcut window could not be activated, falling back to shell.')
  }
  if (existingWindow.error && SHORTCUT_WINDOW_HINTS[slot]?.avoidRelaunch) {
    return { ok: false, error: `无法识别${SHORTCUT_LABELS[slot]}的主窗口` }
  }

  const error = await shell.openPath(shortcutPath)
  return error ? { ok: false, error } : { ok: true, focused: false }
}

// 通过主进程启动按钮对应的应用。
ipcMain.handle('shortcut:launch', async (_event, slot) => {
  const normalizedSlot = normalizeShortcutSlot(slot)
  if (!normalizedSlot) return { ok: false, error: '未知功能' }

  // 主进程开始处理启动请求后立刻开启鼠标穿透，避免透明浮窗在等待 PowerShell 时挡住 QQ。
  mainWindow?.focus()
  mainWindow?.setIgnoreMouseEvents(true, { forward: true })
  return launchShortcut(normalizedSlot)
})

// 主动更换指定按钮的快捷方式。
ipcMain.handle('shortcut:rebind', async (_event, slot) => {
  const normalizedSlot = normalizeShortcutSlot(slot)
  if (!normalizedSlot) return { ok: false, error: '未知功能' }
  return chooseShortcut(normalizedSlot)
})

// 清除指定按钮的快捷方式绑定。
ipcMain.handle('shortcut:unbind', async (_event, slot) => {
  const normalizedSlot = normalizeShortcutSlot(slot)
  if (!normalizedSlot) return { ok: false, error: '未知功能' }
  if (URL_SCHEME_ACTIVATIONS[normalizedSlot]) {
    return { ok: false, error: `${SHORTCUT_LABELS[normalizedSlot]}不使用快捷方式` }
  }

  const bindings = await readShortcutBindings()
  delete bindings[normalizedSlot]
  await writeShortcutBindings(bindings)
  notifyShortcutBindingsChanged()
  return { ok: true }
})

// 返回各按钮当前的可启动或快捷方式绑定状态。
ipcMain.handle('shortcut:get-bindings', () => getShortcutBindingState())

// 右键单个扇形按钮时显示快捷方式管理菜单。
ipcMain.on('shortcut:show-menu', async (_event, slot) => {
  const normalizedSlot = normalizeShortcutSlot(slot)
  if (
    !normalizedSlot ||
    !mainWindow ||
    URL_SCHEME_ACTIVATIONS[normalizedSlot]
  ) {
    return
  }

  const bindings = await readShortcutBindings()
  const hasBinding = Boolean(bindings[normalizedSlot])
  const menu = Menu.buildFromTemplate([
    {
      label: `选择${SHORTCUT_LABELS[normalizedSlot]}快捷方式`,
      click: () => chooseShortcut(normalizedSlot)
    },
    ...(hasBinding
      ? [
          {
            label: '清除快捷方式绑定',
            click: async () => {
              const nextBindings = await readShortcutBindings()
              delete nextBindings[normalizedSlot]
              await writeShortcutBindings(nextBindings)
              notifyShortcutBindingsChanged()
            }
          }
        ]
      : [])
  ])

  menu.popup({ window: mainWindow })
})

function toggleWindowVisibility() {
  if (!mainWindow) return
  if (mainWindow.isVisible()) {
    mainWindow.hide()
  } else {
    mainWindow.showInactive()
  }
}

function toggleAlwaysOnTop() {
  if (!mainWindow) return
  mainWindow.setAlwaysOnTop(!mainWindow.isAlwaysOnTop(), 'floating')
}

function createTray() {
  // Windows 原生图标加载使用磁盘上的 ICO 文件，打包时放在 app.asar 外。
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.resolve(__dirname, '../../build/icon.ico')
  tray = new Tray(iconPath)
  tray.setToolTip('闲浮窗')
  tray.on('click', toggleWindowVisibility)
  // 每次打开时读取实际窗口状态，包括从中心圆菜单做出的更改。
  tray.on('right-click', () => {
    if (!mainWindow) return
    const menu = Menu.buildFromTemplate([
      {
        label: mainWindow.isVisible() ? '隐藏悬浮窗' : '显示悬浮窗',
        click: toggleWindowVisibility
      },
      {
        label: '窗口置顶',
        type: 'checkbox',
        checked: mainWindow.isAlwaysOnTop(),
        click: toggleAlwaysOnTop
      },
      { type: 'separator' },
      { label: '退出', click: () => app.quit() }
    ])
    tray.popUpContextMenu(menu)
  })
}

// 中心圆右键菜单。
ipcMain.on('window:show-context-menu', () => {
  if (!mainWindow) return

  const menu = Menu.buildFromTemplate([
    {
      label: '更换图片',
      click: () => mainWindow?.webContents.send('window:request-image')
    },
    { type: 'separator' },
    {
      label: mainWindow.isAlwaysOnTop() ? '取消置顶' : '保持置顶',
      click: toggleAlwaysOnTop
    },
    { label: '最小化到托盘', click: () => mainWindow?.hide() },
    { type: 'separator' },
    { label: '退出', click: () => app.quit() }
  ])

  menu.popup({ window: mainWindow })
})

app.on('will-quit', () => {
  tray?.destroy()
  tray = null
})

app.whenReady().then(() => {
  /*
    在 Windows 系统中，系统壳层（Shell）需要用AppUserModelID来区分不同的应用程序和窗口
    如果不显式设置，开发阶段或某些打包场景下，Windows 可能会把它归类到通用的 Electron 宿主下，
    而不是作为一个独立的应用去对待。
    故使用setAppUserModelId进行设置，便于系统正确归组进程和通知
  */
  app.setAppUserModelId('com.orbitfloat.desktop')
  createWindow()

  /*
    activate 是 macOS 专属事件：在 macOS 上，应用窗口全部关掉后，应用进程往往还在后台挂着；
    当用户再次点击 Dock 图标时，系统会触发 activate 事件。
    如果没有这段监听，点 Dock 图标可能什么反应都没有
  */
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  app.quit()
})
