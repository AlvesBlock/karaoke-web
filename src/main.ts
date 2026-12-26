import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import GuestApp from "./GuestApp.vue";
import ScreenApp from "./ScreenApp.vue";
import MobileApp from "./MobileApp.vue";
import { registerPwa } from "./services/pwa";
import "./style.css";
const params = new URLSearchParams(location.search);
createApp(
  location.pathname.replace(/\/$/, "") === "/tv" ||
    params.has("tv") ||
    params.has("tela")
    ? ScreenApp
    : params.has("mobile")
      ? MobileApp
      : params.has("sala")
        ? GuestApp
        : App,
)
  .use(createPinia())
  .mount("#app");
registerPwa();
