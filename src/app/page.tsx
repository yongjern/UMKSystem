import type { Metadata } from "next";
import Image from "next/image";
import { BusFront, CalendarDays, ListChecks } from "lucide-react";
import { SwipeLink } from "@/components/welcome/swipe-link";
import styles from "@/components/welcome/welcome.module.css";

export const metadata: Metadata = {
  title: "Welcome to MyUMK",
  description: "Check your timetable, plan your coursework and find the next campus shuttle.",
};

const features = [
  { name: "Timetable", detail: "Check your next class", Icon: CalendarDays },
  { name: "Planner", detail: "Keep track of deadlines", Icon: ListChecks },
  { name: "Campus shuttle", detail: "Look up departure times", Icon: BusFront },
];

export default function Home() {
  return (
    <div className={styles.page} lang="en">
      <div className={styles.frame}>
        <a className={styles.skip} href="#welcome-content">Skip to welcome</a>
        <header className={styles.header}>
          <div className={styles.brand}>
            <Image src="/logo.svg" alt="" width={184} height={72} unoptimized />
            <span>MyUMK</span>
          </div>
        </header>

        <main id="welcome-content" className={styles.hero} tabIndex={-1}>
          <section className={styles.intro} aria-labelledby="welcome-title" data-enter>
            <p className={styles.label}>Your academic dashboard</p>
            <h1 id="welcome-title">Welcome to MyUMK.</h1>
            <p className={styles.description}>
              Check your timetable, plan your coursework and find the next campus shuttle.
            </p>
            <SwipeLink href="/dashboard" />
          </section>

          <section className={styles.index} aria-labelledby="dashboard-index" data-enter>
            <div className={styles.indexHeading}>
              <h2 id="dashboard-index">Campus tools</h2>
              <span className={styles.label} aria-hidden="true">01&ndash;03</span>
            </div>
            <ul>
              {features.map(({ name, detail, Icon }, index) => (
                <li key={name}>
                  <span className={styles.number} aria-hidden="true">0{index + 1}</span>
                  <Icon size={20} aria-hidden="true" />
                  <div><strong>{name}</strong><p>{detail}</p></div>
                </li>
              ))}
            </ul>
          </section>
        </main>

        <footer className={styles.footer}>
          <span>Universiti Malaysia Kelantan</span>
        </footer>
      </div>
    </div>
  );
}