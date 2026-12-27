import { defineConfig } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';

const src = 'node_modules/cesium/Build/Cesium';
export default defineConfig({
  // CESIUM_BASE_URL נקבע ב־index.html ומצביע על התיקייה הזאת, גם בפיתוח וגם בבנייה
  plugins: [viteStaticCopy({ targets: ['Workers', 'Assets', 'Widgets', 'ThirdParty'].map(d => ({ src: `${src}/${d}/**/*`, dest: 'cesium', rename: { stripBase: 4 } })) })],
  server: { port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 6000 },
});
