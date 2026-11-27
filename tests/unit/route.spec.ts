import { describe, it, expect } from "vitest";
import { Keypair, Transaction, PublicKey } from "@solana/web3.js";
import { ACTIONS_CORS_HEADERS } from "@solana/actions";
import { GET, POST, OPTIONS, BLINK_ICON_URL } from "@/app/api/actions/escrow/route.js";
import type { ActionGetResponse, ActionPostResponse } from "@solana/actions-spec";
import actionsJson from "@/app/actions.json" with { type: "json" };

describe("Solana Escrow Blink API Route Handlers", () => {
  const userKp = Keypair.generate();
  const userPubkey = userKp.publicKey.toBase58();

  describe("OPTIONS /api/actions/escrow", () => {
    it("responds with HTTP 200 and standard ACTIONS_CORS_HEADERS", async () => {
      const response = await OPTIONS();
      expect(response.status).toBe(200);

      for (const [key, val] of Object.entries(ACTIONS_CORS_HEADERS)) {
        expect(response.headers.get(key)).toBe(val);
      }
    });
  });

  describe("GET /api/actions/escrow", () => {
    it("returns valid Solana Action Spec v2.1 metadata", async () => {
      const request = new Request("http://localhost:3000/api/actions/escrow", {
        method: "GET",
      });

      const response = await GET(request);
      expect(response.status).toBe(200);

      // Check CORS headers
      expect(response.headers.get("access-control-allow-origin")).toBe("*");

      const body = (await response.json()) as ActionGetResponse;
      expect(body.type).toBe("action");
      expect(body.icon).toBe(BLINK_ICON_URL);
      expect(body.title).toBe("Instant Multi-Token Escrow Settlement");
      expect(body.description).toBeDefined();
      expect(body.label).toBe("Escrow Actions");

      // Verify linked actions
      expect(body.links).toBeDefined();
      expect(body.links?.actions).toBeInstanceOf(Array);
      expect(body.links?.actions.length).toBeGreaterThanOrEqual(5);

      // Check preset deposit actions
      const actions = body.links!.actions;
      const deposit50 = actions.find((a) => a.label === "Deposit 50 USDC");
      expect(deposit50).toBeDefined();
      expect(deposit50?.href).toContain("amount=50");

      const deposit500 = actions.find((a) => a.label === "Deposit 500 USDC");
      expect(deposit500).toBeDefined();
      expect(deposit500?.href).toContain("amount=500");

      // Check parameterized custom deposit action
      const customDeposit = actions.find((a) => a.label === "Custom Escrow Deposit");
      expect(customDeposit).toBeDefined();
      expect(customDeposit?.parameters).toBeDefined();
      expect(customDeposit?.parameters?.some((p) => p.name === "amount")).toBe(true);

      // Check milestone release action
      const releaseAction = actions.find((a) => a.label === "Release Milestone Settlement");
      expect(releaseAction).toBeDefined();
      expect(releaseAction?.parameters?.some((p) => p.name === "milestoneBasisPoints")).toBe(true);
    });
  });

  describe("POST /api/actions/escrow (Deposit Action)", () => {
    it("synthesizes valid base64 serialized transaction for 100 USDC deposit", async () => {
      const request = new Request(
        "http://localhost:3000/api/actions/escrow?action=deposit&amount=100&contractId=bounty-test-1",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            account: userPubkey,
          }),
        }
      );

      const response = await POST(request);
      expect(response.status).toBe(200);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");

      const data = (await response.json()) as ActionPostResponse;
      expect(data.transaction).toBeDefined();
      expect(data.message).toContain("100 USDC");
      expect(data.message).toContain("bounty-test-1");

      // Deserialize and verify transaction structure
      const txBuffer = Buffer.from(data.transaction, "base64");
      const transaction = Transaction.from(txBuffer);

      expect(transaction.feePayer?.toBase58()).toBe(userPubkey);
      expect(transaction.recentBlockhash).toBeDefined();
      expect(transaction.instructions.length).toBe(3);
    });

    it("synthesizes transaction for 500 USDC bounty deposit", async () => {
      const request = new Request(
        "http://localhost:3000/api/actions/escrow?action=deposit&amount=500&contractId=grant-500",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            account: userPubkey,
          }),
        }
      );

      const response = await POST(request);
      expect(response.status).toBe(200);

      const data = (await response.json()) as ActionPostResponse;
      expect(data.message).toContain("500 USDC");
    });
  });

  describe("POST /api/actions/escrow (Milestone Release Action)", () => {
    it("synthesizes valid transaction for 50% milestone release (5000 bps)", async () => {
      const request = new Request(
        "http://localhost:3000/api/actions/escrow?action=release&contractId=bounty-test-1&milestoneBasisPoints=5000&amount=500",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            account: userPubkey,
          }),
        }
      );

      const response = await POST(request);
      expect(response.status).toBe(200);

      const data = (await response.json()) as ActionPostResponse;
      expect(data.transaction).toBeDefined();
      expect(data.message).toContain("50.00%");
      expect(data.message).toContain("bounty-test-1");

      const txBuffer = Buffer.from(data.transaction, "base64");
      const transaction = Transaction.from(txBuffer);
      expect(transaction.feePayer?.toBase58()).toBe(userPubkey);
      expect(transaction.instructions.length).toBe(2);
    });
  });

  describe("POST Error Handling & Validation", () => {
    it("rejects request when account is missing from body", async () => {
      const request = new Request("http://localhost:3000/api/actions/escrow?action=deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

      const response = await POST(request);
      expect(response.status).toBe(400);

      const data = (await response.json()) as { message: string };
      expect(data.message).toContain("Invalid action payload");
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
    });

    it("rejects request when account is malformed base58 string", async () => {
      const request = new Request("http://localhost:3000/api/actions/escrow?action=deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: "malformed-public-key-here!" }),
      });

      const response = await POST(request);
      expect(response.status).toBe(400);

      const data = (await response.json()) as { message: string };
      expect(data.message).toContain("Invalid action payload");
    });

    it("rejects deposit with negative amount", async () => {
      const request = new Request(
        "http://localhost:3000/api/actions/escrow?action=deposit&amount=-100",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ account: userPubkey }),
        }
      );

      const response = await POST(request);
      expect(response.status).toBe(400);

      const data = (await response.json()) as { message: string };
      expect(data.message).toContain("Invalid query parameters");
    });

    it("rejects release with invalid milestone basis points (> 10000)", async () => {
      const request = new Request(
        "http://localhost:3000/api/actions/escrow?action=release&milestoneBasisPoints=15000",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ account: userPubkey }),
        }
      );

      const response = await POST(request);
      expect(response.status).toBe(400);

      const data = (await response.json()) as { message: string };
      expect(data.message).toContain("Invalid query parameters");
    });

    it("rejects malformed non-JSON body gracefully", async () => {
      const request = new Request("http://localhost:3000/api/actions/escrow?action=deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "NOT_JSON_DATA",
      });

      const response = await POST(request);
      expect(response.status).toBe(400);

      const data = (await response.json()) as { message: string };
      expect(data.message).toContain("Malformed JSON body");
    });
  });

  describe("actions.json Discovery Configuration", () => {
    it("contains valid Solana Actions routing rules", () => {
      expect(actionsJson.rules).toBeInstanceOf(Array);
      expect(actionsJson.rules.length).toBeGreaterThanOrEqual(2);

      const rule = actionsJson.rules.find((r) => r.pathPattern === "/escrow/**");
      expect(rule).toBeDefined();
      expect(rule?.apiPath).toBe("/api/actions/escrow");
    });
  });
});
