import { grantRole, removeRole } from "../adapters/discord-adapter";
import type { ServerConfig } from "./serverConfig";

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
