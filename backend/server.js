import cors from "cors";
import crypto from "crypto";
import dotenv from "dotenv";
import express from "express";
import { Contract, JsonRpcProvider, Wallet, isAddress } from "ethers";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config();
dotenv.config({ path: path.join(__dirname, ".env.txt"), override: false });

const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "patients.json");
const DEPLOY_OUTPUT_FILE = path.join(__dirname, "..", "blockchain", "deploy-output.json");

const CONTRACT_ABI = [
  "function addRecord(string recordId, bytes32 recordHash) external",
  "function verifyRecord(string recordId, bytes32 recordHash) external view returns (bool)",
  "function getRecord(string recordId) external view returns (bytes32 hash, uint256 timestamp, address addedBy, bool exists)"
];
const DEFAULT_LOCAL_PRIVATE_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

async function ensureDataFile() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, "[]", "utf8");
  }
}

async function readPatients() {
  await ensureDataFile();
  const raw = await fs.readFile(DATA_FILE, "utf8");
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writePatients(patients) {
  await fs.writeFile(DATA_FILE, JSON.stringify(patients, null, 2), "utf8");
}

function normalizeRecordForHash(record) {
  return {
    id: record.id,
    name: record.name,
    age: record.age,
    condition: record.condition,
    notes: record.notes || "",
    createdAt: record.createdAt
  };
}

function hashRecord(record) {
  const normalized = normalizeRecordForHash(record);
  const json = JSON.stringify(normalized);
  return `0x${crypto.createHash("sha256").update(json).digest("hex")}`;
}

async function loadDeploymentOutput() {
  try {
    const raw = await fs.readFile(DEPLOY_OUTPUT_FILE, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function createBlockchainClient() {
  const deployment = await loadDeploymentOutput();
  const contractAddress = process.env.CONTRACT_ADDRESS || deployment?.contractAddress;
  const rpcUrl =
    process.env.BLOCKCHAIN_RPC_URL || deployment?.rpcUrl || "http://127.0.0.1:8545";
  const privateKey = process.env.PRIVATE_KEY || DEFAULT_LOCAL_PRIVATE_KEY;
  const base = {
    rpcUrl,
    contractAddress: contractAddress || null
  };

  if (!contractAddress || !privateKey) {
    return {
      configured: false,
      reason:
        "Blockchain is not configured. Deploy the contract and set CONTRACT_ADDRESS/PRIVATE_KEY.",
      contract: null,
      ...base
    };
  }

  if (!isAddress(contractAddress)) {
    return {
      configured: false,
      reason: `Invalid CONTRACT_ADDRESS: ${contractAddress}`,
      contract: null,
      ...base
    };
  }

  const provider = new JsonRpcProvider(rpcUrl);
  try {
    await provider.getBlockNumber();
  } catch {
    return {
      configured: false,
      reason: `Blockchain node is unreachable at ${rpcUrl}. Start the local node first.`,
      contract: null,
      ...base
    };
  }

  let wallet;
  try {
    wallet = new Wallet(privateKey, provider);
  } catch {
    return {
      configured: false,
      reason: "Invalid PRIVATE_KEY format.",
      contract: null,
      ...base
    };
  }

  let code = "0x";
  try {
    code = await provider.getCode(contractAddress);
  } catch {
    return {
      configured: false,
      reason: "Failed to validate contract deployment on chain.",
      contract: null,
      walletAddress: wallet.address,
      ...base
    };
  }

  if (!code || code === "0x") {
    return {
      configured: false,
      reason:
        "No contract found at CONTRACT_ADDRESS on this chain. Run blockchain deploy again.",
      contract: null,
      walletAddress: wallet.address,
      ...base
    };
  }

  const contract = new Contract(contractAddress, CONTRACT_ABI, wallet);

  return {
    configured: true,
    reason: null,
    ...base,
    walletAddress: wallet.address,
    contract
  };
}

const app = express();
const port = Number(process.env.PORT || 4000);

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:5173"
  })
);
app.use(express.json());

app.get("/api/health", async (_req, res) => {
  const chain = await createBlockchainClient();

  res.json({
    status: "ok",
    blockchain: {
      configured: chain.configured,
      reason: chain.reason,
      rpcUrl: chain.rpcUrl || null,
      contractAddress: chain.contractAddress || null,
      walletAddress: chain.walletAddress || null
    }
  });
});

app.get("/api/patients", async (_req, res) => {
  const patients = await readPatients();
  const sorted = [...patients].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  res.json({ items: sorted });
});

app.post("/api/patients", async (req, res) => {
  const { name, age, condition, notes } = req.body || {};
  const numericAge = Number(age);

  if (!name || !condition || !Number.isFinite(numericAge) || numericAge <= 0) {
    return res.status(400).json({
      error: "Please provide valid patient name, age, and condition."
    });
  }

  const chain = await createBlockchainClient();
  if (!chain.configured) {
    return res.status(503).json({ error: chain.reason });
  }

  const record = {
    id: crypto.randomUUID(),
    name: String(name).trim(),
    age: Math.round(numericAge),
    condition: String(condition).trim(),
    notes: String(notes || "").trim(),
    createdAt: new Date().toISOString()
  };

  const recordHash = hashRecord(record);

  try {
    const tx = await chain.contract.addRecord(record.id, recordHash);
    const receipt = await tx.wait();

    const patients = await readPatients();
    const item = {
      ...record,
      recordHash,
      blockchainTxHash: receipt.hash
    };
    patients.push(item);
    await writePatients(patients);

    return res.status(201).json({ item });
  } catch (error) {
    return res.status(500).json({
      error: "Blockchain transaction failed while adding record.",
      details: error?.reason || error?.message || "Unknown error"
    });
  }
});

app.get("/api/patients/:id/verify", async (req, res) => {
  const id = req.params.id;
  const chain = await createBlockchainClient();

  if (!chain.configured) {
    return res.status(503).json({ error: chain.reason });
  }

  const patients = await readPatients();
  const record = patients.find((item) => item.id === id);

  if (!record) {
    return res.status(404).json({ error: "Patient record not found." });
  }

  const expectedHash = hashRecord(record);

  try {
    const [onChainHash, timestamp, addedBy, exists] = await chain.contract.getRecord(record.id);
    const isValid = Boolean(exists) && String(onChainHash).toLowerCase() === expectedHash.toLowerCase();

    return res.json({
      recordId: record.id,
      expectedHash,
      onChainHash,
      isValid,
      onChainTimestamp: Number(timestamp),
      addedBy
    });
  } catch (error) {
    return res.status(500).json({
      error: "Verification failed.",
      details: error?.reason || error?.message || "Unknown error"
    });
  }
});

app.listen(port, async () => {
  await ensureDataFile();
  console.log(`Backend running on http://localhost:${port}`);
});
