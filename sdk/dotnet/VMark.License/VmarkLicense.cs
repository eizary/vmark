using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

using Org.BouncyCastle.Asn1;
using Org.BouncyCastle.Asn1.X509;
using Org.BouncyCastle.Crypto.Parameters;
using Org.BouncyCastle.Crypto.Signers;
using Org.BouncyCastle.Security;

namespace VMark.License;

/// <summary>
/// Offline verifier for VMark licences and signed revocation lists.
///
/// <para>Licences use the <c>VM-LIC-1.&lt;payload&gt;.&lt;signature&gt;</c>
/// envelope, revocation lists use <c>VM-LSL-1.&lt;payload&gt;.&lt;signature&gt;</c>.
/// Signatures are Ed25519 over the ASCII text of prefix and payload segment.</para>
/// </summary>
public static class VmarkLicense
{
    private const string LicensePrefix = "VM-LIC-1";
    private const string StatusListPrefix = "VM-LSL-1";
    private const int LicenseVersion = 1;
    private const int StatusListVersion = 1;

    /// <summary>Verifies with one public key, regardless of the <c>kid</c> in the payload.</summary>
    public static VerificationResult Verify(
        string licenseText,
        string publicKeyPem,
        VerifyOptions? options = null) =>
        VerifyInternal(licenseText, null, publicKeyPem, options ?? new VerifyOptions());

    /// <summary>Selects the public key by the signed <c>kid</c>, which supports rotation.</summary>
    public static VerificationResult Verify(
        string licenseText,
        IReadOnlyDictionary<string, string> publicKeysByKid,
        VerifyOptions? options = null) =>
        VerifyInternal(licenseText, publicKeysByKid, null, options ?? new VerifyOptions());

    private static VerificationResult VerifyInternal(
        string licenseText,
        IReadOnlyDictionary<string, string>? keysByKid,
        string? singleKeyPem,
        VerifyOptions options)
    {
        if (licenseText is null)
        {
            return Invalid(FailureReason.Malformed, null);
        }

        string[] parts = licenseText.Trim().Split('.');
        if (parts.Length != 3 || parts[0] != LicensePrefix)
        {
            return Invalid(FailureReason.Malformed, null);
        }

        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(DecodeBase64Url(parts[1]));
        }
        catch (Exception)
        {
            return Invalid(FailureReason.Malformed, null);
        }

