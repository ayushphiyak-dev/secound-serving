// Run from qa after npm ci and npx playwright install chromium.
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = process.env.SECOND_SERVING_ROOT || fileURLToPath(new URL("../", import.meta.url));
const temp = await mkdtemp(join(tmpdir(), "second-serving-qa-"));
const server = spawn(process.env.PYTHON || "python", ["-B", "-u", "app.py", "--port", "0", "--db", join(temp,"qa.sqlite3")], {
  cwd: root, windowsHide: true, env: { ...process.env, GEMINI_API_KEY: "", HTTPS_ONLY: "" },
  stdio: ["ignore","ignore","pipe"]
});
const stopped = once(server, "exit");
let browser;

async function audit(page, name) {
  const { violations } = await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
  assert.deepEqual(violations.map(v => [v.id,v.nodes.map(n => n.target)]), [], name);
  console.log("Accessibility scan passed: " + name);
}

try {
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Local test server did not start")), 12000);
    server.on("error", error => { clearTimeout(timeout); reject(error); });
    server.once("exit", () => {clearTimeout(timeout); reject(new Error("Test server exited"));});
    server.stderr.on("data", data => {
      const address = data.toString().match(/http:\/\/127\.0\.0\.1:\d+/);
      if (address) { clearTimeout(timeout); resolve(address[0]); }
    });
  });
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
  const donorSession = await browser.newContext({viewport:{width:1280,height:800}});
  const collectorSession = await browser.newContext({viewport:{width:390,height:844}});
  const donor = await donorSession.newPage();
  const volunteer = await collectorSession.newPage();
  const errors = [];
  for (const page of [donor,volunteer]) page.on("pageerror", e => errors.push(e.message));
  await donor.goto(url);
  await expect(donor.getByText(/6 available pickups/)).toBeVisible();
  await donor.keyboard.press("Tab");
  await expect(donor.getByRole("link",{name:"Skip to content"})).toBeFocused();
  await audit(donor,"desktop board");

  await donor.getByRole("button",{name:"Post surplus food"}).click();
  await donor.getByRole("button",{name:"Use example"}).click();
  await donor.getByRole("button",{name:"Extract details"}).click();
  await expect(donor.getByText(/7 fields suggested/)).toBeVisible();
  await donor.getByText("Why these suggestions?").click();
  await expect(donor.getByText(/Closest training example/)).toContainText("Bakery");
  await donor.getByLabel("Food name",{exact:true}).fill("Cinnamon swirls for pickup");
  await donor.getByRole("button",{name:"Extract details"}).click();
  await expect(donor.getByText(/6 fields suggested/)).toBeVisible();
  await expect(donor.getByLabel("Food name",{exact:true})).toHaveValue("Cinnamon swirls for pickup");
  await audit(donor,"reviewed AI draft");
  await donor.getByRole("button",{name:"Publish listing"}).click();
  await expect(donor.getByText(/7 available pickups/)).toBeVisible();

  await volunteer.goto(url);
  await volunteer.getByRole("button",{name:"Bakery",exact:true}).click();
  await volunteer.getByLabel("Filter by neighbourhood").selectOption("Indiranagar");
  await expect(volunteer.getByText(/2 available pickups/)).toBeVisible();
  assert(await volunteer.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await audit(volunteer,"390px filtered board");
  const pickup = {name:"View pickup for Cinnamon swirls for pickup"};
  await volunteer.getByRole("button",pickup).click();
  await expect(volunteer.getByText("Revealed after reservation")).toBeVisible();
  await volunteer.getByRole("button",{name:"Reserve pickup"}).click();
  await volunteer.getByRole("link",{name:"My activity"}).click();
  await volunteer.getByRole("button",pickup).click();
  await expect(volunteer.getByText("the side counter",{exact:true})).toBeVisible();
  await expect(volunteer.locator(".demo-code")).toHaveCount(0);
  await audit(volunteer,"mobile handover form");
  await donor.getByRole("link",{name:"My activity"}).click();
  await expect(donor.getByText(/Your listing · Reserved/)).toBeVisible();
  await donor.getByRole("button",pickup).click();
  const code = await donor.locator(".demo-code").textContent();
  assert.match(code,/^\d{6}$/);
  await volunteer.getByLabel("6-digit code from the donor").fill(code);
  await volunteer.getByRole("button",{name:"Confirm collection"}).click();
  await expect(volunteer.getByText(/Collection confirmed/)).toBeVisible();
  await volunteer.getByRole("link",{name:"Impact"}).click();
  await expect(volunteer.locator(".metric").filter({hasText:"Portions collected"}).locator("strong")).toHaveText("18");
  await expect(volunteer.locator(".metric").filter({hasText:"Verified handovers"}).locator("strong")).toHaveText("1");
  await audit(volunteer,"community impact");
  assert.deepEqual(errors, []);
  console.log("Two independent sessions completed one verified 18-portion handover.");
} finally {
  if (browser) await browser.close();
  if (server.exitCode === null) server.kill();
  if (server.pid) await stopped;
  await rm(temp,{recursive:true,force:true});
}
