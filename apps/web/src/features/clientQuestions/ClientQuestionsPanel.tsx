import type { FC } from 'react';
import type { Question } from '@arzi/core/matter';

export interface ClientQuestionsPanelProps {
  questions: readonly Question[];
  onClose(): void;
}

export const ClientQuestionsPanel: FC<ClientQuestionsPanelProps> = () => null;
