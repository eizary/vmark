# 开发者集成指南

本指南说明开发者如何在代码中使用 VMark 的两类密钥。两者用途不同，不能混用。控制台的 Help → Developer integration 提供同一份要点的内置版本。

| 密钥 | 形态 | 用途 | 是否可以公开 |
| --- | --- | --- | --- |
| 校验密钥 | `VK-XXXX-XXXX-...`，32 位 Base32 字符 | 解码载体中的水印 | 否，仅限 CI 或服务端 |
| 许可证签名公钥 | PEM，Ed25519 SPKI | 在客户端离线校验许可证 | 是，随应用分发 |

校验密钥的明文只在创建时展示一次，之后无法再次获取；许可证签名公钥可随时从控制台复制。

## 一、在代码中使用校验密钥

校验密钥用于把载体中的整数序列还原为水印信息。它相当于解密密钥，泄露后任何人都能定位并剥离水印，因此只能在构建期或服务端使用，不得打进客户端。

### 1. 存放在 CI 密钥中

将校验密钥保存为流水线密钥，例如 `VMARK_VERIFY_KEY`，不要写进仓库、构建脚本或前端环境变量。

仓库自带一个 GitHub Action，会在流水线内自行构建扫描器并把结果写成 SARIF 报告，可直接接入代码扫描：

```yaml
permissions:
  contents: read
  security-events: write

steps:
  - uses: eizary/vmark/.github/actions/vmark-scan@main
    with:
      key: ${{ secrets.VMARK_VERIFY_KEY }}
      path: dist
      require: "true"
  - uses: github/codeql-action/upload-sarif@v3
    if: always()
    with:
      sarif_file: vmark-results.sarif
```

- `path` 可以是目录或单个文件，默认 `.`（整个工作区），支持源码、`.dll`、`.class`、`.pyc`、`.so` 等编译产物。
- `require: "true"` 表示未发现载体时以退出码 1 失败，可直接阻断发布；此时 `upload-sarif` 需要加 `if: always()` 才能照常上传报告。
- 输出：`findings`（命中数量）、`vmark-results.sarif`（SARIF 2.1.0，结果级别为 note）、`vmark-report.json`（JSON 明细）。

在仓库内也可以直接运行扫描器：

```bash
npm ci
npm run build -w @vmark/core -w @vmark/cli
node packages/cli/dist/index.js scan ./dist --key "$VMARK_VERIFY_KEY" --require --json > vmark-report.json
```

- `--sarif <file>` 额外写出 SARIF 2.1.0 报告，可直接用 `github/codeql-action/upload-sarif` 上传。
- `--require` 表示未发现载体时以退出码 1 失败，可直接阻断发布。
- `--json` 输出结构化结果，便于归档或二次处理。
- 目录会递归扫描；也可以只传单个文件。

### 2. 在 Node/TypeScript 代码中调用

在本仓库内可直接复用 `@vmark/core`：

```ts
import { scanText } from "@vmark/core";

const source = await readFile("src/Telemetry.cs", "utf8");
const result = scanText(source, [process.env.VMARK_VERIFY_KEY!]);

if (result.hits.length === 0) {
  throw new Error(`No watermark found (${result.candidates} candidates checked)`);
}

for (const hit of result.hits) {
  console.log({
    projectId: hit.payload.projectId,
    snippetId: hit.payload.snippetId,
    issuedAtMinutes: hit.payload.issuedAtMinutes,
    seq: hit.payload.snippetSeq,
    keyIndex: hit.keyIndex,
  });
}
```

`scanText(text, keys)` 的说明：

- `keys` 接受密钥字符串或已解析的 `Buffer`，可传多把以支持轮换。
- 返回 `{ candidates, hits }`：`candidates` 是疑似整数序列数量，`hits` 是成功解码的载体。
- `hit.payload` 字段：`version`、`flags`、`projectId`（数字序列）、`snippetId`、`issuedAtMinutes`（Unix 分钟）、`snippetSeq`。
- 解码成功即证明该载体由对应工作空间的密钥签发。

### 3. 通过 HTTP 接口校验

