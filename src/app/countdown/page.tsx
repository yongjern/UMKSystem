import Countdown from "./countdown";

export const metadata = {
  title: "Event countdown · MyUMK",
  description: "Track a deadline, schedule a 15-minute break and get notified when time is up.",
};

export default function CountdownPage() {
  return <Countdown />;
}
