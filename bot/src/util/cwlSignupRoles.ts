import { grantRole, removeRole } from "../adapters/discord-adapter";
import type { CwlSignupClan } from "./cwlSignup";
import { getCwlClanRoleId, type ServerConfig } from "./serverConfig";

export const updateCwlSignupRoles = async (
  guildId: string,
  userId: string,
  config: ServerConfig
): Promise<string> => {
  if (!config.CWL_PENDING_ROLE || !config.CWL_READY_ROLE) return "";
  try {
    await grantRole(guildId, userId, config.CWL_READY_ROLE, true);
    await removeRole(guildId, userId, config.CWL_PENDING_ROLE, true);
    return "";
  } catch (error) {
    console.error("Failed to update CWL signup roles", error);
    return " The roster was saved, but the CWL roles could not be updated; please contact an admin.";
  }
};

// Call after the user's account has been removed from clan.accounts.
export const revokeCwlClanRoleIfUnused = async (
  guildId: string,
  userId: string,
  clan: CwlSignupClan,
  config: ServerConfig
): Promise<string> => {
  if ((clan.accounts ?? []).some((account) => account.userId === userId)) {
    return "";
  }
  const roleId = getCwlClanRoleId(config, clan);
  if (!roleId) return "";
  try {
    await removeRole(guildId, userId, roleId);
    return "";
  } catch (error) {
    console.error("Failed to remove CWL clan role", error);
    return " The player was removed, but their clan role could not be removed; please contact an admin.";
  }
};
