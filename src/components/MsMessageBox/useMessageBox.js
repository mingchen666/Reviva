import { createApp, h } from 'vue'
import { createPinia, getActivePinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import { resolvedLocale } from '@/i18n'
import MsMessageBox from './MsMessageBox.vue'

let queue = Promise.resolve()

function mount(defaults, options) {
  return new Promise((resolve) => {
    const container = document.createElement('div')
    document.body.appendChild(container)

    const appStore = useAppStore(getActivePinia() || createPinia())
    const app = createApp({
      setup() {
        return () => {
          resolvedLocale.value
          return h(MsMessageBox, {
          ...defaults,
          ...(typeof options === 'function' ? options() : options),
          isDark: appStore.isDark,
          onConfirm: (val) => {
            cleanup()
            resolve(val)
          },
          onCancel: () => {
            cleanup()
            resolve(defaults.type === 'prompt' ? null : false)
          },
          })
        }
      },
    })

    app.mount(container)

    function cleanup() {
      setTimeout(() => {
        app.unmount()
        container.remove()
      }, 250)
    }
  })
}

function enqueue(fn) {
  queue = queue.then(() => fn())
}

export function useMessageBox() {
  return {
    confirm(options) {
      return new Promise((resolve) => {
        enqueue(() => mount({ type: 'confirm' }, options).then(resolve))
      })
    },
    alert(options) {
      return new Promise((resolve) => {
        enqueue(() => mount({ type: 'alert', closeOnOverlay: true }, options).then(resolve))
      })
    },
    prompt(options) {
      return new Promise((resolve) => {
        enqueue(() => mount({ type: 'prompt', closeOnOverlay: false }, options).then(resolve))
      })
    },
  }
}
