import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(pathToFileURL("106-Play.html").href);
    await page.locator("#learn").click();
    await page.locator('[data-tile="84"]').click();
    await page.locator("#declare").click();
    await page.getByText("Play a full hand").click();
    await page.locator("#meld").click();
    await page.locator(".rackTile").first().click();
    await page.locator("#discard").click();
    assert.equal(await page.locator(".rackTile").count(), 14);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
