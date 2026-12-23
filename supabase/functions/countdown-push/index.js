import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.117.3";
import { timingSafeEqual } from "node:crypto";

const providers = new Set(["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"]);

function allowed(url) {
  return url.protocol === "https:" && !url.port && !url.username && !url.password &&
    (providers.has(url.hostname) || /^([a-z0-9-]+\.)*notify\.windows\.com$/.test(url.hostname));
}

async function deliver(db, job) {
  const { occurrence, device_id, endpoint, auth, p256dh, id, title } = job;
  const url = new URL(endpoint);
  if (!allowed(url)) throw new Error("Unsupported push provider");
  const { headers, body } = webpush.generateRequestDetails(
    { endpoint: url.href, keys: { auth, p256dh } }, JSON.stringify({ id, title }), { TTL: 300 },
  );
  const response = await fetch(url, {
    method: "POST", headers, body, redirect: "error", signal: AbortSignal.timeout(8000),
  });
  await response.body?.cancel();
  if (response.status === 404 || response.status === 410) {
    await db.from("countdown_devices").delete().eq("id", device_id).throwOnError();
    return;
  }
  if (!response.ok) throw new Error("Push provider rejected delivery");
  await db.from("countdown_deliveries").update({ finished: true })
    .eq("occurrence", occurrence).eq("device_id", device_id).throwOnError();
}

Deno.serve(async (request) => {
  const secret = Deno.env.get("COUNTDOWN_CRON_SECRET");
  const encoder = new TextEncoder();
  const provided = encoder.encode(request.headers.get("x-cron-secret") ?? "");
  const expected = encoder.encode(secret);
  if (request.method !== "POST" || !secret || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT"), Deno.env.get("VAPID_PUBLIC_KEY"), Deno.env.get("VAPID_PRIVATE_KEY"));
  const db = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
  const { data, error } = await db.rpc("claim_countdown_push");
  if (error) return new Response("Claim failed", { status: 500 });
  let failed = 0;
  for (let start = 0; start < data.length; start += 8) {
    const results = await Promise.allSettled(data.slice(start, start + 8).map((job) => deliver(db, job)));
    failed += results.filter((result) => result.status === "rejected").length;
  }
  return Response.json({ claimed: data.length, failed }, { status: failed ? 502 : 200 });
});
