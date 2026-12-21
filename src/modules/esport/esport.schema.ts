import { z } from "zod";
import { LEAGUES } from "../../lib/esport/types";

export const leagueParams = z.object({ league: z.enum(LEAGUES) });
