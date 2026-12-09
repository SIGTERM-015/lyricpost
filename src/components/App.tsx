import { t } from "../i18n.ts";
import { toast, view } from "../store.ts";
import { Custom } from "./Custom.tsx";
import { Home } from "./Home.tsx";
import { Song } from "./Song.tsx";

export function App() {
  const v = view.value.name;
  return (
    <>
      <div class="topbar">
        <a href="/" class="wordmark" onClick={(e) => {
          if (e.metaKey || e.ctrlKey) return;
          e.preventDefault();
          history.pushState(null, "", "/");
          dispatchEvent(new PopStateEvent("popstate"));
        }}>
          <img src="/logo-192.png" alt="" width="32" height="32" />
          {t.title}
        </a>
      </div>
      {v === "song" ? <Song /> : v === "custom" ? <Custom /> : <Home />}
      <footer class="footer">
        <p>
          {t.credits} <a href="https://github.com/palinkiewicz" target="_blank" rel="noopener">palinkiewicz</a>.{" "}
          {t.reworked} <a href="https://github.com/SIGTERM-015" target="_blank" rel="noopener">SIGTERM</a>.
        </p>
        <p class="muted">{t.sources}</p>
      </footer>
      <div class="toast-region" aria-live="polite">
        {toast.value && (
          <div class="toast" key={toast.value.id}>
            {toast.value.text}
          </div>
        )}
      </div>
    </>
  );
}
