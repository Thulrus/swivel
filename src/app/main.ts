import "../styles/theme.css";
import { mount } from "svelte";
import App from "./App.svelte";

const target = document.getElementById("app")!;
target.replaceChildren(); // drop the static fallback content from index.html
export default mount(App, { target });
