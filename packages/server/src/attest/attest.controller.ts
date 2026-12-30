import { Body, Controller, Post } from "@nestjs/common";

import { ClientIp, Public } from "../common/auth";
import { AttestService } from "./attest.service";

@Controller("attest")
export class AttestController {
  constructor(private readonly attestService: AttestService) {}

  @Public()
  @Post()
  attest(@Body() body: Record<string, unknown>, @ClientIp() ip: string) {
    return this.attestService.attest(body, ip);
  }

  @Public()
  @Post("verify")
  verify(@Body() body: Record<string, unknown>) {
    return this.attestService.verifyToken(body);
  }
}
