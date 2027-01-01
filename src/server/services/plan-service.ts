import "server-only";

import { tripExists } from "@/features/trips/services/catalog";
import { logger } from "@/server/lib/logger";
import { defaultRepositories, TripNotFoundError, type Repositories } from "@/server/services/progress-service";
import { UnknownUserError } from "@/server/services/sharing-service";

/** Travel plan rules: one ordered list of trips per signed-in user. */
export function createPlanService(repositories: () => Repositories = defaultRepositories) {
  const users = () => repositories().users;
  return {
    /** Trip IDs in the user's order. IDs no longer in the catalogue are dropped. */
    async getPlan(userId: string): Promise<string[]> {
      const plan = await users().getPlan(userId);
      if (!plan) throw new UnknownUserError();
      return plan.filter(tripExists);
    },

    /** Replaces the plan. The caller validates shape (unique IDs, size); this checks the trips exist. */
    async setPlan(userId: string, tripIds: readonly string[]): Promise<string[]> {
      const unknown = tripIds.find((id) => !tripExists(id));
      if (unknown) throw new TripNotFoundError(unknown);
      const plan = await users().setPlan(userId, tripIds);
      if (!plan) throw new UnknownUserError();
      logger.info("plan.updated", { userId, trips: plan.length });
      return plan;
    },
  };
}

export const planService = createPlanService();
