import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import GuestApp from "./GuestApp.vue";
import "./style.css";
createApp(new URLSearchParams(location.search).has("sala") ? GuestApp : App)
  .use(createPinia())
  .mount("#app");
