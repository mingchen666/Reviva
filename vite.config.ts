import { defineConfig } from 'vite'
import path from 'node:path'
import electron from 'vite-plugin-electron/simple'
import vue from '@vitejs/plugin-vue'
import UnoCSS from 'unocss/vite'
import AutoImport from 'unplugin-auto-import/vite'
import { NaiveUiResolver } from 'unplugin-vue-components/resolvers'
import { createSvgIconsPlugin } from 'vite-plugin-svg-icons'
import Components from 'unplugin-vue-components/vite'
import pkg from './package.json' with { type: 'json' };
import { DEV_WATCH_IGNORED, createDevBuildDiagnostics, createDevServerDiagnostics } from './scripts/dev-startup.mjs'

// Node loads runtime dependencies directly; include subpath imports as well.
const mainProcessExternals = new Set([
  ...Object.keys(pkg.dependencies ?? {}),
  '@anthropic-ai/sdk',
  'openai',
])

function isMainProcessExternal(id: string) {
  const packageName = id.startsWith('@')
    ? id.split('/').slice(0, 2).join('/')
    : id.split('/')[0]
  return mainProcessExternals.has(packageName)
}

// https://vitejs.dev/config/
export default defineConfig(({ command }) => ({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version)
  },
  server: {
    host: '0.0.0.0',
    port: 1234,
    watch: {
      ignored: DEV_WATCH_IGNORED,
    },
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true
      },
      '/v1': {
        target: 'http://localhost:8000',
        changeOrigin: true
      }
    }
  },
  resolve: {
    // 2. 配置别名
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },

  optimizeDeps: {
    // Bundled Skill templates and prototypes are not renderer entry points.
    entries: ['index.html'],
    include: [
      'vue',
      'vue-router',
      'pinia',
      'pinia-plugin-persistedstate',
      'naive-ui',
      '@vueuse/core',
      'axios',
      'markdown-it',
      'highlight.js',
      'katex',
      'mermaid',
      'markstream-vue',
      'stream-markdown'
    ]
  },
  build: {
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-vue': ['vue', 'vue-router', 'pinia', 'pinia-plugin-persistedstate'],
          'vendor-ui': ['naive-ui', '@vueuse/core'],
          'vendor-markdown': [
            'markdown-it',
            'highlight.js',
            'katex',
            'markstream-vue',
            'stream-markdown'
          ],
          'vendor-mermaid': ['mermaid'],
          'vendor-graph': ['@antv/g6'],
          'vendor-mindmap': ['simple-mind-map'],
          'vendor-pptx': ['pptxgenjs'],
          'vendor-math': ['mathjs']
        }
      }
    }
  },
  plugins: [
    ...(command === 'serve' ? [createDevServerDiagnostics()] : []),
    vue(),
    UnoCSS(),
    createSvgIconsPlugin({
      // 指定图标文件夹路径
      iconDirs: [path.resolve(process.cwd(), 'src/assets/icons')],
      // 指定symbolId格式
      symbolId: 'icon-[name]'
    }),
    AutoImport({
      imports: [
        'vue',
        {
          'naive-ui': ['useDialog', 'useNotification', 'useLoadingBar'],
          '@/components/MsMessage/useMessage': [['useMessage', 'useMsMessage']],
          '@/components/MsMessageBox/useMessageBox': [['useMessageBox', 'useMsMessageBox']]
        }
      ]
    }),
    Components({
      resolvers: [NaiveUiResolver()]
    }),
    electron({
      main: {
        entry: 'electron/main.js',
        vite: {
          plugins: command === 'serve' ? [createDevBuildDiagnostics('main')] : [],
          build: {
            reportCompressedSize: command !== 'serve',
            rollupOptions: {
              external: isMainProcessExternal
            }
          }
        }
      },
      preload: {
        input: path.join(__dirname, 'electron/preload.js'),
        vite: {
          plugins: command === 'serve' ? [createDevBuildDiagnostics('preload')] : [],
          build: {
            reportCompressedSize: command !== 'serve',
            rollupOptions: {
              output: {
                format: 'cjs',
                entryFileNames: '[name].js'
              }
            }
          }
        }
      },
      renderer: process.env.NODE_ENV === 'test' ? undefined : {}
    })
  ]
}));
