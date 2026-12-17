const hour = 3600000;
export const zone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export function localInput(instant) {
  const d = new Date(instant);
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function instantFor(day, time) {
  if (!time) return null;
  const wall = day + "T" + time;
  const d = new Date(wall);
  if (!day || !Number.isFinite(+d) || localInput(d) !== wall)
    throw Error(
      "Choose a valid local date and time. This time may be skipped by daylight saving.",
    );
  return d.toISOString();
}
export function phase(instant, now) {
  const left = Date.parse(instant) - now;
  if (!Number.isFinite(left) || left > 24 * hour || left < -24 * hour)
    return null;
  return left <= 0 ? "due" : left <= hour ? "hour" : "day";
}
export function message(instant, now) {
  const minutes = Math.ceil((Date.parse(instant) - now) / 60000);
  if (minutes <= 0)
    return minutes < -1 ? "Deadline passed" : "Deadline reached";
  if (minutes === 1440) return "Due in 1 day";
  if (minutes === 60) return "Due in 1 hour";
  if (minutes < 60) return "Due in " + minutes + " min";
  return (
    "Due in " +
    Math.floor(minutes / 60) +
    " hr" +
    (minutes % 60 ? " " + (minutes % 60) + " min" : "")
  );
}
export function calendar(task) {
  const stamp = (d) =>
    new Date(d).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const title = task.title
    .replace(/\\/g, "\\\\")
    .replace(/[\r\n]+/g, " ")
    .replace(/[,;]/g, "\\$&");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Taskflow//Deadlines//EN",
    "BEGIN:VEVENT",
    "UID:" + task.id + "@taskflow-arnavo.vercel.app",
    "SEQUENCE:" + task.version,
    "DTSTAMP:" + stamp(Date.now()),
    "DTSTART:" + stamp(task.due_at),
    "DURATION:PT15M",
    "SUMMARY:" + title,
  ];
  for (const trigger of ["-PT24H", "-PT1H", "PT0S"])
    lines.push(
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "TRIGGER:" + trigger,
      "DESCRIPTION:Taskflow deadline",
      "END:VALARM",
    );
  lines.push("END:VEVENT", "END:VCALENDAR", "");
  const enc = new TextEncoder();
  return lines
    .map((line) => {
      let bytes = 0,
        result = "";
      for (const c of line) {
        const n = enc.encode(c).length;
        if (bytes + n > 75) {
          result += "\r\n ";
          bytes = 1;
        }
        result += c;
        bytes += n;
      }
      return result;
    })
    .join("\r\n");
}
export function downloadCalendar(task) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([calendar(task)], { type: "text/calendar;charset=utf-8" }),
  );
  a.href = url;
  a.download = "taskflow-deadline.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
