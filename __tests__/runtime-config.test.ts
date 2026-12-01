import { describe, expect, it } from "vitest";
import { validateRuntimeConfig } from "@/lib/runtime-config";

describe("production runtime configuration", () => {
  it("rejects missing required production settings without printing values", () => {
    expect(() => validateRuntimeConfig({
      NODE_ENV: "production",
      MONGODB_URI: "",
      JWT_ACCESS_SECRET: "",
      JWT_REFRESH_SECRET: "",
      APP_URL: "",
    })).toThrow(/MONGODB_URI|required in production/);
  });

  it("accepts a complete production configuration", () => {
    expect(() => validateRuntimeConfig({
      NODE_ENV: "production",
      MONGODB_URI: "mongodb://example/rdv",
      JWT_ACCESS_SECRET: "random-access-value",
      JWT_REFRESH_SECRET: "random-refresh-value",
      APP_URL: "https://example.test",
    })).not.toThrow();
  });
});
