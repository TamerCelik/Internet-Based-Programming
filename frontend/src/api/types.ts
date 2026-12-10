export type GameCategory = 'ATTENTION' | 'MEMORY' | 'LOGIC' | 'LANGUAGE';

export interface ParentProfile {
  id: string;
  email: string;
  displayName: string;
  kvkkConsentAt: string;
}

export interface ApprovedContact {
  id: string;
  childId: string;
  targetParentId: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface ScreenTimeRule {
  id: string;
  childId: string;
  dailyLimitMinutes: number;
  usedTodayMinutes: number;
  bonusMinutesEarned: number;
}

export interface ChildProfile {
  id: string;
  nickname: string;
  ageGroup: '3-5' | '6-8' | '9-11';
  currentDifficultyLevel: number;
  approvedContacts?: ApprovedContact[];
  screenTimeRule?: ScreenTimeRule | null;
}

export interface AdaptiveTask {
  category: GameCategory;
  difficultyLevel: number;
  prompt: string;
  itemCount: number;
  timeLimitSec: number;
}

export interface AdaptiveSubmitResponse {
  adaptive: {
    nextLevel: number;
    nextConsecutiveCorrect: number;
    adjustment: 'UP' | 'DOWN' | 'STAY';
    reason: string;
  };
  child: {
    id: string;
    currentDifficultyLevel: number;
    consecutiveCorrect: number;
  };
  nextTask: AdaptiveTask;
}

export interface ScreenTimeStatus {
  rule: ScreenTimeRule;
  totalAllowedMinutes?: number;
  remainingMinutes: number;
  needsPositiveTransition: boolean;
}

export interface AnalyticsResponse {
  child: {
    id: string;
    nickname: string;
    ageGroup: string;
    currentDifficultyLevel: number;
  };
  summary: {
    totalTasksLast14Days: number;
    accuracyRate: number;
    avgReactionTimeMs: number;
    totalCallsLast14Days: number;
    avgCallSetupMs: number | null;
  };
  categoryStats: Record<
    string,
    { total: number; correct: number; accuracyRate: number; avgReactionTimeMs: number }
  >;
  developmentCurve: Array<{
    date: string;
    tasksCompleted: number;
    accuracyRate: number;
    avgReactionTimeMs: number;
    avgDifficultyLevel: number;
  }>;
  screenTime: ScreenTimeRule | null;
}
