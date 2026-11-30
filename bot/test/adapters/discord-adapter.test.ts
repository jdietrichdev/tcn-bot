import { getServerMembers, updateResponse } from "../../src/adapters/discord-adapter";
import axios from "axios";

jest.mock("axios");
const mockedAxios = axios as jest.Mocked<typeof axios>;

const BASE_URL = "https://discord.com/api/v10";

test("updateResponse should call patch with correct parameters", async () => {
  await updateResponse("appId", "token", { content: "test" });
  expect(mockedAxios.patch).toHaveBeenCalledWith(
    `${BASE_URL}/webhooks/appId/token/messages/@original`,
    { content: "test" }
  );
});

test("updateResponse should throw error when request fails", async () => {
  mockedAxios.patch.mockImplementation(() => {
    throw new Error("Failed");
  });

  await expect(() =>
    updateResponse("appId", "token", { content: "test" })
  ).rejects.toThrow(new Error("Unexpected error: Error: Failed"));
});

test("getServerMembers reads every Discord member page", async () => {
  const first = Array.from({ length: 1000 }, (_, i) => ({ user: { id: String(i + 1) }, roles: [] }));
  mockedAxios.get.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({
    data: [{ user: { id: "1001" }, roles: [] }],
  });
  const members = await getServerMembers("guild");
  expect(members).toHaveLength(1001);
  expect(mockedAxios.get).toHaveBeenLastCalledWith(
    `${BASE_URL}/guilds/guild/members`,
    expect.objectContaining({ params: { limit: 1000, after: "1000" } })
  );
});
