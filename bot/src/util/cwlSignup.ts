import {
  APIActionRowComponent,
  APIButtonComponent,
  APIEmbed,
  ButtonStyle,
  ComponentType,
  RESTPostAPIWebhookWithTokenJSONBody,
} from "discord-api-types/v10";
import { getCwlLeagueEmoji } from "../constants/emojis/coc/cwlLeague";
import { getTownHallEmoji } from "./townHallEmoji";

export interface CwlSignupClan {
  name: string;
  tag: string;
  league: string;
  link: string;
  accounts?: CwlRosterAccount[];
  messageId?: string;
  capacity?: number;
  minTownHall?: number;
  roleId?: string;
  roleName?: string;
  bulkRoleIds?: string[];
  signupOpen?: boolean;
}

export interface CwlRosterAccount {
  userId: string;
  playerTag: string;
  playerName?: string;
  discordName?: string;
  clanName?: string;
  townHallLevel?: number;
  heroes?: Record<string, number>;
}

export interface CwlLinkedAccountSummary {
  tag: string;
  name: string;
  townHallLevel?: number;
  heroes: Record<string, number>;
}

export interface CwlSignupRecord {
  pk: string;
  sk: string;
  signupName: string;
  clans: CwlSignupClan[];
  channelId?: string;
  dashboardChannelId?: string;
  dashboardMessageId?: string;
  status?: "draft" | "open";
  [key: string]: unknown;
}

