import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

import { AttestController } from "./attest/attest.controller";
import { AttestService } from "./attest/attest.service";
import { ActivationsController } from "./activations/activations.controller";
import { ActivationsService } from "./activations/activations.service";
import { AuditController } from "./audit/audit.controller";
import { AuthController } from "./auth/auth.controller";
import { AuthService } from "./auth/auth.service";
import { AuditService } from "./common/audit.service";
import { AuthGuard } from "./common/auth";
import { HealthController } from "./common/health.controller";
import { QuotaService } from "./common/quota.service";
import { RateLimitGuard } from "./common/rate-limit";
import { DbService } from "./db";
import { KeysController } from "./keys/keys.controller";
import { KeysService } from "./keys/keys.service";
import { LicensesController } from "./licenses/licenses.controller";
import { LicensesService } from "./licenses/licenses.service";
import { ProjectsController } from "./projects/projects.controller";
import { ProjectsService } from "./projects/projects.service";
import { ReleasesController } from "./releases/releases.controller";
import { ReleasesService } from "./releases/releases.service";
import { SnippetsController } from "./snippets/snippets.controller";
import { SnippetsService } from "./snippets/snippets.service";
import { TenantController } from "./tenant/tenant.controller";
import { TenantService } from "./tenant/tenant.service";
import { VerifyController } from "./verify/verify.controller";
import { VerifyService } from "./verify/verify.service";

@Module({
  controllers: [
    HealthController,
    AuthController,
    TenantController,
    ProjectsController,
    ReleasesController,
    KeysController,
    SnippetsController,
    VerifyController,
    AttestController,
    AuditController,
    LicensesController,
    ActivationsController,
  ],
  providers: [
    DbService,
    AuditService,
    QuotaService,
    KeysService,
    AuthService,
    TenantService,
    ProjectsService,
    ReleasesService,
    SnippetsService,
    VerifyService,
    AttestService,
    LicensesService,
    ActivationsService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
})
export class AppModule {}
