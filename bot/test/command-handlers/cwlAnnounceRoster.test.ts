import { APIChatInputApplicationCommandInteraction } from "discord-api-types/v10";
import { sendMessage, updateResponse } from "../../src/adapters/discord-adapter";
import { handleCwlAnnounceRoster } from "../../src/command-handlers/cwlAnnounceRoster";
import { findCwlSignupByName, saveCwlSignup } from "../../src/util/cwlSignupStore";
import { refreshCwlRosterAccounts } from "../../src/util/cwlRosterRefresh";

jest.mock("../../src/adapters/discord-adapter", () => ({
  sendMessage: jest.fn(),
  updateResponse: jest.fn(),
}));
jest.mock("../../src/util/cwlSignupStore", () => ({
  findCwlSignupByName: jest.fn(),
  saveCwlSignup: jest.fn(),
}));
jest.mock("../../src/util/cwlRosterRefresh", () => ({
  refreshCwlRosterAccounts: jest.fn(),
}));
jest.mock("../../src/util/townHallEmoji", () => ({
  ...jest.requireActual("../../src/util/townHallEmoji"),
  loadTownHallEmojiMap: jest.fn(() => ({
    "16": "123456789012345678",
  })),
}));

const interaction = {
  application_id: "application",
  token: "token",
  guild_id: "guild",
  data: {
    options: [
      { name: "signup-name", type: 3, value: "November CWL" },
      { name: "channel", type: 7, value: "target-channel" },
    ],
  },
} as unknown as APIChatInputApplicationCommandInteraction;

describe("CWL roster announcement command", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("posts each clan as a final roster embed with the role mentioned outside the embed", async () => {
    jest.mocked(findCwlSignupByName).mockResolvedValue({
      pk: "guild",
      sk: "signup#november",
      signupName: "November CWL",
      clans: [
        {
          name: "MiniPoint",
          tag: "2CYP9C9QG",
          league: "Master League I",
          link: "https://example.com/minipoint",
          roleId: "987654321098765432",
          roleName: "MiniPoint Members",
          accounts: [
            {
              userId: "player",
              playerTag: "#PLAYER1",
              playerName: "Player One",
              clanName: "Current Clan",
              townHallLevel: 16,
            },
          ],
        },
        {
          name: "AlphaPoint",
          tag: "2CLL8UJR2",
          league: "Champion League I",
          link: "https://example.com/alphapoint",
          accounts: [],
        },
      ],
    });

    await handleCwlAnnounceRoster(interaction);

    expect(findCwlSignupByName).toHaveBeenCalledWith(
      "guild",
      "November CWL"
    );
    expect(refreshCwlRosterAccounts).toHaveBeenCalledTimes(2);
    expect(saveCwlSignup).toHaveBeenCalledTimes(1);
    for (const [message, channelId] of jest.mocked(sendMessage).mock.calls) {
      expect(channelId).toBe("target-channel");
      expect(message.components).toBeUndefined();
      expect(message.embeds).toHaveLength(1);
      expect(message.embeds?.[0]).toMatchObject({
        title: expect.stringContaining("Final CWL Roster"),
        color: 0xf1c40f,
      });
    }
    const [minipointMessage] = jest.mocked(sendMessage).mock.calls[0];
    expect(minipointMessage.content).toBe("<@&987654321098765432>");
    expect(minipointMessage.allowed_mentions).toEqual({
      roles: ["987654321098765432"],
    });
    expect(minipointMessage.embeds?.[0].description)
      .toContain("<@player> | **Player One** | Current Clan");
    const [alphapointMessage] = jest.mocked(sendMessage).mock.calls[1];
    expect(alphapointMessage.content).toBeUndefined();
    expect(alphapointMessage.allowed_mentions).toEqual({ roles: [] });
    expect(updateResponse).toHaveBeenCalledWith("application", "token", {
      content:
        "Final CWL rosters for **November CWL** were posted in <#target-channel>.",
    });
  });

  it("rejects a signup with no configured clans", async () => {
    jest.mocked(findCwlSignupByName).mockResolvedValue({
      pk: "guild",
      sk: "signup#november",
      signupName: "November CWL",
      clans: [],
    });

    await expect(handleCwlAnnounceRoster(interaction)).rejects.toThrow(
      'No clans are configured for "November CWL".'
    );
    expect(sendMessage).not.toHaveBeenCalled();
  });
});
