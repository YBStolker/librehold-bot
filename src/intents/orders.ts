import type {
  BuildTemplate,
  FarmFiltersPatch,
} from "../types/common.js";
import type { VillageGroup } from "../types/game.js";
import type {
  AllReportsOrderInput,
  AutoFarmOrderInput,
  BuildPlanOrderInput,
  BuildingOrderInput,
  ClaimQuestOrderInput,
  CommandOrderInput,
  FarmSendOrderInput,
  FarmTemplateOrderInput,
  HideFarmOrderInput,
  IdOrderInput,
  InterceptOrderInput,
  JobOrderInput,
  MassBuildOrderInput,
  MassRecruitOrderInput,
  ReadReportsOrderInput,
  RecruitOrderInput,
  RenameVillageOrderInput,
  ResearchOrderInput,
  ScheduleSendOrderInput,
  SendOrderInput,
  SendTemplateCInput,
  SnipeOrderInput,
  TemplateOrderInput,
  TradeOrderInput,
  VillageOrderInput,
  WithdrawSupportOrderInput,
} from "../types/orders.js";
import { OrderIntent } from "./base.js";

// Every player order under POST /api/v1/worlds/{wid}/orders/{name}, one intent class each.
// Constructors take only the order body; execute(context) fills in the context's world id and token.

export class AcceptTraderIntent extends OrderIntent<"accept-trader"> {
  constructor(body: VillageOrderInput) {
    super("accept-trader", body);
  }
}

export class ApplyBuildTemplateIntent extends OrderIntent<"apply-build-template"> {
  constructor(body: TemplateOrderInput) {
    super("apply-build-template", body);
  }
}

export class BuildIntent extends OrderIntent<"build"> {
  constructor(body: BuildingOrderInput) {
    super("build", body);
  }
}

export class CancelBuildIntent extends OrderIntent<"cancel-build"> {
  constructor(body: JobOrderInput) {
    super("cancel-build", body);
  }
}

export class CancelCommandIntent extends OrderIntent<"cancel-command"> {
  constructor(body: CommandOrderInput) {
    super("cancel-command", body);
  }
}

export class CancelRecruitIntent extends OrderIntent<"cancel-recruit"> {
  constructor(body: JobOrderInput) {
    super("cancel-recruit", body);
  }
}

export class CancelResearchIntent extends OrderIntent<"cancel-research"> {
  constructor(body: JobOrderInput) {
    super("cancel-research", body);
  }
}

export class CancelScheduledIntent extends OrderIntent<"cancel-scheduled"> {
  constructor(body: IdOrderInput) {
    super("cancel-scheduled", body);
  }
}

export class ClaimQuestIntent extends OrderIntent<"claim-quest"> {
  constructor(body: ClaimQuestOrderInput) {
    super("claim-quest", body);
  }
}

export class ClearBuildPlanIntent extends OrderIntent<"clear-build-plan"> {
  constructor(body: VillageOrderInput) {
    super("clear-build-plan", body);
  }
}

export class DeleteBuildTemplateIntent extends OrderIntent<"delete-build-template"> {
  constructor(body: IdOrderInput) {
    super("delete-build-template", body);
  }
}

export class DeleteGroupIntent extends OrderIntent<"delete-group"> {
  constructor(body: IdOrderInput) {
    super("delete-group", body);
  }
}

export class DeleteReadReportsIntent extends OrderIntent<"delete-read-reports"> {
  constructor(body: AllReportsOrderInput = {}) {
    super("delete-read-reports", body);
  }
}

export class DeleteReportIntent extends OrderIntent<"delete-report"> {
  constructor(body: IdOrderInput) {
    super("delete-report", body);
  }
}

export class DemolishIntent extends OrderIntent<"demolish"> {
  constructor(body: BuildingOrderInput) {
    super("demolish", body);
  }
}

export class DodgeIntent extends OrderIntent<"dodge"> {
  constructor(body: CommandOrderInput) {
    super("dodge", body);
  }
}

