/**
 * Domain Models for Solana Escrow Blink & Actions Protocol
 * Compliant with Solana Actions Spec v2.1 (Dialect / Solana Foundation)
 */

import type { ActionGetResponse, ActionPostRequest, ActionPostResponse } from "@solana/actions-spec";

/**
 * Escrow lifecycle status transitions
 */
export type EscrowStatus = "PENDING" | "LOCKED" | "RELEASED" | "REFUNDED" | "DISPUTED";

/**
 * Milestone status within a multi-stage escrow agreement
 */
export type MilestoneStatus = "PENDING" | "IN_PROGRESS" | "VERIFIED" | "SETTLED" | "DISPUTED";

/**
 * Escrow action types supported by the Blink endpoint
 */
export type EscrowOperationType = "deposit" | "release" | "refund" | "dispute";

/**
 * Milestone specification with proportional basis point weighting
 * Note: 10,000 basis points = 100.00%
 */
export interface EscrowMilestone {
  /** Unique milestone identifier */
  id: string;
  /** Human-readable milestone deliverable title */
  title: string;
  /** Basis point share of total escrow pool (e.g., 5000 = 50%) */
  basisPoints: number;
  /** Calculated or allocated USDC amount */
  amountUSDC: number;
  /** Current verification & settlement state */
  status: MilestoneStatus;
  /** Cryptographic proof, GitHub PR URL, or IPFS hash verifying delivery */
  completionProofUrl?: string;
  /** Timestamp when milestone was marked settled */
  settledAt?: string;
}

/**
 * Comprehensive settlement parameters for on-chain escrow initialization & release
 */
export interface SettlementParams {
  /** Unique escrow agreement or bounty identifier */
  contractId: string;
  /** Initiator / Client wallet public key (base58) */
  initiatorPubkey: string;
  /** Beneficiary / Contributor wallet public key (base58) */
  beneficiaryPubkey: string;
  /** Optional multi-sig or arbiter public key */
  arbiterPubkey?: string;
  /** SPL Token mint address (Defaults to USDC Mainnet or Devnet) */
  tokenMint: string;
  /** Decimals of the token mint (e.g., 6 for USDC) */
  tokenDecimals: number;
  /** Total escrow lock amount (in UI units, e.g., 500 for 500 USDC) */
  depositAmount: number;
  /** Milestones partitioned across the escrow pool */
  milestones: EscrowMilestone[];
  /** Current state of the escrow */
  status: EscrowStatus;
  /** Timestamp of creation */
  createdAt: string;
}

/**
 * Query parameters accepted by the Escrow Blink endpoint
 */
export interface EscrowActionQuery {
  action: EscrowOperationType;
  amount?: number;
  beneficiary?: string;
  contractId?: string;
  milestoneId?: string;
  milestoneBasisPoints?: number;
  tokenMint?: string;
}

/**
 * Payload for Blink Action Requests conforming to Spec v2.1
 */
export type BlinkActionPayload = ActionPostRequest;

/**
 * Standard Action GET Metadata conforming to Spec v2.1
 */
export type BlinkMetadataResponse = ActionGetResponse;

/**
 * Standard Action POST Response payload
 */
export type BlinkActionResponse = ActionPostResponse;

/**
 * Result of instruction assembly containing transaction and metadata
 */
export interface EscrowTransactionPayload {
  transaction: string;
  message: string;
}
