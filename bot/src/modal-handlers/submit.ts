import { APIModalSubmitInteraction } from 'discord-api-types/v10';
import { submitApplyModal } from './apply';
import { submitDenyAppModal } from './denyApp';
import { submitLeadApplyModal } from './leadApply';
import { submitCwlAccountSignupModal } from './signupAccount';
import { submitCwlQuestionsModal } from './cwlQuestions';
import { submitVoteNominationModal } from './nominationVote';
import { submitLinkAccountModal } from './linkAccount';
import { submitBasePostEditModal } from './basePost';
import { submitCwlDashboardModal } from './cwlDashboard';
import { submitSupportModal } from './support';

export const submitModal = async (interaction: APIModalSubmitInteraction) => {
  if (interaction.data.custom_id.startsWith('cwlDashboardModal:')) {
    await submitCwlDashboardModal(interaction);
    return;
  }

  if (interaction.data.custom_id.startsWith('base_post_edit:')) {
    await submitBasePostEditModal(interaction);
    return;
  }

  const id = interaction.data.custom_id.split('_')[0];
  switch (id) {
    case 'applicationModal':
      await submitApplyModal(interaction);
      break;
    case 'supportModal':
      await submitSupportModal(interaction);
      break;
    case 'leadApplicationModal':
      await submitLeadApplyModal(interaction);
      break;
    case 'denyAppModal':
      await submitDenyAppModal(interaction);
      break;
    case 'cwlSignupModal':
      await submitCwlAccountSignupModal(interaction);
      break;
    case 'cwlQuestions':
      await submitCwlQuestionsModal(interaction);
      break;
    case 'vouchModal':
    case 'opposeModal':
    case 'indifferentModal':
      await submitVoteNominationModal(interaction);
      break;
    case 'linkAccountModal':
      await submitLinkAccountModal(interaction);
      break;
  }
};