流水线不适合持有密钥时，可创建 API Key，让服务端代为扫描（把 `YOUR_HOST` 替换为控制台域名）：

```bash
curl -sS -X POST https://YOUR_HOST/api/v1/verify/files \
  -H "X-API-Key: <api-key>" \
  -H "Content-Type: application/json" \
  -d '{"files":[{"name":"Telemetry.cs","content":"..."}]}'
```

服务端使用数据库中的校验密钥解码，调用方无需接触密钥明文。

### 4. 不要用于客户端运行时自校验

把校验密钥嵌入客户端会直接泄露解码能力。客户端的完整性自校验只能作为辅助手段，不能替代构建期扫描与服务端校验。

## 二、在代码中使用许可证签名公钥

许可证是完全自包含的签名文本，客户端只需内置公钥即可离线校验，不需要连接服务端。

### 1. 获取公钥

- 控制台“许可证”页面的“签名公钥”卡片可直接复制 PEM。
- 公开接口 `GET /api/v1/licenses/public-keys` 返回全部密钥：

```json
{
  "keys": [
    {
      "kid": "1d9379f4c6ffd9d2",
      "publicKey": "-----BEGIN PUBLIC KEY-----\n...",
      "createdAt": "2026-12-30T00:00:00.000Z",
      "retiredAt": null,
      "active": true
    }
  ]
}
```

应用应内置全部公钥（或按 `kid` 建立映射），而不是只硬编码当前一把；轮换后旧许可证仍需可验证。

### 2. 许可证格式

```text
VM-LIC-1.<base64url(payload JSON)>.<base64url(Ed25519 signature)>
```

- 签名算法：Ed25519（PureEdDSA，无额外哈希参数）。
- 被签名的数据：ASCII 字节串 `VM-LIC-1.<payload 段>`，即前缀、点号和 payload 段，不包含最后的点号与签名段。
- `base64url` 不带 `=` 填充。
- `kid` 的计算方式：`sha256(公钥 PEM 去掉首尾空白)` 的十六进制前 16 位，用于在轮换后选择对应公钥。

payload 字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `v` | number | 格式版本，当前为 `1` |
| `lid` | string | 许可证 ID，用于吊销匹配 |
| `tid` | string | 签发的工作空间 ID |
| `pid` | string \| null | 关联项目 ID |
| `features` | string[] | 功能项 |
| `seats` | number | 席位数 |
| `iat` | number | 签发时间，Unix 秒 |
| `exp` | number | 到期时间，Unix 秒 |
| `fp` | string \| null | 机器指纹，为空表示不绑定机器 |
| `kid` | string | 签名密钥 ID |
| `av` | string \| null | 应用版本；旧许可证可能缺省 |

### 3. 校验顺序

按以下顺序检查，任一步失败立即拒绝：

1. 结构：按 `.` 分成 3 段且第一段为 `VM-LIC-1`。
2. 版本：`v === 1`。
3. 签名：用与 `kid` 对应的公钥验证签名。
4. 到期：`exp > 当前 Unix 秒`。
5. 指纹：仅当许可证带 `fp` 且调用方传入指纹时比较，两边都做归一化（去首尾空白、转小写、去除非 `0-9a-z` 字符）。
6. 版本闸门（可选）：`av` 低于项目当前最低支持版本时拒绝。
7. 吊销清单（可选，见下一节）：清单签名、`tid` 一致、清单未过期、`lid` 未命中。

先验签再读取字段，不要用未验签的 payload 做授权判断。

### 4. Node.js 示例（零依赖）

```js
const { verify } = require("node:crypto");

function normalizeFingerprint(value) {
  return value.trim().toLowerCase().replace(/[^0-9a-z]/g, "");
}

function verifyLicense(text, publicKeyPem, fingerprint = null) {
  const parts = text.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "VM-LIC-1") {
    throw new Error("malformed");
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    throw new Error("malformed");
  }
  if (payload.v !== 1) {
    throw new Error("unsupported_version");
  }

  const signed = Buffer.from(`${parts[0]}.${parts[1]}`, "ascii");
  const signature = Buffer.from(parts[2], "base64url");
  if (!verify(null, signed, publicKeyPem, signature)) {
    throw new Error("bad_signature");
  }

  if (payload.exp <= Math.floor(Date.now() / 1000)) {
    throw new Error("expired");
  }
  if (payload.fp && fingerprint) {
    if (normalizeFingerprint(payload.fp) !== normalizeFingerprint(fingerprint)) {
      throw new Error("fingerprint_mismatch");
    }
  }

  return payload;
}
```

