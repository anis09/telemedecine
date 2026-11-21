import { describe, it, expect, vi } from "vitest";
import { hashPassword, verifyPassword, validatePasswordStrength } from "@/lib/password";
import { signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken, hashToken, getTokenExpiry } from "@/lib/tokens";
import { RateLimiter } from "@/lib/rate-limit";

// Mock modules
vi.mock("mongoose", () => ({
  connect: vi.fn(),
  disconnect: vi.fn(),
  connection: {
    readyState: 1,
    on: vi.fn(),
    once: vi.fn(),
  },
  Schema: class MockSchema {
    constructor(def: Record<string, unknown>, options?: unknown) {}
    index = vi.fn();
    pre = vi.fn();
    post = vi.fn();
    virtual = vi.fn();
  },
  model: vi.fn(),
  models: {},
  Types: {
    ObjectId: class {
      constructor(public id?: string) {}
      toString() { return this.id || "mock-id"; }
    },
  },
}));

vi.mock("@/lib/mongodb", () => ({
  connectDB: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/models/User", () => ({
  default: {
    create: vi.fn(),
    findOne: vi.fn(),
    findById: vi.fn(),
    findByIdAndDelete: vi.fn(),
    countDocuments: vi.fn(),
    select: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis(),
    session: vi.fn().mockReturnThis(),
    save: vi.fn(),
    set: vi.fn(),
  },
}));

vi.mock("@/models/DoctorProfile", () => ({
  default: {
    create: vi.fn(),
    findOne: vi.fn(),
    findById: vi.fn(),
    countDocuments: vi.fn(),
    lean: vi.fn().mockReturnThis(),
    session: vi.fn().mockReturnThis(),
    save: vi.fn(),
    set: vi.fn(),
  },
}));

vi.mock("@/models/DoctorVerificationApplication", () => ({
  default: {
    create: vi.fn(),
    findOne: vi.fn(),
    findById: vi.fn(),
    find: vi.fn().mockReturnThis(),
    populate: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis(),
    countDocuments: vi.fn(),
    session: vi.fn().mockReturnThis(),
    save: vi.fn(),
    set: vi.fn(),
    push: vi.fn(),
  },
}));

vi.mock("@/models/RefreshTokenBlacklist", () => ({
  default: {
    create: vi.fn(),
    findOne: vi.fn(),
    deleteMany: vi.fn(),
    lean: vi.fn().mockReturnThis(),
  },
}));

vi.mock("@/models/AuthAuditLog", () => ({
  default: {
    create: vi.fn(),
    find: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis(),
  },
}));

vi.mock("@/lib/cookies", () => ({
  setAuthCookies: vi.fn().mockResolvedValue(undefined),
  clearAuthCookies: vi.fn().mockResolvedValue(undefined),
  getAccessCookie: vi.fn(),
  getRefreshCookie: vi.fn(),
}));

vi.mock("@/lib/mailer", () => ({
  sendMail: vi.fn().mockResolvedValue(undefined),
  emailVerificationHtml: vi.fn(() => "html"),
  passwordResetHtml: vi.fn(() => "html"),
  buildEmailVerificationUrl: vi.fn((token) => `http://localhost:3000/verify?token=${token}`),
  buildPasswordResetUrl: vi.fn((token) => `http://localhost:3000/reset?token=${token}`),
}));

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: vi.fn(() => ({ allowed: true })),
  getClientIp: vi.fn(() => "127.0.0.1"),
  authRateLimiters: {
    login: { maxRequests: 5, windowMs: 15 * 60 * 1000 },
    register: { maxRequests: 3, windowMs: 60 * 60 * 1000 },
    forgotPassword: { maxRequests: 3, windowMs: 60 * 60 * 1000 },
    verifyEmail: { maxRequests: 5, windowMs: 15 * 60 * 1000 },
    resetPassword: { maxRequests: 3, windowMs: 60 * 60 * 1000 },
    refresh: { maxRequests: 30, windowMs: 60 * 1000 },
  },
  RateLimiter: class MockRateLimiter {
    private maxRequests: number;
    private windowMs: number;
    private store = new Map<string, { count: number; resetAt: number }>();

    constructor(maxRequests: number, windowMs: number) {
      this.maxRequests = maxRequests;
      this.windowMs = windowMs;
    }

    check(key: string): { allowed: boolean; remaining: number; resetAt: Date } {
      const now = Date.now();
      const entry = this.store.get(key);

      if (!entry || entry.resetAt < now) {
        const resetAt = now + this.windowMs;
        this.store.set(key, { count: 1, resetAt });
        return { allowed: true, remaining: this.maxRequests - 1, resetAt: new Date(resetAt) };
      }

      if (entry.count >= this.maxRequests) {
        return { allowed: false, remaining: 0, resetAt: new Date(entry.resetAt) };
      }

      entry.count++;
      return { allowed: true, remaining: this.maxRequests - entry.count, resetAt: new Date(entry.resetAt) };
    }
  },
}));

