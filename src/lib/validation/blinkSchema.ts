/**
 * Zod Validation Schemas for Solana Actions & Blink Endpoints
 * Enforces strict cryptographic integrity, public key checks, and milestone basis points.
 */

import { z } from "zod";
import { PublicKey } from "@solana/web3.js";

/**
 * Standard Solana SPL Token Mint constants
 */
export const KNOWN_MINTS = {
  USDC_MAINNET: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDC_DEVNET: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
  WSOL: "So11111111111111111111111111111111111111112",
} as const;

/**
 * Default Contributor / Beneficiary Address (Anas Al Shlah)
 */
export const DEFAULT_BENEFICIARY = "3Qg2cPzHDJALp3uSf3B97LoN8DN2XGNgHV3T7bAgva3P";

/**
 * Regex for standard Solana base58 public keys (32-44 characters)
 */
const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Validates whether a string is a valid base58 Solana PublicKey
 */
export function isValidSolanaPublicKey(value: string): boolean {
  if (!BASE58_REGEX.test(value)) {
    return false;
  }
  try {
    const key = new PublicKey(value);
    return PublicKey.isOnCurve(key.toBytes());
  } catch {
    return false;
  }
}

/**
 * Zod schema for Solana base58 Public Key
 */
export const solanaPublicKeySchema = z
  .string()
  .trim()
  .refine(isValidSolanaPublicKey, {
    message: "Invalid Solana public key format or key is off-curve",
  });

/**
 * Zod schema for SPL Token Mint Address
 */
export const tokenMintSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (val === KNOWN_MINTS.USDC_MAINNET || val === KNOWN_MINTS.USDC_DEVNET) {
        return true;
      }
      return isValidSolanaPublicKey(val);
    },
    {
      message: "Invalid SPL Token Mint address",
    }
  );

/**
 * Zod schema for milestone basis points (1 to 10,000, where 10,000 = 100%)
 */
export const milestoneBasisPointsSchema = z
  .number()
  .int("Basis points must be an integer")
  .min(1, "Milestone basis points must be at least 1 (0.01%)")
  .max(10000, "Milestone basis points cannot exceed 10,000 (100.00%)");

/**
 * Zod schema for escrow deposit amounts in USDC
 */
export const depositAmountSchema = z
  .number()
  .positive("Deposit amount must be greater than zero")
  .max(1_000_000, "Deposit amount exceeds maximum allowable pool cap (1,000,000 USDC)");

/**
 * Zod schema for query parameters passed to the Blink GET/POST endpoint
 */
export const escrowActionQuerySchema = z.object({
  action: z
    .enum(["deposit", "release", "refund", "dispute"])
    .default("deposit"),
  amount: z
    .preprocess((val) => (val !== undefined && val !== "" ? Number(val) : undefined), z.number().positive().optional()),
  beneficiary: z
    .string()
    .trim()
    .optional()
    .refine((val) => val === undefined || isValidSolanaPublicKey(val), {
      message: "Invalid beneficiary public key",
    }),
  contractId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{3,64}$/, "Contract ID must be alphanumeric (3-64 chars)")
    .optional(),
  milestoneId: z
    .string()
    .trim()
    .max(64)
    .optional(),
  milestoneBasisPoints: z
    .preprocess(
      (val) => (val !== undefined && val !== "" ? Number(val) : undefined),
      milestoneBasisPointsSchema.optional()
    ),
  tokenMint: tokenMintSchema.optional().default(KNOWN_MINTS.USDC_MAINNET),
});

/**
 * Zod schema for Solana Action POST request payload
 */
export const actionPostPayloadSchema = z.object({
  account: solanaPublicKeySchema,
  data: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional(),
});

/**
 * Zod schema for an Escrow Milestone definition
 */
export const escrowMilestoneSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(128),
  basisPoints: milestoneBasisPointsSchema,
  amountUSDC: z.number().nonnegative(),
  status: z.enum(["PENDING", "IN_PROGRESS", "VERIFIED", "SETTLED", "DISPUTED"]),
  completionProofUrl: z.string().url().optional(),
});

/**
 * Zod schema for complete Settlement Parameters
 */
export const settlementParamsSchema = z.object({
  contractId: z.string().min(3).max(64),
  initiatorPubkey: solanaPublicKeySchema,
  beneficiaryPubkey: solanaPublicKeySchema,
  arbiterPubkey: solanaPublicKeySchema.optional(),
  tokenMint: tokenMintSchema,
  tokenDecimals: z.number().int().min(0).max(9).default(6),
  depositAmount: depositAmountSchema,
  milestones: z.array(escrowMilestoneSchema).refine(
    (milestones) => {
      const sum = milestones.reduce((acc, m) => acc + m.basisPoints, 0);
      return sum <= 10000;
    },
    { message: "Cumulative milestone basis points cannot exceed 10,000 (100%)" }
  ),
  status: z.enum(["PENDING", "LOCKED", "RELEASED", "REFUNDED", "DISPUTED"]).default("PENDING"),
  createdAt: z.string().datetime().optional(),
});

export type EscrowActionQueryValidated = z.infer<typeof escrowActionQuerySchema>;
export type ActionPostPayloadValidated = z.infer<typeof actionPostPayloadSchema>;
export type SettlementParamsValidated = z.infer<typeof settlementParamsSchema>;
