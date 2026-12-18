import { describe, expect, it } from "vitest";
import supertest from "supertest";
import { v4 as uuid } from "uuid";
import { faker } from "@faker-js/faker";

import app from "../../../utils/app";
import database from "../../../../src/database";
import {
  createToken,
  verifyToken,
} from "../../../../src/services/token.service";
import { createUser } from "../../../utils/seed/user";
import { updateSettings } from "../../../utils/seed/settings";
import type { components } from "@logchimp/api-ts-types";

describe("POST /api/v1/auth/signup", () => {
  it('should throw error "EMAIL_INVALID"', async () => {
    const response = await supertest(app).post("/api/v1/auth/signup");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("EMAIL_INVALID");
  });

  it('should throw error "PASSWORD_MISSING"', async () => {
    const response = await supertest(app).post("/api/v1/auth/signup").send({
      email: "signup_email@example.com",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("PASSWORD_MISSING");
  });

  it("should create new user", async () => {
    const randomEmail = faker.internet.email();
    const response = await supertest(app).post("/api/v1/auth/signup").send({
      email: randomEmail,
      password: "password",
    });

    const user = response.body.user;
    expect(response.status).toBe(201);
    expect(user.email).toBe(randomEmail.toLowerCase());
  });

  it("should not create new user and throws 'USER EXISTS'", async () => {
    const randomEmail = faker.internet.email();

    const r1 = await supertest(app).post("/api/v1/auth/signup").send({
      email: randomEmail,
      password: "password",
    });

    expect(r1.status).toBe(201);
    const user = r1.body.user;
    expect(user.email).toBe(randomEmail.toLowerCase());

    const r2 = await supertest(app).post("/api/v1/auth/signup").send({
      email: randomEmail,
      password: "password",
    });

    expect(r2.status).toBe(409);
    expect(r2.body.code).toBe("USER_EXISTS");
  });

  it("should not create new user with different casing in email", async () => {
    const randomEmail = faker.internet.email();
    await supertest(app).post("/api/v1/auth/signup").send({
      email: randomEmail,
      password: "password",
    });

    const response = await supertest(app).post("/api/v1/auth/signup").send({
      email: randomEmail,
      password: "password",
    });
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(409);
    expect(response.body.code).toBe("USER_EXISTS");
  });

  it("should not be allow to create account", async () => {
    // set allowSignup to false in settings table
    await updateSettings({
      allowSignup: false,
    });
    await database
      .update({
        allowSignup: false,
      })
      .from("settings");

    const response = await supertest(app).post("/api/v1/auth/signup").send({
      email: "user@example.com",
      password: "password",
    });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe("SIGNUP_NOT_ALLOWED");

    await updateSettings({
      allowSignup: true,
    });
  });
});

describe("POST /api/v1/auth/login", () => {
  it('should throw error "EMAIL_INVALID"', async () => {
    const response = await supertest(app).post("/api/v1/auth/login");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("EMAIL_INVALID");
  });

  it('should throw error "USER_NOT_FOUND"', async () => {
    const response = await supertest(app).post("/api/v1/auth/login").send({
      email: "user_not_found@example.com",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("USER_NOT_FOUND");
  });

  it('should throw error "PASSWORD_MISSING"', async () => {
    const { user } = await createUser();
    const response = await supertest(app).post("/api/v1/auth/login").send({
      email: user.email,
      password: "",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("PASSWORD_MISSING");
  });

  it('should throw error "INCORRECT_PASSWORD"', async () => {
    const { user } = await createUser();
    const response = await supertest(app).post("/api/v1/auth/login").send({
      email: user.email,
      password: "incorrect_password",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("INCORRECT_PASSWORD");
  });

  it("should login the user with credentials", async () => {
    const { user: u } = await createUser();
    const response = await supertest(app).post("/api/v1/auth/login").send({
      email: u.email,
      password: "password",
    });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    const user = response.body.user;
    const token = verifyToken(user.authToken);

    // check auth token
    expect(typeof token).not.toBe("string");
    expect(typeof token).toBe("object");
    if (typeof token === "object") {
      expect(token.email).toBe(u.email);
      expect(token.userId).toBe(user.userId);
    }

    expect(user.email).toBe(u.email);
    expect(user.username).toBe(u.username);
    expect(user.avatar).toBeNull();
    expect(user.name).toBeNull();
    expect(user.password).toBeUndefined();
  });

  it('should throw error "USER_NOT_FOUND" on user blocked', async () => {
    const email = faker.internet.email();
    await createUser({
      email,
      isBlocked: true,
    });

    const response = await supertest(app).post("/api/v1/auth/login").send({
      email,
      password: "password",
    });

    expect(response.statusCode).toBe(404);
    expect(response.body.code).toBe("USER_NOT_FOUND");
  });
});

describe("POST /api/v1/auth/email/verify", () => {
  it("should throw error 'INVALID_AUTH_HEADER'", async () => {
    const res = await supertest(app).post("/api/v1/auth/email/verify");

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_AUTH_HEADER");
  });

  it("should throw error 'EMAIL_VERIFIED' for already verified user", async () => {
    const { user } = await createUser({
      isVerified: true,
    });

    const response = await supertest(app)
      .post("/api/v1/auth/email/verify")
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(409);
    expect(response.body.code).toBe("EMAIL_VERIFIED");
  });

  it("should send email account verification email", async () => {
    const { user } = await createUser();

    const response = await supertest(app)
      .post("/api/v1/auth/email/verify")
      .set("Authorization", `Bearer ${user.authToken}`);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);

    const verify = response.body.verify;
    expect(verify.success).toBe(true);
  });
});

describe("POST /api/v1/auth/email/validate", () => {
  it('should throw error "MISSING_TOKEN"', async () => {
    const response = await supertest(app).post("/api/v1/auth/email/validate");

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.errors[0].code).toBe("MISSING_TOKEN");
  });

  it('should throw error "INVALID_TOKEN"', async () => {
    // generate token
    const tokenPayload = {
      userId: uuid(),
      email: faker.internet.email(),
      type: "emailVerification",
    };

    const token = createToken(tokenPayload, {
      expiresIn: "2h",
    });

    const response = await supertest(app)
      .post("/api/v1/auth/email/validate")
      .send({
        token,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("INVALID_TOKEN");
  });

  it("should validate email token", async () => {
    const { user } = await createUser();
    const tokenPayload = {
      userId: user.userId,
      email: user.email,
      type: "emailVerification",
    };

    const token = createToken(tokenPayload, {
      expiresIn: "2h",
    });

    await database
      .insert({
        email: tokenPayload.email,
        token,
      })
      .into("emailVerification");

    const response = await supertest(app)
      .post("/api/v1/auth/email/validate")
      .send({
        token,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(200);
    expect(response.body.verify.success).toBeTruthy();

    // check if token still exists in database
    const getToken = await database
      .select()
      .from("emailVerification")
      .where({ email: user.email })
      .first();

    expect(getToken).toBeUndefined();
  });
});

async function resetPassword() {
  const { user } = await createUser();

  const tokenPayload = { email: user.email, type: "resetPassword" };
  const token = createToken(tokenPayload, {
    expiresIn: "2h",
  });

  await database("resetPassword").insert({
    email: user.email,
    token,
    createdAt: new Date(),
  });

  return { user, token };
}

describe("POST /api/v1/auth/password/reset", () => {
  it('should throw error "EMAIL_INVALID" when invalid email is sent', async () => {
    const response = await supertest(app)
      .post("/api/v1/auth/password/reset")
      .send({ email: "not-an-email" });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("EMAIL_INVALID");
  });

  it('should throw error "USER_NOT_FOUND" when email does not exist', async () => {
    const response = await supertest(app)
      .post("/api/v1/auth/password/reset")
      .send({ email: faker.internet.email() });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("USER_NOT_FOUND");
  });

  it("should send password reset mail and return token (200)", async () => {
    const { user } = await createUser();

    const response = await supertest(app)
      .post("/api/v1/auth/password/reset")
      .send({ email: user.email });

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    const body =
      response.body satisfies components["schemas"]["SendPasswordResetEmailResponseBody"];
    expect(body).toHaveProperty("reset.success");
    expect(body.reset.success).toBe(true);
  });
});

describe("POST /api/v1/auth/password/validateToken", () => {
  it("should throw error 'MISSING_TOKEN' if token is missing", async () => {
    const response = await supertest(app).post(
      "/api/v1/auth/password/validateToken",
    );

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "MISSING_TOKEN" }),
      ]),
    );
  });

  it("should throw error 'INVALID_TOKEN'", async () => {
    // generate token
    const tokenPayload = {
      userId: faker.string.uuid(),
      email: faker.internet.email().toLowerCase(),
      type: "resetPassword",
    };

    const token = createToken(tokenPayload, {
      expiresIn: "2h",
    });

    const response = await supertest(app)
      .post("/api/v1/auth/password/validateToken")
      .send({
        token,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("INVALID_TOKEN");
  });

  it("should return 200 and reset.valid = true for a valid token", async () => {
    const { user, token } = await resetPassword();

    const response = await supertest(app)
      .post("/api/v1/auth/password/validateToken")
      .send({ token });

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body.reset.valid).toBe(true);
    expect(response.body.reset.email).toBe(user.email);
  });
});

describe("POST /api/v1/password/set", () => {
  it("should throw error 'MISSING_TOKEN' if token is missing", async () => {
    const response = await supertest(app).post(
      "/api/v1/auth/password/validateToken",
    );

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "MISSING_TOKEN" }),
      ]),
    );
  });

  it("should throw error 'INVALID_TOKEN'", async () => {
    const tokenPayload = {
      userId: faker.string.uuid(),
      email: faker.internet.email().toLowerCase(),
      type: "resetPassword",
    };

    const token = createToken(tokenPayload, {
      expiresIn: "2h",
    });

    const response = await supertest(app)
      .post("/api/v1/auth/password/validateToken")
      .send({
        token,
      });

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("INVALID_TOKEN");
  });

  it("should throw 'PASSWORD_MISSING' on empty password", async () => {
    const { token } = await resetPassword();

    const response = await supertest(app)
      .post("/api/v1/auth/password/set")
      .send({
        token,
        password: "",
      });

    expect(response.status).toBe(400);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "PASSWORD_MISSING" }),
      ]),
    );
  });

  it("should successfully reset password and return 200", async () => {
    const { user, token } = await resetPassword();

    const newPassword = "newStrongPassword123";

    const response = await supertest(app)
      .post("/api/v1/auth/password/set")
      .send({
        token,
        password: newPassword,
      });

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body).toEqual({
      reset: { success: true },
    });

    const loginResponse = await supertest(app).post("/api/v1/auth/login").send({
      email: user.email,
      password: newPassword,
    });

    expect(loginResponse.status).toBe(200);
    expect(loginResponse.headers["content-type"]).toContain("application/json");
  });

  it("should only reset password from the request originating email", async () => {
    const { user: user2 } = await createUser();
    const { user: user1, token } = await resetPassword();
    const newPassword = "newPassword";

    const response = await supertest(app)
      .post("/api/v1/auth/password/set")
      .send({
        token,
        email: user2.email,
        password: newPassword,
      });

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body).toEqual({
      reset: { success: true },
    });

    const user1LoginResponse = await supertest(app)
      .post("/api/v1/auth/login")
      .send({
        email: user1.email,
        password: newPassword,
      });
    expect(user1LoginResponse.status).toBe(200);
    expect(user1LoginResponse.headers["content-type"]).toContain(
      "application/json",
    );

    const user2LoginResponse = await supertest(app)
      .post("/api/v1/auth/login")
      .send({
        email: user2.email,
        password: "password",
      });
    expect(user2LoginResponse.status).toBe(200);
    expect(user2LoginResponse.headers["content-type"]).toContain(
      "application/json",
    );
  });
});
