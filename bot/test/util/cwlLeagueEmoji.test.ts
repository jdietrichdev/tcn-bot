import { getCwlLeagueEmoji } from "../../src/constants/emojis/coc/cwlLeague";

describe("getCwlLeagueEmoji", () => {
  it("returns the static emoji for a standard league", () => {
    expect(getCwlLeagueEmoji("Gold League I")).toBe("<:goldI:1382362460941582428>");
  });

  it("returns the static emoji for a Titan league", () => {
    expect(getCwlLeagueEmoji("Titan II CWL")).toBe("<:Titan2:1513963696500768808>");
  });

  it("falls back to the trophy for unknown leagues", () => {
    expect(getCwlLeagueEmoji("Unknown")).toBe("🏆");
    expect(getCwlLeagueEmoji("constructor")).toBe("🏆");
  });
});
