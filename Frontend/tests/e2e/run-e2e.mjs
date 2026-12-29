import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { chromium } from "playwright-core";
import { createServer as createViteServer } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, "../..");
const BACKEND_ROOT = path.resolve(FRONTEND_ROOT, "../Backend");
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const loadEnvFile = (envPath) => {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
};

const assert = (cond, msg) => {
  if (!cond) throw new Error(`E2E Assertion Failed: ${msg}`);
};

async function runE2E() {
  // Populate Backend .env cleanly before importing Backend app
  loadEnvFile(path.join(BACKEND_ROOT, ".env"));
  process.env.CORS_ORIGIN = "*";
  process.env.DISABLE_RATE_LIMIT = "true";

  const { app } = await import(pathToFileURL(path.join(BACKEND_ROOT, "src/app.js")).href);
  const { initSocket } = await import(pathToFileURL(path.join(BACKEND_ROOT, "src/config/socket.config.js")).href);
  const prismaMod = await import(pathToFileURL(path.join(BACKEND_ROOT, "src/config/prisma.config.js")).href);
  const prisma = prismaMod.default;

  // 1. Start ephemeral Backend HTTP + Socket server
  const beServer = http.createServer(app);
  const io = initSocket(beServer);
  await new Promise((resolve) => beServer.listen(0, "127.0.0.1", resolve));
  const bePort = beServer.address().port;
  const apiUrl = `http://127.0.0.1:${bePort}/api/v1`;
  const socketUrl = `http://127.0.0.1:${bePort}`;

  // 2. Start ephemeral Vite Frontend dev server pointing at the ephemeral Backend
  const viteServer = await createViteServer({
    root: FRONTEND_ROOT,
    configFile: path.join(FRONTEND_ROOT, "vite.config.js"),
    server: {
      host: "127.0.0.1",
      port: 5199,
      strictPort: false,
    },
    define: {
      "import.meta.env.VITE_API_BASE_URL": JSON.stringify(apiUrl),
      "import.meta.env.VITE_SOCKET_URL": JSON.stringify(socketUrl),
    },
  });
  await viteServer.listen();
  const feAddress = viteServer.httpServer.address();
  const FE_URL = `http://127.0.0.1:${feAddress.port}`;

  console.log(`\n[E2E] Backend  : ${socketUrl}`);
  console.log(`[E2E] Frontend : ${FE_URL}\n`);

  let browser;
  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];

  try {
    browser = await chromium.launch({
      executablePath: EDGE_PATH,
      headless: true,
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", (res) => {
      const url = res.url();
      if (url.startsWith(socketUrl) && res.status() >= 400) {
        httpErrors.push(`${res.status()} ${url}`);
      }
    });

    const signOutViaMenu = async () => {
      const profileBtn = page.locator("header button", { hasText: /@|Rafiqul|Nadia|Rezaul|Sajidul|Farhana|Mahmudul|Tariqul|PATIENT|STAFF|DOCTOR|ADMIN/i }).first();
      await profileBtn.click();
      await page.getByRole("button", { name: /Sign Out/i }).click();
      await page.waitForURL(`${FE_URL}/`);
      assert(page.url() === `${FE_URL}/`, `Expected logout to land on homepage /, got ${page.url()}`);
      await page.goto(`${FE_URL}/login`, { waitUntil: "domcontentloaded" });
    };

    // ------------------------------------------------------------
    // FLOW 1: Landing Page + Auth Redirect + Back-to-Home Navigation
    // ------------------------------------------------------------
    console.log("[E2E 1] Testing Landing page, grouped schedules, diagnostics directory, and Login Back-to-Home...");
    await page.goto(`${FE_URL}/`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: /Verified Specialists/i }).waitFor();
    await page.getByText(/Dr\. Farhana Rahman/i).waitFor();
    // Schedule grouping should show Sun, Mon, Tue, Wed, Thu, Sat on one compact line
    const groupedShiftVisible = await page.getByText(/Sun, Mon, Tue, Wed, Thu, Sat/i).first().isVisible();
    assert(groupedShiftVisible, "Landing should display grouped weekday schedules");

    // Public Diagnostic Test Directory loads cleanly from /diagnostics/tests
    await page.getByRole("heading", { name: /Diagnostic Test Directory/i }).waitFor();
    await page.getByText(/Complete Blood Count/i).first().waitFor();

    // Homepage should be patient/hospital/doctor focused (no internal staff/admin role cards or demo CTA)
    const bodyText = await page.locator("body").innerText();
    assert(!/HQ Administration|Branch Staff Desks|Evaluator Demo/i.test(bodyText), "Landing page should not expose internal role/demo promo text");

    // Verify no desktop horizontal overflow on Landing
    const landingDesktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    assert(!landingDesktopOverflow, "Landing desktop viewport had horizontal overflow");

    if (process.env.E2E_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.E2E_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(process.env.E2E_SCREENSHOT_DIR, "landing-desktop.png"),
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      const landingMobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      assert(!landingMobileOverflow, "Landing 390px mobile viewport had horizontal overflow");
      await page.screenshot({
        path: path.join(process.env.E2E_SCREENSHOT_DIR, "landing-mobile.png"),
        fullPage: false,
      });
      await page.setViewportSize({ width: 1440, height: 900 });
    }

    // Unauthenticated protected route redirects cleanly to /login
    await page.goto(`${FE_URL}/patient/dashboard`, { waitUntil: "domcontentloaded" });
    await page.waitForURL("**/login");
    assert(page.url().includes("/login"), "Protected route should redirect to /login");

    // Clicking Back to Home from /login goes to / without redirect trap
    await page.getByRole("link", { name: /Back to Home/i }).click();
    await page.waitForURL(`${FE_URL}/`);
    assert(page.url() === `${FE_URL}/`, "Back to Home must land cleanly on /");

    // Onboarding email deep link prefills email and displays setup banner
    await page.goto(`${FE_URL}/login?email=doctor.farhana%40medicore.com&onboarding=1`, { waitUntil: "domcontentloaded" });
    await page.getByText(/Account Onboarding:/i).waitFor();
    const prefilledLoginVal = await page.locator("#login-identifier").inputValue();
    assert(prefilledLoginVal === "doctor.farhana@medicore.com", `Expected prefilled login email, got: ${prefilledLoginVal}`);

    // ------------------------------------------------------------
    // FLOW 2: Patient Portal (Demo Login, Grouped Directory, 5-Step Vault, Billing)
    // ------------------------------------------------------------
    console.log("[E2E 2] Testing Patient Portal (Rafiqul Alam)...");
    await page.goto(`${FE_URL}/login`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /Patient \(Global\)/i }).click();
    await page.waitForURL("**/patient/dashboard");
    await page.getByText(/Welcome, Rafiqul Alam/i).waitFor();

    // Sidebar must NOT contain Profile & Security; Topbar must NOT contain <- Back
    assert((await page.locator("aside").getByText(/Profile & Security/i).count()) === 0, "Sidebar must not have Profile & Security");
    assert((await page.locator("header").getByRole("button", { name: /^Back$/i }).count()) === 0, "Topbar must not have Back button");

    // Doctor Directory grouped schedules
    await page.locator("aside").getByRole("link", { name: /Find Doctors/i }).click();
    await page.waitForURL("**/patient/doctors");
    await page.getByText(/Sun, Mon, Tue, Wed, Thu, Sat/i).first().waitFor();

    // Reports Vault 5-step tracker + Printable Report Modal
    await page.locator("aside").getByRole("link", { name: /Lab Reports/i }).click();
    await page.waitForURL("**/patient/reports");
    await page.getByText("LAB-2026-0002").waitFor();
    await page.getByText("Pending Approval").first().waitFor();
    await page.getByRole("button", { name: /View \/ Print Report/i }).first().click();
    await page.getByText(/Clinically verified/i).waitFor();
    await page.getByRole("button", { name: /Close modal/i }).click();

    // Patient Billing Total Billed + Details modal
    await page.locator("aside").getByRole("link", { name: /My Billing/i }).click();
    await page.waitForURL("**/patient/billing");
    await page.getByText("Total Billed").waitFor();
    await page.getByText("INV-2026-0002").waitFor();
    await signOutViaMenu();

    // ------------------------------------------------------------
    // FLOW 3: Uttara Front Desk (Doctors Unpack, Patient Autocomplete, Billing 403 Guard, Slot Generator)
    // ------------------------------------------------------------
    console.log("[E2E 3] Testing Uttara Front Desk (Doctors, Patient Search, No-403 Counter Billing, Slot Generator)...");
    await page.getByRole("button", { name: /Staff \(Front Desk\)/i }).click();
    await page.waitForURL("**/staff/front-desk");
    await page.waitForFunction(() => {
      const sel = document.querySelector("select");
      return sel && !sel.innerText.includes("Loading branch doctors...");
    });

    // Doctor dropdown must NOT say "No scheduled doctors in branch"
    const branchDoctorText = await page.locator("select").first().innerText();
    assert(branchDoctorText.includes("Dr. Farhana Rahman"), `Expected Dr. Farhana in Uttara dropdown, got: ${branchDoctorText}`);
    assert(!branchDoctorText.includes("No scheduled doctors"), "Uttara Front Desk showed empty doctor dropdown");

    // Walk-In Booking + Patient Lookup autocomplete
    await page.getByRole("button", { name: /Walk-In Booking/i }).click();
    await page.getByPlaceholder(/Search patient by name/i).fill("Tasnim");
    await page.getByRole("button", { name: /Tasnim Tabassum/i }).click();
    const walkInCode = await page.locator('input[placeholder="e.g., MC-PT-1001"]').inputValue();
    assert(walkInCode === "MC-PT-1002", `Expected MC-PT-1002 from lookup, got ${walkInCode}`);
    await page.getByRole("button", { name: /Close modal/i }).click();

    // Front Desk -> Counter Billing (must NOT fire 403 /billing/summary AND must show INV-2026-0002)
    await page.locator("aside").getByRole("link", { name: /Counter Billing/i }).click();
    await page.waitForURL("**/staff/billing");
    await page.getByText("INV-2026-0002").waitFor();
    await page.getByRole("button", { name: /Create Invoice/i }).click();
    await page.getByText(/Unit Price \(৳ BDT\)/i).waitFor();
    await page.getByRole("button", { name: /Close modal/i }).click();

    // Slot Generator button visibility & grouped shifts
    await page.locator("aside").getByRole("link", { name: /Slot Generator/i }).click();
    await page.waitForURL("**/staff/slots");
    await page.getByText(/Active Recurring Shifts Here/i).waitFor();
    const genBtn = page.getByRole("button", { name: /Generate Slots/i });
    const genBox = await genBtn.boundingBox();
    assert(genBox && genBox.y + genBox.height <= 900, "Generate Slots button should sit comfortably inside desktop viewport");
    await signOutViaMenu();

    // ------------------------------------------------------------
    // FLOW 4: Uttara Finance (Summary Total Billed + Details Modal + Action Guards)
    // ------------------------------------------------------------
    console.log("[E2E 4] Testing Uttara Finance Billing Desk...");
    await page.getByRole("button", { name: /Staff \(Finance\)/i }).click();
    await page.waitForURL("**/staff/billing");
    await page.getByText("Total Billed").waitFor();
    await page.getByText("INV-2026-0002").waitFor();
    await page.getByRole("button", { name: /Details/i }).first().click();
    await page.getByText(/Invoice Details · INV-2026-0002/i).waitFor();
    await page.getByText(/TXN-2026-0002/i).waitFor();
    await page.getByRole("button", { name: /Close modal/i }).click();
    await signOutViaMenu();

    // ------------------------------------------------------------
    // FLOW 4B & 4C: Lab Pipeline & Doctor Report Approval Portals
    // ------------------------------------------------------------
    console.log("[E2E 4B] Testing Uttara Lab Pipeline...");
    await page.getByRole("button", { name: /Staff \(Lab\)/i }).click();
    await page.waitForURL("**/staff/lab");
    await page.getByText("LAB-2026-0003").waitFor();
    await signOutViaMenu();

    console.log("[E2E 4C] Testing Doctor / Pathologist Report Approvals...");
    await page.getByRole("button", { name: /Doctor \(Report Approver\)/i }).click();
    await page.waitForURL("**/doctor/queue");
    await page.getByText("Doctor Live Queue").waitFor();
    await page.locator("aside").getByRole("link", { name: /Report Approvals/i }).click();
    await page.waitForURL("**/doctor/approvals");
    await page.getByText("Diagnostic Report Approval Desk").waitFor();
    await page.getByText("LAB-2026-0002").waitFor();
    await signOutViaMenu();

    // ------------------------------------------------------------
    // FLOW 5: Admin Portal + Mobile Responsive Viewport Check
    // ------------------------------------------------------------
    console.log("[E2E 5] Testing HQ Admin (Account Access header, Audit Color Badges) + Mobile Viewport...");
    await page.getByRole("button", { name: /HQ Admin/i }).click();
    await page.waitForURL("**/admin/dashboard");
    await page.getByText("Enterprise Analytics Overview").waitFor();

    await page.locator("aside").getByRole("link", { name: /Users & Onboarding/i }).click();
    await page.waitForURL("**/admin/users");
    await page.getByText("Account Access").waitFor();

    await page.locator("aside").getByRole("link", { name: /Audit Logs/i }).click();
    await page.waitForURL("**/admin/audit-logs");
    await page.getByPlaceholder(/Action \(e\.g\., REFUND\)/i).fill("APPROVE");
    await page.getByText("APPROVE_AND_PUBLISH_REPORT").first().waitFor();

    // Mobile responsive overflow check (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    assert(!hasHorizontalOverflow, "Mobile 390px viewport had horizontal page overflow");
    await page.getByRole("button", { name: /Open navigation/i }).click();
    await page.getByRole("button", { name: /Close sidebar/i }).click();

    // Final Sign Out back to desktop verifies homepage redirect and cleared auth state
    await page.setViewportSize({ width: 1440, height: 900 });
    const adminProfileBtn = page.locator("header button", { hasText: /@|Tariqul|ADMIN/i }).first();
    await adminProfileBtn.click();
    await page.getByRole("button", { name: /Sign Out/i }).click();
    await page.waitForURL(`${FE_URL}/`);
    assert(page.url() === `${FE_URL}/`, `Expected final logout to stay on /, got ${page.url()}`);
    await page.waitForTimeout(200);
    assert(page.url() === `${FE_URL}/`, `URL bounced away from / after logout: ${page.url()}`);

    assert(consoleErrors.length === 0, `Console errors detected: ${consoleErrors.join(" | ")}`);
    assert(pageErrors.length === 0, `Page errors detected: ${pageErrors.join(" | ")}`);
    assert(httpErrors.length === 0, `HTTP >=400 API errors detected: ${httpErrors.join(" | ")}`);

    console.log("\n==========================================================");
    console.log("  E2E VERDICT: PASS (0 Console Errors, 0 Page Errors, 0 HTTP 4xx/5xx)");
    console.log("==========================================================\n");
  } finally {
    if (browser) await browser.close();
    await viteServer.close();
    await io.close();
    await new Promise((resolve) => beServer.close(resolve));
    await prisma.$disconnect();
  }
}

runE2E().catch((err) => {
  console.error("\n[E2E FAILED]", err);
  process.exit(1);
});
