"use client";

import { getSupabaseClient } from "./supabase";

type Reminder = { id: string; title: string; at: number };
const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
export const pushConfigured = Boolean(publicKey && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

function supported() {
  return typeof window !== "undefined" && window.isSecureContext && "serviceWorker" in navigator &&
    "PushManager" in window && "Notification" in window;
}

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return registration?.pushManager.getSubscription();
}

async function ownsSubscription(userId: string, endpoint: string) {
  const { data, error } = await getSupabaseClient().from("countdown_devices")
    .select("id").eq("user_id", userId).eq("endpoint", endpoint).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function isDeviceLinked(userId: string): Promise<boolean> {
  if (!userId || !pushConfigured || !supported() || Notification.permission !== "granted") return false;
  const subscription = await currentSubscription();
  return subscription ? ownsSubscription(userId, subscription.endpoint) : false;
}

export async function linkDevice(userId: string): Promise<void> {
  if (!userId || !publicKey || !pushConfigured || !supported()) throw new Error("Web Push is unavailable.");
  if (await Notification.requestPermission() !== "granted") throw new Error("Notification permission was not granted.");
  const client = getSupabaseClient();
  const { data: { session }, error } = await client.auth.getSession();
  if (error || session?.user.id !== userId) throw new Error("Please sign in again.");

  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  const existing = await pushManager.getSubscription();
  if (existing) {
    if (await ownsSubscription(userId, existing.endpoint)) return;
    // A different account may have used this browser. Never share an endpoint.
    await existing.unsubscribe();
  }
  const key = atob(publicKey.replace(/-/g, "+").replace(/_/g, "/"));
  const subscription = await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: Uint8Array.from(key, (c) => c.charCodeAt(0)),
  });
  const { keys } = subscription.toJSON();
  const { error: insertError } = await client.from("countdown_devices").insert({
    user_id: userId, endpoint: subscription.endpoint, p256dh: keys?.p256dh, auth: keys?.auth,
  });
  if (insertError) throw insertError;
}

export async function unlinkDevice(userId: string): Promise<void> {
  if (!userId || !supported()) return;
  const subscription = await currentSubscription();
  if (!subscription) return;
  const { data, error } = await getSupabaseClient().from("countdown_devices").delete()
    .eq("user_id", userId).eq("endpoint", subscription.endpoint).select("id");
  if (error) throw error;
  if (data.length) await subscription.unsubscribe();
}

export async function saveReminders(userId: string, reminders: Reminder[]): Promise<void> {
  const { error } = await getSupabaseClient().rpc("replace_countdown_reminders", {
    account: userId, reminders,
  });
  if (error) throw error;
}

export async function loadReminders(userId: string): Promise<Reminder[]> {
  const { data, error } = await getSupabaseClient().from("countdown_reminders")
    .select("id,title,at").eq("user_id", userId).order("at");
  if (error) throw error;
  return data;
}
