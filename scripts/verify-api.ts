import jsQR from "jsqr";
import { PNG } from "pngjs";
// Explicit test runner only. Never imported into the app. Creates labeled test records.
import { resolve } from "node:path";
const base = process.env.TEST_API_URL || "http://localhost:3000/api/v1";
const phone = process.env.TEST_OWNER_PHONE,
  password = process.env.TEST_OWNER_PASSWORD;
if (!phone || !password)
  throw Error("Set TEST_OWNER_PHONE and TEST_OWNER_PASSWORD.");
const results: string[] = [];
async function call(
  path: string,
  token?: string,
  method = "GET",
  body?: unknown,
  extra: Record<string, string> = {},
) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Protection": "1",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extra,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw Error(`${method} ${path}: ${r.status} ${data?.error}`);
  return { data, response: r };
}
function ok(s: string) {
  results.push(s);
  console.log(`PASS ${s}`);
}
const login = await call("/auth/login", undefined, "POST", {
  login: phone,
  password,
});
let token = login.data.accessToken;
ok("Owner sign-in");
const cookie = login.response.headers.get("set-cookie")?.split(";")[0];
if (cookie) {
  const refreshed = await call("/auth/refresh", undefined, "POST", undefined, {
    Cookie: cookie,
  });
  token = refreshed.data.accessToken;
  await call("/me", token);
  ok("Refresh-cookie session restoration");
}
const links = (await call("/me/gyms", token)).data.items.filter(
  (r: any) => r.status === "ACTIVE" && r.roles.includes("OWNER"),
);
if (!links[0]?.gymId) throw Error("No owner gymId returned");
const gymId = links[0].gymId,
  prefix = `/gyms/${gymId}`;
const gym = (await call(`/me/gyms/${gymId}/bootstrap`, token)).data.gym;
console.log(`Test gym: ${gym.name} (${gymId})`);
await call(`${prefix}/theme`, token, "PUT", gym.theme);
const theme = (await call(`${prefix}/theme`, token)).data;
if (JSON.stringify(theme) !== JSON.stringify(gym.theme))
  throw Error("Theme mismatch");
ok("Theme save and reload");
const stamp = Date.now(),
  testLogin = "+2519" + String(stamp).slice(-8),
  testPassword = `OwnerTest-${crypto.randomUUID()}!`;
const invitation = (
  await call(`${prefix}/members`, token, "POST", { login: testLogin })
).data;
if (invitation.status !== "PENDING" || !invitation.expiresAt)
  throw Error("Missing invite status");
ok("Member invitation with pending status and expiry");
const png = PNG.sync.read(Buffer.from(invitation.invitationQrCode.split(",")[1], "base64"));
const qr = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
if (!qr) throw Error("Unreadable member invitation");
const fields = new URLSearchParams(new URL(qr.data).hash.slice(1));
if (fields.get("role") !== "MEMBER" || fields.get("login") !== testLogin)
  throw Error("Incorrect invitation recipient");
