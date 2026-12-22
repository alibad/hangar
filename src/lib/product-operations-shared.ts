export type ProductAccount = {
  id: string;
  displayName: string | null;
  maskedEmail: string | null;
  avatar: boolean;
  joined: string | null;
  lastSignIn: string | null;
  onboarding: boolean | null;
  learning: { lessons: number | null; quizzes: number | null } | null;
  feedback: { reports: number; open: number; latest: string | null } | null;
  recentSignals: { label: string; at: string }[] | null;
};

export type ProductEvent = {
  key: string;
  label: string;
  description: string;
  count: number;
  accounts: number;
  latest: string | null;
};

export type ProductOperations = {
  checkedAt: string;
  from: string;
  users: { items: ProductAccount[]; limited: boolean } | null;
  events: { total: number; limited: boolean; other: number; items: ProductEvent[] } | null;
  errors: { users?: string; events?: string; feedback?: string };
};
