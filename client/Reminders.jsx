import { useEffect, useRef, useState } from "react";
import { Bell, BellRing, Volume2, VolumeX, X } from "lucide-react";
import { message, phase } from "./deadlines.js";

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
let audio;
function enableAudio() {
  try {
    if (!audio) audio = new AudioContext();
    if (audio.state !== "running") audio.resume().catch(() => {});
    return audio;
  } catch {
    return null;
  }
}
function chime() {
  if (!audio || audio.state !== "running") return;
  for (const [i, hz] of [659, 880, 988].entries()) {
    const osc = audio.createOscillator(),
      gain = audio.createGain(),
      t = audio.currentTime + i * 0.21;
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.56);
  }
}
export default function Reminders({ api, user, refresh, onDeadline }) {
  const prefix = "taskflow:" + user.username + ":";
  const [sound, setSound] = useState(() => read(prefix + "sound") !== "off");
  const [notify, setNotify] = useState(
    () =>
      read(prefix + "notify") === "on" &&
      window.Notification?.permission === "granted",
  );
  const [panel, show] = useState(false),
    [warning, warn] = useState(""),
    [alerts, setAlerts] = useState([]),
    [offline, setOffline] = useState(false);
  const modal = useRef(),
    seen = useRef(new Set()),
    active = useRef([]),
    prefs = useRef();
  prefs.current = { notify, onDeadline };
  useEffect(() => {
    if (!sound) return;
    const unlock = () => enableAudio();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [sound]);
  useEffect(() => {
    if (panel) modal.current.showModal();
  }, [panel]);
  useEffect(() => {
    let timer,
      stopped = false,
      controller;
    function check() {
      clearTimeout(timer);
      const now = Date.now();
      let next = 300000,
        late = false;
      const fresh = [];
      for (const task of active.current) {
        const due = Date.parse(task.due_at);
        for (const delay of [86400000, 3600000, 0]) {
          const ms = due - delay - now;
          if (ms > 0) next = Math.min(next, ms);
        }
        const stage = phase(task.due_at, now);
        if (!stage) continue;
        const key = prefix + task.id + ":" + task.due_at + ":" + stage;
        if (seen.current.has(key) || read(key)) continue;
        seen.current.add(key);
        store(key, String(due));
        if (stage === "due") late = true;
        const text = message(task.due_at, now);
        fresh.push({ ...task, key, stage });
        if (
          prefs.current.notify &&
          window.Notification?.permission === "granted"
        ) {
          try {
            const n = new Notification(text, {
              body: task.title,
              tag: task.id,
              icon: "/favicon.png",
            });
            n.onclick = () => {
              window.focus();
              n.close();
            };
          } catch {
            warn(
              "System notifications are unavailable here. In-app alerts are still on.",
            );
          }
        }
      }

      if (fresh.length)
        setAlerts((old) =>
          [
            ...fresh,
            ...old.filter((a) => !fresh.some((f) => f.id === a.id)),
          ].sort(
            (a, b) => Number(b.stage === "due") - Number(a.stage === "due"),
          ),
        );
      if (late) prefs.current.onDeadline();
      timer = setTimeout(check, Math.max(50, next + 10));
    }
    async function sync() {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const rows = await api("reminders", "GET", undefined, current.signal);
        if (stopped || current.signal.aborted) return;
        active.current = rows;
        setOffline(false);
        setAlerts((old) =>
          old.filter((a) =>
            rows.some(
              (t) =>
                t.id === a.id && t.due_at === a.due_at && t.title === a.title,
            ),
          ),
        );
        check();
      } catch {
        if (!stopped && !current.signal.aborted) setOffline(true);
      }
    }
    const visible = () => {
      if (!document.hidden) sync();
    };
    const changed = (event) => {
      if (event.key === prefix + "tasks") sync();
    };
    window.addEventListener("storage", changed);
    sync();
    const interval = setInterval(sync, 300000);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(interval);
      controller?.abort();
      window.removeEventListener("storage", changed);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh, prefix, api]);
  const ringing = alerts.find(
    (a) => a.stage === "due" && Date.now() - Date.parse(a.due_at) < 60000,
  )?.key;
  useEffect(() => {
    if (!ringing || !sound) return;
    chime();
    const id = setInterval(chime, 3000);
    const stop = setTimeout(() => clearInterval(id), 14500);
    return () => {
      clearInterval(id);
      clearTimeout(stop);
    };
  }, [ringing, sound]);
  async function toggleNotifications() {
    if (notify) {
      setNotify(false);
      store(prefix + "notify", "off");
      return;
    }
    try {
      const enabled = (await Notification.requestPermission()) === "granted";
      setNotify(enabled);
      store(prefix + "notify", enabled ? "on" : "off");
      warn(
        enabled
          ? ""
          : "Allow notifications in your browser settings to enable desktop alerts.",
      );
    } catch {
      warn("This browser does not support desktop notifications.");
    }
  }
  const first = alerts[0];
  const [, tick] = useState(0);
  useEffect(() => {
    if (!first) return;
    const id = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, [first]);

  return (
    <>
      <button
        className="reminder-button"
        aria-label="Reminder settings"
        title="Reminder settings"
        onClick={() => show(true)}
      >
        {alerts.length ? <BellRing /> : <Bell />}
        {offline && "!"}
      </button>
      {panel && (
        <dialog
          ref={modal}
          aria-labelledby="reminder-title"
          onCancel={() => show(false)}
        >
          <header>
            <h2 id="reminder-title">Deadline reminders</h2>
            <button aria-label="Close reminders" onClick={() => show(false)}>
              <X />
            </button>
          </header>
          <p>
            Timed tasks show a reminder 24 hours and 1 hour before the deadline.
            At the deadline, the alarm sounds for up to 15 seconds.
          </p>
          <label className="check">
            <input
              type="checkbox"
              checked={sound}
              onChange={(e) => {
                setSound(e.target.checked);
                store(prefix + "sound", e.target.checked ? "on" : "off");
                if (e.target.checked) enableAudio();
              }}
            />
            Alarm sound
          </label>
          <button
            className="preview-tone"
            onClick={async () => {
              const a = enableAudio();
              if (!a) {
                warn("Audio is unavailable in this browser.");
                return;
              }
              try {
                await a.resume();
                chime();
                warn("");
              } catch {
                warn("Allow sound in your browser settings.");
              }
            }}
          >
            {sound ? <Volume2 /> : <VolumeX />}Test sound
          </button>
          <label className="check">
            <input
              type="checkbox"
              checked={notify}
              onChange={toggleNotifications}
            />
            Desktop notifications
          </label>
          <p>
            Keep Taskflow open and interact with the page to allow audio. For
            alerts when closed, export a saved task to your calendar.
          </p>
          {offline && (
            <p role="alert">Unable to sync reminders. Check your connection.</p>
          )}
          {warning && <p role="alert">{warning}</p>}
        </dialog>
      )}
      {first && (
        <section role="alert" className={"deadline-alert " + first.stage}>
          <BellRing />
          <div>
            <b>{message(first.due_at, Date.now())}</b>
            <p>{first.title}</p>
            <small>
              {new Date(first.due_at).toLocaleString([], {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
              {alerts.length > 1 ? " · +" + (alerts.length - 1) + " more" : ""}
            </small>
          </div>
          <button onClick={() => setAlerts((a) => a.slice(1))}>
            {first.stage === "due" ? "Dismiss alarm" : "Dismiss"}
          </button>
        </section>
      )}
    </>
  );
}