const member = (
  await call("/auth/invitations/redeem", undefined, "POST", {
    login: testLogin,
    password: testPassword,
    displayName: `PWA Test ${stamp}`,
    token: fields.get("token"),
    expectedRole: "MEMBER",
  })
).data;
invitation.invitationQrCode = "";
ok("Test member enrollment");
const affiliation = (
  await call("/me/gyms", member.accessToken)
).data.items.find((r: any) => r.gymId === gymId);
const memberId = affiliation.id;
const plan = (
  await call(`${prefix}/plans`, token, "POST", {
    name: `PWA verification one-day ${stamp}`,
    priceMinor: 100,
    currency: gym.currency,
    durationUnit: "DAY",
    durationCount: 1,
    visibility: "PRIVATE",
    active: true,
  })
).data;
const destination = (
  await call(`${prefix}/payment-destinations`, token, "POST", {
    label: `PWA verification bank ${stamp}`,
    type: "BANK_ACCOUNT",
    bankName: "Test bank",
    maskedReference: "****1234",
    active: true,
  })
).data;
const image = Bun.file(
  resolve(import.meta.dir, "../apps/owner-pwa/public/icon-192.png"),
);
const upload = await fetch(base + `${prefix}/media?category=PROOF`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "X-CSRF-Protection": "1",
    "Content-Type": "image/png",
  },
  body: await image.arrayBuffer(),
});
if (!upload.ok) throw Error(`Proof upload ${upload.status}`);
const asset = (await upload.json()) as any;
const paymentBody = {
  memberGymUserId: memberId,
  planId: plan._id,
  destinationId: destination._id,
  amountMinor: 100,
  proofAssetId: asset._id,
};
const key = crypto.randomUUID();
const payment = (
  await call(`${prefix}/payments`, token, "POST", paymentBody, {
    "Idempotency-Key": key,
  })
).data;
ok("Bank payment with raw PNG proof");
const repeated = (
  await call(`${prefix}/payments`, token, "POST", paymentBody, {
    "Idempotency-Key": key,
  })
).data;
if (payment._id !== repeated._id) throw Error("Idempotency mismatch");
ok("Same-key payment retry returns same payment");
const receipt = await fetch(base + `${prefix}/media/${asset._id}`, {
  headers: { Authorization: `Bearer ${token}` },
});
if (
  !receipt.ok ||
  !receipt.headers.get("cache-control")?.includes("no-store") ||
  (await receipt.arrayBuffer()).byteLength === 0
)
  throw Error("Receipt preview failed");
ok("Authenticated private receipt fetch with no-store");
const qr = (
  await call(`/me/gyms/${gymId}/qr`, member.accessToken, "POST", {
    subjectType: "MEMBER",
  })
).data;
const checkin = (
  await call(`${prefix}/attendance`, token, "POST", { qrToken: qr.token })
).data;
const duplicate = (
  await call(`${prefix}/attendance`, token, "POST", {
    subjectGymUserId: memberId,
    subjectType: "MEMBER",
  })
).data;
if (checkin._id !== duplicate._id) throw Error("Duplicate check-in");
ok("Member QR check-in and manual deduplication");
const sessionBody = {
  title: `PWA test session ${stamp}`,
  startsAt: new Date(Date.now() + 3600000).toISOString(),
  endsAt: new Date(Date.now() + 7200000).toISOString(),
  trainerGymUserIds: [],
  status: "DRAFT",
};
const session = (await call(`${prefix}/sessions`, token, "POST", sessionBody))
  .data;
const published = (
  await call(`${prefix}/sessions/${session._id}`, token, "PUT", {
    ...sessionBody,
    status: "PUBLISHED",
  })
).data;
if (published.status !== "PUBLISHED") throw Error("Publish failed");
ok("Session draft and publication");
await call(`${prefix}/profile`, token, "PATCH", { reminderLeadDays: 7 });
try {
  const jobs = Bun.spawn(["bun", "run", "jobs"], {
    cwd: resolve(import.meta.dir, "../../GYM backend"),
    stdout: "pipe",
    stderr: "pipe",
  });
  const code = await jobs.exited;
  if (code !== 0) throw Error("Jobs process failed");
  const inbox = (await call("/me/notifications", token)).data.items;
  if (!inbox.some((n: any) => n.gymId === gymId && n.type === "EXPIRY"))
    throw Error("Expiry notification not found on first inbox page");
  ok("Backend jobs and owner expiry inbox");
} finally {
  if (gym.reminderLeadDays !== undefined)
    await call(`${prefix}/profile`, token, "PATCH", {
      reminderLeadDays: gym.reminderLeadDays,
    });
}
console.log(
  links.length > 1
    ? "Multiple owner gyms available for browser switching test."
    : "PENDING: second-gym switching (account has one owner affiliation).",
);
console.log(
  JSON.stringify(
    {
      verified: results,
      testData: {
        gymId,
        memberId,
        planId: plan._id,
        paymentId: payment._id,
        sessionId: session._id,
      },
    },
    null,
    2,
  ),
);
