import { APIApplicationCommandAutocompleteInteraction, APIApplicationCommandInteractionDataStringOption, APIApplicationCommandInteractionDataSubcommandOption, APICommandAutocompleteInteractionResponseCallbackData, ApplicationCommandOptionType, InteractionResponseType } from "discord-api-types/v10";
import { dynamoDbClient } from "../clients/dynamodb-client";
import { getMessageSender } from "../util/interaction-util";
import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import { canAdministerLinks } from "../util/linkPermissions";

export const handleLink = async (interaction: APIApplicationCommandAutocompleteInteraction) => {
    const options: APICommandAutocompleteInteractionResponseCallbackData = {
        choices: [],
    }

    const remove = (
        interaction.data.options as APIApplicationCommandInteractionDataSubcommandOption[]
    ).find((option) => option.name === 'remove');

    const focused = remove?.options?.find(
        (option): option is APIApplicationCommandInteractionDataStringOption =>
            option.type === ApplicationCommandOptionType.String && option.focused === true,
    );

    const user = getMessageSender(interaction);
    const target = remove?.options?.find((option) => option.name === 'user' && option.type === ApplicationCommandOptionType.User);
    if (target && target.value !== user.id &&
        !canAdministerLinks(interaction.guild_id, interaction.member)) {
        return { type: InteractionResponseType.ApplicationCommandAutocompleteResult, data: options };
    }

    if (focused && focused.name === 'tag') {
        const accounts = (await dynamoDbClient.send(
            new QueryCommand({
                TableName: "BotTable",
                KeyConditionExpression: "pk = :userId AND begins_with(sk, :prefix)",
                ExpressionAttributeValues: {
                    ":userId": target?.value ?? user.id,
                    ":prefix": "player#",
                }
            })
        )).Items;

        options.choices = accounts?.filter((account): account is { tag: string } =>
            typeof account.tag === 'string' && account.tag.toLowerCase().includes(focused.value.toLowerCase())
        ).slice(0, 25).map((account) => {
            return {
                name: account.tag,
                value: account.tag,
            }
        })
    }

    return {
        type: InteractionResponseType.ApplicationCommandAutocompleteResult,
        data: options,
    };
}