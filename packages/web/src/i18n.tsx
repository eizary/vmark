import { ReactNode, createContext, useContext, useEffect, useMemo, useState } from "react";

export type Locale = "en" | "zh";

export type TranslateParams = Record<string, string | number>;
export type Translate = (key: string, params?: TranslateParams) => string;

const STORAGE_KEY = "vmark.locale";

/**
 * English source text is the message key, so a missing translation falls back
 * to readable English instead of a placeholder. Entries are grouped per area.
 */
const ZH: Record<string, string> = {
  // Shell
  "Overview": "概览",
  "Projects": "项目",
  "Verify": "校验",
  "Keys": "密钥",
  "Licenses": "许可证",
  "Audit log": "审计日志",
  "Settings": "设置",
  "Provenance console": "溯源控制台",
  "Workspace": "工作空间",
  "Sign out": "退出登录",
  "Website": "官网",
  "Previous": "上一页",
  "Next": "下一页",
  "Page {page} of {pages}": "第 {page} / {pages} 页",
  "{from}-{to} of {total}": "第 {from}–{to} 条，共 {total} 条",
  "Change password": "修改密码",
  "Other sessions are signed out after the change.": "修改后其他登录会话将自动失效。",
  "Current password": "当前密码",
  "New password": "新密码",
  "Confirm new password": "确认新密码",
  "Update password": "更新密码",
  "Updating...": "更新中...",
  "The new passwords do not match": "两次输入的新密码不一致",
  "Password changed. Other sessions were signed out.": "密码已修改，其他会话已自动退出。",
  "Could not change the password": "无法修改密码",
  "Reset password": "重置密码",
  "Share this password reset link": "分享此密码重置链接",
  "It can be used once and cannot be shown again. Valid until {date}.":
    "链接仅可使用一次，且不会再次显示。有效期至 {date}。",
  "Send it to {email}.": "请发送给 {email}。",
  "Could not create a reset link": "无法生成重置链接",
  "Choose a new password": "设置新密码",
  "This link can be used once.": "该链接仅可使用一次。",
  "Back to sign in": "返回登录",
  "Could not reset the password": "无法重置密码",
  "Forgot your password? Ask a workspace owner or admin for a reset link.":
    "忘记密码？请联系工作空间所有者或管理员生成重置链接。",
  "Language": "语言",

  // Shared components
  "Copy": "复制",
  "Copied": "已复制",
  "Copy code": "复制代码",
  "Download": "下载",
  "Cancel": "取消",
  "Confirm": "确认",
  "carrier": "载体",
  "Loading": "加载中",
  "Something went wrong": "出了点问题",

  // Status values (rendered through t at the render site)
  "active": "有效",
  "revoked": "已吊销",
  "expired": "已过期",
  "released": "已释放",
  "live": "在线",
  "pending": "待处理",
  "owner": "所有者",
  "admin": "管理员",
  "member": "成员",

  // Login
  "Workspace created": "工作空间已创建",
  "This is your verification key. It is stored sealed on the server and shown in full only once. Keep it with your build pipeline - it is the only way to decode carriers issued under this workspace.":
    "这是你的校验密钥。它在服务器上以密封形式保存，且只在此处完整显示一次。请将它交给构建流水线——这是解码本工作空间所签发载体的唯一途径。",
  "Store this key now": "请立即保存此密钥",
  "Without it, carriers stay unreadable - which is exactly how they are meant to look.": "没有它，载体将无法解读——这正是它们本该呈现的样子。",
  "Copy key": "复制密钥",
  "You can issue additional keys from the Keys page later.": "之后你可以在「密钥」页面签发更多密钥。",
  "Continue to console": "进入控制台",
  "Sign in": "登录",
  "Create a workspace": "创建工作空间",
  "Issue carriers for your builds and verify them with your key.": "为你的构建签发载体，并用你的密钥进行校验。",
  "One workspace, one verification key, one place to check provenance.": "一个工作空间，一个校验密钥，一处检查溯源。",
  "Workspace name": "工作空间名称",
  "Acme Software": "示例软件公司",
  "Email": "邮箱",
  "Password": "密码",
  "At least 8 characters.": "至少 8 个字符。",
  "Working...": "处理中...",
  "Create workspace": "创建工作空间",
  "No workspace yet?": "还没有工作空间？",
  "Create one": "立即创建",

  // Invite
  "The passwords do not match": "两次输入的密码不一致",
  "Could not accept the invitation": "无法接受邀请",
  "Invitation link is incomplete": "邀请链接不完整",
  "Ask the workspace owner to send the invitation again.": "请联系工作空间所有者重新发送邀请。",
  "The link is missing its token.": "链接中缺少令牌。",
  "Go to sign in": "前往登录",
  "Join the workspace": "加入工作空间",
  "Choose a password for your account. The invitation is single use and expires after seven days.":
    "为你的账号设置密码。邀请仅可使用一次，并在七天后过期。",
  "Confirm password": "确认密码",
  "Joining...": "正在加入...",
  "Accept invitation": "接受邀请",
  "Already registered?": "已经注册过？",
  "Already have an account?": "已有账号？",

  // Dashboard
  "{name} - workspace since {date}": "{name} - 工作空间创建于 {date}",
  "Loading workspace": "正在加载工作空间",
  "Verify source": "校验源码",
  "New project": "新建项目",
  "Could not load overview": "无法加载概览",
  "Carriers issued": "已签发载体",
  "Repositories with issued carriers": "已签发载体的代码仓库",
  "Each carrier encodes one record": "每个载体编码一条记录",
  "Verification runs": "校验运行",
  "Source scans and uploads": "源码扫描与上传",
  "Runs with a hit": "有命中的运行",
  "Runs that decoded at least one carrier": "至少解码出一个载体的运行",
  "Recent verification runs": "最近的校验运行",
  "Every scan is recorded with the requesting address.": "每次扫描都会连同请求地址一并记录。",
  "No verification runs yet": "还没有校验运行",
  "Paste a source file or upload a build output to check for a carrier.": "粘贴源码文件或上传构建产物，以查找其中的载体。",
  "Run first verification": "运行首次校验",
  "{count} candidates": "{count} 个候选",
  "{count} hits": "{count} 个命中",
  "How a carrier works": "载体的工作原理",
  "Nothing secret is shipped, nothing obvious is added.": "不携带任何机密，也不添加任何显眼内容。",
  "A carrier is a small, unused helper that fits the language it is issued for. The payload is folded into a table of tuning constants, so the file reads like ordinary code.":
    "载体是一段小巧、未被调用的辅助代码，外观与它面向的语言相符。载荷被折叠进一张调优常量表中，因此文件读起来就像普通代码。",
  "Only the key that issued the carrier can reverse the constants into a record. Without the key the same bytes are indistinguishable from any other numeric table.":
    "只有签发该载体的密钥才能把常量还原成记录。没有密钥，这些字节与任何其他数值表都无法区分。",
  "The six byte authentication tag covers the record, so a modified constant makes the carrier unreadable instead of silently valid.":
    "六字节认证标签覆盖整条记录，因此被改动的常量会让载体无法解读，而不是静默通过。",

  // Projects
  "Project": "项目",
  "Every project holds the carriers issued for one codebase.": "每个项目保存着为某个代码库签发的载体。",
  "Close": "关闭",
  "Pick the language your carriers will be shaped for.": "选择载体将要面向的语言。",
  "Project name": "项目名称",
  "Billing service": "计费服务",
  "Note (optional)": "备注（可选）",
  "Issued for the 4.x desktop build": "为 4.x 桌面版签发",
  "Creating...": "正在创建...",
  "Create project": "创建项目",
  "Could not create the project": "无法创建项目",
  "Could not delete the project": "无法删除项目",
  "Delete \"{name}\"? Carriers already shipped keep working, but the record disappears from this console.":
    "删除“{name}”？已发布的载体仍可继续工作，但该记录将从此控制台消失。",
  "Loading projects": "正在加载项目",
  "No projects yet": "还没有项目",
  "Create a project to issue your first carrier.": "创建一个项目，签发你的第一个载体。",
  "Carriers": "载体",
  "Last issue": "最近签发",
  "Actions": "操作",
  "serial #{serial}": "序列号 #{serial}",
  "Open": "打开",
  "Delete": "删除",
  "Delete project": "删除项目",

  // Project detail
  "Back": "返回",
  "Back to projects": "返回项目列表",
  "{language} - project serial #{serial} - {count} carriers": "{language} - 项目序列号 #{serial} - {count} 个载体",
  "Issue a carrier": "签发载体",
  "The carrier is inert code. Drop it into the project once and keep it in version control.":
    "载体是一段无副作用的代码。把它放入项目一次，并纳入版本控制。",
  "Shown in verification reports.": "会显示在校验报告中。",
  "Desktop build 4.2": "桌面版 4.2",
  "Issuing...": "正在签发...",
  "Issue carrier": "签发载体",
  "Could not issue a carrier": "无法签发载体",
  "A new verification key was created for this workspace": "已为此工作空间创建新的校验密钥",
  "Carrier #{serial} issued": "载体 #{serial} 已签发",
  "Place this file next to your other helpers. Nothing calls it, so behaviour does not change. Keep it out of dead-code removal lists so it survives your build.":
    "将此文件放在其他辅助代码旁边。没有任何代码调用它，因此行为不会改变。请勿把它列入死代码清理列表，以便它在构建中保留下来。",
  "Releases": "版本发布",
  "Activation and heartbeats only accept the latest published version. Revoking older licenses frees their seats and forces stale clients to update.":
    "激活与心跳只接受最新发布的版本。吊销旧许可证可释放其席位，并促使过期的客户端更新。",
  "Version": "版本",
  "Numeric, for example 1.2.3": "数字形式，例如 1.2.3",
  "Min version": "最低版本",
  "Clients below this must update": "低于该版本的客户端必须更新",
  "Release notes": "发布说明",
  "Optional, shown by the update manifest": "可选，更新清单中展示",
  "Download URL": "下载地址",
  "Optional, must start with http": "可选，需以 http 开头",
  "Revoke licenses issued for older versions": "吊销为旧版本签发的许可证",
  "Publishing...": "正在发布...",
  "Publish release": "发布版本",
  "Could not publish the release": "无法发布版本",
  "{version} published. {count} older licenses were revoked and their seats released.":
    "{version} 已发布。{count} 个旧许可证被吊销，其席位已释放。",
  "{version} published.": "{version} 已发布。",
  "Revoked": "已吊销",
  "Published": "发布时间",
  "By": "操作人",
  "No releases yet": "还没有发布版本",
  "Publish a version to start gating clients.": "发布一个版本，开始对客户端进行版本限制。",
  "Carrier #{serial}": "载体 #{serial}",
  "{file} - issued {date}": "{file} - 签发于 {date}",
  "Could not load the carrier": "无法加载载体",
  "Revoke carrier": "吊销载体",
  "Revoke carrier #{serial}? The code stays decodable, but this console will report it as revoked.":
    "吊销载体 #{serial}？代码仍可解码，但本控制台会将其标记为已吊销。",
  "Could not revoke the carrier": "无法吊销该载体",
  "File": "文件",
  "Issued": "签发时间",
  "Status": "状态",
  "No carriers yet": "还没有载体",
  "Issue one above to get started.": "在上方签发一个即可开始。",
  "View": "查看",
  "Revoke": "吊销",

  // Keys
  "Verification keys": "校验密钥",
  "Keys decode carriers. They are stored sealed, and the full value is shown only at creation time.":
    "密钥用于解码载体。它们以密封形式存储，完整值只在创建时显示。",
  "Issue a new key": "签发新密钥",
  "Rotate keys without losing access to carriers you already shipped.": "轮换密钥，同时不失去对已发布载体的访问。",
  "Key label": "密钥标签",
  "Release pipeline 2026": "发布流水线 2026",
  "Create key": "创建密钥",
  "Could not create a key": "无法创建密钥",
  "Copy this key now": "请立即复制此密钥",
  "It cannot be displayed again. Store it in your build environment, not in source control.":
    "它无法再次显示。请保存在构建环境中，不要提交到源码管理。",
  "Loading keys": "正在加载密钥",
  "No keys yet": "还没有密钥",
  "A key is created automatically with your first carrier.": "签发第一个载体时会自动创建密钥。",
  "Key": "密钥",
  "Label": "标签",
  "Created": "创建时间",
  "Retire": "停用",
  "Retire key": "停用密钥",
  "Retire {hint}? Carriers issued with it stay readable, but it should not be used for new code.":
    "停用 {hint}？用它签发的载体仍可解读，但不应再用于新代码。",
  "Could not retire the key": "无法停用该密钥",

  // Verify
  "Decode carriers with the workspace keys. Source never leaves the request, and results are logged.":
    "使用工作空间密钥解码载体。源码不会离开本次请求，结果会被记录。",
  "Verification error": "校验出错",
  "Scan source or build output": "扫描源码或构建产物",
  "Attach several files, or paste a single one. Text files only - bundles and minified output work too.":
    "可附加多个文件，也可粘贴单个文件。仅支持文本文件——打包产物与压缩后的输出同样适用。",
  "File name (for pasted text)": "文件名（用于粘贴的文本）",
  "Attach files": "附加文件",
  "Pasted source": "粘贴的源码",
  "Paste one file here, or attach files above.": "在此粘贴一个文件，或在上方附加文件。",
  "Attached": "已附加",
  "Size": "大小",
  "Remove": "移除",
  "{count} chars": "{count} 个字符",
  "Scanning...": "正在扫描...",
  "Run verification": "开始校验",
  "Paste a source file or attach one to scan.": "请粘贴或附加一个源码文件以进行扫描。",
  "Verification failed": "校验失败",
  "Attestation failed": "认证失败",
  "Token check failed": "令牌检查失败",
  "Scan a build artifact": "扫描构建产物",
  "Compiled assemblies, class files and bytecode modules keep the carrier in their constants. The artifact is inspected, never executed.":
    "编译后的程序集、类文件和字节码模块会把载体保留在常量中。产物只会被检查，绝不会被执行。",
  "Attach artifacts": "附加产物",
  "Size limit": "大小限制",
  "Up to 10 files, 12 MB in total.": "最多 10 个文件，总计 12 MB。",
  "Artifact": "产物",
  "Verify artifacts": "校验产物",
  "Verification report": "校验报告",
  "{files} file(s) - {tables} numeric tables inspected - {matches} carrier(s) decoded":
    "{files} 个文件 - 检查了 {tables} 张数值表 - 解码出 {matches} 个载体",
  "{count} keys tried": "已尝试 {count} 个密钥",
  "{count} carrier(s)": "{count} 个载体",
  "No carrier for this workspace was found in this file.": "此文件中未找到属于本工作空间的载体。",
  "recorded carrier": "已记录载体",
  "unknown carrier": "未知载体",
  "carrier #{serial}": "载体 #{serial}",
  "integrity {value}": "完整性 {value}",
  "not issued by this deployment": "并非由本部署签发",
  "{name} (serial #{serial})": "{name}（序列号 #{serial}）",
  "Container": "容器",
  "Issued at": "签发时间",
  "Issue sequence": "签发序号",
  "Verification key": "校验密钥",
  "Record status": "记录状态",
  "Note": "备注",
  "Runtime attestation": "运行时认证",
  "Your application calls this endpoint at start-up to prove it holds the key.": "你的应用在启动时调用此接口，以证明自己持有密钥。",
  "Device fingerprint (optional)": "设备指纹（可选）",
  "machine-id or install id": "机器 ID 或安装 ID",
  "Request token": "请求令牌",
  "Key accepted": "密钥已接受",
  "Key rejected": "密钥被拒绝",
  "{key} - expires {date}": "{key} - 过期时间 {date}",
  "Inspect an attestation token": "检查认证令牌",
  "Paste a token to confirm it was issued by this deployment.": "粘贴令牌以确认它由本部署签发。",
  "Token": "令牌",
  "Inspect token": "检查令牌",
  "Token is valid": "令牌有效",
  "Token rejected": "令牌被拒绝",
  "workspace {id} - expires {date}": "工作空间 {id} - 过期时间 {date}",

  // Licenses
  "Ed25519 signed licences your customer applications can verify offline, without calling this server.":
    "由 Ed25519 签名的许可证，客户应用可离线校验，无需调用本服务器。",
  "Issue a license": "签发许可证",
  "The license text is signed with the workspace signing key.": "许可证文本由工作空间签名密钥签名。",
  "No project": "无项目",
  "Features": "功能",
  "Comma separated, optional": "以逗号分隔，可留空",
  "desktop, offline": "桌面端、离线",
  "Seats": "席位数",
  "Valid days": "有效天数",
  "App version": "应用版本",
  "Optional, defaults to the latest project release": "可选，默认为项目最新发布的版本",
  "Fingerprint": "指纹",
  "Optional, locks the license to a machine": "可选，将许可证绑定到一台机器",
  "Signing...": "正在签名...",
  "Issue license": "签发许可证",
  "Could not issue the license": "无法签发许可证",
  "{lid} is ready": "{lid} 已就绪",
  "Deliver this text with the product. It carries no secret, only a signature your application can check with the public key.":
    "将此文本随产品一同交付。它不包含任何机密，只包含一个你的应用可用公钥校验的签名。",
  "Copy license": "复制许可证",
  "Signing public key": "签名公钥",
  "Ship this key with your verifier. It can check signatures but cannot create them.":
    "将此密钥随校验器一起分发。它能校验签名，但无法生成签名。",
  "Key ID": "密钥 ID",
  "Active": "启用中",
  "Retired": "已退役",
  "Publish every key below so offline verifiers accept licenses issued before a rotation.":
    "发布下方所有密钥，使离线校验器仍能接受轮换前签发的许可证。",
  "Rotate key": "轮换密钥",
  "Rotating...": "正在轮换...",
  "Rotate signing key": "轮换签名密钥",
  "New licenses will be signed with a fresh key. Earlier keys are retired but stay published, so licenses already delivered keep verifying.":
    "新许可证将使用新密钥签名。旧密钥会被标记为退役但仍继续发布，因此已交付的许可证仍可校验。",
  "Signing key rotated to {kid}. Licenses signed with earlier keys keep verifying.":
    "签名密钥已轮换为 {kid}。使用旧密钥签发的许可证仍可继续校验。",
  "Could not rotate the signing key": "无法轮换签名密钥",
  "Loading public key": "正在加载公钥",
  "Revocation status list": "吊销状态列表",
  "Signed snapshot of revoked licenses. Ship it next to your verifier so revoked licenses are rejected offline.":
    "已吊销许可证的签名快照。将它随校验器一起分发，以便离线拒绝已吊销的许可证。",
  "{count} revoked": "{count} 个已吊销",
  "Refresh list": "刷新列表",
  "Generate list": "生成列表",
  "No status list generated": "尚未生成状态列表",
  "Generate a snapshot whenever revocations change, then redistribute it with your product.":
    "每当吊销情况发生变化时生成一份快照，然后随产品重新分发。",
  "Valid until {date}": "有效期至 {date}",
  "Sequence {seq}": "序列号 {seq}",
  "Copy list": "复制列表",
  "Loading licenses": "正在加载许可证",
  "No licenses yet": "还没有许可证",
  "Issue one to give a customer a signed, verifiable license.": "签发一个，为客户提供可校验的签名许可证。",
  "License": "许可证",
  "Expires": "到期时间",
  "{lid} revoked. Offline verifiers will reject it once they check the licence status.":
    "{lid} 已吊销。离线校验器在检查许可证状态后会拒绝它。",
  "Could not revoke the license": "无法吊销许可证",
  "Could not sign the status list": "无法签署状态列表",
  "License {lid}": "许可证 {lid}",
  "Locked to fingerprint {fingerprint}": "已绑定到指纹 {fingerprint}",
  "Not bound to a machine fingerprint": "未绑定任何机器指纹",
  "{used} of {limit} seats": "{used} / {limit} 个席位",
  "Activations and seat leases": "激活与席位租约",
  "Refresh": "刷新",
  "Loading seats": "正在加载席位",
  "No activations": "没有激活记录",
  "Applications appear here after their first activation call and keep their seat alive with heartbeats.":
    "应用在首次激活调用后会出现在这里，并通过心跳维持其席位。",
  "Last heartbeat": "最近心跳",
  "Lease expires": "租约到期",
  "Release": "释放",
  "Seat held by {fingerprint} released.": "已释放 {fingerprint} 占用的席位。",
  "Could not release the seat": "无法释放席位",
  "Revoke license": "吊销许可证",
  "{lid} will be marked revoked. Licences already delivered keep a valid signature, so revoke it wherever you publish the status list.":
    "{lid} 将被标记为已吊销。已交付的许可证仍保有有效签名，因此请在分发状态列表的地方执行吊销。",
  "Release seat": "释放席位",
  "{fingerprint} loses its seat at the next heartbeat. The application can activate again while seats are free.":
    "{fingerprint} 将在下次心跳时失去其席位。只要有空余席位，该应用可以再次激活。",

  // Settings
  "Workspace identity, members, limits and automation credentials.": "工作空间身份、成员、限制与自动化凭据。",
  "Shared by every member of this account.": "由此账号下的所有成员共享。",
  "Name": "名称",
  "Workspace id": "工作空间 ID",
  "Your role": "你的角色",
  "Carrier issuance and verification are recorded per member.": "载体的签发与校验按成员分别记录。",
  "Invite by email": "通过邮箱邀请",
  "Role": "角色",
  "Send invite": "发送邀请",
  "Could not create the invitation": "无法创建邀请",
  "Share this invitation link": "分享此邀请链接",
  "It is valid for 7 days and cannot be shown again.": "链接有效期为 7 天，且无法再次显示。",
  "Copy link": "复制链接",
  "Pending invite": "待处理邀请",
  "Withdraw": "撤销",
  "Quotas": "配额",
  "Limits apply to this workspace. Owners can raise them at any time.": "限制适用于此工作空间，所有者可随时提高。",
  "Save limits": "保存限制",
  "Could not save the limits": "无法保存限制",
  "Workspace limits saved.": "工作空间限制已保存。",
  "Loading limits": "正在加载限制",
  "Metric": "指标",
  "Usage": "用量",
  "Level": "使用水平",
  "Limit": "上限",
  "{used} of {limit}": "{used} / {limit}",
  "Members": "成员",
  "Active carriers": "活跃载体",
  "Verifications this month": "本月校验次数",
  "API keys": "API 密钥",
  "Use a key in the X-API-Key header to call the verification and attestation endpoints from your pipeline.":
    "在 X-API-Key 请求头中使用密钥，即可从流水线调用校验与认证接口。",
  "CI verification": "CI 校验",
  "Create API key": "创建 API 密钥",
  "Could not create the API key": "无法创建 API 密钥",
  "Copy this API key now": "请立即复制此 API 密钥",
  "It is stored hashed and cannot be shown again.": "它以哈希形式存储，无法再次显示。",
  "No API keys": "没有 API 密钥",
  "Create one to automate verification runs.": "创建一个，用来自动执行校验。",
  "Last used": "最近使用",
  "never": "从未",
  "Remove member": "移除成员",
  "Revoke invitation": "撤销邀请",
  "Revoke API key": "吊销 API 密钥",
  "this API key": "此 API 密钥",
  "{member} will lose access to this workspace immediately. Carriers issued by the workspace stay valid.":
    "{member} 将立即失去对此工作空间的访问权限。该工作空间已签发的载体仍然有效。",
  "The invitation for {email} will stop working. You can invite the address again later.":
    "发给 {email} 的邀请将失效。之后你可以再次邀请该邮箱地址。",
  "Scripts using this API key will start receiving 401 responses.": "使用此 API 密钥的脚本将开始收到 401 响应。",
  "Could not complete the action": "无法完成该操作",

  // Audit
  "Issuing, revoking, verification and key activity for this workspace.": "此工作空间的签发、吊销、校验与密钥活动。",
  "Could not load the log": "无法加载日志",
  "Nothing recorded yet": "还没有任何记录",
  "When": "时间",
  "Action": "操作",
  "Target": "对象",
  "Actor": "操作者",
  "from {ip}": "来自 {ip}",
  "system": "系统",
  "Loading log": "正在加载日志",
  "Entries older than {days} days are removed automatically.": "超过 {days} 天的记录会被自动清理。",
  "Audit entries are kept indefinitely.": "审计记录将永久保留。",
  "Purge expired entries": "清理过期记录",
  "Purging...": "正在清理...",
  "Purge audit entries": "清理审计记录",
  "Entries beyond the retention window are deleted permanently. The removal itself is recorded in the log.":
    "超出留存期的记录将被永久删除。删除操作本身也会记入日志。",
  "Purge": "清理",
  "{count} entries removed.": "已删除 {count} 条记录。",
  "Could not purge the log": "无法清理日志",

  // Help
  "Help": "帮助",
  "User guide": "用户操作指南",
  "How to run projects, carriers, licences, releases, members and audit in VMark.":
    "介绍如何在 VMark 中管理项目、载体、许可证、版本发布、成员与审计。",
  "Issue and inspect carriers": "签发与查看载体",
  "Verify code": "校验代码",
  "Releases and forced updates": "版本发布与强制更新",
  "Members, invitations and quotas": "成员、邀请与配额",
  "Account security": "账号安全",
  "Language and website": "语言与官网",
  "Troubleshooting": "常见问题排查",
  "Open the console and choose Create one below the sign in form.": "打开控制台，在登录表单下方点击“创建”。",
  "Enter a workspace name, an email address and a password of at least eight characters. The first account owns the workspace.":
    "填写工作空间名称、邮箱和至少 8 位字符的密码。第一个账号即为该工作空间的所有者。",
  "The next screen shows the workspace verification key. Copy it into your build pipeline now; it is shown in full only once and decodes every carrier issued here.":
    "下一步会显示工作空间校验密钥。请立即复制到构建流水线：它仅完整展示一次，并用于解码在此签发的所有载体。",
  "Projects group carriers and releases for one product.": "项目用于组织同一产品的载体与版本发布。",
  "Open Projects, choose New project, enter a name, pick the carrier language and create it. Open the row to manage carriers and releases.":
    "打开“项目”，点击“新建项目”，填写名称并选择载体语言后创建。打开项目行即可管理载体与版本发布。",
  "A carrier is inert, build-safe code that embeds a per-workspace watermark.":
    "载体是一段可安全参与构建、无副作用的代码，用于嵌入按工作空间区分的水印。",
  "Choose the language and an optional note under Issue a carrier, then choose Issue carrier.":
    "在“签发载体”区域选择语言并可选填写备注，然后点击“签发载体”。",
  "Download the file and commit it to your project.": "下载生成的文件并提交到项目中。",
  "Keep the verification key. If the workspace has none, VMark creates one and shows it once here.":
    "妥善保存校验密钥。若工作空间还没有密钥，VMark 会自动创建并在此展示一次。",
  "Use View to copy or download a carrier, and Revoke when it should no longer count as valid.":
    "点击“查看”可复制或下载载体；不再有效时点击“吊销”。",
  "Verify scans pasted text, uploaded source files or compiled artifacts such as .dll, .exe, .class and .pyc. Artifacts are inspected, never executed.":
    "“校验”可扫描粘贴的文本、上传的源码文件或编译产物（如 .dll、.exe、.class、.pyc）。产物只做检查，不会被执行。",
  "Every scan is stored under Verification history with the source, file name and match counts.":
    "每次扫描都会记录在“校验历史”中，包括来源、文件名和匹配数量。",
  "From a pipeline, create an API key in Settings and call the verification endpoint:":
    "在流水线中，可先在“设置”创建 API 密钥，然后调用校验接口：",
  "Or scan locally without uploading anything:": "也可以完全在本地扫描，不上传任何内容：",
  "Issue a new key for another build line or rotation.": "“签发新密钥”用于新增构建线或轮换。",
  "Retire stops new carriers from using a key. Shipped carriers stay readable, so keep retired keys in the pipeline while those builds are supported.":
    "“退役”后新载体不再使用该密钥。已交付的载体仍可解码，因此在这些构建仍受支持期间请继续在流水线中保留退役密钥。",
  "Licences are signed with Ed25519 and verified offline by the customer application.":
    "许可证使用 Ed25519 签名，由客户应用离线校验。",
  "Optionally pick a project, then set features, seats, valid days and an application version. With a project selected, an empty version uses its latest release.":
    "可选选择项目，然后设置功能项、席位数、有效天数和应用版本。选择项目后版本留空，将使用该项目最新发布的版本。",
  "Set a fingerprint to lock the licence to one machine.": "填写指纹可将许可证绑定到一台机器。",
  "Choose Issue license and deliver the .lic text. It carries no secret, only a signature.":
    "点击“签发许可证”并交付 .lic 文本。它不含任何机密，只有签名。",
  "View shows the seat holders. Release frees a seat; Revoke revokes the licence and releases all of its seats.":
    "“查看”可看到席位占用情况；“释放”立即释放席位，“吊销”会吊销许可证并释放其全部席位。",
  "Activation and heartbeat": "激活与心跳",
  "Applications activate once and then send a heartbeat before the 900 second lease expires. The CLI wraps all three calls:":
    "应用只需激活一次，之后在 900 秒租约到期前发送心跳。命令行封装了这三个调用：",
  "Activation returns 409 when every seat is in use and 403 for revoked, expired or below-minimum licences.":
    "席位全部占用时激活返回 409；许可证已吊销、已过期或低于最低版本时返回 403。",
  "Offline verification and revocation": "离线校验与吊销",
  "Ship the signing public key with the application and verify locally:":
    "将签名公钥随应用一起分发，即可在本地校验：",
  "Generate a signed status list from the Licenses screen and ship it too, so revoked licences are rejected offline. Refresh it when revocations change; it expires after seven days by default.":
    "在许可证页面点击“生成列表”并随产品分发，以便离线拒绝已吊销的许可证。吊销变化后需重新生成；状态清单默认 7 天过期。",
  "Signing key rotation": "签名密钥轮换",
  "Rotate key retires the current signing key and starts a new one. Publish the full key set from GET /api/v1/licenses/public-keys before rotating so verifiers accept licences issued under either key.":
    "“轮换密钥”会退役当前签名密钥并启用新密钥。轮换前请先发布 GET /api/v1/licenses/public-keys 返回的完整密钥集，使校验方同时接受新旧密钥签发的许可证。",
  "Version must increase and looks like 1.2.3. Min version is the oldest client still supported.":
    "“版本”必须递增，格式形如 1.2.3；“最低版本”是仍受支持的最旧客户端版本。",
  "Release notes and Download URL are exposed by the public update manifest.":
    "“发布说明”和“下载地址”会通过公开更新清单对外提供。",
  "Revoke licenses issued for older versions revokes active licences below the minimum and frees their seats.":
    "勾选“吊销为旧版本签发的许可证”会吊销最低版本以下的活跃许可证并释放其席位。",
  "Clients below the minimum receive 403 on activation or heartbeat, lose their seat and are audited as activation.rejected.":
    "低于最低版本的客户端在激活或心跳时会收到 403，席位被释放，并记录为 activation.rejected 审计事件。",
  "The update check needs no session:": "更新检查无需登录：",
  "Owners and admins invite members by email. The invitation link is valid for seven days and shown once.":
    "所有者和管理员可按邮箱邀请成员。邀请链接有效期为 7 天且仅展示一次。",
  "Invitations can be withdrawn before they are accepted.": "邀请在被接受前可以撤回。",
  "Owners can remove members, but never themselves or the last owner.":
    "所有者可移除成员，但不能移除自己或最后一名所有者。",
  "Save quotas sets limits for members, projects, active carriers and monthly verifications. Exceeding a limit returns 403 with current usage.":
    "“保存配额”可设置成员数、项目数、活跃载体数和每月校验次数的上限；超限返回 403 并提示当前用量。",
  "Change password requires the current password and signs out every other session.":
    "“修改密码”需要当前密码，修改后其他所有登录会话都会退出。",
  "Owners generate reset links for any member; admins only for regular members. The link is valid for one hour, works once and signs out existing sessions.":
    "所有者可为任意成员生成重置链接，管理员只能重置普通成员。链接有效期 1 小时、仅可使用一次，使用后该账号已有会话全部退出。",
  "The log records issuance, revocation, verification, licence, release, member and account activity, newest first.":
    "日志记录签发、吊销、校验、许可证、版本发布、成员与账号活动，按时间倒序排列。",
  "Owners and admins can purge expired entries; the removal is recorded as audit.purged.":
    "所有者和管理员可清理过期记录，清理操作会记录为 audit.purged。",
  "Entries older than the retention window (180 days by default) are removed automatically. VW_AUDIT_RETENTION_DAYS controls it; 0 keeps everything.":
    "超过留存期（默认 180 天）的记录会自动清理。可通过 VW_AUDIT_RETENTION_DAYS 调整；设为 0 表示永久保留。",
  "Use the language switch at the bottom of the sidebar; the choice is remembered in the browser. The Website link opens the product site under /site.":
    "使用侧边栏底部的语言切换，选择会记录在浏览器中。“官网”链接会打开 /site 下的产品官网。",
  "Symptom": "现象",
  "Meaning and fix": "含义与处理方式",
  "401 after a password change": "修改密码后出现 401",
  "Sessions were rotated on purpose; sign in again.": "会话已被主动轮换，重新登录即可。",
  "403 below the minimum supported version": "403 低于最低支持版本",
  "Update the client or lower Min version on a new release.": "升级客户端，或在新的发布中降低“最低版本”。",
  "403 licence expired or revoked": "403 许可证已过期或已吊销",
  "Renew the licence or issue a new one.": "续期或重新签发许可证。",
  "403 licence locked to another machine": "403 许可证绑定到其他机器",
  "The licence fingerprint does not match this machine.": "许可证指纹与当前机器不匹配。",
  "409 all seats in use": "409 所有席位已占用",
  "Release a seat in the console or increase the seats on the licence.":
    "在控制台释放席位，或增加该许可证的席位数。",
  "404 licence not registered on this server": "404 许可证未在此服务器注册",
  "Activation ran against another workspace or database.": "激活指向了其他工作空间或数据库。",
  "Offline verification rejects the licence": "离线校验拒绝许可证",
  "Check the shipped public key and that the status list is still valid.":
    "检查分发的是否为当前公钥，以及状态清单是否在有效期内。",
  "Public key card keeps loading": "公钥卡片一直显示加载中",
  "The server build is older than the console; rebuild and restart the server.":
    "服务端构建版本旧于控制台，重新构建并重启服务。",

  // Developer integration
  "Developer integration": "开发者集成",
  "Console walkthrough and developer integration for the VMark keys.":
    "控制台操作指南，以及 VMark 两类密钥的开发者集成说明。",
  "Two keys, two jobs": "两类密钥，各司其职",
  "Verification key (VK-...): decodes carriers. Keep it in CI or on the server; never ship it in a client.":
    "校验密钥（VK-...）：用于解码载体。只放在 CI 或服务端，切勿打入客户端。",
  "Licence public key (PEM, Ed25519): verifies licences offline. Ship it with the application; it is public.":
    "许可证签名公钥（PEM，Ed25519）：用于离线校验许可证。可随应用分发，它是公开的。",
  "Use the verification key in CI": "在 CI 中使用校验密钥",
  "Store the key as a pipeline secret such as VMARK_VERIFY_KEY and fail the build when no carrier is found:":
    "将密钥保存为流水线密钥（如 VMARK_VERIFY_KEY），未发现载体时让构建失败：",
  "The repository also ships a GitHub Action that builds the scanner in the pipeline and writes a SARIF report for code scanning:":
    "仓库还提供一个 GitHub Action，会在流水线内构建扫描器，并输出可用于代码扫描的 SARIF 报告：",
  "In Node or TypeScript, scanText from @vmark/core returns every decoded carrier:":
    "在 Node 或 TypeScript 中，@vmark/core 的 scanText 会返回所有解码出的载体：",
  "Without exposing the key to the pipeline, call the API with an API key:":
    "若不想让流水线接触密钥，可用 API 密钥调用接口：",
  "Use the licence public key in your app": "在应用中使用许可证公钥",
  "Licences are self-contained. Ship the PEM from the Licenses screen and verify with Ed25519; no server call is needed.":
    "许可证是自包含的。内置“许可证”页面复制的 PEM 并用 Ed25519 验签即可，无需请求服务端。",
  "Format:": "格式：",
  "The signature covers the ASCII text VM-LIC-1.<payload segment>. Payload fields: v, lid, tid, pid, features, seats, iat, exp, fp, kid, av.":
    "签名对象是 ASCII 文本 VM-LIC-1.<payload 段>。payload 字段：v、lid、tid、pid、features、seats、iat、exp、fp、kid、av。",
  "Check in this order: structure, v === 1, signature, exp, fingerprint (normalised to lowercase alphanumerics), optional minimum version, optional revocation list.":
    "按此顺序校验：结构、v === 1、签名、exp、指纹（归一化为小写字母数字）、可选的最低版本、可选的吊销清单。",
  "Java, C#, Python and Go ship as SDKs under sdk/, all validated against the same protocol vectors.":
    "Java、C#、Python 与 Go 均提供官方 SDK，位于 sdk/ 下，并共用同一套协议向量。",
  "Reject revoked licences offline": "离线下拒绝已吊销许可证",
  "Generate a signed status list from the Licenses screen and ship it with the app. Verify the VM-LSL-1 signature, require tid to match, reject an expired list, then look up the licence id:":
    "在许可证页面生成签名状态清单并随应用分发。校验 VM-LSL-1 签名、要求 tid 一致、拒绝过期清单，然后按许可证 ID 查找：",
  "Rotate signing keys safely": "安全轮换签名密钥",
  "Publish every key from GET /api/v1/licenses/public-keys and select by the payload kid.":
    "发布 GET /api/v1/licenses/public-keys 返回的全部密钥，并按 payload 的 kid 选择。",
  "Keep retired keys in the verifier; licences signed by them stay valid until exp.":
    "校验方需保留退役密钥，其签发的许可证在 exp 前始终有效。",
  "Rotate only after clients that bundle the new key set are deployed.":
    "确认内置新密钥集的客户端已发布后再轮换。",
};

