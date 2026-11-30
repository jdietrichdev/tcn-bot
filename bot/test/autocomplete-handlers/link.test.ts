import { APIApplicationCommandAutocompleteInteraction, ApplicationCommandOptionType } from 'discord-api-types/v10';
import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { handleLink } from '../../src/autocomplete-handlers/link';
import { dynamoDbClient } from '../../src/clients/dynamodb-client';

jest.mock('../../src/clients/dynamodb-client', () => ({ dynamoDbClient: { send: jest.fn() } }));

const interaction = (roles: string[]) => ({
  guild_id: '1310007885656363068',
  member: { user: { id: 'actor' }, roles, permissions: '0' },
  data: { options: [{
    name: 'remove', type: ApplicationCommandOptionType.Subcommand,
    options: [
      { name: 'tag', type: ApplicationCommandOptionType.String, value: 'abc', focused: true },
      { name: 'user', type: ApplicationCommandOptionType.User, value: 'target' },
    ],
  }] },
}) as unknown as APIApplicationCommandAutocompleteInteraction;

test('admin autocomplete queries the selected user and filters tags', async () => {
  jest.mocked(dynamoDbClient.send).mockResolvedValueOnce({
    Items: [{ tag: '#ABC' }, { tag: '#OTHER' }, {}],
  } as never);
  const result = await handleLink(interaction(['1459377224699482379']));
  const query = jest.mocked(dynamoDbClient.send).mock.calls[0][0] as QueryCommand;
  expect(query.input.ExpressionAttributeValues?.[':userId']).toBe('target');
  expect(result.data.choices).toEqual([{ name: '#ABC', value: '#ABC' }]);
});

test('other users cannot autocomplete another member’s links', async () => {
  jest.clearAllMocks();
  const result = await handleLink(interaction([]));
  expect(dynamoDbClient.send).not.toHaveBeenCalled();
  expect(result.data.choices).toEqual([]);
});
