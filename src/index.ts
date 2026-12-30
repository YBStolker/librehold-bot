export * from "./types/index.js";
export * from "./intents/index.js";

export { ApiError, isApiError, type Blocker } from "./errors.js";
export {
  DEFAULT_BASE_URL,
  HttpClient,
  type FetchLike,
  type HttpClientOptions,
  type HttpMethod,
  type RequestOptions,
} from "./http.js";
export {
  LibreholdClient,
  createClient,
  type ClientOptions,
  type LibreholdClientOptions,
} from "./client.js";

export { AdminApi } from "./api/admin.js";
export { AuthApi } from "./api/auth.js";
export { HostingApi, type InviteCodeResult } from "./api/hosting.js";
export { InstantApi } from "./api/instant.js";
export {
  DEFAULT_LIVE_BACKOFF_MS,
  LiveApi,
  defaultWebSocketFactory,
  type LiveCloseInfo,
  type LiveConnection,
  type LiveOptions,
  type LiveWebSocketOptions,
  type WebSocketFactory,
  type WebSocketLike,
} from "./api/live.js";
export {
  bindOrderMethods,
  createOrderMethods,
  orderPath,
  type BoundOrderMethods,
  type OrderMethods,
} from "./api/orders.js";
export { PublicApi } from "./api/public.js";
export { ReportsApi } from "./api/reports.js";
export {
  WorldsApi,
  WorldSession,
  type MapRegion,
  type ReportQuery,
} from "./api/worlds.js";
export {
  AgentContext,
  DEFAULT_CACHE_TTL_MS,
  type AgentContextOptions,
  type CacheOptions,
  type ConquestCandidateOptions,
  type ConquestCandidateOwnerType,
} from "./agent/agent_context.js";
export {
  buildingCost,
  buildingMaxLevel,
  buildingPopulation,
  buildingRequirements,
  effectiveResearchLevel,
  researchCost,
  researchRequirements,
  unitCost,
  unitNeedsResearch,
  unitPopulation,
  villageCurrentPopulation,
  villageFreeMerchants,
  villageMaxPopulation,
  villageMaxStorage,
  villageMerchantsInTransit,
  villageMerchantsTotal,
  villageResearchCost,
  villageStats,
  villageUnitPopulation,
  type BuildingRequirement,
  type VillageStats,
} from "./agent/village_stats.js";
export {
  QUESTS,
  QUEST_BY_ID,
  type QuestDef,
  type QuestReward,
} from "./data/quests.js";
