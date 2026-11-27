/**
 * Solana Action Route Handler for Instant Multi-Token Escrow Settlement
 * Conforms to Solana Actions & Blinks Specification v2.1
 * Provides GET (metadata discovery) and POST (transaction assembly & simulation)
 */

import {
  ACTIONS_CORS_HEADERS,
  createPostResponse,
} from "@solana/actions";
import type { ActionGetResponse, ActionPostRequest } from "@solana/actions-spec";
import { PublicKey, Connection, clusterApiUrl } from "@solana/web3.js";
import {
  DEFAULT_BENEFICIARY,
  KNOWN_MINTS,
  escrowActionQuerySchema,
  actionPostPayloadSchema,
} from "@/lib/validation/blinkSchema.js";
import {
  buildEscrowDepositInstructions,
  buildEscrowReleaseInstructions,
  assembleEscrowTransaction,
  getRecentBlockhashOrFallback,
} from "@/lib/solana/escrowInstruction.js";

/**
 * High-definition banner image for the Blink card
 */
export const BLINK_ICON_URL =
  "https://raw.githubusercontent.com/anasAlShlah/solana-escrow-blink/main/assets/escrow-banner.png";

/**
 * Establishes Solana RPC connection with fallback
 */
export function getSolanaConnection(): Connection {
  const rpcUrl = process.env.SOLANA_RPC_URL || clusterApiUrl("mainnet-beta");
  return new Connection(rpcUrl, "confirmed");
}

/**
 * OPTIONS handler for CORS pre-flight validation
 */
export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 200,
    headers: ACTIONS_CORS_HEADERS,
  });
}

/**
 * GET handler: Returns Action metadata conforming to Solana Action Spec v2.1
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const requestUrl = new URL(request.url);
    const baseHref = requestUrl.pathname;

    const responsePayload: ActionGetResponse = {
      type: "action",
      icon: BLINK_ICON_URL,
      title: "Instant Multi-Token Escrow Settlement",
      description:
        "Lock USDC into cryptographic on-chain escrow vaults and release upon verified milestone completion. Zero KYC friction, fully non-custodial, and verifiable on Solana.",
      label: "Escrow Actions",
      links: {
        actions: [
          {
            type: "transaction",
            label: "Deposit 50 USDC",
            href: `${baseHref}?action=deposit&amount=50&contractId=bounty-50`,
          },
          {
            type: "transaction",
            label: "Deposit 100 USDC",
            href: `${baseHref}?action=deposit&amount=100&contractId=bounty-100`,
          },
          {
            type: "transaction",
            label: "Deposit 250 USDC",
            href: `${baseHref}?action=deposit&amount=250&contractId=bounty-250`,
          },
          {
            type: "transaction",
            label: "Deposit 500 USDC",
            href: `${baseHref}?action=deposit&amount=500&contractId=bounty-500`,
          },
          {
            type: "transaction",
            label: "Custom Escrow Deposit",
            href: `${baseHref}?action=deposit&amount={amount}&beneficiary={beneficiary}&contractId={contractId}`,
            parameters: [
              {
                name: "amount",
                label: "Deposit Amount (USDC)",
                required: true,
                type: "number",
                min: 1,
              },
              {
                name: "beneficiary",
                label: "Beneficiary Wallet Address",
                required: false,
                type: "text",
              },
              {
                name: "contractId",
                label: "Escrow Agreement / Bounty ID",
                required: false,
                type: "text",
              },
            ],
          },
          {
            type: "transaction",
            label: "Release Milestone Settlement",
            href: `${baseHref}?action=release&contractId={contractId}&milestoneBasisPoints={milestoneBasisPoints}&beneficiary={beneficiary}`,
            parameters: [
              {
                name: "contractId",
                label: "Escrow Agreement / Bounty ID",
                required: true,
                type: "text",
              },
              {
                name: "milestoneBasisPoints",
                label: "Milestone Basis Points (e.g., 5000 = 50%)",
                required: true,
                type: "number",
                min: 1,
                max: 10000,
              },
              {
                name: "beneficiary",
                label: "Beneficiary Wallet Address",
                required: false,
                type: "text",
              },
            ],
          },
        ],
      },
    };

    return Response.json(responsePayload, {
      status: 200,
      headers: ACTIONS_CORS_HEADERS,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal Server Error";
    return Response.json(
      { message },
      {
        status: 500,
        headers: ACTIONS_CORS_HEADERS,
      }
    );
  }
}

/**
 * POST handler: Validates parameters and synthesizes base64 serialized transaction
 */
