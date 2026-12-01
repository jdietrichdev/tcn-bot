import {
  APIMessageComponentInteraction,
  APIMessageSelectMenuInteractionData,
  APIInteractionGuildMember,
  ComponentType,
  ButtonStyle,
  PermissionFlagsBits,
} from "discord-api-types/v10";
import { getClan } from "../adapters/coc-api-adapter";
import {
  deleteMessage,
  sendMessage,
  updateMessage,
  updateResponse,
  getGuildRoleContext,
  getServerUser,
  grantRole,
  removeRole,
} from "../adapters/discord-adapter";
import { getConfig, getCwlClanRoleId } from "../util/serverConfig";
import {
  buildCwlDashboardMessage,
  buildCwlRosterMessage,
  CwlSignupClan,
  CwlSignupRecord,
  CWL_KNOWN_CLANS,
} from "../util/cwlSignup";
import { loadTownHallEmojiMap } from "../util/townHallEmoji";
import {
  getCwlSignupById,
  listCwlSignups,
  saveCwlSignup,
} from "../util/cwlSignupStore";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export const canManageCwlDashboard = (
  guildId: string | undefined,
  member: APIInteractionGuildMember | null | undefined
) => {
  if (!guildId || !member) {
    return false;
  }
  const roles = member.roles;
  const config = getConfig(guildId);
  const permissions =
    "permissions" in member ? BigInt(member.permissions) : BigInt(0);
  const hasAdminRole = roles.includes(config.ADMIN_ROLE);
  const hasCoLeadRole = !!config.CO_LEAD_ROLE && roles.includes(config.CO_LEAD_ROLE);
  const hasCwlTryoutStaffRole =
    config.CWL_TRYOUT_STAFF_ROLES?.some((roleId) => roles.includes(roleId)) ??
    false;
  const hasAdminPermission =
    (permissions & BigInt(PermissionFlagsBits.Administrator)) !== BigInt(0);
  return (
    hasAdminRole || hasCoLeadRole || hasAdminPermission || hasCwlTryoutStaffRole
  );
};

const respond = async (
  interaction: APIMessageComponentInteraction,
  content: string
) =>
  updateResponse(interaction.application_id, interaction.token, { content });

const parseCustomId = (customId: string) => {
  if (customId.startsWith("cwl_roster_dashboard:")) {
    const signupId = customId.slice("cwl_roster_dashboard:".length);
    if (!signupId) {
      throw new Error("Invalid CWL dashboard interaction.");
    }
    return { action: "roster_dashboard", signupId, clanTag: undefined };
  }
  const parts = customId.split(":");
  if (parts.length < 2 || !parts[1]) {
    throw new Error("Invalid CWL dashboard interaction.");
  }
  return {
    action: parts[0].replace("cwl_dashboard_", ""),
    signupId: parts[1],
    clanTag: parts[2] || undefined,
  };
};

const getSignup = async (
  interaction: APIMessageComponentInteraction,
  signupId: string
) => {
  if (!interaction.guild_id) {
    throw new Error("CWL dashboards can only be used in a server.");
  }
  const signup = await getCwlSignupById(interaction.guild_id, signupId);
  if (!signup) {
    throw new Error("This CWL signup no longer exists.");
  }
  return signup;
};

const showDashboard = async (
  interaction: APIMessageComponentInteraction,
  signup: CwlSignupRecord,
  selectedClanTag?: string,
  notice?: string
) =>
  updateResponse(interaction.application_id, interaction.token, {
    content: notice ?? "",
    ...buildCwlDashboardMessage(signup, selectedClanTag),
  });

