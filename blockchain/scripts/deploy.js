const fs = require("fs");
const path = require("path");

async function main() {
  const registryFactory = await ethers.getContractFactory("PatientRegistry");
  const registry = await registryFactory.deploy();
  await registry.waitForDeployment();

  const contractAddress = await registry.getAddress();
  const outputPath = path.join(__dirname, "..", "deploy-output.json");
  const output = {
    contractAddress,
    network: network.name,
    rpcUrl: network.config?.url || "http://127.0.0.1:8545",
    deployedAt: new Date().toISOString()
  };

  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));

  console.log("PatientRegistry deployed:", contractAddress);
  console.log("Deployment file created at:", outputPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
