type RuntimeConfigIssue = {
  variable: string;
  message: string;
};

export function validateRuntimeConfig(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== "production") return;

  const issues: RuntimeConfigIssue[] = [];
  const required = ["MONGODB_URI", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET", "APP_URL"];

  for (const variable of required) {
    if (!env[variable]?.trim()) {
      issues.push({ variable, message: "is required in production" });
    }
  }

  if (env.JWT_ACCESS_SECRET === "dev-access-secret-change-me" ||
      env.JWT_REFRESH_SECRET === "dev-refresh-secret-change-me") {
    issues.push({ variable: "JWT_*_SECRET", message: "must not use the development default" });
  }

  if (issues.length > 0) {
    throw new Error(
      `Invalid production configuration: ${issues
        .map((issue) => `${issue.variable} ${issue.message}`)
        .join("; ")}`,
    );
  }
}
