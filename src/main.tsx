import { CityLoader } from "./CityLoader";
import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect, useState } from "react";
import { detectHosting, hosted, session } from "./github";
import { useStore, set, movement } from "./state";
import { Landing } from "./Landing";
const App = lazy(() => import("./App"));
import "@fontsource-variable/inter/index.css";
import "./style.css";
import "./collaboration.css";
import "./workspace.css";
import "./landing.css";
const inCity = () =>
  location.hash === "#explore" || (!!session && !hosted && !location.hash);
function Root() {
  const [city, change] = useState(inCity);
  useEffect(() => {
    function navigate() {
      movement.clear();
      document.title = inCity()
        ? "CodeVerse · Repository explorer"
        : "CodeVerse · Explore code as a city";
      if (useStore.getState().panel) set({ panel: null });
      change(inCity());
    }
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  return city ? (
    <Suspense fallback={<CityLoader />}>
      <App />
    </Suspense>
  ) : (
    <Landing />
  );
}
const root = createRoot(document.getElementById("root")!);
root.render(
  <div className="starting" role="status">
    Opening CodeVerse…
  </div>,
);
void detectHosting().then(() => {
  if (hosted) {
    const channel = new BroadcastChannel("cv-session");
    channel.onmessage = () => location.reload();
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) location.reload();
    });
  }
  root.render(<Root />);
});