export async function POST(
  request: Request,
  injectedConnection?: Connection
): Promise<Response> {
  try {
    const url = new URL(request.url);
    const rawQueryParams = Object.fromEntries(url.searchParams.entries());

    // 1. Validate query parameters
    const queryValidation = escrowActionQuerySchema.safeParse(rawQueryParams);
    if (!queryValidation.success) {
      const issueMessages = queryValidation.error.issues
        .map((issue) => issue.message)
        .join(", ");
      return Response.json(
        {
          message: `Invalid query parameters: ${issueMessages}`,
        },
        {
          status: 400,
          headers: ACTIONS_CORS_HEADERS,
        }
      );
    }
    const query = queryValidation.data;

    // 2. Parse and validate JSON request body
    let bodyJson: ActionPostRequest;
    try {
      bodyJson = (await request.json()) as ActionPostRequest;
    } catch {
      return Response.json(
        { message: "Malformed JSON body in POST request" },
        { status: 400, headers: ACTIONS_CORS_HEADERS }
      );
    }

    const payloadValidation = actionPostPayloadSchema.safeParse(bodyJson);
    if (!payloadValidation.success) {
      const issueMessages = payloadValidation.error.issues
        .map((issue) => issue.message)
        .join(", ");
      return Response.json(
        {
          message: `Invalid action payload: ${issueMessages}`,
        },
        { status: 400, headers: ACTIONS_CORS_HEADERS }
      );
    }
    const { account } = payloadValidation.data;

    const payerPubkey = new PublicKey(account);
    const beneficiaryPubkey = new PublicKey(query.beneficiary || DEFAULT_BENEFICIARY);
    const mintPubkey = new PublicKey(query.tokenMint || KNOWN_MINTS.USDC_MAINNET);
    const contractId = query.contractId || `bounty-${Date.now().toString(36)}`;

    const connection = injectedConnection || getSolanaConnection();
    const recentBlockhash = await getRecentBlockhashOrFallback(connection);

    // 3. Assemble Transaction based on Action type
    if (query.action === "deposit") {
      const amount = query.amount ?? 100;
      if (amount <= 0) {
        return Response.json(
          { message: "Deposit amount must be strictly greater than zero" },
          { status: 400, headers: ACTIONS_CORS_HEADERS }
        );
      }

      const { instructions, vaultPda } = buildEscrowDepositInstructions({
        payer: payerPubkey,
        beneficiary: beneficiaryPubkey,
        mint: mintPubkey,
        amountUnits: amount,
        decimals: 6, // USDC 6 decimals
        contractId,
        milestoneId: query.milestoneId || "m-initial",
      });

      const transaction = assembleEscrowTransaction({
        instructions,
        feePayer: payerPubkey,
        recentBlockhash,
      });

      const postResponse = await createPostResponse({
        fields: {
          type: "transaction",
          transaction,
          message: `Escrow Lock Authorized: ${amount} USDC deposited into Vault (${vaultPda.toBase58().slice(0, 4)}...${vaultPda.toBase58().slice(-4)}) for contract ${contractId}`,
        },
      });

      return Response.json(postResponse, {
        status: 200,
        headers: ACTIONS_CORS_HEADERS,
      });
    }

    if (query.action === "release") {
      const milestoneBasisPoints = query.milestoneBasisPoints ?? 10000;
      const totalAmount = query.amount ?? 500;

      const { instructions } = buildEscrowReleaseInstructions({
        authority: payerPubkey,
        beneficiary: beneficiaryPubkey,
        mint: mintPubkey,
        amountUnits: totalAmount,
        decimals: 6,
        contractId,
        milestoneBasisPoints,
      });

      const transaction = assembleEscrowTransaction({
        instructions,
        feePayer: payerPubkey,
        recentBlockhash,
      });

      const percentage = (milestoneBasisPoints / 100).toFixed(2);
      const postResponse = await createPostResponse({
        fields: {
          type: "transaction",
          transaction,
          message: `Milestone Release Authorized: ${percentage}% disbursed to ${beneficiaryPubkey.toBase58().slice(0, 4)}...${beneficiaryPubkey.toBase58().slice(-4)} for contract ${contractId}`,
        },
      });

      return Response.json(postResponse, {
        status: 200,
        headers: ACTIONS_CORS_HEADERS,
      });
    }

    return Response.json(
      { message: `Unsupported escrow action: ${query.action}` },
      { status: 400, headers: ACTIONS_CORS_HEADERS }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Escrow settlement processing failed";
    return Response.json(
      { message },
      { status: 400, headers: ACTIONS_CORS_HEADERS }
    );
  }
}
