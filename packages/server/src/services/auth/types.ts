import type { components } from "@logchimp/api-ts-types";

export type TCreatedUser = Omit<components["schemas"]["AuthUser"], "authToken">;

export type CreateUserOptions = {
  user?: {
    password?: string;
    name?: string;
    avatar?: string;
    isVerified?: boolean;
  };
  options?: {
    sendAccountVerificationEmail?: boolean;
  };
};
