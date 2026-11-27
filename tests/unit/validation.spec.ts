import { describe, it, expect } from "vitest";
import { Keypair } from "@solana/web3.js";
import {
  isValidSolanaPublicKey,
  solanaPublicKeySchema,
  tokenMintSchema,
  milestoneBasisPointsSchema,
  depositAmountSchema,
  escrowActionQuerySchema,
  actionPostPayloadSchema,
  settlementParamsSchema,
  KNOWN_MINTS,
  DEFAULT_BENEFICIARY,
} from "@/lib/validation/blinkSchema.js";

describe("Blink Validation Schemas", () => {
  describe("isValidSolanaPublicKey & solanaPublicKeySchema", () => {
    it("accepts valid Solana on-curve public keys", () => {
      const kp = Keypair.generate();
      const pubkeyStr = kp.publicKey.toBase58();

      expect(isValidSolanaPublicKey(pubkeyStr)).toBe(true);
      expect(solanaPublicKeySchema.parse(pubkeyStr)).toBe(pubkeyStr);
    });

    it("accepts verified beneficiary address", () => {
      expect(isValidSolanaPublicKey(DEFAULT_BENEFICIARY)).toBe(true);
      expect(solanaPublicKeySchema.parse(DEFAULT_BENEFICIARY)).toBe(DEFAULT_BENEFICIARY);
    });

    it("rejects malformed or empty strings", () => {
      expect(isValidSolanaPublicKey("")).toBe(false);
      expect(isValidSolanaPublicKey("invalid-base58!")).toBe(false);
      expect(isValidSolanaPublicKey("12345")).toBe(false);

      expect(() => solanaPublicKeySchema.parse("invalid-key")).toThrow();
    });
  });

  describe("tokenMintSchema", () => {
    it("accepts known USDC mints", () => {
      expect(tokenMintSchema.parse(KNOWN_MINTS.USDC_MAINNET)).toBe(KNOWN_MINTS.USDC_MAINNET);
      expect(tokenMintSchema.parse(KNOWN_MINTS.USDC_DEVNET)).toBe(KNOWN_MINTS.USDC_DEVNET);
    });

    it("accepts arbitrary valid on-curve token mints", () => {
      const customMint = Keypair.generate().publicKey.toBase58();
      expect(tokenMintSchema.parse(customMint)).toBe(customMint);
    });

    it("rejects invalid mint addresses", () => {
      expect(() => tokenMintSchema.parse("not-a-token-mint")).toThrow();
    });
  });

  describe("milestoneBasisPointsSchema", () => {
    it("accepts valid basis points within 1..10000", () => {
      expect(milestoneBasisPointsSchema.parse(1)).toBe(1);
      expect(milestoneBasisPointsSchema.parse(5000)).toBe(5000); // 50%
      expect(milestoneBasisPointsSchema.parse(10000)).toBe(10000); // 100%
    });

    it("rejects basis points <= 0 or > 10000", () => {
      expect(() => milestoneBasisPointsSchema.parse(0)).toThrow();
      expect(() => milestoneBasisPointsSchema.parse(-100)).toThrow();
      expect(() => milestoneBasisPointsSchema.parse(10001)).toThrow();
    });

    it("rejects non-integer values", () => {
      expect(() => milestoneBasisPointsSchema.parse(2500.5)).toThrow();
    });
  });

  describe("depositAmountSchema", () => {
    it("accepts positive USDC deposit amounts", () => {
      expect(depositAmountSchema.parse(0.01)).toBe(0.01);
      expect(depositAmountSchema.parse(100)).toBe(100);
      expect(depositAmountSchema.parse(500)).toBe(500);
      expect(depositAmountSchema.parse(1_000_000)).toBe(1_000_000);
    });

    it("rejects non-positive amounts or amounts exceeding pool cap", () => {
      expect(() => depositAmountSchema.parse(0)).toThrow();
      expect(() => depositAmountSchema.parse(-50)).toThrow();
      expect(() => depositAmountSchema.parse(1_000_001)).toThrow();
    });
  });

  describe("escrowActionQuerySchema", () => {
    it("parses valid query parameters with defaults", () => {
      const parsed = escrowActionQuerySchema.parse({});
      expect(parsed.action).toBe("deposit");
      expect(parsed.tokenMint).toBe(KNOWN_MINTS.USDC_MAINNET);
    });

    it("parses query parameters with string numbers", () => {
      const parsed = escrowActionQuerySchema.parse({
        action: "deposit",
        amount: "250",
        contractId: "bounty-sol-01",
      });
      expect(parsed.action).toBe("deposit");
      expect(parsed.amount).toBe(250);
      expect(parsed.contractId).toBe("bounty-sol-01");
    });

    it("parses milestone release query parameters", () => {
      const parsed = escrowActionQuerySchema.parse({
        action: "release",
        contractId: "bounty-sol-01",
        milestoneBasisPoints: "5000",
        beneficiary: DEFAULT_BENEFICIARY,
      });
      expect(parsed.action).toBe("release");
      expect(parsed.milestoneBasisPoints).toBe(5000);
      expect(parsed.beneficiary).toBe(DEFAULT_BENEFICIARY);
    });

    it("rejects invalid beneficiary in query", () => {
      expect(() =>
        escrowActionQuerySchema.parse({
          beneficiary: "invalid-beneficiary-key",
        })
      ).toThrow();
    });
  });

  describe("actionPostPayloadSchema", () => {
    it("accepts valid Solana Action POST payload", () => {
      const userKp = Keypair.generate();
      const payload = {
        account: userKp.publicKey.toBase58(),
      };
      const parsed = actionPostPayloadSchema.parse(payload);
      expect(parsed.account).toBe(userKp.publicKey.toBase58());
    });

    it("rejects missing or invalid account", () => {
      expect(() => actionPostPayloadSchema.parse({})).toThrow();
      expect(() => actionPostPayloadSchema.parse({ account: "bad-pubkey" })).toThrow();
    });
  });

  describe("settlementParamsSchema", () => {
    it("validates full settlement specification with cumulative basis points", () => {
      const initiator = Keypair.generate().publicKey.toBase58();
      const beneficiary = Keypair.generate().publicKey.toBase58();

      const spec = {
        contractId: "bounty-grant-500",
        initiatorPubkey: initiator,
        beneficiaryPubkey: beneficiary,
        tokenMint: KNOWN_MINTS.USDC_MAINNET,
        tokenDecimals: 6,
        depositAmount: 500,
        milestones: [
          {
            id: "m-1",
            title: "Architecture & Spec Submission",
            basisPoints: 3000,
            amountUSDC: 150,
            status: "SETTLED" as const,
          },
          {
            id: "m-2",
            title: "Route Handlers & Test Suite Pass",
            basisPoints: 7000,
            amountUSDC: 350,
            status: "PENDING" as const,
          },
        ],
        status: "LOCKED" as const,
      };

      const validated = settlementParamsSchema.parse(spec);
      expect(validated.contractId).toBe("bounty-grant-500");
      expect(validated.milestones.length).toBe(2);
    });

    it("rejects milestones whose basis points sum exceeds 10,000", () => {
      const initiator = Keypair.generate().publicKey.toBase58();
      const beneficiary = Keypair.generate().publicKey.toBase58();

      const invalidSpec = {
        contractId: "bounty-overflow",
        initiatorPubkey: initiator,
        beneficiaryPubkey: beneficiary,
        tokenMint: KNOWN_MINTS.USDC_MAINNET,
        tokenDecimals: 6,
        depositAmount: 500,
        milestones: [
          {
            id: "m-1",
            title: "Phase 1",
            basisPoints: 6000,
            amountUSDC: 300,
            status: "PENDING" as const,
          },
          {
            id: "m-2",
            title: "Phase 2",
            basisPoints: 5000, // 6000 + 5000 = 11000 > 10000
            amountUSDC: 250,
            status: "PENDING" as const,
          },
        ],
        status: "PENDING" as const,
      };

      expect(() => settlementParamsSchema.parse(invalidSpec)).toThrow();
    });
  });
});
