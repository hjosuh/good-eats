import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

const json = (status = 200, body = {}, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

// Supabase Auth does not pass a failed hook's message on, so the function logs it.
const failure = (status = 500, message = "") => {
  console.error(message);
  return json(
    status,
    { error: { http_code: status, message } },
    status === 503 ? { "retry-after": "true" } : {},
  );
};

const hmacHex = async (secret = "", text = "") => {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(text));
  return Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

// SMS pumping (bots requesting codes to premium-rate numbers abroad) is the usual way phone sign-in gets
// expensive. SMS_ALLOWED_COUNTRY_CODES (e.g. "1,44") limits texts to those calling codes; unset allows all.
const allowedCountry = (phone = "") => {
  const codes = (Deno.env.get("SMS_ALLOWED_COUNTRY_CODES") ?? "")
    .split(",")
    .map((code) => code.trim().replace(/^\+/, ""))
    .filter((code) => /^\d{1,4}$/.test(code));
  return codes.length === 0 || codes.some((code) => phone.startsWith(code));
};

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

Deno.serve(async (req) => {
  const apiKey = (Deno.env.get("BIRD_API_KEY") ?? "").trim();
  const secret = (Deno.env.get("SEND_SMS_HOOK_SECRETS") ?? "").trim().replace("v1,whsec_", "");
  const region = /^bk_([a-z]{2}\d+)_[A-Za-z0-9_-]+$/.exec(apiKey);
  if (!region || !secret) {
    return failure(500, "Set BIRD_API_KEY and SEND_SMS_HOOK_SECRETS for this function.");
  }

  const payload = await req.text();
  // deno-lint-ignore no-explicit-any
  let event: any;
  try {
    event = new Webhook(secret).verify(payload, Object.fromEntries(req.headers));
  } catch {
    return failure(401, "The hook signature is not valid.");
  }
  // sms.phone is the number this code is for, which differs from user.phone during a phone change.
  const phone = String(event?.sms?.phone ?? event?.user?.phone ?? "").replace(/^\+/, "");
  const code = String(event?.sms?.otp ?? "");
  if (!/^[1-9]\d{1,14}$/.test(phone) || !/^\d{4,8}$/.test(code)) {
    return failure(400, "The hook payload needs a phone number and a code of 4 to 8 digits.");
  }
  if (!allowedCountry(phone)) {
    return failure(400, "Good Eats can't text this country yet. Sign in with Apple or Google instead.");
  }

  const request = {
    method: "POST",
    redirect: "error" as const,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      // Supabase signs every retry with a new webhook-id, so the key comes from the payload.
      "Idempotency-Key": `supabase-otp/${await hmacHex(secret, payload)}`,
    },
    body: JSON.stringify({
      to: `+${phone}`,
      template: { slug: "bird_otp_verification", parameters: { code } },
    }),
  };
  // Supabase allows five seconds for the hook, its own retries included.
  const deadline = Date.now() + 4500;
  let status = 0;
  for (let attempt = 0; attempt < 4 && Date.now() < deadline; attempt++) {
    if (attempt > 0) await wait(Math.min(400, deadline - Date.now()));
    try {
      const response = await fetch(`https://${region[1]}.platform.bird.com/v1/sms/messages`, {
        ...request,
        signal: AbortSignal.timeout(Math.max(1, Math.min(2000, deadline - Date.now()))),
      });
      // Bird error bodies can echo the recipient. Keep them out of Supabase logs.
      await response.body?.cancel();
      status = response.status;
    } catch {
      status = 0;
    }
    if (status === 202) return json();
    // No answer, or 409 while the first request with this key is still running: ask again.
    if (status !== 0 && status !== 409) break;
  }
  if (status === 0 || status === 409) {
    return failure(503, "Bird did not confirm the message in time. It may still be sent.");
  }
  return failure(status >= 500 ? 503 : 500, `Bird returned HTTP ${status}.`);
});