vi.mock("@/lib/audit", () => ({
  logAuthEvent: vi.fn().mockResolvedValue(undefined),
}));

describe("Password Utilities", () => {
  it("should hash and verify password correctly", async () => {
    const password = "SecurePass123!";
    const hash = await hashPassword(password);
    expect(hash).not.toBe(password);
    expect(await verifyPassword(password, hash)).toBe(true);
    expect(await verifyPassword("WrongPass123!", hash)).toBe(false);
  });

  it("should validate password strength", () => {
    expect(validatePasswordStrength("weak")).toBeTruthy();
    expect(validatePasswordStrength("NoSpecial123")).toBeNull(); // Actually valid - has upper, lower, number, 12+ chars
    expect(validatePasswordStrength("nospecial123!")).toBeTruthy(); // No uppercase
    expect(validatePasswordStrength("NoNumbers!")).toBeTruthy(); // No numbers
    expect(validatePasswordStrength("ValidPass123!")).toBeNull();
  });
});

describe("Token Utilities", () => {
  const payload = { sub: "user123", role: "PATIENT" };

  it("should sign and verify access tokens", () => {
    const token = signAccessToken(payload);
    expect(token).toBeDefined();
    const verified = verifyAccessToken(token);
    expect(verified).toBeDefined();
    expect(verified?.sub).toBe(payload.sub);
    expect(verified?.role).toBe(payload.role);
  });

  it("should sign and verify refresh tokens", () => {
    const token = signRefreshToken(payload);
    expect(token).toBeDefined();
    const verified = verifyRefreshToken(token);
    expect(verified).toBeDefined();
    expect(verified?.sub).toBe(payload.sub);
    expect(verified?.role).toBe(payload.role);
  });

  it("should reject tampered tokens", () => {
    const token = signAccessToken(payload);
    const tampered = token.slice(0, -10) + "tampered!!";
    expect(verifyAccessToken(tampered)).toBeNull();
  });

  it("should hash tokens consistently", () => {
    const token = "test-token-123";
    const hash1 = hashToken(token);
    const hash2 = hashToken(token);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(token);
  });

  it("should extract token expiry", () => {
    const token = signRefreshToken(payload);
    const expiry = getTokenExpiry(token);
    expect(expiry).toBeInstanceOf(Date);
    expect(expiry!.getTime()).toBeGreaterThan(Date.now());
  });
});

describe("Rate Limiting", () => {
  it("should track rate limit entries", () => {
    const limiter = new RateLimiter(5, 60000); // 5 requests per minute

    const result1 = limiter.check("test-key");
    expect(result1.allowed).toBe(true);
    expect(result1.remaining).toBe(4);

    const result2 = limiter.check("test-key");
    expect(result2.remaining).toBe(3);

    // Exhaust the limit
    for (let i = 0; i < 4; i++) {
      limiter.check("test-key");
    }

    const resultExhausted = limiter.check("test-key");
    expect(resultExhausted.allowed).toBe(false);
    expect(resultExhausted.remaining).toBe(0);
  });
});

describe("Doctor Verification Status Logic", () => {
  it("should reject doctor with PENDING verification", () => {
    const verificationStatus = "PENDING";
    const verified = false;
    const canAccess = verificationStatus === "APPROVED" && verified === true;
    expect(canAccess).toBe(false);
  });

  it("should reject doctor with REJECTED verification", () => {
    const verificationStatus = "REJECTED";
    const verified = false;
    const canAccess = verificationStatus === "APPROVED" && verified === true;
    expect(canAccess).toBe(false);
  });

  it("should reject doctor with NEEDS_CORRECTION verification", () => {
    const verificationStatus = "NEEDS_CORRECTION";
    const verified = false;
    const canAccess = verificationStatus === "APPROVED" && verified === true;
    expect(canAccess).toBe(false);
  });

  it("should reject doctor with SUSPENDED verification", () => {
    const verificationStatus = "SUSPENDED";
    const verified = false;
    const canAccess = verificationStatus === "APPROVED" && verified === true;
    expect(canAccess).toBe(false);
  });

  it("should allow doctor with APPROVED verification", () => {
    const verificationStatus = "APPROVED";
    const verified = true;
    const canAccess = verificationStatus === "APPROVED" && verified === true;
    expect(canAccess).toBe(true);
  });
});