export interface CwlSignupEmbedData {
  signupName: string;
  accounts: Array<{
    username: string;
    playerTag: string;
  }>;
  clans?: CwlSignupClan[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isCwlRosterAccount = (value: unknown): value is CwlRosterAccount =>
  isRecord(value) &&
  typeof value.userId === "string" &&
  typeof value.playerTag === "string" &&
  (value.playerName === undefined || typeof value.playerName === "string") &&
  (value.discordName === undefined || typeof value.discordName === "string") &&
  (value.clanName === undefined || typeof value.clanName === "string") &&
  (value.townHallLevel === undefined ||
    typeof value.townHallLevel === "number") &&
  (value.heroes === undefined ||
    (isRecord(value.heroes) &&
      Object.values(value.heroes).every((level) => typeof level === "number")));

export const isCwlSignupClan = (value: unknown): value is CwlSignupClan =>
  isRecord(value) &&
  typeof value.name === "string" &&
  typeof value.tag === "string" &&
  typeof value.league === "string" &&
  typeof value.link === "string" &&
  (value.messageId === undefined || typeof value.messageId === "string") &&
  (value.capacity === undefined || typeof value.capacity === "number") &&
  (value.minTownHall === undefined ||
    typeof value.minTownHall === "number") &&
  (value.roleId === undefined || typeof value.roleId === "string") &&
  (value.roleName === undefined || typeof value.roleName === "string") &&
  (value.bulkRoleIds === undefined ||
    (Array.isArray(value.bulkRoleIds) &&
      value.bulkRoleIds.every((role) => typeof role === "string"))) &&
  (value.signupOpen === undefined || typeof value.signupOpen === "boolean") &&
  (value.accounts === undefined ||
    (Array.isArray(value.accounts) && value.accounts.every(isCwlRosterAccount)));

export const isCwlSignupRecord = (
  value: unknown
): value is CwlSignupRecord =>
  isRecord(value) &&
  typeof value.pk === "string" &&
  typeof value.sk === "string" &&
  typeof value.signupName === "string" &&
  Array.isArray(value.clans) &&
  value.clans.every(isCwlSignupClan) &&
  (value.channelId === undefined || typeof value.channelId === "string") &&
  (value.dashboardChannelId === undefined ||
    typeof value.dashboardChannelId === "string") &&
  (value.dashboardMessageId === undefined ||
    typeof value.dashboardMessageId === "string") &&
  (value.status === undefined ||
    value.status === "draft" ||
    value.status === "open");

export const getCwlRosterCustomId = (
  action: "signup" | "account" | "refresh" | "optout" | "optout_account",
  clanTag: string,
  signupId: string
) => {
  const customId = `cwl_roster_${action}:${signupId}:${clanTag}`;
  if ([...customId].length > 100) {
    throw new Error("The CWL signup identifier is too long for a roster button.");
  }
  return customId;
};

export const getCwlSignupId = (signup: Pick<CwlSignupRecord, "sk">) => {
  if (!signup.sk.startsWith("signup#")) {
    throw new Error("Invalid CWL signup storage key.");
  }
  return signup.sk.slice("signup#".length);
};

export const CWL_KNOWN_CLANS = [
  { name: "MiniPoint", tag: "2CYP9C9QG" },
  { name: "This Clan Now 3", tag: "2RP2LC2VY" },
  { name: "AlphaPoint", tag: "2CLL8UJR2" },
  { name: "DeltaPoint", tag: "2RR0G9L2L" },
  { name: "EcoPoint", tag: "2G2RJQ2UG" },
  { name: "SierraPoint", tag: "2J9QJ9YVJ" },
  { name: "This Clan Now 2", tag: "2GUGLVJVU" },
  { name: "ziminzi", tag: "2G0020YLY" },
];

const NON_CWL_HERO_NAMES = new Set(["battle machine", "battle copter"]);

const HERO_ABBREVIATIONS: Record<string, string> = {
  "barbarian king": "BK",
  "archer queen": "AQ",
  "grand warden": "GW",
  "royal champion": "RC",
  "minion prince": "MP",
  "dragon duke": "DD",
};

const abbreviateHero = (name: string) =>
  HERO_ABBREVIATIONS[name.toLowerCase()] ??
  name
    .split(/\s+/)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

const getHeroLevelSummary = (heroes: Record<string, number>) =>
  Object.entries(heroes)
    .filter(([name]) => !NON_CWL_HERO_NAMES.has(name.toLowerCase()))
    .map(([name, level]) => `${abbreviateHero(name)} ${level}`)
    .join(" • ");

// Discord rejects embed descriptions longer than 4096 characters.
const DISCORD_EMBED_DESCRIPTION_LIMIT = 4096;
const NO_ACCOUNTS_TEXT = "_No accounts signed up yet._";

const escapeMarkdown = (text: string) => text.replace(/([*_`~|\\])/g, "\\$1");

export const getCwlRoleDisplay = (clan: CwlSignupClan) => {
  if (!clan.roleId) {
    return "Not set";
  }
  return clan.roleName ? escapeMarkdown(clan.roleName) : `Role ID ${clan.roleId}`;
};

const formatRosterAccountLine = (
  account: CwlRosterAccount,
  townHallEmojiIds: Record<string, string>
) => {
  const townHall = getTownHallEmoji(account.townHallLevel, townHallEmojiIds);
  const discord = account.discordName
    ? escapeMarkdown(account.discordName)
    : `<@${account.userId}>`;
  return `${townHall.markup} ${discord} | **${account.playerName ?? account.playerTag}** | ${account.clanName ?? "Ungrouped"}`;
};

const getCwlRosterHeader = (clan: CwlSignupClan) => {
  const leagueEmoji = getCwlLeagueEmoji(clan.league);
  return [
    `**${leagueEmoji} ${clan.league}**`,
    `**TOWN HALL  DISCORD  PLAYER  CLAN**`,
  ].join("\n");
};

export const getCwlRosterPages = (
  clan: CwlSignupClan,
  townHallEmojiIds: Record<string, string>,
  lineSeparator = "\n"
): string[] => {
  const lines = (clan.accounts ?? []).map((account) =>
    formatRosterAccountLine(account, townHallEmojiIds)
  );
  if (lines.length === 0) {
    return [NO_ACCOUNTS_TEXT];
  }
  const budget =
    DISCORD_EMBED_DESCRIPTION_LIMIT - getCwlRosterHeader(clan).length - 1;
  const pages: string[] = [];
  let currentLines: string[] = [];
  let currentLength = 0;
  for (const line of lines) {
    const addedLength = line.length + lineSeparator.length;
    if (currentLines.length > 0 && currentLength + addedLength > budget) {
      pages.push(currentLines.join(lineSeparator));
      currentLines = [];
      currentLength = 0;
    }
    currentLines.push(line);
    currentLength += addedLength;
  }
  pages.push(currentLines.join(lineSeparator));
  return pages;
};

export const buildCwlRosterEmbed = (
  signupName: string,
  clan: CwlSignupClan,
  townHallEmojiIds: Record<string, string>,
  page = 0
): APIEmbed => {
  const accounts = clan.accounts ?? [];
  const pages = getCwlRosterPages(clan, townHallEmojiIds);
  const pageIndex = Math.min(Math.max(page, 0), pages.length - 1);
  const signupOpen = clan.signupOpen !== false;
  const pageText = pages.length > 1 ? `\nPage ${pageIndex + 1}/${pages.length}` : "";

  return {
    title: `${clan.name} (#${clan.tag})`,
    url: clan.link,
    color: 0x551a8b,
    description: [getCwlRosterHeader(clan), pages[pageIndex]].join("\n"),
    footer: {
      text: `${signupName} | Role ${getCwlRoleDisplay(clan)}\nTotal ${accounts.length}/${clan.capacity ?? 50} | Min. TH${clan.minTownHall ?? 15}\nSignup is ${signupOpen ? "open" : "closed"}${pageText}`,
    },
  };
};

export const CWL_ROSTER_PAGE_PREFIX = "cwl_roster_page";
export const CWL_FINAL_ROSTER_PAGE_PREFIX = "cwl_final_roster_page";

export const parseCwlRosterPageCustomId = (customId: string, prefix: string) => {
  const details = customId.slice(prefix.length + 1);
  const pageSeparator = details.lastIndexOf(":");
  const head = details.slice(0, pageSeparator);
  const clanSeparator = head.lastIndexOf(":");
  return {
    signupId: head.slice(0, clanSeparator),
    clanTag: head.slice(clanSeparator + 1),
    page: Number(details.slice(pageSeparator + 1)),
  };
};

export const buildCwlRosterPageRow = (
  signupId: string,
  clanTag: string,
  page: number,
  pageCount: number,
  prefix = CWL_ROSTER_PAGE_PREFIX
): APIActionRowComponent<APIButtonComponent> => ({
  type: ComponentType.ActionRow,
  components: [
    {
      type: ComponentType.Button,
      style: ButtonStyle.Secondary,
      label: "◀",
      custom_id: `${prefix}:${signupId}:${clanTag}:${page - 1}`,
      disabled: page <= 0,
    },
    {
      type: ComponentType.Button,
      style: ButtonStyle.Secondary,
      label: `${page + 1}/${pageCount}`,
      custom_id: `${prefix}:${signupId}:${clanTag}:${page}`,
      disabled: true,
    },
    {
      type: ComponentType.Button,
      style: ButtonStyle.Secondary,
      label: "▶",
      custom_id: `${prefix}:${signupId}:${clanTag}:${page + 1}`,
      disabled: page >= pageCount - 1,
    },
  ],
});

const FINAL_ROSTER_COLOR = 0xf1c40f;
const FINAL_ROSTER_LINE_SEPARATOR = "\n\n";

export const buildCwlFinalRosterEmbed = (
  signupName: string,
  clan: CwlSignupClan,
  townHallEmojiIds: Record<string, string>,
  page = 0
): APIEmbed => {
  const pages = getCwlRosterPages(
    clan,
    townHallEmojiIds,
    FINAL_ROSTER_LINE_SEPARATOR
  );
  const pageIndex = Math.min(Math.max(page, 0), pages.length - 1);
  const pageText =
    pages.length > 1 ? ` • Page ${pageIndex + 1}/${pages.length}` : "";

  return {
    title: `📜 Final CWL Roster • ${clan.name}`,
    url: clan.link,
    color: FINAL_ROSTER_COLOR,
    description: [getCwlRosterHeader(clan), pages[pageIndex]].join("\n"),
    footer: {
      text: `${signupName} • #${clan.tag} • ${clan.accounts?.length ?? 0}/${clan.capacity ?? 50} players • Min. TH${clan.minTownHall ?? 15}${pageText}`,
    },
    timestamp: new Date().toISOString(),
  };
};

export const buildCwlFinalRosterMessage = (
  signup: CwlSignupRecord,
  clan: CwlSignupClan,
  townHallEmojiIds: Record<string, string>,
  page = 0
): RESTPostAPIWebhookWithTokenJSONBody => {
  const signupId = getCwlSignupId(signup);
  const pageCount = getCwlRosterPages(clan, townHallEmojiIds).length;

  return {
    content: clan.roleId ? `<@&${clan.roleId}>` : undefined,
    allowed_mentions: { roles: clan.roleId ? [clan.roleId] : [] },
    embeds: [
      buildCwlFinalRosterEmbed(signup.signupName, clan, townHallEmojiIds, page),
    ],
    components:
      pageCount > 1
        ? [
            buildCwlRosterPageRow(
              signupId,
              clan.tag,
              page,
              pageCount,
              CWL_FINAL_ROSTER_PAGE_PREFIX
            ),
          ]
        : undefined,
  };
};

export const buildCwlRosterMessage = (
  signup: CwlSignupRecord,
  clan: CwlSignupClan,
  townHallEmojiIds: Record<string, string>,
  page = 0
): RESTPostAPIWebhookWithTokenJSONBody => {
  const signupId = getCwlSignupId(signup);
  const capacity = clan.capacity ?? 50;
  const signupOpen = clan.signupOpen !== false;
  const pageCount = getCwlRosterPages(clan, townHallEmojiIds).length;

  return {
    embeds: [
      buildCwlRosterEmbed(signup.signupName, clan, townHallEmojiIds, page),
    ],
    components: [
      {
        type: ComponentType.ActionRow,
        components: [
          {
            type: ComponentType.Button,
            style: ButtonStyle.Secondary,
            label: "🔄",
            custom_id: getCwlRosterCustomId("refresh", clan.tag, signupId),
          },
          {
            type: ComponentType.Button,
            style: ButtonStyle.Success,
            label: "Signup",
            custom_id: getCwlRosterCustomId("signup", clan.tag, signupId),
            disabled: !signupOpen || (clan.accounts?.length ?? 0) >= capacity,
          },
          {
            type: ComponentType.Button,
            style: ButtonStyle.Danger,
            label: "Opt-out",
            custom_id: getCwlRosterCustomId("optout", clan.tag, signupId),
            disabled: (clan.accounts?.length ?? 0) === 0,
          },
          {
            type: ComponentType.Button,
            style: ButtonStyle.Secondary,
            label: "⚙️",
            custom_id: `cwl_roster_dashboard:${signupId}`,
          },
        ],
      },
      ...(pageCount > 1
        ? [buildCwlRosterPageRow(signupId, clan.tag, page, pageCount)]
        : []),
    ],
  };
};

export const buildLinkedAccountsEmbed = (
  accounts: CwlLinkedAccountSummary[],
  townHallEmojiIds: Record<string, string>
): APIEmbed => ({
  title: "Select an account",
  description: "Choose the linked account you want to add to this roster.",
  fields: accounts.map((account) => {
    const townHall = getTownHallEmoji(account.townHallLevel, townHallEmojiIds);
    const heroSummary = getHeroLevelSummary(account.heroes);
    return {
      name: `${townHall.markup} ${account.name} (${account.tag})`,
      value:
        [
          account.townHallLevel
            ? `Town Hall ${account.townHallLevel}`
            : undefined,
          heroSummary || undefined,
        ]
          .filter(Boolean)
          .join(" • ") || "No profile details available",
      inline: false,
    };
  }),
});

export const buildCwlDashboardMessage = (
  signup: CwlSignupRecord,
  selectedClanTag?: string
): RESTPostAPIWebhookWithTokenJSONBody => {
  const signupId = getCwlSignupId(signup);
  const selectedClan = signup.clans.find(
    (clan) => clan.tag === selectedClanTag
  );
  const existingTags = new Set(
    signup.clans.map((clan) => clan.tag.toUpperCase())
  );
  const availableClans = CWL_KNOWN_CLANS.filter(
    (clan) => !existingTags.has(clan.tag)
  );

  const fields = signup.clans.map((clan) => ({
    name: `[${clan.name} (#${clan.tag})](<${clan.link}>)`,
    value: [
      `League: **${clan.league}**`,
      `Roster: **${clan.accounts?.length ?? 0}/${clan.capacity ?? 50}**`,
      `Minimum TH: **${clan.minTownHall ?? 15}**`,
      `Role: ${getCwlRoleDisplay(clan)}`,
      `Signup: **${clan.signupOpen === false ? "Closed" : "Open"}**`,
    ].join(" • "),
    inline: false,
  }));
  const components: NonNullable<
    RESTPostAPIWebhookWithTokenJSONBody["components"]
  > = [];

  if (availableClans.length > 0) {
    components.push({
      type: ComponentType.ActionRow,
      components: [
        {
          type: ComponentType.StringSelect,
          custom_id: `cwl_dashboard_add:${signupId}`,
          placeholder: "Add a clan to this signup",
          min_values: 1,
          max_values: 1,
          options: availableClans.map((clan) => ({
            label: `${clan.name} (#${clan.tag})`,
            value: clan.tag,
          })),
        },
      ],
    });
  }
  if (signup.clans.length > 0) {
    components.push({
      type: ComponentType.ActionRow,
      components: [
        {
          type: ComponentType.StringSelect,
          custom_id: `cwl_dashboard_select:${signupId}`,
          placeholder: "Select a clan to edit",
          min_values: 1,
          max_values: 1,
          options: signup.clans.slice(0, 25).map((clan) => ({
            label: `${clan.name} (#${clan.tag})`.slice(0, 100),
            value: clan.tag,
          })),
        },
      ],
    });
  }
  components.push({
    type: ComponentType.ActionRow,
    components: [
      {
        type: ComponentType.Button,
        style: ButtonStyle.Success,
        label: "Add clan by tag",
        custom_id: `cwl_dashboard_add_tag:${signupId}`,
      },
    ],
  });
  components.push({
    type: ComponentType.ActionRow,
    components: [
      {
        type: ComponentType.Button,
        style: ButtonStyle.Primary,
        label: "Rename signup",
        custom_id: `cwl_dashboard_rename:${signupId}`,
      },
      {
        type: ComponentType.Button,
        style: ButtonStyle.Secondary,
        label: "Edit clan",
        custom_id: `cwl_dashboard_edit:${signupId}:${selectedClanTag ?? ""}`,
        disabled: !selectedClan,
      },
      {
        type: ComponentType.Button,
        style: ButtonStyle.Danger,
        label: "Remove clan",
        custom_id: `cwl_dashboard_remove:${signupId}:${selectedClanTag ?? ""}`,
        disabled: !selectedClan,
      },
      {
        type: ComponentType.Button,
        style:
          selectedClan?.signupOpen === false
            ? ButtonStyle.Success
            : ButtonStyle.Secondary,
        label: selectedClan?.signupOpen === false ? "Open signup" : "Close signup",
        custom_id: `cwl_dashboard_toggle:${signupId}:${selectedClanTag ?? ""}`,
        disabled: !selectedClan,
      },
      {
        type: ComponentType.Button,
        style: ButtonStyle.Secondary,
        label: "Refresh",
        custom_id: `cwl_dashboard_refresh:${signupId}:${selectedClanTag ?? ""}`,
      },
    ],
  });
  components.push({
    type: ComponentType.ActionRow,
    components: [
      {
        type: ComponentType.Button,
        style: ButtonStyle.Success,
        label: "Add linked player",
        custom_id: `cwl_dashboard_add_player:${signupId}:${selectedClanTag ?? ""}`,
        disabled: !selectedClan,
      },
      {
        type: ComponentType.Button,
        style: ButtonStyle.Danger,
        label: "Remove player",
        custom_id: `cwl_dashboard_remove_player:${signupId}:${selectedClanTag ?? ""}`,
        disabled: !selectedClan || (selectedClan.accounts?.length ?? 0) === 0,
      },
      {
        type: ComponentType.Button,
        style: ButtonStyle.Success,
        label: "Add role to roster",
        custom_id: `cwl_dashboard_role_add:${signupId}:${selectedClanTag ?? ""}`,
        disabled: !selectedClan || (selectedClan.accounts?.length ?? 0) === 0,
      },
      {
        type: ComponentType.Button,
        style: ButtonStyle.Danger,
        label: "Remove role from roster",
        custom_id: `cwl_dashboard_role_remove:${signupId}:${selectedClanTag ?? ""}`,
        disabled: !selectedClan || (selectedClan.accounts?.length ?? 0) === 0,
      },
    ],
  });
  return {
    embeds: [
      {
        title: `CWL Dashboard - ${signup.signupName}`,
        description:
          fields.length > 0
            ? `Manage clans for this ${signup.status === "open" ? "active" : "draft"} signup.`
            : "No clans have been added to this signup yet.",
        fields,
      },
    ],
    components,
  };
};

export const buildCwlSignupEmbed = (
  signup: CwlSignupEmbedData
): APIEmbed => ({
  title: signup.signupName,
  description: signup.accounts
    .slice(-40)
    .map(
      (account) => `\`emoji\` \`${account.username}\` \`${account.playerTag}\``
    )
    .join("\n"),
  fields: (signup.clans ?? []).map((clan) => ({
    name: `[${clan.name}](<${clan.link}>)`,
    value: `**League:** ${clan.league}`,
    inline: true,
  })),
  footer: {
    text: `Total accounts: ${signup.accounts.length}\nSignup is OPEN`,
  },
});
