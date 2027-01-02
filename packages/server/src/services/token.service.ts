import { createHash } from "node:crypto";
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";

import { configManager } from "../utils/logchimpConfig";
const config = configManager.getConfig();

/**
 * Generate JWT token
 *
 * @param {object} data
 * @param {SignOptions} payload
 * @returns {string} JWT token
 */
const createToken = (
  data: string | Buffer | object,
  payload: SignOptions,
): string => {
  return jwt.sign(data, config.secretKey, payload);
};

/**
 * Verify JWT token
 *
 * @param {string} token
 * @returns
 */
const verifyToken = (token: string): JwtPayload | string => {
  return jwt.verify(token, config.secretKey);
};

/**
 * SHA-256 digest of a token, as hex
 *
 * Stored in place of a password-reset JWT, so a copy of the database
 * holds no reset token that can be used.
 *
 * @param {string} token
 * @returns {string} 64-character hex digest
 */
const digestToken = (token: string): string => {
  return createHash("sha256").update(token).digest("hex");
};

export { createToken, verifyToken, digestToken };
