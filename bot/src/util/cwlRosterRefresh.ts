import { APIGuildMember } from "discord-api-types/v10";
import { getPlayer } from "../adapters/coc-api-adapter";
import { getGuildRoleContext, getServerMembers } from "../adapters/discord-adapter";
import { CwlSignupClan } from "./cwlSignup";

const REFRESH_BATCH_SIZE = 10;

export const getDiscordDisplayName = (
  member: Pick<APIGuildMember, "nick" | "user">
) => member.nick || member.user.global_name || member.user.username;

const refreshCwlRoleName = async (guildId: string, clan: CwlSignupClan) => {
  if (!clan.roleId) {
    clan.roleName = undefined;
    return;
  }
  try {
    const { roles } = await getGuildRoleContext(guildId);
    const role = roles.find((item) => item.id === clan.roleId);
    clan.roleName = role?.name ?? clan.roleName;
  } catch (err) {
    console.error(`Could not refresh CWL role name in ${guildId}`, err);
  }
};

export const refreshCwlRosterAccounts = async (
  guildId: string,
  clan: CwlSignupClan
) => {
  await refreshCwlRoleName(guildId, clan);
  const accounts = clan.accounts ?? [];
  if (accounts.length === 0) {
    return;
  }
  const membersById = new Map<string, APIGuildMember>();
  try {
    for (const member of await getServerMembers(guildId)) {
      membersById.set(member.user.id, member);
    }
  } catch (err) {
    console.error(`Could not load Discord members for CWL roster refresh in ${guildId}`, err);
  }

  for (let i = 0; i < accounts.length; i += REFRESH_BATCH_SIZE) {
    await Promise.all(
      accounts.slice(i, i + REFRESH_BATCH_SIZE).map(async (account) => {
        const member = membersById.get(account.userId);
        if (member) {
          account.discordName = getDiscordDisplayName(member);
        }
        try {
          const playerData = await getPlayer(account.playerTag);
          account.playerName = playerData.name ?? account.playerName;
          account.townHallLevel = playerData.townHallLevel ?? account.townHallLevel;
          account.clanName = playerData.clan?.name;
        } catch (err) {
          console.error(`Could not refresh CWL roster player ${account.playerTag}`, err);
        }
      })
    );
  }
};
