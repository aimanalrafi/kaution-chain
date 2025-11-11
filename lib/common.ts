import fs from "node:fs";
import { applyParamsToScript, mConStr0, mConStr1, MeshTxBuilder, MeshWallet, serializePlutusScript, UTxO, YaciProvider } from "@meshsdk/core";
import blueprint from "../plutus.json";


export function getYaciProvider() {
  return new YaciProvider("http://localhost:8080/api/v1");
}

const blockchainProvider = getYaciProvider()

// wallet for signing transactions
export const walletTenant = new MeshWallet({
  networkId: 0,
  fetcher: blockchainProvider,
  submitter: blockchainProvider,
  key: {
    type: "root",
    bech32: fs.readFileSync("tenant.sk").toString(),
  },
});

export const walletLandlord = new MeshWallet({
  networkId: 0,
  fetcher: blockchainProvider,
  submitter: blockchainProvider,
  key: {
    type: "root",
    bech32: fs.readFileSync("landlord.sk").toString(),
  },
});

export function getScript() {
  const scriptCbor = applyParamsToScript(
    blueprint.validators[0].compiledCode,
    []
  );
 
  const scriptAddr = serializePlutusScript(
    { code: scriptCbor, version: "V3" },
  ).address;
 
  return { scriptCbor, scriptAddr };
}

// reusable function to get a transaction builder
export function getTxBuilder() {
  return new MeshTxBuilder({
    fetcher: blockchainProvider,
    submitter: blockchainProvider,
  });
}
 
// reusable function to get a UTxO by transaction hash
export async function getUtxoByTxHash(txHash: string): Promise<UTxO> {
  const utxos = await blockchainProvider.fetchUTxOs(txHash);
  if (utxos.length === 0) {
    throw new Error("UTxO not found");
  }
  return utxos[0];
}

// Helper to construct an Address PlutusData object
export function buildAddress(paymentHash: string, stakeHash?: string) {
  return mConStr0([
    // payment_credential: VerificationKey(hash)
    mConStr0([{ bytes: paymentHash }]),
    // stake_credential: Option<StakeCredential>
    stakeHash
      ? mConStr0([mConStr0([{ bytes: stakeHash }])]) // Some(VerificationKey hash)
      : mConStr1([]),                                 // None
  ]);
}