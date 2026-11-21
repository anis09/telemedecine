Object.assign(process.env, { NODE_ENV: "production" });

void import("../server").catch((error) => {
  console.error("Failed to start RDV Santé:", error);
  process.exitCode = 1;
});
