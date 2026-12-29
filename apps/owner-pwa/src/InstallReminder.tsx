import { useEffect, useRef, useState } from "react";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
const INTERVAL = 5 * 60 * 1000;
const INSTALLED = "gym-install-confirmed";
const NEXT = "gym-install-next-reminder";
const standalone = () => window.matchMedia("(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)").matches || !!(navigator as Navigator & { standalone?: boolean }).standalone;
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function stored(kind: "local" | "session", key: string) { try { return (kind === "local" ? window.localStorage : window.sessionStorage).getItem(key); } catch { return null; } }
function save(kind: "local" | "session", key: string, value: string) { try { (kind === "local" ? window.localStorage : window.sessionStorage).setItem(key, value); } catch { /* Storage is optional. */ } }

export function InstallReminder({ appName }: { appName: string }) {
  const [visible, setVisible] = useState(false);
  const [canInstall, setCanInstall] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const deferred = useRef<InstallEvent | null>(null);
  const next = useRef(Date.now() + INTERVAL);
  const mounted = useRef(false);
  const installed = useRef(false);
  function later() {
    next.current = Date.now() + INTERVAL;
    save("session", NEXT, String(next.current));
    setVisible(false); setError("");
  }
  function finish() {
    installed.current = true;
    save("local", INSTALLED, "yes");
    deferred.current = null;
    if (mounted.current) { setVisible(false); setCanInstall(false); }
  }
  useEffect(() => {
    mounted.current = true;
    const ios = isIos();
    const saved = Number(stored("session", NEXT));
    next.current = saved > 0 && Number.isFinite(saved) ? saved : ios ? Date.now() : Date.now() + INTERVAL;
    save("session", NEXT, String(next.current));
    installed.current = standalone() || (!ios && stored("local", INSTALLED) === "yes");
    if (standalone()) finish();
    const offer = (event: Event) => {
      event.preventDefault();
      deferred.current = event as InstallEvent;
      // A fresh browser offer also handles an app that was uninstalled.
      installed.current = false;
      save("local", INSTALLED, "no");
      setCanInstall(true);
    };
    const check = () => {
      if (standalone()) { finish(); return; }
      if (installed.current || document.visibilityState !== "visible") return;
      if (Date.now() >= next.current) {
        setVisible(true);
        next.current = Date.now() + INTERVAL;
        save("session", NEXT, String(next.current));
      }
    };
    const sync = (event: StorageEvent) => { if (event.key === INSTALLED && event.newValue === "yes" && !ios) finish(); };
    const display = window.matchMedia("(display-mode: standalone)");
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", finish);
    window.addEventListener("storage", sync);
    document.addEventListener("visibilitychange", check);
    if (display.addEventListener) display.addEventListener("change", check);
    else display.addListener?.(check);
    const timer = window.setInterval(check, 1000);
    check();
    return () => {
      mounted.current = false; window.clearInterval(timer);
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", finish);
      window.removeEventListener("storage", sync);
      document.removeEventListener("visibilitychange", check);
      if (display.removeEventListener) display.removeEventListener("change", check);
      else display.removeListener?.(check);
    };
  }, []);
  async function install() {
    const event = deferred.current;
    if (!event || busy) return;
    deferred.current = null; setCanInstall(false); setBusy(true); setError("");
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === "accepted") finish(); else if (mounted.current) later();
    } catch { if (mounted.current) setError("Use your browser menu to install this app, or try again later."); }
    finally { if (mounted.current) setBusy(false); }
  }
  if (!visible) return null;
  const ios = isIos();
  return <aside aria-label="Install app reminder" aria-live="polite" style={{position:"fixed",bottom:"max(88px, env(safe-area-inset-bottom))",right:16,left:16,marginLeft:"auto",maxWidth:380,zIndex:1000,padding:20,borderRadius:18,background:"#fff",color:"#172033",border:"1px solid #d5dbe5",boxShadow:"0 12px 40px #0003",fontFamily:"system-ui,sans-serif"}}>
    <h2 style={{fontSize:18,fontWeight:700,margin:"0 0 8px"}}>Install {appName}</h2>
    <p style={{fontSize:14,lineHeight:1.5,margin:"0 0 14px"}}>{canInstall ? "Keep the app on your home screen for quick access." : ios ? "In Safari, open Share, choose Add to Home Screen, then tap Add." : "Open your browser menu and look for Install app or Add to Home screen. If unavailable, open this page in a browser that supports installation."}</p>
    {error && <p role="alert" style={{fontSize:14,color:"#b42318"}}>{error}</p>}
    <div style={{display:"flex",gap:10}}>
      {canInstall && <button type="button" disabled={busy} onClick={()=>void install()} style={{background:"#243b80",color:"white",border:0,borderRadius:9,padding:"10px 16px",minHeight:44,fontWeight:600}}>{busy?"Installing...":"Install app"}</button>}
      <button type="button" disabled={busy} onClick={later} style={{background:"#f1f3f7",color:"#172033",border:0,borderRadius:9,padding:"10px 16px",minHeight:44}}>Remind me in 5 minutes</button>
    </div>
  </aside>;
}
