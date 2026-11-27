import { describe, it, expect } from "vitest";
import { Keypair, Transaction } from "@solana/web3.js";
import { GET, POST } from "@/app/api/actions/escrow/route.js";
import { DEFAULT_BENEFICIARY, KNOWN_MINTS } from "@/lib/validation/blinkSchema.js";
import actionsConfig from "@/app/actions.json";
import type { ActionGetResponse, ActionPostResponse } from "@solana/actions-spec";

describe("Integration: End-to-End Escrow Settlement Lifecycle", () => {
  const clientKeypair = Keypair.generate();
  const clientAddress = clientKeypair.publicKey.toBase58();
  const contractId = "superteam-grant-dialect-500";

  it("should verify actions.json discovery rule covers /api/actions/escrow", () => {
    expect(actionsConfig.rules.length).toBeGreaterThanOrEqual(2);
    const rule = actionsConfig.rules.find((r) => r.apiPath === "/api/actions/escrow");
    expect(rule).toBeDefined();
    expect(rule?.pathPattern).toBe("/escrow/**");
  });

  it("should complete the 500 USDC multi-stage escrow lifecycle", async () => {
    // Stage 1: Dialect Client discovers Blink metadata
    const getReq = new Request("https://dial.to/api/actions/escrow");
    const getRes = await GET(getReq);
    expect(getRes.status).toBe(200);

    const metadata = (await getRes.json()) as ActionGetResponse;
    expect(metadata.title).toBe("Instant Multi-Token Escrow Settlement");

    // Stage 2: Client deposits 500 USDC for Contributor Anas Al Shlah
    const depositUrl = `https://dial.to/api/actions/escrow?action=deposit&amount=500&contractId=${contractId}&beneficiary=${DEFAULT_BENEFICIARY}&tokenMint=${KNOWN_MINTS.USDC_MAINNET}`;
    const depositReq = new Request(depositUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account: clientAddress }),
    });

    const depositRes = await POST(depositReq);
    expect(depositRes.status).toBe(200);

    const depositPayload = (await depositRes.json()) as ActionPostResponse;
    expect(depositPayload.transaction).toBeDefined();
    expect(depositPayload.message).toContain("500 USDC deposited into Vault");

    const depositTx = Transaction.from(Buffer.from(depositPayload.transaction, "base64"));
    expect(depositTx.feePayer?.toBase58()).toBe(clientAddress);

    // Stage 3: Phase 1 Milestone Release (50% = 250 USDC)
    const releasePhase1Url = `https://dial.to/api/actions/escrow?action=release&contractId=${contractId}&milestoneBasisPoints=5000&amount=500&beneficiary=${DEFAULT_BENEFICIARY}`;
    const releaseReq1 = new Request(releasePhase1Url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account: clientAddress }),
    });

    const releaseRes1 = await POST(releaseReq1);
    expect(releaseRes1.status).toBe(200);

    const releasePayload1 = (await releaseRes1.json()) as ActionPostResponse;
    expect(releasePayload1.message).toContain("50.00% disbursed");
    expect(releasePayload1.message).toContain(DEFAULT_BENEFICIARY.slice(0, 4));

    // Stage 4: Phase 2 Final Settlement Release (remaining 50% = 250 USDC)
    const releasePhase2Url = `https://dial.to/api/actions/escrow?action=release&contractId=${contractId}&milestoneBasisPoints=5000&amount=500&beneficiary=${DEFAULT_BENEFICIARY}`;
    const releaseReq2 = new Request(releasePhase2Url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account: clientAddress }),
    });

    const releaseRes2 = await POST(releaseReq2);
    expect(releaseRes2.status).toBe(200);

    const releasePayload2 = (await releaseRes2.json()) as ActionPostResponse;
    expect(releasePayload2.message).toContain("50.00% disbursed");

    const releaseTx = Transaction.from(Buffer.from(releasePayload2.transaction, "base64"));
    expect(releaseTx.instructions.length).toBe(2);
  });
});
