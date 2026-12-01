import { APIChatInputApplicationCommandInteraction } from "discord-api-types/v10";
import { sendMessage, updateResponse } from "../../src/adapters/discord-adapter";
import {
  buildCwlPingMessages,
  getCwlPlayersOutOfClan,
  handleCwlPing,
} from "../../src/command-handlers/cwlPing";
import { canManageCwlDashboard } from "../../src/component-handlers/cwlSignupDashboard";
import { refreshCwlRosterAccounts } from "../../src/util/cwlRosterRefresh";
import { findCwlSignupByName, saveCwlSignup } from "../../src/util/cwlSignupStore";

jest.mock("../../src/adapters/discord-adapter", () => ({
  sendMessage: jest.fn(),
  updateResponse: jest.fn(),
}));
jest.mock("../../src/component-handlers/cwlSignupDashboard", () => ({
  canManageCwlDashboard: jest.fn(),
}));
jest.mock("../../src/util/cwlSignupStore", () => ({
  findCwlSignupByName: jest.fn(),
  saveCwlSignup: jest.fn(),
}));
jest.mock("../../src/util/cwlRosterRefresh", () => ({
  refreshCwlRosterAccounts: jest.fn(),
}));

const account = (userId: string, playerTag: string, clanName?: string) => ({
  userId,
  playerTag,
  clanName,
});

const interaction = {
  application_id: "application",
  token: "token",
  guild_id: "guild",
  channel_id: "ping-channel",
  member: { roles: [], permissions: "0", user: { id: "admin" } },
  data: {
    options: [{ name: "signup-name", type: 3, value: "November CWL" }],
  },
} as unknown as APIChatInputApplicationCommandInteraction;

describe("CWL ping", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("selects unique users whose in-game clan differs from the roster clan", () => {
    const clan = {
      name: "MiniPoint",
      tag: "#2CYP9C9QG",
      league: "Crystal",
      accounts: [
        account("1", "#A", "MiniPoint"),
        account("2", "#B", "Other Clan"),
        account("2", "#C"),
        account("3", "#D", "MiniPoint"),
      ],
    };
    expect(getCwlPlayersOutOfClan(clan as never)).toEqual(["2"]);
  });

  it("splits long mention lists into messages under Discord's content limit", () => {
    const userIds = Array.from({ length: 300 }, (_, i) => `1000000000000000${i}`);
    const messages = buildCwlPingMessages("MiniPoint", userIds);
    expect(messages.length).toBeGreaterThan(1);
    messages.forEach((message) => {
      expect(message.content.length).toBeLessThanOrEqual(2000);
    });
    expect(messages.flatMap((message) => message.userIds)).toEqual(userIds);
  });

  it("refreshes clans, pings out-of-clan players as plain text, and saves the refreshed signup", async () => {
    jest.mocked(canManageCwlDashboard).mockReturnValue(true);
    const signup = {
      pk: "guild",
      sk: "signup#november",
      signupName: "November CWL",
      clans: [
        {
          name: "MiniPoint",
          tag: "#2CYP9C9QG",
          league: "Crystal",
          accounts: [account("2", "#B", "Other Clan")],
        },
      ],
    };
    jest.mocked(findCwlSignupByName).mockResolvedValue(signup as never);
    jest.mocked(refreshCwlRosterAccounts).mockResolvedValue(undefined);

    await handleCwlPing(interaction);

    expect(refreshCwlRosterAccounts).toHaveBeenCalledWith("guild", signup.clans[0]);
    expect(saveCwlSignup).toHaveBeenCalledWith(signup);
    expect(sendMessage).toHaveBeenCalledWith(
      {
        content: "Please join **MiniPoint** in-game for CWL: <@2>",
        allowed_mentions: { parse: [], users: ["2"] },
      },
      "ping-channel"
    );
    expect(updateResponse).toHaveBeenCalledWith(
      "application",
      "token",
      { content: "Pinged 1 player(s) who are not in their CWL clan." }
    );
  });
});
