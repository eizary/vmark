import { BadRequestException, Body, Controller, Get, Post, Query } from "@nestjs/common";

import { AuthContext, ClientIp, CurrentAuth } from "../common/auth";
import { parseLimit, optionalString, requireArray, requireString } from "../common/validate";
import { ArtifactFileInput, ScanFileInput, VerifyService } from "./verify.service";

const MAX_TOTAL_BYTES = 8 * 1024 * 1024;
const MAX_ARTIFACT_BYTES = 12 * 1024 * 1024;
const MAX_ARTIFACTS = 10;

function assertSize(files: ScanFileInput[]): void {
  const total = files.reduce((sum, file) => sum + file.content.length, 0);
  if (total > MAX_TOTAL_BYTES) {
    throw new BadRequestException("Payload is too large for one verification run");
  }
}

@Controller("verify")
export class VerifyController {
  constructor(private readonly verify: VerifyService) {}

  @Post("text")
  scanText(
    @CurrentAuth() auth: AuthContext,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    const text = requireString(body.text as string, "text", MAX_TOTAL_BYTES);
    const name = optionalString(body.filename, "filename", 200) ?? "pasted-source.txt";
    const files: ScanFileInput[] = [{ name, content: text }];
    assertSize(files);
    return this.verify.scan(auth.tenantId, files, "paste", ip);
  }

  @Post("files")
  scanFiles(
    @CurrentAuth() auth: AuthContext,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    const entries = requireArray(body.files, "files", 30);
    const files: ScanFileInput[] = entries.map((entry, index) => {
      const item = entry as Record<string, unknown>;
      const name = optionalString(item.name, "files[].name", 200) ?? `file-${index + 1}.txt`;
      if (typeof item.content !== "string" || item.content.length === 0) {
        throw new BadRequestException(`files[${index}].content is required`);
      }
      return { name, content: item.content };
    });
    if (files.length === 0) {
      throw new BadRequestException("files must not be empty");
    }
    assertSize(files);
    return this.verify.scan(auth.tenantId, files, "upload", ip);
  }

  @Post("binaries")
  scanBinaries(
    @CurrentAuth() auth: AuthContext,
    @Body() body: Record<string, unknown>,
    @ClientIp() ip: string
  ) {
    const entries = requireArray(body.files, "files", MAX_ARTIFACTS);
    const files: ArtifactFileInput[] = entries.map((entry, index) => {
      const item = entry as Record<string, unknown>;
      const name = optionalString(item.name, "files[].name", 200) ?? `artifact-${index + 1}.bin`;
      if (typeof item.data !== "string" || item.data.length === 0) {
        throw new BadRequestException(`files[${index}].data must be a base64 string`);
      }
      const data = Buffer.from(item.data, "base64");
      if (data.length === 0) {
        throw new BadRequestException(`files[${index}].data is not valid base64`);
      }
      return { name, data };
    });
    if (files.length === 0) {
      throw new BadRequestException("files must not be empty");
    }
    const total = files.reduce((sum, file) => sum + file.data.length, 0);
    if (total > MAX_ARTIFACT_BYTES) {
      throw new BadRequestException("Artifacts are too large for one verification run");
    }
    return this.verify.scanArtifacts(auth.tenantId, files, "artifact", ip);
  }

  @Get("history")
  history(@CurrentAuth() auth: AuthContext, @Query("limit") limit?: string) {
    return { items: this.verify.history(auth.tenantId, parseLimit(limit)) };
  }
}