        using (document)
        {
            LicensePayload payload;
            try
            {
                payload = ParsePayload(document.RootElement);
            }
            catch (Exception)
            {
                return Invalid(FailureReason.Malformed, null);
            }

            if (payload.Version != LicenseVersion)
            {
                return Invalid(FailureReason.UnsupportedVersion, payload);
            }

            string? publicKeyPem = singleKeyPem ?? LookupKey(keysByKid, payload.Kid);
            if (!VerifySignature(parts[0] + "." + parts[1], parts[2], publicKeyPem))
            {
                return Invalid(FailureReason.BadSignature, payload);
            }

            long now = options.Now ?? DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            if (payload.Exp <= now)
            {
                return Invalid(FailureReason.Expired, payload);
            }

            if (payload.Fp is not null && options.Fingerprint is not null
                && NormalizeFingerprint(payload.Fp) != NormalizeFingerprint(options.Fingerprint))
            {
                return Invalid(FailureReason.FingerprintMismatch, payload);
            }

            if (payload.Av is not null && options.MinimumVersion is not null
                && CompareVersions(payload.Av, options.MinimumVersion) < 0)
            {
                return Invalid(FailureReason.VersionTooOld, payload);
            }

            if (options.StatusList is not null)
            {
                VerificationResult? listFailure =
                    CheckStatusList(options.StatusList, payload, keysByKid, singleKeyPem, now);
                if (listFailure is not null)
                {
                    return listFailure;
                }
            }

            return new VerificationResult(true, null, payload);
        }
    }

    private static VerificationResult? CheckStatusList(
        string text,
        LicensePayload license,
        IReadOnlyDictionary<string, string>? keysByKid,
        string? singleKeyPem,
        long now)
    {
        string[] parts = text.Trim().Split('.');
        if (parts.Length != 3 || parts[0] != StatusListPrefix)
        {
            return Invalid(FailureReason.StatusListMalformed, license);
        }

        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(DecodeBase64Url(parts[1]));
        }
        catch (Exception)
        {
            return Invalid(FailureReason.StatusListMalformed, license);
        }

        using (document)
        {
            JsonElement root = document.RootElement;
            int version;
            string kid;
            string tid;
            long exp;
            JsonElement revoked;
            try
            {
                version = root.GetProperty("v").GetInt32();
                kid = RequiredString(root, "kid");
                tid = RequiredString(root, "tid");
                exp = root.GetProperty("exp").GetInt64();
                revoked = root.GetProperty("rev");
                if (revoked.ValueKind != JsonValueKind.Array)
                {
                    throw new FormatException("rev must be an array");
                }
            }
            catch (Exception)
            {
                return Invalid(FailureReason.StatusListMalformed, license);
            }

            if (version != StatusListVersion)
            {
                return Invalid(FailureReason.StatusListMalformed, license);
            }

            string? publicKeyPem = singleKeyPem ?? LookupKey(keysByKid, kid);
            if (!VerifySignature(parts[0] + "." + parts[1], parts[2], publicKeyPem))
            {
                return Invalid(FailureReason.StatusListBadSignature, license);
            }
            if (exp <= now)
            {
                return Invalid(FailureReason.StatusListExpired, license);
            }
            if (license.Tid != tid)
            {
                return Invalid(FailureReason.WorkspaceMismatch, license);
            }

            foreach (JsonElement entry in revoked.EnumerateArray())
            {
                string? lid;
                try
                {
                    lid = RequiredString(entry, "lid");
                }
                catch (Exception)
                {
                    return Invalid(FailureReason.StatusListMalformed, license);
                }
                if (lid == license.Lid)
                {
                    return Invalid(FailureReason.Revoked, license);
                }
            }

            return null;
        }
    }

    private static LicensePayload ParsePayload(JsonElement root)
    {
        var features = new List<string>();
        foreach (JsonElement entry in root.GetProperty("features").EnumerateArray())
        {
            string? feature = entry.GetString();
            if (feature is null)
            {
                throw new FormatException("feature must be a string");
            }
            features.Add(feature);
        }

        return new LicensePayload(
            root.GetProperty("v").GetInt32(),
            RequiredString(root, "lid"),
            RequiredString(root, "tid"),
            OptionalString(root, "pid"),
            features,
            root.GetProperty("seats").GetInt64(),
            root.GetProperty("iat").GetInt64(),
            root.GetProperty("exp").GetInt64(),
            OptionalString(root, "fp"),
            RequiredString(root, "kid"),
            OptionalString(root, "av"));
    }

    private static string RequiredString(JsonElement root, string name)
    {
        if (!root.TryGetProperty(name, out JsonElement element)
            || element.ValueKind != JsonValueKind.String)
        {
            throw new FormatException(name + " must be a string");
        }
        return element.GetString()!;
    }

    private static string? OptionalString(JsonElement root, string name)
    {
        if (!root.TryGetProperty(name, out JsonElement element)
            || element.ValueKind == JsonValueKind.Null)
        {
            return null;
        }
        if (element.ValueKind != JsonValueKind.String)
        {
            throw new FormatException(name + " must be a string");
        }
        return element.GetString();
    }

    private static string? LookupKey(IReadOnlyDictionary<string, string>? keysByKid, string kid)
    {
        if (keysByKid is not null && keysByKid.TryGetValue(kid, out string? pem))
        {
            return pem;
        }
        return null;
    }

    private static bool VerifySignature(string signed, string signatureBase64Url, string? publicKeyPem)
    {
        if (string.IsNullOrEmpty(publicKeyPem))
        {
            return false;
        }

        try
        {
            byte[] signature = DecodeBase64Url(signatureBase64Url);
            byte[] data = Encoding.ASCII.GetBytes(signed);
            var verifier = new Ed25519Signer();
            verifier.Init(false, LoadPublicKey(publicKeyPem));
            verifier.BlockUpdate(data, 0, data.Length);
            return verifier.VerifySignature(signature);
        }
        catch (Exception)
        {
            return false;
        }
    }

    private static Ed25519PublicKeyParameters LoadPublicKey(string pem)
    {
        string base64 = pem
            .Replace("-----BEGIN PUBLIC KEY-----", string.Empty)
            .Replace("-----END PUBLIC KEY-----", string.Empty);
        base64 = Regex.Replace(base64, @"\s+", string.Empty);
        byte[] der = Convert.FromBase64String(base64);
        SubjectPublicKeyInfo spki = SubjectPublicKeyInfo.GetInstance(Asn1Object.FromByteArray(der));
        return (Ed25519PublicKeyParameters)PublicKeyFactory.CreateKey(spki);
    }

    private static byte[] DecodeBase64Url(string value)
    {
        string padded = value.Replace('-', '+').Replace('_', '/');
        switch (padded.Length % 4)
        {
            case 2:
                padded += "==";
                break;
            case 3:
                padded += "=";
                break;
            case 1:
                throw new FormatException("invalid base64url");
        }
        return Convert.FromBase64String(padded);
    }

    private static string NormalizeFingerprint(string value)
    {
        var builder = new StringBuilder();
        foreach (char current in value.Trim().ToLowerInvariant())
        {
            if ((current >= '0' && current <= '9') || (current >= 'a' && current <= 'z'))
            {
                builder.Append(current);
            }
        }
        return builder.ToString();
    }

    private static int CompareVersions(string left, string right)
    {
        string[] a = left.Split('.');
        string[] b = right.Split('.');
        int length = Math.Max(a.Length, b.Length);
        for (int position = 0; position < length; position += 1)
        {
            long x = ParseSegment(position < a.Length ? a[position] : "0");
            long y = ParseSegment(position < b.Length ? b[position] : "0");
            if (x != y)
            {
                return x > y ? 1 : -1;
            }
        }
        return 0;
    }

    private static long ParseSegment(string value) =>
        long.TryParse(value, out long parsed) ? parsed : 0;

    private static VerificationResult Invalid(FailureReason reason, LicensePayload? payload) =>
        new(false, reason, payload);
}
