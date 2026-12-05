<template>
  <!-- 外层容器负责在 184×184 的透明窗口内居中圆形。 -->
  <main class="window-stage" :class="{ 'menu-open': menuOpen }">
    <!-- 圆形本体负责打开菜单、拖动移动和悬停翻转。 -->
    <button
      class="floating-circle"
      :class="{ 'has-image': image, dragging: isDragging, uploading: isUploading }"
      type="button"
      aria-label="打开悬浮窗功能菜单"
      :aria-expanded="menuOpen"
      @click="handleClick"
      @contextmenu.prevent="handleContextMenu"
      @pointerdown="handlePointerDown"
      @pointermove="handlePointerMove"
      @pointerup="finishPointer"
      @pointercancel="finishPointer"
    >
      <!-- 硬币容器承载水平翻转，正面和背面共用同一块空间。 -->
      <span class="coin" aria-hidden="true">
        <!-- 正面显示已上传图片或初始上传占位。 -->
        <span class="coin-face coin-face--front">
          <!-- 图片铺满圆形，由外层 overflow 裁切。 -->
          <img v-if="image" :src="image" alt="" draggable="false" />

          <!-- 尚无图片时显示加号和上传提示。 -->
          <span v-else class="empty-state">
            <svg viewBox="0 0 24 24" fill="none">
              <path
                d="M12 5v14M5 12h14"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
              />
            </svg>
            <span>上传图片</span>
          </span>
        </span>

        <!-- 背面重复显示同一图片，使翻转过程中始终是完整圆形。 -->
        <span class="coin-face coin-face--back">
          <img v-if="image" :src="image" alt="" draggable="false" />
        </span>
      </span>
    </button>

    <!-- 四个扇形按钮拼成外菱形，关闭时不接收鼠标事件。 -->
    <div class="radial-menu" :class="{ 'is-open': menuOpen }" aria-label="悬浮窗功能">
      <!-- 上方扇形：视频，目前只完成样式。 -->
      <button
        class="radial-action radial-action--video"
        type="button"
        :aria-label="shortcutBindings.video ? '打开视频应用' : '为视频选择快捷方式'"
        :tabindex="menuOpen ? 0 : -1"
        @click="launchShortcut('video')"
        @contextmenu.prevent.stop="showShortcutMenu('video')"
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 6h16v12H4V6Z"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          />
          <path d="M8 21h8M12 18v3M8 3l4 3 4-3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span>视频</span>
      </button>

      <!-- 右侧扇形：QQ，通过 URL Scheme 直接唤醒。 -->
      <button
        class="radial-action radial-action--qq"
        type="button"
        aria-label="打开QQ"
        :tabindex="menuOpen ? 0 : -1"
        @click="launchShortcut('qq')"
        @contextmenu.prevent.stop
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M18.8 10.2c0 4.2-3 7.4-6.8 7.4-3.8 0-6.8-3.2-6.8-7.4s3-7.4 6.8-7.4c3.8 0 6.8 3.2 6.8 7.4Z"
            stroke="currentColor"
            stroke-width="1.7"
          />
          <path d="m14.8 15.7 3.6 3.2-.8-4.1" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
          <path d="M9.4 10.4h.1M14.5 10.4h.1" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
        </svg>
        <span>QQ</span>
      </button>

      <!-- 下方扇形：微信，通过 URL Scheme 直接唤醒。 -->
      <button
        class="radial-action radial-action--wechat"
        type="button"
        aria-label="打开微信"
        :tabindex="menuOpen ? 0 : -1"
        @click="launchShortcut('wechat')"
        @contextmenu.prevent.stop
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M15.8 8.4c0 3.3-2.5 5.8-5.7 5.8-.8 0-1.6-.1-2.3-.4L4.7 15l.6-2.6a5.5 5.5 0 0 1-1-3.2c0-3.2 2.6-5.8 5.8-5.8s5.7 2.4 5.7 5Z"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linejoin="round"
          />
          <path
            d="M15.8 12.2c2.2.5 3.8 2.2 3.8 4.2 0 .8-.3 1.6-.8 2.2l.6 2-2.2-1a7.6 7.6 0 0 1-2.2.4 5.4 5.4 0 0 1-4.7-2.4"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linejoin="round"
          />
          <path d="M8.4 7.7h.1M12 7.7h.1" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
        </svg>
        <span>微信</span>
      </button>

      <!-- 左侧扇形：音乐，目前只完成样式。 -->
      <button
        class="radial-action radial-action--music"
        type="button"
        :aria-label="shortcutBindings.music ? '打开音乐应用' : '为音乐选择快捷方式'"
        :tabindex="menuOpen ? 0 : -1"
        @click="launchShortcut('music')"
        @contextmenu.prevent.stop="showShortcutMenu('music')"
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M10 17V6l8-2v11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          <circle cx="7.8" cy="17.3" r="2.7" stroke="currentColor" stroke-width="1.8" />
          <circle cx="15.8" cy="15.3" r="2.7" stroke="currentColor" stroke-width="1.8" />
        </svg>
        <span>音乐</span>
      </button>
    </div>

    <!-- 快捷方式绑定、启动或失效时显示短暂反馈。 -->
    <Transition name="status-fade">
      <div v-if="statusMessage" class="status-message" role="status">
        {{ statusMessage }}
      </div>
    </Transition>

    <!-- 原生文件选择框通过 CSS 视觉隐藏，由右键菜单中的“更换图片”触发。 -->
    <input
      ref="fileInput"
      class="visually-hidden"
      type="file"
      accept="image/png,image/jpeg,image/webp"
      @change="handleFileChange"
    />
  </main>