Node 应用中也可以直接使用 `@vmark/core` 的 `verifyLicense(text, publicKeyPem, { fingerprint })`，返回值形如 `{ valid, reason, payload }`，`reason` 取值为 `malformed`、`unsupported_version`、`bad_signature`、`expired`、`fingerprint_mismatch`。

### 5. Python SDK（`vmark-license`）

Python 客户可安装 `sdk/python` 中的官方 SDK（包名 `vmark-license`，要求 Python 3.9+，唯一依赖 `cryptography`）。发布后可直接 `pip install vmark-license`；在仓库内开发时使用 `python -m pip install -e sdk/python`。

```bash
python -m pip install -e sdk/python
```

```python
from vmark_license import VerifyOptions, verify_license

keys_by_kid = {active_kid: active_pem, retired_kid: retired_pem}

result = verify_license(
    text,
    keys_by_kid,
    VerifyOptions(
        fingerprint=machine_id,
        minimum_version="1.5.0",
        status_list=status_list_text,
    ),
)

if not result.valid:
    raise RuntimeError(result.reason.value)
payload = result.payload
```

单密钥场景直接传 PEM 字符串：`verify_license(text, public_key_pem, options)`。SDK 复用同一份 `test-vectors/protocol-vectors.json`，可用 `python -m unittest discover -s sdk/python/tests` 验证；实现细节见 `sdk/python/src/vmark_license/verifier.py`。

### 6. Java 示例（Java 15+，含官方 SDK）

Java 客户可直接依赖官方 SDK：源代码位于 `sdk/java`，Maven 坐标 `io.github.eizary:vmark-license-sdk:0.1.0`，要求 Java 17+，运行时零依赖（Ed25519 使用 JDK，JSON 解析内置）。

```java
import dev.vmark.license.LicensePayload;
import dev.vmark.license.VerificationResult;
import dev.vmark.license.VmarkLicense;
import dev.vmark.license.VerifyOptions;

import java.util.Map;

Map<String, String> keysByKid = Map.of(activeKid, activePem, retiredKid, retiredPem);

VerificationResult result = VmarkLicense.verify(
    text,
    keysByKid,
    VerifyOptions.builder()
        .fingerprint(machineId)
        .minimumVersion("1.5.0")
        .statusList(statusListText)
        .build());

if (!result.isValid()) {
  throw new IllegalStateException(result.getReason().code());
}
LicensePayload payload = result.getPayload();
```

单密钥场景可使用 `VmarkLicense.verify(text, publicKeyPem, options)`。SDK 与其他语言共用 `test-vectors/protocol-vectors.json`，可用 `mvn -f sdk/java/pom.xml test` 验证。

下面是等价的、不依赖 SDK 的原生实现：