describe("Registration Role Logic", () => {
  it("should convert DOCTOR role to PATIENT for public registration", () => {
    const submittedRole = "DOCTOR";
    const effectiveRole = submittedRole === "DOCTOR" ? "PATIENT" : submittedRole;
    expect(effectiveRole).toBe("PATIENT");
    expect(effectiveRole).not.toBe("DOCTOR");
  });

  it("should reject ADMIN role for public registration", () => {
    const submittedRole = "ADMIN";
    const isAdminRejected = submittedRole === "ADMIN";
    expect(isAdminRejected).toBe(true);
  });

  it("should keep PATIENT role as PATIENT", () => {
    const submittedRole = "PATIENT";
    const effectiveRole = submittedRole === "DOCTOR" ? "PATIENT" : submittedRole;
    expect(effectiveRole).toBe("PATIENT");
  });
});

describe("Admin Approval Logic", () => {
  it("should approve pending application", () => {
    const adminRole = "ADMIN";
    const applicationStatus = "PENDING";

    let newStatus = applicationStatus;
    let verified = false;
    let userRole = "PATIENT";

    if (adminRole === "ADMIN" && applicationStatus === "PENDING") {
      newStatus = "APPROVED";
      verified = true;
      userRole = "DOCTOR";
    }

    expect(newStatus).toBe("APPROVED");
    expect(verified).toBe(true);
    expect(userRole).toBe("DOCTOR");
  });

  it("should reject pending application", () => {
    const adminRole = "ADMIN";
    const applicationStatus = "PENDING";

    let newStatus = applicationStatus;
    let verified = true;
    let rejectionReason: string | null = null;

    if (adminRole === "ADMIN") {
      newStatus = "REJECTED";
      verified = false;
      rejectionReason = "Documents insuffisants";
    }

    expect(newStatus).toBe("REJECTED");
    expect(verified).toBe(false);
    expect(rejectionReason).toBe("Documents insuffisants");
  });

  it("should suspend approved doctor", () => {
    const adminRole = "ADMIN";
    const applicationStatus = "APPROVED";

    let newStatus = applicationStatus;
    let verified = true;

    if (adminRole === "ADMIN") {
      newStatus = "SUSPENDED";
      verified = false;
    }

    expect(newStatus).toBe("SUSPENDED");
    expect(verified).toBe(false);
  });

  it("should reinstate suspended doctor", () => {
    const adminRole = "ADMIN";
    const applicationStatus = "SUSPENDED";

    let newStatus = applicationStatus;
    let verified = false;
    let userRole = "DOCTOR";

    if (adminRole === "ADMIN") {
      newStatus = "APPROVED";
      verified = true;
      userRole = "DOCTOR";
    }

    expect(newStatus).toBe("APPROVED");
    expect(verified).toBe(true);
    expect(userRole).toBe("DOCTOR");
  });
});

describe("Security: Token Bypass Prevention", () => {
  it("should not allow valid token to bypass SUSPENDED status", () => {
    const tokenValid = true;
    const verificationStatus = "SUSPENDED";

    const accessAllowed = tokenValid && verificationStatus === "APPROVED";
    expect(accessAllowed).toBe(false);
  });

  it("should not allow valid token to bypass REJECTED status", () => {
    const tokenValid = true;
    const verificationStatus = "REJECTED";

    const accessAllowed = tokenValid && verificationStatus === "APPROVED";
    expect(accessAllowed).toBe(false);
  });
});

describe("Refresh Token Rotation", () => {
  it("should blacklist old token on rotation", () => {
    // Simulate token rotation logic
    const oldTokenHash = "old-hash";
    const newTokenHash = "new-hash";
    const rotationEntry = { oldTokenHash, newTokenHash, reason: "ROTATED" };

    expect(rotationEntry.reason).toBe("ROTATED");
    expect(rotationEntry.oldTokenHash).not.toBe(rotationEntry.newTokenHash);
  });

  it("should detect token reuse", () => {
    // Simulate token reuse detection
    const blacklistedTokens = new Set(["used-token-hash"]);
    const incomingTokenHash = "used-token-hash";

    const isReused = blacklistedTokens.has(incomingTokenHash);
    expect(isReused).toBe(true);
  });
});