export class HideFarmOnMapIntent extends OrderIntent<"hide-farm-on-map"> {
  constructor(body: HideFarmOrderInput) {
    super("hide-farm-on-map", body);
  }
}

export class InterceptIntent extends OrderIntent<"intercept"> {
  constructor(body: InterceptOrderInput) {
    super("intercept", body);
  }
}

export class MarkAllReportsReadIntent extends OrderIntent<"mark-all-reports-read"> {
  constructor(body: AllReportsOrderInput = {}) {
    super("mark-all-reports-read", body);
  }
}

export class MarkReportsReadIntent extends OrderIntent<"mark-reports-read"> {
  constructor(body: ReadReportsOrderInput) {
    super("mark-reports-read", body);
  }
}

export class MassBuildIntent extends OrderIntent<"mass-build"> {
  constructor(body: MassBuildOrderInput) {
    super("mass-build", body);
  }
}

export class MassRecruitIntent extends OrderIntent<"mass-recruit"> {
  constructor(body: MassRecruitOrderInput) {
    super("mass-recruit", body);
  }
}

export class MintIntent extends OrderIntent<"mint"> {
  constructor(body: VillageOrderInput) {
    super("mint", body);
  }
}

export class RecruitIntent extends OrderIntent<"recruit"> {
  constructor(body: RecruitOrderInput) {
    super("recruit", body);
  }
}

export class RenameVillageIntent extends OrderIntent<"rename-village"> {
  constructor(body: RenameVillageOrderInput) {
    super("rename-village", body);
  }
}

export class ResearchIntent extends OrderIntent<"research"> {
  constructor(body: ResearchOrderInput) {
    super("research", body);
  }
}

export class SaveBuildTemplateIntent extends OrderIntent<"save-build-template"> {
  constructor(body: BuildTemplate) {
    super("save-build-template", body);
  }
}

export class SaveGroupIntent extends OrderIntent<"save-group"> {
  constructor(body: VillageGroup) {
    super("save-group", body);
  }
}

export class ScheduleSendIntent extends OrderIntent<"schedule-send"> {
  constructor(body: ScheduleSendOrderInput) {
    super("schedule-send", body);
  }
}

export class SendIntent extends OrderIntent<"send"> {
  constructor(body: SendOrderInput) {
    super("send", body);
  }
}

export class SendFarmTemplateIntent extends OrderIntent<"send-farm-template"> {
  constructor(body: FarmSendOrderInput) {
    super("send-farm-template", body);
  }
}

export class SendTemplateCIntent extends OrderIntent<"send-template-c"> {
  constructor(body: SendTemplateCInput) {
    super("send-template-c", body);
  }
}

export class SetAutoFarmIntent extends OrderIntent<"set-auto-farm"> {
  constructor(body: AutoFarmOrderInput) {
    super("set-auto-farm", body);
  }
}

export class SetBuildPlanIntent extends OrderIntent<"set-build-plan"> {
  constructor(body: BuildPlanOrderInput) {
    super("set-build-plan", body);
  }
}

export class SetFarmFiltersIntent extends OrderIntent<"set-farm-filters"> {
  constructor(body: FarmFiltersPatch = {}) {
    super("set-farm-filters", body);
  }
}

export class SetFarmTemplateIntent extends OrderIntent<"set-farm-template"> {
  constructor(body: FarmTemplateOrderInput) {
    super("set-farm-template", body);
  }
}

export class SnipeIntent extends OrderIntent<"snipe"> {
  constructor(body: SnipeOrderInput) {
    super("snipe", body);
  }
}

export class TradeIntent extends OrderIntent<"trade"> {
  constructor(body: TradeOrderInput) {
    super("trade", body);
  }
}

export class WithdrawSupportIntent extends OrderIntent<"withdraw-support"> {
  constructor(body: WithdrawSupportOrderInput) {
    super("withdraw-support", body);
  }
}