const readClan = async (tag: string): Promise<CwlSignupClan> => {
  const clanData: unknown = await getClan(`#${tag}`);
  if (!isRecord(clanData) || !isRecord(clanData.warLeague)) {
    throw new Error(`Could not read the current CWL league for #${tag}.`);
  }
  if (
    typeof clanData.name !== "string" ||
    typeof clanData.tag !== "string" ||
    typeof clanData.warLeague.name !== "string"
  ) {
    throw new Error(`Clan #${tag} is missing name, tag, or league data.`);
  }
  const normalizedTag = clanData.tag.replace(/^#/, "").toUpperCase();
  return {
    name: clanData.name,
    tag: normalizedTag,
    league: clanData.warLeague.name,
    link: `https://link.clashofclans.com/en/?action=OpenClanProfile&tag=${normalizedTag}`,
    accounts: [],
    capacity: 50,
    minTownHall: 15,
    signupOpen: true,
  };
};

export const addCwlClanToSignup = async (
  guildId: string,
  signupId: string,
  rawTag: string
) => {
  const tag = rawTag.replace(/^#/, "").toUpperCase();
  if (!/^[A-Z0-9]{3,15}$/.test(tag)) {
    throw new Error("Clan tags must contain 3 to 15 letters or numbers.");
  }
  const signup = await getCwlSignupById(guildId, signupId);
  if (!signup) {
    throw new Error("This CWL signup no longer exists.");
  }
  let clan = signup.clans.find((item) => item.tag === tag);
  if (!clan) {
    clan = await readClan(tag);
    signup.clans.push(clan);
    await saveCwlSignup(signup);
  }

  if (signup.status === "open" && signup.channelId && !clan.messageId) {
    const posted = await sendMessage(
      buildCwlRosterMessage(signup, clan, loadTownHallEmojiMap()),
      signup.channelId
    );
    clan.messageId = posted.id;
    await saveCwlSignup(signup);
  }
  return { signup, clan };
};

const addClan = async (
  interaction: APIMessageComponentInteraction,
  signupId: string,
  rawTag: string
) => {
  if (!interaction.guild_id) {
    throw new Error("CWL dashboards can only be used in a server.");
  }
  const { signup, clan } = await addCwlClanToSignup(
    interaction.guild_id,
    signupId,
    rawTag
  );
  await showDashboard(
    interaction,
    signup,
    clan.tag,
    `${clan.name} is ${clan.messageId ? "available on the roster" : "added to the signup"}.`
  );
};

export const handleCwlSignupDashboard = async (
  interaction: APIMessageComponentInteraction
) => {
  try {
    if (!canManageCwlDashboard(interaction.guild_id, interaction.member)) {
      await respond(
        interaction,
        "You need the server administrator permission or configured admin role to manage CWL signups."
      );
      return;
    }

    const { action, signupId, clanTag } = parseCustomId(
      interaction.data.custom_id
    );
    if (action === "roster_dashboard") {
      const signup = await getSignup(interaction, signupId);
      await showDashboard(interaction, signup);
      return;
    }

    if (action === "select") {
      if (
        interaction.data.component_type !== ComponentType.StringSelect
      ) {
        throw new Error("Expected a clan selection.");
      }
      const selectedTag = (
        interaction.data as APIMessageSelectMenuInteractionData
      ).values[0];
      if (!selectedTag) {
        throw new Error("No clan was selected.");
      }
      const signup = await getSignup(interaction, signupId);
      await showDashboard(interaction, signup, selectedTag, `Selected **${selectedTag}** for editing.`);
      return;
    }

    if (action === "add") {
      if (
        interaction.data.component_type !== ComponentType.StringSelect
      ) {
        throw new Error("Expected a clan selection.");
      }
      const selectedTag = (
        interaction.data as APIMessageSelectMenuInteractionData
      ).values[0];
      if (!selectedTag || !CWL_KNOWN_CLANS.some((clan) => clan.tag === selectedTag)) {
        throw new Error("Select a clan from the provided list.");
      }
      await addClan(interaction, signupId, selectedTag);
      return;
    }

    const signup = await getSignup(interaction, signupId);
    if (action === "refresh") {
      await showDashboard(interaction, signup, clanTag, "CWL dashboard refreshed.");
      return;
    }
    if (!clanTag) {
      throw new Error("Select a clan before using this dashboard action.");
    }
    const clanIndex = signup.clans.findIndex((clan) => clan.tag === clanTag);
    if (clanIndex < 0) {
      throw new Error("The selected clan is no longer part of this signup.");
    }
    const clan = signup.clans[clanIndex];

    if (action === "role_add" || action === "role_remove") {
      if (!interaction.member ||
          (BigInt(interaction.member.permissions) & BigInt(PermissionFlagsBits.ManageRoles)) === 0n &&
          (BigInt(interaction.member.permissions) & BigInt(PermissionFlagsBits.Administrator)) === 0n) {
        throw new Error("You need Manage Roles permission to manage roster roles.");
      }
      await updateResponse(interaction.application_id, interaction.token, {
        content: `Choose a role to ${action === "role_add" ? "add to" : "remove from"} the **${clan.name}** roster.`,
        embeds: [],
        components: [
          {
            type: ComponentType.ActionRow,
            components: [{
              type: ComponentType.RoleSelect,
              custom_id: `cwl_dashboard_role_select_${action === "role_add" ? "add" : "remove"}:${signupId}:${clanTag}`,
              placeholder: "Select a role",
              min_values: 1,
              max_values: 1,
            }],
          },
          {
            type: ComponentType.ActionRow,
            components: [{
              type: ComponentType.Button,
              style: ButtonStyle.Secondary,
              label: "Back",
              custom_id: `cwl_dashboard_refresh:${signupId}:${clanTag}`,
            }],
          },
        ],
      });
      return;
    }

    if (action === "role_select_add" || action === "role_select_remove") {
      if (interaction.data.component_type !== ComponentType.RoleSelect) {
        throw new Error("Select a role using the role picker.");
      }
      const roleId = interaction.data.values[0];
      if (!roleId || !/^\d{17,20}$/.test(roleId)) {
        throw new Error("Select a valid role.");
      }
      const mode = action === "role_select_add" ? "add" : "remove";
      const confirmId = `cwl_dashboard_role_confirm_${mode}:${signupId}:${clanTag}:${roleId}`;
      if (confirmId.length > 100) throw new Error("The signup identifier is too long for this action.");
      await updateResponse(interaction.application_id, interaction.token, {
        content: `Confirm ${mode === "add" ? "adding" : "removing"} <@&${roleId}> ${mode === "add" ? "to" : "from"} the **${clan.name}** roster. Members of another roster using this role will keep it.`,
        allowed_mentions: { parse: [] },
        components: [{
          type: ComponentType.ActionRow,
          components: [
            { type: ComponentType.Button, style: mode === "add" ? ButtonStyle.Success : ButtonStyle.Danger, label: "Confirm", custom_id: confirmId },
            { type: ComponentType.Button, style: ButtonStyle.Secondary, label: "Cancel", custom_id: `cwl_dashboard_refresh:${signupId}:${clanTag}` },
          ],
        }],
      });
      return;
    }

    if (action === "role_confirm_add" || action === "role_confirm_remove") {
      const guildId = interaction.guild_id;
      const member = interaction.member;
      const roleId = interaction.data.custom_id.split(":")[3];
      if (!guildId || !member || !roleId || !/^\d{17,20}$/.test(roleId)) {
        throw new Error("Invalid roster role action.");
      }
      const permissions = BigInt(member.permissions);
      if ((permissions & BigInt(PermissionFlagsBits.ManageRoles)) === 0n &&
          (permissions & BigInt(PermissionFlagsBits.Administrator)) === 0n) {
        throw new Error("You need Manage Roles permission to manage roster roles.");
      }
      const { ownerId, roles } = await getGuildRoleContext(guildId);
      const target = roles.find((role) => role.id === roleId);
      if (!target || target.managed || target.id === guildId) {
        throw new Error("That role cannot be managed.");
      }
      const aboveTarget = roles.some((role) =>
        member.roles.includes(role.id) &&
        (role.position > target.position ||
          (role.position === target.position && BigInt(role.id) < BigInt(target.id)))
      );
      if (member.user.id !== ownerId && !aboveTarget) {
        throw new Error("You can only manage roles below your highest role.");
      }
      const adding = action === "role_confirm_add";
      const users = [...new Set((clan.accounts ?? []).map((account) => account.userId))];
      if (!users.length) throw new Error("The selected roster has no accounts.");
      const config = getConfig(guildId);
      const protectedUsers = new Set<string>();
      if (!adding) {
        const otherSignups = await listCwlSignups(guildId);
        const relevantSignups = otherSignups.filter((item) =>
          item.status === "open" || item.sk === signup.sk
        );
        if (!relevantSignups.some((item) => item.sk === signup.sk)) relevantSignups.push(signup);
        for (const otherSignup of relevantSignups) {
          for (const otherClan of otherSignup.clans) {
            if (otherSignup.sk === signup.sk && otherClan.tag === clan.tag) continue;
            if (getCwlClanRoleId(config, otherClan) === roleId || otherClan.bulkRoleIds?.includes(roleId)) {
              for (const account of otherClan.accounts ?? []) protectedUsers.add(account.userId);
            }
          }
        }
      } else {
        clan.bulkRoleIds = [...new Set([...(clan.bulkRoleIds ?? []), roleId])];
        await saveCwlSignup(signup);
      }
      const failed: string[] = [];
      let updated = 0;
      let skipped = 0;
      for (const userId of users) {
        if (!adding && protectedUsers.has(userId)) {
          skipped++;
          continue;
        }
        try {
          if (member.user.id !== ownerId && userId !== member.user.id) {
            const recipient = await getServerUser(guildId, userId);
            const recipientRoles = roles.filter((role) => recipient.roles.includes(role.id));
            const actorRoles = roles.filter((role) => member.roles.includes(role.id));
            const isHigher = (left: typeof target, right: typeof target) =>
              left.position > right.position ||
              (left.position === right.position && BigInt(left.id) < BigInt(right.id));
            if (userId === ownerId ||
                recipientRoles.some((recipientRole) =>
                  !actorRoles.some((actorRole) => isHigher(actorRole, recipientRole))
                )) {
              throw new Error("Member is not below the operator in the role hierarchy.");
            }
          }
          if (adding) await grantRole(guildId, userId, roleId, true);
          else await removeRole(guildId, userId, roleId, true);
          updated++;
        } catch (error) {
          console.error(`Failed to ${adding ? "add" : "remove"} roster role for ${userId}`, error);
          failed.push(userId);
        }
      }
      if (!adding && !failed.length) {
        clan.bulkRoleIds = (clan.bulkRoleIds ?? []).filter((id) => id !== roleId);
        await saveCwlSignup(signup);
      }
      const result = `${adding ? "Added" : "Removed"} role ${roleId} ${adding ? "for" : "from"} ${updated} member(s).` +
        (skipped ? ` Kept for ${skipped} member(s) on another roster using this role.` : "") +
        (failed.length ? ` Failed for ${failed.length}: ${failed.map((id) => `\`${id}\``).join(", ")}.` : "");
      await showDashboard(interaction, signup, clanTag, result);
      return;
    }

    if (action === "remove") {
      if (clan.messageId && signup.channelId) {
        await deleteMessage(signup.channelId, clan.messageId);
      }
      signup.clans.splice(clanIndex, 1);
      await saveCwlSignup(signup);
      await showDashboard(interaction, signup, undefined, `Removed **${clan.name}** from this signup.`);
      return;
    }
    if (action === "toggle") {
      clan.signupOpen = clan.signupOpen === false;
      await saveCwlSignup(signup);
      if (clan.messageId && signup.channelId) {
        await updateMessage(
          signup.channelId,
          clan.messageId,
          buildCwlRosterMessage(signup, clan, loadTownHallEmojiMap())
        );
      }
      await showDashboard(
        interaction,
        signup,
        clanTag,
        `Signup for **${clan.name}** is ${clan.signupOpen ? "open" : "closed"}.`
      );
      return;
    }
    throw new Error("Unsupported CWL dashboard action.");
  } catch (error) {
    console.error("Failed to handle CWL signup dashboard interaction", error);
    await respond(
      interaction,
      error instanceof Error
        ? error.message
        : "Could not update the CWL dashboard. Please try again."
    );
  }
};