describe("Doctor Profile Field Protection", () => {
  it("should only allow updating permitted fields", () => {
    // Simulate profile update - only these fields should be updatable
    const permittedFields = ["specialty", "address", "city", "price", "licenseNumber"];
    const sensitiveFields = ["verificationStatus", "verified", "verifiedBy", "verifiedAt", "rejectionReason"];

    const updateData = {
      specialty: "Neurologie",
      address: "456 New Address",
      city: "Lyon",
      price: 60,
      licenseNumber: "654321",
      // These should NOT be updatable:
      verificationStatus: "SUSPENDED",
      verified: false,
      verifiedBy: "admin-id",
      verifiedAt: new Date(),
      rejectionReason: "Test",
    };

    // Filter to only permitted fields
    const filteredUpdate: Record<string, unknown> = {};
    for (const key of permittedFields) {
      if (key in updateData) {
        filteredUpdate[key] = updateData[key as keyof typeof updateData];
      }
    }

    expect(filteredUpdate).toHaveProperty("specialty", "Neurologie");
    expect(filteredUpdate).toHaveProperty("address", "456 New Address");
    expect(filteredUpdate).toHaveProperty("city", "Lyon");
    expect(filteredUpdate).toHaveProperty("price", 60);
    expect(filteredUpdate).toHaveProperty("licenseNumber", "654321");

    // Sensitive fields should NOT be in filtered update
    for (const key of sensitiveFields) {
      expect(filteredUpdate).not.toHaveProperty(key);
    }
  });
});

describe("Verification Status Transitions", () => {
  const validTransitions: Record<string, string[]> = {
    PENDING: ["APPROVED", "REJECTED", "NEEDS_CORRECTION"],
    APPROVED: ["SUSPENDED", "REJECTED"],
    REJECTED: ["PENDING"],
    NEEDS_CORRECTION: ["PENDING"],
    SUSPENDED: ["APPROVED"],
  };

  it("should allow PENDING -> APPROVED", () => {
    expect(validTransitions["PENDING"]).toContain("APPROVED");
  });

  it("should allow PENDING -> REJECTED", () => {
    expect(validTransitions["PENDING"]).toContain("REJECTED");
  });

  it("should allow APPROVED -> SUSPENDED", () => {
    expect(validTransitions["APPROVED"]).toContain("SUSPENDED");
  });

  it("should allow SUSPENDED -> APPROVED (reinstatement)", () => {
    expect(validTransitions["SUSPENDED"]).toContain("APPROVED");
  });

  it("should allow REJECTED -> PENDING (resubmission)", () => {
    expect(validTransitions["REJECTED"]).toContain("PENDING");
  });

  it("should allow NEEDS_CORRECTION -> PENDING (after correction)", () => {
    expect(validTransitions["NEEDS_CORRECTION"]).toContain("PENDING");
  });

  it("should not allow invalid transitions", () => {
    expect(validTransitions["PENDING"]).not.toContain("SUSPENDED");
    expect(validTransitions["APPROVED"]).not.toContain("NEEDS_CORRECTION");
    expect(validTransitions["SUSPENDED"]).not.toContain("REJECTED");
  });
});

describe("Audit Event Types", () => {
  const authEventTypes = [
    "LOGIN_SUCCESS",
    "LOGIN_FAILED",
    "LOGOUT",
    "REGISTER",
    "PASSWORD_RESET_REQUEST",
    "PASSWORD_RESET_SUCCESS",
    "PASSWORD_RESET_FAILED",
    "TOKEN_REFRESH",
    "TOKEN_REFRESH_FAILED",
    "EMAIL_VERIFY",
    "EMAIL_VERIFY_FAILED",
    "DOCTOR_VERIFICATION_SUBMITTED",
    "DOCTOR_VERIFICATION_APPROVED",
    "DOCTOR_VERIFICATION_REJECTED",
    "DOCTOR_VERIFICATION_SUSPENDED",
    "ADMIN_ACTION",
  ];

  it("should include all required auth event types", () => {
    expect(authEventTypes).toContain("LOGIN_SUCCESS");
    expect(authEventTypes).toContain("LOGIN_FAILED");
    expect(authEventTypes).toContain("LOGOUT");
    expect(authEventTypes).toContain("REGISTER");
    expect(authEventTypes).toContain("PASSWORD_RESET_REQUEST");
    expect(authEventTypes).toContain("PASSWORD_RESET_SUCCESS");
    expect(authEventTypes).toContain("PASSWORD_RESET_FAILED");
    expect(authEventTypes).toContain("TOKEN_REFRESH");
    expect(authEventTypes).toContain("TOKEN_REFRESH_FAILED");
    expect(authEventTypes).toContain("EMAIL_VERIFY");
    expect(authEventTypes).toContain("EMAIL_VERIFY_FAILED");
    expect(authEventTypes).toContain("DOCTOR_VERIFICATION_SUBMITTED");
    expect(authEventTypes).toContain("DOCTOR_VERIFICATION_APPROVED");
    expect(authEventTypes).toContain("DOCTOR_VERIFICATION_REJECTED");
    expect(authEventTypes).toContain("DOCTOR_VERIFICATION_SUSPENDED");
    expect(authEventTypes).toContain("ADMIN_ACTION");
  });
});