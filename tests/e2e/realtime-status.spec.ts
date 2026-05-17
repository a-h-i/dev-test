import { test, expect, Browser } from "@playwright/test";
import { signIn } from "./helpers/auth";

test(
  "status update from admin propagates to member in real time",
  async ({ browser }: { browser: Browser }) => {
    const memberCtx  = await browser.newContext();
    const adminCtx   = await browser.newContext();
    const memberPage = await memberCtx.newPage();
    const adminPage  = await adminCtx.newPage();

    // Member submits a new request.
    await signIn(memberPage, "acmeMember");
    const title = `Realtime E2E ${Date.now()}`;
    await memberPage.getByRole("button", { name: /new request/i }).click();
    await memberPage.getByRole("button", { name: /bug report/i }).click();
    await memberPage.getByLabel("Title").fill(title);
    await memberPage.getByLabel("Description").fill("Realtime propagation test.");
    await memberPage.getByRole("button", { name: /submit request/i }).click();
    await expect(memberPage.getByText(title)).toBeVisible();

    // Confirm the card starts as "New" (PENDING).
    const memberCard = memberPage.locator("[data-request-id]", { hasText: title });
    await expect(memberCard.getByText("New")).toBeVisible();

    // Admin opens the dashboard and updates the request status.
    await signIn(adminPage, "superAdmin");
    await adminPage.goto("/admin");
    await adminPage.getByText(title).first().waitFor();

    const updateBtn = adminPage
      .getByRole("row", { name: new RegExp(title, "i") })
      .getByRole("button", { name: /update/i });
    await updateBtn.click();

    // shadcn's Select uses a Radix combobox — click trigger then option.
    await adminPage.getByRole("combobox").click();
    await adminPage.getByRole("option", { name: "In Progress" }).click();
    await adminPage.getByRole("button", { name: /save/i }).click();
    await expect(adminPage.getByText("Status updated")).toBeVisible();

    // Member's tab should update in place via Pusher — no reload needed.
    await expect(memberCard.getByText("In Progress")).toBeVisible({
      timeout: 15_000,
    });

    await memberCtx.close();
    await adminCtx.close();
  },
);
