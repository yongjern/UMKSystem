"use client";

import { ArrowLeft, Bell, BellRing, CalendarClock, Coffee, PictureInPicture2, Timer } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import type { CalendarEvent } from "@/lib/calendar";
import { getCustomEvents, getPlannerItems } from "@/lib/event-database";
import { pushConfigured, linkDevice, unlinkDevice, isDeviceLinked, saveReminders, loadReminders } from "@/lib/countdown-push";
import { breakLength, localInput, snapshot, type Reminder } from "./clock";
import { floatClock } from "./floating-clock";
import styles from "./countdown.module.css";

function dateLabel(at: number) {
  return new Date(at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

function calendarOption(event: CalendarEvent) {
  const start = event.allDay ? `${event.start.slice(0, 10)}T00:00` : event.start;
  return { id: "due", title: event.title, at: Date.parse(start) };
}

async function upcoming(user?: string) {
  const publicEvents = fetch("/api/calendar").then(response => response.json())
    .then(({ events }: { events: CalendarEvent[] }) => events.map(calendarOption)).catch(() => []);
  const options = await Promise.all([
    publicEvents,
    user ? getCustomEvents(user).then(events => events.map(calendarOption)) : [],
    user ? getPlannerItems(user).then(items => items.filter(item => !item.completed)
      .map(item => ({ id: "due", title: item.title, at: Date.parse(item.dueAt) }))) : [],
  ]);
  return options.flat().filter(item => item.at > Date.now()).sort((a, b) => a.at - b.at);
}

async function notify(item: Reminder) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const title = item.id === "due" ? "Time’s up" : "Break finished";
  const options = { body: item.id === "due" ? item.title : "Your 15-minute break is over.", icon: "/logo.svg", tag: `countdown-${item.id}-${item.at}`, data: { url: "/countdown" } };
  const worker = await navigator.serviceWorker?.getRegistration();
  if (worker?.active) await worker.showNotification(title, options);
  else new Notification(title, options);
}

export default function Countdown() {
  const { session, loading } = useAuth();
  const user = session?.user.id;
  return <main className={styles.page} lang="en" data-enter>
    {loading ? <p>Loading countdown…</p> : <Clock key={user ?? "guest"} user={user} />}
  </main>;
}

function Clock({ user }: { user?: string }) {
  const cloud = pushConfigured ? user : undefined;
  const key = `myumk-clock:${user ?? "guest"}`;
  const [schedule, setSchedule] = useState<Reminder[]>([]);
  const [events, setEvents] = useState<Reminder[]>([]);
  const [now, setNow] = useState(0);
  const [title, setTitle] = useState("");
  const [deadline, setDeadline] = useState("");
  const [start, setStart] = useState("");
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [alerts, setAlerts] = useState(false);
  const [floating, setFloating] = useState(false);
  const floatingClock = useRef<Awaited<ReturnType<typeof floatClock>> | null>(null);
  const current = useRef<Reminder[]>([]);
  const { due, rest, time, breakTime, status } = snapshot(schedule, now);

  useEffect(() => {
    let active = true;
    let revision = 0;
    async function restore() {
      const request = ++revision;
      try {
        const saved: Reminder[] = cloud ? await loadReminders(cloud) : JSON.parse(localStorage.getItem(key) ?? "[]");
        if (!active || request !== revision) return;
        current.current = saved;
        setSchedule(saved);
        setNow(Date.now());
        setReady(true);
      } catch {
        if (active) setMessage("Could not load your countdown. Refresh to retry.");
      }
    }
    void restore();
    void upcoming(user).then(items => { if (active) setEvents(items); }).catch(() => {
      if (active) setMessage("Saved events unavailable. Enter a deadline below.");
    });
    void (cloud ? isDeviceLinked(cloud) : Promise.resolve(localStorage.getItem(key + ":alerts") === "on"))
      .then(enabled => { if (active) setAlerts(enabled && typeof Notification !== "undefined" && Notification.permission === "granted"); })
      .catch(() => { if (active) setMessage("Could not check this device’s alert settings."); });
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 500);
    window.addEventListener("storage", restore);
    window.addEventListener("focus", restore);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("storage", restore);
      window.removeEventListener("focus", restore);
      floatingClock.current?.close();
    };
  }, [cloud, key, user]);

  const previous = useRef(0);
  useEffect(() => {
    const last = previous.current;
    previous.current = now;
    if (!last) return;
    const finished = schedule.filter(item => last < item.at && item.at <= now);
    if (!finished.length) return;
    const text = finished.map(item => item.id === "due" ? `${item.title} is due.` : "Your break is over.").join(" ");
    queueMicrotask(() => setMessage(text));
    if (alerts && !cloud) for (const item of finished) {
      void notify(item).catch(() => setMessage(`${text} System notification unavailable.`));
    }
  }, [now, schedule, alerts, cloud]);

  async function change(id: string, item?: Reminder) {
    setBusy(true);
    try {
      const latest = cloud ? await loadReminders(cloud) : schedule;
      const next = latest.filter(entry => entry.id !== id);
      if (item) next.push(item);
      if (cloud) await saveReminders(cloud, next);
      else localStorage.setItem(key, JSON.stringify(next));
      current.current = next;
      setSchedule(next);
      setNow(Date.now());
      setMessage("");
      if (id === "due") { setTitle(""); setDeadline(""); }
      else setStart("");
    } catch {
      setMessage("Countdown not saved. Check your connection and try again.");
    } finally { setBusy(false); }
  }

  async function toggleAlerts() {
    setBusy(true);
    try {
      if (cloud) {
        if (alerts) await unlinkDevice(cloud);
        else await linkDevice(cloud);
      } else {
        if (!alerts) {
          if (typeof Notification === "undefined" || await Notification.requestPermission() !== "granted") throw new Error();
          if ("serviceWorker" in navigator) await navigator.serviceWorker.register("/sw.js");
        }
        localStorage.setItem(key + ":alerts", alerts ? "off" : "on");
      }
      setAlerts(!alerts);
      setMessage("");
    } catch { setMessage("Could not change alerts. Check notification permissions and device support."); }
    finally { setBusy(false); }
  }

  async function toggleFloat() {
    if (floatingClock.current) return floatingClock.current.close();
    try {
      const handle = await floatClock(() => current.current, () => {
        floatingClock.current = null;
        setFloating(false);
      });
      floatingClock.current = handle;
      setFloating(true);
      setMessage(handle.popup ? "Picture-in-picture unavailable. Opened a separate timer window instead." : "");
    } catch { setMessage("Could not open the timer. Allow picture-in-picture or pop-ups in your browser."); }
  }

  const disabled = !ready || busy;
  return <div className={styles.wrap}>
    <header className={styles.header}>
      <Link href="/dashboard"><ArrowLeft size={18} /> Dashboard</Link>
      <button disabled={disabled} aria-pressed={alerts} onClick={toggleAlerts}>{alerts ? <BellRing /> : <Bell />}{alerts ? "Alerts on" : "Enable alerts"}</button>
    </header>
    <section className={styles.face} aria-label="Countdown">
      <p className={styles.label}><Timer /> {due ? status : "Event countdown"}</p>
      <h1>{due?.title ?? "Set your deadline"}</h1>
      <div className={styles.digits} role="timer">
        {time.map((value, i) => <div key={i}>{value}<small>{["Days", "Hours", "Minutes", "Seconds"][i]}</small></div>)}
      </div>
      <p>{due ? `Due ${dateLabel(due.at)}` : "Choose an event or enter a date below."}</p>
      <div className={styles.row}>
        <button onClick={toggleFloat} disabled={!floating && !due && (!rest || rest.at <= now)}><PictureInPicture2 />{floating ? "Close floating timer" : "Picture-in-picture"}</button>
        {due ? <button disabled={disabled} onClick={() => change("due")}>Clear deadline</button> : <button disabled={disabled} onClick={() => change("due", { id: "due", title: "Practice countdown", at: Date.now() + 30000 })}>Try 30 seconds</button>}
      </div>
    </section>
    <div role="status" className={styles.notice}>{message}</div>
    <div className={styles.grid}>
      <form onSubmit={event => {
        event.preventDefault();
        const at = Date.parse(deadline);
        if (!title.trim() || !(at > Date.now())) return setMessage("Enter an event name and a future deadline.");
        void change("due", { id: "due", title: title.trim(), at });
      }}>
        <h2><CalendarClock /> Event deadline</h2>
        {events.length > 0 && <select aria-label="Upcoming events" value="" disabled={disabled} onChange={event => {
          const item = events[Number(event.target.value)];
          if (item.at > Date.now()) void change("due", item);
          else setMessage("This event has already started.");
        }}><option value="" disabled>Count down to a saved event</option>{events.map((event, i) => <option key={i} value={i}>{event.title} · {dateLabel(event.at)}</option>)}</select>}
        <label>Event name<input required maxLength={100} placeholder="e.g. Final presentation" value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label>Due date and time<input required type="datetime-local" min={localInput(now)} value={deadline} onChange={event => setDeadline(event.target.value)} /></label>
        <button className={styles.primary} disabled={disabled}>{due ? "Replace countdown" : "Start countdown"}</button>
      </form>
      <form onSubmit={event => {
        event.preventDefault();
        const at = Date.parse(start) + breakLength;
        if (!(at > Date.now())) return setMessage("Choose a break that hasn’t ended yet.");
        void change("break", { id: "break", title: "Break finished", at });
      }}>
        <h2><Coffee /> 15-minute break</h2>
        {rest && rest.at > now ? <>
          <strong>{breakTime ? `On break · ${breakTime}` : "Break scheduled"}</strong>
          <p>{dateLabel(rest.at - breakLength)} → {dateLabel(rest.at)}</p>
          <button disabled={disabled} type="button" onClick={() => change("break")}>{breakTime ? "End break" : "Cancel break"}</button>
        </> : <>
          <p>{rest ? "Break finished. " : ""}Your deadline keeps counting down while you rest.</p>
          <label>Break starts<input type="datetime-local" required value={start} onChange={event => setStart(event.target.value)} /></label>
          {start && <p>Ends {dateLabel(Date.parse(start) + breakLength)}</p>}
          <div className={styles.row}><button disabled={disabled}>Schedule break</button>
            <button type="button" disabled={disabled} onClick={() => change("break", { id: "break", title: "Break finished", at: Date.now() + breakLength })}>Start now</button></div>
        </>}
      </form>
    </div>
    <p className={styles.note}>{cloud ? "Enable alerts on each signed-in device to receive deadline and break notifications." : "Alerts work on this device while this page stays open. "}{!user && pushConfigured && <Link href="/login">Sign in for linked devices.</Link>} Times are local.</p>
  </div>;
}
