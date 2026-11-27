import { describe, it, expect } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  deriveEscrowVaultPda,
  deriveEscrowStatePda,
  buildEscrowDepositInstructions,
  buildEscrowReleaseInstructions,
  assembleEscrowTransaction,
  buildMemoInstruction,
  MOCK_RECENT_BLOCKHASH,
  DEFAULT_ESCROW_PROGRAM_ID,
} from "@/lib/solana/escrowInstruction.js";
import { KNOWN_MINTS } from "@/lib/validation/blinkSchema.js";
import { MEMO_PROGRAM_ID } from "@solana/actions";

describe("Escrow Instruction Assembly & PDA Derivations", () => {
  const payer = Keypair.generate().publicKey;
  const beneficiary = Keypair.generate().publicKey;
  const mint = new PublicKey(KNOWN_MINTS.USDC_MAINNET);
  const contractId = "grant-dialect-500";

  it("should derive deterministic Escrow Vault PDA matching seeds", () => {
    const [pda1, bump1] = deriveEscrowVaultPda(payer, contractId);
    const [pda2, bump2] = deriveEscrowVaultPda(payer, contractId);

    expect(pda1.toBase58()).toBe(pda2.toBase58());
    expect(bump1).toBe(bump2);
    expect(PublicKey.isOnCurve(pda1.toBytes())).toBe(false); // PDAs are off-curve
  });

  it("should derive deterministic Escrow State PDA", () => {
    const [statePda, stateBump] = deriveEscrowStatePda(payer, contractId);
    expect(statePda).toBeInstanceOf(PublicKey);
    expect(typeof stateBump).toBe("number");
  });

  it("should build valid Solana Memo instruction with utf-8 payload", () => {
    const payload = { test: "data", id: 123 };
    const ix = buildMemoInstruction(payer, payload);

    expect(ix.programId.toBase58()).toBe(MEMO_PROGRAM_ID);
    expect(ix.keys[0].pubkey.toBase58()).toBe(payer.toBase58());
    expect(ix.keys[0].isSigner).toBe(true);

    const decoded = JSON.parse(ix.data.toString("utf-8"));
    expect(decoded).toEqual(payload);
  });

  it("should build complete escrow deposit instructions for 500 USDC", () => {
    const result = buildEscrowDepositInstructions({
      payer,
      beneficiary,
      mint,
      amountUnits: 500,
      decimals: 6,
      contractId,
      milestoneId: "m-initial",
    });

    expect(result.instructions.length).toBe(3);
    // Instruction 0: Idempotent ATA creation for Vault PDA
    // Instruction 1: SPL TransferChecked instruction
    // Instruction 2: Memo instruction

    expect(result.amountLamports).toBe(500_000_000n);
    expect(result.vaultPda).toBeInstanceOf(PublicKey);
    expect(result.payerAta).toBeInstanceOf(PublicKey);
    expect(result.vaultAta).toBeInstanceOf(PublicKey);
    expect(result.beneficiaryAta).toBeInstanceOf(PublicKey);

    // Verify memo instruction
    const memoIx = result.instructions[2];
    const memoData = JSON.parse(memoIx.data.toString("utf-8"));
    expect(memoData.protocol).toBe("solana-escrow-blink");
    expect(memoData.amountUSDC).toBe(500);
    expect(memoData.contractId).toBe(contractId);
    expect(memoData.beneficiary).toBe(beneficiary.toBase58());
  });

  it("should throw error if deposit amount is non-positive", () => {
    expect(() =>
      buildEscrowDepositInstructions({
        payer,
        beneficiary,
        mint,
        amountUnits: 0,
        contractId,
      })
    ).toThrow("strictly greater than zero");

    expect(() =>
      buildEscrowDepositInstructions({
        payer,
        beneficiary,
        mint,
        amountUnits: -50,
        contractId,
      })
    ).toThrow("strictly greater than zero");
  });

  it("should build milestone release instructions with proportional calculation", () => {
    const [vaultPda] = deriveEscrowVaultPda(payer, contractId);
    const result = buildEscrowReleaseInstructions({
      authority: payer,
      beneficiary,
      mint,
      amountUnits: 500,
      decimals: 6,
      contractId,
      milestoneBasisPoints: 5000, // 50% = 250 USDC
    });

    expect(result.instructions.length).toBe(2);
    // 50% of 500_000_000 is 250_000_000
    expect(result.releasedLamports).toBe(250_000_000n);
    expect(result.memoPayload.releasedUSDC).toBe(250);
    expect(result.memoPayload.milestoneBasisPoints).toBe(5000);
  });

  it("should throw on invalid milestone basis points in release", () => {
    expect(() =>
      buildEscrowReleaseInstructions({
        authority: payer,
        beneficiary,
        mint,
        amountUnits: 500,
        contractId,
        milestoneBasisPoints: 0,
      })
    ).toThrow("between 1 and 10,000");

    expect(() =>
      buildEscrowReleaseInstructions({
        authority: payer,
        beneficiary,
        mint,
        amountUnits: 500,
        contractId,
        milestoneBasisPoints: 12000,
      })
    ).toThrow("between 1 and 10,000");
  });

  it("should assemble un-signed Solana transaction with fee payer and recent blockhash", () => {
    const { instructions } = buildEscrowDepositInstructions({
      payer,
      beneficiary,
      mint,
      amountUnits: 100,
      contractId,
    });

    const tx = assembleEscrowTransaction({
      instructions,
      feePayer: payer,
      recentBlockhash: MOCK_RECENT_BLOCKHASH,
    });

    expect(tx.feePayer?.toBase58()).toBe(payer.toBase58());
    expect(tx.recentBlockhash).toBe(MOCK_RECENT_BLOCKHASH);
    expect(tx.instructions.length).toBe(3);
  });
});
