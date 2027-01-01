import type { components } from "@logchimp/api-ts-types";

import type { IAuthenticationMiddlewareUser } from "../../types";
import { workspaceRepository } from "../repository/workspace";
import type { ILicenseGuardMiddleware } from "../types";

type SiteSettings = components["schemas"]["SiteSettings"];
type PublicSiteSettings = components["schemas"]["PublicSiteSettings"];
type InternalSiteSettings = components["schemas"]["InternalSiteSettings"];
type InternalSettingKey = keyof InternalSiteSettings;

interface SettingAccessPolicy {
  /** Minimum subscription hierarchy required to receive this setting. */
  minimumHierarchy: number;
  /**
   * Permission required to receive this setting. When omitted, the setting is
   * public (subject only to the subscription tier).
   */
  permission?: components["schemas"]["Permission"];
}

/**
 * Per-field access rules for internal site settings.
 *
 * Keying this by `InternalSettingKey` makes TypeScript require an explicit
 * policy whenever a new internal setting is added.
 */
const SETTING_ACCESS_POLICIES = {
  blockedDomains: {
    minimumHierarchy: 1,
    permission: "settings:read",
  },
  oidcLogin: {
    minimumHierarchy: 2,
  },
} satisfies Record<InternalSettingKey, SettingAccessPolicy>;

export class WorkspaceService {
  workspaceRepo: workspaceRepository;

  constructor() {
    this.workspaceRepo = new workspaceRepository();
  }

  /**
   * Returns site settings, including internal fields only when the caller
   * meets each field's access policy.
   *
   * `user` comes from `req.user` (populated by the auth middleware). The
   * service never reads the request itself, which keeps it usable from
   * non-HTTP callers too.
   */
  async GetSettings(
    user?: IAuthenticationMiddlewareUser,
    subscription?: ILicenseGuardMiddleware,
  ): Promise<SiteSettings | PublicSiteSettings> {
    const settings = await this.workspaceRepo.GetSettings();

    return this.filterInternalSettings(settings, user, subscription);
  }

  private filterInternalSettings(
    settings: SiteSettings,
    user?: IAuthenticationMiddlewareUser,
    subscription?: ILicenseGuardMiddleware,
  ): SiteSettings | PublicSiteSettings {
    const visibleSettings: SiteSettings = { ...settings };

    for (const key of Object.keys(
      SETTING_ACCESS_POLICIES,
    ) as InternalSettingKey[]) {
      const policy = SETTING_ACCESS_POLICIES[key];

      if (!this.canViewSetting(policy, user, subscription)) {
        delete visibleSettings[key];
      }
    }

    return visibleSettings;
  }

  private canViewSetting(
    policy: SettingAccessPolicy,
    user?: IAuthenticationMiddlewareUser,
    subscription?: ILicenseGuardMiddleware,
  ): boolean {
    if ((subscription?.hierarchy ?? 0) < policy.minimumHierarchy) {
      return false;
    }

    if (!policy.permission) {
      return true;
    }

    if (!user?.userId || user.isBlocked) {
      return false;
    }

    return user.isOwner || user.permissions.includes(policy.permission);
  }
}
