using System.Text.Json;

using VMark.License;

using Xunit;

namespace VMark.License.Tests;

/// <summary>Runs the shared protocol vectors so every SDK stays wire compatible.</summary>
public class ProtocolVectorTests
{
    [Fact]
    public void MatchesSharedProtocolVectors()
    {
        using JsonDocument document = JsonDocument.Parse(File.ReadAllText(VectorPath()));
        JsonElement root = document.RootElement;

        var keys = new Dictionary<string, string>();
        foreach (JsonElement key in root.GetProperty("keys").EnumerateArray())
        {
            keys[key.GetProperty("kid").GetString()!] = key.GetProperty("publicKey").GetString()!;
        }

        long now = root.GetProperty("now").GetInt64();
        int checkedCases = 0;

        foreach (JsonElement vector in root.GetProperty("licenses").EnumerateArray())
        {
            string name = vector.GetProperty("name").GetString()!;
            JsonElement options = vector.GetProperty("options");
            JsonElement expect = vector.GetProperty("expect");

            var verifyOptions = new VerifyOptions
            {
                Fingerprint = OptionalString(options, "fingerprint"),
                MinimumVersion = OptionalString(options, "minimumVersion"),
                StatusList = OptionalString(options, "statusList"),
                Now = now
            };

            VerificationResult result =
                VmarkLicense.Verify(vector.GetProperty("text").GetString()!, keys, verifyOptions);

            bool expectedValid = expect.GetProperty("valid").GetBoolean();
            Assert.True(expectedValid == result.IsValid, name);

            string? expectedReason = OptionalString(expect, "reason");
            string? actualReason = result.Reason?.Code();
            Assert.True(
                expectedReason == actualReason,
                $"{name}: expected {expectedReason ?? "none"}, got {actualReason ?? "none"}");

            if (OptionalString(expect, "lid") is string expectedLid)
            {
                Assert.NotNull(result.Payload);
                Assert.Equal(expectedLid, result.Payload!.Lid);
            }

            if (OptionalString(expect, "av") is string expectedVersion)
            {
                Assert.NotNull(result.Payload);
                Assert.Equal(expectedVersion, result.Payload!.Av);
            }

            checkedCases += 1;
        }

        Assert.Equal(16, checkedCases);
    }

    [Fact]
    public void AcceptsASinglePublicKey()
    {
        using JsonDocument document = JsonDocument.Parse(File.ReadAllText(VectorPath()));
        JsonElement root = document.RootElement;
        long now = root.GetProperty("now").GetInt64();

        var keys = new Dictionary<string, string>();
        foreach (JsonElement key in root.GetProperty("keys").EnumerateArray())
        {
            keys[key.GetProperty("kid").GetString()!] = key.GetProperty("publicKey").GetString()!;
        }

        JsonElement vector = root.GetProperty("licenses")[0];
        string text = vector.GetProperty("text").GetString()!;

        VerificationResult selected = VmarkLicense.Verify(
            text,
            keys,
            new VerifyOptions { Now = now });
        Assert.True(selected.IsValid);
        Assert.NotNull(selected.Payload);

        VerificationResult single = VmarkLicense.Verify(
            text,
            keys[selected.Payload!.Kid],
            new VerifyOptions { Now = now });
        Assert.True(single.IsValid);
        Assert.Equal(selected.Payload.Lid, single.Payload!.Lid);
    }

    private static string? OptionalString(JsonElement root, string name)
    {
        if (!root.TryGetProperty(name, out JsonElement element)
            || element.ValueKind == JsonValueKind.Null)
        {
            return null;
        }
        return element.GetString();
    }

    private static string VectorPath()
    {
        string? overridePath = Environment.GetEnvironmentVariable("VMARK_VECTORS");
        if (!string.IsNullOrEmpty(overridePath))
        {
            return overridePath;
        }
        return Path.Combine(AppContext.BaseDirectory, "protocol-vectors.json");
    }
}
