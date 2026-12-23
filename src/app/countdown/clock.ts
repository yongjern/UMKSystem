export type Reminder = { id: string; title: string; at: number };
export const breakLength = 15 * 60_000;

export function localInput(at: number) {
  const date = new Date(at);
  return new Date(at - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function digits(at: number, now: number) {
  const seconds = Math.max(0, Math.ceil((at - now) / 1000));
  return [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, "0"));
}

export function snapshot(schedule: Reminder[], now: number) {
  const due = schedule.find(item => item.id === "due");
  const rest = schedule.find(item => item.id === "break");
  const onBreak = !!rest && now >= rest.at - breakLength && now < rest.at;
  const time = digits(due?.at ?? now, now);
  const breakTime = onBreak ? digits(rest.at, now).slice(2).join(":") : "";
  const status = !due ? "No deadline" : now >= due.at ? "Time’s up" : "Time remaining";
  return { due, rest, time, breakTime, status };
}
