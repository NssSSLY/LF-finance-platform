import { createApp } from "vue";
import { createPinia } from "pinia";
import ElementPlus from "element-plus";
import zhCn from "element-plus/es/locale/lang/zh-cn";
import "element-plus/dist/index.css";
import App from "./App.vue";
import { router } from "./router";
import "./styles.css";
import "./styles/business-layout.css";

const app = createApp(App)
  .use(createPinia())
  .use(router)
  .use(ElementPlus, { locale: zhCn });

// Resolve the initial redirect and server session before creating the tab workspace.
router.isReady().then(() => app.mount("#app"));
