export interface UserUsage {
  id: string;
  lastUsageDate: string; // YYYY-MM-DD
  periodCount: number;
  isPremium: boolean;
}

export const FREE_WEEKLY_LIMIT = 60;
export const PRO_MONTHLY_LIMIT = 125;

const LOCAL_USAGE_KEY = 'auramd_local_usage_v1';

export const getStartOfWeek = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  d.setDate(d.getDate() - day);
  return d.toISOString().split('T')[0];
};

export const getStartOfMonth = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(1);
  return d.toISOString().split('T')[0];
};

export const validateUsagePeriod = (data: any): number => {
  if (!data) return 0;
  const isPremium = Boolean(data.isPremium);
  const currentPeriod = isPremium ? getStartOfMonth() : getStartOfWeek();

  if (data.lastUsageDate === currentPeriod) {
    return Number(data.count ?? data.dailyCount ?? 0);
  }
  return 0;
};

export const getNextResetDate = (): string => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const daysUntilSunday = 7 - day;
  const nextSunday = new Date(d);
  nextSunday.setDate(d.getDate() + (daysUntilSunday === 0 ? 7 : daysUntilSunday));
  return nextSunday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

function readLocalUsage(): { lastUsageDate: string; count: number; isPremium: boolean } {
  try {
    const raw = localStorage.getItem(LOCAL_USAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        lastUsageDate: String(parsed.lastUsageDate || getStartOfWeek()),
        count: Number(parsed.count ?? parsed.dailyCount ?? 0),
        isPremium: Boolean(parsed.isPremium),
      };
    }
  } catch {
    // ignore storage read error
  }
  return { lastUsageDate: getStartOfWeek(), count: 0, isPremium: false };
}

export const checkUsageLimit = async (
  _userId: string | null,
  _deviceId: string | null
): Promise<{ allowed: boolean; count: number; limit: number; isPremium: boolean; message?: string }> => {
  const data = readLocalUsage();
  const isPremium = data.isPremium;
  const count = validateUsagePeriod(data);
  const limit = isPremium ? PRO_MONTHLY_LIMIT : FREE_WEEKLY_LIMIT;

  if (count >= limit) {
    const periodName = isPremium ? 'monthly' : 'weekly';
    const nextReset = isPremium ? 'the 1st of next month' : 'next Sunday';
    return {
      allowed: false,
      count,
      limit,
      isPremium,
      message: `You've reached your ${periodName} limit of ${limit} clinical analyses. Your quota will reset on ${nextReset}.`,
    };
  }

  return {
    allowed: true,
    count,
    limit,
    isPremium,
  };
};

export const incrementUsage = async (_userId: string | null, _deviceId: string | null) => {
  const { count, isPremium } = await checkUsageLimit(null, null);
  const period = isPremium ? getStartOfMonth() : getStartOfWeek();
  const nextCount = count + 1;

  try {
    localStorage.setItem(
      LOCAL_USAGE_KEY,
      JSON.stringify({
        lastUsageDate: period,
        count: nextCount,
        isPremium,
      })
    );
  } catch {
    // ignore storage write error
  }
};