```java
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;

public final class LicenseVerifier {
    private static final ObjectMapper MAPPER = new ObjectMapper();

    public static JsonNode verify(String text, String pem, String fingerprint) throws Exception {
        String[] parts = text.trim().split("\\.");
        if (parts.length != 3 || !"VM-LIC-1".equals(parts[0])) {
            throw new IllegalStateException("malformed");
        }

        JsonNode payload = MAPPER.readTree(Base64.getUrlDecoder().decode(parts[1]));
        if (payload.path("v").asInt() != 1) {
            throw new IllegalStateException("unsupported_version");
        }

        String base64 = pem
            .replace("-----BEGIN PUBLIC KEY-----", "")
            .replace("-----END PUBLIC KEY-----", "")
            .replaceAll("\\s", "");
        PublicKey key = KeyFactory.getInstance("Ed25519")
            .generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(base64)));

        Signature verifier = Signature.getInstance("Ed25519");
        verifier.initVerify(key);
        verifier.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
        if (!verifier.verify(Base64.getUrlDecoder().decode(parts[2]))) {
            throw new IllegalStateException("bad_signature");
        }

        if (payload.path("exp").asLong() <= Instant.now().getEpochSecond()) {
            throw new IllegalStateException("expired");
        }

        JsonNode fp = payload.get("fp");
        if (fp != null && !fp.isNull() && fingerprint != null) {
            String expected = fp.asText().trim().toLowerCase().replaceAll("[^0-9a-z]", "");
            String actual = fingerprint.trim().toLowerCase().replaceAll("[^0-9a-z]", "");
            if (!expected.equals(actual)) {
                throw new IllegalStateException("fingerprint_mismatch");
            }
        }

        return payload;
    }
}
```

`Base64.getUrlDecoder()` 可直接解码不带填充的 base64url；Android 上请使用 API 26+ 的 `java.util.Base64`。

### 7. C# SDK（.NET 8+，NuGet）

C# 客户可依赖 `sdk/dotnet/VMark.License`（PackageId `VMark.License`，版本 0.1.0，目标框架 `net8.0`）。Ed25519 验签使用 BouncyCastle.Cryptography，其余逻辑不引入额外依赖。

```csharp
using VMark.License;

var keysByKid = new Dictionary<string, string>
{
    [activeKid] = activePem,
    [retiredKid] = retiredPem
};

VerificationResult result = VmarkLicense.Verify(
    text,
    keysByKid,
    new VerifyOptions
    {
        Fingerprint = machineId,
        MinimumVersion = "1.5.0",
        StatusList = statusListText
    });

if (!result.IsValid)
{
    throw new InvalidOperationException(result.Reason?.Code());
}
LicensePayload payload = result.Payload!;
```

单密钥场景使用 `VmarkLicense.Verify(text, publicKeyPem, options)`。SDK 复用同一份 `test-vectors/protocol-vectors.json`，可用 `dotnet test sdk/dotnet/VMark.License.Tests/VMark.License.Tests.csproj` 验证。

### 8. Go SDK（`github.com/eizary/vmark/sdk/go`）

Go 客户可直接使用官方 SDK（模块路径 `github.com/eizary/vmark/sdk/go`，要求 Go 1.21+，仅使用标准库）：

```go
import (
	"fmt"

	"github.com/eizary/vmark/sdk/go"
)

keysByKid := map[string]string{activeKid: activePEM, retiredKid: retiredPEM}

result := license.Verify(text, keysByKid, &license.VerifyOptions{
	Fingerprint:    machineID,
	MinimumVersion: "1.5.0",
	StatusList:     statusListText,
})
if !result.Valid {
	return fmt.Errorf("licence rejected: %s", result.Reason)
}
payload := result.Payload
```

单密钥场景使用 `license.VerifyWithKey(text, publicKeyPEM, options)`。SDK 复用同一份 `test-vectors/protocol-vectors.json`，可在 `sdk/go` 下执行 `go test ./...` 验证。

下面是等价的、仅依赖标准库的原生实现：

```go
package license

import (
	"crypto/ed25519"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"strings"
	"time"
)

func Verify(text, pemText, fingerprint string) (map[string]any, error) {
	parts := strings.Split(strings.TrimSpace(text), ".")
	if len(parts) != 3 || parts[0] != "VM-LIC-1" {
		return nil, errors.New("malformed")
	}

	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return nil, errors.New("malformed")
	}
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		return nil, errors.New("malformed")
	}
	if payload["v"].(float64) != 1 {
		return nil, errors.New("unsupported_version")
	}

	block, _ := pem.Decode([]byte(pemText))
	parsed, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		return nil, err
	}
	key, ok := parsed.(ed25519.PublicKey)
	if !ok {
		return nil, errors.New("bad_public_key")
	}

	signature, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil || !ed25519.Verify(key, []byte(parts[0]+"."+parts[1]), signature) {
		return nil, errors.New("bad_signature")
	}

	if int64(payload["exp"].(float64)) <= time.Now().Unix() {
		return nil, errors.New("expired")
	}

	// 指纹比较：去空白、转小写、去除非 0-9a-z 字符后再比较。
	return payload, nil
}
```

