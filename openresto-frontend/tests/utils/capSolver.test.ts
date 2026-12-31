import { capPrng, fnv1a, sha256Hex, solveCapChallenge } from "@/utils/capSolver";

describe("capSolver", () => {
  it("computes FNV-1a and xorshift32 PRNG deterministically", () => {
    expect(fnv1a("abc")).toBe(0x1a47e90b);
    const first = capPrng("seed1", 32);
    const second = capPrng("seed1", 32);
    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(capPrng("seed1d", 4)).toMatch(/^[0-9a-f]{4}$/);
  });

  it("computes standard SHA-256 test vectors", () => {
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
  });

  it("solves a format-1 Cap challenge whose solutions satisfy the target prefixes", async () => {
    const token = "deadbeef";
    const challenge = { c: 3, s: 16, d: 2 };
    const solutions = await solveCapChallenge(challenge, token);

    expect(solutions).toHaveLength(3);
    for (let i = 1; i <= challenge.c; i++) {
      const salt = capPrng(`${token}${i}`, challenge.s);
      const target = capPrng(`${token}${i}d`, challenge.d);
      expect(sha256Hex(`${salt}${solutions[i - 1]}`).startsWith(target)).toBe(true);
    }
  });

  it("aborts promptly when the AbortSignal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      solveCapChallenge({ c: 1, s: 16, d: 4 }, "token", controller.signal)
    ).rejects.toThrow("Cap challenge aborted");
  });
});
