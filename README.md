# MedLedger Mini

A small, working blockchain-based patient data management project with:

- `blockchain`: Solidity smart contract + Hardhat deploy flow
- `backend`: Express API that stores records locally and anchors hashes on-chain
- `frontend`: Professional single-page UI for managing and verifying patient records

## 1) Run Blockchain

```bash
cd blockchain
npm install
npm run node
```

Open a second terminal:

```bash
cd blockchain
npm run compile
npm run deploy
```

This creates `blockchain/deploy-output.json` with the contract address.

## 2) Run Backend

```bash
cd backend
npm install
copy .env.example .env
npm run dev
```

Backend runs at `http://localhost:4000`.
You can also use `backend/.env.txt` (supported by the server) if you prefer that file name.

## 3) Run Frontend

```bash
cd frontend
npm install
copy .env.example .env
npm run dev
```

Frontend runs at `http://localhost:5173`.

## Default Demo Notes

- The backend uses the default Hardhat local private key from `.env.example` for quick demo setup.
- Patient data is saved in `backend/data/patients.json`.
- Every new patient gets a hash anchored on-chain and can be verified from UI.