</template>

<script setup>
  import { onBeforeUnmount, onMounted, ref } from 'vue'

  const STORAGE_KEY = 'floating-circle-image-v1'                // 定义本地存储键名
  const image = ref(localStorage.getItem(STORAGE_KEY) || '')    // 从localStorage读取已保存的图片Data URL；没有记录时使用空字符串
  const fileInput = ref(null)       // 保存隐藏文件输入框的 DOM 引用，便于代码主动打开系统文件选择框。
  const isDragging = ref(false)     // 拖动状态
  const isUploading = ref(false)    // 图片处理状态
  const menuOpen = ref(false)       // 是否显示圆周围的径向功能菜单
  const shortcutBindings = ref({    // 视频和音乐是否已绑定快捷方式
    video: false,
    music: false
  })
  const statusMessage = ref('')     // 外部程序启动结果提示

  let pointerState = null           // 鼠标是否已经进入拖动状态
  let suppressClick = false         // 拖动结束后产生的click是否需要被忽略

  let mouseFrame = 0                // 保存requestAnimationFrame的编号，防止鼠标移动时频繁发送 IPC
  let removeImageListener = null    // 保存右键菜单图片选择监听的清理函数
  let removeShortcutsListener = null // 保存快捷方式状态监听清理函数
  let removeDragFinishedListener = null // 保存拖动结束监听清理函数
  let statusTimer = 0               // 保存提示自动消失的定时器
  let shortcutLaunching = false     // 启动外部程序期间强制保持鼠标穿透

  // 径向菜单按钮对应的显示名称。
  const shortcutLabels = {
    video: '视频',
    qq: 'QQ',
    wechat: '微信',
    music: '音乐'
  }

  // 本地文件选择
  function pickImage() {
    menuOpen.value = false
    fileInput.value?.click()
  }

  // 点击圆形时展开或收起径向菜单。
  function toggleMenu() {
    menuOpen.value = !menuOpen.value
  }

  // 显示短暂的快捷方式操作结果。
  function showStatus(message) {
    statusMessage.value = message
    window.clearTimeout(statusTimer)
    statusTimer = window.setTimeout(() => {
      statusMessage.value = ''
    }, 1800)
  }

  // 从主进程同步视频和音乐的快捷方式绑定状态。
  async function refreshShortcutBindings() {
    shortcutBindings.value = await window.floatingWindow.getShortcutBindings()
  }

  // QQ/微信走 URL Scheme；视频/音乐走快捷方式。
  async function launchShortcut(slot) {
    menuOpen.value = false
    shortcutLaunching = true
    window.floatingWindow.setMousePassthrough(true)
    let result
    try {
      result = await window.floatingWindow.launchShortcut(slot)
    } finally {
      // 主进程完成窗口切换后恢复透明区域的鼠标穿透，避免挡住被唤起的程序。
      window.floatingWindow.setMousePassthrough(true)
      shortcutLaunching = false
    }
    await refreshShortcutBindings()

    if (result.cancelled) return
    if (!result.ok) {
      showStatus(result.error || '无法启动应用')
      return
    }

    showStatus(
      result.focused
        ? `已切换到${shortcutLabels[slot]}`
        : `正在打开${shortcutLabels[slot]}`
    )
  }

  // 右键单个扇形时打开快捷方式绑定菜单。
  function showShortcutMenu(slot) {
    window.floatingWindow.showShortcutMenu(slot)
  }

  // 右键悬浮窗时打开原生菜单。
  function handleContextMenu() {
    window.floatingWindow.showContextMenu()
  }

  // 按 Escape 时优先收起径向菜单。
  function handleKeydown(event) {
    if (event.key === 'Escape') {
      menuOpen.value = false
    }
  }

  // 主进程检测到鼠标左键松开后，恢复拖动交互状态。
  function resetDragState() {
    isDragging.value = false
    pointerState = null
    window.setTimeout(() => {
      suppressClick = false
    }, 0)
  }

  // 鼠标按下
  function handlePointerDown(event) {
    // 只响应鼠标左键；右键继续交给contextmenu事件处理
    if (event.button !== 0) return

    // 指针初始状态
    pointerState = {
      pointerId: event.pointerId,
      startX: event.screenX,
      startY: event.screenY,
      dragging: false
    }

    // 捕获指针，保证鼠标移出圆形或窗口边缘后仍能收到移动和松开事件
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  // 鼠标移动时检查是否已经超过拖动阈值
  function handlePointerMove(event) {
    // 没有按下状态或 pointerId 不匹配时，忽略本次移动。
    if (!pointerState || pointerState.pointerId !== event.pointerId) return

    // 使用屏幕坐标计算按下点到当前点的直线距离
    const distance = Math.hypot(
      event.screenX - pointerState.startX,
      event.screenY - pointerState.startY
    )

    // 超过 5px 且尚未开始拖动时，进入拖动状态。
    if (!pointerState.dragging && distance > 5) {
      pointerState.dragging = true
      isDragging.value = true
      suppressClick = true
      window.floatingWindow.startDrag().then((started) => {
        if (!started) {
          showStatus('无法启动窗口拖动')
          resetDragState()
        }
      })
    }

  }

  // 处理松开指针或指针被系统取消的情况。
  function finishPointer(event) {
    // 没有按下状态或 pointerId 不匹配时，忽略本次结束事件。
    if (!pointerState || pointerState.pointerId !== event.pointerId) return

    // 如果本次操作确实发生了拖动，则恢复交互状态并拦截补发的 click。
    if (pointerState.dragging) {
      // 延迟到当前事件循环之后再复位，确保紧随 pointerup 的 click 被拦截。
      window.setTimeout(() => {
        // 下一次正常点击时重新允许打开文件选择框。
        suppressClick = false
      }, 0)
    }

    isDragging.value = false
    pointerState = null
  }

  // 普通单击只切换功能菜单，不再直接打开文件选择框。
  function handleClick() {
    // 如果这次 click 是拖动结束时浏览器补发的，则只清除标记，不打开文件框
    if (suppressClick) {
      suppressClick = false
      return
    }
    toggleMenu()
  }

  // 将用户图片居中裁成正方形，再缩放到 512×512，作为圆形图案的稳定数据源。
  function resizeImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()

      // 文件读取失败时
      reader.onerror = () => reject(new Error('无法读取图片'))

      reader.onload = () => {
        // 创建浏览器图片对象，用于解码 Data URL
        const sourceImage = new Image()

        // 图片解码失败
        sourceImage.onerror = () => reject(new Error('图片格式不受支持'))

        // 图片成功解码
        sourceImage.onload = () => {
          // 最终输出固定为 512×512，兼顾清晰度和 localStorage 体积。
          const size = 512
          // 创建离屏画布，用于处理图片但不在页面中显示。
          const canvas = document.createElement('canvas')
          // 获取 2D 绘图上下文，后续通过它绘制裁切结果。
          const context = canvas.getContext('2d')

          // 取宽高中较短的一边作为正方形边长，保证图片完整落入圆形。
          const cropSize = Math.min(sourceImage.naturalWidth, sourceImage.naturalHeight)
          // 计算正方形裁切区域在源图片中的左侧偏移，使裁切水平居中。
          const cropX = (sourceImage.naturalWidth - cropSize) / 2
          // 计算正方形裁切区域在源图片中的顶部偏移，使裁切垂直居中。
          const cropY = (sourceImage.naturalHeight - cropSize) / 2

          // 设置输出画布宽度。
          canvas.width = size
          // 设置输出画布高度，与宽度一致形成正方形。
          canvas.height = size

          // 将源图中央的正方形区域绘制到 512×512 画布中。
          context.drawImage(
            // 第一个参数是已经解码完成的源图片。
            sourceImage,
            // 从源图片的 cropX 位置开始裁切。
            cropX,
            // 从源图片的 cropY 位置开始裁切。
            cropY,
            // 裁切宽度等于正方形边长。
            cropSize,
            // 裁切高度等于正方形边长。
            cropSize,
            // 绘制到画布左上角横坐标 0。
            0,
            // 绘制到画布左上角纵坐标 0。
            0,
            // 输出图片宽度为 512。
            size,
            // 输出图片高度为 512。
            size
          )

          // 转成PNG，保留透明背景并便于直接保存
          resolve(canvas.toDataURL('image/png'))
        }

        // 把读取到的 Data URL 交给图片对象解码。
        sourceImage.src = reader.result
      }

      reader.readAsDataURL(file)
    })
  }

  // 文件选择框内容变化时处理图片上传。
  async function handleFileChange(event) {
    // 取得用户选择的第一个文件；取消选择时值为undefined
    const file = event.target.files?.[0]

    // 清空input的值，确保下次重新选择同一文件仍会触发 change
    event.target.value = ''

    // 没有文件或 MIME 类型不是图片时，不继续处理
    if (!file || !file.type.startsWith('image/')) return

    // 进入上传中状态，为圆形增加等待反馈。
    isUploading.value = true

    // 使用 try/finally 确保无论成功或异常都会结束上传状态。
    try {
      // 等待图片裁切和缩放完成，得到 PNG Data URL。
      const nextImage = await resizeImage(file)
      // 更新 Vue 响应式图片，使圆形立即显示新内容。
      image.value = nextImage
      // 写入 localStorage，应用重启后仍能恢复同一张图片。
      localStorage.setItem(STORAGE_KEY, nextImage)
    } finally {
      // 关闭上传中状态。
      isUploading.value = false
    }
  }

  // 根据鼠标与窗口中心的距离，决定透明区域是否允许鼠标穿透
  function updateMousePassthrough(event) {
    if (shortcutLaunching) {
      window.floatingWindow.setMousePassthrough(true)
      return
    }
    if (mouseFrame || pointerState) return

    // 合并同一帧内的多次 mousemove，避免过于频繁地发送 IPC。
    mouseFrame = window.requestAnimationFrame(() => {
      mouseFrame = 0

      if (shortcutLaunching) {
        window.floatingWindow.setMousePassthrough(true)
        return
      }

      // 计算鼠标当前位置到窗口中心点的距离
      const distance = Math.hypot(
        event.clientX - window.innerWidth / 2,
        event.clientY - window.innerHeight / 2
      )

      // 菜单关闭时只保留圆形区域；菜单展开时扩展到所有功能按钮。
      const interactiveRadius = menuOpen.value ? 142 : 84

      // 鼠标离开径向菜单范围时自动收起菜单。
      if (menuOpen.value && distance > interactiveRadius) {
        menuOpen.value = false
      }

      // 超出当前交互半径的区域启用鼠标穿透。
      window.floatingWindow.setMousePassthrough(distance > interactiveRadius)
    })
  }

  // 组件挂载完成后注册全局事件
  onMounted(() => {
    // 监听鼠标移动
    window.addEventListener('mousemove', updateMousePassthrough)
    // 监听键盘按键，用于按 Escape 收起菜单。
    window.addEventListener('keydown', handleKeydown)
    // 监听主进程右键菜单发出的图片选择请求。
    removeImageListener = window.floatingWindow.onRequestImagePicker(pickImage)
    // 监听快捷方式绑定状态变化。
    removeShortcutsListener = window.floatingWindow.onShortcutsChanged(refreshShortcutBindings)
    // 主进程检测到鼠标松开后恢复拖动状态。
    removeDragFinishedListener = window.floatingWindow.onDragFinished(resetDragState)
    // 首次挂载时同步当前绑定状态。
    refreshShortcutBindings()
  })

  // 组件卸载
  onBeforeUnmount(() => {
    // 移除全局mousemove监听
    window.removeEventListener('mousemove', updateMousePassthrough)
    // 移除键盘监听
    window.removeEventListener('keydown', handleKeydown)
    // 移除主进程图片选择监听
    removeImageListener?.()
    // 移除快捷方式状态监听
    removeShortcutsListener?.()
    // 移除拖动结束监听
    removeDragFinishedListener?.()
    // 清除状态提示定时器
    window.clearTimeout(statusTimer)
    // 如果还有排队中的动画帧，则取消它。
    if (mouseFrame) window.cancelAnimationFrame(mouseFrame)
  })
</script>
