import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compareVersions, isValidVersion } from "../version";

describe("version comparison", () => {
  it("compares numeric segments, not text", () => {
    assert.equal(compareVersions("1.10.0", "1.9.3"), 1);
    assert.equal(compareVersions("1.9.3", "1.10.0"), -1);
    assert.equal(compareVersions("1.9.3", "1.9.3"), 0);
  });

  it("treats missing segments as zero", () => {
    assert.equal(compareVersions("2", "2.0.0"), 0);
    assert.equal(compareVersions("2.0.0.1", "2.0.0"), 1);
    assert.equal(compareVersions("2.0.1", "2"), 1);
  });

  it("walks past shared segments", () => {
    assert.equal(compareVersions("1.2.9", "1.3"), -1);
    assert.equal(compareVersions("1.2.10", "1.2.9"), 1);
  });

  it("reads non numeric segments as zero and trims spaces", () => {
    assert.equal(compareVersions("1.x.0", "1.0.0"), 0);
    assert.equal(compareVersions(" 1.1.0 ", "1.1.0"), 0);
  });

  it("only accepts dotted numeric versions", () => {
    assert.equal(isValidVersion("1"), true);
    assert.equal(isValidVersion("1.2.3"), true);
    assert.equal(isValidVersion("1.2.3.4"), true);
    assert.equal(isValidVersion(" 2.0 "), true);
    assert.equal(isValidVersion("v1.2.3"), false);
    assert.equal(isValidVersion("1.2.3.4.5"), false);
    assert.equal(isValidVersion("1..2"), false);
    assert.equal(isValidVersion("release-one"), false);
    assert.equal(isValidVersion(""), false);
  });
});