function interpolate(template: string, params?: TranslateParams): string {
  if (!params) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

/**
 * Server errors are plain English strings. Common ones are mapped here so the
 * console can show them in the selected language without changing the API.
 */
const SERVER_MESSAGES: Array<{ pattern: RegExp; message: string }> = [
  { pattern: /^Email or password is incorrect$/, message: "邮箱或密码不正确" },
  { pattern: /^An account with this email already exists$/, message: "该邮箱已注册" },
  { pattern: /^Missing credentials$/, message: "请先登录" },
  { pattern: /^Invalid access token$/, message: "登录状态已失效，请重新登录" },
  { pattern: /^Invalid API key$/, message: "API 密钥无效" },
  { pattern: /^Invalid refresh token$/, message: "登录状态已失效，请重新登录" },
  { pattern: /^Account no longer exists$/, message: "账号已不存在" },
  { pattern: /^This endpoint requires a user session$/, message: "该操作需要登录用户" },
  { pattern: /^Your role cannot perform this action$/, message: "当前角色无权执行此操作" },
  { pattern: /^Too many requests, please retry later$/, message: "请求过于频繁，请稍后重试" },
  { pattern: /^License not found$/, message: "许可证不存在" },
  { pattern: /^License has been revoked$/, message: "许可证已被吊销" },
  { pattern: /^License has expired$/, message: "许可证已过期" },
  { pattern: /^License is locked to another machine$/, message: "许可证已绑定到其他机器" },
  { pattern: /^License signature is not valid$/, message: "许可证签名无效" },
  { pattern: /^License is not registered on this server$/, message: "该许可证未在服务器注册" },
  { pattern: /^fingerprint is required$/, message: "请提供机器指纹" },
  { pattern: /^Unknown activation token$/, message: "激活令牌无效" },
  { pattern: /^Activation was released$/, message: "激活已释放，请重新激活" },
  { pattern: /^Activation not found$/, message: "激活记录不存在" },
  { pattern: /^Project not found$/, message: "项目不存在" },
  { pattern: /^No release has been published for this project$/, message: "该项目尚未发布版本" },
  { pattern: /^version must look like 1\.2\.3$/, message: "版本号格式应为 1.2.3" },
  { pattern: /^minVersion must look like 1\.2\.3$/, message: "最低支持版本格式应为 1.2.3" },
  { pattern: /^appVersion must look like 1\.2\.3$/, message: "应用版本格式应为 1.2.3" },
  { pattern: /^minVersion cannot be newer than version$/, message: "最低支持版本不能高于发布版本" },
  { pattern: /^downloadUrl must start with http:\/\/ or https:\/\/$/, message: "下载地址必须以 http:// 或 https:// 开头" },
  { pattern: /^version must be greater than the published release (.+)$/, message: "版本号必须大于已发布版本 {1}" },
  {
    pattern: /^Application version (.+) is below the minimum supported version (.+) \(latest release (.+)\); update the application$/,
    message: "当前版本 {1} 低于最低支持版本 {2}（最新版本 {3}），请更新应用",
  },
  { pattern: /^All (\d+) seats of this license are in use$/, message: "该许可证的 {1} 个席位已全部占用" },
  {
    pattern: /^Quota reached for (.+): (\d+) of (\d+)\. Raise the limit in Settings to continue\.$/,
    message: "已达到配额上限（{1}）：{2}/{3}，请在设置中提高上限",
  },
  { pattern: /^Member not found$/, message: "成员不存在" },
  { pattern: /^You cannot remove your own account$/, message: "不能移除自己的账号" },
  { pattern: /^A workspace needs at least one owner$/, message: "工作空间至少需要保留一个所有者" },
  { pattern: /^Invitation not found$/, message: "邀请不存在" },
  { pattern: /^Only pending invitations can be revoked$/, message: "只能撤销待接受的邀请" },
  { pattern: /^That email already belongs to a member of this workspace$/, message: "该邮箱已是工作空间成员" },
  { pattern: /^An invitation is already pending for that email$/, message: "该邮箱已有待接受的邀请" },
  { pattern: /^This invitation link is not valid$/, message: "邀请链接无效" },
  { pattern: /^This invitation was already used or revoked$/, message: "该邀请已被使用或撤销" },
  { pattern: /^This invitation has expired$/, message: "该邀请已过期" },
  { pattern: /^API key not found$/, message: "API 密钥不存在" },
  { pattern: /^Key not found$/, message: "密钥不存在" },
  { pattern: /^Snippet not found$/, message: "载体不存在" },
  { pattern: /^email is not a valid address$/, message: "邮箱地址格式不正确" },
  { pattern: /^password must be at least 8 characters$/, message: "密码至少需要 8 个字符" },
  { pattern: /^password is too long$/, message: "密码过长" },
  { pattern: /^Current password is incorrect$/, message: "当前密码不正确" },
  { pattern: /^Choose a password different from the current one$/, message: "新密码不能与当前密码相同" },
  { pattern: /^Session has expired\. Sign in again\.$/, message: "登录状态已失效，请重新登录" },
  { pattern: /^This password reset link is not valid$/, message: "密码重置链接无效" },
  { pattern: /^This password reset link was already used$/, message: "该重置链接已被使用" },
  { pattern: /^This password reset link has expired$/, message: "该重置链接已过期" },
  { pattern: /^Use change password to update your own account$/, message: "请在设置中修改自己的密码" },
  { pattern: /^Request failed with status (\d+)$/, message: "请求失败（状态码 {1}）" },
];

function formatMatch(template: string, match: RegExpMatchArray): string {
  return template.replace(/\{(\d+)\}/g, (_placeholder, index: string) => match[Number(index)] ?? "");
}

/** Localizes a server error message for the currently selected language. */
export function translateServerMessage(message: string): string {
  if (readLocale() !== "zh") {
    return message;
  }
  for (const entry of SERVER_MESSAGES) {
    const match = message.match(entry.pattern);
    if (match) {
      return formatMatch(entry.message, match);
    }
  }
  return message;
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: Translate;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readLocale(): Locale {
  const stored = typeof localStorage === "undefined" ? null : localStorage.getItem(STORAGE_KEY);
  return stored === "zh" ? "zh" : "en";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readLocale);

  const value = useMemo<I18nContextValue>(() => {
    const t: Translate = (key, params) =>
      interpolate(locale === "zh" ? ZH[key] ?? key : key, params);
    return {
      locale,
      setLocale: (next: Locale) => {
        setLocaleState(next);
        localStorage.setItem(STORAGE_KEY, next);
      },
      t,
    };
  }, [locale]);

  useEffect(() => {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const value = useContext(I18nContext);
  if (!value) {
    throw new Error("useI18n must be used inside I18nProvider");
  }
  return value;
}
