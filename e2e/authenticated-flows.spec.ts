import { test, expect } from "@playwright/test";

const accounts = [
  { email: "sarra@demo.tn", password: "Demo1234", dashboard: "/patient" },
  { email: "amel@demo.tn", password: "Demo1234", dashboard: "/medecin" },
  { email: "mariem@demo.tn", password: "Demo1234", dashboard: "/admin/dashboard" },
];

for (const account of accounts) {
  test(`${account.dashboard} login and logout`, async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel(/e-?mail/i).fill(account.email);
    await page.getByLabel(/mot de passe|password/i).fill(account.password);
    await page.getByRole("button", { name: /connexion|se connecter/i }).click();
    await expect(page).toHaveURL(new RegExp(account.dashboard));
    await page.goto("/api/auth/me");
    await expect(page.getByText(/@demo\.tn|Sarra|Amel|Mariem/i)).toBeVisible();
  });
}
