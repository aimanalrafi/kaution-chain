import { deserializeAddress, mConStr0, mConStr1, stringToHex } from "@meshsdk/core";
import { buildAddress, getScript, getTxBuilder, getUtxoByTxHash, walletLandlord, walletTenant } from "./common";

type ContractMetadata = {
    contract_identifier: string,
    lease_start: number,
    lease_end?: any
}

type DepositDatum = {
    tenant: any,
    landlord: any,
    arbiter?: any,
    amount: number,
    contract_info: ContractMetadata
}


async function main() {

    const utxosTenant = await walletTenant.getUtxos();
    const walletAddressTenant = (await walletTenant.getUsedAddresses())[0];
    const collateralTenant = (await walletTenant.getCollateral())[0];

    const utxosLandlord = await walletLandlord.getUtxos();
    const walletAddressLandlord = (await walletLandlord.getUsedAddresses())[0];
    const collateralLandlord = (await walletLandlord.getCollateral())[0];

    const { scriptCbor } = getScript();

    // now we need to look for the utxo where the locked assets are in. The utxo can be identified with the 
    // transaction hash (of the tx to lock the fund) AND the corresponsing output index

    const deserializedWalletAddrTenant = deserializeAddress(walletAddressTenant) 
    const signerHashTenant = deserializedWalletAddrTenant.pubKeyHash;
    const stakeHashTenant = deserializedWalletAddrTenant.stakeCredentialHash;


    const deserializedWalletAddrLandlord = deserializeAddress(walletAddressLandlord) 
    const signerHashLanlord = deserializedWalletAddrLandlord.pubKeyHash;
    const stakeHashLandlord = deserializedWalletAddrLandlord.stakeCredentialHash;


    console.log(`deserialized tenant wallet address (${walletAddressTenant}) -> ${JSON.stringify(deserializedWalletAddrTenant, null, 2)}`)

    // redeemer value to unlock the funds
    const depositDatum = mConStr0([
        buildAddress(signerHashTenant, stakeHashTenant),      // tenant
        buildAddress(signerHashLanlord, stakeHashLandlord),   // landlord
        mConStr1([]),                                         // arbiter: None
        1000000,                                              // amount
        mConStr0([                                            // contract_info
            stringToHex("3032/1234/1023491-01"),               // contract_identifier
            1752263600,                                        // lease_start
            mConStr1([]),                                      // lease_end: None
        ])
    ]);

    const landlordClaimAmount = 1000; // in lovelace 

    const landlordPayoutAction = mConStr1([landlordClaimAmount]);
    

    // 383919196efde0778963576bb98ac18c6be922a807bca3ba5a117be27a60babb
    // get the utxo from the script address of the locked funds
    const txHashFromDesposit = process.argv[2];
    const scriptUtxo = await getUtxoByTxHash(txHashFromDesposit);



    console.log(`scriptUtxo from tx hash (${txHashFromDesposit}) -> ${JSON.stringify(scriptUtxo, null, 2)}`);

    console.log({ signerHashTenant, stakeHashTenant, signerHashLanlord, stakeHashLandlord });
    console.log("depositDatum", JSON.stringify(depositDatum, null, 2));
    
    // build transaction with MeshTxBuilder
    const txBuilder = getTxBuilder();
    await txBuilder
        .spendingPlutusScript("V3") // we used plutus v3
        .txIn( // spend the utxo from the script address
        scriptUtxo.input.txHash,
        scriptUtxo.input.outputIndex,
        scriptUtxo.output.amount,
        scriptUtxo.output.address
        )
        .txInScript(scriptCbor)
        .txInRedeemerValue(mConStr0([landlordPayoutAction])) // provide the required redeemer value `Hello, World!`
        .txInDatumValue(depositDatum) // only the owner of the wallet can unlock the funds
        .requiredSignerHash(signerHashLanlord)
        .changeAddress(walletAddressLandlord)
        .txInCollateral(
        collateralLandlord.input.txHash,
        collateralLandlord.input.outputIndex,
        collateralLandlord.output.amount,
        collateralLandlord.output.address
        )
        .selectUtxosFrom(utxosLandlord)
        .complete();

    const unsignedTx = txBuilder.txHex;
    
    const signedTx = await walletLandlord.signTx(unsignedTx);
    const txHash = await walletLandlord.submitTx(signedTx);

    console.log(`1 tADA unlocked from the contract at Tx ID: ${txHash}`);
}

main();