import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

/* 
一个Electron应用由以下三个部分组成：
- 主进程（main）：运行在Node.js环境中，负责创建窗口（如本项目悬浮窗）、调用系统 API、处理托盘或文件等
- 预加载脚本（preload）：作为主进程和渲染进程之间的安全桥梁，通常只暴露有限的接口给页面
- 渲染进程（renderer）：运行在Chromium内核，也就是Vue界面代码所在的地方

基于这种多环境特性，需要分别配置Electron主进程、预加载脚本和渲染页面的构建方式。
所以从electron-vite导入什么都不干的defineConfig，修改后再通过export default暴露出去
*/
export default defineConfig({
  main: {
    // plugins 接收一个插件数组，用来在构建过程中介入并扩展默认行为。
    // 这里放进数组的是调用 externalizeDepsPlugin() 返回的插件实例
    /* 
      默认情况下，打包工具会把代码里import的模块尽量打包进输出文件。但在 Electron 的主进程和预加载脚本中，很多依赖并不适合被打包进去
      比如Node.js内置模块，不需要打包直接由运行时环境提供即可
      这样不用反复打包庞大的第三方库，主进程和预加载脚本的输出文件也会更小、更清晰
    */
    // 说白了就是让构建工具别把 electron 和 package.json 里的外部依赖打包进这个进程的代码里，运行时直接去外部找
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    // build是用于控制构建/打包输出相关的配置
    build: {
      /*
        Rollup是一个专注打包 JavaScript / TypeScript 模块的构建工具。
        它把分散的模块和依赖整理、编译并合并成适合浏览器或运行时加载的输出文件，
        尤其擅长处理库和结构清晰的模块化代码：
        - Tree-shaking（摇树优化）：静态分析 import / export 依赖图，把没有被实际用到的导出代码剔除，减小最终产物体积
        - 多格式输出：同一份源码可以按需输出成 esm、cjs、umd 等不同模块规范

        同时，Rollup也是Vite在打包构建阶段用到的底层“打包引擎”，
        负责把模块按指定格式和文件名规则拼装成最终输出文件
      */
      // 通过rollupOptions 用来向Rollup传配置
      rollupOptions: {
        output: {
          // 强制输出 CommonJS，兼容 Electron 的沙箱预加载环境
          format: 'cjs',
          // 使用 .cjs 扩展名，[name]是文件名占位符，明确告诉 Electron 这是 CommonJS 文件
          entryFileNames: '[name].cjs'
        }
      }
    }
  },
  renderer: {
    // Chromium内核本身无法识别vue代码，得让构建工具(Vite)在渲染进程里使用vue这个插件，才能编译（识别）vue文件
    plugins: [vue()]
  }
})
