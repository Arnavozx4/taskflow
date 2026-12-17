import Reminders from "./Reminders.jsx";
import { zone, instantFor, localInput, downloadCalendar } from "./deadlines.js";
import { rules, validPassword } from "../shared/password.js";
import { createRoot } from "react-dom/client";
import { useEffect, useState, useRef } from "react";
import {
  Check,
  Layers,
  CalendarDays,
  CalendarClock,
  CircleCheckBig,
  Clock3,
  Search,
  Plus,
  LogOut,
  ChevronRight,
  ArrowUpDown,
  ArrowDown,
  Clock,
  Flag,
  X,
  Trash2,
  Menu,
  ArrowRight,
  ListTodo,
  Eye,
  EyeOff,
  ChevronLeft,
} from "lucide-react";
import "@fontsource-variable/inter/index.css";
import "./style.css";

async function api(path, method = "GET", body, signal) {
  const r = await fetch("/api/" + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: JSON.stringify(body),
    signal,
  });
  if (r.status === 401 && path !== "login")
    window.dispatchEvent(new Event("signedout"));
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Please try again.");
  return data;
}
function Brand() {
  return (
    <strong className="brand">
      <span>
        <Check strokeWidth={3.5} />
      </span>
      Taskflow
    </strong>
  );
}
function Auth({ enter }) {
  const [register, setRegister] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [show, toggle] = useState(false);
  const [password, setPassword] = useState("");
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      enter(
        await api(
          register ? "register" : "login",
          "POST",
          Object.fromEntries(new FormData(e.currentTarget)),
        ),
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth">
      <section className="art">
        <Brand />
        <div>
          <h1>
            Make room for
            <br />
            what matters.
          </h1>
          <p>One place for your tasks, priorities and deadlines.</p>
        </div>
      </section>
      <section className="entry">
        <Brand />
        <form onSubmit={submit}>
          <h2>{register ? "Create your account" : "Welcome back"}</h2>
          <p>
            {register
              ? "Set up your private task workspace."
              : "Sign in to your Taskflow workspace."}
          </p>
          <label>
            Username
            <input
              type="text"
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="username"
              name="username"
              minLength={3}
              maxLength={30}
              pattern="[a-zA-Z0-9_.\x2D]{3,30}"
              title="Use 3–30 letters, numbers, periods, underscores or hyphens."
              placeholder={
                register ? "Choose a username" : "Enter your username"
              }
              required
            />
          </label>
          {register && (
            <small className="username-help">
              3–30 letters, numbers, periods, underscores or hyphens. Usernames
              are case-insensitive.
            </small>
          )}
          <label>
            Password
            <div className="secret">
              <input
                name="password"
                autoComplete={register ? "new-password" : "current-password"}
                type={show ? "text" : "password"}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={128}
                placeholder={
                  register ? "At least 8 characters" : "Enter your password"
                }
              />
              <button
                type="button"
                aria-label={show ? "Hide password" : "Show password"}
                onClick={() => toggle(!show)}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>
          {register && (
            <ul className="rules">
              {rules.map(([label, check]) => (
                <li
                  key={label}
                  className={password && check(password) ? "met" : ""}
                >
                  {password && check(password) ? "✓ " : "• "}
                  {label}
                </li>
              ))}
            </ul>
          )}
          <ErrorText value={error} />
          <button
            className="primary"
            disabled={busy || (register && !validPassword(password))}
          >
            {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
            <ArrowRight />
          </button>
          <footer>
            {register ? "Already have an account?" : "New to Taskflow?"}{" "}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setRegister(!register);
                setPassword("");
                toggle(false);
                setError("");
              }}
            >
              {register ? "Sign in" : "Create account"}
            </button>
          </footer>
        </form>
      </section>
    </main>
  );
}
function ErrorText({ value }) {
  return value ? <p role="alert">{value}</p> : null;
}
function dateKey() {
  const d = new Date();
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
const blank = {
  title: "",
  notes: "",
  deadline: null,
  due_at: null,
  priority: "Medium",
  done: false,
};
const views = [
  ["All", "My tasks", Layers],
  ["Open", "Open tasks", ListTodo],
  ["Today", "Today", CalendarDays],
  ["Upcoming", "Upcoming", CalendarClock],
  ["Overdue", "Overdue", Clock3],
  ["Completed", "Completed", CircleCheckBig],
];
function Editor({ initial, close, save }) {
  const [del, confirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [day, setDay] = useState(initial.deadline || "");
  const [clock, setClock] = useState(
    initial.due_at ? localInput(initial.due_at).slice(11) : "",
  );
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(e.target));
    try {
      await save(
        {
          ...initial,
          ...data,
          deadline: day || null,
          due_at: del
            ? null
            : initial.due_at && day + "T" + clock === localInput(initial.due_at)
              ? initial.due_at
              : instantFor(day, clock),
          done: !!data.done,
        },
        del,
      );
      close();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form onSubmit={submit}>
        <header>
          <h2 id="heading">
            {del ? "Delete task?" : initial.id ? "Edit task" : "New task"}
          </h2>
          <button
            type="button"
            disabled={busy}
            aria-label="Close"
            onClick={close}
          >
            <X />
          </button>
        </header>
        {del && <p>“{initial.title}” will be permanently removed.</p>}
        <fieldset hidden={del} disabled={del || busy}>
          <label>
            Task name
            <input
              required
              name="title"
              maxLength={160}
              pattern={String.raw`.*\S.*`}
              defaultValue={initial.title}
              placeholder="What needs to get done?"
            />
          </label>
          <label>
            Notes
            <textarea
              rows="4"
              name="notes"
              maxLength={4000}
              defaultValue={initial.notes}
              placeholder="Add details (optional)"
            />
          </label>
          <div className="pair">
            <label>
              Deadline
              <input
                type="date"
                name="deadline"
                min="0001-01-01"
                max="9999-12-31"
                value={day}
                onChange={(e) => {
                  setDay(e.target.value);
                  if (!e.target.value) setClock("");
                }}
              />
            </label>
            <label>
              Time (optional)
              <input
                type="time"
                aria-label="Deadline time"
                value={clock}
                disabled={!day}
                onChange={(e) => setClock(e.target.value)}
              />
            </label>
          </div>
          {clock ? (
            <div className="deadline-info">
              Reminders 1 day and 1 hour before · Alarm at deadline
              <br />
              {zone().replaceAll("_", " ")}{" "}
              <button type="button" onClick={() => setClock("")}>
                Clear time
              </button>
            </div>
          ) : (
            <small className="username-help">
              Choose a date and time to get reminders and a deadline alarm.
            </small>
          )}
          <div className="pair task-options">
            <label>
              Priority
              <select name="priority" defaultValue={initial.priority}>
                {["High", "Medium", "Low"].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="check">
              <input
                type="checkbox"
                name="done"
                defaultChecked={initial.done}
              />
              Completed
            </label>
          </div>
          {initial.id &&
            initial.due_at &&
            !initial.done &&
            day === initial.deadline &&
            clock === localInput(initial.due_at).slice(11) && (
              <button
                type="button"
                className="export"
                onClick={() => downloadCalendar(initial)}
              >
                <CalendarDays />
                Export to calendar (.ics)
              </button>
            )}
        </fieldset>
        <ErrorText value={error} />
        <footer>
          {initial.id && !del && (
            <button
              type="button"
              className="danger"
              aria-label="Delete task"
              disabled={busy}
              onClick={() => confirm(true)}
            >
              <Trash2 />
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => (del ? confirm(false) : close())}
          >
            Cancel
          </button>
          <button disabled={busy} className={del ? "primary red" : "primary"}>
            {busy
              ? "Saving…"
              : del
                ? "Delete"
                : initial.id
                  ? "Save changes"
                  : "Create task"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
function SortControl({ children, action, active, up, onToggle }) {
  return (
    <div className="sort-control">
      {children}
      <button
        type="button"
        className={"direction" + (active ? " active" : "") + (up ? " up" : "")}
        aria-label={action}
        title={action}
        onClick={onToggle}
      >
        {active ? (
          <ArrowDown aria-hidden="true" />
        ) : (
          <ArrowUpDown aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
function Workspace({ user, exit }) {
  const [view, setView] = useState("All"),
    [search, setSearch] = useState(""),
    [priority, setPriority] = useState(""),
    [sort, setSort] = useState("new"),
    [orderOverride, setOrderOverride] = useState(null),
    [page, setPage] = useState(1),
    [data, setData] = useState(null),
    [edit, setEdit] = useState(null),
    [refresh, reload] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [menu, setMenu] = useState(false),
    [today, setToday] = useState(dateKey),
    [notice, tell] = useState(""),
    [saving, setSaving] = useState(false);
  const deadlineOrder = ["asc", "desc"].includes(orderOverride)
    ? orderOverride
    : null;
  const priorityOrder = ["high", "low"].includes(orderOverride)
    ? orderOverride
    : null;
  useEffect(() => {
    const id = setInterval(() => setToday(dateKey()), 30000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const id = setTimeout(() => tell(""), 3000);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const query = new URLSearchParams({
      q: search,
      status: view,
      sort: deadlineOrder || sort,
      page,
      today,
      zone: zone(),
    });
    if (priority) query.set("priority", priority);
    if (priorityOrder) query.set("priorityOrder", priorityOrder);
    const id = setTimeout(
      async () => {
        try {
          const result = await api(
            "tasks?" + query,
            "GET",
            undefined,
            controller.signal,
          );
          if (controller.signal.aborted) return;
          if (page > 1 && !result.items.length) {
            setPage(1);
            return;
          }
          setData(result);
        } catch (err) {
          if (!controller.signal.aborted) {
            setData(null);
            setError(err.message);
          }
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      },
      search ? 230 : 0,
    );
    return () => {
      clearTimeout(id);
      controller.abort();
    };
  }, [
    search,
    priority,
    priorityOrder,
    deadlineOrder,
    view,
    sort,
    page,
    refresh,
    today,
  ]);
  function sortByAge(value) {
    setOrderOverride(null);
    setSort(value);
    setPage(1);
  }
  function navigate(v) {
    setView(v);
    setSearch("");
    setPriority("");
    setPage(1);
    setMenu(false);
  }
  async function save(t, del = false) {
    const { id, created_at, ...body } = t;
    await api(
      id ? "tasks/" + id : "tasks",
      del ? "DELETE" : id ? "PUT" : "POST",
      del ? { version: t.version } : body,
    );
    try {
      localStorage.setItem(
        "taskflow:" + user.username + ":tasks",
        String(Date.now()),
      );
    } catch {}
    if (!id) {
      navigate("All");
      sortByAge("new");
    }
    reload((n) => n + 1);
    tell(del ? "Task deleted" : id ? "Task updated" : "Task created");
  }
  const counts = data
    ? [
        data.total,
        data.total - data.completed,
        data.today,
        data.upcoming,
        data.overdue,
        data.completed,
      ]
    : [];
  const title = views.find((v) => v[0] === view)[1];
  const percent = data?.total
    ? Math.round((data.completed / data.total) * 100)
    : 0;
  return (
    <div className="layout">
      {menu && (
        <button
          aria-label="Close menu"
          className="overlay"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={menu ? "shown" : ""}>
        <Brand />
        <small>WORKSPACE</small>
        <nav>
          {views.map(([v, label, Icon], i) => (
            <button
              key={v}
              aria-current={view === v ? "page" : undefined}
              onClick={() => navigate(v)}
            >
              <Icon />
              {label}
              <span>{counts[i]}</span>
            </button>
          ))}
        </nav>
        <section className="account">
          <b>{user.username[0].toUpperCase()}</b>
          <span title={user.username}>{user.username}</span>
          <button
            aria-label="Sign out"
            title="Sign out"
            onClick={async () => {
              try {
                await api("logout", "POST", {});
                exit();
              } catch (e) {
                setError(e.message);
              }
            }}
          >
            <LogOut />
          </button>
        </section>
      </aside>
      <main className="desk">
        <header className="top">
          <button aria-label="Menu" onClick={() => setMenu(true)}>
            <Menu />
          </button>
          <span>Workspace</span>
          <ChevronRight />
          {title}
          <time>
            {new Date().toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </time>
          <Reminders
            api={api}
            user={user}
            refresh={refresh}
            onDeadline={() => reload((n) => n + 1)}
          />
        </header>
        <section className="board">
          <section className="banner">
            <h1>{title}</h1>
            <p>
              {data
                ? data.completed + " of " + data.total + " tasks completed"
                : "Your personal workspace"}
            </p>
            <div className="progress">
              <progress
                max="100"
                value={percent}
                aria-label="Overall completion"
              />
              {percent}%
            </div>
          </section>
          <div className="tools">
            <label className="search">
              <Search />
              <input
                aria-label="Search tasks"
                type="search"
                placeholder="Search tasks…"
                maxLength={160}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <SortControl
              active={!!priorityOrder}
              up={priorityOrder === "low"}
              action={
                priorityOrder === "high"
                  ? "Sort priority lowest to highest"
                  : "Sort priority highest to lowest"
              }
              onToggle={() => {
                setOrderOverride(priorityOrder === "high" ? "low" : "high");
                setPage(1);
              }}
            >
              <label className="select">
                <Flag />
                <select
                  aria-label="Filter priority"
                  value={priority}
                  onChange={(e) => {
                    setPriority(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All priorities</option>
                  <option>High</option>
                  <option>Medium</option>
                  <option>Low</option>
                </select>
              </label>
            </SortControl>
            <SortControl
              active={!orderOverride}
              up={sort === "old"}
              action={
                sort === "new"
                  ? "Sort oldest to newest"
                  : "Sort newest to oldest"
              }
              onToggle={() => sortByAge(sort === "new" ? "old" : "new")}
            >
              <label className="select">
                <Clock />
                <select
                  aria-label="Sort tasks"
                  value={sort}
                  onChange={(e) => sortByAge(e.target.value)}
                >
                  <option value="new">Newest task</option>
                  <option value="old">Oldest task</option>
                </select>
              </label>
            </SortControl>
            <button
              className="primary"
              onClick={() =>
                setEdit({ ...blank, deadline: view === "Today" ? today : null })
              }
            >
              <Plus />
              New task
            </button>
          </div>
          {["All", "Open", "Completed"].includes(view) && (
            <div className="tabs">
              {["All", "Open", "Completed"].map((v) => (
                <button
                  key={v}
                  aria-pressed={view === v}
                  onClick={() => {
                    setPage(1);
                    setView(v);
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
          )}
          <ErrorText value={error} />
          {error && (
            <button onClick={() => reload((n) => n + 1)}>Refresh tasks</button>
          )}
          {loading ? (
            <p role="status">Loading tasks…</p>
          ) : (
            data && (
              <>
                <div className="table">
                  {!data.items.length ? (
                    <div className="empty">
                      <ListTodo />
                      <h2>
                        {data.total
                          ? "No matching tasks"
                          : "Your list is ready"}
                      </h2>
                      <button
                        onClick={() =>
                          data.total ? navigate("All") : setEdit(blank)
                        }
                      >
                        {data.total
                          ? "Show all tasks"
                          : "Create your first task"}
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="row labels">
                        <span>Task</span>
                        <span>Priority</span>
                        <SortControl
                          active={!!deadlineOrder}
                          up={deadlineOrder === "asc"}
                          action={
                            deadlineOrder === "asc"
                              ? "Sort deadlines farthest to nearest"
                              : "Sort deadlines nearest to farthest"
                          }
                          onToggle={() => {
                            setOrderOverride(
                              deadlineOrder === "asc" ? "desc" : "asc",
                            );
                            setPage(1);
                          }}
                        >
                          <span>Deadline</span>
                        </SortControl>
                      </div>
                      {data.items.map((t) => (
                        <div
                          key={t.id}
                          className={"row " + (t.done ? "finished" : "")}
                        >
                          <button
                            className="tick"
                            role="checkbox"
                            aria-checked={t.done}
                            aria-label={"Complete " + t.title}
                            disabled={saving}
                            onClick={async () => {
                              setSaving(true);
                              try {
                                await save({ ...t, done: !t.done });
                              } catch (e) {
                                setError(e.message);
                              } finally {
                                setSaving(false);
                              }
                            }}
                          >
                            {t.done && <Check />}
                          </button>
                          <button className="task" onClick={() => setEdit(t)}>
                            <span>{t.title}</span>
                            {t.notes && <small>{t.notes}</small>}
                          </button>
                          <span className={"pill " + t.priority}>
                            {t.priority}
                          </span>
                          <time
                            className={
                              !t.done &&
                              t.deadline &&
                              (t.due_at
                                ? Date.parse(t.due_at) <= Date.now()
                                : t.deadline < today)
                                ? "danger"
                                : ""
                            }
                          >
                            <CalendarDays />
                            <span>
                              {!t.deadline
                                ? "No date"
                                : t.deadline === today
                                  ? "Today"
                                  : new Date(
                                      t.deadline + "T12:00",
                                    ).toLocaleDateString("en-US", {
                                      day: "numeric",
                                      month: "short",
                                      year:
                                        t.deadline.slice(0, 4) ===
                                        today.slice(0, 4)
                                          ? undefined
                                          : "numeric",
                                    })}
                              {t.due_at && (
                                <small>
                                  {new Date(t.due_at).toLocaleTimeString([], {
                                    hour: "numeric",
                                    minute: "2-digit",
                                  })}
                                </small>
                              )}
                            </span>
                          </time>
                          <button
                            aria-label={"Edit " + t.title}
                            onClick={() => setEdit(t)}
                          >
                            <ChevronRight />
                          </button>
                        </div>
                      ))}
                    </>
                  )}
                </div>
                {data.matches > 20 && (
                  <footer>
                    <button
                      disabled={page === 1}
                      onClick={() => setPage(page - 1)}
                      aria-label="Previous page"
                    >
                      <ChevronLeft />
                    </button>
                    {page} / {Math.ceil(data.matches / 20)}
                    <button
                      disabled={page * 20 >= data.matches}
                      onClick={() => setPage(page + 1)}
                      aria-label="Next page"
                    >
                      <ChevronRight />
                    </button>
                  </footer>
                )}
              </>
            )
          )}
        </section>
      </main>
      {edit && (
        <Editor initial={edit} save={save} close={() => setEdit(null)} />
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
function App() {
  const [user, set] = useState(),
    [err, error] = useState(false);
  useEffect(() => {
    const exit = () => set(null);
    window.addEventListener("signedout", exit);
    api("session")
      .then(({ user }) => set(user))
      .catch(() => error(true));
    return () => window.removeEventListener("signedout", exit);
  }, []);
  return err ? (
    <button onClick={() => location.reload()}>Connection failed. Retry</button>
  ) : user === undefined ? (
    <p role="status">Opening Taskflow…</p>
  ) : user ? (
    <Workspace user={user} exit={() => set(null)} />
  ) : (
    <Auth enter={set} />
  );
}
createRoot(document.getElementById("root")).render(<App />);
