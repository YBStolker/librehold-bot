import type {
  BuildTemplate,
  BuildingId,
  FarmFiltersPatch,
  Resources,
  UnitCounts,
  UnitId,
} from "./common.js";
import type { FarmTemplateKey, VillageGroup } from "./game.js";

export type SendOrderType = "attack" | "support";

export interface BuildingOrderInput {
  villageId: string;
  building: BuildingId;
}

export interface JobOrderInput {
  villageId: string;
  jobId: string;
}

export interface RecruitOrderInput {
  villageId: string;
  unit: UnitId;
  count: number;
}

export interface ResearchOrderInput {
  villageId: string;
  unit: UnitId;
}

export interface VillageOrderInput {
  villageId: string;
}

export interface SendOrderInput {
  originId: string;
  x: number;
  y: number;
  units: UnitCounts;
  type: SendOrderType;
  catapultTarget?: BuildingId;
}

export interface InterceptOrderInput {
  originId: string;
  commandId: string;
  units: UnitCounts;
  scout?: boolean;
}

export interface CommandOrderInput {
  commandId: string;
}

export interface WithdrawSupportOrderInput {
  hostId: string;
  homeId: string;
  /** Omitted withdraws everything. */
  units?: UnitCounts;
}

export interface ScheduleSendOrderInput {
  originId: string;
  x: number;
  y: number;
  units: UnitCounts;
  type: SendOrderType;
  catapultTarget?: BuildingId;
  mode: "sendAt" | "arriveAt";
  /** World time in ms when to send (sendAt) or arrive (arriveAt). */
  at: number;
  cancelAt?: number;
}

export interface IdOrderInput {
  id: string;
}

export interface SnipeOrderInput {
  commandIds: string[];
  fromVillageId: string;
  units: UnitCounts;
}

export interface TradeOrderInput {
  originId: string;
  targetId: string;
  amount: Resources;
}

export interface BuildPlanOrderInput {
  villageId: string;
  steps: BuildingId[];
}

export interface TemplateOrderInput {
  villageId: string;
  templateId: string;
}

export interface FarmTemplateOrderInput {
  key: FarmTemplateKey;
  units: UnitCounts;
}

export interface FarmSendOrderInput {
  originId: string;
  key: FarmTemplateKey;
  x: number;
  y: number;
}

export interface SendTemplateCInput {
  originId: string;
  x: number;
  y: number;
}

export interface HideFarmOrderInput {
  hide: boolean;
}

export interface AutoFarmOrderInput {
  enabled: boolean;
  /** Omit to keep the current list of auto-farm villages. */
  villageIds?: string[];
}

export interface MassBuildOrderInput {
  villageIds: string[];
  building: BuildingId;
}

export interface MassRecruitOrderInput {
  villageIds: string[];
  unit: UnitId;
  upTo: number;
}

export interface RenameVillageOrderInput {
  villageId: string;
  name: string;
}

export interface ReadReportsOrderInput {
  ids: string[];
  read: boolean;
}

export interface AllReportsOrderInput {
  skipAutoFarm?: boolean;
}

export interface ClaimQuestOrderInput {
  questId: string;
  villageId: string;
}

/** Request body of every order under `/api/v1/worlds/{wid}/orders/{name}`. */
export interface OrderRequests {
  build: BuildingOrderInput;
  demolish: BuildingOrderInput;
  "cancel-build": JobOrderInput;
  recruit: RecruitOrderInput;
  "cancel-recruit": JobOrderInput;
  research: ResearchOrderInput;
  "cancel-research": JobOrderInput;
  send: SendOrderInput;
  intercept: InterceptOrderInput;
  "cancel-command": CommandOrderInput;
  "withdraw-support": WithdrawSupportOrderInput;
  "schedule-send": ScheduleSendOrderInput;
  "cancel-scheduled": IdOrderInput;
  dodge: CommandOrderInput;
  snipe: SnipeOrderInput;
  mint: VillageOrderInput;
  trade: TradeOrderInput;
  "accept-trader": VillageOrderInput;
  "set-build-plan": BuildPlanOrderInput;
  "clear-build-plan": VillageOrderInput;
  "apply-build-template": TemplateOrderInput;
  "save-build-template": BuildTemplate;
  "delete-build-template": IdOrderInput;
  "set-farm-template": FarmTemplateOrderInput;
  "send-farm-template": FarmSendOrderInput;
  "send-template-c": SendTemplateCInput;
  "set-farm-filters": FarmFiltersPatch;
  "hide-farm-on-map": HideFarmOrderInput;
  "set-auto-farm": AutoFarmOrderInput;
  "save-group": VillageGroup;
  "delete-group": IdOrderInput;
  "mass-build": MassBuildOrderInput;
  "mass-recruit": MassRecruitOrderInput;
  "rename-village": RenameVillageOrderInput;
  "mark-reports-read": ReadReportsOrderInput;
  "mark-all-reports-read": AllReportsOrderInput;
  "delete-report": IdOrderInput;
  "delete-read-reports": AllReportsOrderInput;
  "claim-quest": ClaimQuestOrderInput;
}

/** Every order name the server accepts, sorted. */
export const ORDER_NAMES = [
  "accept-trader",
  "apply-build-template",
  "build",
  "cancel-build",
  "cancel-command",
  "cancel-recruit",
  "cancel-research",
  "cancel-scheduled",
  "claim-quest",
  "clear-build-plan",
  "delete-build-template",
  "delete-group",
  "delete-read-reports",
  "delete-report",
  "demolish",
  "dodge",
  "hide-farm-on-map",
  "intercept",
  "mark-all-reports-read",
  "mark-reports-read",
  "mass-build",
  "mass-recruit",
  "mint",
  "recruit",
  "rename-village",
  "research",
  "save-build-template",
  "save-group",
  "schedule-send",
  "send",
  "send-farm-template",
  "send-template-c",
  "set-auto-farm",
  "set-build-plan",
  "set-farm-filters",
  "set-farm-template",
  "snipe",
  "trade",
  "withdraw-support",
] as const satisfies readonly (keyof OrderRequests)[];

export type OrderName = (typeof ORDER_NAMES)[number];

type MissingOrderNames = Exclude<keyof OrderRequests, OrderName>;
const allOrderRequestsAreNamed: MissingOrderNames extends never ? true : never = true;
void allOrderRequestsAreNamed;
