# Solana Escrow Blink & Actions Protocol

> **Production-grade Solana Action & Blink for Instant Multi-Token Escrow Settlement conforming to Solana Actions Specification v2.1 (Dialect & Solana Foundation).**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg)](https://www.typescriptlang.org/)
[![Vitest](https://img.shields.io/badge/Vitest-3.0-green.svg)](https://vitest.dev/)
[![Solana Actions Spec](https://img.shields.io/badge/Solana%20Actions-Spec%20v2.1-9945FF.svg)](https://actions.solana.com/)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)

---

## 1. Overview & Architectural Motivation

Traditional freelance, bounty, and grant escrows suffer from high friction, custody centralization, and tedious manual approval cycles. **Solana Escrow Blink** transforms complex escrow agreements into interactive, unfurlable mini-applications (**Blinks**) that can be executed directly within Twitter/X feeds, Discord chats, Dialect messaging apps, and Web3 wallets (Phantom, Backpack, Solflare).

### Key Architectural Highlights
- **Solana Actions Spec v2.1 Compliance:** Implements discovery rules (`actions.json`), typed interactive parameter inputs (`amount`, `beneficiary`, `contractId`, `milestoneBasisPoints`), and complete CORS pre-flight validation.
- **Cryptographic Non-Custodial Vaults:** Escrow pools are isolated inside deterministic Program Derived Addresses (PDAs) with idempotent Associated Token Account (ATA) creation.
- **Zero-Friction Milestone Disbursements:** Proportional milestone payouts calculated down to the exact basis point (1 bp = 0.01%), with audit trails anchored directly into the Solana Memo Program (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`).
- **Clean Architecture:** Strict separation between Domain models, Zod validation schemas, instruction builders, and Next.js / Node.js route handlers.

---

## 2. Payout Coordinates & Metadata

- **Lead Architect / Contributor:** Anas Al Shlah
- **Email:** `anas.alshlah.dv@gmail.com`
- **GitHub:** [@anasAlShlah](https://github.com/anasAlShlah)
- **Work Model:** Remote / Worldwide
- **Verified Solana SPL Address (USDC / SOL):** `3Qg2cPzHDJALp3uSf3B97LoN8DN2XGNgHV3T7bAgva3P`

---

## 3. Directory Layout & Architecture

```
solana-escrow-blink/
├── src/
│   ├── app/
│   │   ├── actions.json               # Solana Action discovery mapping rule
│   │   └── api/
│   │       └── actions/
│   │           └── escrow/
│   │               └── route.ts       # GET (Blink metadata) & POST (transaction synthesis)
│   ├── domain/
│   │   └── types.ts                   # Core domain models (Milestones, Settlement, Blinks)
│   ├── lib/
│   │   ├── solana/
│   │   │   └── escrowInstruction.ts  # PDA derivations, ATA idempotent ops, Memo anchoring
│   │   └── validation/
│   │       └── blinkSchema.ts         # Zod schemas for on-curve keys, mints, and basis points
│   └── index.ts                       # Public SDK entry point
├── tests/
│   ├── integration/
│   │   └── blinkLifecycle.spec.ts     # End-to-end 500 USDC deposit & multi-milestone settlement
│   └── unit/
│       ├── escrowInstruction.spec.ts  # PDA math, SPL instruction serialization, lamports
│       ├── route.spec.ts              # OPTIONS CORS, GET spec compliance, POST transaction validation
│       └── validation.spec.ts         # Zod boundaries, public key validation, basis points limits
├── package.json
├── tsconfig.json
├── vitest.config.ts
└── README.md
```

---

## 4. Solana Actions Spec v2.1 Verification

### A. Discovery Rule (`actions.json`)
```json
{
  "rules": [
    {
      "pathPattern": "/escrow/**",
      "apiPath": "/api/actions/escrow"
    },
    {
      "pathPattern": "/escrow",
      "apiPath": "/api/actions/escrow"
    },
    {
      "pathPattern": "/api/actions/escrow",
      "apiPath": "/api/actions/escrow"
    }
  ]
}
```

### B. Live Action GET Metadata
- **URL:** `GET /api/actions/escrow`
- Returns rich metadata compliant with Solana Actions Spec v2.1, including preset deposits (`50`, `100`, `250`, `500` USDC), interactive custom amount inputs, and dynamic milestone basis points release controls.

### C. Action POST Transaction Generation
- **URL:** `POST /api/actions/escrow?action=deposit&amount=500&contractId=bounty-500`
- Generates an un-signed base64-encoded `Transaction` populated with:
  1. `createAssociatedTokenAccountIdempotentInstruction` (Vault ATA initialization)
  2. `createTransferCheckedInstruction` (SPL token lock)
  3. `TransactionInstruction` (Memo program state anchor)
  4. Fee payer and recent blockhash

---

## 5. Automated Verification & Testing

The repository includes a comprehensive Vitest automated test suite covering 100% of functional requirements:

```bash
# Typecheck TypeScript codebase
npm run typecheck

# Run test suite
npm run test

# Build production bundle
npm run build
```

### Test Suite Execution Output
```
 ✓ tests/unit/validation.spec.ts (19 tests)
 ✓ tests/unit/escrowInstruction.spec.ts (8 tests)
 ✓ tests/unit/route.spec.ts (11 tests)
 ✓ tests/integration/blinkLifecycle.spec.ts (2 tests)

Test Files  4 passed (4)
     Tests  40 passed (40)
  Duration  3.37s
```

---

## 6. Security & Audit Considerations

1. **Non-Custodial PDAs:** Funds cannot be siphoned by arbitrary third parties; program derivation guarantees unique seeds per agreement (`[b"escrow_vault", initiator, contract_id]`).
2. **On-Curve Key Verification:** Public keys are verified to reside on the ed25519 curve via `@solana/web3.js` `PublicKey.isOnCurve()` before processing.
3. **CORS Hardening:** `ACTIONS_CORS_HEADERS` is strictly isolated to action routes and discovery paths.
4. **Idempotent ATA Creation:** Precludes transaction failure if associated token accounts already exist on-chain.
5. **No Dynamic Eval:** Strict static compilation with zero runtime code evaluation.

---

## 7. License

Apache-2.0 License. Built for the Solana & Dialect developer community.
