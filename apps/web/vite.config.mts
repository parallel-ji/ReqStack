import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
const target = 'http://127.0.0.1:3100'
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/')) {
            if (/\/antd\/es\/(table|descriptions|timeline|upload|result)\//.test(id)) return 'views'
            if (id.includes('/antd/')) return 'antd'
            if (id.includes('/@ant-design/')) return 'components'
            if (id.includes('/rc-') || id.includes('/@rc-component/')) return 'components'
            if (id.includes('/react-dom/') || id.includes('/react/') || id.includes('/scheduler/'))
              return 'react'
            return 'vendor'
          }
        },
      },
    },
  },
  server: { host: '127.0.0.1', proxy: { '/api': target, '/docs': target } },
})