### 9. 状态清单与吊销

控制台“许可证”页面点击“生成列表”会得到签名清单，格式为：

```text
VM-LSL-1.<base64url(payload)>.<base64url(Ed25519 signature)>
```

签名对象同样是 `VM-LSL-1.<payload 段>`，使用同一把签名密钥。payload 字段：`v`、`tid`、`kid`、`seq`、`iat`、`exp`、`rev[{ lid, at, reason }]`。默认有效期为 7 天，过期后必须重新下载。

客户端在许可证校验通过后，按以下顺序处理清单：

```js
const listParts = listText.trim().split(".");
if (listParts[0] !== "VM-LSL-1") throw new Error("status_list_malformed");

const listPayload = JSON.parse(Buffer.from(listParts[1], "base64url").toString("utf8"));
const listSigned = Buffer.from(`${listParts[0]}.${listParts[1]}`, "ascii");
if (!verify(null, listSigned, publicKeyPem, Buffer.from(listParts[2], "base64url"))) {
  throw new Error("status_list_bad_signature");
}
if (listPayload.exp <= Math.floor(Date.now() / 1000)) {
  throw new Error("status_list_expired");
}
if (listPayload.tid !== payload.tid) {
  throw new Error("workspace_mismatch");
}
if (listPayload.rev.some((entry) => entry.lid === payload.lid)) {
  throw new Error("revoked");
}
```

清单不包含未吊销许可证，因此“未命中”代表有效；但必须同时校验清单签名、`tid` 和有效期，否则攻击者可以用旧清单或他工作空间的清单绕过吊销。

### 10. 版本闸门

若许可证带 `av`，可与项目当前最低支持版本比较。版本号按点分段转成整数逐段比较，缺失段按 `0` 处理：

```js
function compareVersions(left, right) {
  const a = left.split(".").map((part) => Number(part) || 0);
  const b = right.split(".").map((part) => Number(part) || 0);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

if (payload.av && compareVersions(payload.av, minimumSupportedVersion) < 0) {
  throw new Error("version_too_old");
}
```

最低支持版本来自项目发布页的“最低版本”，也可通过公开更新清单 `GET /api/v1/projects/<projectId>/releases/manifest` 获取。

### 11. 签名密钥轮换

- 轮换前先发布完整公钥集，并让已安装的客户端更新到包含新旧公钥的版本。
- 验签时按 payload 的 `kid` 选择公钥；`retiredAt` 不为空的密钥仍需保留。
- 旧许可证在到期前必须持续可验证，因此不要删除历史公钥。

### 12. 安全注意事项

- 只验签不检查 `exp`、或先读字段后验签，都是常见漏洞。
- 许可证文本可以明文传输和存储，它不含机密；但任何授权判断都必须基于验签后的 payload。
- 校验密钥和签名私钥不得进入客户端、前端 bundle 或公开仓库。
- 指纹由调用方自行采集，VMark 不规定采集方式；空指纹表示不绑定机器。
- 客户端时间可被篡改，离线过期判断只能防普通用户；如需更强控制，可结合在线心跳。

## 三、错误对照

| 错误 | 含义 | 处理 |
| --- | --- | --- |
| `malformed` | 分段或 JSON 不合法 | 确认许可证未被截断或换行污染 |
| `unsupported_version` | `v` 不是 1 | 升级客户端校验逻辑 |
| `bad_signature` | 签名不匹配 | 检查公钥与 `kid`、确认 PEM 未被改写 |
| `expired` | `exp` 已过 | 续期或重新签发 |
| `fingerprint_mismatch` | 指纹不一致 | 使用签发时绑定的机器，或签发不绑定机器的许可证 |
| `revoked` | 命中状态清单 | 重新签发 |
| `status_list_expired` | 清单过期 | 重新生成并分发清单 |
