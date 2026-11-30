import { APIInteractionGuildMember, PermissionFlagsBits } from 'discord-api-types/v10';
import { getConfig } from './serverConfig';

export const canAdministerLinks = (
  guildId: string | undefined,
  member: APIInteractionGuildMember | null | undefined,
): boolean => {
  if (!guildId || !member) return false;
  return member.roles.includes(getConfig(guildId).ADMIN_ROLE) ||
    (BigInt(member.permissions ?? '0') & BigInt(PermissionFlagsBits.Administrator)) !== 0n;
};
