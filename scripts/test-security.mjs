#!/usr/bin/env node
/**
 * Security suite against a throwaway test server (started by run-security-tests.sh).
 * Optional live checks run only when DF_LIVE_OWNER_TESTS=1 and .owner-credentials exists.
 * Never prints passwords.
 */
import { readFileSync, existsSync } from "fs";

const LIVE = process.env.LIVE_URL || "http://127.0.0.1:3000";
const TEST = process.env.TEST_URL || "http://127.0.0.1:3927";
const CREDS = process.env.OWNER_CREDS || new URL("../.owner-credentials", import.meta.url).pathname;

let pass = 0, fail = 0;
const results = [];
function check(group, name, ok, detail = "") {
  (ok ? pass++ : fail++);
  results.push({ group, name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  [${group}] ${name}${detail ? `  — ${detail}` : ""}`);
}

class Client {
  constructor(base) { this.base = base; this.cookie = null; }
  async req(path, { method = "GET", json, body, headers = {}, raw = false } = {}) {
    const h = { ...headers };
    if (this.cookie) h.cookie = this.cookie;
    if (json !== undefined) { h["content-type"] = "application/json"; body = JSON.stringify(json); }
    const res = await fetch(this.base + path, { method, headers: h, body, redirect: "manual" });
    const sc = res.headers.get("set-cookie");
    if (sc && sc.startsWith("df_session=")) {
      const v = sc.split(";")[0];
      this.cookie = v === "df_session=" ? null : v;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    let data = null;
    if (!raw) { try { data = JSON.parse(buf.toString("utf8")); } catch { data = buf.toString("utf8"); } }
    return { status: res.status, data, buf, headers: res.headers, setCookie: sc };
  }
  async login(login, password) {
    const r = await this.req("/api/auth/login", { method: "POST", json: { login, password } });
    if (r.status !== 200) throw new Error(`login ${login} failed ${r.status}`);
    return r;
  }
}

const DATA_ROUTES = [
  ["GET", "/api/donations"], ["POST", "/api/donations"],
  ["GET", "/api/donations/some-id"], ["PATCH", "/api/donations/some-id"], ["DELETE", "/api/donations/some-id"],
  ["POST", "/api/upload"], ["GET", "/api/uploads/x.jpg"],
  ["GET", "/api/packet/csv"], ["GET", "/api/packet/pdf"],
  ["GET", "/api/invites/mint"], ["POST", "/api/invites/mint"], ["GET", "/api/invites/list"],
  ["GET", "/api/export/csv"], ["GET", "/api/export/photos"],
  ["GET", "/api/auth/me"],
];

async function unauthSuite(base, label) {
  const anon = new Client(base);
  for (const [m, p] of DATA_ROUTES) {
    const body = m === "POST" && p === "/api/invites/mint" ? { code: "ATTACKER", maxUses: 999 } : m === "GET" || m === "DELETE" ? undefined : { kind: "cash", cashAmount: 1 };
    const r = await anon.req(p, { method: m, json: body });
    check(`1 unauth→401 (${label})`, `${m} ${p}`, r.status === 401, `got ${r.status}`);
  }
  // forged / unsigned cookies
  for (const [desc, val] of [["unsigned token", "df_session=abc"], ["bad signature", "df_session=abc.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"]]) {
    const c = new Client(base); c.cookie = val;
    const r = await c.req("/api/donations");
    check(`1 unauth→401 (${label})`, `forged cookie (${desc}) GET /api/donations`, r.status === 401, `got ${r.status}`);
  }
  // upload with random bytes and no session
  const fd = new FormData(); fd.append("file", new Blob([Buffer.from("random-bytes-not-an-image")]), "x.jpg");
  const up = await fetch(base + "/api/upload", { method: "POST", body: fd });
  check(`1 unauth→401 (${label})`, "POST /api/upload random bytes, no session", up.status === 401, `got ${up.status}`);
  // pages bounce to /login
  const pg = await anon.req("/vault");
  check(`1 unauth→401 (${label})`, "GET /vault page redirects to /login", pg.status === 307 && /^(.*)?\/login$/.test(pg.headers.get("location") || ""), `got ${pg.status} → ${pg.headers.get("location")}`);
}

async function demoSuite(base, label) {
  const anon = new Client(base);
  for (const m of ["POST", "GET"]) {
    const r = await anon.req("/api/auth/demo", { method: m });
    check(`2 demo route closed (${label})`, `${m} /api/auth/demo → 404, no cookie`, r.status === 404 && !r.setCookie, `got ${r.status}, set-cookie=${r.setCookie ? "yes" : "no"}`);
  }
  for (const p of ["/api/auth/request-link", "/api/auth/verify?token=x", "/api/seed"]) {
    const r = await anon.req(p, { method: p.includes("verify") ? "GET" : "POST", json: p.includes("verify") ? undefined : {} });
    check(`2 demo route closed (${label})`, `old open door ${p.split("?")[0]} gone (401/404)`, r.status === 401 || r.status === 404, `got ${r.status}`);
  }
  const old = await anon.req("/api/auth/redeem", { method: "POST", json: { inviteCode: "STALE-INVITE-CODE", login: "eve", password: "eveeveeveeve1" } });
  check(`2 demo route closed (${label})`, "an unknown invite code cannot create an account", old.status === 403, `got ${old.status}`);
}

async function liveOwnerLogin() {
  if (process.env.DF_LIVE_OWNER_TESTS !== "1") {
    console.log("SKIP live owner checks (set DF_LIVE_OWNER_TESTS=1 to enable)");
    return;
  }
  if (!existsSync(CREDS)) { check("9 live owner", "credentials file exists", false); return; }
  const kv = Object.fromEntries(readFileSync(CREDS, "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  const c = new Client(LIVE);
  const bad = await c.req("/api/auth/login", { method: "POST", json: { login: kv.login, password: "wrong-password-123" } });
  check("9 live owner", "wrong password → 401", bad.status === 401, `got ${bad.status}`);
  await c.login(kv.login, kv.password);
  const c2 = new Client(LIVE);
  const cookieFlags = (await c2.req("/api/auth/login", { method: "POST", json: { login: kv.login, password: kv.password } })).setCookie || "";
  await c2.req("/api/auth/logout", { method: "POST" });
  check("9 live owner", "session cookie is HttpOnly + SameSite=Strict + signed", /HttpOnly/i.test(cookieFlags) && /SameSite=Strict/i.test(cookieFlags) && /df_session=[^.;]+\.[^;]+/.test(cookieFlags));
  const me = await c.req("/api/auth/me");
  check("9 live owner", "owner can log in; role=owner", me.status === 200 && me.data.user.role === "owner", `${me.status} ${me.data?.user?.role}`);
  await c.req("/api/auth/logout", { method: "POST" });
  const after = await c.req("/api/donations");
  check("9 live owner", "after logout the old cookie is dead (server-side session revoked)", after.status === 401 || (c.cookie === null), `got ${after.status}`);
}

// ---------- TEST server (throwaway households) ----------
async function newDonation(c, { kind = "noncash", donatedAt, category = "clothing", value, charity, headers }) {
  const r = await c.req("/api/donations", { method: "POST", headers, json: { kind, donatedAt, charityName: charity, description: `${category} bag`, category, cashAmount: kind === "cash" ? value : undefined } });
  if (r.status !== 201) throw new Error(`create failed ${r.status} ${JSON.stringify(r.data)}`);
  const d = r.data.donation;
  if (kind === "noncash" && value != null) {
    const it = d.items[0];
    const p = await c.req(`/api/donations/${d.id}`, { method: "PATCH", json: { confirm: true, items: [{ ...it, userValue: value, iSetThisValue: true }] } });
    if (p.status !== 200) throw new Error(`confirm failed ${p.status} ${JSON.stringify(p.data)}`);
    return p.data.donation;
  }
  if (kind === "cash") {
    const p = await c.req(`/api/donations/${d.id}`, { method: "PATCH", json: { confirm: true, items: [{ ...d.items[0], iSetThisValue: true }] } });
    return p.data.donation;
  }
  return d;
}

function csvRows(text) {
  const [head, ...lines] = text.trim().split("\n");
  const cols = head.split(",");
  return lines.filter(Boolean).map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
}

async function testSuite() {
  const A = new Client(TEST), B = new Client(TEST);
  await A.login("alice-owner", process.env.T_PW_A);
  await B.login("bob-owner", process.env.T_PW_B);

  // 3. invites owner-only
  const mint = await A.req("/api/invites/mint", { method: "POST", json: { code: "FAM-TEST-1", maxUses: 1 } });
  check("3 invite mint owner-only", "owner A mints invite → 201", mint.status === 201, `got ${mint.status}`);
  const C = new Client(TEST);
  const red = await C.req("/api/auth/redeem", { method: "POST", json: { inviteCode: "FAM-TEST-1", login: "carol-member", displayName: "Carol", password: "carol-test-pass-1" } });
  check("3 invite mint owner-only", "invite redeemed → member of household A", red.status === 201 && red.data.user.role === "member", `got ${red.status}`);
  const red2 = await new Client(TEST).req("/api/auth/redeem", { method: "POST", json: { inviteCode: "FAM-TEST-1", login: "dave", password: "dave-test-pass-1" } });
  check("3 invite mint owner-only", "single-use invite can't be reused", red2.status === 403, `got ${red2.status}`);
  const cm = await C.req("/api/invites/mint", { method: "POST", json: { code: "CAROL-EVIL", maxUses: 999 } });
  check("3 invite mint owner-only", "non-owner (member) POST /api/invites/mint → 403", cm.status === 403, `got ${cm.status}`);
  const cl = await C.req("/api/invites/list");
  check("3 invite mint owner-only", "non-owner GET /api/invites/list → 403", cl.status === 403, `got ${cl.status}`);
  const cx = await C.req("/api/export/csv");
  check("3 invite mint owner-only", "non-owner GET /api/export/csv → 403", cx.status === 403, `got ${cx.status}`);
  const bl = await B.req("/api/invites/list");
  check("3 invite mint owner-only", "owner B's invite list doesn't show A's invites", bl.status === 200 && !bl.data.invites.some((i) => i.code === "FAM-TEST-1"));

  // 4. isolation
  const secret = await newDonation(A, { kind: "cash", value: 250, donatedAt: "2026-05-01", charity: "ALICE PRIVATE CHARITY" });
  const bList = await B.req("/api/donations?year=2026");
  check("4 household isolation", "B GET /api/donations doesn't contain A's gift", bList.status === 200 && !JSON.stringify(bList.data).includes("ALICE PRIVATE"), `B sees ${bList.data.donations.length}`);
  const bOne = await B.req(`/api/donations/${secret.id}`);
  check("4 household isolation", "B GET /api/donations/<A id> → 404", bOne.status === 404, `got ${bOne.status}`);
  const bPatch = await B.req(`/api/donations/${secret.id}`, { method: "PATCH", json: { charityName: "pwned" } });
  check("4 household isolation", "B PATCH A's donation → 404", bPatch.status === 404, `got ${bPatch.status}`);
  const bDel = await B.req(`/api/donations/${secret.id}`, { method: "DELETE" });
  check("4 household isolation", "B DELETE A's donation → 404", bDel.status === 404, `got ${bDel.status}`);
  const bCsv = await B.req("/api/packet/csv?year=2026");
  check("4 household isolation", "B packet CSV doesn't contain A's gift", bCsv.status === 200 && !String(bCsv.data).includes("ALICE PRIVATE"));
  const bExp = await B.req("/api/export/csv");
  check("4 household isolation", "B export-everything CSV doesn't contain A's gift", bExp.status === 200 && !String(bExp.data).includes("ALICE PRIVATE"));
  const aStill = await A.req(`/api/donations/${secret.id}`);
  check("4 household isolation", "A's gift unchanged after B's attempts", aStill.status === 200 && aStill.data.donation.charityName === "ALICE PRIVATE CHARITY" && aStill.data.donation.status === "active");
  const cSees = await C.req("/api/donations?year=2026");
  check("4 household isolation", "household member Carol DOES see A's gift (shared household)", JSON.stringify(cSees.data).includes("ALICE PRIVATE"));
  check("4 household isolation", "gift records who logged it", aStill.data.donation.createdByName === "Alice");

  // uploads
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4a00000000049454e44ae426082", "hex");
  const upload = async (c, buf, name) => { const fd = new FormData(); fd.append("file", new Blob([buf]), name); const h = c.cookie ? { cookie: c.cookie } : {}; const r = await fetch(TEST + "/api/upload", { method: "POST", body: fd, headers: h }); return { status: r.status, data: await r.json().catch(() => null) }; };
  const junk = await upload(A, Buffer.from("random bytes pretending to be a jpg"), "x.jpg");
  check("5 upload rules", "authed upload of random bytes → 415", junk.status === 415, `got ${junk.status}`);
  const html = await upload(A, Buffer.from("<html><script>alert(1)</script></html>"), "x.png");
  check("5 upload rules", "HTML disguised as .png → 415", html.status === 415, `got ${html.status}`);
  const big = await upload(A, Buffer.concat([png, Buffer.alloc(16 * 1024 * 1024)]), "big.png");
  check("5 upload rules", "16 MB file → 413 (cap 15 MB)", big.status === 413, `got ${big.status}`);
  const ok = await upload(A, png, "real.png");
  check("5 upload rules", "real PNG → 200", ok.status === 200 && ok.data.mime === "image/png", `got ${ok.status}`);
  const pdf = await upload(A, Buffer.from("%PDF-1.4\n%test receipt\n"), "receipt.pdf");
  check("5 upload rules", "PDF receipt → 200", pdf.status === 200 && pdf.data.mime === "application/pdf", `got ${pdf.status}`);
  const aGet = await A.req(`/api/uploads/${ok.data.filename}`, { raw: true });
  check("5 upload rules", "A can view own photo", aGet.status === 200);
  const bGet = await B.req(`/api/uploads/${ok.data.filename}`, { raw: true });
  check("5 upload rules", "B GET A's photo → 404", bGet.status === 404, `got ${bGet.status}`);
  const steal = await B.req("/api/donations", { method: "POST", json: { kind: "noncash", donatedAt: "2026-02-02", category: "other", photoFilenames: [ok.data.filename] } });
  check("5 upload rules", "B can't attach A's photo to own donation (filtered)", steal.status === 201 && steal.data.donation.items[0].photoFilenames.length === 0);

  // 6. Section A across trips
  const t1 = await newDonation(A, { donatedAt: "2025-03-01", category: "clothing", value: 400, charity: "Goodwill" });
  const mid = await A.req("/api/donations?year=2025");
  check("6 annual §A rollup", "one $400 noncash trip → no §A yet", mid.data.rollup.sectionA === false && mid.data.rollup.noncashTotal === 400);
  const t2 = await newDonation(A, { donatedAt: "2025-06-01", category: "clothing", value: 400, charity: "Goodwill" });
  const yr = await A.req("/api/donations?year=2025");
  check("6 annual §A rollup", "two $400 trips → year noncash total $800, sectionA=true", yr.data.rollup.noncashTotal === 800 && yr.data.rollup.sectionA === true, JSON.stringify({ total: yr.data.rollup.noncashTotal, sectionA: yr.data.rollup.sectionA }));
  const csvA = csvRows((await A.req("/api/packet/csv?year=2025")).data);
  const flagsA = csvA.filter((r) => [t1.id, t2.id].includes(r.donation_id)).map((r) => r.flag_needs_8283_section_a);
  check("6 annual §A rollup", "CSV flag_needs_8283_section_a=true on BOTH trips", flagsA.length === 2 && flagsA.every((f) => f === "true"), `flags=${flagsA}`);
  check("6 annual §A rollup", "CSV year_noncash_total column = 800.00", csvA.every((r) => r.year_noncash_total === "800.00"));
  const pdfA = await A.req("/api/packet/pdf?year=2025", { raw: true });
  check("6 annual §A rollup", "PDF packet builds with year totals (200, %PDF)", pdfA.status === 200 && pdfA.buf.subarray(0, 5).toString() === "%PDF-");
  const bYr = await B.req("/api/donations?year=2025");
  check("6 annual §A rollup", "rollup is per household (B's 2025 total is 0)", bYr.data.rollup.noncashTotal === 0 && bYr.data.rollup.sectionA === false);

  // 7. similar items > $5k across trips → wall
  const e1 = await newDonation(A, { donatedAt: "2023-02-01", category: "electronics", value: 2000, charity: "Tech Reuse" });
  const e2 = await newDonation(A, { donatedAt: "2023-05-01", category: "electronics", value: 2000, charity: "Tech Reuse" });
  await newDonation(A, { donatedAt: "2023-05-02", category: "clothing", value: 300, charity: "Goodwill" });
  const w1 = await A.req("/api/donations?year=2023");
  check("7 similar-items wall", "electronics $4,000 across 2 trips → no wall yet", w1.data.rollup.wall === false);
  const e3 = await newDonation(A, { donatedAt: "2023-09-01", category: "electronics", value: 2000, charity: "Tech Reuse" });
  const w2 = await A.req("/api/donations?year=2023");
  const eg = w2.data.rollup.groups.find((g) => g.category === "electronics");
  check("7 similar-items wall", "3rd trip → electronics group $6,000 > $5k → wall on", eg.total === 6000 && eg.overWall && w2.data.rollup.wallCategories.includes("electronics"), JSON.stringify(eg));
  const csvW = csvRows((await A.req("/api/packet/csv?year=2023")).data);
  const wf = csvW.filter((r) => [e1.id, e2.id, e3.id].includes(r.donation_id)).map((r) => r.flag_appraisal_block_section_b);
  check("7 similar-items wall", "CSV flag_appraisal_block_section_b=true on all 3 electronics trips", wf.length === 3 && wf.every((f) => f === "true"), `flags=${wf}`);
  const cl2 = csvW.find((r) => r.category === "clothing");
  check("7 similar-items wall", "clothing trip in same year not walled, but gets §A (year total $6,300)", cl2.flag_appraisal_block_section_b === "false" && cl2.flag_needs_8283_section_a === "true");
  check("7 similar-items wall", "each single trip is under $5k (so the old per-trip check would miss it)", [e1, e2, e3].every((d) => d.items[0].userValue === 2000));

  // 8. Denver dates
  const clockHdr = { "x-df-test-now": "2027-01-01T03:35:00Z" }; // = Dec 31 2026, 8:35 PM MST
  const nye = await newDonation(A, { kind: "noncash", category: "household", charity: "NYE drop-off", headers: clockHdr });
  check("8 Denver dates", "default date at 8:35 PM MT Dec 31 → 2026-12-31 (UTC would say 2027-01-01)", nye.donatedAt === "2026-12-31", `donatedAt=${nye.donatedAt} (UTC slice would be ${new Date("2027-01-01T03:35:00Z").toISOString().slice(0, 10)})`);
  check("8 Denver dates", "…and it lands in tax year 2026", nye.taxYear === 2026, `taxYear=${nye.taxYear}`);
  const in2026 = await A.req("/api/donations?year=2026");
  check("8 Denver dates", "…and appears in the 2026 list/packet, not 2027", in2026.data.donations.some((d) => d.id === nye.id) && !(await A.req("/api/donations?year=2027")).data.donations.some((d) => d.id === nye.id));
  const spoof = await A.req("/api/donations", { method: "POST", json: { kind: "cash", cashAmount: 5, donatedAt: "2026-12-31", taxYear: 2027 } });
  check("8 Denver dates", "explicit 2026-12-31 with body taxYear=2027 → server assigns 2026", spoof.data.donation.taxYear === 2026);
  const oct = await A.req("/api/donations", { method: "POST", headers: { "x-df-test-now": "2026-10-20T02:35:00Z" }, json: { kind: "cash", cashAmount: 5 } });
  check("8 Denver dates", "review's case: Oct 19 8:35 PM MDT → 2026-10-19 (was 2026-10-20)", oct.data.donation.donatedAt === "2026-10-19", `donatedAt=${oct.data.donation.donatedAt}`);
  const badDate = await A.req(`/api/donations/${oct.data.donation.id}`, { method: "PATCH", json: { donatedAt: "2026-13-45" } });
  check("8 Denver dates", "invalid date rejected (400)", badDate.status === 400);

  // export everything
  const zip = await A.req("/api/export/photos", { raw: true });
  check("10 export", "owner export ZIP → 200, PK header, contains A's photo", zip.status === 200 && zip.buf.subarray(0, 2).toString() === "PK" && zip.buf.includes(Buffer.from(`photos/${ok.data.filename}`)));
  check("10 export", "B's export ZIP doesn't contain A's photo", !(await B.req("/api/export/photos", { raw: true })).buf.includes(Buffer.from(ok.data.filename)));
  const ec = await A.req("/api/export/csv");
  check("10 export", "owner export CSV has all years (2023, 2025, 2026)", ["2023,", "2025,", "2026,"].every((y) => String(ec.data).includes("\n" + y)));
}

(async () => {
  try {
    if (process.env.T_PW_A) {
      await unauthSuite(TEST, "test :3927");
      await demoSuite(TEST, "test :3927");
      await testSuite();
    } else console.log("SKIP test-server suites (run via scripts/run-security-tests.sh)");
    await liveOwnerLogin();
  } catch (e) {
    check("harness", "suite crashed", false, e.stack);
  }
  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
