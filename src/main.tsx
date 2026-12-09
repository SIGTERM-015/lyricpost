import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/figtree";
import "@fontsource-variable/newsreader";
import "@fontsource/courier-prime/400.css";
import "@fontsource/courier-prime/700.css";
import "./styles/app.css";
import "./styles/card.css";
import { render } from "preact";
import { App } from "./components/App.tsx";
import { lang } from "./i18n.ts";
import { restoreFromUrl } from "./store.ts";

document.documentElement.lang = lang;
void restoreFromUrl();
render(<App />, document.getElementById("app")!);
