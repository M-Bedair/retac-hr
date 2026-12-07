import { test, expect } from "@playwright/test";
test("Arabic sign-in, persistent English, mobile overflow and password visibility", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByLabel("البريد الإلكتروني")).toHaveAttribute(
    "type",
    "email",
  );
  await page.getByRole("button", { name: "English" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page
    .getByRole("button", { name: "Toggle password visibility" })
    .click();
  await expect(page.locator("[name=password]")).toHaveAttribute("type", "text");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
test("Supabase client session, dashboard, navigation, Excel download and sign-out", async ({
  page,
}) => {
  const uid = "10000000-0000-4000-8000-000000000001";
  const user = {
    id: uid,
    aud: "authenticated",
    role: "authenticated",
    email: "qa@example.test",
    app_metadata: {},
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  const token = [
    "eyJhbGciOiJIUzI1NiJ9",
    Buffer.from(
      JSON.stringify({ sub: uid, exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString("base64url"),
    "test",
  ].join(".");
  await page.route("**/auth/v1/**", (route) =>
    route.fulfill({
      json: route.request().url().includes("logout")
        ? {}
        : {
            user,
            token_type: "bearer",
            access_token: token,
            refresh_token: "local-test",
            expires_in: 3600,
          },
    }),
  );
  await page.route("**/rest/v1/**", (route) => {
    const table = new URL(route.request().url()).pathname.split("/").pop();
    return route.fulfill({
      json:
        table === "user_profiles"
          ? [{ id: uid, role: "ADMIN", enabled: true }]
          : table === "employees"
            ? [
                {
                  id: uid,
                  user_id: uid,
                  employee_code: "QA01",
                  name_en: "QA Employee",
                  name_ar: "موظف اختبار",
                  status: "active",
                },
              ]
            : [],
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "English" }).click();
  await page.getByLabel("Email address").fill(user.email);
  await page.locator("[name=password]").fill("Test-only-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  if (await page.locator(".app.fold").count())
    await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page
    .locator("nav")
    .getByRole("button", { name: "Employees", exact: true })
    .click();
  await expect(page.getByText("QA Employee", { exact: true })).toBeVisible();
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Excel", exact: true }).click();
  expect((await dl).suggestedFilename()).toBe("employees.xlsx");
  if (await page.locator(".app.fold").count())
    await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
});
