import { defineConfig } from 'vite';

export default defineConfig({
  // 使用相对路径，构建后可直接用任意静态服务器（如 http-server）部署
  base: './',
  server: {
    port: 5173,
    open: false
  }
});
